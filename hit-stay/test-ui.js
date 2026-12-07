'use strict';
/* Teste da interface com DOM falso — rode com: node test-ui.js
   Regressão: sair no meio da rodada e recomeçar não pode deixar o
   loop antigo agindo na partida nova (dois loops, fases trocadas).
   Sem o token de geração, o loop antigo aplicaria fold/apostas de
   robô sobre a partida nova e apareceria no histórico. */
var fails = 0;
var unhandled = [];
process.on('unhandledRejection', function (e) { unhandled.push('rejection: ' + e); });
process.on('uncaughtException', function (e) { unhandled.push('exception: ' + e); });
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* --- DOM falso mínimo --- */
function makeEl() {
  var el = {
    textContent: '', innerHTML: '', value: 'Você', disabled: false,
    style: {}, dataset: {},
    classList: { add: function () {}, remove: function () {}, toggle: function () {} },
    _h: {},
    addEventListener: function (type, fn) {
      (el._h[type] = el._h[type] || []).push(fn);
    },
    click: function (ev) {
      (el._h.click || []).forEach(function (fn) { fn.call(el, ev || {}); });
    }
  };
  return el;
}
var els = {};
global.document = {
  querySelector: function (sel) { return els[sel] || (els[sel] = makeEl()); },
  _domReady: null,
  addEventListener: function (type, fn) { if (type === 'DOMContentLoaded') global.document._domReady = fn; }
};
global.window = { scrollTo: function () {} };

require('./app.js');
global.document._domReady();

function logHTML() { return els['#log'].innerHTML; }
function phaseText() { return els['#phase-label'].textContent; }
function clickReveal(idx) {
  var fakeCard = { getAttribute: function () { return String(idx); } };
  els['#player-seat'].click({ target: { closest: function () { return fakeCard; } } });
}
function clickAction(act) {
  var fakeBtn = {
    hasAttribute: function () { return false; },
    getAttribute: function (n) { return n === 'data-act' ? act : null; }
  };
  els['#actions'].click({ target: { closest: function () { return fakeBtn; } } });
}
async function waitFor(fn, timeoutMs) {
  var start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return true;
    await sleep(100);
  }
  return fn();
}

(async function () {
  // 1. Começa a partida e revela a carta.
  els['#btn-start'].click();
  check('após começar, pede a revelação da carta', phaseText().indexOf('Revele') === 0, phaseText());
  clickReveal(1);
  check('após revelar, entra na 1ª aposta', phaseText().indexOf('1ª aposta') === 0, phaseText());

  // 2. Sai ENQUANTO o loop espera a decisão do humano e recomeça.
  els['#btn-quit'].click();
  els['#btn-start'].click();
  clickReveal(0);
  await sleep(300); // deixa o loop antigo acordar (microtask + timers)
  check('loop antigo não desiste na partida nova (humano)',
    logHTML().indexOf('Você desistiu') === -1, logHTML());
  check('histórico da partida nova só tem início + revelação',
    (logHTML().match(/Rodada 1/g) || []).length === 1 &&
    logHTML().indexOf('pagou') === -1 && logHTML().indexOf('aumentou') === -1,
    logHTML());

  // 3. Leva a partida até a fase HIT e sai DURANTE o sleep de um robô.
  // (Na 1ª aposta os robôs agem antes do humano: o dealer é o seat 0.)
  await waitFor(function () { return els['#actions'].innerHTML.length > 0; }, 8000);
  check('vez do humano chega na 1ª aposta', els['#actions'].innerHTML.length > 0);
  clickAction('check');
  await waitFor(function () { return phaseText().indexOf('Hit ou Stay') === 0; }, 8000);
  check('partida avança para HIT após a 1ª aposta', phaseText().indexOf('Hit ou Stay') === 0, phaseText());
  await sleep(1200); // robôs pedindo carta — o loop está num sleep(750)
  els['#btn-quit'].click();
  els['#btn-start'].click();
  clickReveal(2);
  await sleep(3000); // sleeps do loop morto resolveriam aqui e agiriam
  check('loop antigo (fase HIT) não pede carta na 1ª aposta da partida nova',
    logHTML().indexOf('pediu carta') === -1 && logHTML().indexOf('ficou (STAY)') === -1,
    logHTML());
  check('partida nova segue na 1ª aposta, sem desistência fantasma do humano',
    phaseText().indexOf('1ª aposta') === 0 && logHTML().indexOf('Você desistiu') === -1,
    phaseText() + ' | ' + logHTML());

  // 4. A partida nova continua jogável: humano age e o jogo avança.
  await waitFor(function () { return els['#actions'].innerHTML.length > 0; }, 8000);
  clickAction('check');
  await waitFor(function () { return phaseText().indexOf('Hit ou Stay') === 0; }, 8000);
  check('partida nova avança para HIT após o recomeço',
    phaseText().indexOf('Hit ou Stay') === 0, phaseText());
  check('nenhuma rejeição/exceção não tratada', unhandled.length === 0, unhandled.join(' | '));

  console.log(fails === 0 && unhandled.length === 0
    ? '\nTODOS OS TESTES DE UI PASSARAM'
    : '\n' + fails + ' TESTE(S) DE UI FALHOU(ARAM)');
  process.exit(fails === 0 && unhandled.length === 0 ? 0 : 1);
})();
