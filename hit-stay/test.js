'use strict';
/* Testes do Hit, Stay — rode com: node test.js */
var H = require('./app.js');
var fails = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function hand(vals) { return vals.map(function (v) { return { value: v, up: true }; }); }
function mkPlayer(name, vals) {
  return { name: name, hand: hand(vals), out: false, folded: false, chips: 30 };
}

/* --- Baralho --- */
var deck = H.buildDeck();
check('baralho tem 35 cartas', deck.length === 35, 'len=' + deck.length);
var counts = H.deckCounts(deck);
var expected = { '1': 7, '2': 6, '3': 5, '4': 4, '5': 3, '6': 2, '7': 1, '-1': 7 };
var okCounts = Object.keys(expected).every(function (k) { return counts[k] === expected[k]; });
check('composição do baralho 7x1,6x2,5x3,4x4,3x5,2x6,1x7,7x-1',
  okCounts, JSON.stringify(counts));
check('soma do baralho = 77', deck.reduce(function (s, v) { return s + v; }, 0) === 77);

/* --- Ante --- */
var anteTable = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 13, 13, 18, 18, 23, 23];
var okAnte = anteTable.every(function (a, i) { return H.anteForRound(i + 1) === a; });
check('ante por rodada 1..22 (1,1,2,2..8,8,13,13,18,18,23,23)', okAnte);
check('ante rodada 30 = 43', H.anteForRound(30) === 43, 'got ' + H.anteForRound(30));

/* --- Dado / limite --- */
var limits = {};
for (var i = 0; i < 2000; i++) limits[H.rollLimit()] = true;
var limKeys = Object.keys(limits).map(Number).sort(function (a, b) { return a - b; });
check('limite do dado sempre entre 5 e 12',
  limKeys[0] === 5 && limKeys[limKeys.length - 1] === 12, JSON.stringify(limKeys));

/* --- Showdown --- */
var L = 10;
check('mais perto do limite vence',
  H.compareHands(hand([5, 4]), hand([5, 3]), L) < 0);
check('estourado perde para qualquer mão válida',
  H.compareHands(hand([7, 5]), hand([1, 1]), L) > 0);
check('empate na soma: mais cartas vence',
  H.compareHands(hand([4, 3, 3]), hand([5, 5]), L) < 0);
check('empate em soma e cartas = empate',
  H.compareHands(hand([5, 5]), hand([6, 4]), L) === 0);
check('-1 pode salvar: 7+5-1=11 perde de 10? não, 11 > 10 estoura; 7+4-1=10 vence',
  H.compareHands(hand([7, 4, -1]), hand([5, 4]), L) < 0);
check('todos estouraram: menor estouro vence',
  H.compareHands(hand([7, 6]), hand([7, 7]), L) < 0);
var winners = H.determineWinners(
  [mkPlayer('A', [5, 4]), mkPlayer('B', [5, 3]), mkPlayer('C', [7, 5])], L);
check('determineWinners devolve só o melhor',
  winners.length === 1 && winners[0].name === 'A', JSON.stringify(winners.map(function (w) { return w.name; })));
var tied = H.determineWinners(
  [mkPlayer('A', [5, 5]), mkPlayer('B', [6, 4]), mkPlayer('C', [1, 1])], L);
check('empate exato divide: 2 vencedores',
  tied.length === 2, JSON.stringify(tied.map(function (w) { return w.name; })));
var folded = mkPlayer('D', [5, 5]); folded.folded = true;
var w2 = H.determineWinners([mkPlayer('A', [1, 1]), folded], L);
check('desistente não vence o showdown',
  w2.length === 1 && w2[0].name === 'A');

/* --- Rodada: distribuição e pote --- */
var st = H.newMatch('Você');
H.startRound(st);
var dealt = st.players.reduce(function (n, p) { return n + p.hand.length; }, 0);
check('5 jogadores recebem 3 cartas cada', dealt === 15, 'dealt=' + dealt);
check('baralho restante = 20 após distribuir', st.deck.length === 20);
check('robôs revelam 1 carta cada; humano ainda não escolheu (0 viradas)',
  st.players.slice(1).every(function (p) { return p.hand.filter(function (c) { return c.up; }).length === 1; }) &&
  st.players[0].hand.filter(function (c) { return c.up; }).length === 0);
H.revealCard(st, st.players[0], 2);
check('humano revela a carta escolhida (índice 2)',
  st.players[0].hand[2].up === true &&
  st.players[0].hand.filter(function (c) { return c.up; }).length === 1);
var rcIdx = H.botRevealChoice(st.players[1], st);
check('botRevealChoice devolve índice válido (0..2)',
  rcIdx >= 0 && rcIdx <= 2, 'idx=' + rcIdx);
check('ante da rodada 1 = 1 e pote inicial = 5', st.ante === 1 && st.pot === 5, 'ante=' + st.ante + ' pot=' + st.pot);
check('limite entre 5 e 12', st.limit >= 5 && st.limit <= 12, 'limit=' + st.limit);
check('fichas conservadas no início (5x29 + pote 5 = 150)',
  st.players.reduce(function (s, p) { return s + p.chips; }, 0) + st.pot === 150);

/* --- Teto da 2ª aposta (regressão: cap recalculado antes da bet2) --- */
var stC = H.newMatch('Você');
H.startRound(stC);
stC.players[1].chips = 2;              // ainda na mão, com poucas fichas
stC.players[2].folded = true;          // desistente com 1 ficha: não conta
stC.players[2].chips = 1;
H.recalcCap(stC);
check('recalcCap usa o menor stack de quem ainda está na mão (2, não 1 do desistente)',
  stC.cap === 2, 'cap=' + stC.cap);
H.beginBet2(stC);
check('beginBet2 muda a fase para bet2 e recalcula o teto',
  stC.phase === 'bet2' && stC.cap === 2, 'phase=' + stC.phase + ' cap=' + stC.cap);

// Partidas escritas à mão (mesmo fluxo de simulateMatch) conferindo o
// teto em TODA 2ª aposta — e quantas vezes o teto antigo estaria errado.
var bet2Rounds = 0, staleCaps = 0, flowOk = true;
for (var fm = 0; fm < 30; fm++) {
  var s2 = H.newMatch('Você');
  var guard2 = 0;
  while (!s2.matchOver && guard2++ < 300) {
    H.startRound(s2);
    H.revealCard(s2, s2.players[0], H.botRevealChoice(s2.players[0], s2));
    var g2 = 0, r2;
    do { r2 = H.stepBetting(s2, function (p, s) { return H.botBetDecision(p, s); }); }
    while (r2.status === 'continue' && ++g2 < 1000);
    if (H.contenders(s2).length > 1) {
      H.endBettingRound(s2);
      s2.phase = 'hit';
      s2.turnIdx = (s2.dealer + 1) % H.NUM_PLAYERS;
      g2 = 0;
      do { r2 = H.stepHit(s2, function (p, s) { return H.botHitDecision(p, s); }); }
      while (r2.status === 'continue' && ++g2 < 1000);
      var expectCap = Math.min.apply(null,
        H.contenders(s2).map(function (p) { return p.chips; }));
      if (s2.cap !== expectCap) staleCaps++;
      H.beginBet2(s2);
      bet2Rounds++;
      if (s2.cap !== expectCap) { flowOk = false; console.log('  cap errado: ' + s2.cap + ' != ' + expectCap); }
      g2 = 0;
      do { r2 = H.stepBetting(s2, function (p, s) { return H.botBetDecision(p, s); }); }
      while (r2.status === 'continue' && ++g2 < 1000);
      H.finishRound(s2, 'showdown');
    } else {
      H.finishRound(s2, 'fold');
    }
  }
  var sum2 = s2.players.reduce(function (s, p) { return s + p.chips; }, 0);
  if (!s2.matchOver || sum2 !== 150) { flowOk = false; console.log('  partida escrita #' + fm + ' inválida'); }
}
check('teto da 2ª aposta correto em todas as rodadas (' + bet2Rounds + ' bet2, ' +
  staleCaps + ' teriam o teto defasado sem o recálculo)',
  flowOk && bet2Rounds > 0);

/* --- Simulação de partidas completas vs bots --- */
var simWins = {};
var totalRounds = 0;
var simOk = true;
for (var m = 0; m < 20; m++) {
  var sim = H.simulateMatch();
  totalRounds += sim.rounds;
  if (!sim.matchOver || !sim.winner || sim.winnerChips !== 150) {
    simOk = false;
    console.log('  sim #' + m + ' inválida: ' + JSON.stringify(sim));
  }
  simWins[sim.winner] = (simWins[sim.winner] || 0) + 1;
  var chipsSum = sim.players.reduce(function (s, p) { return s + p.chips; }, 0);
  if (chipsSum !== 150) { simOk = false; console.log('  sim #' + m + ' fichas somam ' + chipsSum); }
}
check('20 partidas simuladas terminam com 1 vencedor e 150 fichas', simOk);
console.log('  vitórias por jogador em 20 simulações: ' + JSON.stringify(simWins));
console.log('  média de rodadas por partida: ' + (totalRounds / 20).toFixed(1));

/* --- Regressão: loop HIT/STAY não pode travar a rodada ---
   Causa raiz (2026-12-07): o robô estourado decidia HIT com 0.7 fixo
   sempre que existisse um -1 "não visto" — mas unseenCounts conta
   os -1 escondidos nas mãos dos rivais como se ainda estivessem no
   baralho. O robô queimava o baralho inteiro (20+ HITs, totais 29,
   39) e a rodada parecia nunca terminar. Correção: a chance de
   pescar o -1 é a fração real de -1 entre as cartas não vistas
   (bustSaveProbability) + trava de no máx. MAX_BOT_HITS_PER_ROUND
   HITs por robô/rodada. */
function rngStub(v) { return function () { return v; }; }
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
var stR = H.newMatch('Você');
H.startRound(stR, rngStub(0.5));
stR.limit = 10;
// Ana estourada (7+5+1 = 13); os -1 que "sobram" estão nas mãos
// privadas dos rivais — nenhum está no baralho.
var fixedR = { 0: [2, 3, 2], 1: [7, 5, 1], 2: [-1, 2, 3], 3: [-1, 1, 2], 4: [3, 2, 1] };
stR.players.forEach(function (p, i) {
  p.hand = fixedR[i].map(function (v, j) { return { value: v, up: (j === 0 && p.isBot) }; });
  p.stayed = false;
});
stR.deck = [1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 4, 5, 6];
stR.phase = 'hit'; stR.turnIdx = 1;
var anaR = stR.players[1];
check('bustSaveProbability é a fração de -1 entre as não vistas (5/29, não "existe -1")',
  Math.abs(H.bustSaveProbability(stR, anaR) - 5 / 29) < 1e-9,
  'got ' + H.bustSaveProbability(stR, anaR));
check('robô estourado fica quando a chance de -1 é baixa (rng 0.99)',
  H.botHitDecision(anaR, stR, rngStub(0.99)).action === 'stay');
check('robô estourado tenta o -1 quando o sorteio permite (rng 0.0)',
  H.botHitDecision(anaR, stR, rngStub(0.0)).action === 'hit');
var gR = 0, rR;
var decideR = function (p, s) {
  return p.id === 0 ? { action: 'stay' } : H.botHitDecision(p, s, rngStub(0.99));
};
do { rR = H.stepHit(stR, decideR); } while (rR.status === 'continue' && ++gR < 1000);
check('cenário do playtest: Ana fica com 13 sem pedir carta (antes: 7 HITs até 39)',
  gR < 1000 && anaR.stayed && anaR.hand.length === 3,
  'passos=' + gR + ' cartas=' + anaR.hand.length + ' baralho=' + stR.deck.length);

/* Trava de HITs por robô/rodada */
var stCap = H.newMatch('Você');
H.startRound(stCap, rngStub(0.5));
var botCap = stCap.players[1];
stCap.botHits[botCap.id] = H.MAX_BOT_HITS_PER_ROUND;
check('robô no teto de HITs fica, mesmo com sorteio favorável (rng 0.0)',
  H.botHitDecision(botCap, stCap, rngStub(0.0)).action === 'stay');
var deckBeforeCap = stCap.deck.length, handBeforeCap = botCap.hand.length;
H.applyHit(stCap, botCap, { action: 'hit' });
check('applyHit no teto vira STAY: não compra carta nem mexe no baralho',
  botCap.stayed === true && botCap.hand.length === handBeforeCap &&
  stCap.deck.length === deckBeforeCap);
H.startRound(stCap, rngStub(0.5));
check('botHits zera a cada rodada',
  Object.keys(stCap.botHits).length === 0);

/* 100 partidas: nenhuma trava, toda rodada chega ao showdown/fold */
var loopOk = true, loopNotes = [];
var maxBotHitsSeen = 0, maxHitStepsSeen = 0, maxBetStepsSeen = 0;
for (var lm = 0; lm < 100; lm++) {
  var rngL = mulberry32(7000 + lm);
  var sL = H.newMatch('Você');
  var decideL = function (p, s) { return H.botBetDecision(p, s, rngL); };
  var decideHL = function (p, s) { return H.botHitDecision(p, s, rngL); };
  var guardL = 0;
  while (!sL.matchOver && guardL++ < 300) {
    H.startRound(sL, rngL);
    H.revealCard(sL, sL.players[0], H.botRevealChoice(sL.players[0], sL, rngL));
    var gL = 0, resL, betSteps = 0;
    do { resL = H.stepBetting(sL, decideL); betSteps++; } while (resL.status === 'continue' && ++gL < 1000);
    if (gL >= 1000) { loopOk = false; loopNotes.push('bet1 sem fim #' + lm); }
    if (betSteps > maxBetStepsSeen) maxBetStepsSeen = betSteps;
    if (betSteps >= 200) { loopOk = false; loopNotes.push('bet1 longa #' + lm + ': ' + betSteps); }
    if (H.contenders(sL).length > 1) {
      H.endBettingRound(sL);
      sL.phase = 'hit';
      sL.turnIdx = (sL.dealer + 1) % H.NUM_PLAYERS;
      var deckStart = sL.deck.length, hitSteps = 0;
      gL = 0;
      do {
        var beforeL = {};
        sL.players.forEach(function (p) {
          beforeL[p.id] = p.hand.reduce(function (sv, c) { return sv + c.value; }, 0);
        });
        resL = H.stepHit(sL, decideHL);
        hitSteps++;
        if (resL.player && !resL.player.stayed) {
          var afterL = resL.player.hand.reduce(function (sv, c) { return sv + c.value; }, 0);
          var drawnL = resL.player.hand[resL.player.hand.length - 1].value;
          // O total anunciado é sempre a soma das cartas da mão:
          // cada HIT muda o total exatamente pelo valor da carta.
          if (afterL - beforeL[resL.player.id] !== drawnL || !isFinite(afterL)) {
            loopOk = false;
            loopNotes.push('total inconsistente #' + lm + ' ' + resL.player.name);
          }
        }
      } while (resL.status === 'continue' && ++gL < 1000);
      if (gL >= 1000) { loopOk = false; loopNotes.push('hit sem fim #' + lm); }
      if (hitSteps > maxHitStepsSeen) maxHitStepsSeen = hitSteps;
      // Cada passo ou marca um STAY (5 no máx.) ou compra 1 carta.
      if (hitSteps > H.NUM_PLAYERS + deckStart) {
        loopOk = false; loopNotes.push('hit longa #' + lm + ': ' + hitSteps);
      }
      Object.keys(sL.botHits).forEach(function (id) {
        if (sL.botHits[id] > maxBotHitsSeen) maxBotHitsSeen = sL.botHits[id];
        if (sL.botHits[id] > H.MAX_BOT_HITS_PER_ROUND) {
          loopOk = false; loopNotes.push('robô ' + id + ' com ' + sL.botHits[id] + ' HITs #' + lm);
        }
      });
      H.beginBet2(sL);
      gL = 0; betSteps = 0;
      do { resL = H.stepBetting(sL, decideL); betSteps++; } while (resL.status === 'continue' && ++gL < 1000);
      if (gL >= 1000) { loopOk = false; loopNotes.push('bet2 sem fim #' + lm); }
      if (betSteps > maxBetStepsSeen) maxBetStepsSeen = betSteps;
      H.finishRound(sL, 'showdown');
    } else {
      H.finishRound(sL, 'fold');
    }
    // Toda rodada termina em showdown, com resultado e próxima rodada.
    if (sL.phase !== 'showdown' || !sL.result) {
      loopOk = false; loopNotes.push('rodada sem showdown #' + lm);
    }
    // Conservação do baralho: mãos + baralho = 35 cartas exatas.
    var allCards = [];
    sL.players.forEach(function (p) { p.hand.forEach(function (c) { allCards.push(c.value); }); });
    sL.deck.forEach(function (v) { allCards.push(v); });
    var gotCounts = H.deckCounts(allCards);
    var conserves = Object.keys(H.DECK_COUNTS).every(function (k) {
      return gotCounts[k] === H.DECK_COUNTS[k];
    }) && allCards.length === 35;
    if (!conserves) { loopOk = false; loopNotes.push('baralho não conserva #' + lm); }
    // Totais exibidos conferem com as cartas: soma total e soma visível.
    sL.players.forEach(function (p) {
      var tot = p.hand.reduce(function (sv, c) { return sv + c.value; }, 0);
      var vis = p.hand.filter(function (c) { return c.up; })
        .reduce(function (sv, c) { return sv + c.value; }, 0);
      if (H.handSum(p.hand) !== tot || H.visibleSum(p.hand) !== vis ||
          p.hand.some(function (c) { return typeof c.value !== 'number' || !isFinite(c.value); })) {
        loopOk = false; loopNotes.push('soma divergente #' + lm + ' ' + p.name);
      }
    });
  }
  var sumL = sL.players.reduce(function (sv, p) { return sv + p.chips; }, 0);
  if (!sL.matchOver || sumL !== 150) {
    loopOk = false; loopNotes.push('partida #' + lm + ' não terminou ou fichas somam ' + sumL);
  }
  if (guardL >= 300) { loopOk = false; loopNotes.push('partida #' + lm + ' passou de 300 rodadas'); }
}
check('100 partidas: 0 travas, toda rodada chega ao showdown/fold',
  loopOk, loopNotes.slice(0, 5).join(' | '));
console.log('  loop HIT: máx HITs/robô/rodada=' + maxBotHitsSeen + ' (teto ' +
  H.MAX_BOT_HITS_PER_ROUND + ') • máx passos hit=' + maxHitStepsSeen +
  ' • máx passos aposta=' + maxBetStepsSeen);

console.log(fails === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + fails + ' TESTE(S) FALHOU(ARAM)');
process.exit(fails === 0 ? 0 : 1);
