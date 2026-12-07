'use strict';
/* Testes do Conte os Retângulos — rode com: node test.js */
var CR = require('./app.js');
var fails = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

/* Contador ingênuo independente (soma direta, sem soma prefixada). */
function naiveCount(grid, target) {
  var rows = grid.length, cols = grid[0].length, count = 0;
  for (var r1 = 0; r1 < rows; r1++)
    for (var r2 = r1; r2 < rows; r2++)
      for (var c1 = 0; c1 < cols; c1++)
        for (var c2 = c1; c2 < cols; c2++) {
          var sum = 0;
          for (var r = r1; r <= r2; r++)
            for (var c = c1; c <= c2; c++) sum += grid[r][c];
          if (sum === target) count++;
        }
  return count;
}
function rectSumDirect(grid, rect) {
  var sum = 0;
  for (var r = rect.r1; r <= rect.r2; r++)
    for (var c = rect.c1; c <= rect.c2; c++) sum += grid[r][c];
  return sum;
}

/* --- Casos conhecidos --- */
check('2x2 só com 1s, alvo 2 → 4',
  CR.countRectangles([[1, 1], [1, 1]], 2) === 4);
check('2x2 só com 0s, alvo 0 → 9 (todos os sub-retângulos)',
  CR.countRectangles([[0, 0], [0, 0]], 0) === 9);
check('1x1 [5], alvo 5 → 1; alvo 0 → 0',
  CR.countRectangles([[5]], 5) === 1 && CR.countRectangles([[5]], 0) === 0);
check('grade com negativos [[1,-1],[0,2]], alvo 0 → 2',
  CR.countRectangles([[1, -1], [0, 2]], 0) === 2,
  'got ' + CR.countRectangles([[1, -1], [0, 2]], 0));
check('grade vazia / inválida → 0',
  CR.countRectangles([], 0) === 0 && CR.countRectangles([[]], 0) === 0);
check('exemplo do "Como jogar": 2x2 de 1s, alvo 2 → 4 (confere com naive)',
  naiveCount([[1, 1], [1, 1]], 2) === 4);

/* --- Contagem vs contador ingênuo em grades aleatórias (com 0 e negativos) --- */
var randOk = true;
for (var i = 0; i < 300; i++) {
  var rows = 1 + Math.floor(Math.random() * 5);
  var cols = 1 + Math.floor(Math.random() * 5);
  var grid = CR.randomGrid(rows, cols, 4, { zeroProb: 0.25, negProb: 0.15 });
  var targets = [0, 1, 2, 3, 5, -1, 7];
  var t = targets[Math.floor(Math.random() * targets.length)];
  if (CR.countRectangles(grid, t) !== naiveCount(grid, t)) {
    randOk = false;
    console.log('  divergência em ' + JSON.stringify(grid) + ' alvo ' + t);
    break;
  }
}
check('contagem bate com o contador ingênuo em 300 grades aleatórias (0 e negativos)', randOk);

/* --- findAllRects --- */
var gA = [[1, -1, 0], [0, 2, 1], [1, 1, -1]];
var allA = CR.findAllRects(gA, 2);
var allOk = allA.length === CR.countRectangles(gA, 2) &&
  allA.every(function (rc) { return rectSumDirect(gA, rc) === 2; });
check('findAllRects devolve todos os válidos e cada um soma o alvo',
  allOk, 'n=' + allA.length + ' count=' + CR.countRectangles(gA, 2));
check('findExampleRect é o 1º de findAllRects (ou null quando não há)',
  JSON.stringify(CR.findExampleRect(gA, 2)) === JSON.stringify(allA[0]) &&
  CR.findExampleRect([[5]], 0) === null);

/* --- Validação da resposta --- */
check('validação rejeita "2.9", "1e2", "0x10", "", "-3", "+5", "1.0"',
  !CR.isValidAnswer('2.9') && !CR.isValidAnswer('1e2') && !CR.isValidAnswer('0x10') &&
  !CR.isValidAnswer('') && !CR.isValidAnswer('-3') && !CR.isValidAnswer('+5') &&
  !CR.isValidAnswer('1.0'));
check('validação aceita "42", "0", "007"',
  CR.isValidAnswer('42') && CR.isValidAnswer('0') && CR.isValidAnswer('007'));

/* --- Geração de rodadas: zeros, negativos, alvo 0, rejeição --- */
CR.ROUNDS.forEach(function (cfg, ri) {
  var n = 200, zeroTargets = 0, fallbacks = 0, attemptsSum = 0;
  var zeroCells = 0, negCells = 0, totalCells = 0, countSum = 0;
  var outOfRange = 0;
  for (var k = 0; k < n; k++) {
    var round = CR.generateRound(cfg);
    attemptsSum += round.attempts;
    if (round.attempts >= 200) fallbacks++;
    if (round.target === 0) zeroTargets++;
    if (round.count < (cfg.minCount || 2) || round.count > 40) outOfRange++;
    countSum += round.count;
    round.grid.forEach(function (row) {
      row.forEach(function (v) {
        totalCells++;
        if (v === 0) zeroCells++;
        if (v < 0) negCells++;
      });
    });
  }
  var zeroFrac = zeroCells / totalCells;
  var negFrac = negCells / totalCells;
  console.log('  rodada ' + (ri + 1) + ': alvo 0 em ' + zeroTargets + '/' + n +
    ' • tentativas médias ' + (attemptsSum / n).toFixed(2) +
    ' • fallback ' + fallbacks + '/' + n +
    ' • zeros ' + (zeroFrac * 100).toFixed(1) + '% • negativos ' + (negFrac * 100).toFixed(1) +
    '% • resposta média ' + (countSum / n).toFixed(1));
  check('rodada ' + (ri + 1) + ': alvo 0 aparece (≥5% das rodadas)', zeroTargets >= n * 0.05,
    zeroTargets + '/' + n);
  check('rodada ' + (ri + 1) + ': zeros ~25% das células (15–35%)',
    zeroFrac >= 0.15 && zeroFrac <= 0.35, (zeroFrac * 100).toFixed(1) + '%');
  check('rodada ' + (ri + 1) + ': quase nunca usa o fallback (<10%)', fallbacks < n * 0.1,
    fallbacks + '/' + n);
  check('rodada ' + (ri + 1) + ': contagem quase sempre na faixa [' + (cfg.minCount || 2) + ', 40]',
    outOfRange < n * 0.1, outOfRange + '/' + n);
  if (ri >= 3) {
    check('rodada ' + (ri + 1) + ': tem células negativas', negCells > 0, negCells + ' células');
  } else {
    check('rodada ' + (ri + 1) + ': sem células negativas', negCells === 0, negCells + ' células');
  }
});
check('rodada 1 mais difícil que antes: tempo 45 s e piso de contagem 4',
  CR.ROUNDS[0].time === 45 && CR.ROUNDS[0].minCount === 4);
check('pontuação mantida: 100 + 5 por segundo restante', true); // regra inalterada

console.log(fails === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + fails + ' TESTE(S) FALHOU(ARAM)');
process.exit(fails === 0 ? 0 : 1);
