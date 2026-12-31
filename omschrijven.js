/* Omschrijf het! – twee teams, 30 seconden, 5 woorden, wie het eerst 30 punten heeft wint. */
(function () {
  'use strict';

  var App = window.App;

  var MIN_PLAYERS = 1;
  var MAX_PLAYERS = 6;
  var WORDS_PER_TURN = 5;
  var TURN_SECONDS = 30;
  var WIN_SCORE = 30;
  var TAP_GUARD_MS = 500;   // vlak na een schermwissel tikken negeren (dubbeltik, tijd net om)
  var STORE_KEY = 'omschrijven';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function screenEl(name) { return $('[data-screen="' + name + '"]'); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function points(n) { return n + (n === 1 ? ' punt' : ' punten'); }

  /* ---------- Opslag: alleen teamnamen en de nog niet gebruikte woorden ---------- */

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (_) { return {}; }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        teams: teams.map(function (t) { return { name: t.name, players: t.players }; }),
        deck: deck
      }));
    } catch (_) { /* privémodus of vol: spel werkt gewoon door */ }
  }

  function validTeams(list) {
    return Array.isArray(list) && list.length === 2 && list.every(function (t) {
      return t && typeof t.name === 'string' && Array.isArray(t.players) &&
        t.players.length >= MIN_PLAYERS && t.players.length <= MAX_PLAYERS &&
        t.players.every(function (p) { return typeof p === 'string'; });
    });
  }

  var stored = load();
  // Lege namen worden getoond als ‘Team 1’, ‘Speler 1’, enzovoort.
  var teams = validTeams(stored.teams)
    ? stored.teams
    : [{ name: '', players: ['', ''] }, { name: '', players: ['', ''] }];
  var deck = Array.isArray(stored.deck) ? stored.deck : [];

  var turn = { team: 0, words: [] };
  var lastSwitch = 0;

  function teamName(i) { return teams[i].name.trim() || 'Team ' + (i + 1); }
  function playerName(i, p) { return teams[i].players[p].trim() || 'Speler ' + (p + 1); }
  function currentPlayer() {
    var t = teams[turn.team];
    return playerName(turn.team, t.turns % t.players.length);
  }

  function go(name) {
    screenEl(name).dataset.team = turn.team;
    lastSwitch = Date.now();
    App.show(name);
  }

  /* ---------- Woorden trekken: geen herhaling tot de hele lijst op is ---------- */

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var x = a[i]; a[i] = a[j]; a[j] = x;
    }
    return a;
  }

  function drawWords() {
    if (deck.length < WORDS_PER_TURN) {
      var rest = deck;
      deck = shuffle(window.WOORDEN.filter(function (w) { return rest.indexOf(w) === -1; })).concat(rest);
    }
    var words = deck.splice(-WORDS_PER_TURN);
    save();
    return words;
  }

  /* ---------- Teams maken ---------- */

  function renderSetup() {
    var root = $('.team-list');
    root.textContent = '';
    teams.forEach(function (team, i) {
      var card = el('div', 'card team-card');
      card.dataset.team = i;

      var head = el('div', 'team-head');
      head.appendChild(nameInput(team.name, 'Team ' + (i + 1), 'Naam van team ' + (i + 1), function (v) { team.name = v; }));
      head.appendChild(el('span', 'dur', team.players.length + ' / ' + MAX_PLAYERS));
      card.appendChild(head);

      team.players.forEach(function (name, p) {
        var row = el('div', 'player-row');
        row.appendChild(nameInput(name, 'Speler ' + (p + 1), 'Naam van speler ' + (p + 1) + ', team ' + (i + 1), function (v) { team.players[p] = v; }));
        var del = el('button', 'icon-btn', '✕');
        del.type = 'button';
        del.dataset.action = 'od-remove';
        del.dataset.index = i;
        del.dataset.player = p;
        del.disabled = team.players.length <= MIN_PLAYERS;
        del.setAttribute('aria-label', playerName(i, p) + ' verwijderen');
        row.appendChild(del);
        card.appendChild(row);
      });

      if (team.players.length === 1) {
        card.appendChild(el('p', 'note', 'Met 1 speler zijn er geen teamgenoten: laat iemand van het andere team raden.'));
      }

      var add = el('button', 'btn secondary small', '+ Speler toevoegen');
      add.type = 'button';
      add.dataset.action = 'od-add';
      add.dataset.index = i;
      add.disabled = team.players.length >= MAX_PLAYERS;
      card.appendChild(add);
      root.appendChild(card);
    });
  }

  function nameInput(value, placeholder, label, onInput) {
    var input = el('input', 'name-input');
    input.type = 'text';
    input.value = value;
    input.placeholder = placeholder;
    input.maxLength = 20;
    input.autocomplete = 'off';
    input.enterKeyHint = 'done';
    input.setAttribute('aria-label', label);
    input.addEventListener('input', function () { onInput(input.value); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') input.blur(); });
    return input;
  }

  /* ---------- Scorebord ---------- */

  function renderScores(root) {
    root.textContent = '';
    teams.forEach(function (t, i) {
      var row = el('div', 'score');
      row.dataset.team = i;
      row.appendChild(el('span', 'score-name', teamName(i)));
      row.appendChild(el('span', 'score-points', t.score + ' / ' + WIN_SCORE));
      var bar = el('div', 'score-bar');
      var fill = el('div', 'score-fill');
      fill.style.width = Math.min(100, t.score / WIN_SCORE * 100) + '%';
      bar.appendChild(fill);
      row.appendChild(bar);
      root.appendChild(row);
    });
  }

  /* ---------- Beurt ---------- */

  function startGame() {
    teams.forEach(function (t) { t.score = 0; t.turns = 0; });
    turn.team = 0;
    showReady();
  }

  function showReady() {
    var s = screenEl('od-ready');
    $('.chip', s).textContent = teamName(turn.team);
    $('h2', s).textContent = currentPlayer() + ' is aan de beurt';
    renderScores($('.scores', s));
    go('od-ready');
  }

  var timer = null;
  var deadline = 0;

  function startTurn() {
    // Binnen de tik, zodat iOS het eindsignaal straks toestaat.
    try { App.ensureContext(); } catch (_) {}
    App.setAudioSession('playback');

    turn.words = drawWords();
    var s = screenEl('od-play');
    $('.chip', s).textContent = teamName(turn.team);
    $('h2', s).textContent = currentPlayer() + ', omschrijf!';
    var list = $('.word-list', s);
    list.textContent = '';
    turn.words.forEach(function (w) { list.appendChild(el('li', '', w)); });

    go('od-play');
    keepAwake(true);
    deadline = Date.now() + TURN_SECONDS * 1000;
    clearInterval(timer);
    timer = setInterval(tick, 100);
    tick();
  }

  function tick() {
    var left = Math.max(0, deadline - Date.now());
    var s = screenEl('od-play');
    $('.timer-num', s).textContent = Math.ceil(left / 1000);
    $('.timer-fill', s).style.transform = 'scaleX(' + left / (TURN_SECONDS * 1000) + ')';
    $('.timer', s).classList.toggle('is-low', left <= 5000);
    if (left <= 0) { signal(); endTurn(true); }
  }

  function stopTimer() {
    clearInterval(timer);
    timer = null;
    keepAwake(false);
  }

  function endTurn(timeUp) {
    stopTimer();
    var s = screenEl('od-check');
    $('.chip', s).textContent = teamName(turn.team);
    $('h2', s).textContent = timeUp ? 'Tijd is om!' : 'Klaar!';
    var list = $('.check-list', s);
    list.textContent = '';
    turn.words.forEach(function (w) {
      var label = el('label', 'check');
      var box = el('input');
      box.type = 'checkbox';
      box.addEventListener('change', updateCheck);
      label.appendChild(box);
      label.appendChild(el('span', '', w));
      list.appendChild(label);
    });
    updateCheck();
    go('od-check');
  }

  function checkedCount() {
    return document.querySelectorAll('.check-list input:checked').length;
  }
  function updateCheck() {
    $('[data-action="od-confirm"]').textContent = 'Bevestig · ' + points(checkedCount());
  }

  function confirmTurn() {
    var t = teams[turn.team];
    t.score += checkedCount();
    if (t.score >= WIN_SCORE) { showWinner(); return; }
    t.turns++;
    turn.team = 1 - turn.team;
    showReady();
  }

  function showWinner() {
    var s = screenEl('od-winner');
    $('h2', s).textContent = teamName(turn.team) + ' wint!';
    $('.lead', s).textContent = 'Met ' + points(teams[turn.team].score) + '. Gefeliciteerd!';
    renderScores($('.scores', s));
    go('od-winner');
  }

  /* ---------- Eindsignaal en scherm aanhouden ---------- */

  function signal() {
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (_) {}
    try {
      var ctx = App.ensureContext();
      [0, 0.25, 0.5].forEach(function (at) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        var t = ctx.currentTime + at;
        osc.type = 'square';
        osc.frequency.value = 740;
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.2);
      });
    } catch (_) { /* geen geluid: het scherm wisselt sowieso */ }
  }

  var wakeLock = null;
  function keepAwake(on) {
    if (!on) {
      if (wakeLock) wakeLock.release().catch(function () {});
      wakeLock = null;
      return;
    }
    if (!navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      if (timer) wakeLock = lock; else lock.release().catch(function () {});
    }).catch(function () {});
  }

  /* ---------- Knoppen ---------- */

  function guarded(fn) {
    return function (btn) { if (Date.now() - lastSwitch >= TAP_GUARD_MS) fn(btn); };
  }

  function openSetup() { renderSetup(); go('od-setup'); }

  App.addActions({
    'open-omschrijven': openSetup,
    'od-add': function (btn) {
      var team = teams[btn.dataset.index];
      if (team.players.length >= MAX_PLAYERS) return;
      team.players.push('');
      renderSetup();
    },
    'od-remove': function (btn) {
      var team = teams[btn.dataset.index];
      if (team.players.length <= MIN_PLAYERS) return;
      team.players.splice(btn.dataset.player, 1);
      renderSetup();
    },
    'od-start': guarded(function () { save(); startGame(); }),
    'od-turn': guarded(startTurn),
    'od-early': guarded(function () { endTurn(false); }),
    'od-confirm': guarded(confirmTurn),
    'od-again': guarded(startGame),
    'od-teams': guarded(openSetup),
    'od-abort': function () {
      if (window.confirm('Spel stoppen? De punten worden gewist.')) { stopTimer(); openSetup(); }
    }
  });
})();
