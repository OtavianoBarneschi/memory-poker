'use strict';
/* Wall Go — lógica pura + UI. Funciona no navegador e no Node (testes). */
const N = 7;
const COLORS = ['#e74c3c', '#3498db', '#2ecc71'];
const NAMES = ['Vermelho', 'Azul', 'Verde'];

function newWalls() {
  const h = Array.from({ length: N + 1 }, () => Array(N).fill(false));
  const v = Array.from({ length: N }, () => Array(N + 1).fill(false));
  for (let c = 0; c < N; c++) { h[0][c] = true; h[N][c] = true; }
  for (let r = 0; r < N; r++) { v[r][0] = true; v[r][N] = true; }
  return { h, v };
}
function cloneWalls(w) { return { h: w.h.map(r => r.slice()), v: w.v.map(r => r.slice()) }; }
function wallBetween(w, r1, c1, r2, c2) {
  if (r2 === r1 - 1) return w.h[r1][c1];
  if (r2 === r1 + 1) return w.h[r2][c1];
  if (c2 === c1 - 1) return w.v[r1][c1];
  if (c2 === c1 + 1) return w.v[r1][c2];
  return true;
}
function setWall(w, r, c, side) {
  if (side === 'n') w.h[r][c] = true;
  if (side === 's') w.h[r + 1][c] = true;
  if (side === 'w') w.v[r][c] = true;
  if (side === 'e') w.v[r][c + 1] = true;
}
function hasWallSide(w, r, c, side) {
  if (side === 'n') return w.h[r][c];
  if (side === 's') return w.h[r + 1][c];
  if (side === 'w') return w.v[r][c];
  return w.v[r][c + 1];
}

function createGame(numPlayers, variant) {
  const g = {
    numPlayers, variant: variant || 'classic',
    walls: newWalls(),
    players: [], turn: 0, phase: 'place', placeQueue: [], selected: null,
    moveTargets: [], movedTo: null, winner: null, scores: null, over: false,
  };
  for (let i = 0; i < numPlayers; i++) {
    g.players.push({ id: i, name: NAMES[i], color: COLORS[i], pieces: [], breaks: 1 });
  }
  if (numPlayers === 2 && g.variant === 'classic') {
    g.players[0].pieces.push({ r: 0, c: 3, shape: 'round' }, { r: 6, c: 3, shape: 'round' });
    g.players[1].pieces.push({ r: 3, c: 0, shape: 'round' }, { r: 3, c: 6, shape: 'round' });
    // coloca as outras 2 na ordem: vermelho, azul, azul, vermelho
    g.placeQueue = [0, 1, 1, 0];
  } else if (numPlayers === 3) {
    g.placeQueue = [0, 1, 2, 0, 1, 2];
  } else {
    // Wall Go II, 2 jogadores: cada um coloca 4 (2 quadradas + 2 redondas)
    g.placeQueue = [0, 1, 1, 0, 0, 1, 1, 0];
  }
  return g;
}
function pieceAt(g, r, c) {
  for (const p of g.players) for (const pc of p.pieces) if (pc.r === r && pc.c === c) return { player: p, piece: pc };
  return null;
}
function occupied(g, r, c) { return !!pieceAt(g, r, c); }

/* Destinos legais a partir de uma peça. */
function legalDests(g, piece) {
  const out = new Set();
  const key = (r, c) => r + ',' + c;
  if (g.variant === 'classic') {
    // 0 passos (ficar) só vale se a peça consegue ao menos dar 1 passo
    // (sair e voltar); peça totalmente imóvel não pode ficar e murar.
    let canStep = false;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = piece.r + dr, nc = piece.c + dc;
      if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
      if (wallBetween(g.walls, piece.r, piece.c, nr, nc)) continue;
      if (occupied(g, nr, nc)) continue;
      canStep = true; break;
    }
    if (canStep) out.add(key(piece.r, piece.c));
    // BFS até 2 passos (reto ou virando)
    const seen = new Set([key(piece.r, piece.c)]);
    let frontier = [[piece.r, piece.c]];
    for (let step = 0; step < 2; step++) {
      const next = [];
      for (const [r, c] of frontier) {
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
          if (wallBetween(g.walls, r, c, nr, nc)) continue;
          if (occupied(g, nr, nc)) continue;
          const k = key(nr, nc);
          if (!seen.has(k)) { seen.add(k); out.add(k); next.push([nr, nc]); }
        }
      }
      frontier = next;
    }
    return [...out].map(s => { const [r, c] = s.split(',').map(Number); return { r, c }; });
  }
  // Wall Go II
  if (piece.shape === 'square') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      for (let d = 1; d <= 2; d++) {
        const nr = piece.r + dr * d, nc = piece.c + dc * d;
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) break;
        if (wallBetween(g.walls, nr - dr, nc - dc, nr, nc)) break;
        if (occupied(g, nr, nc)) break;
        out.add(key(nr, nc));
      }
    }
  } else {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const r1 = piece.r + dr, c1 = piece.c + dc;
      if (r1 < 0 || r1 >= N || c1 < 0 || c1 >= N) continue;
      if (wallBetween(g.walls, piece.r, piece.c, r1, c1)) continue;
      if (occupied(g, r1, c1)) continue;
      out.add(key(r1, c1));
      for (const [dr2, dc2] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        if (dr2 === dr && dc2 === dc) continue;   // reto não vale: redonda só vira
        if (dr2 === -dr && dc2 === -dc) continue; // sem voltar
        const r2 = r1 + dr2, c2 = c1 + dc2;
        if (r2 < 0 || r2 >= N || c2 < 0 || c2 >= N) continue;
        if (wallBetween(g.walls, r1, c1, r2, c2)) continue;
        if (occupied(g, r2, c2)) continue;
        out.add(key(r2, c2));
      }
    }
  }
  return [...out].map(s => { const [r, c] = s.split(',').map(Number); return { r, c }; });
}

function wallChoices(g, r, c) {
  // A borda do tabuleiro já é muro: só lados internos podem receber muro.
  return ['n', 's', 'w', 'e'].filter(s => {
    if (s === 'n' && r === 0) return false;
    if (s === 's' && r === N - 1) return false;
    if (s === 'w' && c === 0) return false;
    if (s === 'e' && c === N - 1) return false;
    return !hasWallSide(g.walls, r, c, s);
  });
}

/* Regiões (flood fill por lados sem muro). Retorna lista de {cells, owners:Set}. */
function computeRegions(g) {
  const seen = Array.from({ length: N }, () => Array(N).fill(false));
  const regions = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (seen[r][c]) continue;
    const cells = [], owners = new Set(), stack = [[r, c]];
    seen[r][c] = true;
    while (stack.length) {
      const [cr, cc] = stack.pop();
      cells.push([cr, cc]);
      const at = pieceAt(g, cr, cc);
      if (at) owners.add(at.player.id);
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = cr + dr, nc = cc + dc;
        if (nr < 0 || nr >= N || nc < 0 || nc >= N || seen[nr][nc]) continue;
        if (wallBetween(g.walls, cr, cc, nr, nc)) continue;
        seen[nr][nc] = true; stack.push([nr, nc]);
      }
    }
    regions.push({ cells, owners });
  }
  return regions;
}
function scoresOf(g) {
  const sc = g.players.map(() => 0);
  for (const reg of computeRegions(g)) {
    if (reg.owners.size === 1) sc[[...reg.owners][0]] += reg.cells.length;
  }
  return sc;
}
function isGameOver(g) {
  // Fim quando nenhuma região com peças é disputada por 2+ jogadores.
  return computeRegions(g).every(reg => reg.owners.size <= 1);
}
function finishGame(g) {
  g.scores = scoresOf(g);
  g.over = true; g.phase = 'over';
  const best = Math.max(...g.scores);
  g.winner = g.scores.map((s, i) => s === best ? i : -1).filter(i => i >= 0);
}

function placePiece(g, r, c, shape) {
  if (g.phase !== 'place' || occupied(g, r, c)) return false;
  const pid = g.placeQueue[0];
  const p = g.players[pid];
  if (g.variant === 'ii') {
    // 2 jogadores: 2 quadradas + 2 redondas cada; 3 jogadores: 1 + 1 cada.
    const maxShape = g.numPlayers === 3 ? 1 : 2;
    const sq = p.pieces.filter(x => x.shape === 'square').length;
    const rd = p.pieces.filter(x => x.shape === 'round').length;
    shape = shape || (sq < maxShape ? 'square' : 'round');
    if (shape === 'square' && sq >= maxShape) return false;
    if (shape === 'round' && rd >= maxShape) return false;
  } else shape = 'round';
  p.pieces.push({ r, c, shape });
  g.placeQueue.shift();
  if (!g.placeQueue.length) { g.phase = 'select'; g.turn = 0; }
  else g.turn = g.placeQueue[0];
  return true;
}
function movePiece(g, piece, dest) {
  piece.r = dest.r; piece.c = dest.c;
  g.movedTo = { r: dest.r, c: dest.c };
  g.phase = 'wall';
}
function playerHasOptions(g, pid) { return allOptions(g, pid).length > 0; }
/* Avança o turno pulando quem não tem jogada legal; se todos passarem, encerra. */
function advanceTurn(g) {
  let passes = 0;
  for (let i = 0; i < g.numPlayers; i++) {
    g.turn = (g.turn + 1) % g.numPlayers;
    if (playerHasOptions(g, g.turn)) { g.phase = 'select'; return; }
    passes++;
  }
  finishGame(g); // ninguém consegue jogar: encerra com o placar atual
}
function buildWall(g, side) {
  const { r, c } = g.movedTo;
  if (hasWallSide(g.walls, r, c, side)) return false;
  setWall(g.walls, r, c, side);
  g.selected = null; g.moveTargets = []; g.movedTo = null;
  if (isGameOver(g)) { finishGame(g); return true; }
  advanceTurn(g);
  return true;
}
function allOptions(g, pid) {
  const opts = [];
  for (const piece of g.players[pid].pieces) {
    for (const dest of legalDests(g, piece)) {
      const saved = { r: piece.r, c: piece.c };
      piece.r = dest.r; piece.c = dest.c;
      for (const side of wallChoices(g, dest.r, dest.c)) opts.push({ piece, dest: { ...dest }, side });
      piece.r = saved.r; piece.c = saved.c;
    }
  }
  return opts;
}
function botChoose(g, pid) {
  const opts = allOptions(g, pid);
  if (!opts.length) return null;
  let best = null, bestScore = -Infinity;
  for (const o of opts) {
    const w0 = cloneWalls(g.walls);
    const saved = { r: o.piece.r, c: o.piece.c };
    o.piece.r = o.dest.r; o.piece.c = o.dest.c;
    setWall(g.walls, o.dest.r, o.dest.c, o.side);
    const sc = scoresOf(g);
    const own = sc[pid];
    const opp = Math.max(...sc.filter((_, i) => i !== pid));
    // bônus por fechar regiões próprias
    const enclosed = computeRegions(g).filter(reg => reg.owners.size === 1 && reg.owners.has(pid)).length;
    const val = (own - opp) * 10 + enclosed + Math.random() * 0.5;
    g.walls = w0; o.piece.r = saved.r; o.piece.c = saved.c;
    if (val > bestScore) { bestScore = val; best = o; }
  }
  return best;
}
function botTurn(g, pid) {
  const o = botChoose(g, pid);
  if (!o) { advanceTurn(g); return; }
  movePiece(g, o.piece, o.dest);
  buildWall(g, o.side);
}
function randomLegalMove(g, pid) {
  const opts = allOptions(g, pid);
  return opts.length ? opts[Math.floor(Math.random() * opts.length)] : null;
}

/* ---------------- UI (navegador) ---------------- */
let G = null, MODE = 'bot', breakMode = false, placeShape = 'square';
function $(id) { return document.getElementById(id); }
function render() {
  if (!G) return;
  const cur = G.players[G.turn];
  const st = $('status'), sc = $('score'), act = $('actions'), msg = $('msg');
  if (G.over) {
    st.textContent = '🏁 Fim de jogo!';
    sc.innerHTML = G.players.map((p, i) =>
      `<span class="chip"><span style="color:${p.color}">●</span> ${p.name}: <b>${G.scores[i]}</b></span>`).join('');
    $('game').classList.add('hidden');
    $('end').classList.remove('hidden');
    $('endTitle').textContent = G.winner.length > 1 ? '🤝 Empate!' : `🏆 ${G.players[G.winner[0]].name} venceu!`;
    $('endText').textContent = G.players.map((p, i) => `${p.name}: ${G.scores[i]} quadrados`).join(' · ');
    return;
  }
  sc.innerHTML = G.players.map((p, i) => {
    const sc2 = scoresOf(G);
    return `<span class="chip"><span style="color:${p.color}">●</span> ${p.name}: <b>${sc2[i]}</b>${i === G.turn ? ' ← vez' : ''}</span>`;
  }).join('');
  if (G.phase === 'place') {
    st.textContent = `Colocar peça — vez de ${cur.name}`;
    msg.textContent = 'Toque numa casa vazia para colocar sua peça.';
  } else if (G.phase === 'select') {
    st.textContent = `Vez de ${cur.name} — escolha uma peça`;
    msg.textContent = 'Toque numa peça sua, depois numa casa destacada, depois escolha o muro.';
  } else if (G.phase === 'wall') {
    st.textContent = `Vez de ${cur.name} — construa o muro`;
    msg.textContent = 'Escolha um lado da casa onde a peça parou.';
  }
  act.innerHTML = '';
  if (G.phase === 'place' && G.variant === 'ii') {
    const p = cur;
    const maxShape = G.numPlayers === 3 ? 1 : 2;
    const sq = p.pieces.filter(x => x.shape === 'square').length;
    const rd = p.pieces.filter(x => x.shape === 'round').length;
    act.innerHTML = `<span style="color:var(--muted);font-size:.9rem">Peça a colocar: </span>
      <button class="btn small ${placeShape === 'square' ? '' : 'ghost'}" id="sqBtn" ${sq >= maxShape ? 'disabled' : ''}>■ Quadrada (${maxShape - sq})</button>
      <button class="btn small ${placeShape === 'round' ? '' : 'ghost'}" id="rdBtn" ${rd >= maxShape ? 'disabled' : ''}>● Redonda (${maxShape - rd})</button>`;
    const sqB = $('sqBtn'), rdB = $('rdBtn');
    if (sqB) sqB.onclick = () => { placeShape = 'square'; render(); };
    if (rdB) rdB.onclick = () => { placeShape = 'round'; render(); };
  }
  if (G.phase === 'select' && G.numPlayers === 3 && cur.breaks > 0) {
    const b = document.createElement('button');
    b.className = 'btn small ghost'; b.textContent = '💥 Quebrar muro (1x por jogo)';
    b.onclick = () => { breakMode = !breakMode; msg.textContent = breakMode ? 'Toque numa peça sua e escolha o lado do muro a quebrar.' : ''; render(); };
    act.appendChild(b);
  }
  if (G.phase === 'wall') {
    const { r, c } = G.movedTo;
    const sides = { n: '⬆ Cima', s: '⬇ Baixo', w: '⬅ Esquerda', e: '➡ Direita' };
    for (const s of wallChoices(G, r, c)) {
      const b = document.createElement('button');
      b.className = 'btn small'; b.textContent = '🧱 ' + sides[s];
      b.onclick = () => { buildWall(G, s); afterTurn(); };
      act.appendChild(b);
    }
  }
  // tabuleiro
  const board = $('board');
  board.innerHTML = '';
  const targetSet = new Set(G.moveTargets.map(t => t.r + ',' + t.c));
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    if (targetSet.has(r + ',' + c)) cell.classList.add('target');
    if (G.selected && G.selected.r === r && G.selected.c === c) cell.classList.add('selected');
    if (G.movedTo && G.movedTo.r === r && G.movedTo.c === c) cell.classList.add('wallpick');
    for (const s of ['n', 's', 'w', 'e']) if (hasWallSide(G.walls, r, c, s)) {
      const wEl = document.createElement('div'); wEl.className = 'wall-' + s; cell.appendChild(wEl);
    }
    const at = pieceAt(G, r, c);
    if (at) {
      const d = document.createElement('div');
      d.className = 'piece' + (at.piece.shape === 'square' ? ' square' : '');
      d.style.background = at.player.color;
      d.textContent = at.player.id + 1;
      cell.appendChild(d);
    }
    cell.onclick = () => onCell(r, c);
    board.appendChild(cell);
  }
}
function onCell(r, c) {
  if (!G || G.over) return;
  if (MODE === 'bot' && G.turn !== 0) return;
  if (G.phase === 'place') {
    const ok = placePiece(G, r, c, G.variant === 'ii' ? placeShape : undefined);
    if (!ok) $('msg').textContent = 'Casa inválida ou peça indisponível.';
    render(); maybeBot();
    return;
  }
  const cur = G.players[G.turn];
  if (G.phase === 'select') {
    const at = pieceAt(G, r, c);
    if (breakMode) {
      if (at && at.player.id === G.turn) {
        // escolhe lado via prompt de botões
        const act = $('actions');
        act.innerHTML = '<span style="color:var(--muted)">Quebrar muro ao lado da peça: </span>';
        for (const s of ['n', 's', 'w', 'e']) {
          // A borda não pode ser quebrada: só muros internos.
          if (s === 'n' && r === 0) continue;
          if (s === 's' && r === N - 1) continue;
          if (s === 'w' && c === 0) continue;
          if (s === 'e' && c === N - 1) continue;
          if (!hasWallSide(G.walls, r, c, s)) continue;
          const b = document.createElement('button');
          b.className = 'btn small'; b.textContent = { n: '⬆', s: '⬇', w: '⬅', e: '➡' }[s];
          b.onclick = () => {
            if (s === 'n') G.walls.h[r][c] = false;
            if (s === 's') G.walls.h[r + 1][c] = false;
            if (s === 'w') G.walls.v[r][c] = false;
            if (s === 'e') G.walls.v[r][c + 1] = false;
            cur.breaks = 0; breakMode = false; render();
          };
          act.appendChild(b);
        }
      }
      return;
    }
    if (at && at.player.id === G.turn) {
      G.selected = at.piece;
      G.moveTargets = legalDests(G, at.piece);
      G.phase = 'move';
      render();
    }
    return;
  }
  if (G.phase === 'move') {
    const t = G.moveTargets.find(t => t.r === r && t.c === c);
    if (t) { movePiece(G, G.selected, t); render(); }
    else { G.selected = null; G.phase = 'select'; render(); }
    return;
  }
}
function afterTurn() {
  render();
  maybeBot();
}
function maybeBot() {
  if (!G || G.over || MODE !== 'bot') return;
  if (G.turn === 0) return;
  // robô coloca peças e joga com pequeno atraso
  setTimeout(() => {
    if (!G || G.over) return;
    if (G.phase === 'place') {
      const empties = [];
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!occupied(G, r, c)) empties.push([r, c]);
      const [r, c] = empties[Math.floor(Math.random() * empties.length)];
      let shape;
      if (G.variant === 'ii') {
        const p = G.players[G.turn];
        const maxS = G.numPlayers === 3 ? 1 : 2;
        shape = p.pieces.filter(x => x.shape === 'square').length < maxS ? 'square' : 'round';
      }
      placePiece(G, r, c, shape);
      render(); maybeBot();
    } else if (G.phase === 'select') {
      botTurn(G, G.turn);
      afterTurn();
    }
  }, 500);
}
function initUI() {
  $('howBtn').onclick = () => $('howto').classList.toggle('hidden');
  $('startBtn').onclick = () => {
    const np = parseInt($('numPlayers').value, 10);
    MODE = $('mode').value;
    G = createGame(np, $('variant').value);
    $('setup').classList.add('hidden');
    $('howto').classList.add('hidden');
    $('game').classList.remove('hidden');
    render(); maybeBot();
  };
}
if (typeof document !== 'undefined') initUI();
if (typeof module !== 'undefined') module.exports = { createGame, legalDests, computeRegions, scoresOf, isGameOver, allOptions, botChoose, botTurn, placePiece, movePiece, buildWall, randomLegalMove, playerHasOptions, advanceTurn, N };
