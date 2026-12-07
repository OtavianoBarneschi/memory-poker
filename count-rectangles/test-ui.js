'use strict';
/* Teste da interface com DOM falso — rode com: node test-ui.js
   Cobre: validação da resposta, navegação nos exemplos, desistir,
   sair no meio da rodada e o relógio por prazo absoluto (drift e
   aba oculta). Usa Date.now falso para avançar o tempo. */
var fails = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* --- DOM falso mínimo --- */
function makeEl() {
  var classes = new Set();
  var el = {
    textContent: '', innerHTML: '', value: '', disabled: false,
    style: {}, dataset: {}, children: [], _h: {},
    classList: {
      add: function () { for (var i = 0; i < arguments.length; i++) classes.add(arguments[i]); },
      remove: function () { for (var i = 0; i < arguments.length; i++) classes.delete(arguments[i]); },
      toggle: function (c, force) {
        if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); }
        else if (force) classes.add(c); else classes.delete(c);
      },
      contains: function (c) { return classes.has(c); }
    },
    appendChild: function (child) { el.children.push(child); return child; },
    addEventListener: function (type, fn) { (el._h[type] = el._h[type] || []).push(fn); },
    click: function () { (el._h.click || []).forEach(function (fn) { fn.call(el); }); },
    focus: function () {}
  };
  return el;
}
var els = {};
var docHandlers = {};
global.document = {
  getElementById: function (id) { return els[id] || (els[id] = makeEl()); },
  createElement: function () { return makeEl(); },
  querySelectorAll: function () { return (els.grid ? els.grid.children : []).slice(); },
  hidden: false,
  addEventListener: function (type, fn) { docHandlers[type] = fn; }
};
global.window = { matchMedia: function () { return { matches: true }; } };

// Só agora carrega o app: com `document` definido, o bloco da interface roda.
var CR = require('./app.js');
var realNow = Date.now;
var now = 1000000;
Date.now = function () { return now; };

function gridFromDOM() {
  var grid = [];
  els.grid.children.forEach(function (cell) {
    var r = +cell.dataset.r, c = +cell.dataset.c;
    grid[r] = grid[r] || [];
    grid[r][c] = Number(cell.textContent);
  });
  return grid;
}

(async function () {
  var gridEl = global.document.getElementById('grid');

  gridEl.children.length = 0;
  els['btn-start'].click();
  check('começa na rodada 1 com grade 3x3', els['hud-round'].textContent === 'Rodada 1 de 5' &&
    gridEl.children.length === 9, els['hud-round'].textContent + ' células=' + gridEl.children.length);
  var target = Number(els['target-value'].textContent);
  var correct = CR.countRectangles(gridFromDOM(), target);

  els.answer.value = '2.9';
  els['btn-confirm'].click();
  check('resposta "2.9" rejeitada (número inteiro)', els.feedback.textContent.indexOf('inteiro') !== -1 &&
    els['btn-next'].classList.contains('hidden'), els.feedback.textContent);
  els.answer.value = '1e2';
  els['btn-confirm'].click();
  check('resposta "1e2" rejeitada', els.feedback.textContent.indexOf('inteiro') !== -1);
  els.answer.value = '0x10';
  els['btn-confirm'].click();
  check('resposta "0x10" rejeitada', els.feedback.textContent.indexOf('inteiro') !== -1);

  els.answer.value = String(correct);
  els['btn-confirm'].click();
  check('resposta correta aceita', els.feedback.textContent.indexOf('Correto') !== -1, els.feedback.textContent);
  check('navegação de exemplos aparece ("Exemplo 1 de N")',
    !els['example-nav'].classList.contains('hidden') &&
    els['example-label'].textContent === 'Exemplo 1 de ' + correct,
    els['example-label'].textContent);
  if (correct > 1) {
    els['btn-ex-next'].click();
    check('avança para o exemplo 2', els['example-label'].textContent === 'Exemplo 2 de ' + correct,
      els['example-label'].textContent);
    els['btn-ex-prev'].click();
    check('volta para o exemplo 1', els['example-label'].textContent === 'Exemplo 1 de ' + correct);
  }

  // Rodada 2: relógio por prazo absoluto.
  gridEl.children.length = 0;
  els['btn-next'].click();
  check('avança para a rodada 2', els['hud-round'].textContent === 'Rodada 2 de 5');
  now += 30000; // 30 s passam de uma vez (como numa aba oculta)
  await sleep(400); // um tick de 250 ms lê o prazo absoluto
  check('relógio desconta 30 s de uma vez (prazo absoluto, sem drift)',
    els['hud-timer'].textContent.indexOf('30') !== -1, els['hud-timer'].textContent);

  // Aba oculta até depois do prazo: ao voltar, o tempo esgotou.
  global.document.hidden = true;
  now += 40000;
  global.document.hidden = false;
  docHandlers.visibilitychange();
  check('ao voltar da aba oculta após o prazo, tempo esgotado',
    els.feedback.textContent.indexOf('Tempo esgotado') !== -1, els.feedback.textContent);

  // Rodada 3: desistir e sair.
  gridEl.children.length = 0;
  els['btn-next'].click();
  els['btn-giveup'].click();
  check('desistir mostra a resposta correta com 0 pontos',
    els.feedback.textContent.indexOf('desistiu') !== -1 &&
    els.feedback.textContent.indexOf('(0 pontos)') !== -1, els.feedback.textContent);
  gridEl.children.length = 0;
  els['btn-next'].click();
  els['btn-quit'].click();
  check('sair volta para o início e esconde o jogo',
    !els['screen-start'].classList.contains('hidden') &&
    els['screen-game'].classList.contains('hidden'));

  Date.now = realNow;
  console.log(fails === 0 ? '\nTODOS OS TESTES DE UI PASSARAM' : '\n' + fails + ' TESTE(S) DE UI FALHOU(ARAM)');
  process.exit(fails === 0 ? 0 : 1);
})();
