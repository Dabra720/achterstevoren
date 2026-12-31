/* Omschrijf het! – twee teams, 30 seconden, 5 woorden, 30 punten om te winnen (met gelijke beurten). */
(function () {
  'use strict';

  var App = window.App;

  var MIN_PLAYERS = 1;
  var MAX_PLAYERS = 6;
  var WORDS_PER_CARD = 5;
  var MAX_CARDS = 2;        // alles geraden? dan nog een kaart binnen dezelfde 30 seconden
  var DIE = [0, 1, 2];      // optie ‘Kans’: worp gaat van de punten af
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

  /* ---------- Opslag: alleen teamnamen, de optie Kans en de nog niet gebruikte woorden ---------- */

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (_) { return {}; }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        teams: teams.map(function (t) { return { name: t.name, players: t.players }; }),
        deck: deck,
        chance: chance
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

  var chance = stored.chance === true;

  // cards: de kaarten van deze beurt; roll: worp van de dobbelsteen (null = nog niet gegooid)
  var turn = { team: 0, cards: [], roll: null };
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
    if (deck.length < WORDS_PER_CARD) {
      var rest = deck;
      deck = shuffle(window.WOORDEN.filter(function (w) { return rest.indexOf(w) === -1; })).concat(rest);
    }
    var words = deck.splice(-WORDS_PER_CARD);
    save();
    return words;
  }

  /* ---------- Teams maken ---------- */

  function renderSetup() {
    $('.chance-toggle').checked = chance;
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
    var lead = $('.lead', s);
    var behind = teams[0].score - teams[1].score;
    var lastChance = isLastChance();
    lead.classList.toggle('last-chance', lastChance);
    lead.textContent = lastChance
      ? 'Laatste kans! ' + teamName(0) + ' heeft ' + points(teams[0].score) + '. Haal er deze beurt ' + behind + ' voor gelijkspel, of meer om te winnen.'
      : 'Neem de telefoon en zorg dat alleen jij het scherm ziet. De tijd loopt zodra je op start tikt.';
    renderScores($('.scores', s));

    turn.roll = null;
    $('.die-box', s).hidden = !chance;
    $('.die', s).textContent = '?';
    $('.die-text', s).textContent = 'Gooi eerst de dobbelsteen. Wat je gooit, gaat van je punten af.';
    var roll = $('[data-action="od-roll"]', s);
    roll.hidden = !chance;
    roll.disabled = false;
    $('[data-action="od-turn"]', s).hidden = chance;
    go('od-ready');
  }

  // Team 1 begint altijd; haalt dat de 30, dan krijgt team 2 nog één beurt.
  function isLastChance() { return turn.team === 1 && teams[0].score >= WIN_SCORE; }

  /* ---------- Dobbelsteen (optie Kans) ---------- */

  var rolling = null;

  function rollDie() {
    if (rolling || turn.roll !== null) return;
    var s = screenEl('od-ready');
    var die = $('.die', s);
    var result = DIE[Math.floor(Math.random() * DIE.length)];
    var ticks = 0;
    $('[data-action="od-roll"]', s).disabled = true;
    die.classList.add('is-rolling');
    rolling = setInterval(function () {
      if (++ticks < 10) { die.textContent = DIE[ticks % DIE.length]; return; }
      stopRolling();
      turn.roll = result;
      die.textContent = result;
      $('.die-text', s).textContent = result ? (result === 1 ? 'Er gaat ' : 'Er gaan ') + points(result) + ' af.' : 'Geluk! Er gaat niets af.';
      $('[data-action="od-roll"]', s).hidden = true;
      $('[data-action="od-turn"]', s).hidden = false;
      lastSwitch = Date.now();
    }, 80);
  }

  function stopRolling() {
    clearInterval(rolling);
    rolling = null;
    $('.die').classList.remove('is-rolling');
  }

  var timer = null;
  var deadline = 0;

  function startTurn() {
    // Binnen de tik, zodat iOS het eindsignaal straks toestaat.
    try { App.ensureContext(); } catch (_) {}
    App.setAudioSession('playback');

    turn.cards = [];
    var s = screenEl('od-play');
    $('.chip', s).textContent = teamName(turn.team);
    $('h2', s).textContent = currentPlayer() + ', omschrijf!';
    nextCard();

    go('od-play');
    keepAwake(true);
    deadline = Date.now() + TURN_SECONDS * 1000;
    clearInterval(timer);
    timer = setInterval(tick, 100);
    tick();
  }

  function nextCard() {
    var words = drawWords();
    turn.cards.push(words);
    var s = screenEl('od-play');
    var list = $('.word-list', s);
    list.textContent = '';
    words.forEach(function (w) { list.appendChild(el('li', '', w)); });
    $('[data-action="od-guessed"]', s).textContent =
      turn.cards.length < MAX_CARDS ? 'Alles geraden · volgende kaart' : 'Alles geraden · klaar';
    lastSwitch = Date.now();
  }

  function allGuessed() {
    if (turn.cards.length < MAX_CARDS) nextCard(); else endTurn(true);
  }

  function tick() {
    var left = Math.max(0, deadline - Date.now());
    var s = screenEl('od-play');
    $('.timer-num', s).textContent = Math.ceil(left / 1000);
    $('.timer-fill', s).style.transform = 'scaleX(' + left / (TURN_SECONDS * 1000) + ')';
    $('.timer', s).classList.toggle('is-low', left <= 5000);
    if (left <= 0) { signal(); endTurn(false); }
  }

  function stopTimer() {
    clearInterval(timer);
    timer = null;
    keepAwake(false);
  }

  // Eerdere kaarten waren helemaal geraden en staan dus al aangevinkt; de laatste alleen bij allDone.
  function endTurn(allDone) {
    stopTimer();
    var s = screenEl('od-check');
    $('.chip', s).textContent = teamName(turn.team);
    $('h2', s).textContent = allDone ? 'Alles geraden!' : 'Tijd is om!';
    var list = $('.check-list', s);
    list.textContent = '';
    turn.cards.forEach(function (words, c) {
      if (turn.cards.length > 1) list.appendChild(el('p', 'card-label', 'Kaart ' + (c + 1)));
      words.forEach(function (w) {
        var label = el('label', 'check');
        var box = el('input');
        box.type = 'checkbox';
        box.checked = allDone || c < turn.cards.length - 1;
        box.addEventListener('change', updateCheck);
        label.appendChild(box);
        label.appendChild(el('span', '', w));
        list.appendChild(label);
      });
    });
    updateCheck();
    go('od-check');
  }

  function checkedCount() {
    return document.querySelectorAll('.check-list input:checked').length;
  }
  function updateCheck() {
    var n = checkedCount();
    var sum = turn.roll ? n + ' − ' + turn.roll + ' = ' + points(n - turn.roll).replace('-', '−') : points(n);
    $('[data-action="od-confirm"]').textContent = 'Bevestig · ' + sum;
  }

  function confirmTurn() {
    var t = teams[turn.team];
    t.score = Math.max(0, t.score + checkedCount() - (turn.roll || 0));
    t.turns++;
    // Pas na de beurt van team 2 hebben beide teams evenveel beurten gehad.
    if (turn.team === 1 && Math.max(teams[0].score, teams[1].score) >= WIN_SCORE) { showWinner(); return; }
    turn.team = 1 - turn.team;
    showReady();
  }

  function showWinner() {
    var s = screenEl('od-winner');
    var draw = teams[0].score === teams[1].score;
    turn.team = teams[0].score > teams[1].score ? 0 : 1;
    $('.handoff-icon', s).textContent = draw ? '🤝' : '🏆';
    $('h2', s).textContent = draw ? 'Gelijkspel!' : teamName(turn.team) + ' wint!';
    $('.lead', s).textContent = draw
      ? 'Allebei ' + points(teams[0].score) + '. Goed gespeeld!'
      : 'Met ' + points(teams[turn.team].score) + '. Gefeliciteerd!';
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

  $('.chance-toggle').addEventListener('change', function (e) { chance = e.target.checked; });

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
    'od-roll': guarded(rollDie),
    'od-guessed': guarded(allGuessed),
    'od-confirm': guarded(confirmTurn),
    'od-again': guarded(startGame),
    'od-teams': guarded(openSetup),
    'od-abort': function () {
      if (window.confirm('Spel stoppen? De punten worden gewist.')) { stopTimer(); stopRolling(); openSetup(); }
    }
  });
})();
