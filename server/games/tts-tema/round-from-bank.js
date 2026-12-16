/**
 * Pembuat ronde TTS Tema dari bank pohon.
 *
 * Menggantikan ai-theme-generator.js yang dicabut permanen: tema dan
 * kata hanya diambil dari bank bersama (games/bank-pohon/) hasil
 * kurasi manual, lalu ditempatkan ke grid menyilang pakai
 * word-placement.js yang sama seperti sebelumnya. Kalau stok turunan
 * kosong atau tidak ada yang muat, kembalikan { success: false,
 * error } yang rapi -- game istirahat, rotasi melewatinya.
 */

const fs = require('fs');
const path = require('path');
const { placeWords } = require('./word-placement');
const { normalizeGrid } = require('./grid-normalization');
const { validateTTS } = require('./validator');
const { pickFallbackGroup } = require('./fallback-manager');

const PUZZLE_PATH = path.join(__dirname, 'puzzle.json');
const USED_THEMES_FILE = path.join(__dirname, 'used-themes.json');

const USED_HISTORY_LIMIT = 40;
const MIN_WORDS = 4;

// Bangun input untuk word-placement (direction gantian across/down
// biar visual grid-nya nggak monoton).
function buildPlacementInput(words) {
  const shuffled = [...words];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.map((word, i) => ({
    answer: word,
    direction: i % 2 === 0 ? 'across' : 'down'
  }));
}

// Coba beberapa susunan acak lalu pilih grid yang paling "gemuk" (kotak
// terbesar di layar HP), sama seperti versi lama.
const PLACEMENT_TRIES = 20;
const REF_W = 9, REF_H = 12;

function gridScore(rows, cols) {
  return Math.max(
    Math.min(REF_W / cols, REF_H / rows),
    Math.min(REF_W / rows, REF_H / cols)
  );
}

function placeBest(words) {
  let best = null;
  let lastError = null;
  for (let i = 0; i < PLACEMENT_TRIES; i++) {
    const placementResult = placeWords(buildPlacementInput(words), { maxGridSize: 50 });
    if (!placementResult.success) { lastError = placementResult.error; continue; }
    const normalized = normalizeGrid(placementResult.placement);
    const validation = validateTTS(normalized);
    if (!validation.valid) { lastError = validation.reason; continue; }
    const score = gridScore(normalized.rows, normalized.cols);
    if (!best || score > best.score) best = { normalized, score };
  }
  return best ? { success: true, normalized: best.normalized } : { success: false, error: lastError };
}

function writePuzzle(theme, normalized, sourceWords) {
  const words = normalized.words.map(w => {
    const { clue, ...rest } = w; // pastikan tidak ada clue yang ikut
    return { ...rest, found: false };
  });

  const puzzle = {
    theme,
    rows: normalized.rows,
    cols: normalized.cols,
    words,
    sourceWords, // untuk validasi jawaban (supaya konsisten dengan input)
    createdAt: new Date().toISOString()
  };
  fs.writeFileSync(PUZZLE_PATH, JSON.stringify(puzzle, null, 2), 'utf8');
  return puzzle;
}

// Riwayat anti-repeat sekarang berisi id turunan bank pohon.
function loadUsedThemes() {
  try {
    if (!fs.existsSync(USED_THEMES_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(USED_THEMES_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error('Gagal baca used-themes.json, mulai dari kosong:', e.message);
    return [];
  }
}

function saveUsedThemes(used, newOne) {
  const merged = [...used, newOne].slice(-USED_HISTORY_LIMIT);
  fs.writeFileSync(USED_THEMES_FILE, JSON.stringify(merged, null, 2), 'utf8');
}

async function generateNewRound() {
  const usedIds = loadUsedThemes();
  let lastError = null;

  const MAX_BANK_ATTEMPTS = 5;
  for (let i = 0; i < MAX_BANK_ATTEMPTS; i++) {
    const group = pickFallbackGroup(usedIds, MIN_WORDS);
    if (!group) break;

    const placed = placeBest(group.words);
    if (!placed.success) {
      lastError = placed.error;
      continue;
    }
    const normalized = placed.normalized;

    saveUsedThemes(usedIds, group.id);
    const puzzle = writePuzzle(group.theme, normalized, group.words);
    console.log(`✓ [TTS Tema] Berhasil pakai bank pohon "${group.theme}" (${puzzle.words.length} kata)`);
    return { success: true, puzzle, source: `bank-pohon:${group.id}` };
  }

  return {
    success: false,
    error: lastError
      ? `Bank pohon nggak ada yang cocok. Error terakhir: ${lastError}`
      : 'Bank pohon masih kosong, TTS Tema istirahat dulu'
  };
}

module.exports = { generateNewRound };
