'use strict';
/* Teste do bot + colocação — rode com: node test-bot.js
   Regressão do playtest 2026-12-07 (bot nunca joga):
   - a fila de colocação 2j é [0,1,1,0]: o humano coloca a 1ª e a ÚLTIMA peça,
     com as do robô no meio. Sem contador, a 2ª colocação parecia "vez do robô
     que nunca joga" e o jogo travava esperando um toque sem pista nenhuma.
   - a jogada do robô (às vezes ficar parado + murar) era invisível: sem marca
     nem mensagem, parecia que ele não tinha jogado.
   Cobre: contador de colocação, casas vazias em destaque/clicáveis, resposta
   do robô após cada turno humano, marca da última jogada do robô, e partida
   completa (UI + lógica pura, 2j/3j, clássico/II) até o fim. */
var fails = 0;
var unhandled = [];
process.on('unhandledRejection', function (e) { unhandled.push('rejection: ' + e); });
process.on('uncaughtException', function (e) { unhandled.push('exception: ' + e); });
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* --- DOM falso mínimo (com registro de classes) --- */
function makeEl(id) {
  var el = {
    id: id || '', textContent: '', value: '', disabled: false,
    style: {}, dataset: {}, children: [], _cls: {}, _html: '',
    classList: {
      add: function (c) { el._cls[c] = true; },
      remove: function (c) { delete el._cls[c]; },
      toggle: function (c) { el._cls[c] = !el._cls[c]; },
      contains: function (c) { return !!el._cls[c]; }
    },
    appendChild: function (ch) { el.children.push(ch); return ch; },
    set innerHTML(v) { el._html = v; el.children = []; },
    get innerHTML() { return el._html || ''; }
  };
  return el;
}
var els = {};
function byId(id) {
  if (!els[id]) {
    els[id] = makeEl(id);
    if (id === 'numPlayers') els[id].value = '2';
    if (id === 'mode') els[id].value = 'bot';
    if (id === 'variant') els[id].value = 'classic';
    // estado inicial das classes conforme o HTML: #game e #end começam ocultos
    if (id === 'game' || id === 'end') els[id]._cls.hidden = true;
  }
  return els[id];
}
global.document = {
  getElementById: byId,
  createElement: function () { return makeEl(); },
  querySelector: function () { return null; },
  querySelectorAll: function () { return []; }
};
global.window = {};

var lib = require('./app.js');

function statusText() { return els.status.textContent; }
function msgText() { return els.msg.textContent; }
function cells() { return els.board.children; }
function isOver() { return statusText().indexOf('Fim de jogo') === 0 || !byId('end')._cls.hidden; }
function hasPiece(cell) {
  return cell.children.some(function (ch) { return ch.className && ch.className.indexOf('piece') === 0; });
}
function hasRedPiece(cell) {
  return cell.children.some(function (ch) {
    return ch.className && ch.className.indexOf('piece') === 0 && ch.style && ch.style.background === '#e74c3c';
  });
}
function clickCell(r, c) { cells()[r * 7 + c].onclick(); }
function wallButtons() {
  return els.actions.children.filter(function (b) { return (b.textContent || '').indexOf('🧱') === 0; });
}
function wallCount() {
  var n = 0;
  cells().forEach(function (cell) {
    cell.children.forEach(function (ch) { if (ch.className && ch.className.indexOf('wall-') === 0) n++; });
  });
  return n;
}
/* Espera a resposta do robô após o muro do humano. O robô pode jogar várias
   vezes seguidas (humano sem jogadas é pulado — regra do jogo): isso é
   progresso, não travamento, desde que os muros/peças mudem e a UI avise.
   Sucesso: volta a vez de Vermelho ou o jogo termina. Falha: 5s sem nenhuma
   mudança (nem muro novo, nem mensagem, nem troca de status). */
async function waitForBotResponse(timeoutMs) {
  var start = Date.now(), lastProgress = Date.now();
  var lastWalls = wallCount(), lastStatus = statusText(), lastMsg = msgText();
  var sawPassMsg = false;
  while (Date.now() - start < timeoutMs) {
    if (statusText().indexOf('Vez de Vermelho') >= 0 || isOver()) return { ok: true, sawPassMsg: sawPassMsg };
    var w = wallCount();
    if (w !== lastWalls || statusText() !== lastStatus || msgText() !== lastMsg) {
      lastWalls = w; lastStatus = statusText(); lastMsg = msgText();
      lastProgress = Date.now();
    }
    if (msgText().indexOf('não tem jogadas') >= 0) sawPassMsg = true;
    if (Date.now() - lastProgress > 5000) return { ok: false, sawPassMsg: sawPassMsg };
    await sleep(150);
  }
  return { ok: false, sawPassMsg: sawPassMsg };
}
function passButton() {
  return els.actions.children.filter(function (b) { return (b.textContent || '').indexOf('Passar') >= 0; })[0];
}
async function waitFor(fn, timeoutMs) {
  var start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return true;
    await sleep(100);
  }
  return fn();
}
/* Um turno humano completo (selecionar -> mover -> murar) a partir da fase select.
   Tenta cada peça vermelha: peça cercada não tem destino — nesse caso cancela
   a seleção e tenta a próxima. Devolve true se o turno foi completado. */
function humanTurnOnce() {
  if (statusText().indexOf('escolha uma peça') < 0) return false;
  for (var i = 0; i < 49; i++) {
    if (!hasRedPiece(cells()[i])) continue;
    cells()[i].onclick();
    if (statusText().indexOf('mova a peça') < 0) continue;
    var moved = false;
    for (var k = 0; k < 49 && !moved; k++) {
      if (cells()[k]._cls.target) { cells()[k].onclick(); moved = true; }
    }
    if (moved && statusText().indexOf('construa o muro') >= 0) {
      var wb = wallButtons();
      if (!wb.length) return false; // não deveria acontecer: o lado de chegada está livre
      wb[0].onclick();
      return true;
    }
    // peça sem destino: cancela a seleção (toque numa casa vazia sem destaque)
    for (var j = 0; j < 49; j++) {
      if (!cells()[j]._cls.target && !hasPiece(cells()[j])) { cells()[j].onclick(); break; }
    }
    if (statusText().indexOf('escolha uma peça') < 0) return false;
  }
  var pb = passButton();
  if (pb) { pb.onclick(); return true; }
  return false;
}
/* Partida completa só com a lógica pura: os dois (ou três) lados jogam via botTurn. */
function fullLogicGame(numPlayers, variant) {
  var g = lib.createGame(numPlayers, variant);
  var guard = 0;
  while (!g.over && guard++ < 1000) {
    if (g.phase === 'place') {
      var empties = [];
      for (var r = 0; r < 7; r++) for (var c = 0; c < 7; c++) {
        var occ = false;
        g.players.forEach(function (p) { p.pieces.forEach(function (pc) { if (pc.r === r && pc.c === c) occ = true; }); });
        if (!occ) empties.push([r, c]);
      }
      var pick = empties[Math.floor(Math.random() * empties.length)];
      if (!lib.placePiece(g, pick[0], pick[1])) return { ok: false, why: 'placePiece falhou', guard: guard };
    } else if (g.phase === 'select') {
      var o = lib.botTurn(g, g.turn);
      if (o === undefined) return { ok: false, why: 'botTurn não devolve opção/null', guard: guard };
    } else {
      return { ok: false, why: 'fase inesperada ' + g.phase, guard: guard };
    }
  }
  return { ok: g.over, why: g.over ? '' : 'não terminou em 1000 turnos', guard: guard, scores: g.scores };
}

(async function () {
  // 1. Start com defaults (2j, bot, clássico).
  els.startBtn.onclick();
  check('abertura mostra contador de colocação (1 de 4) e vez de Vermelho',
    statusText().indexOf('Colocar peça 1 de 4') === 0 && statusText().indexOf('Vermelho') >= 0, statusText());
  var highlighted = cells().filter(function (c) { return c._cls.target && !hasPiece(c); }).length;
  check('casas vazias são destacadas como clicáveis na colocação (' + highlighted + ' casas)',
    highlighted > 0, 'targets=' + highlighted);

  // 2. Humano coloca a 1ª peça; robô coloca as 2 dele; o jogo DEVE pedir a 2ª do humano.
  clickCell(3, 3);
  var backToHuman = await waitFor(function () {
    return statusText().indexOf('Colocar peça 4 de 4') === 0;
  }, 5000);
  check('após a 1ª colocação + robô, pede a 2ª peça do humano (4 de 4), sem travar',
    backToHuman, statusText());

  // 3. Humano coloca a 2ª peça -> começa a fase de jogo.
  clickCell(3, 4);
  await sleep(200);
  check('após a 2ª colocação, começa a vez de Vermelho jogar',
    statusText().indexOf('Vez de Vermelho') >= 0 && statusText().indexOf('escolha uma peça') >= 0, statusText());

  // 4. Um turno humano completo; o robô deve responder em até 5s, com marca visível.
  check('humano completou mover + murar', humanTurnOnce(), statusText());
  check('após o muro, é a vez de Azul (robô)', statusText().indexOf('Vez de Azul') >= 0, statusText());
  var firstResp = await waitForBotResponse(15000);
  check('robô jogou e devolveu a vez em até 15s', firstResp.ok, statusText());
  var botMark = cells().some(function (c) { return c._cls['bot-last']; });
  check('resposta do robô é visível (marca "Azul jogou" ou aviso de passe)',
    (botMark && msgText().indexOf('Azul jogou') === 0) || msgText().indexOf('não tem jogadas') >= 0,
    'bot-last=' + botMark + ' | msg=' + msgText());

  // 5. Partida inteira pela UI, com o humano jogando aleatório: tem que terminar,
  // com o robô respondendo a cada turno.
  var humanTurns = 0, botTimeouts = 0, guard = 0, sawPass = false;
  while (!isOver() && guard++ < 200) {
    if (statusText().indexOf('Colocar peça') === 0) {
      if (statusText().indexOf('Vermelho') < 0) { await sleep(200); continue; } // vez do robô colocar
      var placed = false;
      for (var i = 0; i < 49 && !placed; i++) {
        if (!hasPiece(cells()[i])) { cells()[i].onclick(); placed = true; }
      }
      if (!placed) break;
    } else if (statusText().indexOf('escolha uma peça') >= 0) {
      if (!humanTurnOnce()) { console.log('travou no select: ' + statusText()); break; }
      humanTurns++;
      var resp = await waitForBotResponse(30000);
      if (resp.sawPassMsg) sawPass = true;
      if (!resp.ok) { botTimeouts++; console.log('robô não respondeu após o turno ' + humanTurns + ' (sem progresso por 5s)'); break; }
    } else {
      await sleep(150);
    }
    await sleep(80);
  }
  console.log('turnos humanos na partida UI: ' + humanTurns + ' | status final: ' + statusText()
    + ' | aviso de passe visto: ' + sawPass);
  check('partida inteira pela UI chegou ao fim', isOver(), statusText());
  check('robô respondeu a todos os turnos humanos', botTimeouts === 0, 'timeouts=' + botTimeouts);

  // 7. Passes na lógica pura: cercar as peças de um lado e ver se o outro é
  // avisado (lastPassed) em vez de a vez "sumir" sem explicação.
  function wallIn(g, pid) {
    g.players[pid].pieces.forEach(function (pc) {
      g.walls.h[pc.r][pc.c] = true; g.walls.h[pc.r + 1][pc.c] = true;
      g.walls.v[pc.r][pc.c] = true; g.walls.v[pc.r][pc.c + 1] = true;
    });
  }
  function setupPlacedGame() {
    var g = lib.createGame(2, 'classic');
    [[1, 1], [1, 5], [5, 1], [5, 5]].forEach(function (rc) { lib.placePiece(g, rc[0], rc[1]); });
    return g; // fase select, vez de Vermelho, 4 peças por lado
  }
  var gA = setupPlacedGame();
  wallIn(gA, 1); // azul todo cercado
  gA.turn = 1;
  var retA = lib.botTurn(gA, 1);
  check('robô cercado passa a vez (botTurn null) e a vez volta para Vermelho',
    retA === null && gA.turn === 0 && !gA.over, 'ret=' + retA + ' turn=' + gA.turn);
  check('passe do robô fica registrado (lastPassed tem Azul)',
    gA.lastPassed && gA.lastPassed.indexOf(1) >= 0, 'lastPassed=' + JSON.stringify(gA.lastPassed));
  var gB = setupPlacedGame();
  wallIn(gB, 0); // vermelho todo cercado
  gB.turn = 1;
  lib.advanceTurn(gB);
  check('humano cercado é pulado e o robô joga de novo (turn continua Azul)',
    gB.turn === 1 && !gB.over, 'turn=' + gB.turn);
  check('pulo do humano fica registrado (lastPassed tem Vermelho)',
    gB.lastPassed && gB.lastPassed.indexOf(0) >= 0, 'lastPassed=' + JSON.stringify(gB.lastPassed));
  var gC = setupPlacedGame();
  wallIn(gC, 0); wallIn(gC, 1); // ninguém tem jogada
  gC.turn = 0;
  lib.advanceTurn(gC);
  check('ninguém com jogada encerra o jogo', gC.over === true, 'over=' + gC.over);

  // 6. Partidas completas só com a lógica (robô x robô): têm que terminar.
  [['clássico 2j', 2, 'classic'], ['II 2j', 2, 'ii'], ['clássico 3j', 3, 'classic'], ['II 3j', 3, 'ii']].forEach(function (t) {
    var res = fullLogicGame(t[1], t[2]);
    check('partida lógica ' + t[0] + ' termina (turnos: ' + res.guard + ', placar: ' + (res.scores || []).join('-') + ')',
      res.ok, res.why);
  });

  check('nenhuma rejeição/exceção não tratada', unhandled.length === 0, unhandled.join(' | '));

  console.log(fails === 0 && unhandled.length === 0
    ? '\nTODOS OS TESTES DO BOT PASSARAM'
    : '\n' + fails + ' TESTE(S) DO BOT FALHOU(ARAM)');
  process.exit(fails === 0 && unhandled.length === 0 ? 0 : 1);
})().catch(function (e) { console.log('ERRO NO HARNESS: ' + (e && e.stack)); process.exit(1); });
