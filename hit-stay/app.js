'use strict';
/* =====================================================================
   Hit, Stay — The Devil's Plan S3 (semifinal)
   Jogo standalone, sem framework. Lógica pura (testável em Node) +
   interface (só roda quando `document` existe).
   Regras da casa (interpretações documentadas no "Como jogar"):
   - Ante: 1,1,2,2,...,8,8 e a partir da rodada 17 sobe de 5 em 5
     a cada 2 rodadas (13,13,18,18,...), nunca acima do menor stack.
   - Aposta: sem pote paralelo (side pot). Nenhuma aposta total por
     rodada de apostas pode passar do menor stack entre os jogadores
     ainda na mão no início daquela rodada de apostas (o teto é
     recalculado antes da 2ª aposta).
   - Carta revelada: cada jogador recebe 3 cartas viradas para baixo
     e escolhe 1 para revelar aos rivais (os robôs revelam uma
     aleatória); as outras 2 ficam privadas até o showdown.
   - Desempate no showdown: mesma soma e mesma quantidade de cartas
     divide o pote. Se todos estourarem, vence o menor estouro.
   - Estourado pode continuar pedindo carta: só um -1 salva.
   ===================================================================== */

var DECK_COUNTS = { '-1': 7, '1': 7, '2': 6, '3': 5, '4': 4, '5': 3, '6': 2, '7': 1 };
var NUM_PLAYERS = 5;
var START_CHIPS = 30;
var BOT_NAMES = ['Robô Ana', 'Robô Beto', 'Robô Cleo', 'Robô Davi'];
// Trava de segurança: nenhum robô pode pedir mais que N cartas por
// rodada. Sem ela, um robô estourado podia queimar o baralho inteiro
// (20+ HITs) e a rodada travava ~20 s com totais absurdos. O jogo
// legítimo quase nunca passa de 5 HITs por robô/rodada (medido em
// 100 partidas simuladas: máx. 11, e só 0,4% passam de 8).
var MAX_BOT_HITS_PER_ROUND = 8;

/* ---------------- Baralho ---------------- */
function buildDeck() {
  var deck = [];
  Object.keys(DECK_COUNTS).forEach(function (k) {
    var v = Number(k);
    for (var i = 0; i < DECK_COUNTS[k]; i++) deck.push(v);
  });
  return deck;
}
function deckCounts(deck) {
  var c = {};
  deck.forEach(function (v) { c[v] = (c[v] || 0) + 1; });
  return c;
}
function shuffle(deck, rng) {
  rng = rng || Math.random;
  for (var i = deck.length - 1; i > 0; i--) {
    var j = Math.floor(rng() * (i + 1));
    var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
  }
  return deck;
}

/* ---------------- Regras numéricas ---------------- */
function anteForRound(round) {
  if (round <= 16) return Math.ceil(round / 2);
  return 8 + 5 * Math.ceil((round - 16) / 2);
}
function rollLimit(rng) {
  rng = rng || Math.random;
  return 5 + Math.floor(rng() * 8); // dado de 8 lados: 1-8 -> limite 5-12
}
function handSum(hand) {
  return hand.reduce(function (s, c) { return s + c.value; }, 0);
}
function visibleSum(hand) {
  return hand.filter(function (c) { return c.up; })
    .reduce(function (s, c) { return s + c.value; }, 0);
}

/* ---------------- Showdown ---------------- */
// Retorna <0 se a mão `a` é melhor que `b` no limite dado.
function compareHands(a, b, limit) {
  var sa = handSum(a), sb = handSum(b);
  var ba = sa > limit, bb = sb > limit;
  if (ba !== bb) return ba ? 1 : -1;          // não-estourado sempre ganha
  if (!ba) { if (sa !== sb) return sb - sa; } // mais perto do limite
  else { if (sa !== sb) return sa - sb; }     // todos estouraram: menor estouro
  return b.length - a.length;                 // empate na soma: mais cartas
}
function determineWinners(players, limit) {
  var cont = players.filter(function (p) { return !p.out && !p.folded; });
  if (!cont.length) return [];
  var best = cont[0];
  cont.forEach(function (p) {
    if (compareHands(p.hand, best.hand, limit) < 0) best = p;
  });
  return cont.filter(function (p) {
    return compareHands(p.hand, best.hand, limit) === 0;
  });
}

/* ---------------- Estado da partida ---------------- */
function newMatch(playerName) {
  var players = [];
  var names = [playerName || 'Você'].concat(BOT_NAMES);
  for (var i = 0; i < NUM_PLAYERS; i++) {
    players.push({
      id: i, name: names[i], isBot: i > 0,
      chips: START_CHIPS, hand: [], folded: false, stayed: false,
      committed: 0, acted: false, out: false
    });
  }
  return {
    players: players, round: 0, dealer: NUM_PLAYERS - 1,
    pot: 0, ante: 0, limit: 0, deck: [], phase: 'idle',
    turnIdx: 0, currentBet: 0, cap: 0, log: [],
    result: null, matchOver: false, lastActor: null,
    botHits: {} // HITs de cada robô na rodada atual (trava de segurança)
  };
}
function alivePlayers(state) {
  return state.players.filter(function (p) { return !p.out; });
}
function contenders(state) {
  return state.players.filter(function (p) { return !p.out && !p.folded; });
}
function log(state, msg) {
  state.log.unshift(msg);
  if (state.log.length > 40) state.log.length = 40;
}

function startRound(state, rng) {
  rng = rng || Math.random;
  state.round++;
  state.result = null;
  var alive = alivePlayers(state);
  state.dealer = (state.dealer + 1) % NUM_PLAYERS;
  // Ante: nunca acima do menor stack entre os vivos.
  var ante = Math.min(anteForRound(state.round),
    Math.min.apply(null, alive.map(function (p) { return p.chips; })));
  state.ante = ante;
  state.pot = 0;
  alive.forEach(function (p) {
    var pay = Math.min(ante, p.chips);
    p.chips -= pay; state.pot += pay;
  });
  state.limit = rollLimit(rng);
  state.deck = shuffle(buildDeck(), rng);
  state.botHits = {}; // zera a trava de HITs da rodada
  state.players.forEach(function (p) {
    p.hand = []; p.folded = false; p.stayed = false;
    p.committed = 0; p.acted = false;
  });
  // Distribui 3 cartas por jogador vivo, todas viradas para baixo.
  // Cada jogador escolhe 1 para revelar; os robôs revelam na hora.
  for (var n = 0; n < 3; n++) {
    alive.forEach(function (p) {
      p.hand.push({ value: state.deck.pop(), up: false });
    });
  }
  alive.forEach(function (p) {
    if (p.isBot) revealCard(state, p, botRevealChoice(p, state, rng));
  });
  state.phase = 'bet1';
  state.currentBet = 0;
  recalcCap(state);
  state.turnIdx = nextSeat(state, state.dealer);
  log(state, 'Rodada ' + state.round + ': ante ' + ante +
    ' • limite ' + state.limit + ' (🎲) • pote ' + state.pot + '.');
}
// Vira para cima a carta `idx` da mão de `p` (as outras ficam para baixo).
function revealCard(state, p, idx) {
  p.hand.forEach(function (c, i) { c.up = i === idx; });
  return p.hand[idx];
}
// Robô: revela uma das 3 cartas (aleatória — sem informação privilegiada).
function botRevealChoice(p, state, rng) {
  rng = rng || Math.random;
  return Math.floor(rng() * p.hand.length);
}
// Teto da aposta: menor stack entre os jogadores ainda na mão.
// Recalculado no início de cada rodada de apostas.
function recalcCap(state) {
  var cont = contenders(state);
  state.cap = cont.length
    ? Math.min.apply(null, cont.map(function (p) { return p.chips; }))
    : 0;
  return state.cap;
}
// Inicia a 2ª rodada de apostas: recalcula o teto (os stacks mudaram
// na 1ª aposta e no HIT/STAY) antes de qualquer aposta.
function beginBet2(state) {
  recalcCap(state);
  state.phase = 'bet2';
  state.turnIdx = nextSeat(state, state.dealer);
}

/* ---------------- Apostas ---------------- */
function nextSeat(state, from) {
  return (from + 1) % NUM_PLAYERS;
}
function bettingDone(state) {
  var cont = contenders(state);
  if (cont.length <= 1) return true;
  return state.players.every(function (p) {
    if (p.out || p.folded || p.chips === 0) return true;
    return p.acted && p.committed === state.currentBet;
  });
}
function currentBettor(state) {
  for (var k = 0; k < NUM_PLAYERS; k++) {
    var p = state.players[(state.turnIdx + k) % NUM_PLAYERS];
    if (p.out || p.folded || p.chips === 0) continue;
    if (p.acted && p.committed === state.currentBet) continue;
    return p;
  }
  return null;
}
// Aplica uma decisão de aposta. `d` = {action:'check'|'call'|'raise'|'fold', amount?}
// Para 'raise', amount é o AUMENTO sobre a aposta atual (mín. 1).
function applyBet(state, p, d) {
  var callAmt = Math.max(0, state.currentBet - p.committed);
  if (d.action === 'fold') {
    p.folded = true; p.acted = true;
    log(state, p.name + ' desistiu.');
  } else if (d.action === 'check') {
    if (callAmt > 0) return applyBet(state, p, { action: 'call' });
    p.acted = true;
    log(state, p.name + ' passou (check).');
  } else if (d.action === 'call') {
    var pay = Math.min(callAmt, p.chips);
    p.chips -= pay; p.committed += pay; state.pot += pay; p.acted = true;
    log(state, p.name + ' pagou ' + pay + '.');
  } else if (d.action === 'raise') {
    var maxTarget = Math.min(state.cap, p.committed + p.chips);
    var target = Math.min(state.currentBet + Math.max(1, d.amount || 1), maxTarget);
    if (target <= state.currentBet) return applyBet(state, p, { action: 'call' });
    var payR = target - p.committed;
    p.chips -= payR; p.committed += payR; state.pot += payR;
    state.currentBet = target; p.acted = true;
    log(state, p.name + ' aumentou para ' + target + '.');
  }
  state.lastActor = p;
}
// Um passo da rodada de apostas. `decide(p, state)` devolve a decisão
// ou {action:'needHuman'} quando for a vez do humano.
function stepBetting(state, decide) {
  if (bettingDone(state)) return { status: 'done' };
  var p = currentBettor(state);
  if (!p) return { status: 'done' };
  state.turnIdx = state.players.indexOf(p);
  var d = decide(p, state);
  if (!d || d.action === 'needHuman') return { status: 'needHuman', player: p };
  applyBet(state, p, d);
  state.turnIdx = nextSeat(state, state.turnIdx);
  return { status: bettingDone(state) ? 'done' : 'continue', player: p };
}
function endBettingRound(state) {
  state.players.forEach(function (p) { p.committed = 0; p.acted = false; });
  state.currentBet = 0;
}

/* ---------------- Hit / Stay ---------------- */
function hitDone(state) {
  if (!state.deck.length) return true;
  return contenders(state).every(function (p) { return p.stayed; });
}
function currentHitter(state) {
  for (var k = 0; k < NUM_PLAYERS; k++) {
    var p = state.players[(state.turnIdx + k) % NUM_PLAYERS];
    if (!p.out && !p.folded && !p.stayed) return p;
  }
  return null;
}
function botHitsThisRound(state, p) {
  return (state.botHits && state.botHits[p.id]) || 0;
}
function applyHit(state, p, d) {
  if (d.action === 'stay') {
    p.stayed = true;
    log(state, p.name + ' ficou (STAY) com ' + handSum(p.hand) + '.');
  } else if (p.isBot && botHitsThisRound(state, p) >= MAX_BOT_HITS_PER_ROUND) {
    // Trava de segurança: o robô já pediu o máximo da rodada. Sem
    // isto, uma decisão futura que ignorasse a trava deixaria a
    // rodada girando até o baralho acabar.
    p.stayed = true;
    log(state, p.name + ' ficou (STAY) com ' + handSum(p.hand) + '.');
  } else if (!state.deck.length) {
    // Baralho acabou no meio da vez: sem carta para dar, o jogador fica.
    p.stayed = true;
    log(state, p.name + ' ficou (STAY): o baralho acabou.');
  } else {
    var card = state.deck.pop();
    p.hand.push({ value: card, up: true });
    if (p.isBot) {
      if (!state.botHits) state.botHits = {};
      state.botHits[p.id] = botHitsThisRound(state, p) + 1;
    }
    log(state, p.name + ' pediu carta (HIT) e tirou ' +
      (card > 0 ? '+' : '') + card + ' → total ' + handSum(p.hand) + '.');
  }
  state.lastActor = p;
}
function stepHit(state, decide) {
  if (hitDone(state)) return { status: 'done' };
  var p = currentHitter(state);
  if (!p) return { status: 'done' };
  state.turnIdx = state.players.indexOf(p);
  var d = decide(p, state);
  if (!d || d.action === 'needHuman') return { status: 'needHuman', player: p };
  applyHit(state, p, d);
  state.turnIdx = nextSeat(state, state.turnIdx);
  return { status: hitDone(state) ? 'done' : 'continue', player: p };
}

/* ---------------- Fim da rodada / partida ---------------- */
function awardPot(state, winners) {
  if (!winners.length) return;
  var share = Math.floor(state.pot / winners.length);
  var rest = state.pot - share * winners.length;
  // A sobra do pote dividido vai para o vencedor mais próximo do dealer
  // (o dealer incluso; depois dele, no sentido do jogo).
  var restWinner = winners[0];
  var bestDist = NUM_PLAYERS;
  winners.forEach(function (w) {
    var d = (state.players.indexOf(w) - state.dealer + NUM_PLAYERS) % NUM_PLAYERS;
    if (d < bestDist) { bestDist = d; restWinner = w; }
  });
  winners.forEach(function (w) {
    w.chips += share + (w === restWinner ? rest : 0);
  });
  state.pot = 0;
}
function finishRound(state, reason) {
  var winners = contenders(state).length === 1
    ? contenders(state)
    : determineWinners(state.players, state.limit);
  var potBefore = state.pot;
  if (winners.length) awardPot(state, winners);
  else state.pot = 0; // sem contendores: ninguém leva o pote (evita pote/0)
  state.players.forEach(function (p) {
    if (!p.out && p.chips === 0) { p.out = true; }
  });
  var alive = alivePlayers(state);
  state.matchOver = alive.length <= 1;
  state.phase = 'showdown';
  state.result = {
    reason: reason, winners: winners, pot: potBefore,
    limit: state.limit, champion: state.matchOver ? alive[0] : null
  };
  var names = winners.length ? winners.map(function (w) { return w.name; }).join(' e ') : 'Ninguém';
  log(state, !winners.length
    ? 'Ninguém levou o pote de ' + potBefore + ' (sem contendores na rodada).'
    : reason === 'fold'
    ? names + ' levou o pote de ' + potBefore + ' (todos os outros desistiram).'
    : names + ' venceu o showdown e levou ' + potBefore + ' fichas.');
  if (state.matchOver && alive[0]) {
    log(state, '🏆 ' + alive[0].name + ' venceu a partida!');
  }
  return state.result;
}

/* ---------------- Bots: heurísticas ---------------- */
// Cartas que o bot conhece: a própria mão inteira + cartas viradas dos outros.
function unseenCounts(state, me) {
  var counts = {};
  Object.keys(DECK_COUNTS).forEach(function (k) { counts[k] = DECK_COUNTS[k]; });
  state.players.forEach(function (p) {
    p.hand.forEach(function (c) {
      if (p === me || c.up) counts[c.value]--;
    });
  });
  return counts;
}
function bustProbability(state, me) {
  var counts = unseenCounts(state, me);
  var sum = handSum(me.hand), bust = 0, total = 0;
  Object.keys(counts).forEach(function (k) {
    var c = counts[k];
    if (c <= 0) return;
    total += c;
    if (sum + Number(k) > state.limit) bust += c;
  });
  return total ? bust / total : 1;
}
// Chance de a próxima carta ser um -1, pelas cartas que o robô ainda
// não conhece. É a probabilidade que decide se um robô estourado
// tenta se salvar pescando (só o -1 ajuda; qualquer outra carta
// aumenta o estouro e piora o desempate de "menor estouro").
function bustSaveProbability(state, me) {
  var counts = unseenCounts(state, me);
  var total = 0;
  Object.keys(counts).forEach(function (k) { total += counts[k]; });
  if (!total) return 0;
  return (counts['-1'] || 0) / total;
}
function botBetDecision(p, state, rng) {
  rng = rng || Math.random;
  var sum = handSum(p.hand);
  var dist = state.limit - sum; // distância até o limite
  var callAmt = Math.max(0, state.currentBet - p.committed);
  var canCheck = callAmt === 0;
  var maxRaise = Math.min(state.cap - state.currentBet, p.chips - callAmt);
  var oppVisible = 0;
  state.players.forEach(function (q) {
    if (q !== p && !q.folded && !q.out) {
      oppVisible = Math.max(oppVisible, visibleSum(q.hand));
    }
  });
  var r = rng();
  function raiseAmt(n) {
    if (maxRaise < 1) return null;
    return { action: 'raise', amount: Math.min(n, maxRaise) };
  }
  if (dist < 0) return canCheck ? { action: 'check' } : { action: 'fold' };
  if (dist === 0) { // no limite: mão forte
    if (canCheck) return r < 0.6 ? (raiseAmt(2) || { action: 'check' }) : { action: 'check' };
    if (callAmt <= 2) return r < 0.6 ? (raiseAmt(1) || { action: 'call' }) : { action: 'call' };
    return callAmt <= 4 ? { action: 'call' } : { action: 'fold' };
  }
  if (dist <= 2) { // perto do limite
    if (canCheck) return r < 0.35 ? (raiseAmt(1) || { action: 'check' }) : { action: 'check' };
    if (callAmt <= 3) return { action: 'call' };
    return r < 0.3 ? { action: 'call' } : { action: 'fold' };
  }
  if (dist <= 5) { // meio-termo; olha as cartas visíveis dos rivais
    if (canCheck) return { action: 'check' };
    if (callAmt <= 2 && oppVisible < state.limit - 1) return { action: 'call' };
    if (callAmt <= 1) return { action: 'call' };
    return r < 0.15 ? { action: 'call' } : { action: 'fold' };
  }
  // longe do limite: mão fraca
  if (canCheck) return { action: 'check' };
  if (callAmt <= 1 && r < 0.4) return { action: 'call' };
  return { action: 'fold' };
}
function botHitDecision(p, state, rng) {
  rng = rng || Math.random;
  var sum = handSum(p.hand);
  var dist = state.limit - sum;
  // Trava da rodada: no máximo MAX_BOT_HITS_PER_ROUND cartas por
  // robô — a rodada sempre termina, mesmo que a heurística abaixo
  // quisesse pescar para sempre.
  if (botHitsThisRound(state, p) >= MAX_BOT_HITS_PER_ROUND) {
    return { action: 'stay' };
  }
  if (dist === 0) return { action: 'stay' };
  if (dist < 0) { // estourou: só um -1 salva
    // Chance de a próxima carta ser um -1, pelas cartas que o robô
    // ainda não conhece (mão própria + cartas viradas dos rivais).
    // Antes era um 0.7 fixo: o robô queimava o baralho inteiro
    // pescando -1 que já estavam nas mãos escondidas dos rivais
    // (unseenCounts conta essas cartas como "não vistas"), chegava
    // a 20+ HITs na rodada e terminava com totais absurdos (29, 39).
    return rng() < bustSaveProbability(state, p)
      ? { action: 'hit' } : { action: 'stay' };
  }
  var bp = bustProbability(state, p);
  var threshold = dist === 1 ? 0.35 : dist <= 3 ? 0.55 : 0.9;
  if (bp < threshold || rng() < 0.08) return { action: 'hit' };
  return { action: 'stay' };
}
function botDecision(p, state, rng) {
  if (state.phase === 'hit') return botHitDecision(p, state, rng);
  return botBetDecision(p, state, rng);
}

/* ---------------- Simulação headless (para testes) ---------------- */
function simulateMatch(rng) {
  rng = rng || Math.random;
  var state = newMatch('Você');
  var decide = function (p, s) { return botDecision(p, s, rng); };
  var rounds = 0, guard = 0;
  while (!state.matchOver && rounds < 300) {
    startRound(state, rng);
    // Na simulação o "humano" também é um robô: revela uma carta.
    revealCard(state, state.players[0], botRevealChoice(state.players[0], state, rng));
    var res;
    var g = 0;
    do { res = stepBetting(state, decide); } while (res.status === 'continue' && ++g < 1000);
    if (contenders(state).length > 1) {
      endBettingRound(state);
      state.phase = 'hit';
      state.turnIdx = nextSeat(state, state.dealer);
      g = 0;
      do { res = stepHit(state, decide); } while (res.status === 'continue' && ++g < 1000);
      beginBet2(state);
      g = 0;
      do { res = stepBetting(state, decide); } while (res.status === 'continue' && ++g < 1000);
      finishRound(state, 'showdown');
    } else {
      finishRound(state, 'fold');
    }
    rounds++;
    if (++guard > 400) break;
  }
  var winner = state.players.filter(function (p) { return !p.out; })[0];
  return {
    rounds: rounds, matchOver: state.matchOver,
    winner: winner ? winner.name : null,
    winnerChips: winner ? winner.chips : 0,
    players: state.players.map(function (p) {
      return { name: p.name, chips: p.chips, out: p.out };
    })
  };
}

/* Exporta a lógica pura para Node (testes). No navegador, ignora. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DECK_COUNTS: DECK_COUNTS, NUM_PLAYERS: NUM_PLAYERS, START_CHIPS: START_CHIPS,
    MAX_BOT_HITS_PER_ROUND: MAX_BOT_HITS_PER_ROUND,
    botHitsThisRound: botHitsThisRound,
    buildDeck: buildDeck, deckCounts: deckCounts, shuffle: shuffle,
    anteForRound: anteForRound, rollLimit: rollLimit,
    handSum: handSum, visibleSum: visibleSum,
    compareHands: compareHands, determineWinners: determineWinners,
    newMatch: newMatch, startRound: startRound, revealCard: revealCard,
    botRevealChoice: botRevealChoice, recalcCap: recalcCap, beginBet2: beginBet2,
    stepBetting: stepBetting, endBettingRound: endBettingRound,
    stepHit: stepHit, applyHit: applyHit, finishRound: finishRound,
    contenders: contenders, alivePlayers: alivePlayers,
    botBetDecision: botBetDecision, botHitDecision: botHitDecision,
    bustProbability: bustProbability, bustSaveProbability: bustSaveProbability,
    unseenCounts: unseenCounts,
    simulateMatch: simulateMatch
  };
}

/* =====================================================================
   INTERFACE (navegador)
   ===================================================================== */
if (typeof document !== 'undefined') {
  var $ = function (s) { return document.querySelector(s); };
  var state = null;
  var resultVisible = false; // painel de showdown já exibido (p/ rolar 1x)
  var humanDecision = null; // resolve() da promessa da vez do humano
  // Geração da partida: cada startMatch/quit incrementa. Os loops
  // assíncronos (playRound) capturam a geração ao nascer e abortam
  // assim que ela muda — sair no meio da rodada e recomeçar não
  // deixa dois loops agindo sobre a partida nova.
  var matchGen = 0;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cardHTML(c, opts) {
    opts = opts || {};
    if (c.hidden) {
      return '<div class="pcard back"><span class="pcard-back">🂠</span>' +
        (opts.tag ? '<span class="pcard-tag">' + esc(opts.tag) + '</span>' : '') + '</div>';
    }
    var neg = c.value < 0;
    var txt = (c.value > 0 ? '+' : '') + c.value;
    return '<div class="pcard' + (neg ? ' neg' : '') + (opts.cls ? ' ' + opts.cls : '') + '"' +
      (opts.attrs ? ' ' + opts.attrs : '') + '>' +
      '<span class="pcard-val">' + txt + '</span>' +
      (opts.tag ? '<span class="pcard-tag">' + esc(opts.tag) + '</span>' : '') + '</div>';
  }
  function playerSeatHTML(p, isMe) {
    var sum = handSum(p.hand);
    var bust = sum > state.limit;
    var status = p.out ? 'Fora' : p.folded ? 'Desistiu' : p.stayed ? 'Ficou' : '';
    var cards = '';
    if (p.out || !p.hand.length) {
      cards = '<div class="seat-cards"><span class="muted">—</span></div>';
    } else if (isMe) {
      // Você vê suas 3 cartas; na fase de revelação, toca numa para
      // mostrá-la aos rivais (as outras seguem privadas).
      cards = '<div class="seat-cards">' + p.hand.map(function (c, i) {
        var opts = { tag: c.up ? 'pública' : 'privada' };
        if (state.phase === 'reveal') {
          opts.cls = 'revealable';
          opts.attrs = 'data-reveal-idx="' + i + '"';
        }
        return cardHTML(c, opts);
      }).join('') + '</div>';
    } else {
      cards = '<div class="seat-cards">' + p.hand.map(function (c) {
        return c.up ? cardHTML(c, { tag: 'pública' }) : cardHTML({ hidden: true });
      }).join('') + '</div>';
    }
    var sumLine = '';
    if (p.hand.length && !p.out) {
      sumLine = isMe
        ? '<div class="seat-sum' + (bust ? ' bust' : '') + '">Total: <b>' + sum + '</b>' +
          (bust ? ' — estourou!' : ' • faltam ' + (state.limit - sum)) + '</div>'
        : '<div class="seat-sum">Visível: <b>' + visibleSum(p.hand) + '</b></div>';
    }
    return '<div class="seat' + (isMe ? ' me' : '') + (p.folded ? ' folded' : '') +
      (state.turnIdx === p.id && (state.phase === 'bet1' || state.phase === 'bet2' || state.phase === 'hit') && !p.folded && !p.out ? ' turn' : '') + '">' +
      '<div class="seat-head"><span class="seat-name">' + esc(p.name) +
      (state.dealer === p.id ? ' <span class="dealer-badge">D</span>' : '') + '</span>' +
      '<span class="seat-chips">🪙 ' + p.chips + '</span></div>' +
      cards + sumLine +
      (status ? '<div class="seat-status">' + status + '</div>' : '') +
      (p.committed > 0 ? '<div class="seat-bet">Apostou: ' + p.committed + '</div>' : '') +
      '</div>';
  }
  function render() {
    if (!state) return;
    $('#round-label').textContent = 'Rodada ' + Math.max(1, state.round);
    $('#ante-label').textContent = 'Ante: ' + state.ante;
    $('#pot-label').textContent = 'Pote: 🪙 ' + state.pot;
    $('#limit-label').textContent = 'Limite: ' + (state.limit || '—');
    $('#die-label').textContent = state.limit ? '🎲 ' + state.limit : '🎲 —';
    $('#phase-label').textContent =
      state.phase === 'reveal' ? 'Revele 1 carta — toque numa das suas' :
      state.phase === 'bet1' ? '1ª aposta — pague, aumente ou desista' :
      state.phase === 'hit' ? 'Hit ou Stay — peça carta ou fique' :
      state.phase === 'bet2' ? '2ª aposta — pague, aumente ou desista' :
      state.phase === 'showdown' ? 'Showdown — cartas reveladas' : '—';
    var bots = state.players.filter(function (p) { return p.isBot; });
    $('#opponents').innerHTML = bots.map(function (p) { return playerSeatHTML(p, false); }).join('');
    $('#player-seat').innerHTML = playerSeatHTML(state.players[0], true);
    $('#log').innerHTML = state.log.length
      ? state.log.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('')
      : '<li class="muted">O jogo começa quando você clicar em “Começar partida”.</li>';
    renderResult();
  }
  function renderResult() {
    var box = $('#result');
    if (!state.result) { box.classList.add('hidden'); box.innerHTML = ''; resultVisible = false; return; }
    var r = state.result;
    var rows = state.players.map(function (p) {
      var win = r.winners.indexOf(p) >= 0;
      var sum = p.hand.length ? handSum(p.hand) : '—';
      return '<div class="reveal-player' + (win ? '' : ' loser') + '">' +
        '<h3>' + (win ? '🏆 ' : '') + esc(p.name) + ' — 🪙 ' + p.chips +
        (p.out ? ' (fora)' : '') + '</h3>' +
        '<div class="hand-cards">' + p.hand.map(function (c) { return cardHTML(c); }).join('') + '</div>' +
        '<div>Total: <b>' + sum + '</b> • ' + p.hand.length + ' carta(s)' +
        (typeof sum === 'number' && sum > r.limit ? ' • <span class="bust">estourou</span>' : '') + '</div></div>';
    }).join('');
    box.innerHTML =
      '<h2 class="winner">' + esc(r.winners.map(function (w) { return w.name; }).join(' e ')) +
      ' levou ' + r.pot + ' fichas!</h2>' +
      '<p class="center muted">Limite da rodada: ' + r.limit + ' • ' +
      (r.reason === 'fold' ? 'vitória por desistência dos rivais.' : 'showdown.') + '</p>' +
      rows +
      (state.matchOver
        ? '<div class="match-end"><h2>🏆 ' + esc(r.champion.name) + ' venceu a partida!</h2></div>'
        : '<button id="btn-next-round" class="btn btn-gold btn-big">➜ Próxima rodada</button>');
    box.classList.remove('hidden');
    // O painel nasce abaixo da dobra: rola até ele (1x) para o
    // jogador ver o vencedor e o botão "Próxima rodada".
    if (!resultVisible && box.scrollIntoView) {
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    resultVisible = true;
    var nxt = $('#btn-next-round');
    if (nxt) nxt.addEventListener('click', function () { startNextRound(); });
  }
  function showActions(html) {
    var a = $('#actions');
    a.innerHTML = html || '';
  }
  function waitHuman() {
    return new Promise(function (resolve) { humanDecision = resolve; });
  }
  function decideHuman(p, s) {
    if (p.isBot) return botDecision(p, s);
    return { action: 'needHuman' };
  }
  function currentCall() {
    var me = state.players[0];
    return Math.max(0, state.currentBet - me.committed);
  }
  function renderBetActions() {
    var me = state.players[0];
    var call = currentCall();
    var maxRaise = Math.min(state.cap - state.currentBet, me.chips - call);
    var html = '<div class="action-row">';
    if (call === 0) {
      html += '<button class="btn btn-outline" data-act="check">✓ Passar (check)</button>';
    } else {
      html += '<button class="btn btn-gold" data-act="call">Pagar ' + call + '</button>';
    }
    if (maxRaise >= 1) {
      html += '<button class="btn btn-gold" data-act="raise">⬆ Aumentar</button>';
    }
    html += '<button class="btn btn-danger" data-act="fold">✕ Desistir</button></div>';
    if (maxRaise >= 1) {
      html += '<label class="field"><span>Aumento (1 a ' + maxRaise + ' fichas)</span>' +
        '<input id="raise-amount" type="number" min="1" max="' + maxRaise +
        '" value="' + Math.min(2, maxRaise) + '"></label>' +
        '<div class="action-row quick">' +
        [1, 2, 5].filter(function (n) { return n <= maxRaise; }).map(function (n) {
          return '<button class="btn btn-outline btn-small" data-raise="' + n + '">+' + n + '</button>';
        }).join('') +
        '<button class="btn btn-outline btn-small" data-raise="' + maxRaise + '">Máx (+' + maxRaise + ')</button></div>';
    }
    html += '<p class="hint center">Aposta atual: ' + state.currentBet +
      ' • você já pôs ' + me.committed + ' • teto da aposta: ' + state.cap + ' (menor stack).</p>';
    showActions(html);
  }
  function renderHitActions() {
    var me = state.players[0];
    var sum = handSum(me.hand);
    showActions(
      '<div class="action-row">' +
      '<button class="btn btn-gold" data-act="hit">🃏 HIT — pedir carta</button>' +
      '<button class="btn btn-outline" data-act="stay">✋ STAY — ficar com ' + sum + '</button>' +
      '</div>' +
      '<p class="hint center">Limite: ' + state.limit + ' • faltam ' + (state.limit - sum) +
      ' • cartas no baralho: ' + state.deck.length + '. Carta -1 diminui seu total!</p>');
  }
  async function runBettingPhase(gen) {
    var res;
    do {
      if (gen !== matchGen || !state) return;
      res = stepBetting(state, decideHuman);
      render();
      if (res.status === 'needHuman') {
        renderBetActions();
        var d = await waitHuman();
        if (gen !== matchGen || !state) return;
        showActions('');
        applyBet(state, res.player, d);
        state.turnIdx = nextSeat(state, state.turnIdx);
        render();
      } else if (res.status === 'continue' && res.player && res.player.isBot) {
        await sleep(750);
        if (gen !== matchGen || !state) return;
        render();
      }
    } while (res.status === 'continue' || res.status === 'needHuman');
    if (gen !== matchGen || !state) return;
    endBettingRound(state);
  }
  async function runHitPhase(gen) {
    state.phase = 'hit';
    state.turnIdx = nextSeat(state, state.dealer);
    render();
    var res;
    do {
      if (gen !== matchGen || !state) return;
      res = stepHit(state, decideHuman);
      render();
      if (res.status === 'needHuman') {
        renderHitActions();
        var d = await waitHuman();
        if (gen !== matchGen || !state) return;
        showActions('');
        applyHit(state, res.player, d);
        state.turnIdx = nextSeat(state, state.turnIdx);
        render();
      } else if (res.status === 'continue' && res.player && res.player.isBot) {
        await sleep(750);
        if (gen !== matchGen || !state) return;
        render();
      }
    } while (res.status === 'continue' || res.status === 'needHuman');
  }
  async function playRound(gen) {
    state.phase = 'bet1';
    await runBettingPhase(gen);
    if (gen !== matchGen || !state) return;
    if (contenders(state).length <= 1) { finishRound(state, 'fold'); render(); checkMatchEnd(); return; }
    await runHitPhase(gen);
    if (gen !== matchGen || !state) return;
    beginBet2(state);
    await runBettingPhase(gen);
    if (gen !== matchGen || !state) return;
    if (contenders(state).length <= 1) { finishRound(state, 'fold'); }
    else { finishRound(state, 'showdown'); }
    render();
    checkMatchEnd();
  }
  function checkMatchEnd() {
    if (state.matchOver) {
      var champ = state.result.champion;
      if (!state._recordSaved) {
        state._recordSaved = true;
        if (typeof window !== 'undefined' && window.DiaboRecords) {
          var me = state.players[0];
          window.DiaboRecords.save('hit-stay', { won: champ === me, best: me.chips, label: me.chips + ' fichas' });
        }
      }
      $('#win-name').textContent = champ ? champ.name : '—';
      $('#win-standings').innerHTML = state.players
        .slice().sort(function (a, b) { return b.chips - a.chips; })
        .map(function (p, i) {
          return '<li>' + (i + 1) + 'º — ' + esc(p.name) + ': 🪙 ' + p.chips +
            (p.out ? ' (eliminado)' : '') + '</li>';
        }).join('');
      $('#screen-game').classList.add('hidden');
      $('#screen-win').classList.remove('hidden');
      window.scrollTo(0, 0);
    }
  }
  // Inicia uma rodada: distribui as cartas e pede que o humano escolha
  // qual revelar. Se o humano já está fora (só robôs na mesa), pula
  // a escolha e vai direto para a 1ª aposta.
  function beginRound(gen) {
    startRound(state);
    if (state.players[0].out) { render(); playRound(gen); return; }
    state.phase = 'reveal';
    render();
    showActions('<p class="hint center">👆 Toque numa carta sua para revelá-la aos rivais.</p>');
  }
  function startNextRound() {
    if (state.matchOver) return;
    beginRound(matchGen);
  }
  function startMatch() {
    // Acorda (e aborta) qualquer loop de partida anterior que ainda
    // esteja esperando o humano ou um temporizador.
    matchGen++;
    if (humanDecision) {
      var pending = humanDecision;
      humanDecision = null;
      pending({ action: 'fold' });
    }
    var gen = matchGen;
    var name = ($('#player-name').value || 'Você').trim().slice(0, 20) || 'Você';
    state = newMatch(name);
    $('#screen-setup').classList.add('hidden');
    $('#screen-win').classList.add('hidden');
    $('#screen-game').classList.remove('hidden');
    beginRound(gen);
  }
  function initUI() {
    $('#btn-start').addEventListener('click', startMatch);
    $('#btn-play-again').addEventListener('click', function () {
      $('#screen-win').classList.add('hidden');
      $('#screen-setup').classList.remove('hidden');
    });
    $('#btn-quit').addEventListener('click', function () {
      // Invalida a geração: o loop da rodada aborta no próximo await
      // (ou acorda já abortado, se estava esperando o humano).
      matchGen++;
      if (humanDecision) {
        var pending = humanDecision;
        humanDecision = null;
        pending({ action: 'fold' });
      }
      state = null;
      showActions('');
      $('#screen-game').classList.add('hidden');
      $('#screen-win').classList.add('hidden');
      $('#screen-setup').classList.remove('hidden');
    });
    // Revelação da carta: o humano toca numa das suas 3 cartas.
    $('#player-seat').addEventListener('click', function (ev) {
      if (!state || state.phase !== 'reveal') return;
      var card = ev.target.closest('[data-reveal-idx]');
      if (!card) return;
      var idx = parseInt(card.getAttribute('data-reveal-idx'), 10);
      var me = state.players[0];
      var revealed = revealCard(state, me, idx);
      log(state, 'Você revelou ' + (revealed.value > 0 ? '+' : '') + revealed.value + '.');
      showActions('');
      render();
      playRound(matchGen);
    });
    // Ações do jogador (delegação: botões são recriados a cada vez).
    $('#actions').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button');
      if (!btn || !humanDecision || !state) return;
      var resolve = humanDecision;
      humanDecision = null;
      if (btn.hasAttribute('data-raise')) {
        var inp = $('#raise-amount');
        if (inp) inp.value = btn.getAttribute('data-raise');
        return; // só ajusta o valor; o jogador confirma em "Aumentar"
      }
      var act = btn.getAttribute('data-act');
      if (!act) return;
      if (act === 'raise') {
        var inp2 = $('#raise-amount');
        var maxR = Math.min(state.cap - state.currentBet,
          state.players[0].chips - currentCall());
        var amt = Math.max(1, Math.min(maxR, parseInt(inp2 ? inp2.value : '1', 10) || 1));
        resolve({ action: 'raise', amount: amt });
      } else {
        resolve({ action: act });
      }
    });
    // Estado inicial vazio (sem partida).
    state = newMatch('Você');
    state.round = 0;
    render();
    state = null;
  }
  document.addEventListener('DOMContentLoaded', initUI);
}
