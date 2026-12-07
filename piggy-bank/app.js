/* Piggy Bank — O Cofrinho (versão da casa, The Devil's Plan T3)
 * Lógica pura (testável em Node) + camada de UI (navegador).
 * Regras da casa — ver "Como jogar" no index.html.
 *
 * Mecânica central (como no original): cada jogador tem o SEU cofrinho.
 * A cada rodada, cada jogador adiciona moedas ao próprio cofrinho e o PASSA
 * para alguém. Quem recebe o cofrinho pode ser perguntado sobre ele.
 * Regra da casa: cada jogador recebe exatamente um cofrinho por rodada e
 * ninguém recebe o próprio — assim quem é sorteado para responder sempre
 * tem um cofrinho recebido naquela rodada.
 */
'use strict';

const TOTAL_ROUNDS = 10;
const BOT_NAMES = ['Bia', 'Caio', 'Léo'];
const NUM_PLAYERS = 4;
const MIN_ADD = 1;
const MAX_ADD = 5;

/* Memória dos robôs: cada passe é lembrado com erro de no máximo 1 moeda.
 * (Antes: 0.18 de trocar a cor + 0.05 de esquecer por moeda — os robôs
 * erravam ~58% das respostas e duvidavam de ~78% das certas.) */
const BOT_FLIP_RATE = 0.08;   // uma moeda do passe lembrada com a cor trocada
const BOT_FORGET_RATE = 0.03; // uma moeda do passe esquecida
const BOT_DOUBT_DIFF2 = 0.85; // duvida quando acha a resposta errada por >= 2
const BOT_DOUBT_DIFF1 = 0.10; // duvida quando acha a resposta errada por 1
const BOT_FALSE_DOUBT_RATE = 0.02; // duvida mesmo achando a resposta certa

/* Pontuação (próxima à do original — antes era +2 / +3/−2 / −3/+1 / −1):
 * certa sem dúvida: +1 | certa com dúvida: +2 / duvidador −1
 * errada com dúvida: −1 / duvidador +1 | errada sem dúvida: 0 (como no original) */
const SCORE = { correctNoDoubt: 1, correctDoubted: 2, doubterWrong: -1, wrongDoubted: -1, doubterRight: 1, wrongNoDoubt: 0 };

/* ================= LÓGICA PURA ================= */

function otherColor(c) { return c === 'black' ? 'white' : 'black'; }

function createState(rng) {
  rng = rng || Math.random;
  /* Cada cofrinho começa com 1 preta + 1 branca (como no original). */
  const banks = [];
  for (let i = 0; i < NUM_PLAYERS; i++) banks.push({ owner: i, black: 1, white: 1, nextColor: 'black' });
  const players = [{ name: 'Você', isBot: false, points: 0, memory: null,
    stats: { asked: 0, correct: 0, doubtsWon: 0, doubtsLost: 0 } }];
  for (const name of BOT_NAMES) {
    const memory = [];
    for (let b = 0; b < NUM_PLAYERS; b++) memory.push({ black: 1, white: 1 });
    players.push({ name, isBot: true, points: 0, memory,
      stats: { asked: 0, correct: 0, doubtsWon: 0, doubtsLost: 0 } });
  }
  return { banks, players, round: 1, log: [], rng, answerDeck: [], passes: {},
    discardedCoins: 0, totalAdded: 0, freshCoins: 0 };
}

/** Embaralha (Fisher–Yates) sem modificar o original. */
function shuffle(arr, rng) {
  rng = rng || Math.random;
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

/** Sorteia quem responde, sem repetir até todos terem respondido. */
function drawAnswerer(state) {
  if (state.answerDeck.length === 0) state.answerDeck = shuffle([0, 1, 2, 3], state.rng);
  return state.answerDeck.pop();
}

/** Para quem `passerIdx` pode passar o cofrinho nesta rodada.
 *  `pending` = jogadores que ainda não receberam cofrinho nesta rodada.
 *  `forcedIdx` = quando só resta um passe depois deste, o último jogador
 *  ainda sem cofrinho TEM que receber este passe (senão sobraria para ele
 *  receber o próprio cofrinho). Retorna a lista de destinatários válidos. */
function recipientChoices(passerIdx, pending, forcedIdx) {
  if (forcedIdx !== null && forcedIdx !== undefined) return [forcedIdx];
  return pending.filter((i) => i !== passerIdx);
}

/** Adiciona `count` moedas de `color` ao cofrinho de `bankIdx` (o cofrinho
 *  do próprio jogador) e registra o passe para `recipientIdx`.
 *  A cor do próximo passe desse cofrinho alterna (preta/branca). */
function addCoin(state, bankIdx, color, count, adderIdx, recipientIdx) {
  const bank = state.banks[bankIdx];
  bank[color] += count;
  bank.nextColor = otherColor(color);
  state.totalAdded += count;
  if (recipientIdx !== null && recipientIdx !== undefined) state.passes[recipientIdx] = bankIdx;
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (!p.isBot) continue;
    const r = state.rng();
    if (r < BOT_FORGET_RATE) {                       // esqueceu uma moeda do passe
      p.memory[bankIdx][color] += Math.max(0, count - 1);
    } else if (r < BOT_FORGET_RATE + BOT_FLIP_RATE) { // uma moeda com a cor trocada na cabeça
      p.memory[bankIdx][color] += Math.max(0, count - 1);
      p.memory[bankIdx][otherColor(color)] += 1;
    } else {
      p.memory[bankIdx][color] += count;
    }
  }
  state.log.push({ round: state.round, player: state.players[adderIdx].name, bank: bankIdx,
    color, count, to: (recipientIdx === null || recipientIdx === undefined) ? null : state.players[recipientIdx].name });
}

/** O cofrinho revelado sai do jogo: o dono recebe um cofrinho novo
 *  (1 preta + 1 branca) e a memória dos robôs sobre ele é zerada. */
function resetBank(state, bankIdx) {
  const bank = state.banks[bankIdx];
  state.discardedCoins += bank.black + bank.white;
  state.freshCoins += 2; // o cofrinho novo entra com 1 preta + 1 branca
  state.banks[bankIdx] = { owner: bankIdx, black: 1, white: 1, nextColor: 'black' };
  for (const p of state.players) {
    if (p.isBot) p.memory[bankIdx] = { black: 1, white: 1 };
  }
}

/** O que o robô *acha* que há no cofrinho. */
function botBelief(bot, bankIdx, color) { return bot.memory[bankIdx][color]; }

/** Resposta do robô: o que ele lembra (memória imperfeita). */
function botAnswer(bot, bankIdx, color) { return botBelief(bot, bankIdx, color); }

/** Robô decide se duvida da resposta dada por outro jogador.
 *  Só duvida com força quando acha a resposta errada por 2 ou mais. */
function botWillDoubt(bot, bankIdx, color, givenAnswer, rng) {
  rng = rng || Math.random;
  const diff = Math.abs(botBelief(bot, bankIdx, color) - givenAnswer);
  if (diff >= 2) return rng() < BOT_DOUBT_DIFF2;
  if (diff === 1) return rng() < BOT_DOUBT_DIFF1;
  return rng() < BOT_FALSE_DOUBT_RATE;
}

/** Aplica a pontuação da pergunta. Retorna { correct, deltas }.
 *  doubterIdx pode ser null (ninguém duvidou). */
function resolveQuestion(state, answererIdx, bankIdx, color, answer, doubterIdx) {
  const actual = state.banks[bankIdx][color];
  const correct = answer === actual;
  const deltas = {};
  const ans = state.players[answererIdx];
  ans.stats.asked++;
  if (correct) {
    ans.stats.correct++;
    if (doubterIdx === null) {
      ans.points += SCORE.correctNoDoubt; deltas[answererIdx] = SCORE.correctNoDoubt;
    } else {
      ans.points += SCORE.correctDoubted; deltas[answererIdx] = SCORE.correctDoubted;
      const d = state.players[doubterIdx];
      d.points += SCORE.doubterWrong; deltas[doubterIdx] = SCORE.doubterWrong;
      d.stats.doubtsLost++; ans.stats.doubtsWon++;
    }
  } else {
    if (doubterIdx === null) {
      ans.points += SCORE.wrongNoDoubt; deltas[answererIdx] = SCORE.wrongNoDoubt;
    } else {
      ans.points += SCORE.wrongDoubted; deltas[answererIdx] = SCORE.wrongDoubted;
      const d = state.players[doubterIdx];
      d.points += SCORE.doubterRight; deltas[doubterIdx] = SCORE.doubterRight;
      d.stats.doubtsWon++; ans.stats.doubtsLost++;
    }
  }
  return { correct, actual, deltas };
}

/** Ranking com desempate explícito: pontos, depois acertos, depois dúvidas ganhas. */
function ranking(state) {
  return [...state.players].sort((a, b) =>
    (b.points - a.points) || (b.stats.correct - a.stats.correct) || (b.stats.doubtsWon - a.stats.doubtsWon));
}

/* Exporta a lógica pura para testes em Node. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TOTAL_ROUNDS, BOT_NAMES, NUM_PLAYERS, MIN_ADD, MAX_ADD, SCORE,
    createState, shuffle, drawAnswerer, recipientChoices, addCoin, resetBank,
    botBelief, botAnswer, botWillDoubt, resolveQuestion, ranking };
}

/* ================= UI (navegador) ================= */
if (typeof document !== 'undefined') {

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const coinLabel = (c) => c === 'black' ? '⚫ preta' : '⚪ branca';
const bankLabel = (i) => i === 0 ? 'Seu cofrinho' : 'Cofre de ' + state.players[i].name;

let state = null;
let historyFilter = 'all';
let gameOver = false;
let gameToken = 0; // invalida turnos pendentes quando o jogador sai no meio do jogo

function showScreen(id) {
  for (const s of ['screen-start', 'screen-game', 'screen-end']) {
    document.getElementById(s).classList.toggle('hidden', s !== id);
  }
}

/* ---------- render ---------- */
function renderScores(activeIdx) {
  const sb = $('#scoreboard');
  sb.innerHTML = '';
  state.players.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'score-card' + (p.isBot ? '' : ' you') + (i === activeIdx ? ' active' : '');
    d.innerHTML = '<div class="s-name">' + (p.isBot ? '🤖 ' : '🧑 ') + p.name + '</div>' +
      '<div class="s-pts' + (p.points < 0 ? ' neg' : '') + '">' + p.points + '</div>';
    sb.appendChild(d);
  });
}

function renderBanks(highlightIdx, revealIdx, holders) {
  const el = $('#banks');
  el.innerHTML = '';
  for (let i = 0; i < NUM_PLAYERS; i++) {
    const d = document.createElement('div');
    d.className = 'bank' + (i === 0 ? ' mine' : '') + (i === highlightIdx ? ' highlight' : '');
    let body;
    if (i === revealIdx) {
      body = '<div class="bank-reveal">⚫ ' + state.banks[i].black + ' &nbsp; ⚪ ' + state.banks[i].white + '</div>';
    } else {
      body = '<div class="bank-count">⚫ ? &nbsp; ⚪ ?</div>';
    }
    let holder = '';
    if (holders && holders[i] !== undefined && holders[i] !== null) {
      const h = state.players[holders[i]].name;
      holder = '<div class="bank-holder">com ' + (holders[i] === 0 ? 'você' : h) + '</div>';
    }
    d.innerHTML = '<div class="bank-emoji">🐷</div><div class="bank-name">' + bankLabel(i) + '</div>' + body + holder;
    el.appendChild(d);
  }
}

function feed(html, cls) {
  const f = $('#feed');
  const p = document.createElement('p');
  if (cls) p.className = cls;
  p.innerHTML = html;
  f.appendChild(p);
  f.scrollTop = f.scrollHeight;
}

function renderHistory() {
  const list = $('#history-list');
  list.innerHTML = '';
  const entries = state.log.filter((e) => historyFilter === 'all' || String(e.bank) === historyFilter);
  $('#history-count').textContent = '(' + entries.length + ')';
  for (const e of entries) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="h-round">R' + e.round + '</span> · ' +
      '<span class="' + (e.player === 'Você' ? 'h-you' : '') + '">' + e.player + '</span>' +
      ' adicionou ' + e.count + '× ' + coinLabel(e.color) + ' ao <b>' + bankLabel(e.bank) + '</b>' +
      (e.to ? ' → passou para <b>' + e.to + '</b>' : '');
    list.appendChild(li);
  }
  list.scrollTop = list.scrollHeight;
}

function setPhase(t) { $('#phase-label').textContent = t; }
function setRound() { $('#round-now').textContent = state.round; }

/* ---------- entrada do jogador (promises) ---------- */
function askPlayerAdd(color, choices) {
  return new Promise((resolve) => {
    const area = $('#action-area');
    let count = 1;
    let recipient = choices.length === 1 ? choices[0] : null;
    area.innerHTML = '<h3>🪙 Sua vez: seu cofrinho</h3>' +
      '<p>Adicione de <strong>1 a 5 moedas ' + (color === 'black' ? 'pretas ⚫' : 'brancas ⚪') + '</strong> ' +
      'ao seu cofrinho (a cor alterna a cada rodada) e passe-o para alguém. ' +
      'Quem receber pode ser perguntado sobre ele.</p>' +
      '<div class="stepper"><button id="step-minus">−</button><div class="step-value" id="step-val">1</div><button id="step-plus">+</button></div>' +
      '<p>Passar para:</p><div class="pick-row" id="pick-recipient">' +
        choices.map((i) => '<button class="btn' + (i === recipient ? ' selected' : '') + '" data-player="' + i + '">' +
          (state.players[i].isBot ? '🤖 ' : '🧑 ') + state.players[i].name + '</button>').join('') +
      '</div>' +
      (choices.length === 1 ? '<p class="hint">Só resta ' + state.players[choices[0]].name + ' sem cofrinho — o passe é obrigatório.</p>' : '') +
      '<button class="btn btn-gold" id="confirm-add">Adicionar e passar ➜</button>';
    const val = $('#step-val');
    $('#step-minus').addEventListener('click', () => { count = Math.max(MIN_ADD, count - 1); val.textContent = count; });
    $('#step-plus').addEventListener('click', () => { count = Math.min(MAX_ADD, count + 1); val.textContent = count; });
    area.querySelectorAll('#pick-recipient .btn').forEach((b) => b.addEventListener('click', () => {
      recipient = parseInt(b.dataset.player, 10);
      area.querySelectorAll('#pick-recipient .btn').forEach((x) => x.classList.toggle('selected', x === b));
    }));
    area.querySelector('#confirm-add').addEventListener('click', () => {
      if (recipient === null) { alert('Escolha para quem passar o cofrinho!'); return; }
      resolve({ count, recipient });
    });
  });
}

function askPlayerAnswer(bankIdx, color) {
  return new Promise((resolve) => {
    const area = $('#action-area');
    let value = 0;
    const max = state.banks.reduce((s, b) => s + b.black + b.white, 0) + 2; // teto generoso
    area.innerHTML = '<h3>❓ Pergunta para você!</h3>' +
      '<p>Quantas moedas <strong>' + (color === 'black' ? 'pretas ⚫' : 'brancas ⚪') + '</strong> há no <strong>' + bankLabel(bankIdx) + '</strong>, que você recebeu nesta rodada?</p>' +
      '<div class="stepper"><button id="step-minus">−</button><div class="step-value" id="step-val">0</div><button id="step-plus">+</button></div>' +
      '<button class="btn btn-gold" id="confirm-answer">Confirmar resposta</button>' +
      '<p class="hint">Confira o histórico de passes se precisar — mas lembre-se: os robôs podem duvidar de você.</p>';
    const val = $('#step-val');
    $('#step-minus').addEventListener('click', () => { value = Math.max(0, value - 1); val.textContent = value; });
    $('#step-plus').addEventListener('click', () => { value = Math.min(max, value + 1); val.textContent = value; });
    $('#confirm-answer').addEventListener('click', () => resolve(value));
  });
}

function askPlayerDoubt(answererName, bankIdx, color, answer) {
  return new Promise((resolve) => {
    const area = $('#action-area');
    area.innerHTML = '<h3>🤨 Você duvida?</h3>' +
      '<p><b>' + answererName + '</b> respondeu: <b>' + answer + '</b> moeda(s) ' +
      (color === 'black' ? 'pretas ⚫' : 'brancas ⚪') + ' no <b>' + bankLabel(bankIdx) + '</b>.</p>' +
      '<p class="hint">Se duvidar e ele estiver errado, você ganha +1 e ele perde −1. Se duvidar e ele estiver certo, você perde −1 e ele ganha +2.</p>' +
      '<div class="duel-row">' +
      '<button class="btn btn-doubt" id="btn-doubt">🤨 Duvido!</button>' +
      '<button class="btn btn-trust" id="btn-trust">👍 Acredito</button></div>';
    $('#btn-doubt').addEventListener('click', () => resolve(true));
    $('#btn-trust').addEventListener('click', () => resolve(false));
  });
}

function showWait(html) {
  $('#action-area').innerHTML = html;
}

function fmtDelta(n) { return (n > 0 ? '+' : '') + n; }

/* ---------- fluxo do jogo ---------- */
/** Coleta as dúvidas numa ordem sorteada (você e os robôs): o primeiro
 *  a duvidar fica com a dúvida. Retorna o índice do duvidador ou null. */
async function collectDoubts(token, answererIdx, bankIdx, color, answer) {
  const order = shuffle([0, 1, 2, 3].filter((i) => i !== answererIdx));
  for (const i of order) {
    if (token !== gameToken) return null;
    const p = state.players[i];
    if (p.isBot) {
      await sleep(350);
      if (token !== gameToken) return null;
      if (botWillDoubt(p, bankIdx, color, answer)) {
        feed('🤖 <b>' + p.name + '</b> duvidou de <b>' + state.players[answererIdx].name + '</b>! 🤨', 'evt-info');
        return i;
      }
    } else {
      const youDoubt = await askPlayerDoubt(state.players[answererIdx].name, bankIdx, color, answer);
      if (token !== gameToken) return null;
      if (youDoubt) {
        feed('🧑 <b>Você</b> duvidou de <b>' + state.players[answererIdx].name + '</b>! 🤨', 'evt-info');
        return 0;
      }
      showWait('<p>⏳ Você acreditou. Aguardando os outros jogadores…</p>');
    }
  }
  return null;
}

async function botPassTurn(token, botIdx, choices) {
  const bot = state.players[botIdx];
  const color = state.banks[botIdx].nextColor;
  const count = MIN_ADD + Math.floor(Math.random() * (MAX_ADD - MIN_ADD + 1));
  const recipient = choices[Math.floor(Math.random() * choices.length)];
  await sleep(700 + Math.random() * 700);
  if (token !== gameToken) return null;
  addCoin(state, botIdx, color, count, botIdx, recipient);
  feed('🤖 <b>' + bot.name + '</b> adicionou ' + count + '× moeda ' + coinLabel(color) + ' ao próprio cofrinho e passou para <b>' +
    state.players[recipient].name + '</b>.', 'evt-add');
  renderHistory();
  return recipient;
}

async function playRound(token) {
  const alive = () => token === gameToken;
  setRound();
  setPhase('Adicionando moedas…');
  renderScores(-1);
  renderBanks(null, null, null);
  state.passes = {};

  /* Fase 1: cada jogador adiciona 1–5 moedas ao PRÓPRIO cofrinho e o passa
   * para alguém (ordem gira a cada rodada; cada um recebe exatamente um). */
  const order = [0, 1, 2, 3].map((i) => (i + state.round - 1) % 4);
  const lastPasser = order[order.length - 1];
  const pending = [0, 1, 2, 3]; // quem ainda não recebeu cofrinho nesta rodada
  for (let k = 0; k < order.length; k++) {
    if (!alive()) return false;
    const idx = order[k];
    const p = state.players[idx];
    renderScores(idx);
    const forced = (k === order.length - 2 && pending.includes(lastPasser)) ? lastPasser : null;
    const choices = recipientChoices(idx, pending, forced);
    const color = state.banks[idx].nextColor;
    let recipient;
    if (p.isBot) {
      recipient = await botPassTurn(token, idx, choices);
      if (recipient === null) return false; // jogador saiu no meio do jogo
    } else {
      setPhase('Sua vez de adicionar e passar');
      const res = await askPlayerAdd(color, choices);
      if (!alive()) return false;
      recipient = res.recipient;
      addCoin(state, idx, color, res.count, idx, recipient);
      feed('🧑 <b>Você</b> adicionou ' + res.count + '× moeda ' + coinLabel(color) + ' ao seu cofrinho e passou para <b>' +
        state.players[recipient].name + '</b>.', 'evt-add');
      renderHistory();
      showWait('<p>⏳ Você passou seu cofrinho para <b>' + state.players[recipient].name + '</b>. Aguardando os outros jogadores…</p>');
    }
    if (!alive()) return false;
    pending.splice(pending.indexOf(recipient), 1);
    renderBanks(null, null, holdersFromPasses());
  }

  /* Fase 2: pergunta. Quem responde é sorteado sem repetir até todos
   * responderem; ele responde sobre o cofrinho que RECEBEU nesta rodada.
   * A cor perguntada alterna a cada rodada. */
  const answererIdx = drawAnswerer(state);
  const bankIdx = state.passes[answererIdx];
  const color = state.round % 2 === 1 ? 'black' : 'white';
  const answerer = state.players[answererIdx];
  renderScores(answererIdx);
  renderBanks(bankIdx, null, holdersFromPasses());
  setPhase('Pergunta da rodada');
  feed('❓ <b>Pergunta:</b> quantas moedas ' + coinLabel(color) + ' há no <b>' + bankLabel(bankIdx) + '</b>, que <b>' +
    answerer.name + '</b> recebeu? — <b>' + answerer.name + '</b> responde.', 'evt-q');
  await sleep(600);
  if (!alive()) return false;

  let answer, doubterIdx = null;
  if (answerer.isBot) {
    answer = botAnswer(answerer, bankIdx, color);
    feed('🤖 <b>' + answerer.name + '</b> respondeu: <b>' + answer + '</b>.', 'evt-info');
    await sleep(500);
    if (!alive()) return false;
    doubterIdx = await collectDoubts(token, answererIdx, bankIdx, color, answer);
    if (!alive()) return false;
    if (doubterIdx === null) feed('Ninguém duvidou.', 'evt-info');
  } else {
    answer = await askPlayerAnswer(bankIdx, color);
    if (!alive()) return false;
    feed('🧑 <b>Você</b> respondeu: <b>' + answer + '</b>.', 'evt-info');
    showWait('<p>⏳ Aguardando as dúvidas dos robôs…</p>');
    await sleep(400);
    if (!alive()) return false;
    doubterIdx = await collectDoubts(token, answererIdx, bankIdx, color, answer);
    if (!alive()) return false;
    if (doubterIdx === null) feed('Ninguém duvidou.', 'evt-info');
  }

  /* Revelação + pontuação. O cofrinho revelado sai do jogo e o dono
   * recebe um cofrinho novo (1 preta + 1 branca). */
  await sleep(700);
  if (!alive()) return false;
  renderBanks(bankIdx, bankIdx, holdersFromPasses());
  const res = resolveQuestion(state, answererIdx, bankIdx, color, answer, doubterIdx);
  const revealed = { black: state.banks[bankIdx].black, white: state.banks[bankIdx].white };
  resetBank(state, bankIdx);
  const doubterName = doubterIdx === null ? null : state.players[doubterIdx].name;
  let msg;
  if (res.correct && doubterIdx === null) {
    msg = '✅ Resposta <b>certa</b>! ' + res.actual + ' moeda(s). Ninguém duvidou: <b>' + answerer.name + ' ' + fmtDelta(res.deltas[answererIdx]) + '</b>.';
  } else if (res.correct) {
    msg = '✅ Resposta <b>certa</b>! ' + res.actual + ' moeda(s). <b>' + doubterName + '</b> duvidou à toa: ' +
      answerer.name + ' ' + fmtDelta(res.deltas[answererIdx]) + ' · ' + doubterName + ' ' + fmtDelta(res.deltas[doubterIdx]) + '.';
  } else if (doubterIdx === null) {
    msg = '❌ Resposta <b>errada</b> — eram ' + res.actual + ', não ' + answer + '. Ninguém duvidou: sem pontos para ninguém.';
  } else {
    msg = '❌ Resposta <b>errada</b> — eram ' + res.actual + ', não ' + answer + '. Dúvida certeira de <b>' + doubterName + '</b>: ' +
      answerer.name + ' ' + fmtDelta(res.deltas[answererIdx]) + ' · ' + doubterName + ' ' + fmtDelta(res.deltas[doubterIdx]) + '.';
  }
  feed('🏺 <b>Revelação do ' + bankLabel(bankIdx) + ':</b> ⚫ ' + revealed.black + ' · ⚪ ' + revealed.white +
    ' — cofrinho descartado, ' + state.players[bankIdx].name + ' recebe um cofrinho novo (1⚫ + 1⚪).', 'evt-info');
  feed(msg, res.correct ? 'evt-good' : 'evt-bad');
  renderScores(-1);
  renderBanks(null, null, null);

  showWait('<h3>Rodada ' + state.round + ' encerrada</h3><p>' + msg + '</p>' +
    (state.round < TOTAL_ROUNDS
      ? '<button class="btn btn-gold" id="btn-next">Próxima rodada ➜</button>'
      : '<button class="btn btn-gold" id="btn-next">Ver resultado final 🏆</button>'));
  await new Promise((resolve) => {
    document.getElementById('btn-next').addEventListener('click', resolve);
  });
  return alive();
}

/* Quem está com cada cofrinho agora (banco -> jogador que o recebeu). */
function holdersFromPasses() {
  const holders = {};
  for (const recipient of Object.keys(state.passes)) holders[state.passes[recipient]] = parseInt(recipient, 10);
  return holders;
}

async function runGame() {
  const token = ++gameToken;
  state = createState();
  gameOver = false;
  $('#feed').innerHTML = '';
  renderHistory();
  showScreen('screen-game');
  feed('🐷 <b>O jogo começou!</b> Cada jogador tem seu cofrinho, começando com 1 moeda preta e 1 branca. 10 rodadas, maior pontuação vence. Boa memória!', 'evt-info');
  while (state.round <= TOTAL_ROUNDS) {
    const ok = await playRound(token);
    if (!ok) return; // jogador saiu no meio do jogo
    state.round++;
  }
  endGame();
}

function endGame() {
  gameOver = true;
  const rank = ranking(state);
  const you = state.players[0];
  const yourPos = rank.indexOf(you) + 1;
  const top = rank.filter((p) => p.points === rank[0].points &&
    p.stats.correct === rank[0].stats.correct && p.stats.doubtsWon === rank[0].stats.doubtsWon);
  if (top.length > 1) {
    $('#end-title').textContent = '🤝 Empate no topo!';
    $('#end-subtitle').textContent = top.map((p) => p.name).join(' e ') + ' empataram com ' +
      rank[0].points + ' pontos (acertos e dúvidas também empatados).';
  } else {
    const winner = rank[0];
    $('#end-title').textContent = winner.isBot ? '🏆 ' + winner.name + ' venceu!' : '🏆 Você venceu!';
    $('#end-subtitle').textContent = winner.isBot
      ? 'Você ficou em ' + yourPos + 'º lugar com ' + you.points + ' pontos.'
      : 'Você venceu com ' + you.points + ' pontos. Memória de elefante! 🐘';
  }
  const ol = $('#ranking');
  ol.innerHTML = '';
  const medals = ['🥇', '🥈', '🥉', '4º'];
  rank.forEach((p, i) => {
    const li = document.createElement('li');
    if (i === 0) li.className = 'winner';
    li.innerHTML = '<span>' + medals[i] + ' ' + (p.isBot ? '🤖 ' : '🧑 ') + p.name + '</span><span class="r-pts">' + p.points + ' pts</span>';
    ol.appendChild(li);
  });
  $('#end-stats').innerHTML =
    'Você respondeu ' + you.stats.correct + ' de ' + you.stats.asked + ' perguntas certas · ' +
    'Dúvidas ganhas: ' + you.stats.doubtsWon + ' · perdidas: ' + you.stats.doubtsLost;
  if (typeof window !== 'undefined' && window.DiaboRecords) {
    window.DiaboRecords.save('piggy-bank', { won: top.indexOf(you) >= 0, best: you.points, label: you.points + ' pts' });
  }
  showScreen('screen-end');
}

/* ---------- eventos ---------- */
document.getElementById('btn-start').addEventListener('click', runGame);
document.getElementById('btn-again').addEventListener('click', runGame);
document.getElementById('btn-quit').addEventListener('click', () => {
  gameToken++; // invalida o turno em andamento
  showScreen('screen-start');
});
document.getElementById('btn-how-start').addEventListener('click', () => $('#modal-how').classList.remove('hidden'));
document.getElementById('btn-how-game').addEventListener('click', () => $('#modal-how').classList.remove('hidden'));
document.getElementById('btn-close-how').addEventListener('click', () => $('#modal-how').classList.add('hidden'));
document.getElementById('modal-how').addEventListener('click', (e) => {
  if (e.target.id === 'modal-how') e.target.classList.add('hidden');
});
document.querySelectorAll('.history-filters .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    historyFilter = chip.dataset.bank;
    document.querySelectorAll('.history-filters .chip').forEach((c) => c.classList.toggle('active', c === chip));
    renderHistory();
  });
});

}
