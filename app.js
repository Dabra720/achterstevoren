/* Menu en schermwissels, plus het spel Achterstevoren (spelverloop, opnemen en afspelen). */
(function () {
  'use strict';

  var AT = window.AudioTools;
  var MAX_SECONDS = 20;     // automatisch stoppen na zoveel seconden
  var MIN_SECONDS = 0.25;   // kortere opnames (na het wegknippen van stilte) tellen niet

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function screenEl(name) { return $('[data-screen="' + name + '"]'); }
  function named(name, message) { var e = new Error(message || name); e.name = name; return e; }

  var screens = $$('[data-screen]');

  // Alle audio van de ronde staat alleen in deze variabelen (in het geheugen).
  var game = {
    screen: 'menu',
    original: null,          // opname speler 1 (vooruit) – pas afspeelbaar bij de onthulling
    reversedOriginal: null,  // wat speler 2 hoort
    imitation: null,         // opname speler 2 (vooruit)
    reversedImitation: null  // wat speler 3 hoort (gemaakt uit de opname van speler 2)
  };

  /* ---------- AudioContext ---------- */

  var audioCtx = null;

  function ensureContext() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw named('Unsupported');
      audioCtx = new AC();
      // Oudere iOS-versies: een stil buffertje in de tik ontgrendelt het geluid.
      try {
        var b = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
        var s = audioCtx.createBufferSource();
        s.buffer = b; s.connect(audioCtx.destination); s.start(0);
      } catch (_) { /* niet nodig */ }
    }
    if (audioCtx.state !== 'running') {
      var p = audioCtx.resume();
      if (p && p.catch) p.catch(function () {});
    }
    return audioCtx;
  }

  // iOS 17+: 'playback' laat geluid ook horen als de stille modus aan staat.
  function setAudioSession(type) {
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (_) {}
  }

  /* ---------- Afspelen: altijd maximaal één fragment tegelijk ---------- */

  var player = {
    source: null,
    button: null,
    toggle: function (buffer, button) {
      if (this.source && this.button === button) { this.stop(); return; }
      this.play(buffer, button);
    },
    play: function (buffer, button) {
      this.stop();
      if (!buffer) return;
      var ctx;
      try { ctx = ensureContext(); } catch (_) { return; }
      var self = this;
      var src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.onended = function () { if (self.source === src) self.stop(); };
      this.source = src;
      this.button = button;
      markPlaying(button, true);
      src.start(0);
    },
    stop: function () {
      var src = this.source, btn = this.button;
      this.source = null;
      this.button = null;
      if (src) {
        src.onended = null;
        try { src.stop(0); } catch (_) {}
        try { src.disconnect(); } catch (_) {}
      }
      if (btn) markPlaying(btn, false);
    }
  };

  function markPlaying(btn, on) {
    if (!btn) return;
    btn.classList.toggle('is-playing', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = on ? '■ Stop' : btn.dataset.label;
  }

  /* ---------- Foutmeldingen ---------- */

  function describeError(err) {
    var name = (err && err.name) || '';
    switch (name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
      case 'SecurityError':
        return {
          title: 'Geen toegang tot de microfoon',
          text: AT.isApple
            ? 'Kies ‘Sta toe’ als om toestemming wordt gevraagd. Eerder geweigerd? Tik in Safari op ‘aA’ in de adresbalk › Website-instellingen › Microfoon › Sta toe, of kijk bij Instellingen › Apps › Safari › Microfoon. Tik daarna op Opnieuw proberen.'
            : 'Kies ‘Toestaan’ als om toestemming wordt gevraagd. Eerder geweigerd? Tik in Chrome op het icoon links van het webadres › Rechten › Microfoon › Toestaan. Tik daarna op Opnieuw proberen.'
        };
      case 'NotFoundError':
      case 'DevicesNotFoundError':
      case 'OverconstrainedError':
        return { title: 'Geen microfoon gevonden', text: 'Dit apparaat heeft geen bruikbare microfoon. Sluit er een aan of speel op een telefoon.' };
      case 'NotReadableError':
      case 'TrackStartError':
      case 'AbortError':
        return { title: 'Microfoon is bezet', text: 'De microfoon kon niet starten. Misschien gebruikt een andere app (een gesprek, Dictafoon) hem al. Sluit die app en probeer het opnieuw.' };
      case 'InsecureContext':
        return { title: 'Microfoon niet beschikbaar', text: 'De microfoon werkt alleen via een beveiligde verbinding (https://) of op localhost. Open de app via het GitHub Pages-adres.' };
      case 'Unsupported':
        return { title: 'Opnemen wordt niet ondersteund', text: 'Deze browser kan geen audio opnemen. Gebruik Safari op iPhone (iOS 14.5 of nieuwer) of Chrome op Android.' };
      case 'Silent':
        return { title: 'Niets gehoord', text: 'De opname was stil. Spreek wat dichter bij de microfoon en probeer het opnieuw.' };
      case 'TooShort':
        return { title: 'Opname te kort', text: 'Spreek een woord of korte zin in en tik pas daarna op Stop.' };
      default:
        return { title: 'Opname mislukt', text: 'De opname kon niet worden verwerkt. Probeer het opnieuw.' };
    }
  }

  function assertRecordingSupport() {
    if (window.isSecureContext === false) throw named('InsecureContext');
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw named(location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) ? 'InsecureContext' : 'Unsupported');
    }
    if (typeof window.MediaRecorder === 'undefined') throw named('Unsupported');
  }

  function stopStream(stream) {
    if (!stream) return;
    stream.getTracks().forEach(function (t) { try { t.stop(); } catch (_) {} });
  }

  function clock(sec) {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }
  function seconds(sec) { return sec.toFixed(1).replace('.', ',') + ' s'; }

  /* ---------- Opnemen ---------- */

  // states: idle → busy → recording → busy → done | error
  function Recorder(screen) {
    this.screen = screen;
    this.labelEl = $('.rec-label', screen);
    this.timeEl = $('.rec-time', screen);
    this.meterEl = $('.meter-fill', screen);
    this.errTitle = $('.err-title', screen);
    this.errText = $('.err-text', screen);
    this.busyEls = $$('.busy-label', screen);
    this.token = 0;
    this.buffer = null;
    this.stream = null;
    this.mediaRecorder = null;
    this.setState('idle');
  }

  Recorder.prototype.isActive = function () {
    return this.state === 'recording' || this.state === 'busy';
  };

  Recorder.prototype.setState = function (state, info) {
    this.state = state;
    this.screen.dataset.rec = state;
    $$('[data-when]', this.screen).forEach(function (el) {
      el.hidden = el.dataset.when.split(' ').indexOf(state) === -1;
    });
    $$('[data-disable-when]', this.screen).forEach(function (el) {
      el.disabled = el.dataset.disableWhen.split(' ').indexOf(state) !== -1;
    });
    var labels = {
      idle: 'Microfoon uit',
      busy: info || 'Even geduld…',
      recording: 'Microfoon staat aan · opname loopt',
      done: 'Opname klaar · microfoon uit',
      error: 'Microfoon uit'
    };
    this.labelEl.textContent = labels[state];
    this.busyEls.forEach(function (el) { el.textContent = info || 'Even geduld…'; });
    if (state === 'idle' || state === 'error') this.timeEl.textContent = '';
    if (state === 'done' && this.buffer) this.timeEl.textContent = seconds(this.buffer.duration);
    if (state === 'recording') this.timeEl.textContent = clock(0) + ' / ' + clock(MAX_SECONDS);
    if (state !== 'recording') this.meterEl.style.transform = 'scaleX(0)';
  };

  Recorder.prototype.start = function () {
    if (this.isActive()) return;
    player.stop();
    var self = this;
    var token = ++this.token;
    this.buffer = null;
    this.setState('busy', 'Microfoon openen…');

    var stream;
    try {
      assertRecordingSupport();
      ensureContext();            // binnen de tik, zodat iOS audio toestaat
      setAudioSession('auto');
    } catch (err) {
      this.fail(err);
      return;
    }

    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(function (s) {
      stream = s;
      if (token !== self.token) { stopStream(stream); setAudioSession('playback'); return; }

      var mimeType = AT.pickMimeType();
      var mr;
      try {
        mr = mimeType ? new MediaRecorder(stream, { mimeType: mimeType }) : new MediaRecorder(stream);
      } catch (err) {
        stopStream(stream);
        self.fail(err);
        return;
      }
      var chunks = [];
      mr.ondataavailable = function (e) { if (e.data && e.data.size > 0) chunks.push(e.data); };
      mr.onstop = function () {
        self.release();
        if (token === self.token) self.process(token, chunks, mr.mimeType || mimeType);
      };
      mr.onerror = function (e) {
        if (token !== self.token) return;
        self.token++;
        self.fail((e && e.error) || e);
      };

      self.stream = stream;
      self.mediaRecorder = mr;
      try { mr.start(); } catch (err) { self.fail(err); return; }
      self.startedAt = performance.now();
      self.startMeter(stream);
      self.setState('recording');
      self.tick();
    }).catch(function (err) {
      if (token !== self.token) return;
      self.fail(err);
    });
  };

  Recorder.prototype.startMeter = function (stream) {
    try {
      var ctx = ensureContext();
      this.meterSrc = ctx.createMediaStreamSource(stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.meterSink = ctx.createGain();
      this.meterSink.gain.value = 0; // nodig zodat Safari de analyser laat meelopen, zonder geluid
      this.meterSrc.connect(this.analyser);
      this.analyser.connect(this.meterSink);
      this.meterSink.connect(ctx.destination);
      this.meterData = new Uint8Array(this.analyser.fftSize);
      this.level = 0;
    } catch (_) {
      this.analyser = null;
    }
  };

  Recorder.prototype.stopMeter = function () {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    [this.meterSrc, this.analyser, this.meterSink].forEach(function (n) {
      if (n) { try { n.disconnect(); } catch (_) {} }
    });
    this.meterSrc = this.analyser = this.meterSink = null;
  };

  Recorder.prototype.tick = function () {
    if (this.state !== 'recording') return;
    var elapsed = (performance.now() - this.startedAt) / 1000;
    this.timeEl.textContent = clock(elapsed) + ' / ' + clock(MAX_SECONDS);
    if (this.analyser) {
      this.analyser.getByteTimeDomainData(this.meterData);
      var sum = 0;
      for (var i = 0; i < this.meterData.length; i++) {
        var v = (this.meterData[i] - 128) / 128;
        sum += v * v;
      }
      var rms = Math.sqrt(sum / this.meterData.length);
      this.level = Math.max(Math.min(1, rms * 5), this.level * 0.85);
      this.meterEl.style.transform = 'scaleX(' + this.level.toFixed(3) + ')';
    }
    if (elapsed >= MAX_SECONDS) { this.stop(); return; }
    var self = this;
    this.raf = requestAnimationFrame(function () { self.tick(); });
  };

  Recorder.prototype.stop = function () {
    if (this.state !== 'recording') return;
    var self = this;
    var token = this.token;
    var mr = this.mediaRecorder;
    this.stopMeter();
    this.setState('busy', 'Opname verwerken…');
    try {
      if (mr && mr.state !== 'inactive') mr.stop(); else this.release();
    } catch (_) {
      this.release();
    }
    // Vangnet: microfoon gaat hoe dan ook uit, en we blijven niet hangen.
    setTimeout(function () { if (self.token === token) self.release(); }, 1500);
    setTimeout(function () {
      if (self.token === token && self.state === 'busy' && !self.processing) {
        self.token++;
        self.fail(named('NoData'));
      }
    }, 5000);
  };

  /** Microfoon en meter uitzetten. Veilig om vaker aan te roepen. */
  Recorder.prototype.release = function () {
    this.stopMeter();
    if (this.stream) {
      stopStream(this.stream);
      setAudioSession('playback');
    }
    this.stream = null;
    this.mediaRecorder = null;
  };

  Recorder.prototype.process = function (token, chunks, type) {
    var self = this;
    this.processing = true;
    var ctx;
    Promise.resolve().then(function () {
      if (!chunks.length) throw named('NoData');
      var blob = new Blob(chunks, type ? { type: type } : undefined);
      return blob.arrayBuffer ? blob.arrayBuffer() : new Response(blob).arrayBuffer();
    }).then(function (data) {
      ctx = ensureContext();
      return AT.decode(ctx, data);
    }).then(function (decoded) {
      if (token !== self.token) return;
      var result = AT.trimSilence(ctx, decoded);
      if (result.silent) throw named('Silent');
      if (result.buffer.duration < MIN_SECONDS) throw named('TooShort');
      self.buffer = result.buffer;
      self.setState('done');
    }).catch(function (err) {
      if (token !== self.token) return;
      self.fail(err && err.name ? err : named('DecodeError'));
    }).then(function () {
      self.processing = false;
    });
  };

  /** Lopende opname afbreken en alles wissen. */
  Recorder.prototype.cancel = function () {
    this.token++;
    var mr = this.mediaRecorder;
    if (mr) {
      mr.ondataavailable = mr.onstop = mr.onerror = null;
      try { if (mr.state !== 'inactive') mr.stop(); } catch (_) {}
    }
    this.release();
    this.buffer = null;
    this.setState('idle');
  };

  Recorder.prototype.fail = function (err) {
    this.release();
    this.buffer = null;
    var msg = describeError(err);
    this.errTitle.textContent = msg.title;
    this.errText.textContent = msg.text;
    this.setState('error');
  };

  var recorders = { p1: new Recorder(screenEl('p1')), p2: new Recorder(screenEl('p2')) };
  function recorderFor(el) { return recorders[el.closest('[data-screen]').dataset.screen]; }
  function eachRecorder(fn) { Object.keys(recorders).forEach(function (k) { fn(recorders[k]); }); }

  /* ---------- Schermen ---------- */

  function show(name) {
    player.stop();
    eachRecorder(function (r) { if (r.isActive()) r.cancel(); });
    game.screen = name;
    screens.forEach(function (s) { s.hidden = s.dataset.screen !== name; });
    if (name === 'reveal') {
      $('[data-dur="original"]').textContent = game.original ? '· ' + seconds(game.original.duration) : '';
      $('[data-dur="imitation"]').textContent = game.imitation ? '· ' + seconds(game.imitation.duration) : '';
    }
    window.scrollTo(0, 0);
    var h = $('h1, h2', screenEl(name));
    if (h) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (_) {} }
  }

  function newRound() {
    player.stop();
    eachRecorder(function (r) { r.cancel(); });
    game.original = game.reversedOriginal = game.imitation = game.reversedImitation = null;
  }

  var actions = {
    'menu': function () { newRound(); show('menu'); },
    'open-achterstevoren': function () { show('start'); },
    'start': function () {
      try { ensureContext(); } catch (_) {}
      setAudioSession('playback');
      newRound();
      show('p1');
    },
    'rec-start': function (btn) { recorderFor(btn).start(); },
    'rec-stop': function (btn) { recorderFor(btn).stop(); },
    'p1-done': function () {
      var r = recorders.p1;
      if (r.state !== 'done' || !r.buffer) return;
      game.original = r.buffer;
      game.reversedOriginal = AT.reverseBuffer(ensureContext(), r.buffer);
      show('handoff2');
    },
    'to-p2': function () { recorders.p2.cancel(); show('p2'); },
    'play-rev-original': function (btn) {
      if (game.screen !== 'p2' || recorders.p2.isActive()) return;
      player.toggle(game.reversedOriginal, btn);
    },
    'play-draft': function (btn) {
      if (game.screen !== 'p2' || recorders.p2.state !== 'done') return;
      player.toggle(recorders.p2.buffer, btn);
    },
    'p2-done': function () {
      var r = recorders.p2;
      if (r.state !== 'done' || !r.buffer) return;
      game.imitation = r.buffer;
      game.reversedImitation = AT.reverseBuffer(ensureContext(), r.buffer);
      show('handoff3');
    },
    'to-p3': function () { show('p3'); },
    'play-rev-imitation': function (btn) {
      if (game.screen !== 'p3' && game.screen !== 'reveal') return;
      player.toggle(game.reversedImitation, btn);
    },
    'reveal': function () { show('reveal'); },
    'play-original': function (btn) {
      if (game.screen !== 'reveal') return; // origineel pas na de onthulling
      player.toggle(game.original, btn);
    },
    'new-round': function () { newRound(); show('p1'); },
    'abort': function () {
      if (window.confirm('Ronde stoppen? De opnames worden gewist.')) { newRound(); show('start'); }
    }
  };

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    var fn = actions[btn.dataset.action];
    if (fn) fn(btn);
  });

  // Gedeeld met de andere spellen (elk spel heeft een eigen bestand).
  window.App = {
    show: show,
    ensureContext: ensureContext,
    setAudioSession: setAudioSession,
    addActions: function (more) { Object.keys(more).forEach(function (k) { actions[k] = more[k]; }); }
  };

  // App naar de achtergrond: geluid stoppen en een lopende opname netjes afronden.
  function onHide() {
    player.stop();
    eachRecorder(function (r) { if (r.state === 'recording') r.stop(); });
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) onHide(); });
  window.addEventListener('pagehide', onHide);

  // Installatietip voor iPhone-Safari buiten de geïnstalleerde app.
  if (/iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone) {
    var hint = $('.install-hint');
    if (hint) hint.hidden = false;
  }

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
