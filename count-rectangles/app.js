'use strict';

/* ============================================================
   Conte os Retângulos — lógica + jogo
   Contagem correta por força bruta sobre todos os sub-retângulos,
   usando soma prefixada 2D. Um retângulo é qualquer sub-grade
   contígua (r1..r2, c1..c2), de qualquer tamanho.
   ============================================================ */

/**
 * Conta quantos sub-retângulos da grade somam exatamente `target`.
 * @param {number[][]} grid - matriz de números (linhas x colunas)
 * @param {number} target - soma-alvo
 * @returns {number} quantidade de sub-retângulos com soma == target
 */
function countRectangles(grid, target) {
  if (!Array.isArray(grid) || grid.length === 0 || !Array.isArray(grid[0]) || grid[0].length === 0) return 0;
  const rows = grid.length;
  const cols = grid[0].length;

  // Soma prefixada: pref[r+1][c+1] = soma de grid[0..r][0..c]
  const pref = Array.from({ length: rows + 1 }, () => new Array(cols + 1).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pref[r + 1][c + 1] = grid[r][c] + pref[r][c + 1] + pref[r + 1][c] - pref[r][c];
    }
  }
  const rectSum = (r1, c1, r2, c2) =>
    pref[r2 + 1][c2 + 1] - pref[r1][c2 + 1] - pref[r2 + 1][c1] + pref[r1][c1];

  let count = 0;
  for (let r1 = 0; r1 < rows; r1++) {
    for (let r2 = r1; r2 < rows; r2++) {
      for (let c1 = 0; c1 < cols; c1++) {
        for (let c2 = c1; c2 < cols; c2++) {
          if (rectSum(r1, c1, r2, c2) === target) count++;
        }
      }
    }
  }
  return count;
}

/** Devolve as coordenadas {r1,c1,r2,c2} de um retângulo que soma `target`, ou null. */
function findExampleRect(grid, target) {
  const rows = grid.length;
  const cols = grid[0].length;
  const pref = Array.from({ length: rows + 1 }, () => new Array(cols + 1).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pref[r + 1][c + 1] = grid[r][c] + pref[r][c + 1] + pref[r + 1][c] - pref[r][c];
    }
  }
  for (let r1 = 0; r1 < rows; r1++) {
    for (let r2 = r1; r2 < rows; r2++) {
      for (let c1 = 0; c1 < cols; c1++) {
        for (let c2 = c1; c2 < cols; c2++) {
          const sum = pref[r2 + 1][c2 + 1] - pref[r1][c2 + 1] - pref[r2 + 1][c1] + pref[r1][c1];
          if (sum === target) return { r1, c1, r2, c2 };
        }
      }
    }
  }
  return null;
}

/* ---------------- Geração de tabuleiro ---------------- */

const ROUNDS = [
  { rows: 3, cols: 3, maxNum: 3, time: 60 },
  { rows: 3, cols: 4, maxNum: 3, time: 60 },
  { rows: 4, cols: 4, maxNum: 3, time: 75 },
  { rows: 4, cols: 5, maxNum: 4, time: 75 },
  { rows: 5, cols: 5, maxNum: 4, time: 90 },
];
const BASE_POINTS = 100;
const TIME_BONUS_PER_SEC = 5;

function randomGrid(rows, cols, maxNum) {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 1 + Math.floor(Math.random() * maxNum)));
}

/** Soma de um sub-retângulo aleatório — garante que o alvo sempre tem solução. */
function randomSubRectSum(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const r1 = Math.floor(Math.random() * rows);
  const r2 = r1 + Math.floor(Math.random() * (rows - r1));
  const c1 = Math.floor(Math.random() * cols);
  const c2 = c1 + Math.floor(Math.random() * (cols - c1));
  let sum = 0;
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) sum += grid[r][c];
  return sum;
}

/** Gera grade + alvo com contagem jogável (nem 0, nem enorme). */
function generateRound(cfg) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const grid = randomGrid(cfg.rows, cfg.cols, cfg.maxNum);
    const target = randomSubRectSum(grid);
    const count = countRectangles(grid, target);
    if (count >= 2 && count <= 40) return { grid, target, count };
  }
  // Fallback improvável: aceita o último sorteio mesmo fora da faixa.
  const grid = randomGrid(cfg.rows, cfg.cols, cfg.maxNum);
  const target = randomSubRectSum(grid);
  return { grid, target, count: countRectangles(grid, target) };
}

/* ---------------- Jogo (navegador) ---------------- */

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const screens = { start: $('screen-start'), game: $('screen-game'), end: $('screen-end') };

  const state = {
    roundIndex: 0,
    score: 0,
    grid: null,
    target: 0,
    correct: 0,
    timeLeft: 0,
    timeLimit: 0,
    timerId: null,
    answered: false,
    results: [], // { round, answer, correct, points }
  };

  function showScreen(name) {
    Object.entries(screens).forEach(([key, el]) => el.classList.toggle('hidden', key !== name));
  }

  function startGame() {
    state.roundIndex = 0;
    state.score = 0;
    state.results = [];
    showScreen('game');
    startRound();
  }

  function startRound() {
    const cfg = ROUNDS[state.roundIndex];
    const { grid, target, count } = generateRound(cfg);
    state.grid = grid;
    state.target = target;
    state.correct = count;
    state.timeLimit = cfg.time;
    state.timeLeft = cfg.time;
    state.answered = false;

    $('hud-round').textContent = `Rodada ${state.roundIndex + 1} de ${ROUNDS.length}`;
    $('hud-score').textContent = `Pontos: ${state.score}`;
    $('hud-grid-size').textContent = `Grade ${cfg.rows}×${cfg.cols}`;
    $('target-value').textContent = target;
    $('feedback').textContent = '';
    $('feedback').className = 'feedback';
    $('answer').value = '';
    $('answer').disabled = false;
    $('btn-confirm').disabled = false;
    $('btn-confirm').classList.remove('hidden');
    $('btn-next').classList.add('hidden');
    $('btn-next').textContent = state.roundIndex + 1 < ROUNDS.length ? 'Próxima rodada →' : 'Ver resultado →';

    renderGrid(grid);
    updateTimerUI();
    clearInterval(state.timerId);
    state.timerId = setInterval(tick, 1000);
    $('answer').focus();
  }

  function renderGrid(grid) {
    const el = $('grid');
    el.innerHTML = '';
    el.style.gridTemplateColumns = `repeat(${grid[0].length}, auto)`;
    grid.forEach((row, r) => {
      row.forEach((value, c) => {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.textContent = value;
        cell.dataset.r = r;
        cell.dataset.c = c;
        el.appendChild(cell);
      });
    });
  }

  function highlightExample() {
    const ex = findExampleRect(state.grid, state.target);
    if (!ex) return;
    document.querySelectorAll('.cell').forEach((cell) => {
      const r = +cell.dataset.r;
      const c = +cell.dataset.c;
      if (r >= ex.r1 && r <= ex.r2 && c >= ex.c1 && c <= ex.c2) cell.classList.add('hit');
    });
  }

  function updateTimerUI() {
    $('hud-timer').textContent = `⏱ ${state.timeLeft} s`;
    $('hud-timer').classList.toggle('low', state.timeLeft <= 10);
    const bar = $('timer-bar');
    bar.style.width = `${(state.timeLeft / state.timeLimit) * 100}%`;
    bar.classList.toggle('low', state.timeLeft <= 10);
  }

  function tick() {
    state.timeLeft--;
    updateTimerUI();
    if (state.timeLeft <= 0) {
      clearInterval(state.timerId);
      finishRound(null, true); // tempo esgotado
    }
  }

  function finishRound(answer, timedOut) {
    if (state.answered) return;
    state.answered = true;
    clearInterval(state.timerId);
    $('answer').disabled = true;
    $('btn-confirm').disabled = true;
    $('btn-confirm').classList.add('hidden');
    $('btn-next').classList.remove('hidden');

    const fb = $('feedback');
    let points = 0;
    if (timedOut) {
      fb.textContent = `⏰ Tempo esgotado! A resposta correta era ${state.correct}.`;
      fb.className = 'feedback bad';
    } else if (answer === state.correct) {
      points = BASE_POINTS + state.timeLeft * TIME_BONUS_PER_SEC;
      state.score += points;
      fb.textContent = `✅ Correto! ${state.correct} retângulos. +${points} pontos (${BASE_POINTS} + ${state.timeLeft} s × ${TIME_BONUS_PER_SEC}).`;
      fb.className = 'feedback ok';
    } else {
      fb.textContent = `❌ Errou. Você disse ${answer}, mas a resposta correta era ${state.correct}.`;
      fb.className = 'feedback bad';
    }
    $('hud-score').textContent = `Pontos: ${state.score}`;
    highlightExample();
    state.results.push({
      round: state.roundIndex + 1,
      answer: timedOut ? '—' : answer,
      correct: state.correct,
      points,
    });
  }

  function nextStep() {
    state.roundIndex++;
    if (state.roundIndex < ROUNDS.length) startRound();
    else showEnd();
  }

  function showEnd() {
    showScreen('end');
    $('final-score').textContent = state.score;
    const correctCount = state.results.filter((r) => r.points > 0).length;
    $('final-message').textContent =
      correctCount === ROUNDS.length ? 'Perfeito! Você acertou todas as rodadas. 👑' :
      correctCount >= 3 ? `Muito bem! Você acertou ${correctCount} de ${ROUNDS.length} rodadas.` :
      correctCount >= 1 ? `Você acertou ${correctCount} de ${ROUNDS.length} rodadas. Tente de novo!` :
      'Nenhum acerto desta vez — tente de novo, a prática conta retângulos!';
    $('results-body').innerHTML = state.results.map((r) => (
      `<tr><td>${r.round}</td><td>${r.answer}</td><td>${r.correct}</td><td>${r.points}</td></tr>`
    )).join('');
  }

  $('btn-start').addEventListener('click', startGame);
  $('btn-again').addEventListener('click', startGame);
  $('btn-next').addEventListener('click', nextStep);
  $('btn-confirm').addEventListener('click', () => {
    if (state.answered) return;
    const raw = $('answer').value.trim();
    if (raw === '' || Number.isNaN(Number(raw))) {
      $('feedback').textContent = 'Digite um número antes de confirmar.';
      $('feedback').className = 'feedback bad';
      return;
    }
    finishRound(Math.floor(Number(raw)), false);
  });
  $('answer').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btn-confirm').click();
  });
}

/* Exporta para testes em Node sem rodar o código do navegador. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { countRectangles, findExampleRect, generateRound, ROUNDS };
}
