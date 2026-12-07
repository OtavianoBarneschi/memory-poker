'use strict';
/* Mystery Stock Market — solo vs. mercado simulado.
   7 ações, 24 rodadas, regras secretas determinísticas.
   Sem framework, sem build. No Node, exporta a lógica para testes. */

var START_CASH = 100000;
var START_PRICE = 10000;
var MIN_PRICE = 100;
var TOTAL_ROUNDS = 24;
var SAVE_KEY = 'msm-save-v1';

var TIERS = [
  { min: 6000000, name: '👑 Lenda do Mercado', win: true },
  { min: 3000000, name: '🥇 Ouro', win: true },
  { min: 1500000, name: '🥉 Bronze', win: true },
  { min: 0, name: '💸 Derrota no mercado', win: false }
];

/* ------------------------------------------------------------------ */
/* As 7 regras secretas (determinísticas).                            */
/* hints[0..3] = fragmentos progressivos; hints[4] = regra completa. */
/* ------------------------------------------------------------------ */
var STOCKS = [
  {
    id: 'ALF', name: 'Alfa Capital', icon: '⏱️', color: '#f5c542',
    hints: [
      'Tem um ritmo marcado. Preste atenção no calendário.',
      'A cada 3 rodadas, algo grande acontece com ela.',
      'Nas rodadas comuns, ela perde 3%.',
      'Na rodada do evento, o preço dispara 60%.',
      'REGRA: a cada 3ª rodada o preço sobe 60% (×1,6). Nas demais rodadas, cai 3%.'
    ]
  },
  {
    id: 'BET', name: 'Beta Volume', icon: '📊', color: '#4fc3f7',
    hints: [
      'Ela reage ao movimento da rodada anterior.',
      'Volume alto ontem costuma empurrá-la para cima.',
      'Volume acima de 400: +18%. Abaixo de 200: −10%.',
      'Entre 200 e 400, ela sobe só 3%.',
      'REGRA: se o volume dela na rodada anterior foi > 400, +18%; < 200, −10%; entre 200 e 400, +3%.'
    ]
  },
  {
    id: 'GAM', name: 'Gama Espelho', icon: '🪞', color: '#ba68c8',
    hints: [
      'Ela odeia andar junto com a Delta.',
      'Quando a Delta cai, a Gama comemora.',
      'Queda da Delta na rodada anterior: Gama +20%.',
      'Se a Delta subiu ou ficou estável: Gama −6%.',
      'REGRA: se a DELTA caiu na rodada anterior, +20%; caso contrário, −6%.'
    ]
  },
  {
    id: 'DEL', name: 'Delta Ciclo', icon: '🔄', color: '#2fd67a',
    hints: [
      'Ela gira em um ciclo que se repete.',
      'O ciclo tem 4 rodadas — duas boas, duas ruins.',
      'Rodadas 1 e 2 do ciclo: +30% e +15%.',
      'Rodadas 3 e 4 do ciclo: −10% e −5%.',
      'REGRA: ciclo de 4 rodadas: +30%, +15%, −10%, −5%, e repete.'
    ]
  },
  {
    id: 'EPS', name: 'Épsilon Alternada', icon: '⚖️', color: '#ff9f43',
    hints: [
      'Ela alterna entre euforia e ressaca.',
      'Rodada ímpar é dia de festa para ela.',
      'Ímpar: +12%. Par: −4%.',
      'No par de rodadas, o saldo ainda é positivo.',
      'REGRA: em rodadas ímpares +12%; em rodadas pares −4%.'
    ]
  },
  {
    id: 'ZET', name: 'Zeta Manada', icon: '🐑', color: '#ff6b81',
    hints: [
      'Ela segue a manada.',
      'Se quase todo mundo subiu ontem, ela dispara.',
      '4 ou mais ações em alta ontem: +22%.',
      '0 ou 1 em alta ontem: −12%. No meio: +2%.',
      'REGRA: se 4+ ações subiram na rodada anterior, +22%; se 0–1 subiu, −12%; senão, +2%.'
    ]
  },
  {
    id: 'TET', name: 'Teta Paciente', icon: '⏳', color: '#8d9bff',
    hints: [
      'Ela é paciente. Quase sempre cai um pouquinho.',
      'A espera tem recompensa — de tempos em tempos.',
      'Cai 2% por rodada, mas a cada 6ª rodada salta.',
      'No salto, o preço quase dobra (×1,9).',
      'REGRA: −2% por rodada; a cada 6ª rodada, ×1,9.'
    ]
  }
];

var AI_TRADERS = ['Vega', 'Atlas', 'Nina', 'Kiko', 'Luna', 'Rex', 'Mara', 'Téo'];

/* RNG com seed (reprodutível nos testes; no navegador usa Date.now()).
   O estado interno fica exposto em getState/setState para que o save/load
   continue a sequência exata em vez de reiniciar o RNG do zero. */
function mulberry32(seed) {
  var a = seed >>> 0;
  function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  rng.getState = function () { return a >>> 0; };
  rng.setState = function (s) { a = s >>> 0; };
  return rng;
}

function clampPrice(p) { return Math.max(MIN_PRICE, Math.round(p)); }

/* Multiplicador de preço da ação `id` ao encerrar a rodada `round`.
   ctx: { prevVol, prevChanges, prevRiserCount } (tudo da rodada anterior). */
function computeMultiplier(id, round, ctx) {
  ctx = ctx || {};
  var prevVol = ctx.prevVol != null ? ctx.prevVol : 250;
  var prevChanges = ctx.prevChanges || {};
  var risers = ctx.prevRiserCount != null ? ctx.prevRiserCount : 0;
  switch (id) {
    case 'ALF': return round % 3 === 0 ? 1.6 : 0.97;
    case 'BET': return prevVol > 400 ? 1.18 : prevVol < 200 ? 0.90 : 1.03;
    case 'GAM': return (prevChanges.DEL || 0) < 0 ? 1.20 : 0.94;
    case 'DEL':
      if (round % 4 === 1) return 1.30;
      if (round % 4 === 2) return 1.15;
      if (round % 4 === 3) return 0.90;
      return 0.95;
    case 'EPS': return round % 2 === 1 ? 1.12 : 0.96;
    case 'ZET': return risers >= 4 ? 1.22 : risers <= 1 ? 0.88 : 1.02;
    case 'TET': return round % 6 === 0 ? 1.9 : 0.98;
    default: return 1;
  }
}

function generateVolumes(rng) {
  var v = {};
  STOCKS.forEach(function (s) { v[s.id] = 80 + Math.floor(rng() * 821); }); // 80..900
  return v;
}

function createGame(seed) {
  var s = seed != null ? seed : (Date.now() % 2147483647);
  var rng = mulberry32(s);
  var game = {
    seed: s, round: 1, cash: START_CASH,
    holdings: {}, prices: {}, history: {},
    lastVolumes: generateVolumes(rng),
    lastChanges: {}, lastRiserCount: 0,
    aiFeed: [], secret: null, secretUsed: false,
    over: false,
    qty: {}, expanded: {}, msg: {}
  };
  STOCKS.forEach(function (st) {
    game.holdings[st.id] = 0;
    game.prices[st.id] = START_PRICE;
    game.qty[st.id] = 1;
    game.history[st.id] = [{ round: 0, price: START_PRICE, volume: game.lastVolumes[st.id] }];
  });
  game.rng = rng;
  game.aiFeed.push({ round: 0, text: 'Pregão aberto. 7 ações a R$ 10.000. Descubra as regras antes que o mercado descubra você.' });
  return game;
}

function isHidden(game, id) {
  return !!(game.secret && game.secret.ticker === id && game.secret.roundsLeft > 0);
}

function totalAssets(game) {
  var total = game.cash;
  STOCKS.forEach(function (st) { total += game.holdings[st.id] * game.prices[st.id]; });
  return total;
}

function revealedHintCount(round) {
  if (round >= 20) return 5;
  if (round >= 15) return 4;
  if (round >= 10) return 3;
  if (round >= 5) return 2;
  return 1;
}

function tierFor(assets) {
  for (var i = 0; i < TIERS.length; i++) {
    if (assets >= TIERS[i].min) return TIERS[i];
  }
  return TIERS[TIERS.length - 1];
}

function buy(game, id, qty) {
  qty = Math.floor(Number(qty));
  if (game.over) return { ok: false, error: 'A partida terminou.' };
  if (!game.prices.hasOwnProperty(id)) return { ok: false, error: 'Ação desconhecida.' };
  // Sob Segredo a negociação continua, às cegas: o preço está oculto,
  // mas a ordem é executada pelo preço real (como no programa).
  if (!qty || qty <= 0) return { ok: false, error: 'Informe uma quantidade válida.' };
  var cost = qty * game.prices[id];
  if (cost > game.cash) return { ok: false, error: 'Caixa insuficiente para ' + qty + ' × ' + id + '.' };
  game.cash -= cost;
  game.holdings[id] += qty;
  return { ok: true, cost: cost };
}

function sell(game, id, qty) {
  qty = Math.floor(Number(qty));
  if (game.over) return { ok: false, error: 'A partida terminou.' };
  if (!game.prices.hasOwnProperty(id)) return { ok: false, error: 'Ação desconhecida.' };
  // Sob Segredo a negociação continua, às cegas (ver buy).
  if (!qty || qty <= 0) return { ok: false, error: 'Informe uma quantidade válida.' };
  if (qty > game.holdings[id]) return { ok: false, error: isHidden(game, id) ? 'Quantidade maior que sua posição em ' + id + '.' : 'Você só tem ' + game.holdings[id] + ' × ' + id + '.' };
  var gain = qty * game.prices[id];
  game.cash += gain;
  game.holdings[id] -= qty;
  return { ok: true, gain: gain };
}

function useSecret(game, id) {
  if (game.over) return { ok: false, error: 'A partida terminou.' };
  if (game.secretUsed) return { ok: false, error: 'O Segredo já foi usado nesta partida.' };
  if (!game.prices.hasOwnProperty(id)) return { ok: false, error: 'Ação desconhecida.' };
  if (game.round >= TOTAL_ROUNDS) return { ok: false, error: 'Na última rodada o Segredo não teria efeito: não há mais rodadas para esconder a ação.' };
  game.secret = { ticker: id, roundsLeft: 2 };
  game.secretUsed = true;
  return { ok: true };
}

function endRound(game) {
  if (game.over) return { ok: false, error: 'A partida terminou.' };
  var round = game.round;
  var prevChanges = game.lastChanges;
  var prevVolumes = game.lastVolumes;
  var changes = {};

  // Robôs negociam: as negociações GERAM o volume da rodada.
  // Ação sob Segredo: os robôs não a negociam nessas 2 rodadas
  // (efeito do Segredo contra o mercado) e o volume dela cai ao piso.
  var allTrades = [];
  var currVolumes = {};
  STOCKS.forEach(function (st) {
    var trades = [];
    if (!isHidden(game, st.id)) {
      var n = 2 + Math.floor(game.rng() * 5); // 2..6 negociações
      for (var i = 0; i < n; i++) {
        trades.push({
          trader: AI_TRADERS[Math.floor(game.rng() * AI_TRADERS.length)],
          side: game.rng() < 0.55 ? 'comprou' : 'vendeu',
          qty: 20 + Math.floor(game.rng() * 141), // 20..160
          stock: st
        });
      }
    }
    var vol = 80 + trades.reduce(function (a, t) { return a + t.qty; }, 0);
    currVolumes[st.id] = Math.min(900, vol);
    allTrades = allTrades.concat(trades);
  });

  STOCKS.forEach(function (st) {
    var mult = computeMultiplier(st.id, round, {
      prevVol: prevVolumes[st.id],
      prevChanges: prevChanges,
      prevRiserCount: game.lastRiserCount
    });
    var oldPrice = game.prices[st.id];
    var newPrice = clampPrice(oldPrice * mult);
    changes[st.id] = oldPrice === 0 ? 0 : (newPrice - oldPrice) / oldPrice;
    game.prices[st.id] = newPrice;
    game.history[st.id].push({ round: round, price: newPrice, volume: currVolumes[st.id] });
  });
  game.lastVolumes = currVolumes;
  game.lastChanges = changes;
  game.lastRiserCount = STOCKS.filter(function (st) { return changes[st.id] > 0; }).length;

  // Feed: uma amostra das negociações REAIS desta rodada (as mesmas que
  // geraram o volume acima). Ação sob Segredo nunca aparece aqui.
  var shown = allTrades.slice();
  for (var i = shown.length - 1; i > 0; i--) {
    var j = Math.floor(game.rng() * (i + 1));
    var tmp = shown[i]; shown[i] = shown[j]; shown[j] = tmp;
  }
  shown.slice(0, 5).forEach(function (t) {
    game.aiFeed.unshift({ round: round, text: t.trader + ' ' + t.side + ' ' + t.qty + ' × ' + t.stock.id + ' (' + t.stock.name + ')' });
  });
  game.aiFeed = game.aiFeed.slice(0, 14);

  if (game.secret) {
    game.secret.roundsLeft -= 1;
    if (game.secret.roundsLeft <= 0) game.secret = null;
  }
  game.msg = {};
  game.round += 1;
  if (game.round > TOTAL_ROUNDS) {
    game.over = true;
    // Sem ranking final: a vitória é só pelos patamares (ver tierFor).
    // O ranking antigo sorteava fortunas de robôs e contradizia o tier.
  }
  return { ok: true, changes: changes };
}

/* ------------------------------------------------------------------ */
/* Interface (navegador)                                              */
/* ------------------------------------------------------------------ */
var fmtBRL = (typeof Intl !== 'undefined')
  ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
  : { format: function (v) { return 'R$ ' + Math.round(v).toLocaleString('pt-BR'); } };
function fmt(v) { return fmtBRL.format(v); }
function fmtPct(x) { return (x >= 0 ? '+' : '') + (x * 100).toFixed(1).replace('.', ',') + '%'; }

function sparklineSVG(prices, color) {
  var w = 260, h = 48, pad = 4;
  if (!prices || prices.length < 2) return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '"></svg>';
  var min = Math.min.apply(null, prices), max = Math.max.apply(null, prices);
  var span = max - min || 1;
  var pts = prices.map(function (p, i) {
    var x = pad + (i * (w - 2 * pad)) / (prices.length - 1);
    var y = h - pad - ((p - min) / span) * (h - 2 * pad);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
  return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
    '<polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="2"/></svg>';
}

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

var game = null;

function saveGame() {
  try {
    if (typeof localStorage === 'undefined' || !game) return;
    var copy = JSON.parse(JSON.stringify(game, function (k, v) { return k === 'rng' ? undefined : v; }));
    // Guarda a posição exata do RNG para a sequência continuar de onde parou.
    if (game.rng && game.rng.getState) copy.rngState = game.rng.getState();
    localStorage.setItem(SAVE_KEY, JSON.stringify(copy));
  } catch (e) { /* save é opcional */ }
}

function loadGame() {
  try {
    if (typeof localStorage === 'undefined') return null;
    var raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    var g = JSON.parse(raw);
    if (!g || typeof g.round !== 'number' || g.round < 1 || g.round > TOTAL_ROUNDS + 1) return null;
    g.rng = mulberry32(g.seed || 1);
    if (typeof g.rngState === 'number' && g.rng.setState) g.rng.setState(g.rngState);
    delete g.rngState;
    g.qty = g.qty || {}; g.expanded = g.expanded || {}; g.msg = g.msg || {};
    return g;
  } catch (e) { return null; }
}

function render() {
  if (typeof document === 'undefined' || !game) return;
  var roundShown = Math.min(game.round, TOTAL_ROUNDS);
  document.getElementById('hudRound').textContent = game.over ? 'Fim' : roundShown + ' / ' + TOTAL_ROUNDS;
  document.getElementById('hudCash').textContent = fmt(game.cash);
  // Patrimônio total SEMPRE visível: no solo, esconder de si mesmo não faz
  // sentido — o Segredo esconde a ação dos robôs, não a sua carteira.
  document.getElementById('hudTotal').textContent = fmt(totalAssets(game));
  var hints = revealedHintCount(game.round);
  document.getElementById('hudHints').textContent = hints + ' / 5';
  var next = game.round >= 20 ? 'Regras completas reveladas!' :
    game.round >= 15 ? 'Próxima pista: rodada 20 (regra completa)' :
    game.round >= 10 ? 'Próxima pista: rodada 15' :
    game.round >= 5 ? 'Próxima pista: rodada 10' : 'Próxima pista: rodada 5';
  document.getElementById('revealNext').textContent = next;

  // Segredo
  var sel = document.getElementById('secretSelect');
  sel.innerHTML = STOCKS.map(function (st) {
    return '<option value="' + st.id + '"' + (game.secret && game.secret.ticker === st.id ? ' selected' : '') + '>' + st.id + ' — ' + esc(st.name) + '</option>';
  }).join('');
  var sBtn = document.getElementById('secretBtn');
  var sStatus = document.getElementById('secretStatus');
  if (game.secret) {
    sBtn.disabled = true; sel.disabled = true;
    sStatus.textContent = '🕵️ Segredo ativo em ' + game.secret.ticker + ' — ' + game.secret.roundsLeft + ' rodada(s) restante(s).';
  } else if (game.secretUsed) {
    sBtn.disabled = true; sel.disabled = true;
    sStatus.textContent = 'Segredo já usado nesta partida.';
  } else {
    sBtn.disabled = game.over; sel.disabled = game.over;
    sStatus.textContent = 'Segredo disponível.';
  }

  // Terminal
  var grid = document.getElementById('stocksGrid');
  grid.innerHTML = STOCKS.map(function (st) {
    var hidden = isHidden(game, st.id);
    var price = game.prices[st.id];
    var change = game.lastChanges[st.id];
    // Sob Segredo a variação também fica oculta: ela revelaria o preço.
    var changeHtml = hidden ? '<span class="stock-change">—</span>'
      : change == null ? '<span class="stock-change">—</span>'
      : '<span class="stock-change ' + (change >= 0 ? 'up' : 'down') + '">' + fmtPct(change) + '</span>';
    var hist = game.history[st.id].map(function (h) { return h.price; });
    var shownHints = st.hints.slice(0, hints).map(function (h, i) {
      return '<li' + (i === 4 ? ' class="full"' : '') + '>' + esc(h) + '</li>';
    }).join('');
    var historyRows = '';
    // Sob Segredo o histórico NÃO é montado: ele mostraria os preços exatos.
    if (game.expanded[st.id] && !hidden) {
      var rows = game.history[st.id].slice(-8).reverse().map(function (h) {
        var prev = null;
        var idx = game.history[st.id].indexOf(h);
        if (idx > 0) prev = game.history[st.id][idx - 1].price;
        var ch = prev == null ? '—' : fmtPct((h.price - prev) / prev);
        return '<tr><td>Rodada ' + h.round + '</td><td>' + fmt(h.price) + '</td><td>' + ch + '</td><td>' + h.volume + '</td></tr>';
      }).join('');
      historyRows = '<table class="history"><thead><tr><th>Rodada</th><th>Preço</th><th>Var.</th><th>Volume</th></tr></thead><tbody>' + rows + '</tbody></table>';
    }
    var value = game.holdings[st.id] * price;
    return '<article class="stock' + (hidden ? ' hidden-stock' : '') + '" style="--stock-color:' + st.color + '">' +
      '<div class="stock-head"><span class="stock-name">' + st.icon + ' ' + st.id + ' <small>' + esc(st.name) + '</small></span>' + changeHtml + '</div>' +
      '<div class="stock-price">' + (hidden ? '<span class="hidden-value">R$ ???.???</span>' : fmt(price)) + '</div>' +
      '<div class="stock-meta"><span>Volume: <strong>' + (hidden ? '???' : game.lastVolumes[st.id]) + '</strong></span> • ' +
      '<span>Você tem: <strong>' + (hidden ? '???' : game.holdings[st.id] + ' × (' + fmt(value) + ')') + '</strong></span></div>' +
      (hidden ? '<p class="trade-msg">🕵️ Sob Segredo — preço, volume e posição ocultos. Você pode negociar às cegas, mas o botão Máx fica desligado (ele revelaria o preço).</p>'
        : sparklineSVG(hist, st.color)) +
      (hidden
        ? '<button class="chart-toggle" type="button" disabled>🕵️ Histórico oculto pelo Segredo</button>'
        : '<button class="chart-toggle" type="button" data-history="' + st.id + '">' +
          (game.expanded[st.id] ? '▾ Esconder histórico' : '▸ Ver gráfico e histórico') + '</button>') +
      historyRows +
      '<details class="hints"><summary>🔍 Pistas da regra (' + hints + '/5)</summary><ul>' + shownHints + '</ul></details>' +
      '<div class="trade-row">' +
        '<input type="number" min="1" step="1" value="' + (game.qty[st.id] || 1) + '" data-qty="' + st.id + '" aria-label="Quantidade de ' + st.id + '"' + (game.over ? ' disabled' : '') + '>' +
        '<button class="btn btn-buy" type="button" data-buy="' + st.id + '"' + (game.over ? ' disabled' : '') + '>Comprar</button>' +
        '<button class="btn btn-sell" type="button" data-sell="' + st.id + '"' + (game.over ? ' disabled' : '') + '>Vender</button>' +
        '<button class="max-btn" type="button" data-max="' + st.id + '"' + (hidden || game.over ? ' disabled' : '') + '>Máx</button>' +
      '</div>' +
      '<p class="trade-msg">' + esc(game.msg[st.id] || '') + '</p>' +
    '</article>';
  }).join('');

  document.getElementById('endRoundBtn').disabled = game.over;
  document.getElementById('endRoundBtn').textContent = game.over ? 'Partida encerrada' : (game.round >= TOTAL_ROUNDS ? 'Encerrar rodada 24 → ver resultado' : 'Encerrar rodada ' + game.round + ' →');

  // Carteira
  var rows = STOCKS.map(function (st) {
    var hidden = isHidden(game, st.id);
    var v = game.holdings[st.id] * game.prices[st.id];
    return '<tr><td>' + st.id + '</td><td>' + (hidden ? '???' : game.holdings[st.id]) + '</td><td>' + (hidden ? '???' : fmt(game.prices[st.id])) + '</td><td>' + (hidden ? '???' : fmt(v)) + '</td></tr>';
  }).join('');
  document.getElementById('portfolio').innerHTML =
    '<table class="portfolio"><thead><tr><th>Ação</th><th>Qtd.</th><th>Preço</th><th>Valor</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<p class="portfolio-total">Caixa: <strong>' + fmt(game.cash) + '</strong><br>Patrimônio total: <strong>' +
    fmt(totalAssets(game)) + '</strong></p>';

  // Robôs
  document.getElementById('aiFeed').innerHTML = game.aiFeed.map(function (f) {
    return '<li><span class="round-tag">R' + f.round + '</span> — ' + esc(f.text) + '</li>';
  }).join('');

  if (game.over) showEnd();
}

function showEnd() {
  var total = totalAssets(game);
  var tier = tierFor(total);
  var roi = ((total - START_CASH) / START_CASH * 100);
  if (!game._recordSaved) {
    game._recordSaved = true;
    if (typeof window !== 'undefined' && window.DiaboRecords) {
      window.DiaboRecords.save('mystery-stock-market', { won: tier.win, best: total, label: fmt(total) });
    }
  }
  document.getElementById('endTier').textContent = (tier.win ? '🏆 ' : '💸 ') + tier.name;
  document.getElementById('endTotal').textContent = fmt(total);
  var best = STOCKS.slice().sort(function (a, b) { return game.prices[b.id] - game.prices[a.id]; })[0];
  document.getElementById('endStats').textContent =
    'Você começou com ' + fmt(START_CASH) + ' e terminou com ' + fmt(total) +
    ' (' + (roi >= 0 ? '+' : '') + roi.toFixed(0).replace('.', ',') + '%). ' +
    'Pontuação: ' + Math.round(total / 1000) + ' pts. Maior preço final: ' + best.id + ' (' + fmt(game.prices[best.id]) + ').';
  document.getElementById('endModal').classList.remove('hidden');
}

function newGame() {
  if (game && !game.over && !confirm('Começar uma nova partida? A partida atual será apagada (o save também).')) return;
  game = createGame();
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(SAVE_KEY); } catch (e) {}
  document.getElementById('endModal').classList.add('hidden');
  render();
}

function init() {
  game = loadGame() || createGame();
  document.getElementById('howtoBtn').addEventListener('click', function () {
    document.getElementById('howtoModal').classList.remove('hidden');
  });
  document.getElementById('howtoClose').addEventListener('click', function () {
    document.getElementById('howtoModal').classList.add('hidden');
  });
  document.getElementById('howtoOk').addEventListener('click', function () {
    document.getElementById('howtoModal').classList.add('hidden');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      document.getElementById('howtoModal').classList.add('hidden');
      document.getElementById('endModal').classList.add('hidden');
    }
  });
  document.getElementById('newGameBtn').addEventListener('click', newGame);
  document.getElementById('playAgainBtn').addEventListener('click', newGame);
  document.getElementById('endRoundBtn').addEventListener('click', function () {
    var r = endRound(game);
    if (r.ok) { saveGame(); render(); }
  });
  document.getElementById('secretBtn').addEventListener('click', function () {
    var id = document.getElementById('secretSelect').value;
    var r = useSecret(game, id);
    if (!r.ok) { alert(r.error); return; }
    saveGame(); render();
  });
  document.getElementById('stocksGrid').addEventListener('click', function (ev) {
    var t = ev.target;
    var buyId = t.getAttribute && t.getAttribute('data-buy');
    var sellId = t.getAttribute && t.getAttribute('data-sell');
    var maxId = t.getAttribute && t.getAttribute('data-max');
    var histId = t.getAttribute && t.getAttribute('data-history');
    if (histId) { game.expanded[histId] = !game.expanded[histId]; render(); return; }
    if (maxId) {
      game.qty[maxId] = Math.max(1, Math.floor(game.cash / game.prices[maxId]));
      render(); return;
    }
    var id = buyId || sellId;
    if (!id) return;
    var qty = game.qty[id] || 1;
    var r = buyId ? buy(game, id, qty) : sell(game, id, qty);
    if (r.ok) {
      // Sob Segredo não mostramos custo/ganho: o valor revelaria o preço.
      var blind = isHidden(game, id);
      game.msg[id] = buyId
        ? (blind ? '✓ Comprou ' + qty + ' × ' + id + ' às cegas (preço oculto).' : '✓ Comprou ' + qty + ' × ' + id + ' por ' + fmt(r.cost) + '.')
        : (blind ? '✓ Vendeu ' + qty + ' × ' + id + ' às cegas (preço oculto).' : '✓ Vendeu ' + qty + ' × ' + id + ' por ' + fmt(r.gain) + '.');
    } else {
      game.msg[id] = '✕ ' + r.error;
    }
    saveGame(); render();
  });
  document.getElementById('stocksGrid').addEventListener('input', function (ev) {
    var t = ev.target;
    var qid = t.getAttribute && t.getAttribute('data-qty');
    if (qid) game.qty[qid] = Math.max(1, Math.floor(Number(t.value) || 1));
  });
  render();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    STOCKS: STOCKS, TIERS: TIERS, START_CASH: START_CASH, START_PRICE: START_PRICE,
    MIN_PRICE: MIN_PRICE, TOTAL_ROUNDS: TOTAL_ROUNDS,
    mulberry32: mulberry32, clampPrice: clampPrice, computeMultiplier: computeMultiplier,
    generateVolumes: generateVolumes, createGame: createGame, isHidden: isHidden,
    totalAssets: totalAssets, revealedHintCount: revealedHintCount, tierFor: tierFor,
    buy: buy, sell: sell, useSecret: useSecret, endRound: endRound
  };
}
