'use strict';
/* ============================================================
   Poker da Memória — vanilla JS, sem build
   Regras: 16 cartas, 20 s de memorização, 3 comunitárias,
   escolher 2 em 60 s, melhor mão de 5 cartas vence a rodada.
   Melhor de N rodadas; empate vai para morte súbita.
   ============================================================ */

const SUITS = ['♠', '♥', '♦', '♣'];
const RED_SUITS = new Set(['♥', '♦']);
const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const POSITIONS = 'ABCDEFGHIJKLMNOP'.split('');

const HAND_NAMES = {
  9: 'Straight Flush', 8: 'Quadra', 7: 'Full House', 6: 'Flush',
  5: 'Straight', 4: 'Trinca', 3: 'Dois Pares', 2: 'Par', 1: 'Carta Alta'
};

function rankLabel(r) { return RANK_LABEL[r] || String(r); }
function cardLabel(c) { return rankLabel(c.rank) + c.suit; }
function makeDeck() {
  const d = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) d.push({ rank: r, suit: s });
  return d;
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- Avaliador de pôquer (5 cartas) ---------- */
function evaluateHand(cards) {
  if (!cards || cards.length !== 5) return null;
  const ranks = cards.map(c => c.rank).sort((a, b) => b - a);
  const flush = cards.every(c => c.suit === cards[0].suit);
  const counts = {};
  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;
  // grupos: [quantidade, rank] ordenados por quantidade, depois rank
  const groups = Object.entries(counts)
    .map(([r, n]) => [n, Number(r)])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const distinct = [...new Set(ranks)].sort((a, b) => b - a);
  let straightHigh = 0;
  if (distinct.length === 5) {
    if (distinct[0] - distinct[4] === 4) straightHigh = distinct[0];
    // A-2-3-4-5 (sequência baixa)
    else if (distinct[0] === 14 && distinct[1] === 5 && distinct[4] === 2) straightHigh = 5;
  }
  const isStraight = straightHigh > 0;
  const kickers = (exclude) => ranks.filter(r => !exclude.includes(r));

  if (isStraight && flush) {
    return { rank: 9, name: straightHigh === 14 ? 'Royal Flush' : 'Straight Flush', tiebreak: [straightHigh], royal: straightHigh === 14 };
  }
  if (groups[0][0] === 4) {
    return { rank: 8, name: 'Quadra', tiebreak: [groups[0][1], kickers([groups[0][1]])[0]] };
  }
  if (groups[0][0] === 3 && groups[1] && groups[1][0] === 2) {
    return { rank: 7, name: 'Full House', tiebreak: [groups[0][1], groups[1][1]] };
  }
  if (flush) return { rank: 6, name: 'Flush', tiebreak: ranks.slice() };
  if (isStraight) return { rank: 5, name: 'Straight', tiebreak: [straightHigh] };
  if (groups[0][0] === 3) {
    return { rank: 4, name: 'Trinca', tiebreak: [groups[0][1], ...kickers([groups[0][1]])] };
  }
  if (groups[0][0] === 2 && groups[1] && groups[1][0] === 2) {
    const pairs = [groups[0][1], groups[1][1]].sort((a, b) => b - a);
    return { rank: 3, name: 'Dois Pares', tiebreak: [...pairs, kickers(pairs)[0]] };
  }
  if (groups[0][0] === 2) {
    return { rank: 2, name: 'Par', tiebreak: [groups[0][1], ...kickers([groups[0][1]])] };
  }
  return { rank: 1, name: 'Carta Alta', tiebreak: ranks.slice() };
}

/* Retorna 1 se a > b, -1 se a < b, 0 se empatadas. */
function compareHands(a, b) {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  if (a.rank !== b.rank) return a.rank > b.rank ? 1 : -1;
  const n = Math.max(a.tiebreak.length, b.tiebreak.length);
  for (let i = 0; i < n; i++) {
    const x = a.tiebreak[i] || 0, y = b.tiebreak[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/* ---------- Pontuação do modo "Jogar local" ---------- */
// Desempate do modo local: mão de pôquer e kickers, como no programa.
// Mãos idênticas empatam de verdade e dividem os pontos — não há
// desempate por "carta menor": no mesmo tabuleiro e com as mesmas
// comunitárias, mãos empatadas sempre têm as mesmas cartas, então a
// menor carta escolhida nunca desempataria nada.
function comparePartyHands(a, b) {
  return compareHands(a.ev, b.ev);
}
const DEFAULT_SCORING = { first: 5, second: 3, third: 2, fourth: 1, middle: 0, last: -1 };
// Pontos da tabela por colocação, sem o ajuste de último lugar.
function tablePointsForPlace(place, scoring) {
  const s = Object.assign({}, DEFAULT_SCORING, scoring || {});
  if (place === 1) return s.first;
  if (place === 2) return s.second;
  if (place === 3) return s.third;
  if (place === 4) return s.fourth;
  return s.middle;
}
// Pontos de quem termina SOZINHO numa colocação. O valor de último
// lugar só vale para quem fica sozinho em último; num empate, a média
// usa os valores da tabela (ver scorePartyRound).
function pointsForPlace(place, total, scoring) {
  const s = Object.assign({}, DEFAULT_SCORING, scoring || {});
  if (place === total && total > 1) return s.last;
  return tablePointsForPlace(place, s);
}
// entries: [{ ev, picks, board, hasPick? }] — hasPick falso = não escolheu.
// Retorna, na mesma ordem de entrada, { place, points } por jogador.
// Empate divide a média dos pontos DA TABELA das colocações empatadas;
// o próximo jogador fica na colocação seguinte (ex.: 2 empatam em 1º →
// 4 pts cada, o próximo é 3º). O valor de último lugar (−1) só vale
// para quem fica SOZINHO em último — num empate que inclua as últimas
// colocações, a média usa a tabela (ex.: 2 empatam em 3º em 4 jogadores
// → (2+1)/2 = 1,5 cada). Quem não escolheu fica em último (colocação =
// nº de jogadores) e leva os pontos de último lugar.
function scorePartyRound(entries, scoring) {
  const s = Object.assign({}, DEFAULT_SCORING, scoring || {});
  const total = entries.length;
  const out = entries.map((e, i) => ({
    ...e, _idx: i,
    hasPick: !!(e.picks && e.picks.length === 2 && e.ev),
  }));
  const result = new Array(total);
  const valid = out.filter(e => e.hasPick).sort((a, b) => comparePartyHands(b, a));
  const noPick = out.filter(e => !e.hasPick);
  let place = 1;
  for (let i = 0; i < valid.length;) {
    let j = i + 1;
    while (j < valid.length && comparePartyHands(valid[i], valid[j]) === 0) j++;
    const group = valid.slice(i, j);
    let points;
    if (group.length === 1) {
      // Sozinho na colocação: vale o ajuste de último lugar.
      points = pointsForPlace(place, total, s);
    } else {
      // Empate: média dos valores da TABELA — o −1 de último lugar
      // não entra na média.
      let sum = 0;
      for (let p = place; p < place + group.length; p++) sum += tablePointsForPlace(p, s);
      points = sum / group.length;
    }
    group.forEach(e => { result[e._idx] = { ...e, place, points }; });
    place += group.length;
    i = j;
  }
  // Quem não escolheu fica em último: a colocação é o nº de jogadores.
  const lastPlace = total;
  noPick.forEach(e => { result[e._idx] = { ...e, place: lastPlace, points: s.last }; });
  return result;
}

function bestPick(board, community) {
  let best = null;
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      const ev = evaluateHand([...community, board[i], board[j]]);
      if (!best || compareHands(ev, best.ev) > 0) best = { picks: [i, j], ev };
    }
  }
  return best;
}

/* Robô com memória imperfeita: ~70% a melhor escolha, resto plausível/aleatório. */
function botPick(board, community) {
  const best = bestPick(board, community);
  const roll = Math.random();
  if (roll < 0.70) return best.picks.slice();
  // 15%: uma das 5 melhores combinações; 15%: aleatória
  const scored = [];
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      scored.push({ picks: [i, j], ev: evaluateHand([...community, board[i], board[j]]) });
    }
  }
  scored.sort((a, b) => compareHands(b.ev, a.ev));
  if (roll < 0.85) return scored[Math.floor(Math.random() * Math.min(5, scored.length))].picks.slice();
  return scored[Math.floor(Math.random() * scored.length)].picks.slice();
}

function soloPoints(ev) {
  if (!ev) return 0;
  return ev.royal ? 10 : ev.rank; // Royal vale 10; demais valem o nível da mão (1–9)
}

/* Código da sala: 4 dígitos, só números, zeros à esquerda permitidos.
   Sempre tratado como string — nunca converter para número, senão "0427"
   viraria "427" e o código perderia o zero. */
function genCode() {
  let c = '';
  for (let i = 0; i < 4; i++) c += String(Math.floor(Math.random() * 10));
  return c;
}
function isValidRoomCode(code) {
  return typeof code === 'string' && /^[0-9]{4}$/.test(code);
}

// Escolha válida recebida de outro aparelho: exatamente 2 índices
// distintos, inteiros, de 0 a 15 (as 16 posições do tabuleiro).
// Qualquer outra coisa é tratada como "não escolheu".
function validPicks(p) {
  return Array.isArray(p) && p.length === 2
    && Number.isInteger(p[0]) && Number.isInteger(p[1])
    && p[0] >= 0 && p[0] < 16 && p[1] >= 0 && p[1] < 16
    && p[0] !== p[1];
}

// Exporta o avaliador para testes em Node (no navegador, module não existe).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { evaluateHand, compareHands, bestPick, botPick, makeDeck, shuffle, soloPoints, comparePartyHands, tablePointsForPlace, pointsForPlace, scorePartyRound, DEFAULT_SCORING, genCode, isValidRoomCode, validPicks };
}

/* ============================================================
   Interface / fluxo do jogo (só no navegador)
   ============================================================ */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const MEMORIZE_SECONDS = 20;
  const PICK_SECONDS = 60;
  const ILLUSTRATED_DECKS = new Set(['teatro-de-papel', 'risografia-pop', 'art-deco', 'porcelana-pintada']);
  const SUIT_FILES = { '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs' };

  const G = {
    mode: 'local', players: [], round: 1, totalRounds: 5, suddenDeath: false,
    deckStyle: 'classic',
    board: [], community: [], phase: 'setup', pickerIndex: 0,
    currentPicks: [], picks: [[], []], timerId: null, timerEnd: 0, timerTotal: 1,
    history: [], matchOver: false,
    // online
    peer: null, conn: null, isHost: false, onlineReady: false, roomCode: '',
    otherReady: false, iAmReady: false, onlinePicks: {}, pickSent: false,
    revealedRound: 0, // rodada já revelada (ignora 'reveal' duplicado)
    ignoreConnClose: false, // true enquanto a conexão é fechada de propósito
    hostLeft: false, // true quando o anfitrião (online) desconectou
    returningToHub: false, // true quando já agendou a volta ao hub
    // jogar local (party)
    party: null, // { role, code, myId, myName, hostPlays, memorizeSeconds, pickSeconds, scoring, guests:[{id,name,conn?}], pickedBy:{}, hostPickDone:false }
    partyConns: {}, // id -> PeerJS connection (só no anfitrião)
  };
  function partyConfig() {
    return G.party ? { memorizeSeconds: G.party.memorizeSeconds, pickSeconds: G.party.pickSeconds, scoring: G.party.scoring } : { memorizeSeconds: MEMORIZE_SECONDS, pickSeconds: PICK_SECONDS, scoring: Object.assign({}, DEFAULT_SCORING) };
  }
  function isParty() { return G.mode === 'party'; }
  function partyPlayers() { return G.players; } // [{id,name,score,isHost}]
  function myPartyId() { return G.party ? G.party.myId : null; }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), 3500);
  }
  function showScreen(name) {
    $('screen-setup').classList.toggle('hidden', name !== 'setup');
    $('screen-game').classList.toggle('hidden', name !== 'game');
    $('screen-hide').classList.toggle('hidden', name !== 'hide');
    $('screen-wait').classList.toggle('hidden', name !== 'wait');
  }
  function clearTimer() { if (G.timerId) { clearInterval(G.timerId); G.timerId = null; } }
  function startTimer(seconds, onTimeout) {
    startTimerUntil(Date.now() + seconds * 1000, seconds, onTimeout);
  }
  // Timer a partir de um prazo absoluto (ms desde epoch): anfitrião e
  // convidado contam o mesmo fim, em vez de cada um contar a partir do
  // momento em que a mensagem chegou.
  function startTimerUntil(endMs, totalSeconds, onTimeout) {
    clearTimer();
    // O timer volta a aparecer: ele é escondido na revelação (ver revealRound).
    $('timer-bar').classList.remove('hidden');
    G.timerTotal = totalSeconds; G.timerEnd = endMs;
    const bar = $('timer-bar');
    const tick = () => {
      const left = Math.max(0, Math.ceil((G.timerEnd - Date.now()) / 1000));
      $('timer-text').textContent = left;
      $('timer-fill').style.width = Math.max(0, (left / G.timerTotal) * 100) + '%';
      bar.classList.toggle('low', left <= 5);
      if (left <= 0) { clearTimer(); onTimeout(); }
    };
    tick();
    G.timerId = setInterval(tick, 250);
  }

  /* ---------- Render ---------- */
  function normalizeDeckStyle(style) {
    return ILLUSTRATED_DECKS.has(style) ? style : 'classic';
  }
  function deckImage(style, file) {
    return `assets/decks/${style}/${file}.webp`;
  }
  function addCardArtwork(element, file) {
    if (G.deckStyle === 'classic') return;
    element.classList.add('illustrated');
    const image = new Image();
    image.className = 'card-artwork';
    image.alt = '';
    image.hidden = true;
    image.addEventListener('load', () => { image.hidden = false; }, { once: true });
    image.src = deckImage(G.deckStyle, file);
    element.appendChild(image);
  }
  function renderCardFace(element, card) {
    if (RED_SUITS.has(card.suit)) element.classList.add('red');
    element.innerHTML = `<span class="rank">${rankLabel(card.rank)}</span><span class="suit">${card.suit}</span>`;
    addCardArtwork(element, `${SUIT_FILES[card.suit]}-${card.rank}`);
  }
  function cardEl(c, small) {
    const d = document.createElement('div');
    d.className = 'playing-card' + (small ? ' small' : '');
    renderCardFace(d, c);
    return d;
  }
  function renderCommunity(show) {
    const box = $('community'); box.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      if (show && G.community[i]) box.appendChild(cardEl(G.community[i]));
      else { const s = document.createElement('div'); s.className = 'card-slot empty'; s.textContent = '?'; box.appendChild(s); }
    }
    $('community-hint').textContent = show
      ? 'Monte sua mão com estas 3 cartas + 2 do tabuleiro.'
      : 'As cartas comunitárias aparecem depois da memorização.';
  }
  function renderBoard(faceUp, revealPicks) {
    const box = $('board'); box.innerHTML = '';
    $('board-title').textContent = faceUp ? 'Tabuleiro — memorize!'
      : revealPicks ? 'Tabuleiro revelado' : 'Tabuleiro — escolha 2 cartas de memória';
    // Convidado do modo local: nunca recebe as cartas — só as letras A–P.
    const isGuestGrid = isParty() && G.party && G.party.role === 'guest';
    const slots = isGuestGrid ? POSITIONS.map(() => null) : G.board;
    slots.forEach((c, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'slot';
      const pickedHere = revealPicks
        ? [0, 1].filter(p => (G.picks[p] || []).includes(i)) : [];
      if ((faceUp || revealPicks) && c) {
        b.classList.add('face-up');
        renderCardFace(b, c);
        const position = document.createElement('span');
        position.className = 'pos';
        position.textContent = POSITIONS[i];
        b.appendChild(position);
        b.disabled = true;
        if (pickedHere.length) {
          b.classList.add('picked-by');
          const tag = document.createElement('span'); tag.className = 'pick-tag';
          tag.textContent = pickedHere.map(p => 'J' + (p + 1)).join(' • ');
          b.appendChild(tag);
        }
      } else {
        b.classList.add('face-down');
        b.innerHTML = `<span class="pos">${POSITIONS[i]}</span><span class="back">virada</span>`;
        addCardArtwork(b, 'back');
        if (G.currentPicks.includes(i)) b.classList.add('selected');
        if (G.phase === 'pick' && !G.matchOver) {
          b.addEventListener('click', () => togglePick(i));
        } else b.disabled = true;
      }
      box.appendChild(b);
    });
  }
  function updateScoreboard() {
    if (isParty()) { renderLeaderboard(); return; }
    const p1 = G.players[0] || { name: 'Jogador 1', score: 0 };
    const p2 = G.players[1] || { name: '—', score: 0 };
    $('score-p1').querySelector('.sname').textContent = p1.name;
    $('score-p1').querySelector('.snum').textContent = p1.score;
    // No solo só há um placar (pontos); esconde o segundo.
    $('score-p2').style.visibility = G.mode === 'solo' ? 'hidden' : 'visible';
    $('score-p2').querySelector('.sname').textContent = p2.name;
    $('score-p2').querySelector('.snum').textContent = p2.score;
    $('round-label').textContent = G.suddenDeath
      ? `Morte súbita — rodada ${G.round}`
      : `Rodada ${G.round} de ${G.totalRounds}`;
  }
  function setPhase(text) { $('phase-label').textContent = text; }
  function partySetPhase(text) {
    $('phase-label').textContent = text;
    const pp = $('party-phase'); if (pp) pp.textContent = text;
    const rl = $('party-round-label'); if (rl) rl.textContent = G.suddenDeath ? `Morte súbita — rodada ${G.round}` : `Rodada ${G.round} de ${G.totalRounds}`;
  }
  function renderLeaderboard() {
    if (!isParty()) return;
    $('scoreboard').classList.add('hidden');
    $('party-leaderboard').classList.remove('hidden');
    const ul = $('leaderboard-list'); ul.innerHTML = '';
    const sorted = G.players.slice().sort((a, b) => b.score - a.score);
    sorted.forEach((p, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<strong>${i + 1}º</strong> ${escapeHtml(p.name)} — <span class="pts">${fmtPts(p.score)} pts</span>${p.isHost ? ' (anfitrião)' : ''}`;
      ul.appendChild(li);
    });
    if (!sorted.length) ul.innerHTML = '<li class="hint">Nenhum jogador ainda.</li>';
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function renderRoleBanner() {
    const b = $('role-banner');
    if (!isParty()) { b.classList.add('hidden'); return; }
    b.classList.remove('hidden');
    if (G.party && G.party.role === 'host') { b.textContent = '📺 TELA PRINCIPAL — todos memorizam aqui'; b.classList.remove('guest'); }
    else { b.textContent = '📱 SEU CONTROLE — você não vê o tabuleiro'; b.classList.add('guest'); }
  }
  function renderPickStatus() {
    const card = $('pick-status-card');
    if (!isParty() || (G.phase !== 'pick' && G.phase !== 'pick-wait')) { card.hidden = true; return; }
    card.hidden = false;
    const ul = $('pick-status-list'); ul.innerHTML = '';
    G.players.forEach(p => {
      const done = G.party && G.party.pickedBy && G.party.pickedBy[p.id];
      const li = document.createElement('li');
      li.textContent = `${done ? '✅' : '⏳'} ${p.name} — ${done ? 'escolheu' : 'escolhendo…'}`;
      ul.appendChild(li);
    });
  }
  function addHistory(text) {
    const ul = $('history');
    if (ul.querySelector('.hint')) ul.innerHTML = '';
    const li = document.createElement('li'); li.textContent = text;
    ul.prepend(li);
  }

  /* ---------- Fluxo ---------- */
  function dealRound(sendToPeer) {
    const deck = shuffle(makeDeck());
    G.board = deck.slice(0, 16);
    G.community = deck.slice(16, 19);
    G.picks = [[], []]; G.currentPicks = []; G.onlinePicks = {}; G.pickSent = false;
    G.iAmReady = false; G.otherReady = false; G.revealedRound = 0;
    $('reveal').classList.add('hidden');
    $('btn-next-round').classList.add('hidden');
    $('btn-new-game').classList.add('hidden');
    $('btn-confirm-pick').classList.add('hidden');
    $('btn-ready').classList.remove('hidden');
    updateScoreboard();
    renderCommunity(false);
    renderBoard(true, false);
    G.phase = 'memorize';
    setPhase(G.mode === 'solo' ? 'Memorize as 16 cartas!' : 'Memorizem as 16 cartas!');
    showScreen('game');
    startTimer(MEMORIZE_SECONDS, () => endMemorize());
    if (sendToPeer) sendPeer({
      type: 'start-round', board: G.board, community: G.community,
      round: G.round, totalRounds: G.totalRounds,
      memorizeDeadline: G.timerEnd, // convidado conta o mesmo fim
      deckStyle: G.deckStyle,
      names: G.players.map(p => p.name),
      scores: G.players.map(p => p.score),
    });
  }

  function endMemorize() {
    if (G.phase !== 'memorize') return;
    if (isParty()) { partyEndMemorize(); return; }
    clearTimer();
    renderCommunity(true);
    renderBoard(false, false);
    if (G.mode === 'online') {
      // No online, a escolha só começa quando os dois estiverem prontos
      // ou quando o anfitrião liberar. O fim do tempo conta como "pronto".
      G.phase = 'memorize-done';
      G.iAmReady = true;
      setPhase('Aguardando o outro jogador memorizar…');
      $('btn-ready').classList.add('hidden');
      sendPeer({ type: 'ready' });
      maybeStartPickOnline();
      return;
    }
    beginPickFlow();
  }

  function beginPickFlow() {
    if (G.mode === 'local') { showInterstitial(0); return; }
    startPickFor(0);
  }

  function showInterstitial(playerIdx) {
    G.phase = 'hide';
    G.pickerIndex = playerIdx;
    $('hide-title').textContent = `Vez de ${G.players[playerIdx].name}`;
    $('hide-text').textContent = playerIdx === 0
      ? 'Passe o aparelho para o Jogador 1. O outro jogador não deve olhar.'
      : `${G.players[0].name} já escolheu. Passe o aparelho para ${G.players[playerIdx].name} sem mostrar a tela.`;
    showScreen('hide');
  }

  function startPickFor(playerIdx, deadlineMs) {
    G.phase = 'pick';
    G.pickerIndex = playerIdx;
    G.currentPicks = [];
    showScreen('game');
    renderBoard(false, false);
    renderCommunity(true);
    $('btn-ready').classList.add('hidden');
    $('btn-confirm-pick').classList.remove('hidden');
    $('btn-confirm-pick').disabled = true;
    const who = G.mode === 'solo' ? 'Sua vez' : `Vez de ${G.players[playerIdx].name}`;
    setPhase(`${who} — escolha 2 cartas em até 60 s.`);
    $('board-hint').textContent = 'Toque em 2 cartas (A–P). Toque novamente para desfazer.';
    if (deadlineMs) startTimerUntil(deadlineMs, PICK_SECONDS, () => onPickTimeout());
    else startTimer(PICK_SECONDS, () => onPickTimeout());
    if (G.mode === 'online') sendPeer({ type: 'start-pick', pickDeadline: G.timerEnd });
  }

  function togglePick(i) {
    if (G.phase !== 'pick') return;
    const k = G.currentPicks.indexOf(i);
    if (k >= 0) G.currentPicks.splice(k, 1);
    else if (G.currentPicks.length < 2) G.currentPicks.push(i);
    else { toast('Você já escolheu 2 cartas. Toque numa delas para trocar.'); return; }
    renderBoard(false, false);
    $('btn-confirm-pick').disabled = G.currentPicks.length !== 2;
  }

  function onPickTimeout() {
    if (G.phase !== 'pick') return;
    const got = G.currentPicks.length === 2 ? G.currentPicks.slice() : [];
    if (got.length < 2) toast('Tempo esgotado — escolha incompleta.');
    lockPick(got, true);
  }

  function lockPick(picks, timedOut) {
    if (!isParty()) clearTimer();
    $('btn-confirm-pick').classList.add('hidden');
    if (isParty()) { partyLockPick(picks); return; }
    if (G.mode === 'local') {
      G.picks[G.pickerIndex] = picks;
      if (G.pickerIndex === 0) { showInterstitial(1); return; }
      revealRound(); return;
    }
    if (G.mode === 'bot') {
      G.picks[0] = picks;
      setPhase('O robô está escolhendo…');
      $('board-hint').textContent = 'Aguarde o robô.';
      renderBoard(false, false);
      setTimeout(() => { G.picks[1] = botPick(G.board, G.community); revealRound(); }, 900);
      return;
    }
    if (G.mode === 'solo') { G.picks[0] = picks; revealRound(); return; }
    if (G.mode === 'online') {
      G.picks[G.isHost ? 0 : 1] = picks;
      G.onlinePicks[G.isHost ? 0 : 1] = picks;
      if (!G.pickSent) { G.pickSent = true; sendPeer({ type: 'pick', picks }); }
      setPhase('Aguardando a escolha do outro jogador…');
      renderBoard(false, false);
      if (G.isHost) maybeRevealOnline();
      // Convidado aguarda o anfitrião enviar o 'reveal'.
      return;
    }
  }

  function maybeStartPickOnline() {
    if ((G.phase === 'memorize' || G.phase === 'memorize-done') && G.iAmReady && G.otherReady) {
      clearTimer(); renderCommunity(true); renderBoard(false, false);
      startPickFor(G.isHost ? 0 : 1);
    }
  }
  function maybeRevealOnline() {
    if (!G.isHost) return;
    if (G.onlinePicks[0] !== undefined && G.onlinePicks[1] !== undefined) {
      G.picks = [G.onlinePicks[0], G.onlinePicks[1]];
      sendPeer({ type: 'reveal', picks: G.picks });
      revealRound();
    }
  }

  function handOf(playerIdx) {
    const picks = G.picks[playerIdx] || [];
    if (picks.length !== 2) return { picks, cards: null, ev: null };
    const cards = [...G.community, G.board[picks[0]], G.board[picks[1]]];
    return { picks, cards, ev: evaluateHand(cards) };
  }

  function revealRound() {
    clearTimer();
    // O timer da escolha fica congelado no valor em que a rodada foi
    // revelada (ex.: 55 s de 60 s): esconde a barra — o tempo acabou.
    $('timer-bar').classList.add('hidden');
    G.phase = 'reveal';
    renderBoard(false, true);
    renderCommunity(true);
    $('btn-ready').classList.add('hidden');
    $('btn-confirm-pick').classList.add('hidden');
    const box = $('reveal-hands'); box.innerHTML = '';
    const h0 = handOf(0);
    const h1 = G.mode === 'solo' ? null : handOf(1);
    let winner = -1; // -1 empate, 0/1 vencedor
    let banner = '';

    if (G.mode === 'solo') {
      const pts = soloPoints(h0.ev);
      G.players[0].score += pts;
      banner = h0.ev
        ? `Você fez ${h0.ev.name} — +${pts} pontos!`
        : 'Você não escolheu 2 cartas a tempo — 0 pontos nesta rodada.';
      addHistory(`Rodada ${G.round}: ${h0.ev ? h0.ev.name : 'sem escolha'} (+${pts} pts) — total ${G.players[0].score}`);
    } else {
      const cmp = h0.ev && h1.ev ? compareHands(h0.ev, h1.ev)
        : h0.ev ? 1 : h1.ev ? -1 : 0;
      if (cmp > 0) winner = 0; else if (cmp < 0) winner = 1;
      if (winner >= 0) {
        G.players[winner].score++;
        banner = `🏆 ${G.players[winner].name} venceu a rodada com ${[h0, h1][winner].ev.name}!`;
      } else {
        banner = '🤝 Empate na rodada — ninguém pontua.';
      }
      const label = (h, p) => h.ev
        ? `${h.ev.name} (${h.cards.map(cardLabel).join(' ')})`
        : 'Não escolheu 2 cartas a tempo';
      addHistory(`Rodada ${G.round}: ${G.players[0].name} ${label(h0)} × ${G.players[1].name} ${label(h1)} — ${winner >= 0 ? G.players[winner].name : 'empate'}`);
    }

    [h0, h1].forEach((h, idx) => {
      if (!h) return;
      const div = document.createElement('div');
      div.className = 'reveal-player' + (G.mode !== 'solo' && winner >= 0 && winner !== idx ? ' loser' : '');
      const title = G.mode === 'solo' ? 'Sua mão' : G.players[idx].name;
      div.innerHTML = `<h3>${title} ${G.mode !== 'solo' && winner === idx ? '🏆' : ''}</h3>` +
        (h.ev ? `<div class="hand-name">${h.ev.name}</div>` : '<div class="hand-name">Sem mão válida</div>');
      if (h.cards) {
        const row = document.createElement('div'); row.className = 'hand-cards';
        h.cards.forEach(c => row.appendChild(cardEl(c, true)));
        div.appendChild(row);
        div.insertAdjacentHTML('beforeend',
          `<div class="hint">Escolhas: ${h.picks.map(i => POSITIONS[i]).join(' e ')} (${h.picks.map(i => cardLabel(G.board[i])).join(', ')})</div>`);
      }
      box.appendChild(div);
    });

    $('winner-banner').textContent = banner;
    $('reveal').classList.remove('hidden');
    setPhase('Rodada revelada');
    $('board-hint').textContent = 'Confira as cartas escolhidas no tabuleiro acima.';
    updateScoreboard();

    // Fim de partida?
    const s0 = G.players[0].score, s1 = G.mode === 'solo' ? 0 : G.players[1].score;
    if (G.mode === 'solo') {
      if (G.round >= G.totalRounds) endMatch(`Fim de treino! Você fez ${s0} pontos em ${G.totalRounds} rodadas.`);
      else $('btn-next-round').classList.remove('hidden');
      return;
    }
    // Melhor de N: a partida está decidida assim que alguém chega à
    // maioria (3→2, 5→3, 7→4) — não há rodada morta depois disso
    // (ex.: 0–2 no melhor de 3 não pode forçar a rodada 3).
    const needed = Math.floor(G.totalRounds / 2) + 1;
    if (!G.suddenDeath && Math.max(s0, s1) >= needed) {
      endMatch(`🏆 ${G.players[s0 > s1 ? 0 : 1].name} venceu a partida por ${Math.max(s0, s1)} a ${Math.min(s0, s1)}!`);
      return;
    }
    if (G.round >= G.totalRounds && !G.suddenDeath) {
      if (s0 !== s1) endMatch(`🏆 ${G.players[s0 > s1 ? 0 : 1].name} venceu a partida por ${Math.max(s0, s1)} a ${Math.min(s0, s1)}!`);
      else {
        G.suddenDeath = true;
        $('winner-banner').textContent += ' Empate na partida — morte súbita! A próxima rodada decide.';
        $('btn-next-round').classList.remove('hidden');
        $('btn-next-round').textContent = '➜ Rodada de morte súbita';
      }
      return;
    }
    if (G.suddenDeath) {
      if (s0 !== s1) endMatch(`🏆 ${G.players[s0 > s1 ? 0 : 1].name} venceu na morte súbita por ${Math.max(s0, s1)} a ${Math.min(s0, s1)}!`);
      else { $('btn-next-round').classList.remove('hidden'); $('btn-next-round').textContent = '➜ Outra rodada de morte súbita'; }
      return;
    }
    $('btn-next-round').classList.remove('hidden');
  }

  function endMatch(text) {
    G.matchOver = true;
    $('winner-banner').textContent = text;
    setPhase('Fim de partida');
    $('btn-next-round').classList.add('hidden');
    $('btn-new-game').classList.remove('hidden');
    if (typeof window !== 'undefined' && window.DiaboRecords && G.mode !== 'party' && G.mode !== 'online') {
      var me = G.players[0];
      var won = G.mode !== 'solo' && G.players.length > 1 && me.score > G.players[1].score;
      window.DiaboRecords.save('poker-da-memoria', { won: won, best: me.score, label: me.score + ' pts' });
    }
    if (G.mode === 'online') sendPeer({ type: 'match-over', text });
  }

  function nextRound() {
    // Convidado sem anfitrião: não há próxima rodada — volta ao hub
    // em vez de esperar um anfitrião que já saiu (botão morto).
    if (G.mode === 'online' && !G.isHost && G.hostLeft) { returnToHubAfterHostLeft(); return; }
    if (G.matchOver) return;
    G.round++;
    if (isParty()) {
      if (G.party.role !== 'host') { toast('Aguarde o anfitrião iniciar a próxima rodada.'); return; }
      partyDealRound();
      return;
    }
    if (G.mode === 'online' && !G.isHost) { toast('Aguarde o anfitrião iniciar a próxima rodada.'); return; }
    dealRound(G.mode === 'online');
  }

  function startGame() {
    const mode = $('mode').value;
    const total = parseInt($('rounds').value, 10) || 5;
    const n1 = ($('name-p1').value || 'Jogador 1').trim();
    const n2 = ($('name-p2').value || 'Jogador 2').trim();
    G.mode = mode; G.totalRounds = total; G.round = 1; G.suddenDeath = false; G.matchOver = false; G.history = [];
    G.deckStyle = normalizeDeckStyle($('deck-style').value);
    $('history').innerHTML = '<li class="hint">Nenhuma rodada concluída ainda.</li>';
    $('btn-next-round').textContent = '➜ Próxima rodada';
    if (mode === 'solo') G.players = [{ name: n1, score: 0 }];
    else if (mode === 'bot') G.players = [{ name: n1, score: 0 }, { name: 'Robô 🤖', score: 0 }];
    else if (mode === 'party') {
      if (!G.party || G.party.role !== 'host') { toast('Só o anfitrião inicia a partida.'); return; }
      const cfg = partyReadConfig();
      const totalPlayers = (cfg.hostPlays ? 1 : 0) + (G.party.guests || []).length;
      if (totalPlayers < 2) { toast('Precisa de pelo menos 2 jogadores: espere alguém entrar com o código.'); return; }
      G.totalRounds = cfg.rounds; G.round = 1; G.suddenDeath = false; G.matchOver = false;
      partyDealRound();
      return;
    }
    else G.players = [{ name: n1, score: 0 }, { name: n2, score: 0 }];
    if (mode === 'online') {
      if (!G.onlineReady) { showOnlineError('Conecte-se a uma sala primeiro (crie ou entre com o código).'); return; }
      if (!G.isHost) { toast('Aguarde o anfitrião iniciar o jogo.'); return; }
      dealRound(true);
      return;
    }
    dealRound(false);
  }

  function quitToMenu() {
    clearTimer();
    G.party = null; G.partyConns = {};
    destroyPeer();
    G.isHost = false;
    G.hostLeft = false; G.returningToHub = false;
    resetRoomSetup();
    $('scoreboard').classList.remove('hidden');
    $('party-leaderboard').classList.add('hidden');
    $('role-banner').classList.add('hidden');
    $('guest-memorize').classList.add('hidden');
    $('board-section').classList.remove('hidden');
    $('pick-status-card').hidden = true;
    G.phase = 'setup';
    showScreen('setup');
  }

  /* ---------- Jogar local (party: tela principal + controles) ---------- */
  function partyParseScore(v, def) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : def; }
  function partyReadConfig() {
    const clamp = (v, lo, hi, def) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
    return {
      memorizeSeconds: clamp($('cfg-memorize').value, 5, 60, 20),
      pickSeconds: clamp($('cfg-pick').value, 15, 120, 60),
      rounds: clamp($('cfg-rounds').value, 1, 10, 5),
      hostPlays: $('cfg-host-plays').checked,
      scoring: {
        first: partyParseScore($('score-1st').value, 5),
        second: partyParseScore($('score-2nd').value, 3),
        third: partyParseScore($('score-3rd').value, 2),
        fourth: partyParseScore($('score-4th').value, 1),
        middle: partyParseScore($('score-middle').value, 0),
        last: partyParseScore($('score-last').value, -1),
      },
    };
  }
  function partyBroadcast(msg) {
    Object.values(G.partyConns || {}).forEach(c => {
      if (c && c.open) { try { c.send(msg); } catch (e) { /* conexão caiu */ } }
    });
  }
  function partyShowError(msg) {
    $('party-join-status').classList.add('hidden');
    const el = $('party-error');
    el.textContent = msg; el.classList.remove('hidden');
  }
  function renderPartyLobby() {
    updateSetupControls();
    const ul = $('party-guest-list');
    ul.innerHTML = '';
    const guests = (G.party && G.party.guests) || [];
    if (!guests.length) ul.innerHTML = '<li class="hint">Ninguém entrou ainda.</li>';
    guests.forEach(g => {
      const li = document.createElement('li');
      li.textContent = `✅ ${g.name}${g.disconnected ? ' (desconectou)' : ''}`;
      ul.appendChild(li);
    });
    if ($('btn-party-invite').disabled) return;
    $('party-status').textContent = hasEnoughPartyPlayers()
      ? 'Tudo pronto. Toque em “Começar o jogo” quando todos estiverem de olho nesta tela.'
      : 'Envie o convite e aguarde. São necessárias pelo menos duas pessoas jogando.';
  }
  function partyCreateHost(attempt) {
    if (!peerAvailable()) { partyShowError('PeerJS não carregou (sem internet ou CDN bloqueado). Use o modo no mesmo aparelho.'); return; }
    attempt = attempt || 0;
    destroyPeer(); // criar duas vezes não pode vazar o Peer anterior
    const code = genCode();
    const myName = ($('name-p1').value || 'Anfitrião').trim() || 'Anfitrião';
    const cfg = partyReadConfig();
    G.party = {
      role: 'host', code, myId: 'host', myName,
      hostPlays: cfg.hostPlays, memorizeSeconds: cfg.memorizeSeconds,
      pickSeconds: cfg.pickSeconds, scoring: cfg.scoring, guests: [], pickedBy: {},
    };
    G.roomCode = code; G.isHost = true; G.partyConns = {};
    G.players = cfg.hostPlays ? [{ id: 'host', name: myName, score: 0, isHost: true }] : [];
    $('party-room-code').textContent = '----';
    $('btn-party-invite').disabled = true;
    $('party-host-info').classList.remove('hidden');
    $('party-join-info').classList.add('hidden');
    $('party-config').classList.remove('hidden');
    $('party-error').classList.add('hidden');
    $('party-status').textContent = 'Criando sala…';
    try {
      G.peer = new Peer('memorypoker-local-' + code);
    } catch (e) { partyShowError('Não foi possível criar a sala. Verifique a internet e tente de novo.'); return; }
    G.peer.on('open', () => {
      $('party-room-code').textContent = code;
      $('btn-party-invite').disabled = false;
      renderPartyLobby();
    });
    G.peer.on('connection', (conn) => {
      conn.on('data', (msg) => partyHostOnData(conn, msg));
      conn.on('close', () => partyGuestDisconnected(conn));
      conn.on('error', () => partyGuestDisconnected(conn));
    });
    G.peer.on('error', (err) => {
      // Código já em uso (só 10.000 códigos): tenta outro, sem assustar.
      if (err && err.type === 'unavailable-id' && attempt < 3) {
        $('party-status').textContent = 'Código em uso, tentando outro…';
        partyCreateHost(attempt + 1);
        return;
      }
      partyShowError('Não foi possível criar a sala. Verifique a internet e tente novamente.');
    });
    renderPartyLobby();
  }
  function partyJoinRoom() {
    if (!peerAvailable()) { partyShowError('PeerJS não carregou (sem internet ou CDN bloqueado). Use o modo no mesmo aparelho.'); return; }
    const code = ($('party-join-code').value || '').trim();
    if (!isValidRoomCode(code)) { partyShowError('Digite um código válido de 4 dígitos.'); return; }
    destroyPeer(); // entrar duas vezes não pode vazar o Peer anterior
    const myName = ($('name-p1').value || 'Jogador').trim() || 'Jogador';
    const myId = 'g' + Math.random().toString(36).slice(2, 8);
    G.party = {
      role: 'guest', code, myId, myName,
      hostPlays: true, memorizeSeconds: MEMORIZE_SECONDS,
      pickSeconds: PICK_SECONDS, scoring: Object.assign({}, DEFAULT_SCORING),
      guests: [], pickedBy: {},
    };
    G.roomCode = code; G.isHost = false; G.mode = 'party';
    $('party-error').classList.add('hidden');
    const joinStatus = $('party-join-status');
    joinStatus.textContent = 'Conectando à sala…';
    joinStatus.classList.remove('hidden');
    try {
      G.peer = new Peer();
      G.peer.on('open', () => {
        G.conn = G.peer.connect('memorypoker-local-' + code, { reliable: true });
        G.conn.on('open', () => {
          sendPeer({ type: 'party-hello', id: myId, name: myName });
          // A tela de espera aparece quando a conexão abre — não por
          // tempo fixo, que podia não aparecer nunca.
          waitForHost(code, myName, 'party');
        });
        G.conn.on('data', (msg) => partyGuestOnData(msg));
        G.conn.on('close', () => {
          if (G.ignoreConnClose) return;
          if (G.phase !== 'setup' || !$('screen-wait').classList.contains('hidden')) {
            if (G.phase !== 'setup') { toast('O anfitrião desconectou. A sala foi encerrada.'); quitToMenu(); }
            else { showScreen('setup'); partyShowError('Não foi possível entrar na sala. Confira o código.'); }
          }
          else partyShowError('Não foi possível entrar na sala. Confira o código.');
        });
        G.conn.on('error', () => partyShowError('Erro ao entrar na sala. Confira o código ou peça ao anfitrião para recriar a sala.'));
      });
      G.peer.on('error', () => partyShowError('Não foi possível entrar. Confira os quatro dígitos e se o anfitrião criou a sala em “Juntos no mesmo local”.'));
    } catch (e) { partyShowError('Não foi possível entrar na sala. Verifique a internet e tente de novo.'); }
  }
  function partyHostOnData(conn, msg) {
    if (!msg || typeof msg !== 'object' || !G.party) return;
    if (msg.type === 'party-hello') {
      // Só entra antes de a partida começar; no meio da partida, recusa.
      if (G.phase !== 'setup') {
        try { conn.send({ type: 'party-reject', reason: 'match-started' }); } catch (e) {}
        try { conn.close(); } catch (e) {}
        return;
      }
      const id = String(msg.id || '');
      const name = String(msg.name || 'Jogador').slice(0, 20);
      if (!id) return;
      G.partyConns[id] = conn;
      if (!G.party.guests.some(g => g.id === id)) {
        G.party.guests.push({ id, name });
        G.players.push({ id, name, score: 0, isHost: false });
      }
      renderPartyLobby(); renderLeaderboard();
      partyBroadcast({
        type: 'party-lobby',
        players: G.players.map(p => ({ id: p.id, name: p.name, score: p.score, isHost: !!p.isHost })),
        config: { memorizeSeconds: G.party.memorizeSeconds, pickSeconds: G.party.pickSeconds, scoring: G.party.scoring, hostPlays: G.party.hostPlays },
      });
      return;
    }
    if (msg.type === 'party-pick') {
      const id = String(msg.id || '');
      if (!G.players.some(p => p.id === id)) return;
      // Escolha inválida (fora de 0–15, repetida ou não numérica) conta
      // como "não escolheu" — nunca quebra a revelação.
      G.party.pickedBy[id] = validPicks(msg.picks) ? msg.picks.slice() : [];
      renderPickStatus();
      partyBroadcast({ type: 'party-picked-status', pickedIds: Object.keys(G.party.pickedBy) });
      partyMaybeReveal();
      return;
    }
  }
  function partyGuestDisconnected(conn) {
    // Descobre o convidado pela conexão e marca como desconectado.
    // Na sala (antes de começar) ele sai da lista; no meio da rodada
    // continua na partida e conta como "não escolheu".
    const entry = Object.entries(G.partyConns || {}).find(([, c]) => c === conn);
    if (!entry || !G.party) return;
    const id = entry[0];
    delete G.partyConns[id];
    const g = G.party.guests.find(x => x.id === id);
    if (g) g.disconnected = true;
    if (G.phase === 'setup' || !G.round || G.phase === 'reveal') {
      G.party.guests = G.party.guests.filter(x => x.id !== id);
      G.players = G.players.filter(p => p.id !== id);
      renderPartyLobby();
    } else {
      renderPickStatus();
      toast(`${g ? g.name : 'Um jogador'} desconectou — vai contar como “não escolheu” nesta rodada.`);
    }
  }
  function partyDealRound() {
    // Só o anfitrião distribui. A configuração é lida na 1ª rodada e
    // guardada em G.party; nas próximas, usa a guardada.
    if (G.round === 1) {
      const cfg = partyReadConfig();
      G.party.memorizeSeconds = cfg.memorizeSeconds;
      G.party.pickSeconds = cfg.pickSeconds;
      G.party.scoring = cfg.scoring;
      G.party.hostPlays = cfg.hostPlays;
      G.totalRounds = cfg.rounds;
      // Reconstroi a lista de jogadores conforme "anfitrião também joga".
      const myName = ($('name-p1').value || 'Anfitrião').trim() || 'Anfitrião';
      const guests = (G.party.guests || []).map(g => ({ id: g.id, name: g.name, score: 0, isHost: false }));
      G.players = (cfg.hostPlays ? [{ id: 'host', name: myName, score: 0, isHost: true }] : []).concat(guests);
    }
    const cfg = partyConfig();
    const deck = shuffle(makeDeck());
    G.board = deck.slice(0, 16);
    G.community = deck.slice(16, 19);
    G.party.pickedBy = {}; G.currentPicks = []; G.picks = [];
    $('reveal').classList.add('hidden');
    $('btn-next-round').classList.add('hidden');
    $('btn-new-game').classList.add('hidden');
    $('btn-confirm-pick').classList.add('hidden');
    $('btn-ready').classList.remove('hidden');
    $('btn-ready').textContent = '✓ Já memorizei';
    $('guest-memorize').classList.add('hidden');
    $('board-section').classList.remove('hidden');
    $('community-section').classList.remove('hidden');
    $('pick-status-card').hidden = true;
    renderLeaderboard(); renderRoleBanner();
    renderCommunity(false); renderBoard(true, false);
    G.phase = 'memorize';
    partySetPhase('Memorize as cartas! Olhem para esta tela.');
    showScreen('game');
    const memorizeDeadline = Date.now() + cfg.memorizeSeconds * 1000;
    startTimerUntil(memorizeDeadline, cfg.memorizeSeconds, () => partyEndMemorize());
    // Convidados recebem TUDO, menos o tabuleiro (nunca veem as cartas).
    partyBroadcast({
      type: 'party-start-round', round: G.round, totalRounds: G.totalRounds,
      deckStyle: G.deckStyle,
      community: G.community, memorizeDeadline,
      players: G.players.map(p => ({ id: p.id, name: p.name, score: p.score, isHost: !!p.isHost })),
      config: cfg,
    });
  }
  function partyEndMemorize() {
    if (!isParty() || G.phase !== 'memorize') return;
    if (G.party.role !== 'host') return; // convidado aguarda o anfitrião
    clearTimer();
    partyStartPick();
  }
  function partyStartPick(pickDeadline) {
    const cfg = partyConfig();
    const isHost = G.party.role === 'host';
    const hostPlays = !!G.party.hostPlays;
    // Prazo absoluto compartilhado: todos contam o mesmo fim.
    const end = pickDeadline || (Date.now() + cfg.pickSeconds * 1000);
    renderCommunity(true);
    $('btn-ready').classList.add('hidden');
    $('guest-memorize').classList.add('hidden');
    $('board-section').classList.remove('hidden');
    G.currentPicks = [];
    if (isHost && !hostPlays) {
      // Anfitrião só monitora: não escolhe cartas.
      G.phase = 'pick-wait';
      partySetPhase('Aguardando as escolhas dos jogadores…');
      renderBoard(false, false);
      $('btn-confirm-pick').classList.add('hidden');
      renderPickStatus();
      startTimerUntil(end, cfg.pickSeconds, () => partyPickTimeout());
      partyBroadcast({ type: 'party-pick-start', community: G.community, pickDeadline: end });
      return;
    }
    G.phase = 'pick';
    renderBoard(false, false);
    $('btn-confirm-pick').classList.remove('hidden');
    $('btn-confirm-pick').disabled = true;
    partySetPhase(`Escolha 2 cartas em até ${cfg.pickSeconds} s.`);
    $('board-hint').textContent = 'Toque em 2 cartas (A–P). Toque novamente para desfazer.';
    renderPickStatus();
    if (isHost) {
      startTimerUntil(end, cfg.pickSeconds, () => partyPickTimeout());
      partyBroadcast({ type: 'party-pick-start', community: G.community, pickDeadline: end });
    } else {
      startTimerUntil(end, cfg.pickSeconds, () => partyGuestPickTimeout());
    }
  }
  function partyGuestPickTimeout() {
    if (!isParty() || G.party.role !== 'guest') return;
    if (G.phase !== 'pick') return;
    clearTimer();
    const picks = G.currentPicks.length === 2 ? G.currentPicks.slice() : [];
    if (!picks.length) toast('Tempo esgotado — você não escolheu.');
    sendPeer({ type: 'party-pick', id: G.party.myId, picks });
    G.phase = 'pick-wait';
    partySetPhase('Escolha registrada. Aguardando os outros jogadores…');
    $('btn-confirm-pick').classList.add('hidden');
    renderBoard(false, false);
  }
  function partyPickTimeout() {
    if (!isParty() || G.party.role !== 'host') return;
    if (G.phase !== 'pick' && G.phase !== 'pick-wait') return;
    clearTimer();
    // Quem não escolheu fica com [] e conta como "não escolheu".
    if (G.party.hostPlays && !G.party.pickedBy.host) {
      G.party.pickedBy.host = G.currentPicks.length === 2 ? G.currentPicks.slice() : [];
    }
    partyReveal();
  }
  function partyMaybeReveal() {
    if (!isParty() || G.party.role !== 'host') return;
    if (G.phase !== 'pick' && G.phase !== 'pick-wait') return;
    const allPicked = G.players.every(p => G.party.pickedBy[p.id] !== undefined);
    if (allPicked) { clearTimer(); partyReveal(); }
  }
  function partyLockPick(picks) {
    // Chamado a partir de lockPick() quando o modo é party.
    // NÃO para o timer: os outros jogadores ainda precisam do tempo.
    $('btn-confirm-pick').classList.add('hidden');
    if (G.party.role === 'guest') {
      sendPeer({ type: 'party-pick', id: G.party.myId, picks: picks.slice() });
      G.phase = 'pick-wait';
      partySetPhase('Escolha registrada. Aguardando os outros jogadores…');
      renderBoard(false, false);
      return;
    }
    // Anfitrião que joga
    G.party.pickedBy.host = picks.slice();
    G.phase = 'pick-wait';
    partySetPhase('Sua escolha foi registrada. Aguardando os outros…');
    renderBoard(false, false);
    renderPickStatus();
    partyBroadcast({ type: 'party-picked-status', pickedIds: Object.keys(G.party.pickedBy) });
    partyMaybeReveal();
  }
  function partyReveal() {
    if (G.party.role !== 'host') return;
    clearTimer();
    G.phase = 'reveal';
    const cfg = partyConfig();
    const entries = G.players.map(p => {
      const picks = G.party.pickedBy[p.id] || [];
      const has = picks.length === 2;
      const cards = has ? [...G.community, G.board[picks[0]], G.board[picks[1]]] : null;
      return { id: p.id, name: p.name, picks, cards, ev: has ? evaluateHand(cards) : null, board: G.board };
    });
    const scored = scorePartyRound(entries, cfg.scoring);
    scored.forEach(s => {
      const pl = G.players.find(x => x.id === s.id);
      if (pl) pl.score += s.points;
    });
    const results = scored.map(s => ({
      id: s.id, name: s.name, place: s.place, points: s.points,
      total: (G.players.find(x => x.id === s.id) || { score: 0 }).score,
      picks: s.picks, handName: s.ev ? s.ev.name : null, cards: s.cards,
      hasPick: s.hasPick,
    }));
    renderPartyReveal(results);
    partyBroadcast({
      type: 'party-reveal', results,
      round: G.round, totalRounds: G.totalRounds,
      players: G.players.map(p => ({ id: p.id, name: p.name, score: p.score, isHost: !!p.isHost })),
    });
    const byPlace = results.slice().sort((a, b) => a.place - b.place);
    addHistory(`Rodada ${G.round} (local): ` + byPlace.map(r => `${r.place}º ${r.name} (${r.handName || 'sem escolha'}, ${r.points > 0 ? '+' : ''}${fmtPts(r.points)} pts)`).join(' • '));
    if (G.round >= G.totalRounds) partyEndMatch();
    else { $('btn-next-round').classList.remove('hidden'); $('btn-next-round').textContent = '➜ Próxima rodada'; }
  }
  function fmtPts(n) { return Number.isInteger(n) ? String(n) : (Math.round(n * 100) / 100).toString(); }
  function renderPartyReveal(results) {
    clearTimer();
    // Mesmo motivo do revealRound: o timer da escolha não corre mais.
    $('timer-bar').classList.add('hidden');
    G.phase = 'reveal';
    $('btn-ready').classList.add('hidden');
    $('btn-confirm-pick').classList.add('hidden');
    $('guest-memorize').classList.add('hidden');
    $('pick-status-card').hidden = true;
    if (G.party.role === 'host') {
      $('board-section').classList.remove('hidden');
      renderBoard(true, false); // anfitrião revela o tabuleiro inteiro
    } else {
      $('board-section').classList.add('hidden'); // convidado vê só o resultado
    }
    renderCommunity(true);
    const box = $('reveal-hands'); box.innerHTML = '';
    const ordered = results.slice().sort((a, b) => a.place - b.place || b.total - a.total);
    ordered.forEach(r => {
      const div = document.createElement('div');
      div.className = 'reveal-player';
      const medal = r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : '';
      div.innerHTML = `<h3>${medal} ${r.place}º — ${escapeHtml(r.name)}</h3>` +
        (r.hasPick ? `<div class="hand-name">${escapeHtml(r.handName)}</div>` : '<div class="hand-name">Não escolheu 2 cartas a tempo</div>') +
        `<div class="hint">${r.points > 0 ? '+' : ''}${fmtPts(r.points)} pontos nesta rodada • Total: ${fmtPts(r.total)} pts</div>`;
      if (r.cards) {
        const row = document.createElement('div'); row.className = 'hand-cards';
        r.cards.forEach(c => row.appendChild(cardEl(c, true)));
        div.appendChild(row);
        div.insertAdjacentHTML('beforeend',
          `<div class="hint">Escolhas: ${r.picks.map(i => POSITIONS[i]).join(' e ')} (${r.picks.map((_, k) => cardLabel(r.cards[3 + k])).join(', ')})</div>`);
      }
      box.appendChild(div);
    });
    const winners = ordered.filter(r => r.place === 1);
    $('winner-banner').textContent = winners.length === 1
      ? `🏆 ${winners[0].name} venceu a rodada!`
      : `🤝 Empate na rodada: ${winners.map(w => w.name).join(' e ')}!`;
    $('reveal').classList.remove('hidden');
    partySetPhase('Rodada revelada');
    $('board-hint').textContent = 'Desempate: mão de pôquer e kickers. Mãos idênticas dividem os pontos.';
    renderLeaderboard(); renderRoleBanner();
    showScreen('game');
  }
  function partyEndMatch() {
    G.matchOver = true;
    const sorted = G.players.slice().sort((a, b) => b.score - a.score);
    const top = sorted.length ? sorted[0].score : 0;
    const winners = sorted.filter(p => p.score === top);
    const text = winners.length === 1
      ? `🏆 ${winners[0].name} venceu a partida com ${top} pontos!`
      : `🤝 Empate na partida: ${winners.map(w => w.name).join(' e ')} com ${top} pontos!`;
    $('winner-banner').textContent = text;
    partySetPhase('Fim de partida');
    $('btn-next-round').classList.add('hidden');
    if (G.party.role === 'host') $('btn-new-game').classList.remove('hidden');
    else $('btn-new-game').classList.add('hidden');
    partyBroadcast({ type: 'party-match-over', text, players: G.players.map(p => ({ id: p.id, name: p.name, score: p.score, isHost: !!p.isHost })) });
  }
  function partyGuestOnData(msg) {
    if (!msg || typeof msg !== 'object' || !G.party) return;
    if (msg.type === 'party-reject') {
      // O anfitrião recusou: a partida já começou.
      quitToMenu();
      partyShowError('A partida já começou — espere ela terminar e peça ao anfitrião para criar uma nova sala.');
      return;
    }
    if (msg.type === 'party-lobby') {
      G.players = (msg.players || []).map(p => ({ id: p.id, name: p.name, score: p.score || 0, isHost: !!p.isHost }));
      if (msg.config) {
        G.party.memorizeSeconds = msg.config.memorizeSeconds;
        G.party.pickSeconds = msg.config.pickSeconds;
        G.party.scoring = msg.config.scoring;
        G.party.hostPlays = msg.config.hostPlays;
      }
      $('wait-status').textContent = G.players.length === 1 ? '1 pessoa na sala.' : `${G.players.length} pessoas na sala.`;
      renderLeaderboard();
      return;
    }
    if (msg.type === 'party-start-round') {
      G.mode = 'party';
      G.deckStyle = normalizeDeckStyle(msg.deckStyle);
      G.round = msg.round; G.totalRounds = msg.totalRounds;
      G.community = msg.community; G.board = []; // convidado NUNCA recebe o tabuleiro
      G.players = (msg.players || []).map(p => ({ id: p.id, name: p.name, score: p.score || 0, isHost: !!p.isHost }));
      if (msg.config) {
        G.party.memorizeSeconds = msg.config.memorizeSeconds;
        G.party.pickSeconds = msg.config.pickSeconds;
        G.party.scoring = msg.config.scoring;
        G.party.hostPlays = msg.config.hostPlays;
      }
      G.party.pickedBy = {}; G.currentPicks = []; G.matchOver = false;
      $('reveal').classList.add('hidden');
      $('btn-next-round').classList.add('hidden');
      $('btn-new-game').classList.add('hidden');
      $('btn-confirm-pick').classList.add('hidden');
      $('btn-ready').classList.add('hidden');
      $('guest-memorize').classList.remove('hidden');
      $('board-section').classList.add('hidden');
      $('pick-status-card').hidden = true;
      renderLeaderboard(); renderRoleBanner();
      renderCommunity(false);
      G.phase = 'memorize';
      partySetPhase('Olhe para a tela principal para memorizar');
      showScreen('game');
      const memorizeEnd = msg.memorizeDeadline || (Date.now() + G.party.memorizeSeconds * 1000);
      startTimerUntil(memorizeEnd, G.party.memorizeSeconds, () => {
        if (G.phase === 'memorize') {
          G.phase = 'memorize-done';
          partySetPhase('Tempo de memorização acabou — aguardando o anfitrião liberar a escolha…');
        }
      });
      return;
    }
    if (msg.type === 'party-pick-start') {
      if (msg.community) G.community = msg.community;
      clearTimer();
      partyStartPick(msg.pickDeadline);
      return;
    }
    if (msg.type === 'party-picked-status') {
      if (!G.party.pickedBy) G.party.pickedBy = {};
      (msg.pickedIds || []).forEach(id => { G.party.pickedBy[id] = true; });
      renderPickStatus();
      return;
    }
    if (msg.type === 'party-reveal') {
      clearTimer();
      G.players = (msg.players || []).map(p => ({ id: p.id, name: p.name, score: p.score || 0, isHost: !!p.isHost }));
      G.round = msg.round; G.totalRounds = msg.totalRounds;
      renderPartyReveal(msg.results || []);
      if (G.round >= G.totalRounds) {
        G.matchOver = true;
        partySetPhase('Fim de partida');
        $('btn-next-round').classList.add('hidden');
        $('btn-new-game').classList.add('hidden');
      } else {
        $('btn-next-round').classList.add('hidden'); // só o anfitrião avança
      }
      return;
    }
    if (msg.type === 'party-match-over') {
      G.matchOver = true;
      if (msg.players) G.players = msg.players.map(p => ({ id: p.id, name: p.name, score: p.score || 0, isHost: !!p.isHost }));
      if (msg.text) $('winner-banner').textContent = msg.text;
      partySetPhase('Fim de partida');
      renderLeaderboard();
      return;
    }
  }

  /* ---------- Online (PeerJS, best-effort) ---------- */
  function showOnlineError(msg) {
    if (G.phase === 'setup' && !$('screen-wait').classList.contains('hidden')) showScreen('setup');
    $('online-join-status').classList.add('hidden');
    const el = $('online-error');
    el.textContent = msg; el.classList.remove('hidden');
  }
  function peerAvailable() { return typeof Peer !== 'undefined'; }
  // Fecha a conexão/Peer anterior sem disparar os tratadores de
  // "o outro jogador desconectou" — evita vazar o Peer ao criar uma
  // sala duas vezes e avisos falsos ao sair de propósito.
  function destroyPeer() {
    G.ignoreConnClose = true;
    if (G.conn) { try { G.conn.close(); } catch (e) {} }
    if (G.peer) { try { G.peer.destroy(); } catch (e) {} }
    G.conn = null; G.peer = null; G.onlineReady = false;
    setTimeout(() => { G.ignoreConnClose = false; }, 1000);
  }
  function sendPeer(msg) {
    if (G.conn && G.conn.open) { try { G.conn.send(msg); } catch (e) { /* conexão caiu */ } }
  }
  // O anfitrião saiu e o convidado ficou com a revelação local: não há
  // "próxima rodada" — a sala acabou. Explica o motivo na própria tela
  // do jogo e volta sozinho para a tela inicial (hub), sem deixar um
  // botão morto. A explicação de erro (showOnlineError) continua sendo
  // mostrada pelo tratador de desconexão; aqui ela fica visível também
  // no banner da revelação durante os 4 s antes de sair.
  function returnToHubAfterHostLeft() {
    if (G.returningToHub) return;
    G.returningToHub = true;
    $('btn-next-round').classList.add('hidden');
    $('btn-new-game').classList.add('hidden');
    $('winner-banner').textContent = 'O anfitrião saiu da sala e a partida foi encerrada. Voltando para a tela inicial…';
    setPhase('Sala encerrada');
    showOnlineError('O anfitrião desconectou. A sala foi encerrada — voltando para a tela inicial.');
    setTimeout(() => { window.location.href = '../index.html'; }, 4000);
  }
  function setupConn() {
    G.conn.on('open', () => {
      G.onlineReady = true;
      updateSetupControls();
    });
    G.conn.on('data', onPeerData);
    G.conn.on('close', () => {
      if (G.ignoreConnClose) return;
      G.onlineReady = false;
      if (!G.isHost) G.hostLeft = true;
      if (G.phase === 'setup') showScreen('setup');
      updateSetupControls();
      showOnlineError(G.isHost
        ? 'O outro jogador desconectou. Você pode continuar no modo local.'
        : 'O anfitrião desconectou. A sala foi encerrada.');
      toast('Jogador online desconectou.');
      // Se sumir no meio da escolha, não trava: quem falta conta como
      // "não escolheu" e a rodada é revelada.
      if (G.phase === 'pick') {
        const other = G.isHost ? 1 : 0;
        G.onlinePicks[other] = [];
        if (G.isHost) maybeRevealOnline();
        else {
          // Anfitrião sumiu: revela localmente com a própria escolha.
          G.picks = [G.onlinePicks[0] || [], G.onlinePicks[1] || []];
          if (G.picks[1].length === 0 && G.currentPicks.length === 2) G.picks[1] = G.currentPicks.slice();
          revealRound();
          // A revelação local não tem próxima rodada: o anfitrião saiu,
          // então explica e volta ao hub em vez de deixar o botão morto.
          returnToHubAfterHostLeft();
        }
      } else if (G.phase === 'reveal' && !G.isHost) {
        // Anfitrião sumiu com a revelação já na tela: o botão
        // "Próxima rodada" esperaria por ele para sempre.
        returnToHubAfterHostLeft();
      }
    });
    G.conn.on('error', () => showOnlineError('Erro na conexão online. Tente outro código ou jogue no mesmo aparelho.'));
  }
  function createHost(attempt) {
    if (!peerAvailable()) { showOnlineError('PeerJS não carregou (sem internet ou CDN bloqueado). Use o modo no mesmo aparelho.'); return; }
    attempt = attempt || 0;
    destroyPeer(); // criar duas vezes não pode vazar o Peer anterior
    G.roomCode = genCode(); G.isHost = true;
    $('room-code').textContent = '----';
    $('btn-online-invite').disabled = true;
    $('host-info').classList.remove('hidden');
    $('online-status').textContent = 'Criando sala…';
    updateSetupControls();
    try {
      G.peer = new Peer('memorypoker-' + G.roomCode);
    } catch (e) { showOnlineError('Não foi possível criar a sala. Verifique a internet e tente de novo.'); return; }
    G.peer.on('open', () => {
      $('room-code').textContent = G.roomCode;
      $('btn-online-invite').disabled = false;
      $('online-status').textContent = 'Sala criada. Compartilhe o convite e aguarde a outra pessoa entrar.';
    });
    G.peer.on('connection', (conn) => { G.conn = conn; setupConn(); });
    G.peer.on('error', (err) => {
      // Código já em uso (só 10.000 códigos): tenta outro, sem assustar.
      if (err && err.type === 'unavailable-id' && attempt < 3) {
        $('online-status').textContent = 'Código em uso, tentando outro…';
        createHost(attempt + 1);
        return;
      }
      showOnlineError('Não foi possível criar a sala. Verifique a internet e tente novamente.');
    });
  }
  function joinRoom() {
    if (!peerAvailable()) { showOnlineError('PeerJS não carregou (sem internet ou CDN bloqueado). Use o modo no mesmo aparelho.'); return; }
    const code = ($('join-code').value || '').trim();
    if (!isValidRoomCode(code)) { showOnlineError('Digite um código válido de 4 dígitos.'); return; }
    destroyPeer(); // entrar duas vezes não pode vazar o Peer anterior
    G.roomCode = code; G.isHost = false;
    G.hostLeft = false; G.returningToHub = false;
    $('online-error').classList.add('hidden');
    $('online-join-status').textContent = 'Conectando à sala…';
    $('online-join-status').classList.remove('hidden');
    try {
      G.peer = new Peer();
      G.peer.on('open', () => {
        G.conn = G.peer.connect('memorypoker-' + code, { reliable: true });
        setupConn();
        G.conn.on('open', () => {
          const name = $('name-p1').value.trim() || 'Jogador 2';
          sendPeer({ type: 'hello', name });
          waitForHost(code, name, 'online');
        });
      });
      G.peer.on('error', () => showOnlineError('Não foi possível entrar. Confira os quatro dígitos e se o anfitrião criou a sala em “À distância”.'));
    } catch (e) { showOnlineError('Não foi possível entrar na sala. Verifique a internet e tente de novo.'); }
  }
  function onPeerData(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello') {
      G.players[1] = { name: msg.name || 'Jogador 2', score: 0 };
      $('name-p2').value = G.players[1].name;
      $('online-status').textContent = `${G.players[1].name} entrou. Toque em “Começar o jogo” quando estiverem prontos.`;
      return;
    }
    if (msg.type === 'start-round') {
      G.mode = 'online';
      G.deckStyle = normalizeDeckStyle(msg.deckStyle);
      G.board = msg.board; G.community = msg.community;
      G.round = msg.round; G.totalRounds = msg.totalRounds;
      G.suddenDeath = G.round > msg.totalRounds;
      if (msg.names) G.players = msg.names.map((n, i) => ({ name: n, score: (msg.scores && msg.scores[i]) || 0 }));
      G.picks = [[], []]; G.currentPicks = []; G.onlinePicks = {}; G.pickSent = false;
      G.iAmReady = false; G.otherReady = false; G.matchOver = false; G.revealedRound = 0;
      $('reveal').classList.add('hidden');
      $('btn-next-round').classList.add('hidden');
      $('btn-new-game').classList.add('hidden');
      $('btn-confirm-pick').classList.add('hidden');
      $('btn-ready').classList.remove('hidden');
      updateScoreboard(); renderCommunity(false); renderBoard(true, false);
      G.phase = 'memorize';
      setPhase('Memorize as 16 cartas!');
      showScreen('game');
      const memorizeEnd = msg.memorizeDeadline || (Date.now() + MEMORIZE_SECONDS * 1000);
      startTimerUntil(memorizeEnd, MEMORIZE_SECONDS, () => endMemorize());
      return;
    }
    if (msg.type === 'ready') { G.otherReady = true; maybeStartPickOnline(); return; }
    if (msg.type === 'start-pick') {
      if (G.phase === 'memorize' || G.phase === 'memorize-done') { clearTimer(); renderCommunity(true); renderBoard(false, false); startPickFor(G.isHost ? 0 : 1, msg.pickDeadline); }
      return;
    }
    if (msg.type === 'pick') {
      const idx = G.isHost ? 1 : 0;
      // Escolha inválida (fora de 0–15, repetida ou não numérica) conta
      // como "não escolheu" — nunca quebra a revelação.
      G.onlinePicks[idx] = validPicks(msg.picks) ? msg.picks.slice() : [];
      if (G.isHost) maybeRevealOnline();
      return;
    }
    if (msg.type === 'reveal') {
      // 'reveal' duplicado (retransmissão) não pode pontuar duas vezes.
      if (G.revealedRound === G.round) return;
      if (G.phase === 'pick' || G.phase === 'reveal') {
        G.revealedRound = G.round;
        clearTimer();
        G.picks = msg.picks || [[], []];
        // Se o convidado ainda não tinha enviado a própria escolha, usa a local.
        if (!G.isHost && (!G.picks[1] || G.picks[1].length === 0) && G.currentPicks.length === 2) G.picks[1] = G.currentPicks.slice();
        revealRound();
      }
      return;
    }
    if (msg.type === 'match-over') { G.matchOver = true; setPhase('Fim de partida'); return; }
  }

  /* ---------- Ligações da tela de setup ---------- */
  // "Melhor de N rodadas" acompanha o seletor (3/5/7) — o texto era fixo em 5.
  function updateBestOfLine() {
    const el = $('bestof-line'); if (!el) return;
    const n = parseInt($('rounds').value, 10) || 5;
    el.innerHTML = 'Quem tiver a <strong>melhor mão de pôquer</strong> vence a rodada. Melhor de ' + n + ' rodadas vence o jogo.';
  }
  // A nota de tempos acompanha a configuração do modo Jogar local.
  function updateTimersNote() {
    const el = $('timers-note'); if (!el) return;
    if ($('mode').value === 'party') {
      const cfg = partyReadConfig();
      el.textContent = `⏱️ Memorização: ${cfg.memorizeSeconds} s • Escolha: ${cfg.pickSeconds} s por jogador`;
    } else {
      el.textContent = '⏱️ Memorização: 20 s • Escolha: 60 s por jogador';
    }
  }
  ['cfg-memorize', 'cfg-pick'].forEach(id => {
    const el = $(id); if (el) el.addEventListener('input', updateTimersNote);
  });

  function hasEnoughPartyPlayers() {
    return !!G.party && G.party.role === 'host' &&
      G.party.guests.length + Number($('cfg-host-plays').checked) >= 2;
  }

  function updateSetupControls() {
    const mode = $('mode').value;
    const inRoomMode = mode === 'party' || mode === 'online';
    const hosting = inRoomMode && !$(mode === 'party' ? 'party-host-info' : 'host-info').classList.contains('hidden');
    const options = $('match-options');
    const start = $('btn-start');
    options.classList.toggle('hidden', inRoomMode && !hosting);
    if (hosting && options.firstElementChild !== start) options.prepend(start);
    if (!hosting && options.lastElementChild !== start) options.append(start);
    start.disabled = hosting && (mode === 'party' ? !hasEnoughPartyPlayers() : !G.onlineReady);
    const style = normalizeDeckStyle($('deck-style').value);
    $('deck-host-note').classList.toggle('hidden', !hosting);
    $('deck-preview').classList.toggle('hidden', style === 'classic');
    if (style !== 'classic') {
      $('deck-preview-diamonds').src = deckImage(style, 'diamonds-7');
      $('deck-preview-clubs').src = deckImage(style, 'clubs-12');
    }
  }

  function resetRoomSetup() {
    if (G.peer || G.conn) destroyPeer();
    G.party = null;
    G.partyConns = {};
    G.isHost = false;
    ['party-host-info', 'host-info', 'party-join-info', 'join-info', 'party-config',
      'party-error', 'online-error', 'party-join-status', 'online-join-status',
      'party-invite-link', 'online-invite-link'].forEach(id => $(id).classList.add('hidden'));
    $('party-config').open = false;
    $('btn-party-invite').disabled = true;
    $('btn-online-invite').disabled = true;
    updateSetupControls();
  }

  function openJoinPanel(mode) {
    resetRoomSetup();
    $(mode === 'party' ? 'party-join-info' : 'join-info').classList.remove('hidden');
  }

  function waitForHost(code, name, mode) {
    $('wait-code').textContent = code;
    $('wait-name').textContent = name;
    $('wait-guide').textContent = mode === 'party'
      ? 'Quando o jogo começar, memorize as cartas na tela principal. Depois, escolha duas letras neste aparelho.'
      : 'Quando o jogo começar, as cartas vão aparecer aqui. Memorize e faça suas escolhas neste aparelho.';
    $('wait-status').textContent = '';
    showScreen('wait');
  }

  async function copyRoomInvite(mode) {
    const code = $(mode === 'party' ? 'party-room-code' : 'room-code').textContent;
    if (!isValidRoomCode(code)) return;
    const invite = new URL(window.location.href);
    invite.search = '';
    invite.hash = '';
    invite.searchParams.set('modo', mode);
    invite.searchParams.set('sala', code);
    try {
      await navigator.clipboard.writeText(invite.href);
      toast('Link de convite copiado.');
    } catch (error) {
      const field = $(mode === 'party' ? 'party-invite-link' : 'online-invite-link');
      const input = field.querySelector('input');
      input.value = invite.href;
      field.classList.remove('hidden');
      input.select();
    }
  }

  function updateMode() {
    updateTimersNote();
    const m = $('mode').value;
    $('online-box').classList.toggle('hidden', m !== 'online');
    $('party-box').classList.toggle('hidden', m !== 'party');
    $('room-mode-hint').classList.toggle('hidden', m === 'online' || m === 'party');
    $('field-rounds').classList.toggle('hidden', m === 'party');
    $('field-p2').classList.toggle('hidden', m !== 'local');
    $('label-p1').textContent = m === 'local' ? 'Jogador 1' : 'Seu nome';
    $('name-p2').value = m === 'bot' ? 'Robô 🤖' : $('name-p2').value;
    updateSetupControls();
  }

  $('deck-style').addEventListener('change', updateSetupControls);
  $('cfg-host-plays').addEventListener('change', renderPartyLobby);
  $('mode').addEventListener('change', () => {
    resetRoomSetup();
    updateMode();
  });
  $('rounds').addEventListener('change', updateBestOfLine);
  $('btn-party-host').addEventListener('click', () => {
    resetRoomSetup();
    partyCreateHost();
  });
  $('btn-party-join-mode').addEventListener('click', () => {
    openJoinPanel('party');
    $('party-join-code').focus();
  });
  $('party-join-info').addEventListener('submit', event => {
    event.preventDefault();
    partyJoinRoom();
  });
  $('btn-wait-quit').addEventListener('click', quitToMenu);
  $('btn-host').addEventListener('click', () => {
    resetRoomSetup();
    createHost();
  });
  $('btn-join-mode').addEventListener('click', () => {
    openJoinPanel('online');
    $('join-code').focus();
  });
  $('join-info').addEventListener('submit', event => {
    event.preventDefault();
    joinRoom();
  });
  $('btn-party-invite').addEventListener('click', () => copyRoomInvite('party'));
  $('btn-online-invite').addEventListener('click', () => copyRoomInvite('online'));
  $('btn-start').addEventListener('click', startGame);
  $('btn-ready').addEventListener('click', () => {
    if (G.phase !== 'memorize') return;
    if (isParty()) {
      // Só o anfitrião encerra a memorização; convidados nem veem o botão.
      if (G.party.role === 'host') { clearTimer(); partyEndMemorize(); }
      return;
    }
    if (G.mode === 'online') {
      G.iAmReady = true;
      sendPeer({ type: 'ready' });
      if (G.otherReady) { clearTimer(); renderCommunity(true); renderBoard(false, false); startPickFor(G.isHost ? 0 : 1); }
      else { setPhase('Você já memorizou. Aguardando o outro jogador…'); $('btn-ready').classList.add('hidden'); }
      return;
    }
    endMemorize();
  });
  $('btn-hide-ready').addEventListener('click', () => startPickFor(G.pickerIndex));
  $('btn-confirm-pick').addEventListener('click', () => {
    if (G.currentPicks.length === 2) lockPick(G.currentPicks.slice(), false);
  });
  $('btn-next-round').addEventListener('click', nextRound);
  $('btn-new-game').addEventListener('click', () => { G.round = 1; G.players.forEach(p => { p.score = 0; }); G.suddenDeath = false; G.matchOver = false; startGame(); });
  $('btn-quit').addEventListener('click', quitToMenu);

  const inviteParams = new URLSearchParams(window.location.search);
  const inviteMode = inviteParams.get('modo');
  const inviteCode = inviteParams.get('sala');
  let inviteForm;
  if ((inviteMode === 'party' || inviteMode === 'online') && isValidRoomCode(inviteCode)) {
    $('mode').value = inviteMode;
    openJoinPanel(inviteMode);
    inviteForm = $(inviteMode === 'party' ? 'party-join-info' : 'join-info');
    inviteForm.querySelector('input').value = inviteCode;
  }
  updateMode();
  updateBestOfLine();
  if (inviteForm) inviteForm.scrollIntoView({ block: 'center' });
}
