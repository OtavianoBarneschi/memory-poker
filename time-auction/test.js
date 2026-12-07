'use strict';
/* Testes do Leilão de Tempo — rode com: node test.js */
var T = require('./app.js');
var fails = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function rel(id, atMs, forced) {
  var r = { playerId: id, atMs: atMs };
  if (forced) r.forced = true;
  return r;
}
function res(bidders, releases, nowMs) { return T.resolveAuction(bidders, releases, nowMs); }

/* --- Pedras e relógio (regressão: valores não mudam) --- */
check('pedras 13 leilões: 1,1,2,1,1,2,1,1,2,1,1,2,3',
  JSON.stringify(T.stoneValues(13)) === JSON.stringify([1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 3]));
check('pedra 9 leilões termina em 3', T.stoneValue(9, 9) === 3 && T.stoneValue(3, 9) === 2);
check('relógio arredonda para baixo', T.formatClock(59999) === '0:59' && T.formatClock(120000) === '2:00');

/* --- Empate voluntário continua anulando (regressão) --- */
var tie = res([0, 1], [rel(0, 1000), rel(1, 1050)]);
check('2 voluntários com 0,05 s anulam', tie.voided && tie.winnerId === null, JSON.stringify(tie));
var tie3 = res([0, 1, 2], [rel(0, 1000), rel(1, 1050)]);
check('3 jogadores: 2 voluntários com 0,05 s anulam (só 1 segurando)',
  tie3.voided && tie3.winnerId === null, JSON.stringify(tie3));
var noTie = res([0, 1], [rel(0, 1000), rel(1, 1200)]);
check('2 voluntários com 0,2 s: último segurando vence',
  !noTie.voided && noTie.winnerId === 1, JSON.stringify(noTie));

/* --- Expulsão forçada NÃO conta como soltura (empate / candidato) --- */
var f1 = res([0, 1], [rel(0, 1000, true), rel(1, 1050)]);
check('expulso primeiro + voluntário 0,05 s depois: NÃO anula, último vence',
  !f1.voided && f1.winnerId === 1, JSON.stringify(f1));
var f2 = res([0, 1], [rel(0, 1000), rel(1, 1050, true)]);
check('voluntário primeiro + expulso 0,05 s depois: NÃO anula, expulso (último) vence',
  !f2.voided && f2.winnerId === 1, JSON.stringify(f2));
var f3 = res([0, 1], [rel(0, 1000), rel(1, 3000, true)]);
check('voluntário primeiro + expulso bem depois: último vence',
  !f3.voided && f3.winnerId === 1, JSON.stringify(f3));
var f4 = res([0, 1, 2], [rel(0, 1000, true), rel(1, 1200), rel(2, 2000)]);
check('expulso primeiro não abre janela: voluntários espaçados, último vence',
  !f4.voided && f4.winnerId === 2, JSON.stringify(f4));
var f5 = res([0, 1, 2], [rel(0, 1000, true), rel(1, 1050), rel(2, 2000)]);
check('expulso + voluntário 0,05 s depois não anulam entre si; último vence',
  !f5.voided && f5.winnerId === 2, JSON.stringify(f5));
var f6 = res([0, 1, 2], [rel(0, 1000), rel(1, 1050, true), rel(2, 2000)]);
check('voluntário, expulso no meio, último bem depois: último vence',
  !f6.voided && f6.winnerId === 2, JSON.stringify(f6));
var f7 = res([0, 1], [rel(0, 1000, true), rel(1, 1000, true)]);
check('dois expulsos no mesmo instante: ninguém segurou por último, anula',
  f7.voided && f7.winnerId === null, JSON.stringify(f7));
var f8 = res([0, 1], [rel(0, 1000, true), rel(1, 3000, true)]);
check('dois expulsos bem espaçados: quem segurou mais tempo vence',
  !f8.voided && f8.winnerId === 1, JSON.stringify(f8));
var f9 = res([0, 1, 2], [rel(0, 1000), rel(1, 1050)]);
check('empate voluntário de 0,05 s ainda anula mesmo com 3º segurando',
  f9.voided && f9.winnerId === null, JSON.stringify(f9));

/* --- -1: expulsão forçada não leva -1 (regressão, já existia) --- */
check('-1 ignora expulso: primeiro voluntário leva',
  T.computeMinus([rel(0, 1000, true), rel(1, 1100), rel(2, 1400)], 3) === 1);
check('-1: só expulsos -> ninguém leva',
  T.computeMinus([rel(0, 1000, true), rel(1, 1100, true)], 2) === null);
check('-1: empate no primeiro voluntário -> ninguém leva',
  T.computeMinus([rel(0, 1000), rel(1, 1050), rel(2, 2000)], 3) === null);
check('-1: primeiro voluntário isolado leva',
  T.computeMinus([rel(0, 1000), rel(1, 1200)], 2) === 0);
var fMinus = res([0, 1], [rel(0, 1000, true), rel(1, 1050)]);
check('resolveAuction: expulso não leva -1 (só o voluntário, se for o 1º)',
  fMinus.minusId === 1, JSON.stringify(fMinus));

/* --- Sem desfecho: 1 segurando sem soltar, leilão continua --- */
var open = res([0, 1, 2], [rel(0, 1000)]);
check('1 soltura com 2 segurando: sem desfecho',
  open.reason === 'sem desfecho' && open.winnerId === null, JSON.stringify(open));
var openF = res([0, 1, 2], [rel(0, 1000, true)]);
check('1 expulsão com 2 segurando: sem desfecho (leilão continua)',
  openF.reason === 'sem desfecho' && openF.winnerId === null, JSON.stringify(openF));

/* --- Fim antecipado: ficou um só segurando, o leilão termina (regressão do playtest 2026-12-07) --- */
// Reprodução: Rápido (2:00), 2 jogadores. O robô solta aos 12 s; o humano
// segue segurando sozinho até 119 s. Antes, o leilão só terminava quando o
// humano soltava — e ele pagava 119 s. Agora termina ~12 s e ele paga 12 s.
var single = res([0, 1], [rel(1, 12000), rel(0, 119000)]);
check('robô solta aos 12 s, humano segura sozinho até 119 s: humano vence pagando só 12 s',
  !single.voided && single.winnerId === 0 && single.endAtMs === 12000 && single.minusId === 1,
  JSON.stringify(single));
var singleGrace = res([0, 1], [rel(1, 12000)], 12100);
check('janela de 0,1 s fechou (agora = 12,1 s) sem soltura: leilão termina, humano vence com 12 s',
  !singleGrace.voided && singleGrace.winnerId === 0 && singleGrace.endAtMs === 12000,
  JSON.stringify(singleGrace));
var singleOpen = res([0, 1], [rel(1, 12000)], 12050);
check('dentro da janela de 0,1 s (agora = 12,05 s): sem desfecho (empate ainda possível)',
  singleOpen.reason === 'sem desfecho' && singleOpen.winnerId === null, JSON.stringify(singleOpen));
var singleTie = res([0, 1], [rel(1, 12000), rel(0, 12050)]);
check('último solta 0,05 s depois dentro da janela: anula (empate preservado)',
  singleTie.voided && singleTie.winnerId === null, JSON.stringify(singleTie));
var singleForced = res([0, 1], [rel(0, 1000, true)], 1100);
check('expulsão deixa um só: janela fecha e último vence pagando até a expulsão',
  !singleForced.voided && singleForced.winnerId === 1 && singleForced.endAtMs === 1000,
  JSON.stringify(singleForced));
var late = res([0, 1], [rel(0, 1000), rel(1, 1200)]);
check('soltura tardia do último não estende o tempo pago: endAtMs é o instante em que ficou sozinho',
  late.endAtMs === 1000, JSON.stringify(late));
// O motor ao vivo já descontou o tempo no tick; o resultado não desconta de novo.
var pl3 = [
  { id: 0, name: 'Você', remainingMs: 1000, points: 0, minus: 0 },
  { id: 1, name: 'Ada', remainingMs: 108000, points: 0, minus: 0 },
];
T.applyAuctionResult(pl3, 1, single, {});
check('reprodução do playtest: humano com 0:01 e robô com 1:48, sem 2º desconto; humano leva a pedra, robô leva −1',
  pl3[0].remainingMs === 1000 && pl3[1].remainingMs === 108000 &&
  pl3[0].points === 1 && pl3[1].minus === 1,
  JSON.stringify(pl3));

/* --- Tempo: sem desconto duplo (regressão do conserto anterior) --- */
function mkPlayers() {
  return [
    { id: 0, name: 'A', remainingMs: 300000, points: 0, minus: 0 },
    { id: 1, name: 'B', remainingMs: 300000, points: 0, minus: 0 },
  ];
}
var rWin = { winnerId: 1, voided: false, minusId: 0, endAtMs: 1200, reason: 'último segurando' };
var pl = mkPlayers();
T.applyAuctionResult(pl, 2, rWin, { 0: 5000, 1: 3000 });
check('applyAuctionResult desconta o tempo segurado 1x e dá a pedra ao vencedor',
  pl[0].remainingMs === 295000 && pl[1].remainingMs === 297000 &&
  pl[1].points === 2 && pl[0].minus === 1,
  JSON.stringify(pl));
var pl2 = mkPlayers();
T.applyAuctionResult(pl2, 2, rWin, {});
check('applyAuctionResult com holdMs vazio (motor ao vivo) não desconta de novo',
  pl2[0].remainingMs === 300000 && pl2[1].remainingMs === 300000 &&
  pl2[1].points === 2 && pl2[0].minus === 1,
  JSON.stringify(pl2));

console.log(fails === 0 ? '\nTODOS OS TESTES PASSARAM' : '\n' + fails + ' TESTE(S) FALHOU(ARAM)');
process.exit(fails === 0 ? 0 : 1);
