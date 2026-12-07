'use strict';
/*
 * Leilão de Tempo — Jogo do Diabo (2ª temporada, jogo da prisão), versão da casa.
 * Estático, sem framework. A lógica pura (abaixo) é testável em Node;
 * o motor de DOM só roda quando `document` existe.
 *
 * REGRAS DA CASA (resumo — ver "Como jogar" no index.html):
 * - 2 a 6 jogadores, todos com o mesmo tempo: Rápido 2:00 x 9 leilões,
 *   Padrão 5:00 x 13 leilões. Pedra: 1 ponto; toda 3ª vale 2; a última vale 3.
 * - Leilão: contagem de 5 s (segure para entrar; solte para ficar de fora
 *   de graça). Depois, o tempo corre enquanto você segura; o quadro mostra
 *   só o tempo do leilão, nunca quem está segurando.
 * - Último segurando leva a pedra. Quem solta perde o tempo que segurou
 *   (o vencedor também: o tempo dele correu enquanto segurava). O leilão
 *   termina 0,1 s depois que fica um só segurando: o vencedor paga só
 *   até esse instante, não até soltar.
 * - Dois últimos soltando com 0,1 s de diferença anulam o leilão.
 * - Tempo zerado empurra o botão para fora.
 * - Com 2+ apostando, quem soltar primeiro leva uma pedra -1.
 *   Empate no primeiro a soltar: ninguém leva.
 * - Fim: maior placar (pontos - pedras -1) vence; empate: mais tempo vence.
 */

var TICK_MS = 100;      // resolução do jogo: 0,1 s
var JOIN_MS = 5000;     // contagem para entrar no leilão
var TIE_MS = 100;       // empate = soltar com 0,1 s de diferença
var BOT_NAMES = ['Ada', 'Beto', 'Cora', 'Davi', 'Eva'];

/* ================= LÓGICA PURA (testável em Node) ================= */

/** Valor da pedra do leilão `index` (1-based) numa partida de `total` leilões. */
function stoneValue(index, total) {
  if (index === total) return 3;
  if (index % 3 === 0) return 2;
  return 1;
}

function stoneValues(total) {
  var out = [];
  for (var i = 1; i <= total; i++) out.push(stoneValue(i, total));
  return out;
}

/** ms -> "M:SS" (tempo restante). Arredonda para baixo: nunca mostra mais tempo do que o jogador tem. */
function formatClock(ms) {
  var s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/** ms -> "M:SS.d" (tempo corrido do leilão). */
function formatElapsed(ms) {
  var totalTenths = Math.floor(ms / 100);
  var s = Math.floor(totalTenths / 10);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '.' + (totalTenths % 10);
}

function netScore(p) { return p.points - p.minus; }

/**
 * Regra da casa (-1): com 2+ apostadores, quem soltou primeiro leva -1.
 * `releases` ordenados por atMs. Empate no primeiro a soltar (0,1 s) -> null.
 * Soltura forçada (tempo zerado, botão empurrado para fora) NÃO conta como
 * "soltar primeiro": só solturas voluntárias entram na conta.
 */
function computeMinus(releases, bidderCount) {
  if (bidderCount < 2 || !releases || releases.length === 0) return null;
  var voluntary = releases.filter(function (r) { return !r.forced; });
  if (voluntary.length === 0) return null;
  var first = voluntary[0];
  for (var i = 1; i < voluntary.length; i++) {
    if (voluntary[i].atMs - first.atMs <= TIE_MS) return null;
  }
  return first.playerId;
}

/**
 * Resolve um leilão a partir dos apostadores e das solturas (ordenadas).
 * releases: [{playerId, atMs, forced?}] — só as solturas que aconteceram.
 * nowMs (opcional): instante atual do leilão; sem ele, só as solturas
 * vistas decidem. Retorna {winnerId, voided, minusId, endAtMs, reason}.
 * O vencedor é quem ficou segurando por último. O leilão termina 0,1 s
 * depois que fica UM SÓ segurando: a janela de 0,1 s serve só para
 * julgar empate — se o último soltar voluntariamente até 0,1 s depois
 * da última soltura voluntária, o leilão é anulado. Passada a janela,
 * quem ficou sozinho vence e paga só até o instante em que ficou
 * sozinho (endAtMs = atMs da soltura que o deixou sozinho), não até
 * soltar. Enquanto a janela não fechou e o último segurando não
 * soltou, retorna reason 'sem desfecho' (leilão ainda rolando). Fonte
 * única de verdade do fim do leilão: o motor chama esta função a cada
 * soltura e a cada tick (com nowMs).
 *
 * Soltura forçada (tempo zerado, botão empurrado para fora) NÃO conta
 * como "soltar" aqui — igual ao -1, que já a excluía (ver computeMinus):
 * ela tira o jogador dos segurando, mas não cria nem renova a janela de
 * empate e não serve de referência para julgar empate. Só solturas
 * voluntárias entram na conta do empate: a janela de 0,1 s é medida
 * entre solturas voluntárias. Quem fica sozinho segurando e depois é
 * empurrado para fora vence (segurou por último); só há anulação por
 * empate quando os dois últimos segurando saem juntos por expulsão no
 * mesmo instante (ninguém segurou por último) ou quando as duas últimas
 * solturas voluntárias caem dentro de 0,1 s.
 */
function resolveAuction(bidderIds, releases, nowMs) {
  if (bidderIds.length === 0) {
    return { winnerId: null, voided: true, minusId: null, endAtMs: 0, reason: 'ninguém entrou' };
  }
  if (bidderIds.length === 1) {
    return { winnerId: bidderIds[0], voided: false, minusId: null, endAtMs: 0, reason: 'único apostador' };
  }
  var holders = {};
  bidderIds.forEach(function (id) { holders[id] = true; });
  var used = [];
  var candidate = null, candidateSince = 0, candidateByVoluntary = false;
  var lastVoluntaryAtMs = null; // última soltura VOLUNTÁRIA vista (a âncora do empate)
  for (var i = 0; i < releases.length; i++) {
    var rel = releases[i];
    used.push(rel);
    delete holders[rel.playerId]; // expulso também sai dos segurando — mas não é "soltura"
    var remaining = Object.keys(holders);
    if (remaining.length === 0) {
      if (candidate != null) {
        if (rel.forced) {
          // O último segurando foi empurrado para fora: não é soltura,
          // então não há empate a julgar — ele segurou por último e vence,
          // exceto quando ficou sozinho por expulsão no mesmo instante
          // (os dois últimos saíram juntos, sem ninguém por último).
          if (!candidateByVoluntary && rel.atMs - candidateSince <= TIE_MS) {
            return { winnerId: null, voided: true, minusId: computeMinus(used, bidderIds.length), endAtMs: rel.atMs, reason: 'empate de 0,1 s' };
          }
          return { winnerId: parseInt(candidate, 10), voided: false, minusId: computeMinus(used, bidderIds.length), endAtMs: rel.atMs, reason: 'último segurando' };
        }
        // O último segurando soltou: empate se foi até 0,1 s depois da
        // última soltura VOLUNTÁRIA — expulsão no meio não conta.
        if (lastVoluntaryAtMs != null && rel.atMs - lastVoluntaryAtMs <= TIE_MS) {
          return { winnerId: null, voided: true, minusId: computeMinus(used, bidderIds.length), endAtMs: rel.atMs, reason: 'empate de 0,1 s' };
        }
        // Soltou depois da janela: o leilão já tinha terminado quando ele
        // ficou sozinho — paga só até candidateSince, não até soltar.
        return { winnerId: parseInt(candidate, 10), voided: false, minusId: computeMinus(used, bidderIds.length), endAtMs: candidateSince, reason: 'último segurando' };
      }
      return { winnerId: null, voided: true, minusId: computeMinus(used, bidderIds.length), endAtMs: rel.atMs, reason: 'todos soltaram juntos' };
    }
    if (remaining.length === 1) {
      if (rel.forced) {
        // Ficou um só por expulsão: ele é o candidato, mas a expulsão
        // não abre janela de empate nem serve de referência para ela.
        candidate = remaining[0];
        candidateSince = rel.atMs;
        candidateByVoluntary = false;
      } else {
        // Ficou um só por soltura voluntária: empate se a soltura
        // voluntária anterior foi até 0,1 s antes (expulsão não conta).
        if (lastVoluntaryAtMs != null && rel.atMs - lastVoluntaryAtMs <= TIE_MS) {
          return { winnerId: null, voided: true, minusId: computeMinus(used, bidderIds.length), endAtMs: rel.atMs, reason: 'empate de 0,1 s' };
        }
        candidate = remaining[0];
        candidateSince = rel.atMs;
        candidateByVoluntary = true;
        lastVoluntaryAtMs = rel.atMs;
      }
    } else if (!rel.forced) {
      lastVoluntaryAtMs = rel.atMs;
    }
  }
  // Ficou um só segurando e a janela de empate já fechou (nowMs): o
  // leilão termina agora — o vencedor paga só até candidateSince.
  // Sem nowMs (só solturas vistas), o desfecho ainda é desconhecido.
  if (candidate != null && nowMs != null) {
    var tieDeadline = (lastVoluntaryAtMs != null ? lastVoluntaryAtMs : candidateSince) + TIE_MS;
    if (nowMs >= tieDeadline) {
      return { winnerId: parseInt(candidate, 10), voided: false, minusId: computeMinus(used, bidderIds.length), endAtMs: candidateSince, reason: 'último segurando' };
    }
  }
  return { winnerId: null, voided: true, minusId: computeMinus(used, bidderIds.length), endAtMs: used.length ? used[used.length - 1].atMs : 0, reason: 'sem desfecho' };
}

/**
 * Aplica o resultado de um leilão aos jogadores.
 * holdMsById: ms segurados por jogador (quem soltou: atMs; vencedor: endAtMs).
 * ÚNICA dedução de tempo deste caminho: quem chama com holdMs preenchido
 * não pode ter descontado antes. O motor do navegador desconta ao vivo no
 * tick e por isso chama com holdMsById vazio — nunca descontar duas vezes.
 */
function applyAuctionResult(players, stone, result, holdMsById) {
  players.forEach(function (p) {
    var held = holdMsById[p.id] || 0;
    p.remainingMs = Math.max(0, p.remainingMs - held);
  });
  if (!result.voided && result.winnerId != null) {
    var w = players.find(function (p) { return p.id === result.winnerId; });
    if (w) w.points += stone;
  }
  if (result.minusId != null) {
    var m = players.find(function (p) { return p.id === result.minusId; });
    if (m) m.minus += 1;
  }
}

/** Ranking final: maior placar; empate: mais tempo restante vence. */
function rankPlayers(players) {
  return players.slice().sort(function (a, b) {
    return (netScore(b) - netScore(a)) || (b.remainingMs - a.remainingMs);
  });
}

/* ---- Robôs ---- */

/** Robô entra no leilão? Pedra maior anima; pouco tempo desanima. */
function botWillJoin(opts) {
  if (opts.remainingMs <= 0) return false;
  var p = 0.72 + (opts.stone - 1) * 0.08;
  if (opts.remainingMs < 30000) p -= 0.25;
  if (opts.remainingMs < 10000) p -= 0.20;
  p = Math.max(0.15, Math.min(0.95, p));
  return opts.rand() < p;
}

/** Quando o robô aperta o botão dentro da contagem de 5 s (ms). */
function botJoinDelayMs(rand) {
  return Math.round(300 + rand() * 4200);
}

/**
 * Por quanto tempo o robô segura (ms, múltiplo de 100).
 * Faixa plausível de 2 a 20 s, escalada pelo orçamento; pedra maior segura
 * mais; ~12% das vezes é um blefe curto (0,5–2 s). Nunca queima tudo:
 * trava em 90% do tempo restante.
 */
function botHoldDurationMs(opts) {
  var rand = opts.rand;
  if (rand() < 0.12) return Math.round((500 + rand() * 1500) / 100) * 100;
  var maxByBudget = Math.min(20, Math.max(5, (opts.budgetMs / 1000) * 0.12));
  var max = maxByBudget * (1 + (opts.stone - 1) * 0.3);
  var dur = 2000 + rand() * Math.max(0, (max * 1000 - 2000));
  dur = Math.min(dur, 20000, opts.remainingMs * 0.9);
  return Math.max(500, Math.round(dur / 100) * 100);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TICK_MS: TICK_MS, JOIN_MS: JOIN_MS, TIE_MS: TIE_MS,
    stoneValue: stoneValue, stoneValues: stoneValues,
    formatClock: formatClock, formatElapsed: formatElapsed,
    netScore: netScore, computeMinus: computeMinus,
    resolveAuction: resolveAuction, applyAuctionResult: applyAuctionResult,
    rankPlayers: rankPlayers, botWillJoin: botWillJoin,
    botJoinDelayMs: botJoinDelayMs, botHoldDurationMs: botHoldDurationMs
  };
}

/* ================= MOTOR DO JOGO (navegador) ================= */

if (typeof document !== 'undefined') {
  var $ = function (id) { return document.getElementById(id); };

  var PRESETS = {
    quick: { label: 'Rápido', budgetMs: 120000, totalAuctions: 9 },
    standard: { label: 'Padrão', budgetMs: 300000, totalAuctions: 13 }
  };

  var G = null; // estado da partida
  var toastTimer = null;

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }

  function showScreen(id) {
    ['screen-setup', 'screen-game', 'screen-win'].forEach(function (s) {
      $(s).classList.toggle('hidden', s !== id);
    });
    window.scrollTo(0, 0);
  }

  /* ---------- setup ---------- */

  function currentPreset() {
    var checked = document.querySelector('input[name="preset"]:checked');
    return PRESETS[checked ? checked.value : 'standard'];
  }

  function buildNames() {
    var count = parseInt($('player-count').value, 10);
    var mode = $('mode').value;
    var box = $('names');
    box.innerHTML = '';
    for (var i = 0; i < count; i++) {
      var isBot = mode === 'bot' && i > 0;
      var label = document.createElement('label');
      label.className = 'field';
      var span = document.createElement('span');
      span.textContent = isBot ? 'Robô ' + (i + 1) : 'Jogador ' + (i + 1);
      var input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 20;
      input.id = 'name-' + i;
      input.autocomplete = 'off';
      if (isBot) {
        input.value = BOT_NAMES[i - 1];
        input.disabled = true;
      } else {
        input.value = mode === 'bot' && i === 0 ? 'Você' : 'Jogador ' + (i + 1);
      }
      label.appendChild(span);
      label.appendChild(input);
      box.appendChild(label);
    }
  }

  function renderStonePreview() {
    var preset = currentPreset();
    var strip = $('stone-preview');
    strip.innerHTML = '';
    stoneValues(preset.totalAuctions).forEach(function (v, i) {
      var chip = document.createElement('div');
      chip.className = 'stone';
      chip.innerHTML = '💎 ' + v + '<small>' + (i + 1) + 'º</small>';
      strip.appendChild(chip);
    });
  }

  function refreshSetup() { buildNames(); renderStonePreview(); }

  /* ---------- partida ---------- */

  function startGame() {
    var preset = currentPreset();
    var count = parseInt($('player-count').value, 10);
    var mode = $('mode').value;
    var players = [];
    for (var i = 0; i < count; i++) {
      var input = $('name-' + i);
      var name = input && input.value.trim() ? input.value.trim() : 'Jogador ' + (i + 1);
      players.push({
        id: i, name: name, isBot: mode === 'bot' && i > 0,
        remainingMs: preset.budgetMs, points: 0, minus: 0
      });
    }
    G = {
      mode: mode, preset: preset, players: players,
      totalAuctions: preset.totalAuctions, budgetMs: preset.budgetMs,
      auctionIndex: 0, phase: 'setup', stone: 1,
      joinElapsedMs: 0, elapsedMs: 0,
      holding: {}, releases: [], bidders: [],
      botPlan: {}, outcomes: [],
      timerId: null
    };
    $('history').innerHTML = '<li class="hint">Nenhum leilão concluído ainda.</li>';
    $('between-panel').classList.add('hidden');
    showScreen('screen-game');
    buildHoldArea();
    startAuction();
  }

  function stopTimer() {
    if (G && G.timerId) { clearInterval(G.timerId); G.timerId = null; }
  }

  function startAuction() {
    if (G.auctionIndex >= G.totalAuctions) { showWin(); return; }
    if (G.players.every(function (p) { return p.remainingMs <= 0; })) { showWin(); return; }
    G.auctionIndex += 1;
    G.stone = stoneValue(G.auctionIndex, G.totalAuctions);
    G.phase = 'join';
    G.joinElapsedMs = 0;
    G.elapsedMs = 0;
    G.holding = {};
    G.releases = [];
    G.bidders = [];
    G.botPlan = {};
    // Robôs decidem se entram e quando apertam na contagem.
    G.players.forEach(function (p) {
      if (!p.isBot || p.remainingMs <= 0) return;
      var willJoin = botWillJoin({ stone: G.stone, remainingMs: p.remainingMs, rand: Math.random });
      if (willJoin) {
        G.botPlan[p.id] = { joinAtMs: botJoinDelayMs(Math.random), releaseAtMs: null };
      }
    });
    $('between-panel').classList.add('hidden');
    renderScoreboard();
    renderStonesStrip();
    $('stone-now').innerHTML = '💎 Pedra vale <strong>' + G.stone + (G.stone === 1 ? ' ponto' : ' pontos') + '</strong>';
    $('auction-label').textContent = 'Leilão ' + G.auctionIndex + ' de ' + G.totalAuctions;
    $('big-timer').textContent = '5';
    $('big-timer').classList.remove('small');
    $('timer-label').textContent = 'Contagem para entrar';
    $('phase-text').textContent = 'Segure o botão para entrar — solte para ficar de fora de graça.';
    updateHoldButtons();
    updateOwnTimes();
    stopTimer();
    G.timerId = setInterval(tick, TICK_MS);
  }

  function tick() {
    if (!G) return;
    if (G.phase === 'join') {
      G.joinElapsedMs += TICK_MS;
      // Robôs entram na contagem.
      Object.keys(G.botPlan).forEach(function (id) {
        var plan = G.botPlan[id];
        if (plan.releaseAtMs === null && plan.joinAtMs <= G.joinElapsedMs && !G.holding[id]) {
          pressButton(parseInt(id, 10), true);
        }
      });
      var left = Math.max(0, JOIN_MS - G.joinElapsedMs);
      $('big-timer').textContent = String(Math.ceil(left / 1000));
      updateOwnTimes();
      if (G.joinElapsedMs >= JOIN_MS) endJoin();
      return;
    }
    if (G.phase === 'bidding') {
      G.elapsedMs += TICK_MS;
      // Fim antecipado: ficou um só segurando e a janela de empate
      // (0,1 s) já fechou — o leilão termina aqui. Checar ANTES de
      // descontar o tick: o vencedor paga só até o instante em que
      // ficou sozinho (endAtMs), não até soltar. Ver resolveAuction.
      var grace = resolveAuction(G.bidders, G.releases, G.elapsedMs);
      if (grace.reason !== 'sem desfecho') { endAuction(grace); return; }
      // Tempo corre para quem segura; zerou -> botão empurrado para fora.
      var forced = [];
      Object.keys(G.holding).forEach(function (id) {
        var p = G.players[parseInt(id, 10)];
        p.remainingMs = Math.max(0, p.remainingMs - TICK_MS);
        if (p.remainingMs <= 0) forced.push(parseInt(id, 10));
      });
      forced.forEach(function (id) { releaseButton(id, true); });
      // Robôs soltam no tempo planejado.
      Object.keys(G.botPlan).forEach(function (id) {
        var plan = G.botPlan[id];
        if (plan.releaseAtMs != null && G.holding[id] && G.elapsedMs >= plan.releaseAtMs) {
          releaseButton(parseInt(id, 10), false);
        }
      });
      if (G.phase !== 'bidding') return; // o leilão pode ter acabado acima
      $('big-timer').textContent = formatElapsed(G.elapsedMs);
      updateOwnTimes();
    }
  }

  function endJoin() {
    var bidders = G.players.filter(function (p) { return G.holding[p.id] && p.remainingMs > 0; });
    G.bidders = bidders.map(function (p) { return p.id; });
    if (bidders.length === 0) {
      endAuction();
      return;
    }
    if (bidders.length === 1) {
      // Um só entrou: leva a pedra sem gastar tempo.
      endAuction();
      return;
    }
    // 2+ apostando: começa a disputa. Robôs planejam quanto vão segurar.
    G.phase = 'bidding';
    G.elapsedMs = 0;
    G.releases = [];
    bidders.forEach(function (p) {
      if (!p.isBot) return;
      G.botPlan[p.id].releaseAtMs = botHoldDurationMs({
        budgetMs: G.budgetMs, remainingMs: p.remainingMs, stone: G.stone, rand: Math.random
      });
    });
    $('big-timer').textContent = '0:00.0';
    $('big-timer').classList.add('small');
    $('timer-label').textContent = 'Tempo do leilão';
    $('phase-text').textContent = 'Leilão rolando — segure até o fim! Seu tempo restante continua visível.';
    renderScoreboard();
    updateHoldButtons();
    updateOwnTimes();
  }

  function pressButton(id, isBot) {
    if (!G || (G.phase !== 'join' && G.phase !== 'bidding')) return;
    var p = G.players[id];
    if (!p || p.remainingMs <= 0 || G.holding[id]) return;
    if (G.phase === 'bidding') {
      // Na disputa só entra quem entrou no leilão (G.bidders); quem já
      // soltou não volta — soltar é desistir de vez neste leilão.
      if (G.bidders.indexOf(id) === -1) return;
      if (G.releases.some(function (r) { return r.playerId === id; })) return;
    }
    G.holding[id] = true;
    var btn = document.querySelector('[data-player="' + id + '"]');
    if (btn) btn.classList.add('holding');
    if (!isBot && navigator.vibrate) { try { navigator.vibrate(15); } catch (e) { /* sem vibração */ } }
  }

  function releaseButton(id, forced) {
    if (!G || !G.holding[id]) return;
    delete G.holding[id];
    var btn = document.querySelector('[data-player="' + id + '"]');
    if (btn) btn.classList.remove('holding');
    if (G.phase === 'join') return; // soltar na contagem é ficar de fora, de graça
    if (G.phase !== 'bidding') return;
    var rel = { playerId: id, atMs: G.elapsedMs, forced: !!forced };
    G.releases.push(rel);
    // resolveAuction é a fonte única de verdade do fim do leilão: quando
    // fica um só segurando, o leilão termina 0,1 s depois (janela de
    // empate) — o vencedor paga só até ficar sozinho. O tick encerra
    // o leilão nessa janela (ver tick); aqui só decidem as solturas.
    var result = resolveAuction(G.bidders, G.releases);
    if (result.reason === 'sem desfecho') {
      updateHoldButtons();
      return;
    }
    endAuction(result);
  }

  // result opcional: se omitido, resolve a partir do estado atual.
  function endAuction(result) {
    stopTimer();
    G.phase = 'between';
    result = result || resolveAuction(G.bidders, G.releases);
    // O tempo já foi descontado ao vivo pelo tick enquanto cada um segurava;
    // aqui só entram pontos e pedra -1 — passar holdMs vazio, sem 2ª dedução.
    applyAuctionResult(G.players, G.stone, result, {});
    G.outcomes.push({ index: G.auctionIndex, stone: G.stone, result: result });
    renderScoreboard();
    renderStonesStrip();
    updateHoldButtons();
    updateOwnTimes();

    var title, text;
    if (result.voided) {
      title = '🚫 Leilão anulado';
      text = result.reason === 'ninguém entrou'
        ? 'Ninguém entrou no leilão. A pedra ' + G.stone + ' não foi para ninguém.'
        : result.reason === 'empate de 0,1 s'
        ? 'Os dois últimos soltaram com 0,1 s de diferença. A pedra ' + G.stone + ' não foi para ninguém.'
        : 'Todos soltaram juntos. A pedra ' + G.stone + ' não foi para ninguém.';
    } else {
      var w = G.players[result.winnerId];
      title = '💎 ' + w.name + ' levou a pedra!';
      text = 'Pedra de ' + G.stone + (G.stone === 1 ? ' ponto' : ' pontos') + '.';
      if (G.bidders.length === 1) text += ' Entrou sozinho, sem gastar tempo.';
    }
    if (result.minusId != null) {
      var m = G.players[result.minusId];
      text += ' ' + m.name + ' soltou primeiro e levou uma pedra −1.';
    }
    $('result-title').textContent = title;
    $('result-text').textContent = text;
    $('btn-next').textContent = G.auctionIndex >= G.totalAuctions ? '🏆 Ver resultado final' : '➜ Próximo leilão';
    $('between-panel').classList.remove('hidden');
    $('big-timer').textContent = formatElapsed(result.endAtMs);
    $('big-timer').classList.add('small');
    $('timer-label').textContent = 'Duração do leilão';
    $('phase-text').textContent = 'Leilão encerrado. Confira o placar e avance.';
    addHistory(G.auctionIndex, G.stone, result);
  }

  function addHistory(index, stone, result) {
    var list = $('history');
    if (list.querySelector('.hint')) list.innerHTML = '';
    var li = document.createElement('li');
    if (result.voided) {
      li.innerHTML = '<span class="void">Leilão ' + index + ' • pedra ' + stone + ' pt — anulado (' + result.reason + ').</span>';
    } else {
      var w = G.players[result.winnerId];
      var txt = '<span class="win">Leilão ' + index + ' • pedra ' + stone + ' pt — ' + escapeHtml(w.name) + ' levou.</span>';
      if (result.minusId != null) txt += ' ' + escapeHtml(G.players[result.minusId].name) + ' levou −1.';
      li.innerHTML = txt;
    }
    list.prepend(li);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- telas ---------- */

  function renderScoreboard() {
    var box = $('score-rows');
    box.innerHTML = '';
    // Tempos escondidos na contagem de entrada e na disputa: só o tempo do
    // leilão aparece; entre os leilões os tempos voltam a aparecer.
    var hideTime = G.phase === 'join' || G.phase === 'bidding';
    G.players.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'score-row' + (p.remainingMs <= 0 ? ' out' : '');
      var tag = p.isBot ? ' <span class="tag">robô</span>' : '';
      var time = hideTime ? '••:••' : formatClock(p.remainingMs);
      if (p.remainingMs <= 0) time = '0:00 ⏰';
      row.innerHTML =
        '<span class="sname">' + escapeHtml(p.name) + tag + '</span>' +
        '<span class="snum"><b>' + netScore(p) + '</b><small>placar</small></span>' +
        '<span class="snum"><small>' + p.points + ' pts</small><span class="sminus">' + (p.minus ? '−' + p.minus : '') + '</span></span>' +
        '<span class="stime">' + time + '</span>';
      box.appendChild(row);
    });
  }

  function renderStonesStrip() {
    var strip = $('stones-strip');
    strip.innerHTML = '';
    stoneValues(G.totalAuctions).forEach(function (v, i) {
      var idx = i + 1;
      var chip = document.createElement('div');
      chip.className = 'stone';
      var outcome = G.outcomes.find(function (o) { return o.index === idx; });
      if (outcome) {
        if (outcome.result.voided) chip.classList.add('voided');
        else {
          chip.classList.add('won');
          chip.title = G.players[outcome.result.winnerId].name;
        }
      } else if (idx === G.auctionIndex && G.phase !== 'setup') {
        chip.classList.add('current');
      }
      chip.innerHTML = '💎 ' + v + '<small>' + idx + 'º</small>';
      strip.appendChild(chip);
    });
  }

  function buildHoldArea() {
    var area = $('hold-area');
    area.innerHTML = '';
    area.classList.toggle('local', G.mode === 'local');
    G.players.forEach(function (p) {
      if (G.mode === 'bot' && p.isBot) return; // robôs não têm botão na tela
      var wrap = document.createElement('div');
      wrap.className = 'hold-player';
      if (G.mode === 'local') {
        var name = document.createElement('div');
        name.className = 'hp-name';
        name.textContent = p.name;
        wrap.appendChild(name);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hold-btn' + (G.mode === 'bot' ? ' big' : '');
      btn.dataset.player = String(p.id);
      btn.innerHTML = (G.mode === 'bot' ? '✋ SEGURAR' : '✋ Segurar') +
        '<small>segure para entrar e para apostar</small>';
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* sem captura */ }
        pressButton(p.id, false);
      });
      btn.addEventListener('pointerup', function () { releaseButton(p.id, false); });
      btn.addEventListener('pointercancel', function () { releaseButton(p.id, false); });
      btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      btn.addEventListener('keydown', function (e) {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); pressButton(p.id, false); }
      });
      btn.addEventListener('keyup', function (e) {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); releaseButton(p.id, false); }
      });
      btn.addEventListener('blur', function () { releaseButton(p.id, false); });
      wrap.appendChild(btn);
      if (G.mode === 'local') {
        var time = document.createElement('div');
        time.className = 'hp-time';
        time.dataset.player = String(p.id);
        wrap.appendChild(time);
      }
      area.appendChild(wrap);
    });
  }

  // Tempo restante do próprio jogador, visível durante a contagem e o
  // leilão (o placar esconde os tempos nesse período). No modo contra
  // robôs, aparece abaixo do relógio; no modo local, abaixo do botão
  // de cada jogador. Nunca mostra o tempo dos adversários.
  function updateOwnTimes() {
    if (!G) return;
    var show = G.phase === 'join' || G.phase === 'bidding';
    var my = $('my-time');
    if (G.mode === 'bot') {
      my.classList.toggle('hidden', !show);
      if (show) my.textContent = '⏳ Seu tempo restante: ' + formatClock(G.players[0].remainingMs);
    } else {
      my.classList.add('hidden');
    }
    document.querySelectorAll('.hp-time').forEach(function (el) {
      var p = G.players[parseInt(el.dataset.player, 10)];
      el.classList.toggle('hidden', !show);
      if (show && p) el.textContent = 'Tempo restante: ' + formatClock(p.remainingMs);
    });
  }

  function updateHoldButtons() {
    if (!G) return;
    var active = G.phase === 'join' || G.phase === 'bidding';
    document.querySelectorAll('.hold-btn').forEach(function (btn) {
      var p = G.players[parseInt(btn.dataset.player, 10)];
      btn.disabled = !active || !p || p.remainingMs <= 0;
      if (!G.holding[p.id]) btn.classList.remove('holding');
      btn.querySelector('small').textContent =
        !p || p.remainingMs <= 0 ? 'sem tempo — botão empurrado para fora' :
        G.phase === 'join' ? 'segure para entrar no leilão' :
        G.phase === 'bidding' ? 'segurando… solte para desistir' :
        'aguarde o próximo leilão';
    });
  }

  function showWin() {
    stopTimer();
    G.phase = 'done';
    var ranking = rankPlayers(G.players);
    var top = ranking[0];
    var tied = ranking.length > 1 &&
      netScore(ranking[1]) === netScore(top) && ranking[1].remainingMs === top.remainingMs;
    if (!G._recordSaved) {
      G._recordSaved = true;
      if (typeof window !== 'undefined' && window.DiaboRecords) {
        var me = G.players[0];
        window.DiaboRecords.save('time-auction', { won: !tied && top === me, best: netScore(me), label: netScore(me) + ' pts' });
      }
    }
    $('win-title').textContent = tied ? '🤝 Empate!' : '🏆 ' + top.name + ' venceu!';
    $('win-subtitle').textContent = tied
      ? 'Mesmo placar e mesmo tempo restante no topo.'
      : 'Placar ' + netScore(top) + ' • tempo restante ' + formatClock(top.remainingMs) + '.';
    var list = $('ranking');
    list.innerHTML = '';
    ranking.forEach(function (p, i) {
      var li = document.createElement('li');
      var out = p.remainingMs <= 0;
      if (out) li.classList.add('out');
      li.innerHTML =
        '<span class="pos">' + (i + 1) + 'º</span>' +
        '<span class="rname">' + escapeHtml(p.name) +
        (out ? ' <span class="tag out-tag">⏰ sem tempo</span>' : '') +
        '<small>' + p.points + ' pts • ' + p.minus + ' pedra(s) −1</small></span>' +
        '<span class="rscore">' + netScore(p) + ' pts<small>tempo ' + formatClock(p.remainingMs) + '</small></span>';
      list.appendChild(li);
    });
    showScreen('screen-win');
  }

  /* ---------- eventos ---------- */

  $('mode').addEventListener('change', refreshSetup);
  $('player-count').addEventListener('change', refreshSetup);
  document.querySelectorAll('input[name="preset"]').forEach(function (r) {
    r.addEventListener('change', renderStonePreview);
  });
  $('btn-start').addEventListener('click', startGame);
  $('btn-next').addEventListener('click', function () {
    if (!G) return;
    if (G.auctionIndex >= G.totalAuctions) showWin();
    else startAuction();
  });
  $('btn-quit').addEventListener('click', function () {
    stopTimer();
    G = null;
    showScreen('screen-setup');
  });
  $('btn-again').addEventListener('click', startGame);
  $('btn-howto').addEventListener('click', function () { $('howto-modal').classList.remove('hidden'); });
  $('btn-howto-close').addEventListener('click', function () { $('howto-modal').classList.add('hidden'); });
  $('howto-modal').addEventListener('click', function (e) {
    if (e.target === $('howto-modal')) $('howto-modal').classList.add('hidden');
  });

  refreshSetup();
}
