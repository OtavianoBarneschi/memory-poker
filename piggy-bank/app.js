/* Piggy Bank — O Cofrinho (versão da casa, The Devil's Plan T3)
 * Lógica pura (testável em Node) + camada de UI (navegador).
 * Regras da casa — ver "Como jogar" no index.html.
 */
'use strict';

const JARS = ['A', 'B', 'C'];
const TOTAL_ROUNDS = 10;
const BOT_NAMES = ['Bia', 'Caio', 'Léo'];

/* Memória dos robôs: chance de trocar a cor na cabeça / esquecer a moeda. */
const BOT_FLIP_RATE = 0.18;   // registra a cor oposta
const BOT_FORGET_RATE = 0.05; // não registra nada
const BOT_DOUBT_IF_DIFFERS = 0.85; // duvida quando acha a resposta errada
const BOT_FALSE_DOUBT_RATE = 0.08; // duvida mesmo achando a resposta certa

/* Pontuação (regra da casa):
 * certa sem dúvida: +2 | certa com dúvida: +3 / duvidador -2
 * errada com dúvida: -3 / duvidador +1 | errada sem dúvida: -1 (regra da casa) */
const SCORE = { correctNoDoubt: 2, correctDoubted: 3, doubterWrong: -2, wrongDoubted: -3, doubterRight: 1, wrongNoDoubt: -1 };

/* ================= LÓGICA PURA ================= */

function createState(rng) {
  rng = rng || Math.random;
  const jars = {};
  for (const j of JARS) jars[j] = { black: 0, white: 0 };
  const players = [{ name: 'Você', isBot: false, points: 0, memory: null,
    stats: { asked: 0, correct: 0, doubtsWon: 0, doubtsLost: 0 } }];
  for (const name of BOT_NAMES) {
    const memory = {};
    for (const j of JARS) memory[j] = { black: 0, white: 0 };
    players.push({ name, isBot: true, points: 0, memory,
      stats: { asked: 0, correct: 0, doubtsWon: 0, doubtsLost: 0 } });
  }
  return { jars, players, round: 1, log: [], rng };
}

/** Registra uma moeda no cofrinho real e na memória (imperfeita) de cada robô. */
function addCoin(state, jar, color, adderIdx) {
  state.jars[jar][color]++;
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (!p.isBot) continue;
    const r = state.rng();
    if (r < BOT_FORGET_RATE) continue;                    // esqueceu a moeda
    if (r < BOT_FORGET_RATE + BOT_FLIP_RATE) {            // trocou a cor na cabeça
      p.memory[jar][color === 'black' ? 'white' : 'black']++;
    } else {
      p.memory[jar][color]++;
    }
  }
  state.log.push({ round: state.round, player: state.players[adderIdx].name, jar, color });
}

/** O que o robô *acha* que há no cofrinho. */
function botBelief(bot, jar, color) { return bot.memory[jar][color]; }

/** Resposta do robô: o que ele lembra (memória imperfeita). */
function botAnswer(bot, jar, color) { return botBelief(bot, jar, color); }

/** Robô decide se duvida da resposta dada por outro jogador. */
function botWillDoubt(bot, jar, color, givenAnswer, rng) {
  rng = rng || Math.random;
  const believed = botBelief(bot, jar, color);
  if (believed !== givenAnswer) return rng() < BOT_DOUBT_IF_DIFFERS;
  return rng() < BOT_FALSE_DOUBT_RATE;
}

/** Aplica a pontuação da pergunta. Retorna { correct, deltas }.
 *  doubterIdx pode ser null (ninguém duvidou). */
function resolveQuestion(state, answererIdx, jar, color, answer, doubterIdx) {
  const actual = state.jars[jar][color];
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
      ans.points += SCORE.wrongNoDoubt; deltas[answererIdx] = SCORE.wrongNoDoubt; // regra da casa
    } else {
      ans.points += SCORE.wrongDoubted; deltas[answererIdx] = SCORE.wrongDoubted;
      const d = state.players[doubterIdx];
      d.points += SCORE.doubterRight; deltas[doubterIdx] = SCORE.doubterRight;
      d.stats.doubtsWon++; ans.stats.doubtsLost++;
    }
  }
  return { correct, actual, deltas };
}

function ranking(state) {
  return [...state.players].sort((a, b) => b.points - a.points);
}

/* Exporta a lógica pura para testes em Node. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { JARS, TOTAL_ROUNDS, BOT_NAMES, SCORE, createState, addCoin,
    botBelief, botAnswer, botWillDoubt, resolveQuestion, ranking };
}

/* ================= UI (navegador) ================= */
if (typeof document !== 'undefined') {

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const coinLabel = (c) => c === 'black' ? '⚫ preta' : '⚪ branca';
const jarLabel = (j) => 'Cofre ' + j;

let state = null;
let historyFilter = 'all';
let gameOver = false;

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

function renderJars(highlightJar, revealJar) {
  const el = $('#jars');
  el.innerHTML = '';
  for (const j of JARS) {
    const d = document.createElement('div');
    d.className = 'jar' + (j === highlightJar ? ' highlight' : '');
    let body;
    if (j === revealJar) {
      body = '<div class="jar-reveal">⚫ ' + state.jars[j].black + ' &nbsp; ⚪ ' + state.jars[j].white + '</div>';
    } else {
      body = '<div class="jar-count">⚫ ? &nbsp; ⚪ ?</div>';
    }
    d.innerHTML = '<div class="jar-emoji">🏺</div><div class="jar-name">' + jarLabel(j) + '</div>' + body;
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
  const entries = state.log.filter((e) => historyFilter === 'all' || e.jar === historyFilter);
  $('#history-count').textContent = '(' + entries.length + ')';
  for (const e of entries) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="h-round">R' + e.round + '</span> · ' +
      '<span class="' + (e.player === 'Você' ? 'h-you' : '') + '">' + e.player + '</span>' +
      ' adicionou ' + coinLabel(e.color) + ' ao <b>' + jarLabel(e.jar) + '</b>';
    list.appendChild(li);
  }
  list.scrollTop = list.scrollHeight;
}

function setPhase(t) { $('#phase-label').textContent = t; }
function setRound() { $('#round-now').textContent = state.round; }

/* ---------- entrada do jogador (promises) ---------- */
function askPlayerAdd() {
  return new Promise((resolve) => {
    const area = $('#action-area');
    let jar = 'A', color = 'black';
    area.innerHTML = '<h3>🪙 Sua vez de adicionar</h3>' +
      '<p>Escolha um cofrinho e uma moeda. Todo mundo vai ver a cor — a graça é lembrar depois.</p>' +
      '<div class="pick-row" id="pick-jar">' +
        JARS.map((j) => '<button class="btn' + (j === 'A' ? ' selected' : '') + '" data-jar="' + j + '">🏺 ' + jarLabel(j) + '</button>').join('') +
      '</div>' +
      '<div class="pick-row" id="pick-color">' +
        '<button class="btn selected" data-color="black"><span class="coin black">●</span> Preta</button>' +
        '<button class="btn" data-color="white"><span class="coin white">●</span> Branca</button>' +
      '</div>' +
      '<button class="btn btn-gold" id="confirm-add">Adicionar e passar ➜</button>';
    area.querySelectorAll('#pick-jar .btn').forEach((b) => b.addEventListener('click', () => {
      jar = b.dataset.jar;
      area.querySelectorAll('#pick-jar .btn').forEach((x) => x.classList.toggle('selected', x === b));
    }));
    area.querySelectorAll('#pick-color .btn').forEach((b) => b.addEventListener('click', () => {
      color = b.dataset.color;
      area.querySelectorAll('#pick-color .btn').forEach((x) => x.classList.toggle('selected', x === b));
    }));
    area.querySelector('#confirm-add').addEventListener('click', () => resolve({ jar, color }));
  });
}

function askPlayerAnswer(jar, color) {
  return new Promise((resolve) => {
    const area = $('#action-area');
    let value = 0;
    const max = state.jars.A.black + state.jars.A.white + state.jars.B.black + state.jars.B.white +
                state.jars.C.black + state.jars.C.white + 2; // teto generoso
    area.innerHTML = '<h3>❓ Pergunta para você!</h3>' +
      '<p>Quantas moedas <strong>' + (color === 'black' ? 'pretas ⚫' : 'brancas ⚪') + '</strong> há no <strong>' + jarLabel(jar) + '</strong>?</p>' +
      '<div class="stepper"><button id="step-minus">−</button><div class="step-value" id="step-val">0</div><button id="step-plus">+</button></div>' +
      '<button class="btn btn-gold" id="confirm-answer">Confirmar resposta</button>' +
      '<p class="hint">Confira o histórico de passes se precisar — mas lembre-se: os robôs podem duvidar de você.</p>';
    const val = $('#step-val');
    $('#step-minus').addEventListener('click', () => { value = Math.max(0, value - 1); val.textContent = value; });
    $('#step-plus').addEventListener('click', () => { value = Math.min(max, value + 1); val.textContent = value; });
    $('#confirm-answer').addEventListener('click', () => resolve(value));
  });
}

function askPlayerDoubt(answererName, jar, color, answer) {
  return new Promise((resolve) => {
    const area = $('#action-area');
    area.innerHTML = '<h3>🤨 Você duvida?</h3>' +
      '<p><b>' + answererName + '</b> respondeu: <b>' + answer + '</b> moeda(s) ' +
      (color === 'black' ? 'pretas ⚫' : 'brancas ⚪') + ' no <b>' + jarLabel(jar) + '</b>.</p>' +
      '<p class="hint">Se duvidar e ele estiver errado, você ganha +1 e ele perde −3. Se duvidar e ele estiver certo, você perde −2 e ele ganha +3.</p>' +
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
async function botAddTurn(botIdx) {
  const bot = state.players[botIdx];
  const jar = JARS[Math.floor(Math.random() * JARS.length)];
  const color = Math.random() < 0.5 ? 'black' : 'white';
  await sleep(700 + Math.random() * 700);
  addCoin(state, jar, color, botIdx);
  feed('🤖 <b>' + bot.name + '</b> adicionou uma moeda ' + coinLabel(color) + ' ao <b>' + jarLabel(jar) + '</b> e passou adiante.', 'evt-add');
  renderHistory();
}

async function playRound() {
  setRound();
  setPhase('Adicionando moedas…');
  renderScores(-1);
  renderJars(null, null);

  /* Fase 1: cada jogador adiciona 1 moeda (ordem gira a cada rodada). */
  const order = [0, 1, 2, 3].map((i) => (i + state.round - 1) % 4);
  for (const idx of order) {
    renderScores(idx);
    const p = state.players[idx];
    if (p.isBot) {
      await botAddTurn(idx);
    } else {
      setPhase('Sua vez de adicionar');
      const { jar, color } = await askPlayerAdd();
      addCoin(state, jar, color, idx);
      feed('🧑 <b>Você</b> adicionou uma moeda ' + coinLabel(color) + ' ao <b>' + jarLabel(jar) + '</b> e passou adiante.', 'evt-add');
      renderHistory();
    }
  }

  /* Fase 2: pergunta. Gira quem é perguntado. */
  const answererIdx = (state.round + 1) % 4; // 1..3 bots e 0 você ao longo das rodadas
  const jar = JARS[Math.floor(Math.random() * JARS.length)];
  const color = Math.random() < 0.5 ? 'black' : 'white';
  const answerer = state.players[answererIdx];
  renderScores(answererIdx);
  renderJars(jar, null);
  setPhase('Pergunta da rodada');
  feed('❓ <b>Pergunta:</b> quantas moedas ' + coinLabel(color) + ' há no <b>' + jarLabel(jar) + '</b>? — <b>' + answerer.name + '</b> responde.', 'evt-q');
  await sleep(600);

  let answer, doubterIdx = null;
  if (answerer.isBot) {
    answer = botAnswer(answerer, jar, color);
    feed('🤖 <b>' + answerer.name + '</b> respondeu: <b>' + answer + '</b>.', 'evt-info');
    await sleep(500);
    /* Você decide primeiro se duvida; se não, os outros robôs podem duvidar. */
    const youDoubt = await askPlayerDoubt(answerer.name, jar, color, answer);
    if (youDoubt) {
      doubterIdx = 0;
      feed('🧑 <b>Você</b> duvidou de <b>' + answerer.name + '</b>! 🤨', 'evt-info');
    } else {
      for (let i = 1; i < state.players.length; i++) {
        if (i === answererIdx) continue;
        if (botWillDoubt(state.players[i], jar, color, answer)) {
          doubterIdx = i;
          feed('🤖 <b>' + state.players[i].name + '</b> duvidou de <b>' + answerer.name + '</b>! 🤨', 'evt-info');
          break;
        }
      }
      if (doubterIdx === null) feed('Ninguém duvidou.', 'evt-info');
    }
  } else {
    answer = await askPlayerAnswer(jar, color);
    feed('🧑 <b>Você</b> respondeu: <b>' + answer + '</b>.', 'evt-info');
    await sleep(400);
    for (let i = 1; i < state.players.length; i++) {
      if (botWillDoubt(state.players[i], jar, color, answer)) {
        doubterIdx = i;
        feed('🤖 <b>' + state.players[i].name + '</b> duvidou de você! 🤨', 'evt-info');
        break;
      }
      await sleep(350);
    }
    if (doubterIdx === null) feed('Ninguém duvidou.', 'evt-info');
  }

  /* Revelação + pontuação */
  await sleep(700);
  renderJars(jar, jar);
  const res = resolveQuestion(state, answererIdx, jar, color, answer, doubterIdx);
  const doubterName = doubterIdx === null ? null : state.players[doubterIdx].name;
  let msg;
  if (res.correct && doubterIdx === null) {
    msg = '✅ Resposta <b>certa</b>! ' + res.actual + ' moeda(s). Ninguém duvidou: <b>' + answerer.name + ' ' + fmtDelta(res.deltas[answererIdx]) + '</b>.';
  } else if (res.correct) {
    msg = '✅ Resposta <b>certa</b>! ' + res.actual + ' moeda(s). <b>' + doubterName + '</b> duvidou à toa: ' +
      answerer.name + ' ' + fmtDelta(res.deltas[answererIdx]) + ' · ' + doubterName + ' ' + fmtDelta(res.deltas[doubterIdx]) + '.';
  } else if (doubterIdx === null) {
    msg = '❌ Resposta <b>errada</b> — eram ' + res.actual + ', não ' + answer + '. Ninguém duvidou, mas a regra da casa cobra: <b>' +
      answerer.name + ' ' + fmtDelta(res.deltas[answererIdx]) + '</b>.';
  } else {
    msg = '❌ Resposta <b>errada</b> — eram ' + res.actual + ', não ' + answer + '. Dúvida certeira de <b>' + doubterName + '</b>: ' +
      answerer.name + ' ' + fmtDelta(res.deltas[answererIdx]) + ' · ' + doubterName + ' ' + fmtDelta(res.deltas[doubterIdx]) + '.';
  }
  feed('🏺 <b>Revelação do ' + jarLabel(jar) + ':</b> ⚫ ' + state.jars[jar].black + ' · ⚪ ' + state.jars[jar].white, 'evt-info');
  feed(msg, res.correct ? 'evt-good' : 'evt-bad');
  renderScores(-1);

  showWait('<h3>Rodada ' + state.round + ' encerrada</h3><p>' + msg + '</p>' +
    (state.round < TOTAL_ROUNDS
      ? '<button class="btn btn-gold" id="btn-next">Próxima rodada ➜</button>'
      : '<button class="btn btn-gold" id="btn-next">Ver resultado final 🏆</button>'));
  await new Promise((resolve) => {
    document.getElementById('btn-next').addEventListener('click', resolve);
  });
}

async function runGame() {
  state = createState();
  gameOver = false;
  $('#feed').innerHTML = '';
  renderHistory();
  showScreen('screen-game');
  feed('🐷 <b>O jogo começou!</b> Os 3 cofrinhos estão vazios. 10 rodadas, maior pontuação vence. Boa memória!', 'evt-info');
  while (state.round <= TOTAL_ROUNDS) {
    await playRound();
    state.round++;
  }
  endGame();
}

function endGame() {
  gameOver = true;
  const rank = ranking(state);
  const winner = rank[0];
  const you = state.players[0];
  const yourPos = rank.indexOf(you) + 1;
  $('#end-title').textContent = winner.isBot ? '🏆 ' + winner.name + ' venceu!' : '🏆 Você venceu!';
  $('#end-subtitle').textContent = winner.isBot
    ? 'Você ficou em ' + yourPos + 'º lugar com ' + you.points + ' pontos.'
    : 'Você venceu com ' + you.points + ' pontos. Memória de elefante! 🐘';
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
  showScreen('screen-end');
}

/* ---------- eventos ---------- */
document.getElementById('btn-start').addEventListener('click', runGame);
document.getElementById('btn-again').addEventListener('click', runGame);
document.getElementById('btn-how-start').addEventListener('click', () => $('#modal-how').classList.remove('hidden'));
document.getElementById('btn-how-game').addEventListener('click', () => $('#modal-how').classList.remove('hidden'));
document.getElementById('btn-close-how').addEventListener('click', () => $('#modal-how').classList.add('hidden'));
document.getElementById('modal-how').addEventListener('click', (e) => {
  if (e.target.id === 'modal-how') e.target.classList.add('hidden');
});
document.querySelectorAll('.history-filters .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    historyFilter = chip.dataset.jar;
    document.querySelectorAll('.history-filters .chip').forEach((c) => c.classList.toggle('active', c === chip));
    renderHistory();
  });
});

}
