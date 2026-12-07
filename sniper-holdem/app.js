/* Sniper Hold'em — Jogo do Diabo 2ª temporada (jogo da prisão)
   Estático, sem framework. Núcleo puro (testável em Node) + UI do navegador.
   Regras: 40 cartas 1-10 (4 cópias), 2-5 jogadores, 60 fichas, ante 1,
   2 privadas + 4 compartilhadas (2+2), apostas fixas 1 e 2, sem check,
   sem aumentos (só pagar ou desistir), snipe antes do showdown,
   SAFE com 75 fichas (a sobra vai para quem continua),
   último eliminado. Morte súbita na rodada 40: vence quem tiver mais fichas. */
'use strict';

/* Morte súbita: se ninguém vencer até esta rodada, vence quem tiver mais
   fichas ao fim dela (empate no topo: o humano vence o desempate). */
var SUDDEN_DEATH_ROUND = 40;

/* ================= NÚCLEO PURO ================= */

var CATEGORIES = [
  null,
  { key: 'high',     name: 'Carta alta' },
  { key: 'pair',     name: 'Par' },
  { key: 'twopair',  name: 'Dois pares' },
  { key: 'trips',    name: 'Trinca' },
  { key: 'straight', name: 'Straight' },
  { key: 'full',     name: 'Full house' },
  { key: 'quads',    name: 'Quadra' },
];
var CAT_BY_KEY = {};
CATEGORIES.forEach(function (c, i) { if (c) CAT_BY_KEY[c.key] = i; });

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildDeck() {
  var d = [];
  for (var n = 1; n <= 10; n++) for (var k = 0; k < 4; k++) d.push(n);
  return d;
}

function shuffle(deck, rng) {
  var a = deck.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(rng() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function countsOf(cards) {
  var c = {};
  cards.forEach(function (v) { c[v] = (c[v] || 0) + 1; });
  return c;
}
function desc(a, b) { return b - a; }

/* Avalia exatamente 5 cartas. Retorna {category, tiebreak, top, label}. */
function evaluateFive(cards) {
  var vals = cards.slice().sort(desc);
  var c = countsOf(cards);
  var groups = Object.keys(c).map(function (k) {
    return { rank: +k, count: c[k] };
  }).sort(function (a, b) { return (b.count - a.count) || (b.rank - a.rank); });
  var distinct = Object.keys(c).map(Number).sort(desc);
  var isStraight = distinct.length === 5 && (distinct[0] - distinct[4] === 4);

  var kickers = function (usedRanks) {
    return vals.filter(function (v) { return usedRanks.indexOf(v) === -1; });
  };

  if (groups[0].count === 4) {
    var q = groups[0].rank;
    return { category: 7, tiebreak: [q].concat(kickers([q])), top: q,
      label: 'Quadra de ' + q };
  }
  if (groups[0].count === 3 && groups[1] && groups[1].count === 2) {
    var t = groups[0].rank, p = groups[1].rank;
    return { category: 6, tiebreak: [t, p], top: t,
      label: 'Full house de ' + t + ' com ' + p };
  }
  if (isStraight) {
    var hi = distinct[0];
    return { category: 5, tiebreak: [hi], top: hi, label: 'Straight até ' + hi };
  }
  if (groups[0].count === 3) {
    var t3 = groups[0].rank;
    return { category: 4, tiebreak: [t3].concat(kickers([t3])), top: t3,
      label: 'Trinca de ' + t3 };
  }
  if (groups[0].count === 2 && groups[1] && groups[1].count === 2) {
    var hp = groups[0].rank, lp = groups[1].rank;
    return { category: 3, tiebreak: [hp, lp].concat(kickers([hp, lp])), top: hp,
      label: 'Dois pares: ' + hp + ' e ' + lp };
  }
  if (groups[0].count === 2) {
    var pr = groups[0].rank;
    return { category: 2, tiebreak: [pr].concat(kickers([pr])), top: pr,
      label: 'Par de ' + pr };
  }
  return { category: 1, tiebreak: vals.slice(), top: vals[0],
    label: 'Carta alta ' + vals[0] };
}

/* Melhor mão de 5 entre 6 cartas (2 privadas + 4 compartilhadas). */
function evaluateBest(cards6) {
  var best = null;
  for (var skip = 0; skip < cards6.length; skip++) {
    var five = cards6.filter(function (_, i) { return i !== skip; });
    var ev = evaluateFive(five);
    if (!best || compareEval(ev, best) > 0) best = ev;
  }
  return best;
}

/* Compara por categoria e números da mão. >0 se a vence b. */
function compareEval(a, b) {
  if (a.category !== b.category) return a.category - b.category;
  var n = Math.max(a.tiebreak.length, b.tiebreak.length);
  for (var i = 0; i < n; i++) {
    var d = (a.tiebreak[i] || 0) - (b.tiebreak[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

/* Descrição parcial (menos de 5 cartas reveladas) + força 0-100 p/ bots e dica. */
function describePartial(cards) {
  var c = countsOf(cards);
  var groups = Object.keys(c).map(function (k) {
    return { rank: +k, count: c[k] };
  }).sort(function (a, b) { return (b.count - a.count) || (b.rank - a.rank); });
  var distinct = Object.keys(c).map(Number).sort(desc);
  var maxRun = 1, run = 1;
  var asc = distinct.slice().sort(function (a, b) { return a - b; });
  for (var i = 1; i < asc.length; i++) {
    run = (asc[i] === asc[i - 1] + 1) ? run + 1 : 1;
    maxRun = Math.max(maxRun, run);
  }
  var hi = distinct[0] || 0;
  if (groups[0] && groups[0].count === 4)
    return { label: 'Quadra de ' + groups[0].rank, score: 100 };
  if (groups[0] && groups[0].count === 3)
    return { label: 'Trinca de ' + groups[0].rank, score: 85 };
  if (groups[0] && groups[0].count === 2 && groups[1] && groups[1].count === 2)
    return { label: 'Dois pares: ' + groups[0].rank + ' e ' + groups[1].rank, score: 75 };
  if (groups[0] && groups[0].count === 2)
    return { label: 'Par de ' + groups[0].rank, score: 45 + groups[0].rank * 3 };
  if (maxRun >= 4)
    return { label: 'Sequência de 4 — straight quase lá', score: 70 };
  if (maxRun === 3)
    return { label: 'Sequência de 3 — straight possível', score: 52 };
  return { label: 'Carta alta ' + hi, score: hi * 4 };
}

/* Palpite visível só com as cartas compartilhadas (o que um bot "vê" na mesa). */
function visibleGuessFromShared(shared) {
  var c = countsOf(shared);
  var groups = Object.keys(c).map(function (k) {
    return { rank: +k, count: c[k] };
  }).sort(function (a, b) { return (b.count - a.count) || (b.rank - a.rank); });
  var distinct = Object.keys(c).map(Number).sort(function (a, b) { return a - b; });
  var maxRun = 1, run = 1, runHi = distinct[0] || 0;
  for (var i = 1; i < distinct.length; i++) {
    if (distinct[i] === distinct[i - 1] + 1) { run++; runHi = distinct[i]; }
    else run = 1;
    maxRun = Math.max(maxRun, run);
  }
  if (groups[0] && groups[0].count === 3)
    return { category: CAT_BY_KEY.trips, top: groups[0].rank, strength: 0.75 };
  if (groups[0] && groups[0].count === 2 && groups[1] && groups[1].count === 2)
    return { category: CAT_BY_KEY.twopair, top: groups[0].rank, strength: 0.6 };
  if (groups[0] && groups[0].count === 2)
    return { category: CAT_BY_KEY.pair, top: groups[0].rank, strength: 0.4 };
  if (maxRun >= 4)
    return { category: CAT_BY_KEY.straight, top: runHi, strength: 0.65 };
  if (maxRun === 3)
    // A carta 11 não existe: uma sequência de 3 terminada em 10 só pode
    // virar straight até 10 (ex.: compartilhadas [8,9,10,6]).
    return { category: CAT_BY_KEY.straight, top: Math.min(runHi + 1, 10), strength: 0.2 };
  return null;
}

/* Resolve o showdown.
   hands: [{id, name, priv:[a,b]}] (ainda na mão), shared:[4], snipes:[{by,target,category,top}]
   Retorna {evals, sniped:{id:true}, snipeResults, winners, allSniped}. */
function resolveShowdown(hands, shared, snipes) {
  var evals = {};
  hands.forEach(function (h) {
    var ev = evaluateBest(h.priv.concat(shared));
    var priv = h.priv.slice().sort(desc);
    ev.privHi = priv[0]; ev.privLo = priv[1];
    evals[h.id] = ev;
  });
  var sniped = {};
  var snipeResults = (snipes || []).map(function (s) {
    var ev = evals[s.target];
    var correct = !!ev && ev.category === s.category && ev.top === s.top;
    if (correct) sniped[s.target] = true;
    return { by: s.by, target: s.target, category: s.category, top: s.top,
      correct: correct };
  });
  var pool = hands.filter(function (h) { return !sniped[h.id]; });
  var allSniped = pool.length === 0;
  if (allSniped) return { evals: evals, sniped: sniped, snipeResults: snipeResults,
    winners: hands.slice(), allSniped: true }; // regra: todas snipadas = pote dividido
  function cmp(h1, h2) {
    var a = evals[h1.id], b = evals[h2.id];
    var d = compareEval(a, b);
    if (d !== 0) return d;
    if (a.privHi !== b.privHi) return a.privHi - b.privHi;
    return a.privLo - b.privLo;
  }
  var best = pool.slice().sort(cmp).pop();
  var winners = pool.filter(function (h) { return cmp(h, best) === 0; });
  return { evals: evals, sniped: sniped, snipeResults: snipeResults,
    winners: winners, allSniped: allSniped };
}

/* Divide o pote entre os vencedores; sobra de 1 em 1 na ordem dada. */
function splitPot(pot, winners) {
  var share = Math.floor(pot / winners.length);
  var rest = pot - share * winners.length;
  var out = {};
  winners.forEach(function (w, i) { out[w.id] = share + (i < rest ? 1 : 0); });
  return out;
}

/* Fim de rodada: SAFE + eliminação, com a sobra do SAFE distribuída.
   Quem chega a 75 paga 75 e fica SAFE; o que passar de 75 não some:
   é distribuído 1 a 1 entre os jogadores que continuam — primeiro
   1 ficha para quem estiver com 0 (e escapa da eliminação) e o resto
   em rodízio. Retorna os eventos [{type:'safe'|'eliminated', ...}]
   para o log da UI / do simulador. */
function settleRoundEnd(players) {
  var events = [];
  var surplus = 0;
  players.forEach(function (p) {
    if (!p.safe && !p.eliminated && p.chips >= 75) {
      var extra = p.chips - 75;
      surplus += extra;
      p.chips = 0;
      p.safe = true;
      events.push({ type: 'safe', id: p.id, name: p.name, surplus: extra });
    }
  });
  if (surplus > 0) {
    var recipients = players.filter(function (p) { return !p.safe && !p.eliminated; });
    recipients.forEach(function (p) {
      if (surplus > 0 && p.chips <= 0) { p.chips += 1; surplus -= 1; }
    });
    var i = 0;
    while (surplus > 0 && recipients.length) {
      recipients[i % recipients.length].chips += 1;
      surplus -= 1;
      i++;
    }
  }
  players.forEach(function (p) {
    if (!p.safe && !p.eliminated && p.chips <= 0) {
      p.chips = 0;
      p.eliminated = true;
      events.push({ type: 'eliminated', id: p.id, name: p.name });
    }
  });
  return events;
}

/* Morte súbita: decide a partida ao fim da rodada-limite pelo maior stack.
   players: todos; active: só quem continua. Empate no topo: o humano
   (primeiro da lista) vence o desempate. Retorna null se não houver
   jogadores ativos. */
function suddenDeathResult(players, active, round) {
  if (!active.length) return null;
  var leader = active.slice().sort(function (a, b) { return b.chips - a.chips; })[0];
  var humanWins = leader.id === players[0].id;
  return {
    over: true,
    winner: humanWins ? 'human' : 'bots',
    win: humanWins,
    reason: humanWins
      ? 'Morte súbita na rodada ' + round + ': você tinha mais fichas (' + leader.chips + ').'
      : 'Morte súbita na rodada ' + round + ': ' + leader.name + ' tinha mais fichas (' + leader.chips + ').',
  };
}

/* ---- Bots ---- */

/* Paga a aposta? score = força parcial (0-100). */
function botShouldPay(score, stake, chips, round, rng) {
  if (stake <= 0 || chips <= 0) return true; // all-in: segue de graça
  var threshold = round === 1 ? 42 : 52;
  if (score >= threshold) return true;
  if (rng() < 0.12) return true; // blefe
  if (stake === 1 && score >= 30 && rng() < 0.35) return true; // aposta barata
  return false;
}

/* Escolhe um snipe (ou null = passar). Alvos: jogadores ainda na mão. */
function botChooseSnipe(botId, targets, shared, rng) {
  var guess = visibleGuessFromShared(shared);
  if (!guess || !targets.length) return null;
  // Defesa: um palpite fora de 1-10 (ex.: carta 11) nunca é válido.
  if (typeof guess.top !== 'number' || guess.top < 1 || guess.top > 10) return null;
  if (!CATEGORIES[guess.category]) return null;
  var p = guess.strength;
  if (rng() > p) return null;
  var target = targets[Math.floor(rng() * targets.length)];
  // Com um par na mesa, às vezes o bot aposta que o adversário tem a trinca.
  var category = guess.category, top = guess.top;
  if (category === CAT_BY_KEY.pair && rng() < 0.35) category = CAT_BY_KEY.trips;
  return { by: botId, target: target.id, category: category, top: top };
}

/* ---- Simulador headless (Node): partida inteira só com bots ---- */
function simulateMatch(numPlayers, seed) {
  var rng = mulberry32(seed || 1);
  var players = [];
  for (var i = 0; i < numPlayers; i++) {
    players.push({ id: 'p' + i, name: i === 0 ? 'Você' : 'Robô ' + i,
      chips: 60, safe: false, eliminated: false });
  }
  var round = 0, log = [];
  function active() { return players.filter(function (p) { return !p.safe && !p.eliminated; }); }
  function endCheck() {
    var me = players[0];
    if (me.safe) return { over: true, winner: 'human', reason: 'Você juntou 75 fichas e ficou SAFE.' };
    if (me.eliminated) return { over: true, winner: 'bots', reason: 'Você ficou com 0 fichas e foi eliminado.' };
    var bots = players.slice(1);
    var botsActive = bots.filter(function (b) { return !b.safe && !b.eliminated; });
    if (botsActive.length === 0) {
      var allZeroed = bots.every(function (b) { return b.eliminated; });
      if (allZeroed) return { over: true, winner: 'human', reason: 'Você zerou todos os robôs.' };
      return { over: true, winner: 'bots', reason: 'Todos os robôs ficaram SAFE; você é o último e está eliminado.' };
    }
    // Morte súbita: ninguém venceu até a rodada-limite — vence o maior stack.
    if (round >= SUDDEN_DEATH_ROUND) {
      var sd = suddenDeathResult(players, active(), round);
      if (sd) return { over: true, winner: sd.winner, reason: sd.reason };
    }
    return { over: false };
  }
  while (round < 300) {
    var chk = endCheck();
    if (chk.over) {
      return { winner: chk.winner, reason: chk.reason, rounds: round,
        chips: players.map(function (p) { return { name: p.name, chips: p.chips, safe: p.safe, eliminated: p.eliminated }; }),
        log: log };
    }
    round++;
    if (round === SUDDEN_DEATH_ROUND)
      log.push('Rodada ' + round + ': morte súbita — vence quem tiver mais fichas ao fim dela.');
    var act = active();
    if (act.length < 2) break;
    var deck = shuffle(buildDeck(), rng);
    var pot = 0;
    var hands = {};
    act.forEach(function (p) {
      p.chips -= 1; pot += 1;
      hands[p.id] = { id: p.id, name: p.name, priv: [deck.pop(), deck.pop()], folded: false };
    });
    var shared = [deck.pop(), deck.pop(), deck.pop(), deck.pop()];
    var inHand = act.slice();
    var endedEarly = false;
    [1, 2].forEach(function (betRound) {
      if (endedEarly) return;
      var stake = betRound === 1 ? 1 : 2;
      var revealed = betRound === 1 ? shared.slice(0, 2) : shared;
      inHand.slice().forEach(function (p) {
        if (endedEarly) return;
        if (p.chips <= 0) return; // all-in segue
        // O teto da aposta é recalculado a cada decisão: se o menor stack
        // desistiu, a aposta volta a subir para quem resta na mão.
        var withChips = inHand.filter(function (q) { return q.chips > 0; });
        var eff = withChips.length
          ? Math.min(stake, Math.min.apply(null, withChips.map(function (q) { return q.chips; })))
          : 0;
        var score = describePartial(hands[p.id].priv.concat(revealed)).score;
        if (botShouldPay(score, eff, p.chips, betRound, rng)) {
          p.chips -= eff; pot += eff;
        } else {
          hands[p.id].folded = true;
          inHand = inHand.filter(function (q) { return q.id !== p.id; });
          if (!endedEarly && inHand.length === 1) {
            inHand[0].chips += pot;
            log.push('Rodada ' + round + ': ' + inHand[0].name + ' levou ' + pot + ' (todos desistiram).');
            pot = 0;
            endedEarly = true;
          }
        }
      });
      if (!endedEarly && inHand.length === 1) {
        inHand[0].chips += pot;
        log.push('Rodada ' + round + ': ' + inHand[0].name + ' levou ' + pot + ' (todos desistiram).');
        endedEarly = true;
      }
    });
    if (!endedEarly) {
      var snipes = [];
      inHand.forEach(function (p) {
        var targets = inHand.filter(function (q) { return q.id !== p.id; });
        var s = botChooseSnipe(p.id, targets, shared, rng);
        if (s) snipes.push(s);
      });
      var res = resolveShowdown(inHand.map(function (p) { return hands[p.id]; }), shared, snipes);
      var shares = splitPot(pot, res.winners);
      res.winners.forEach(function (w) {
        var pl = players.filter(function (x) { return x.id === w.id; })[0];
        pl.chips += shares[w.id];
      });
      log.push('Rodada ' + round + ': pote ' + pot + ' -> ' +
        res.winners.map(function (w) { return w.name; }).join(', ') +
        (res.allSniped ? ' (todas snipadas — pote dividido)' : '') + '.');
    }
    settleRoundEnd(players).forEach(function (ev) {
      if (ev.type === 'safe') {
        log.push(ev.name + ' ficou SAFE.' +
          (ev.surplus > 0 ? ' (sobra de ' + ev.surplus + ' distribuída.)' : ''));
      } else if (ev.type === 'eliminated') {
        log.push(ev.name + ' eliminado.');
      }
    });
  }
  return { winner: 'timeout', reason: 'Partida não terminou em 300 rodadas.',
    rounds: round,
    chips: players.map(function (p) { return { name: p.name, chips: p.chips, safe: p.safe, eliminated: p.eliminated }; }),
    log: log };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CATEGORIES: CATEGORIES, CAT_BY_KEY: CAT_BY_KEY,
    buildDeck: buildDeck, shuffle: shuffle, mulberry32: mulberry32,
    evaluateFive: evaluateFive, evaluateBest: evaluateBest,
    compareEval: compareEval, describePartial: describePartial,
    visibleGuessFromShared: visibleGuessFromShared,
    resolveShowdown: resolveShowdown, splitPot: splitPot,
    settleRoundEnd: settleRoundEnd, suddenDeathResult: suddenDeathResult,
    SUDDEN_DEATH_ROUND: SUDDEN_DEATH_ROUND,
    botShouldPay: botShouldPay, botChooseSnipe: botChooseSnipe,
    simulateMatch: simulateMatch,
  };
}

/* ================= UI DO NAVEGADOR ================= */
if (typeof document !== 'undefined') (function () {
  'use strict';
  var BOT_NAMES = ['Sombra', 'Tubarão', 'Dama de Copas', 'Fantasma'];
  var $ = function (id) { return document.getElementById(id); };
  var G = null; // estado da partida
  var timers = [];

  function later(fn, ms) {
    var t = setTimeout(function () { if (G && !G.over) fn(); }, ms);
    timers.push(t);
  }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    setTimeout(function () { el.classList.add('hidden'); }, 2600);
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function log(msg) {
    G.log.unshift(msg);
    if (G.log.length > 40) G.log.pop();
    $('log').innerHTML = G.log.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('');
  }
  function cardHTML(v, mini) {
    if (v === null || v === undefined)
      return '<div class="pcard empty' + (mini ? ' mini' : '') + '">?</div>';
    return '<div class="pcard' + (mini ? ' mini' : '') + '"><span class="num">' + v +
      '</span><span class="sub">SNIPER</span></div>';
  }
  function backHTML(mini) {
    return '<div class="pcard back' + (mini ? ' mini' : '') + '"><span class="num">🎯</span></div>';
  }
  function catName(cat) { return CATEGORIES[cat].name; }
  function snipeText(s) {
    return catName(s.category) + (s.category === CAT_BY_KEY.full
      ? ' de ' + s.top
      : s.category === CAT_BY_KEY.straight ? ' até ' + s.top : ' de ' + s.top);
  }

  /* ---------- setup ---------- */
  function show(id) {
    ['screen-setup', 'screen-game', 'screen-end'].forEach(function (s) {
      $(s).classList.toggle('hidden', s !== id);
    });
    window.scrollTo(0, 0);
  }
  function openHowto() { $('howto-overlay').classList.remove('hidden'); }
  function closeHowto() { $('howto-overlay').classList.add('hidden'); }

  function startGame() {
    clearTimers();
    var n = parseInt($('player-count').value, 10) || 5;
    var youName = ($('name-you').value || 'Você').trim().slice(0, 20) || 'Você';
    G = {
      players: [], round: 0, pot: 0, shared: [], deck: [],
      phase: 'setup', turnOrder: [], turnPos: 0, acted: {},
      betStake: 0, betEff: 0, snipes: [], log: [], over: false,
      showdown: null, startIdx: 0,
    };
    G.players.push({ id: 'p0', name: youName, isBot: false, chips: 60,
      safe: false, eliminated: false, priv: [], folded: false, paid: 0 });
    for (var i = 1; i < n; i++) {
      G.players.push({ id: 'p' + i, name: BOT_NAMES[i - 1] || ('Robô ' + i),
        isBot: true, chips: 60, safe: false, eliminated: false,
        priv: [], folded: false, paid: 0 });
    }
    $('log').innerHTML = '';
    show('screen-game');
    log('Partida com ' + n + ' jogadores. Boa sorte, ' + youName + '!');
    nextRound();
  }

  function activePlayers() {
    return G.players.filter(function (p) { return !p.safe && !p.eliminated; });
  }
  function inHandPlayers() {
    return G.turnOrder.filter(function (p) { return !p.folded; });
  }

  /* ---------- rodada ---------- */
  function nextRound() {
    $('showdown-card').classList.add('hidden');
    $('action-card').classList.remove('hidden'); // reaparece após o showdown
    var act = activePlayers();
    if (act.length < 2) { endMatch(); return; }
    G.round++;
    G.pot = 0;
    G.shared = [];
    G.snipes = [];
    G.showdown = null;
    G.deck = shuffle(buildDeck(), Math.random);
    act.forEach(function (p) {
      p.priv = [G.deck.pop(), G.deck.pop()];
      p.folded = false; p.paid = 0;
      p.chips -= 1; G.pot += 1; // ante
    });
    G.shared = [G.deck.pop(), G.deck.pop()];
    G.phase = 'bet1';
    G.startIdx = (G.round - 1) % act.length;
    G.turnOrder = act.slice(G.startIdx).concat(act.slice(0, G.startIdx));
    log('Rodada ' + G.round + ': ante de 1 ficha. 2 cartas compartilhadas reveladas.');
    if (G.round === SUDDEN_DEATH_ROUND)
      log('Morte súbita: última rodada — vence quem tiver mais fichas ao fim dela (empate: você vence).');
    startBettingRound(1);
    render();
  }

  function effectiveStake(stake) {
    var withChips = inHandPlayers().filter(function (p) { return p.chips > 0; });
    if (!withChips.length) return 0;
    return Math.min(stake, Math.min.apply(null, withChips.map(function (p) { return p.chips; })));
  }

  function startBettingRound(betRound) {
    G.phase = betRound === 1 ? 'bet1' : 'bet2';
    G.betStake = betRound === 1 ? 1 : 2;
    G.betEff = effectiveStake(G.betStake);
    G.turnPos = 0;
    G.acted = {};
    if (betRound === 2) {
      G.shared.push(G.deck.pop(), G.deck.pop());
      log('Mais 2 cartas compartilhadas reveladas. Aposta da rodada: ' + G.betEff + ' ficha(s).');
    } else {
      log('Aposta da rodada: ' + G.betEff + ' ficha(s) — pague ou desista.');
    }
    render();
    advanceBetting();
  }

  function currentActor() { return G.turnOrder[G.turnPos]; }

  function advanceBetting() {
    if (G.over) return;
    // O teto da aposta é recalculado a cada vez: se o menor stack desistiu,
    // a aposta volta a subir para quem resta na mão.
    G.betEff = effectiveStake(G.betStake);
    // Pula quem já agiu, desistiu ou está all-in.
    while (G.turnPos < G.turnOrder.length) {
      var p = currentActor();
      if (!p.folded && !G.acted[p.id] && p.chips > 0) break;
      if (!p.folded && !G.acted[p.id] && p.chips <= 0) {
        G.acted[p.id] = true;
        log(p.name + ' está all-in e segue na mão.');
      }
      G.turnPos++;
    }
    if (G.turnPos >= G.turnOrder.length) { endBettingRound(); return; }
    var actor = currentActor();
    if (inHandPlayers().length === 1) { endBettingRound(); return; }
    render();
    if (actor.isBot) {
      $('action-title').textContent = 'Vez de ' + actor.name;
      $('action-area').innerHTML = '<div class="waiting">' + esc(actor.name) +
        ' está pensando<span class="dots"></span></div>';
      later(function () { botBet(actor); }, 650 + Math.random() * 600);
    } else {
      $('action-title').textContent = 'Sua vez — pague ' + G.betEff + ' ou desista';
      $('action-area').innerHTML =
        '<div class="actions">' +
        '<button id="btn-pay" class="btn btn-gold btn-big">💰 Pagar ' + G.betEff +
        ' ficha(s)</button>' +
        '<button id="btn-fold" class="btn btn-danger btn-big">✖ Desistir da mão</button>' +
        '</div>' +
        '<p class="hint center">Pote: ' + G.pot + ' fichas • Não há check nesta rodada.</p>';
      $('btn-pay').onclick = function () { humanBet(false); };
      $('btn-fold').onclick = function () { humanBet(true); };
    }
  }

  function applyBet(p, fold) {
    G.acted[p.id] = true;
    G.turnPos++;
    if (fold) {
      p.folded = true;
      log(p.name + ' desistiu.');
    } else {
      var pay = Math.min(G.betEff, p.chips);
      p.chips -= pay; p.paid += pay; G.pot += pay;
      log(p.name + ' pagou ' + pay + ' ficha(s).');
    }
    if (inHandPlayers().length === 1) { endBettingRound(); return; }
    render();
    advanceBetting();
  }

  function humanBet(fold) {
    var me = G.players[0];
    if (G.phase !== 'bet1' && G.phase !== 'bet2') return;
    if (currentActor() !== me || G.acted[me.id]) return;
    applyBet(me, fold);
  }

  function botBet(bot) {
    if (G.over || G.acted[bot.id]) return;
    var revealed = G.phase === 'bet1' ? G.shared.slice(0, 2) : G.shared;
    var score = describePartial(bot.priv.concat(revealed)).score;
    var pay = botShouldPay(score, G.betEff, bot.chips, G.phase === 'bet1' ? 1 : 2, Math.random);
    applyBet(bot, !pay);
  }

  function endBettingRound() {
    var alive = inHandPlayers();
    if (alive.length === 1) {
      var w = alive[0];
      var amount = G.pot;
      w.chips += G.pot;
      log(w.name + ' levou ' + G.pot + ' fichas — todos os outros desistiram.');
      toast(w.name + ' levou o pote (' + G.pot + ' 🪙)');
      G.pot = 0;
      // Sem showdown aqui: mostra o card de resultado com o botão
      // "Próxima rodada" ANTES de finishRound(), senão a tela trava
      // (o botão mora dentro desse card escondido).
      renderFoldWin(w, amount);
      finishRound();
      return;
    }
    if (G.phase === 'bet1') { startBettingRound(2); return; }
    startSnipePhase();
  }

  /* Resultado da rodada encerrada por desistência: mostra o card de
     resultado (com o botão "Próxima rodada") sem revelar as mãos. */
  function renderFoldWin(winner, amount) {
    G.phase = 'foldwin';
    $('showdown-result').innerHTML =
      '<div class="winner-banner">' + esc(winner.name) + ' venceu a rodada!</div>' +
      '<div class="showdown-row winner"><span>🏆 ' + esc(winner.name) +
      ' levou o pote</span><span>' + amount + ' 🪙</span></div>' +
      '<p class="hint center">Todos os outros desistiram — sem showdown.</p>';
    $('showdown-card').classList.remove('hidden');
    $('action-title').textContent = 'Fim da rodada';
    $('action-area').innerHTML =
      '<p class="turn-note">Confira o resultado e avance para a próxima rodada.</p>';
  }

  /* ---------- snipe ---------- */
  function startSnipePhase() {
    G.phase = 'snipe';
    G.turnPos = 0;
    G.acted = {};
    log('Fase do snipe: cada jogador pode adivinhar a mão de um adversário.');
    render();
    advanceSnipe();
  }

  function advanceSnipe() {
    if (G.over) return;
    while (G.turnPos < G.turnOrder.length) {
      var p = currentActor();
      if (!p.folded && !G.acted[p.id]) break;
      G.turnPos++;
    }
    if (G.turnPos >= G.turnOrder.length) { doShowdown(); return; }
    var actor = currentActor();
    render();
    if (actor.isBot) {
      $('action-title').textContent = 'Snipe — vez de ' + actor.name;
      $('action-area').innerHTML = '<div class="waiting">' + esc(actor.name) +
        ' está de olho nas mãos<span class="dots"></span></div>';
      later(function () { botSnipe(actor); }, 700 + Math.random() * 700);
    } else {
      renderHumanSnipe(actor);
    }
  }

  function renderHumanSnipe(me) {
    $('action-title').textContent = '🎯 Sua vez de snipar (ou passar)';
    var targets = inHandPlayers().filter(function (p) { return p.id !== me.id; });
    var guess = visibleGuessFromShared(G.shared);
    var hint = guess
      ? 'Na mesa há indício de <strong>' + esc(snipeText(guess)) + '</strong> — alguém pode ter essa mão.'
      : 'A mesa não mostra uma mão óbvia. Arrisque ou passe.';
    var opts = targets.map(function (p) {
      return '<option value="' + p.id + '">' + esc(p.name) + '</option>';
    }).join('');
    var types = Object.keys(CAT_BY_KEY).map(function (k) {
      return '<option value="' + CAT_BY_KEY[k] + '">' + CATEGORIES[CAT_BY_KEY[k]].name + '</option>';
    }).join('');
    var nums = '';
    for (var n = 1; n <= 10; n++) nums += '<option value="' + n + '">' + n + '</option>';
    $('action-area').innerHTML =
      '<p class="turn-note">' + hint + '</p>' +
      '<div class="snipe-form">' +
      '<label class="field"><span>Snipar a mão de</span><select id="snipe-target">' + opts + '</select></label>' +
      '<label class="field"><span>Tipo da mão</span><select id="snipe-type">' + types + '</select></label>' +
      '<label class="field"><span>Número principal</span><select id="snipe-top">' + nums + '</select></label>' +
      '<label class="field"><span>&nbsp;</span><span class="hint">Ex.: straight até 8, full house de 7 (vale a trinca).</span></label>' +
      '</div>' +
      '<div class="actions">' +
      '<button id="btn-snipe" class="btn btn-gold btn-big">🎯 Snipar!</button>' +
      '<button id="btn-pass-snipe" class="btn btn-outline btn-big">Passar — não snipar</button>' +
      '</div>';
    $('snipe-type').value = guess ? String(guess.category) : String(CAT_BY_KEY.pair);
    $('snipe-top').value = guess ? String(guess.top) : '8';
    $('btn-snipe').onclick = function () {
      var s = { by: me.id, target: $('snipe-target').value,
        category: parseInt($('snipe-type').value, 10),
        top: parseInt($('snipe-top').value, 10) };
      recordSnipe(me, s);
    };
    $('btn-pass-snipe').onclick = function () {
      G.acted[me.id] = true; G.turnPos++;
      log('Você passou — não snipou ninguém.');
      render();
      advanceSnipe();
    };
  }

  function botSnipe(bot) {
    if (G.over || G.acted[bot.id]) return;
    var targets = inHandPlayers().filter(function (p) { return p.id !== bot.id; });
    var s = botChooseSnipe(bot.id, targets, G.shared, Math.random);
    if (s) recordSnipe(bot, s);
    else {
      G.acted[bot.id] = true; G.turnPos++;
      log(bot.name + ' passou — não snipou ninguém.');
      render();
      advanceSnipe();
    }
  }

  function recordSnipe(player, s) {
    // Defesa: palpite fora de 1-10 (ex.: carta 11, que não existe) ou com
    // tipo inválido nunca entra no jogo — conta como passe, sem travar a fase.
    var target = s && G.players.filter(function (p) { return p.id === s.target; })[0];
    if (!s || !target || target.id === player.id ||
        typeof s.top !== 'number' || s.top < 1 || s.top > 10 ||
        !CATEGORIES[s.category]) {
      G.acted[player.id] = true;
      G.turnPos++;
      log('⚠️ Snipe inválido de ' + player.name + ' ignorado (número fora de 1–10).');
      if (!player.isBot) toast('Palpite inválido — o número precisa ser de 1 a 10.');
      render();
      advanceSnipe();
      return;
    }
    G.snipes.push(s);
    G.acted[player.id] = true;
    G.turnPos++;
    log('🎯 ' + player.name + ' snipou ' + target.name + ': ' + snipeText(s) + '!');
    render();
    advanceSnipe();
  }

  /* ---------- showdown ---------- */
  function doShowdown() {
    G.phase = 'showdown';
    var hands = inHandPlayers().map(function (p) {
      return { id: p.id, name: p.name, priv: p.priv };
    });
    var res = resolveShowdown(hands, G.shared, G.snipes);
    G.showdown = res;
    var shares = splitPot(G.pot, res.winners);
    res.winners.forEach(function (w) {
      var pl = G.players.filter(function (x) { return x.id === w.id; })[0];
      pl.chips += shares[w.id];
    });
    res.snipeResults.forEach(function (sr) {
      var by = G.players.filter(function (p) { return p.id === sr.by; })[0];
      var tg = G.players.filter(function (p) { return p.id === sr.target; })[0];
      log(sr.correct
        ? '✅ Snipe certo! ' + by.name + ' derrubou a mão de ' + tg.name + ' (' + snipeText(sr) + ').'
        : '❌ Snipe errado de ' + by.name + ' contra ' + tg.name + ' (' + snipeText(sr) + ').');
    });
    var winNames = res.winners.map(function (w) { return w.name; }).join(' e ');
    log((res.allSniped ? 'Todas as mãos foram snipadas — pote dividido! ' : '') +
      winNames + ' levou ' + G.pot + ' fichas' +
      (res.winners.length > 1 ? ' (dividido)' : '') + '.');
    G.pot = 0;
    render();
    renderShowdown();
    finishRound();
  }

  function renderShowdown() {
    var res = G.showdown;
    var rows = inHandPlayers().map(function (p) {
      var ev = res.evals[p.id];
      var isWin = res.winners.some(function (w) { return w.id === p.id; });
      var sniped = !!res.sniped[p.id];
      return '<div class="showdown-row' + (isWin ? ' winner' : '') + '">' +
        '<span>' + (isWin ? '🏆 ' : '') + esc(p.name) + ' — ' + esc(ev.label) +
        ' <span class="hint">(' + p.priv.join(' · ') + ')</span></span>' +
        '<span>' + (sniped ? '<span class="sniped">🎯 snipado</span>' : isWin ? 'vencedor' : '') + '</span>' +
        '</div>';
    }).join('');
    var winNames = res.winners.map(function (w) { return w.name; }).join(' e ');
    $('showdown-result').innerHTML =
      '<div class="winner-banner">' + esc(winNames) + ' venceu a rodada!</div>' + rows;
    $('showdown-card').classList.remove('hidden');
    // O card de ação ficava com o mesmo título "Showdown" e só com uma
    // nota — um painel vazio duplicado. Esconde-o: o resultado mora no
    // card de showdown. nextRound() mostra-o de novo.
    $('action-card').classList.add('hidden');
  }

  /* ---------- fim da rodada / partida ---------- */
  function finishRound() {
    render();
    // SAFE / eliminação (a sobra do SAFE é distribuída — ver settleRoundEnd)
    settleRoundEnd(G.players).forEach(function (ev) {
      if (ev.type === 'safe') {
        log('🛡️ ' + ev.name + ' chegou a 75 fichas, pagou e ficou SAFE!' +
          (ev.surplus > 0 ? ' Sobra de ' + ev.surplus + ' distribuída a quem continua.' : ''));
      } else if (ev.type === 'eliminated') {
        log('💀 ' + ev.name + ' ficou com 0 fichas e foi eliminado!');
      }
    });
    render();
    var end = checkEnd();
    if (end) { later(function () { endMatch(end); }, 900); return; }
    // Segurança anti-travamento: o botão "Próxima rodada" mora dentro de
    // #showdown-card. Se o card estiver escondido por qualquer caminho,
    // mostre-o para a rodada continuar.
    if ($('showdown-card').classList.contains('hidden')) {
      if (!$('showdown-result').innerHTML) {
        $('showdown-result').innerHTML =
          '<div class="winner-banner">Fim da rodada ' + G.round + '</div>';
      }
      $('showdown-card').classList.remove('hidden');
      $('action-title').textContent = 'Fim da rodada';
    }
    $('btn-next-round').onclick = function () { nextRound(); };
  }

  function checkEnd() {
    var me = G.players[0];
    if (me.safe) return { win: true, reason: 'Você juntou 75 fichas, pagou e ficou SAFE. Você venceu a partida!' };
    if (me.eliminated) return { win: false, reason: 'Você ficou com 0 fichas e foi eliminado da partida.' };
    var bots = G.players.slice(1);
    var botsActive = bots.filter(function (b) { return !b.safe && !b.eliminated; });
    if (botsActive.length === 0) {
      var allZeroed = bots.every(function (b) { return b.eliminated; });
      if (allZeroed) return { win: true, reason: 'Você zerou todos os robôs. Você venceu a partida!' };
      return { win: false, reason: 'Todos os robôs ficaram SAFE antes de você. Você é o último que sobrou — e está eliminado.' };
    }
    // Morte súbita: ninguém venceu até a rodada-limite — vence o maior stack.
    if (G.round >= SUDDEN_DEATH_ROUND) {
      var sd = suddenDeathResult(G.players, activePlayers(), G.round);
      if (sd) {
        return { win: sd.win,
          reason: sd.win
            ? sd.reason + ' Você venceu a partida!'
            : sd.reason + ' Você foi eliminado.' };
      }
    }
    return null;
  }

  function endMatch(end) {
    end = end || checkEnd() || { win: false, reason: 'Partida encerrada.' };
    G.over = true;
    clearTimers();
    $('end-emoji').textContent = end.win ? '🏆' : '💀';
    $('end-title').textContent = end.win ? 'Você venceu!' : 'Você foi eliminado!';
    $('end-reason').textContent = end.reason;
    var rows = G.players.map(function (p) {
      var status = p.safe ? '🛡️ SAFE' : p.eliminated ? '💀 Eliminado' : '🪙 ' + p.chips + ' fichas';
      return '<div class="showdown-row"><span>' + esc(p.name) + '</span><span>' + status + '</span></div>';
    }).join('');
    $('end-standings').innerHTML = '<h2 class="section-title">Classificação final</h2>' + rows;
    if (!G._recordSaved) {
      G._recordSaved = true;
      if (typeof window !== 'undefined' && window.DiaboRecords) {
        var me = G.players[0];
        window.DiaboRecords.save('sniper-holdem', { won: !!end.win, best: me.chips, label: me.chips + ' fichas' });
      }
    }
    show('screen-end');
  }

  /* ---------- render ---------- */
  function phaseName() {
    return { bet1: 'Aposta 1', bet2: 'Aposta 2', snipe: 'Snipe 🎯',
      showdown: 'Showdown', foldwin: 'Fim da rodada' }[G.phase] || '—';
  }

  function render() {
    if (!G) return;
    $('round-label').textContent = G.round;
    $('pot-label').textContent = G.pot + ' 🪙';
    $('phase-label').textContent = phaseName();
    var me = G.players[0];
    $('players').innerHTML = G.players.map(function (p) {
      var tag = '';
      if (p.safe) tag = '<span class="tag safe">SAFE</span>';
      else if (p.eliminated) tag = '<span class="tag elim">ELIMINADO</span>';
      else if (p.folded) tag = '<span class="tag fold">DESISTIU</span>';
      else if (p.isBot) tag = '<span class="tag">ROBÔ</span>';
      else tag = '<span class="tag">VOCÊ</span>';
      var cards = '';
      if (p.priv.length && !p.safe && !p.eliminated) {
        var show = G.phase === 'showdown' || p.id === me.id;
        cards = '<div class="pcards">' + (show
          ? p.priv.map(function (v) { return cardHTML(v, true); }).join('')
          : backHTML(true) + backHTML(true)) + '</div>';
      }
      return '<div class="player' + (p.id === me.id ? ' me' : '') +
        (p.folded ? ' folded' : '') + ((p.safe || p.eliminated) ? ' out' : '') + '">' +
        '<div class="pname"><span>' + esc(p.name) + '</span>' + tag + '</div>' +
        '<div class="pchips">🪙 ' + p.chips + ' fichas</div>' +
        '<div class="pbet">' + (p.paid ? 'Pagou ' + p.paid + ' nesta rodada' : '&nbsp;') + '</div>' +
        cards + '</div>';
    }).join('');
    var sharedHTML = '';
    for (var i = 0; i < 4; i++) {
      sharedHTML += G.shared[i] !== undefined ? cardHTML(G.shared[i]) : cardHTML(null);
    }
    $('shared').innerHTML = sharedHTML;
    // O texto depende da fase, não só de quantas cartas há na mesa:
    // com 4 cartas reveladas o jogo pode estar em aposta, snipe ou showdown.
    $('shared-hint').textContent =
      G.phase === 'bet1' ? '2 cartas reveladas — aposte 1 ficha ou desista.' :
      G.phase === 'bet2' ? '4 cartas reveladas — aposte 2 fichas ou desista.' :
      G.phase === 'snipe' ? '4 cartas reveladas — fase do snipe: adivinhe a mão de um adversário.' :
      G.phase === 'showdown' ? 'Showdown — mãos reveladas.' :
      G.phase === 'foldwin' ? 'Rodada encerrada por desistência — sem showdown.' : '—';
    if (me.priv.length) {
      $('my-cards').innerHTML = me.priv.map(function (v) { return cardHTML(v); }).join('');
      var avail = me.priv.concat(G.shared);
      $('my-hand-label').textContent = avail.length >= 5
        ? 'Sua melhor mão: ' + evaluateBest(avail).label
        : 'Por enquanto: ' + describePartial(avail).label;
    } else {
      $('my-cards').innerHTML = '';
      $('my-hand-label').textContent = '—';
    }
  }

  /* ---------- ligações ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    $('btn-start').onclick = startGame;
    $('btn-howto-setup').onclick = openHowto;
    $('btn-howto-game').onclick = openHowto;
    $('btn-howto-close').onclick = closeHowto;
    $('howto-overlay').addEventListener('click', function (e) {
      if (e.target === $('howto-overlay')) closeHowto();
    });
    $('btn-again').onclick = function () { show('screen-setup'); };
  });
})();
