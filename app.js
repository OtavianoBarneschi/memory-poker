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

// Exporta o avaliador para testes em Node (no navegador, module não existe).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { evaluateHand, compareHands, bestPick, botPick, makeDeck, shuffle, soloPoints };
}

/* ============================================================
   Interface / fluxo do jogo (só no navegador)
   ============================================================ */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const MEMORIZE_SECONDS = 20;
  const PICK_SECONDS = 60;

  const G = {
    mode: 'local', players: [], round: 1, totalRounds: 5, suddenDeath: false,
    board: [], community: [], phase: 'setup', pickerIndex: 0,
    currentPicks: [], picks: [[], []], timerId: null, timerEnd: 0, timerTotal: 1,
    history: [], matchOver: false,
    // online
    peer: null, conn: null, isHost: false, onlineReady: false, roomCode: '',
    otherReady: false, iAmReady: false, onlinePicks: {}, pickSent: false,
  };

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), 3500);
  }
  function showScreen(name) {
    $('screen-setup').classList.toggle('hidden', name !== 'setup');
    $('screen-game').classList.toggle('hidden', name !== 'game');
    $('screen-hide').classList.toggle('hidden', name !== 'hide');
  }
  function clearTimer() { if (G.timerId) { clearInterval(G.timerId); G.timerId = null; } }
  function startTimer(seconds, onTimeout) {
    clearTimer();
    G.timerTotal = seconds; G.timerEnd = Date.now() + seconds * 1000;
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
  function cardEl(c, small) {
    const d = document.createElement('div');
    d.className = 'playing-card' + (RED_SUITS.has(c.suit) ? ' red' : '') + (small ? ' small' : '');
    d.innerHTML = `<span class="rank">${rankLabel(c.rank)}</span><span class="suit">${c.suit}</span>`;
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
    G.board.forEach((c, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'slot';
      const pickedHere = revealPicks
        ? [0, 1].filter(p => (G.picks[p] || []).includes(i)) : [];
      if (faceUp || revealPicks) {
        b.classList.add('face-up');
        if (RED_SUITS.has(c.suit)) b.classList.add('red');
        b.innerHTML = `<span class="rank">${rankLabel(c.rank)}</span><span class="suit">${c.suit}</span><span class="pos" style="font-size:.7rem;opacity:.6">${POSITIONS[i]}</span>`;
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
        if (G.phase === 'pick' && !G.matchOver) {
          if (G.currentPicks.includes(i)) b.classList.add('selected');
          b.addEventListener('click', () => togglePick(i));
        } else b.disabled = true;
      }
      box.appendChild(b);
    });
  }
  function updateScoreboard() {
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
    G.iAmReady = false; G.otherReady = false;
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
      names: G.players.map(p => p.name),
      scores: G.players.map(p => p.score),
    });
  }

  function endMemorize() {
    if (G.phase !== 'memorize') return;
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

  function startPickFor(playerIdx) {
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
    startTimer(PICK_SECONDS, () => onPickTimeout());
    if (G.mode === 'online') sendPeer({ type: 'start-pick' });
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
    clearTimer();
    $('btn-confirm-pick').classList.add('hidden');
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
    if (G.mode === 'online') sendPeer({ type: 'match-over', text });
  }

  function nextRound() {
    if (G.matchOver) return;
    G.round++;
    if (G.mode === 'online' && !G.isHost) { toast('Aguarde o anfitrião iniciar a próxima rodada.'); return; }
    dealRound(G.mode === 'online');
  }

  function startGame() {
    const mode = $('mode').value;
    const total = parseInt($('rounds').value, 10) || 5;
    const n1 = ($('name-p1').value || 'Jogador 1').trim();
    const n2 = ($('name-p2').value || 'Jogador 2').trim();
    G.mode = mode; G.totalRounds = total; G.round = 1; G.suddenDeath = false; G.matchOver = false; G.history = [];
    $('history').innerHTML = '<li class="hint">Nenhuma rodada concluída ainda.</li>';
    $('btn-next-round').textContent = '➜ Próxima rodada';
    if (mode === 'solo') G.players = [{ name: n1, score: 0 }];
    else if (mode === 'bot') G.players = [{ name: n1, score: 0 }, { name: 'Robô 🤖', score: 0 }];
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
    if (G.conn) { try { G.conn.close(); } catch (e) {} }
    if (G.peer) { try { G.peer.destroy(); } catch (e) {} }
    G.peer = null; G.conn = null; G.onlineReady = false; G.isHost = false;
    G.phase = 'setup';
    showScreen('setup');
  }

  /* ---------- Online (PeerJS, best-effort) ---------- */
  function showOnlineError(msg) {
    const el = $('online-error');
    el.textContent = msg; el.classList.remove('hidden');
  }
  function peerAvailable() { return typeof Peer !== 'undefined'; }
  function genCode() {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let c = '';
    for (let i = 0; i < 6; i++) c += letters[Math.floor(Math.random() * letters.length)];
    return c;
  }
  function sendPeer(msg) {
    if (G.conn && G.conn.open) { try { G.conn.send(msg); } catch (e) { /* conexão caiu */ } }
  }
  function setupConn() {
    G.conn.on('open', () => {
      G.onlineReady = true;
      $('online-status').textContent = '✅ Conectado! O anfitrião pode iniciar o jogo.';
      toast('Outro jogador conectado!');
    });
    G.conn.on('data', onPeerData);
    G.conn.on('close', () => {
      G.onlineReady = false;
      showOnlineError('O outro jogador desconectou. Você pode continuar no modo local.');
      toast('Jogador online desconectou.');
    });
    G.conn.on('error', () => showOnlineError('Erro na conexão online. Tente outro código ou jogue no mesmo aparelho.'));
  }
  function createHost() {
    if (!peerAvailable()) { showOnlineError('PeerJS não carregou (sem internet ou CDN bloqueado). Use o modo no mesmo aparelho.'); return; }
    G.roomCode = genCode(); G.isHost = true;
    $('room-code').textContent = G.roomCode;
    $('host-info').classList.remove('hidden');
    $('online-status').textContent = 'Criando sala…';
    try {
      G.peer = new Peer('memorypoker-' + G.roomCode.toLowerCase());
    } catch (e) { showOnlineError('Não foi possível criar a sala. Verifique a internet e tente de novo.'); return; }
    G.peer.on('open', () => { $('online-status').textContent = `Sala ${G.roomCode} criada. Compartilhe o código e aguarde…`; });
    G.peer.on('connection', (conn) => { G.conn = conn; setupConn(); });
    G.peer.on('error', (err) => showOnlineError('Erro ao criar sala (' + (err && err.type ? err.type : 'conexão') + '). Tente novamente ou use o modo local.'));
  }
  function joinRoom() {
    if (!peerAvailable()) { showOnlineError('PeerJS não carregou (sem internet ou CDN bloqueado). Use o modo no mesmo aparelho.'); return; }
    const code = ($('join-code').value || '').trim().toUpperCase();
    if (!/^[A-Z]{6}$/.test(code)) { showOnlineError('Digite um código válido de 6 letras.'); return; }
    G.roomCode = code; G.isHost = false;
    $('online-status').textContent = 'Conectando à sala…';
    try {
      G.peer = new Peer();
      G.peer.on('open', () => {
        G.conn = G.peer.connect('memorypoker-' + code.toLowerCase(), { reliable: true });
        setupConn();
        G.conn.on('open', () => sendPeer({ type: 'hello', name: ($('name-p1').value || 'Jogador 2').trim() }));
      });
      G.peer.on('error', (err) => showOnlineError('Não foi possível entrar na sala (' + (err && err.type ? err.type : 'conexão') + '). Confira o código ou peça ao anfitrião para recriar a sala.'));
    } catch (e) { showOnlineError('Não foi possível entrar na sala. Verifique a internet e tente de novo.'); }
  }
  function onPeerData(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello') {
      G.players[1] = { name: msg.name || 'Jogador 2', score: 0 };
      $('name-p2').value = G.players[1].name;
      $('online-status').textContent = `✅ ${G.players[1].name} entrou na sala!`;
      return;
    }
    if (msg.type === 'start-round') {
      G.mode = 'online';
      G.board = msg.board; G.community = msg.community;
      G.round = msg.round; G.totalRounds = msg.totalRounds;
      G.suddenDeath = G.round > msg.totalRounds;
      if (msg.names) G.players = msg.names.map((n, i) => ({ name: n, score: (msg.scores && msg.scores[i]) || 0 }));
      G.picks = [[], []]; G.currentPicks = []; G.onlinePicks = {}; G.pickSent = false;
      G.iAmReady = false; G.otherReady = false; G.matchOver = false;
      $('reveal').classList.add('hidden');
      $('btn-next-round').classList.add('hidden');
      $('btn-new-game').classList.add('hidden');
      $('btn-confirm-pick').classList.add('hidden');
      $('btn-ready').classList.remove('hidden');
      updateScoreboard(); renderCommunity(false); renderBoard(true, false);
      G.phase = 'memorize';
      setPhase('Memorize as 16 cartas!');
      showScreen('game');
      startTimer(MEMORIZE_SECONDS, () => endMemorize());
      return;
    }
    if (msg.type === 'ready') { G.otherReady = true; maybeStartPickOnline(); return; }
    if (msg.type === 'start-pick') {
      if (G.phase === 'memorize' || G.phase === 'memorize-done') { clearTimer(); renderCommunity(true); renderBoard(false, false); startPickFor(G.isHost ? 0 : 1); }
      return;
    }
    if (msg.type === 'pick') {
      const idx = G.isHost ? 1 : 0;
      G.onlinePicks[idx] = msg.picks || [];
      if (G.isHost) maybeRevealOnline();
      return;
    }
    if (msg.type === 'reveal') {
      if (G.phase === 'pick' || G.phase === 'reveal') {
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
  $('mode').addEventListener('change', () => {
    const m = $('mode').value;
    $('online-box').classList.toggle('hidden', m !== 'online');
    $('field-p2').classList.toggle('hidden', m === 'solo' || m === 'bot');
    $('label-p1').textContent = m === 'solo' ? 'Seu nome' : m === 'online' ? 'Seu nome' : 'Jogador 1';
    $('label-p2').textContent = m === 'online' ? 'Nome do outro jogador' : 'Jogador 2';
    $('name-p2').value = m === 'bot' ? 'Robô 🤖' : $('name-p2').value;
  });
  $('btn-host').addEventListener('click', () => {
    $('host-info').classList.remove('hidden'); $('join-info').classList.add('hidden');
    $('online-error').classList.add('hidden'); createHost();
  });
  $('btn-join-mode').addEventListener('click', () => {
    $('join-info').classList.remove('hidden'); $('host-info').classList.add('hidden');
    $('online-error').classList.add('hidden');
  });
  $('btn-join').addEventListener('click', joinRoom);
  $('btn-start').addEventListener('click', startGame);
  $('btn-ready').addEventListener('click', () => {
    if (G.phase !== 'memorize') return;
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

  // Estado inicial
  $('field-p2').classList.remove('hidden');
}
