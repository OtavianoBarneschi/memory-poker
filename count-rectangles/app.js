'use strict';

/* ============================================================
   Conte os Retângulos — lógica + jogo
   Contagem correta por força bruta sobre todos os sub-retângulos,
   usando soma prefixada 2D. Um retângulo é qualquer sub-grade
   contígua (r1..r2, c1..c2), de qualquer tamanho.
   ============================================================ */

/** Soma prefixada 2D: pref[r+1][c+1] = soma de grid[0..r][0..c]. */
function buildPrefix(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const pref = Array.from({ length: rows + 1 }, () => new Array(cols + 1).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pref[r + 1][c + 1] = grid[r][c] + pref[r][c + 1] + pref[r + 1][c] - pref[r][c];
    }
  }
  return pref;
}
function rectSumFromPref(pref, r1, c1, r2, c2) {
  return pref[r2 + 1][c2 + 1] - pref[r1][c2 + 1] - pref[r2 + 1][c1] + pref[r1][c1];
}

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
  const pref = buildPrefix(grid);
  let count = 0;
  for (let r1 = 0; r1 < rows; r1++) {
    for (let r2 = r1; r2 < rows; r2++) {
      for (let c1 = 0; c1 < cols; c1++) {
        for (let c2 = c1; c2 < cols; c2++) {
          if (rectSumFromPref(pref, r1, c1, r2, c2) === target) count++;
        }
      }
    }
  }
  return count;
}

/** Devolve TODOS os retângulos {r1,c1,r2,c2} que somam `target`, em ordem de varredura. */
function findAllRects(grid, target) {
  if (!Array.isArray(grid) || grid.length === 0 || !Array.isArray(grid[0]) || grid[0].length === 0) return [];
  const rows = grid.length;
  const cols = grid[0].length;
  const pref = buildPrefix(grid);
  const out = [];
  for (let r1 = 0; r1 < rows; r1++) {
    for (let r2 = r1; r2 < rows; r2++) {
      for (let c1 = 0; c1 < cols; c1++) {
        for (let c2 = c1; c2 < cols; c2++) {
          if (rectSumFromPref(pref, r1, c1, r2, c2) === target) out.push({ r1, c1, r2, c2 });
        }
      }
    }
  }
  return out;
}

/** Devolve as coordenadas {r1,c1,r2,c2} de um retângulo que soma `target`, ou null. */
function findExampleRect(grid, target) {
  const all = findAllRects(grid, target);
  return all.length ? all[0] : null;
}

/* ---------------- Geração de tabuleiro ---------------- */

const ROUNDS = [
  { rows: 3, cols: 3, maxNum: 3, time: 45, zeroProb: 0.25, negProb: 0, minCount: 4 },
  { rows: 3, cols: 4, maxNum: 3, time: 60, zeroProb: 0.25, negProb: 0, minCount: 5 },
  { rows: 4, cols: 4, maxNum: 3, time: 75, zeroProb: 0.25, negProb: 0, minCount: 6 },
  { rows: 4, cols: 5, maxNum: 4, time: 75, zeroProb: 0.25, negProb: 0.15, minCount: 8 },
  { rows: 5, cols: 5, maxNum: 4, time: 90, zeroProb: 0.25, negProb: 0.15, minCount: 10 },
];
const BASE_POINTS = 100;
const TIME_BONUS_PER_SEC = 5;

/**
 * Grade aleatória. Como no programa, células em branco valem 0 (~25%)
 * e, nas rodadas finais, algumas células são negativas (-1 ou -2).
 * `opts`: { zeroProb, negProb, negMax }.
 */
function randomGrid(rows, cols, maxNum, opts) {
  opts = opts || {};
  const zeroProb = opts.zeroProb != null ? opts.zeroProb : 0.25;
  const negProb = opts.negProb || 0;
  const negMax = opts.negMax || 2;
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => {
      const r = Math.random();
      if (r < zeroProb) return 0;
      if (r < zeroProb + negProb) return -(1 + Math.floor(Math.random() * negMax));
      return 1 + Math.floor(Math.random() * maxNum);
    }));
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

/** Gera grade + alvo com contagem jogável (nem pequena, nem enorme).
 * Em ~25% das rodadas o alvo é 0 (só existe com zeros/negativos na
 * grade). O teto de 40 protege contra explosão de contagem. */
function generateRound(cfg) {
  const minCount = cfg.minCount || 2;
  for (let attempt = 0; attempt < 200; attempt++) {
    const grid = randomGrid(cfg.rows, cfg.cols, cfg.maxNum, cfg);
    const target = Math.random() < 0.25 ? 0 : randomSubRectSum(grid);
    const count = countRectangles(grid, target);
    if (count >= minCount && count <= 40) return { grid, target, count, attempts: attempt + 1 };
  }
  // Fallback improvável: aceita o último sorteio mesmo fora da faixa.
  const grid = randomGrid(cfg.rows, cfg.cols, cfg.maxNum, cfg);
  const target = Math.random() < 0.25 ? 0 : randomSubRectSum(grid);
  return { grid, target, count: countRectangles(grid, target), attempts: 200 };
}

/** Resposta válida: só dígitos (inteiro não-negativo). Rejeita "2.9", "1e2", "0x10". */
function isValidAnswer(raw) {
  return /^\d+$/.test(raw);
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
    deadline: 0, // Date.now() do fim da rodada — o tick deriva daqui
    timerId: null,
    answered: false,
    results: [], // { round, answer, correct, points }
    allRects: [], // retângulos válidos da rodada (para navegar nos exemplos)
    exampleIdx: 0,
  };

  function showScreen(name) {
    Object.entries(screens).forEach(([key, el]) => el.classList.toggle('hidden', key !== name));
  }

  function startGame() {
    state.roundIndex = 0;
    state.score = 0;
    state.results = [];
    state._recordSaved = false;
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
    $('btn-giveup').classList.remove('hidden');
    $('btn-next').classList.add('hidden');
    $('btn-next').textContent = state.roundIndex + 1 < ROUNDS.length ? 'Próxima rodada →' : 'Ver resultado →';
    $('example-nav').classList.add('hidden');

    renderGrid(grid);
    updateTimerUI();
    clearInterval(state.timerId);
    // Prazo absoluto: o tempo restante é derivado dele a cada tick,
    // então aba oculta ou setInterval atrasado não roubam nem dão tempo.
    state.deadline = Date.now() + cfg.time * 1000;
    state.timerId = setInterval(tick, 250);
    // Abrir o teclado no celular cobriria o tabuleiro: só foca em tela larga.
    if (window.matchMedia && window.matchMedia('(min-width: 700px)').matches) {
      $('answer').focus();
    }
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
    showExample(0);
  }
  // Destaca o retângulo válido nº `idx` e atualiza "Exemplo i de N".
  function showExample(idx) {
    const all = state.allRects;
    if (!all.length) { $('example-nav').classList.add('hidden'); return; }
    state.exampleIdx = Math.max(0, Math.min(idx, all.length - 1));
    const ex = all[state.exampleIdx];
    document.querySelectorAll('.cell').forEach((cell) => {
      const r = +cell.dataset.r;
      const c = +cell.dataset.c;
      cell.classList.toggle('hit', r >= ex.r1 && r <= ex.r2 && c >= ex.c1 && c <= ex.c2);
    });
    $('example-label').textContent = `Exemplo ${state.exampleIdx + 1} de ${all.length}`;
    $('btn-ex-prev').disabled = state.exampleIdx === 0;
    $('btn-ex-next').disabled = state.exampleIdx === all.length - 1;
    $('example-nav').classList.remove('hidden');
  }

  function updateTimerUI() {
    $('hud-timer').textContent = `⏱ ${state.timeLeft} s`;
    $('hud-timer').classList.toggle('low', state.timeLeft <= 10);
    const bar = $('timer-bar');
    bar.style.width = `${(state.timeLeft / state.timeLimit) * 100}%`;
    bar.classList.toggle('low', state.timeLeft <= 10);
  }

  function tick() {
    if (state.answered) return;
    state.timeLeft = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
    updateTimerUI();
    if (state.timeLeft <= 0) {
      clearInterval(state.timerId);
      finishRound(null, true); // tempo esgotado
    }
  }
  // Ao voltar para a aba, corrige o relógio na hora (o intervalo pode
  // ter sido estrangulado em segundo plano; o prazo absoluto manda).
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !state.answered && state.timerId) tick();
  });

  function finishRound(answer, timedOut, gaveUp) {
    if (state.answered) return;
    state.answered = true;
    clearInterval(state.timerId);
    $('answer').disabled = true;
    $('btn-confirm').disabled = true;
    $('btn-confirm').classList.add('hidden');
    $('btn-giveup').classList.add('hidden');
    $('btn-next').classList.remove('hidden');

    const fb = $('feedback');
    let points = 0;
    if (timedOut) {
      fb.textContent = `⏰ Tempo esgotado! A resposta correta era ${state.correct}.`;
      fb.className = 'feedback bad';
    } else if (gaveUp) {
      fb.textContent = `🏳️ Você desistiu desta rodada. A resposta correta era ${state.correct} (0 pontos).`;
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
    // Todos os retângulos válidos, navegáveis — dá para conferir onde errou.
    state.allRects = findAllRects(state.grid, state.target);
    highlightExample();
    state.results.push({
      round: state.roundIndex + 1,
      answer: (timedOut || gaveUp) ? '—' : answer,
      correct: state.correct,
      points,
    });
  }

  // Desistir da rodada: 0 pontos e avança (sem esperar o tempo acabar).
  function giveUpRound() {
    if (state.answered) return;
    finishRound(null, false, true);
  }

  // Sair para o início no meio do jogo: para o relógio antes de trocar de tela.
  function quitToStart() {
    clearInterval(state.timerId);
    state.timerId = null;
    state.answered = true;
    showScreen('start');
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
    if (!state._recordSaved) {
      state._recordSaved = true;
      if (typeof window !== 'undefined' && window.DiaboRecords) {
        window.DiaboRecords.save('count-rectangles', { won: correctCount === ROUNDS.length, best: state.score, label: state.score + ' pts' });
      }
    }
  }

  $('btn-start').addEventListener('click', startGame);
  $('btn-again').addEventListener('click', startGame);
  $('btn-next').addEventListener('click', nextStep);
  $('btn-giveup').addEventListener('click', giveUpRound);
  $('btn-quit').addEventListener('click', quitToStart);
  $('btn-ex-prev').addEventListener('click', function () { showExample(state.exampleIdx - 1); });
  $('btn-ex-next').addEventListener('click', function () { showExample(state.exampleIdx + 1); });
  $('btn-confirm').addEventListener('click', () => {
    if (state.answered) return;
    const raw = $('answer').value.trim();
    if (!isValidAnswer(raw)) {
      $('feedback').textContent = 'Digite um número inteiro antes de confirmar (sem casas decimais).';
      $('feedback').className = 'feedback bad';
      return;
    }
    finishRound(Number(raw), false);
  });
  $('answer').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btn-confirm').click();
  });
}

/* Exporta para testes em Node sem rodar o código do navegador. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    countRectangles, findExampleRect, findAllRects,
    randomGrid, generateRound, isValidAnswer, ROUNDS,
  };
}
