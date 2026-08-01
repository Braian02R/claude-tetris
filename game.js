'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');

const gameoverNewScore = document.getElementById('gameover-newscore');
const nameInput = document.getElementById('name-input');
const saveScoreBtn = document.getElementById('save-score-btn');
const gameoverScoreboard = document.getElementById('gameover-scoreboard');
const gameoverStats = document.getElementById('gameover-stats');
const resetScoresBtn = document.getElementById('reset-scores-btn');

const startScreen = document.getElementById('start-screen');
const startScoreboard = document.getElementById('start-scoreboard');
const startStats = document.getElementById('start-stats');
const startBtn = document.getElementById('start-btn');
const resetScoresStartBtn = document.getElementById('reset-scores-start-btn');

const HIGHSCORES_KEY = 'tetris-highscores';
const STATS_KEY = 'tetris-best-stats';

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let started = false;
let combo = 0;
let highScores = [];
let bestStats = { bestCombo: 0, maxLines: 0 };

function safeGetJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    return parsed;
  } catch (e) {
    return fallback;
  }
}

function safeSetJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // storage unavailable/quota exceeded — ignore, in-memory state still works
  }
}

function loadHighScores() {
  const data = safeGetJSON(HIGHSCORES_KEY, []);
  if (!Array.isArray(data)) return [];
  return data
    .filter(e => e && typeof e.score === 'number')
    .map(e => ({
      name: typeof e.name === 'string' && e.name ? e.name.slice(0, 12) : 'AAA',
      score: e.score,
      lines: typeof e.lines === 'number' ? e.lines : 0,
      level: typeof e.level === 'number' ? e.level : 1,
      date: typeof e.date === 'string' ? e.date : '',
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

function saveHighScores(list) {
  safeSetJSON(HIGHSCORES_KEY, list);
}

function loadBestStats() {
  const data = safeGetJSON(STATS_KEY, null);
  if (!data || typeof data !== 'object') return { bestCombo: 0, maxLines: 0 };
  return {
    bestCombo: typeof data.bestCombo === 'number' ? data.bestCombo : 0,
    maxLines: typeof data.maxLines === 'number' ? data.maxLines : 0,
  };
}

function saveBestStats(stats) {
  safeSetJSON(STATS_KEY, stats);
}

function qualifiesForHighScore(s) {
  if (highScores.length < 5) return true;
  return s > highScores[highScores.length - 1].score;
}

function addHighScore(name, s, l, lvl) {
  const entry = {
    name: (name || 'AAA').slice(0, 12),
    score: s,
    lines: l,
    level: lvl,
    date: new Date().toISOString().slice(0, 10),
  };
  highScores.push(entry);
  highScores.sort((a, b) => b.score - a.score);
  highScores = highScores.slice(0, 5);
  saveHighScores(highScores);
  return entry;
}

function resetHighScores() {
  if (!confirm('¿Seguro que quieres borrar los récords y estadísticas guardadas?')) return;
  highScores = [];
  bestStats = { bestCombo: 0, maxLines: 0 };
  saveHighScores(highScores);
  saveBestStats(bestStats);
  renderScoreboard(startScoreboard);
  renderBestStats(startStats);
  renderScoreboard(gameoverScoreboard);
  renderBestStats(gameoverStats);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function renderScoreboard(el, highlightEntry) {
  if (!highScores.length) {
    el.innerHTML = '<p class="empty-scores">Sin puntuaciones aún</p>';
    return;
  }
  el.innerHTML = highScores.map((e, i) => {
    const isHighlight = highlightEntry === e;
    return `<div class="scoreboard-row${isHighlight ? ' highlight' : ''}">` +
      `<span class="rank">${i + 1}</span>` +
      `<span class="name">${escapeHtml(e.name)}</span>` +
      `<span class="score">${e.score.toLocaleString()}</span>` +
      `<span class="meta">L${e.level} · ${e.lines}L</span>` +
      `</div>`;
  }).join('');
}

function renderBestStats(el) {
  el.innerHTML =
    `<div class="stats-row"><span class="label">MEJOR COMBO</span><span class="value">${bestStats.bestCombo}</span></div>` +
    `<div class="stats-row"><span class="label">MÁS LÍNEAS</span><span class="value">${bestStats.maxLines}</span></div>`;
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
  return cleared;
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  const cleared = clearLines();
  if (cleared > 0) {
    combo++;
    if (combo > bestStats.bestCombo) {
      bestStats.bestCombo = combo;
      saveBestStats(bestStats);
    }
    if (cleared > bestStats.maxLines) {
      bestStats.maxLines = cleared;
      saveBestStats(bestStats);
    }
  } else {
    combo = 0;
  }
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = '#22222e';
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;

  gameoverScoreboard.classList.remove('hidden');
  gameoverStats.classList.remove('hidden');
  resetScoresBtn.classList.remove('hidden');
  renderScoreboard(gameoverScoreboard);
  renderBestStats(gameoverStats);

  if (qualifiesForHighScore(score)) {
    gameoverNewScore.classList.remove('hidden');
    nameInput.value = '';
    const finalScore = score, finalLines = lines, finalLevel = level;
    saveScoreBtn.onclick = () => {
      const name = nameInput.value.trim().slice(0, 12) || 'AAA';
      const entry = addHighScore(name, finalScore, finalLines, finalLevel);
      gameoverNewScore.classList.add('hidden');
      renderScoreboard(gameoverScoreboard, entry);
      renderScoreboard(startScoreboard);
    };
    nameInput.onkeydown = e => {
      if (e.code === 'Enter') saveScoreBtn.click();
    };
  } else {
    gameoverNewScore.classList.add('hidden');
  }

  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    gameoverNewScore.classList.add('hidden');
    gameoverScoreboard.classList.add('hidden');
    gameoverStats.classList.add('hidden');
    resetScoresBtn.classList.add('hidden');
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  started = true;
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  combo = 0;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  startScreen.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (!started) return;
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
startBtn.addEventListener('click', init);
resetScoresBtn.addEventListener('click', resetHighScores);
resetScoresStartBtn.addEventListener('click', resetHighScores);

highScores = loadHighScores();
bestStats = loadBestStats();
renderScoreboard(startScoreboard);
renderBestStats(startStats);
