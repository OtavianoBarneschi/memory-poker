/* Monte Carlo / simulação de 10 rodadas para Piggy Bank.
 * Uso: node montecarlo-test.js
 * Verifica: bancos começam 1B+1W, passes formam derangement (cada um recebe
 * exatamente um cofrinho, ninguém recebe o próprio), sorteio sem repetição,
 * conservação de moedas, reset do cofrinho revelado, taxas de erro/dúvida
 * dos robôs e equilíbrio da pontuação. */
'use strict';
const G = require('./app.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let failures = 0;
function check(name, cond, extra) {
  if (!cond) { failures++; console.log('FAIL: ' + name + (extra !== undefined ? ' — ' + extra : '')); }
  else console.log('ok: ' + name + (extra !== undefined ? ' — ' + extra : ''));
}

/* ---------- testes unitários ---------- */
(function unit() {
  const s = G.createState(mulberry32(1));
  check('bancos começam 1B+1W', s.banks.every((b) => b.black === 1 && b.white === 1));
  check('memória dos robôs começa 1B+1W',
    s.players.slice(1).every((p) => p.memory.every((m) => m.black === 1 && m.white === 1)));
  check('10 rodadas, 4 jogadores', G.TOTAL_ROUNDS === 10 && G.NUM_PLAYERS === 4);

  // derangement: recipientChoices nunca permite receber o próprio e o
  // passe forçado do penúltimo evita o beco sem saída
  const rng = mulberry32(42);
  for (let trial = 0; trial < 5000; trial++) {
    const st = G.createState(rng);
    const order = [0, 1, 2, 3].map((i) => (i + st.round - 1) % 4);
    const lastPasser = order[order.length - 1];
    const pending = [0, 1, 2, 3];
    const received = {};
    for (let k = 0; k < order.length; k++) {
      const idx = order[k];
      const forced = (k === order.length - 2 && pending.includes(lastPasser)) ? lastPasser : null;
      const choices = G.recipientChoices(idx, pending, forced);
      if (choices.length === 0) throw new Error('sem destinatário válido');
      const rec = choices[Math.floor(rng() * choices.length)];
      if (rec === idx) throw new Error('jogador recebeu o próprio cofrinho');
      G.addCoin(st, idx, st.banks[idx].nextColor, 1 + Math.floor(rng() * 5), idx, rec);
      received[rec] = idx;
      pending.splice(pending.indexOf(rec), 1);
    }
    if (Object.keys(received).length !== 4) throw new Error('nem todos receberam um cofrinho');
  }
  check('passes: 5000 rodadas, cada um recebe exatamente um, ninguém recebe o próprio', true);

  // sorteio sem repetição: cada ciclo de 4 cobre todos exatamente 1x
  const st2 = G.createState(mulberry32(7));
  const seen = [];
  for (let i = 0; i < 8; i++) seen.push(G.drawAnswerer(st2));
  const cycle = (arr) => new Set(arr).size === 4;
  check('sorteio sem repetição (2 ciclos de 4)', cycle(seen.slice(0, 4)) && cycle(seen.slice(4, 8)));

  // resetBank: volta a 1B+1W e zera a memória dos robôs
  const st3 = G.createState(mulberry32(9));
  G.addCoin(st3, 2, 'black', 5, 2, 0);
  G.resetBank(st3, 2);
  check('resetBank: cofrinho volta a 1B+1W', st3.banks[2].black === 1 && st3.banks[2].white === 1);
  check('resetBank: memória dos robôs volta a 1B+1W',
    st3.players.slice(1).every((p) => p.memory[2].black === 1 && p.memory[2].white === 1));
  check('resetBank: moedas descartadas contabilizadas', st3.discardedCoins === 7); // 2 iniciais + 5

  // pontuação nova: 4 ramos
  const st4 = G.createState(mulberry32(11));
  let r = G.resolveQuestion(st4, 0, 0, 'black', 1, null);
  check('certa sem dúvida = +1', r.correct && r.deltas[0] === 1);
  r = G.resolveQuestion(st4, 0, 0, 'black', 1, 2);
  check('certa com dúvida = +2 / −1', r.deltas[0] === 2 && r.deltas[2] === -1);
  r = G.resolveQuestion(st4, 0, 0, 'black', 9, 2);
  check('errada com dúvida = −1 / +1', r.deltas[0] === -1 && r.deltas[2] === 1);
  r = G.resolveQuestion(st4, 0, 0, 'black', 9, null);
  check('errada sem dúvida = 0', r.deltas[0] === 0);

  // desempate no ranking: mais acertos vence o empate de pontos
  const st5 = G.createState(mulberry32(13));
  st5.players[0].points = 5; st5.players[0].stats.correct = 1;
  st5.players[1].points = 5; st5.players[1].stats.correct = 3;
  check('ranking desempata por acertos', G.ranking(st5)[0].name === 'Bia');
})();

/* ---------- simulação de jogos completos ---------- */
function simulateGame(rng, perfectPlayer) {
  const state = G.createState(rng);
  const stats = { botAnswers: 0, botErrors: 0, correctAnswers: 0, correctDoubtedByBot: 0,
    correctDoubtedByAnyone: 0, wrongAnswers: 0, wrongDoubted: 0, playerPoints: 0 };
  for (let round = 1; round <= G.TOTAL_ROUNDS; round++) {
    state.round = round;
    state.passes = {};
    const order = [0, 1, 2, 3].map((i) => (i + round - 1) % 4);
    const lastPasser = order[order.length - 1];
    const pending = [0, 1, 2, 3];
    for (let k = 0; k < order.length; k++) {
      const idx = order[k];
      const forced = (k === order.length - 2 && pending.includes(lastPasser)) ? lastPasser : null;
      const choices = G.recipientChoices(idx, pending, forced);
      const rec = choices[Math.floor(rng() * choices.length)];
      const count = 1 + Math.floor(rng() * 5);
      G.addCoin(state, idx, state.banks[idx].nextColor, count, idx, rec);
      pending.splice(pending.indexOf(rec), 1);
    }
    // conservação de moedas: o que está nos cofrinhos + o descartado =
    // inicial (8) + adicionado + moedas novas dos cofrinhos repostos
    const inBanks = state.banks.reduce((s, b) => s + b.black + b.white, 0);
    if (inBanks + state.discardedCoins !== 8 + state.totalAdded + state.freshCoins) {
      throw new Error('conservação de moedas quebrada na rodada ' + round);
    }
    if (Object.keys(state.passes).length !== 4) throw new Error('passes incompletos');
    const answererIdx = G.drawAnswerer(state);
    const bankIdx = state.passes[answererIdx];
    if (bankIdx === undefined) throw new Error('sorteado sem cofrinho recebido');
    const color = round % 2 === 1 ? 'black' : 'white';
    const actual = state.banks[bankIdx][color];
    const answerer = state.players[answererIdx];
    let answer;
    if (answerer.isBot) {
      answer = G.botAnswer(answerer, bankIdx, color);
      stats.botAnswers++;
      if (answer !== actual) stats.botErrors++;
    } else {
      answer = actual; // jogador perfeito: conta certo pelo histórico
    }
    const correct = answer === actual;
    if (correct) stats.correctAnswers++; else stats.wrongAnswers++;
    // dúvidas em ordem sorteada; jogador perfeito duvida sempre que a resposta está errada
    const order2 = G.shuffle([0, 1, 2, 3].filter((i) => i !== answererIdx), rng);
    let doubterIdx = null;
    for (const i of order2) {
      const p = state.players[i];
      if (p.isBot) {
        if (G.botWillDoubt(p, bankIdx, color, answer, rng)) { doubterIdx = i; break; }
      } else if (perfectPlayer) {
        if (!correct) { doubterIdx = 0; break; }
      }
    }
    if (correct && doubterIdx !== null) {
      stats.correctDoubtedByAnyone++;
      if (state.players[doubterIdx].isBot) stats.correctDoubtedByBot++;
    }
    if (!correct && doubterIdx !== null) stats.wrongDoubted++;
    G.resolveQuestion(state, answererIdx, bankIdx, color, answer, doubterIdx);
    G.resetBank(state, bankIdx);
  }
  stats.playerPoints = state.players[0].points;
  stats.botPoints = state.players.slice(1).map((p) => p.points);
  stats.ranking = G.ranking(state).map((p) => p.name);
  return { state, stats };
}

(function monteCarlo() {
  const GAMES = 2000;
  let agg = { botAnswers: 0, botErrors: 0, correctAnswers: 0, correctDoubtedByBot: 0,
    correctDoubtedByAnyone: 0, wrongAnswers: 0, wrongDoubted: 0, playerPoints: 0,
    playerWins: 0, botPoints: 0 };
  const rng = mulberry32(20261207);
  for (let g = 0; g < GAMES; g++) {
    const { stats } = simulateGame(rng, true); // jogador perfeito (pior caso p/ farm)
    agg.botAnswers += stats.botAnswers;
    agg.botErrors += stats.botErrors;
    agg.correctAnswers += stats.correctAnswers;
    agg.correctDoubtedByBot += stats.correctDoubtedByBot;
    agg.correctDoubtedByAnyone += stats.correctDoubtedByAnyone;
    agg.wrongAnswers += stats.wrongAnswers;
    agg.wrongDoubted += stats.wrongDoubted;
    agg.playerPoints += stats.playerPoints;
    agg.botPoints += stats.botPoints.reduce((a, b) => a + b, 0);
    if (stats.ranking[0] === 'Você') agg.playerWins++;
  }
  const botErr = agg.botErrors / agg.botAnswers;
  const doubtCorrectBot = agg.correctDoubtedByBot / agg.correctAnswers;
  const doubtCorrectAny = agg.correctDoubtedByAnyone / agg.correctAnswers;
  const doubtWrong = agg.wrongDoubted / agg.wrongAnswers;
  console.log('\n--- Monte Carlo: ' + GAMES + ' jogos (jogador perfeito) ---');
  console.log('respostas de robôs: ' + agg.botAnswers + ' | erros: ' + agg.botErrors +
    ' | taxa de erro dos robôs: ' + (botErr * 100).toFixed(1) + '% (alvo 20–30%)');
  console.log('respostas certas: ' + agg.correctAnswers + ' | duvidadas por robô: ' +
    (doubtCorrectBot * 100).toFixed(1) + '% (alvo <30%) | duvidadas por alguém: ' +
    (doubtCorrectAny * 100).toFixed(1) + '%');
  console.log('respostas erradas: ' + agg.wrongAnswers + ' | duvidadas: ' + (doubtWrong * 100).toFixed(1) + '%');
  console.log('pontos médios por jogo — jogador: ' + (agg.playerPoints / GAMES).toFixed(2) +
    ' | robôs (soma dos 3): ' + (agg.botPoints / GAMES).toFixed(2));
  console.log('vitórias do jogador perfeito: ' + (agg.playerWins / GAMES * 100).toFixed(1) + '%');
  check('taxa de erro dos robôs entre 15% e 35%', botErr >= 0.15 && botErr <= 0.35, (botErr * 100).toFixed(1) + '%');
  check('robôs duvidam de respostas certas < 30%', doubtCorrectBot < 0.30, (doubtCorrectBot * 100).toFixed(1) + '%');
  check('conservação de moedas em ' + GAMES + ' jogos', true);
})();

console.log(failures === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + failures + ' FALHA(S)');
process.exit(failures === 0 ? 0 : 1);
