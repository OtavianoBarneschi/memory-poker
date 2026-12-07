'use strict';
/* Heavy 13 — The Devil's Plan S3 (jogo das pedras).
 * Núcleo puro (testável em Node) + interface do navegador.
 * Regras: 4-7 jogadores, pedras 0-6, fichas 2V/2Vd/2A + 1 arco-íris,
 * 14 rodadas, mão nova na rodada 8, suportes continuam, estouro em 13+.
 */
var STANDS = ['red', 'green', 'blue'];
var STAND_NAMES = { red: 'Vermelho', green: 'Verde', blue: 'Azul' };
var BOT_NAMES = ['Ada', 'Bento', 'Cora', 'Duna', 'Eco', 'Flora'];

/* ---------- util ---------- */
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* ---------- núcleo ---------- */
function createPlayer(id, name, isBot) {
  return { id: id, name: name, isBot: !!isBot, penalties: 0, busts: 0,
    cards: [], chips: { red: 0, green: 0, blue: 0, rainbow: 0 }, passed: false };
}
function freshHand(p) {
  p.cards = [0, 1, 2, 3, 4, 5, 6];
  p.chips = { red: 2, green: 2, blue: 2, rainbow: 1 };
}
function newGame(numPlayers, humanName) {
  numPlayers = Math.max(4, Math.min(7, numPlayers || 7));
  var players = [createPlayer(0, humanName || 'Você', false)];
  for (var i = 1; i < numPlayers; i++) players.push(createPlayer(i, 'Robô ' + BOT_NAMES[i - 1], true));
  var game = {
    players: players, round: 0, startPlayer: 0,
    stands: { red: { rocks: [] }, green: { rocks: [] }, blue: { rocks: [] } },
    plays: [] // jogadas da rodada atual: {player, card, chip}
  };
  players.forEach(freshHand);
  return game;
}
function standTotal(game, stand) {
  return game.stands[stand].rocks.reduce(function (s, r) { return s + r.value; }, 0);
}
function clockwiseDistance(idx, start, n) { return (idx - start + n) % n; }

/* Ordem de colocação: arco-íris primeiro; depois número maior;
 * empate no sentido horário a partir do jogador inicial.
 * Regra da casa: vários arco-íris ordenam-se por número maior (empate horário). */
function computePlacementOrder(plays, startIdx) {
  var n = plays.length;
  return plays.slice().sort(function (a, b) {
    var ar = a.chip === 'rainbow' ? 0 : 1, br = b.chip === 'rainbow' ? 0 : 1;
    if (ar !== br) return ar - br;
    if (a.card !== b.card) return b.card - a.card;
    return clockwiseDistance(a.player, startIdx, n) - clockwiseDistance(b.player, startIdx, n);
  });
}
/* Quem passa coloca depois de todos; quem passou primeiro coloca por último
 * (a lista de passadores é invertida). */
function orderAfterPasses(order, passers) {
  var passed = {};
  passers.forEach(function (i) { passed[i] = true; });
  var main = order.filter(function (i) { return !passed[i]; });
  return main.concat(passers.slice().reverse());
}
function removeFromHand(game, playerIdx, card, chip) {
  var p = game.players[playerIdx];
  var ci = p.cards.indexOf(card);
  if (ci >= 0) p.cards.splice(ci, 1);
  if (p.chips[chip] > 0) p.chips[chip]--;
}
/* Coloca a pedra da jogada atual do jogador no suporte.
 * Estouro (>=13): penalidade = 1 ponto por pedra que já estava no suporte
 * (a pedra 0 também conta); a pedra do jogador fica sozinha no suporte. */
function placeRock(game, playerIdx, stand) {
  var play = null;
  game.plays.forEach(function (pl) { if (pl.player === playerIdx) play = pl; });
  if (!play) throw new Error('Sem jogada para o jogador ' + playerIdx);
  var card = play.card;
  var before = standTotal(game, stand);
  var player = game.players[playerIdx];
  if (before + card >= 13) {
    var count = game.stands[stand].rocks.length;
    player.penalties += count;
    player.busts++;
    game.stands[stand].rocks = [{ player: playerIdx, value: card }];
    return { bust: true, penalty: count, before: before, after: card, card: card, stand: stand };
  }
  game.stands[stand].rocks.push({ player: playerIdx, value: card });
  return { bust: false, penalty: 0, before: before, after: before + card, card: card, stand: stand };
}
/* Melhor suporte para um arco-íris: o que deixa o total mais perto de 13
 * sem estourar; se todos estouram, o de menor penalidade (1 ponto por pedra). */
function botChooseStand(game, playerIdx, card) {
  var best = null;
  STANDS.forEach(function (stand) {
    var total = standTotal(game, stand);
    var bust = total + card >= 13;
    var score = bust ? 500 + game.stands[stand].rocks.length : (13 - (total + card)) * 4;
    if (!best || score < best.score) best = { stand: stand, score: score, bust: bust };
  });
  return best.stand;
}
function botChoose(game, playerIdx, rng) {
  rng = rng || Math.random;
  var p = game.players[playerIdx];
  var best = null;
  p.cards.forEach(function (card) {
    STANDS.concat(['rainbow']).forEach(function (chip) {
      if (p.chips[chip] <= 0) return;
      var stand = chip === 'rainbow' ? botChooseStand(game, playerIdx, card) : chip;
      var total = standTotal(game, stand);
      var bust = total + card >= 13;
      var score = bust ? 500 + game.stands[stand].rocks.length * 10 : (13 - (total + card)) * 4 + rng() * 6;
      if (chip === 'rainbow') score += 6; // guarda a flexibilidade quando dá
      if (!best || score < best.score) best = { player: playerIdx, card: card, chip: chip, score: score };
    });
  });
  return { player: playerIdx, card: best.card, chip: best.chip };
}
/* Robô passa quando colocar agora estouraria (90% das vezes) — na esperança
 * de outro jogador estourar o suporte antes dele. */
function botShouldPass(game, playerIdx, play, stand, rng) {
  rng = rng || Math.random;
  if (game.players[playerIdx].passed) return false;
  return standTotal(game, stand) + play.card >= 13 && rng() < 0.9;
}
function ranking(game) {
  return game.players.slice().sort(function (a, b) {
    if (a.penalties !== b.penalties) return a.penalties - b.penalties;
    if (a.busts !== b.busts) return a.busts - b.busts;
    return a.name.localeCompare(b.name);
  });
}
function winners(game) {
  var r = ranking(game);
  var top = r[0];
  return r.filter(function (p) { return p.penalties === top.penalties && p.busts === top.busts; });
}
/* Uma rodada automática (todos como robôs) — usada na simulação/testes. */
function simulateRound(game, rng) {
  rng = rng || Math.random;
  game.plays = game.players.map(function (p, i) {
    var choice = botChoose(game, i, rng);
    removeFromHand(game, i, choice.card, choice.chip);
    return choice;
  });
  var order = computePlacementOrder(game.plays, game.startPlayer).map(function (pl) { return pl.player; });
  var queue = order.slice(), deferred = [], passedSet = {}, events = [], guard = 0;
  function takeNext() {
    if (queue.length) return queue.shift();
    if (deferred.length) return deferred.pop(); // primeiro a passar coloca por último
    return null;
  }
  var idx;
  while ((idx = takeNext()) !== null && guard++ < 100) {
    var play = null;
    game.plays.forEach(function (pl) { if (pl.player === idx) play = pl; });
    var stand = play.chip === 'rainbow' ? botChooseStand(game, idx, play.card) : play.chip;
    if (queue.length > 0 && !passedSet[idx] && botShouldPass(game, idx, play, stand, rng)) {
      passedSet[idx] = true; game.players[idx].passed = true; deferred.push(idx);
      events.push({ player: idx, action: 'pass' });
      continue;
    }
    var res = placeRock(game, idx, stand);
    res.player = idx; res.action = 'place';
    events.push(res);
  }
  game.players.forEach(function (p) { p.passed = false; });
  return events;
}
function simulateMatch(numPlayers, seed) {
  var rng = mulberry32(seed == null ? 42 : seed);
  var game = newGame(numPlayers || 7, 'Você');
  game.players.forEach(function (p) { p.isBot = true; });
  for (var r = 1; r <= 14; r++) {
    if (r === 1 || r === 8) game.players.forEach(freshHand);
    game.round = r;
    game.startPlayer = (r - 1) % game.players.length;
    simulateRound(game, rng);
  }
  return { game: game, ranking: ranking(game), winners: winners(game) };
}

/* Exporta o núcleo para Node (testes) e navegador. */
var Heavy13 = {
  STANDS: STANDS, STAND_NAMES: STAND_NAMES, mulberry32: mulberry32,
  createPlayer: createPlayer, freshHand: freshHand, newGame: newGame,
  standTotal: standTotal, computePlacementOrder: computePlacementOrder,
  orderAfterPasses: orderAfterPasses, removeFromHand: removeFromHand,
  placeRock: placeRock, botChooseStand: botChooseStand, botChoose: botChoose,
  botShouldPass: botShouldPass, ranking: ranking, winners: winners,
  simulateRound: simulateRound, simulateMatch: simulateMatch
};
if (typeof module !== 'undefined' && module.exports) module.exports = Heavy13;
if (typeof window !== 'undefined') window.Heavy13 = Heavy13;

/* ---------- interface (navegador) ---------- */
if (typeof document !== 'undefined') {
  var $ = function (id) { return document.getElementById(id); };
  var game = null, phase = 'setup';
  var selectedCard = null, selectedChip = null;
  var queue = [], deferred = [], passedSet = {}, placedSet = {}, currentIdx = null;
  var roundEvents = [], historyLog = [], placeTimer = null;

  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    setTimeout(function () { t.classList.add('hidden'); }, 3500);
  }
  function chipLabel(chip) {
    return { red: '🔴 Vermelho', green: '🟢 Verde', blue: '🔵 Azul', rainbow: '🌈 Arco-íris' }[chip];
  }
  function halfLabel() {
    return game.round <= 7 ? '1ª metade • rodadas 1–7' : '2ª metade • rodadas 8–14';
  }
  function renderStands(bustStand) {
    $('stands').innerHTML = STANDS.map(function (s) {
      var total = standTotal(game, s);
      var rocks = game.stands[s].rocks.map(function (r) {
        var nm = game.players[r.player].name.replace(/^Robô\s+/, '');
        var initial = nm.charAt(0).toUpperCase();
        return '<span class="rock owner-' + r.player + '" title="' + game.players[r.player].name + '">' +
          r.value + '<span class="rock-owner">' + initial + '</span></span>';
      }).join('') || '<span class="hint">vazio</span>';
      return '<div class="stand ' + s + (bustStand === s ? ' bust' : '') + '">' +
        '<div class="stand-name">' + STAND_NAMES[s] + '</div>' +
        '<div class="stand-total' + (total >= 11 ? ' danger' : '') + '">' + total + '</div>' +
        '<div class="stand-rocks">' + rocks + '</div></div>';
    }).join('');
  }
  function renderPlayers() {
    var best = Math.min.apply(null, game.players.map(function (p) { return p.penalties; }));
    $('players-list').innerHTML = game.players.map(function (p, i) {
      return '<li class="' + (i === 0 ? 'me ' : '') + (p.penalties === best ? 'leader' : '') + '">' +
        '<span class="pname">' + (i === game.startPlayer ? '🟢 ' : '') + p.name +
        ' <span class="tag">' + (p.isBot ? 'robô' : 'você') + ' • ' + p.cards.length + ' de 7 pedras • ' +
        (p.chips.red + p.chips.green + p.chips.blue + p.chips.rainbow) + ' de 7 fichas • ' + p.busts + ' estouros</span></span>' +
        '<span class="ppen">' + p.penalties + ' pts</span></li>';
    }).join('');
  }
  function renderOrder() {
    if (!game.plays.length) {
      $('order-list').innerHTML = '<li class="hint">Escolha sua pedra e sua ficha para revelar a ordem.</li>';
      return;
    }
    var order = computePlacementOrder(game.plays, game.startPlayer);
    $('order-list').innerHTML = order.map(function (pl) {
      var cls = placedSet[pl.player] ? 'done' : (pl.player === currentIdx ? 'current' : '');
      var val = pl.card; // na revelação, pedra e ficha de todos são mostradas
      var mark = placedSet[pl.player] ? ' ✓' : (passedSet[pl.player] ? ' (passou)' : '');
      return '<li class="' + cls + '">' + game.players[pl.player].name + ' — pedra ' + val +
        ' <span class="chip-dot">' + chipLabel(pl.chip) + '</span>' + mark + '</li>';
    }).join('');
  }
  function renderHand() {
    var me = game.players[0];
    $('hand-cards').innerHTML = [0, 1, 2, 3, 4, 5, 6].map(function (v) {
      var has = me.cards.indexOf(v) >= 0;
      return '<button type="button" class="rock-btn' + (selectedCard === v ? ' selected' : '') + '"' +
        (has ? '' : ' disabled') + ' data-card="' + v + '">' + v + '</button>';
    }).join('');
    $('hand-chips').innerHTML = ['red', 'green', 'blue', 'rainbow'].map(function (c) {
      var n = me.chips[c];
      var label = c === 'rainbow' ? 'Arco-íris' : STAND_NAMES[c];
      return '<button type="button" class="chip-btn chip-' + c + (selectedChip === c ? ' selected' : '') + '"' +
        (n > 0 ? '' : ' disabled') + ' data-chip="' + c + '"><span class="dot">●</span> ' +
        label + ' ×' + n + '</button>';
    }).join('');
    $('btn-confirm').disabled = !(selectedCard !== null && selectedChip !== null);
    document.querySelectorAll('#hand-cards .rock-btn').forEach(function (b) {
      b.addEventListener('click', function () { selectedCard = parseInt(b.dataset.card, 10); renderHand(); });
    });
    document.querySelectorAll('#hand-chips .chip-btn').forEach(function (b) {
      b.addEventListener('click', function () { selectedChip = b.dataset.chip; renderHand(); });
    });
  }
  function renderHistory() {
    $('history').innerHTML = historyLog.length
      ? historyLog.slice(-30).map(function (h) { return '<li class="' + (h.bust ? 'bust' : '') + '">' + h.text + '</li>'; }).join('')
      : '<li class="hint">Nenhuma rodada concluída ainda.</li>';
  }
  function renderAll(bustStand) {
    $('round-label').textContent = 'Rodada ' + game.round + ' de 14';
    $('half-label').textContent = halfLabel();
    $('start-label').textContent = 'Início: ' + game.players[game.startPlayer].name + ' (gira a cada rodada)';
    renderStands(bustStand); renderPlayers(); renderOrder(); renderHistory();
  }
  function setPhase(text) { $('phase-label').textContent = text; }

  function startRound() {
    if (game.round === 7) {
      game.players.forEach(freshHand);
      historyLog.push({ text: '🃏 Mão nova! Pedras e fichas renovadas. Os suportes continuam como estavam.' });
    }
    game.round++;
    game.startPlayer = (game.round - 1) % game.players.length;
    game.plays = [];
    selectedCard = null; selectedChip = null;
    queue = []; deferred = []; passedSet = {}; placedSet = {}; currentIdx = null;
    roundEvents = [];
    phase = 'select';
    $('hand-card').classList.remove('hidden');
    $('place-card').classList.add('hidden');
    $('summary-card').classList.add('hidden');
    $('end-card').classList.add('hidden');
    setPhase('Escolha sua pedra e sua ficha');
    renderAll(); renderHand();
  }

  function confirmPlay() {
    if (selectedCard === null || selectedChip === null) return;
    var myPlay = { player: 0, card: selectedCard, chip: selectedChip };
    removeFromHand(game, 0, selectedCard, selectedChip);
    game.plays = [myPlay];
    for (var i = 1; i < game.players.length; i++) {
      var c = botChoose(game, i);
      removeFromHand(game, i, c.card, c.chip);
      game.plays.push(c);
    }
    phase = 'place';
    $('hand-card').classList.add('hidden');
    $('place-card').classList.remove('hidden');
    queue = computePlacementOrder(game.plays, game.startPlayer).map(function (pl) { return pl.player; });
    setPhase('Colocação — arco-íris primeiro, depois do número maior para o menor');
    renderAll();
    placeTimer = setTimeout(advancePlacement, 700);
  }

  function takeNext() {
    if (queue.length) return queue.shift();
    if (deferred.length) return deferred.pop(); // primeiro a passar coloca por último
    return null;
  }
  function playOf(idx) {
    var found = null;
    game.plays.forEach(function (pl) { if (pl.player === idx) found = pl; });
    return found;
  }
  function advancePlacement() {
    currentIdx = takeNext();
    renderAll(); renderOrder();
    if (currentIdx === null) { endRound(); return; }
    var p = game.players[currentIdx], play = playOf(currentIdx);
    if (p.isBot) {
      var stand = play.chip === 'rainbow' ? botChooseStand(game, currentIdx, play.card) : play.chip;
      if (queue.length > 0 && !passedSet[currentIdx] && botShouldPass(game, currentIdx, play, stand)) {
        passedSet[currentIdx] = true; p.passed = true; deferred.push(currentIdx);
        roundEvents.push({ text: '⏭️ ' + p.name + ' passou a vez (vai colocar depois).' });
        $('place-info').textContent = p.name + ' passou a vez.';
        placeTimer = setTimeout(advancePlacement, 900);
        return;
      }
      $('place-info').textContent = p.name + ' está colocando a pedra ' + play.card + '…';
      placeTimer = setTimeout(function () { doPlace(currentIdx, stand); }, 900);
      return;
    }
    // vez do humano
    var fixedStand = play.chip === 'rainbow' ? null : play.chip;
    $('place-info').textContent = 'Sua vez! Pedra ' + play.card + ' • ficha ' + chipLabel(play.chip) +
      (fixedStand ? ' → suporte ' + STAND_NAMES[fixedStand] : ' → escolha o suporte');
    var actions = $('place-actions');
    actions.innerHTML = '';
    var standsToOffer = fixedStand ? [fixedStand] : STANDS;
    standsToOffer.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn-gold btn-big';
      b.textContent = 'Colocar no ' + STAND_NAMES[s] + ' (total ' + standTotal(game, s) + ')';
      b.addEventListener('click', function () { doPlace(0, s); });
      actions.appendChild(b);
    });
    if (queue.length > 0 && !passedSet[0]) {
      var pass = document.createElement('button');
      pass.type = 'button'; pass.className = 'btn btn-outline btn-big';
      pass.textContent = '⏭️ Passar (colocar depois — só 1 vez por rodada)';
      pass.addEventListener('click', humanPass);
      actions.appendChild(pass);
    }
  }
  function humanPass() {
    passedSet[0] = true; game.players[0].passed = true; deferred.push(0);
    roundEvents.push({ text: '⏭️ Você passou a vez (vai colocar depois).' });
    $('place-actions').innerHTML = '';
    $('place-info').textContent = 'Você passou. Vai colocar depois de todos.';
    currentIdx = null;
    placeTimer = setTimeout(advancePlacement, 700);
  }
  function doPlace(idx, stand) {
    var p = game.players[idx], play = playOf(idx);
    var res = placeRock(game, idx, stand);
    placedSet[idx] = true;
    var msg;
    if (res.bust) {
      msg = '💥 ' + p.name + ' colocou ' + play.card + ' no ' + STAND_NAMES[stand] +
        ' e ESTOUROU (era ' + res.before + ')! Penalidade +' + res.penalty + '.';
      toast(msg);
      roundEvents.push({ text: msg, bust: true });
      renderAll(stand);
    } else {
      msg = p.name + ' colocou ' + play.card + ' no ' + STAND_NAMES[stand] + ' (total ' + res.after + ').';
      roundEvents.push({ text: msg });
      renderAll();
    }
    $('place-actions').innerHTML = '';
    currentIdx = null;
    placeTimer = setTimeout(advancePlacement, res.bust ? 1200 : 700);
  }
  function endRound() {
    phase = 'summary';
    game.players.forEach(function (p) { p.passed = false; });
    // Histórico: só estouros iam para cá (no doPlace); as colocações
    // normais ficavam só no resumo da rodada e se perdiam — por isso o
    // histórico seguia vazio depois da rodada 1. Registra a rodada
    // inteira ao terminar (o estouro já vem em roundEvents, sem duplicar).
    roundEvents.forEach(function (e) {
      historyLog.push({ text: 'Rodada ' + game.round + ' — ' + e.text, bust: !!e.bust });
    });
    $('place-card').classList.add('hidden');
    $('summary-card').classList.remove('hidden');
    $('summary-title').textContent = 'Fim da rodada ' + game.round + ' de 14';
    $('summary-list').innerHTML = roundEvents.map(function (e) {
      return '<li class="' + (e.bust ? 'bust' : '') + '">' + e.text + '</li>';
    }).join('') || '<li class="hint">Nada aconteceu nesta rodada.</li>';
    if (game.round >= 14) {
      $('btn-next-round').textContent = '🏆 Ver resultado final';
    } else if (game.round === 7) {
      $('btn-next-round').textContent = '➜ Próxima rodada (mão nova!)';
    } else {
      $('btn-next-round').textContent = '➜ Próxima rodada';
    }
    setPhase('Rodada ' + game.round + ' concluída');
    renderAll();
  }
  function showEnd() {
    phase = 'end';
    $('summary-card').classList.add('hidden');
    $('end-card').classList.remove('hidden');
    var r = ranking(game), w = winners(game);
    $('winner-banner').textContent = w.length === 1
      ? '🏆 ' + w[0].name + ' venceu com ' + w[0].penalties + ' pontos de penalidade!'
      : '🏆 Empate! ' + w.map(function (p) { return p.name; }).join(' e ') +
        ' venceram com ' + w[0].penalties + ' pontos de penalidade!';
    $('ranking-list').innerHTML = r.map(function (p, i) {
      return '<li>' + (i + 1) + 'º — ' + p.name + ' — ' + p.penalties + ' pts de penalidade (' + p.busts + ' estouros)</li>';
    }).join('');
    if (typeof window !== 'undefined' && window.DiaboRecords) {
      var me = game.players[0];
      window.DiaboRecords.save('heavy-13', { won: w.indexOf(me) >= 0, best: me.penalties, lowerIsBetter: true, label: me.penalties + ' pts de penalidade' });
    }
    setPhase('Fim da partida');
    renderAll();
  }

  function startGame() {
    if (placeTimer) { clearTimeout(placeTimer); placeTimer = null; }
    var name = ($('name-human').value || 'Você').trim() || 'Você';
    var n = parseInt($('player-count').value, 10) || 7;
    game = newGame(n, name);
    historyLog = [];
    $('screen-setup').classList.add('hidden');
    $('screen-game').classList.remove('hidden');
    startRound();
    window.scrollTo(0, 0);
  }
  function quitToMenu() {
    if (placeTimer) clearTimeout(placeTimer);
    game = null; phase = 'setup';
    $('screen-game').classList.add('hidden');
    $('screen-setup').classList.remove('hidden');
    window.scrollTo(0, 0);
  }

  function init() {
    $('btn-start').addEventListener('click', startGame);
    $('btn-confirm').addEventListener('click', confirmPlay);
    $('btn-next-round').addEventListener('click', function () {
      if (game.round >= 14) showEnd(); else startRound();
    });
    $('btn-again').addEventListener('click', startGame);
    $('btn-quit').addEventListener('click', quitToMenu);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
