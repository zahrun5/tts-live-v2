/**
 * Pembuat ronde Cari Kata dari bank pohon.
 *
 * Menggantikan ai-word-generator.js yang dicabut permanen: tema dan
 * kata hanya diambil dari bank bersama (games/bank-pohon/) hasil
 * kurasi manual, lalu ditempatkan ke grid pakai grid-placement.js
 * yang sama seperti sebelumnya. Kalau stok turunan kosong atau tidak
 * ada yang muat di grid, kembalikan { success: false, error } yang
 * rapi -- game istirahat, rotasi melewatinya.
 */

const fs = require('fs');
const path = require('path');
const { placeWithFallbackDrop } = require('./grid-placement');
const { pickFallbackGroup } = require('./fallback-manager');

const PUZZLE_PATH = path.join(__dirname, 'puzzle.json');
const USED_THEMES_FILE = path.join(__dirname, 'used-themes.json');

const USED_HISTORY_LIMIT = 15;

// Level config: grid size, word count range, directions (sama seperti lama)
const LEVEL_CONFIG = {
  1: { size: 8, minWords: 8, maxWords: 10, wordLength: [3, 5], directions: 2 },
  2: { size: 10, minWords: 12, maxWords: 14, wordLength: [3, 8], directions: 4 },
  3: { size: 12, minWords: 16, maxWords: 18, wordLength: [3, 8], directions: 4 }
};

// Palet warna buat garis coretan tiap kata ketemu -- di-shuffle tiap ronde
// biar urutan warnanya nggak selalu sama.
const COLOR_PALETTE = [
  '#5eead4', '#f5b942', '#f472b6', '#8b6ef5',
  '#4ade80', '#60a5fa', '#fb923c', '#e879f9',
  '#facc15', '#38bdf8'
];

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

function assignColors(placedWords) {
  const shuffledColors = [...COLOR_PALETTE].sort(() => Math.random() - 0.5);
  return placedWords.map((w, i) => ({
    id: i,
    word: w.word,
    row: w.row,
    col: w.col,
    direction: w.direction,
    color: shuffledColors[i % shuffledColors.length],
    found: false
  }));
}

function writePuzzle(theme, placement, level = 2) {
  const puzzle = {
    theme,
    level,
    rows: placement.size,
    cols: placement.size,
    grid: placement.grid,
    words: assignColors(placement.words)
  };
  fs.writeFileSync(PUZZLE_PATH, JSON.stringify(puzzle, null, 2), 'utf8');
  return puzzle;
}

async function generateNewRound(level = 2) {
  const usedIds = loadUsedThemes();
  let lastError = null;

  // Coba beberapa kandidat bank (bukan cuma 1) -- kalau kandidat pertama
  // gagal ditempatkan, coba kandidat lain sebelum turun level. Kalau bank
  // belum punya turunan yang cukup besar buat level yang diminta, turun
  // ke level lebih kecil biar ronde tetap bisa jalan.
  const MAX_BANK_ATTEMPTS = 5;
  const levelsToTry = Object.keys(LEVEL_CONFIG)
    .map(Number)
    .filter(l => l <= level)
    .sort((a, b) => b - a); // dari level yang diminta, turun ke bawah

  for (const tryLevel of levelsToTry) {
    const tryConfig = LEVEL_CONFIG[tryLevel];

    const triedIds = [];
    for (let i = 0; i < MAX_BANK_ATTEMPTS; i++) {
      const group = pickFallbackGroup([...usedIds, ...triedIds], tryConfig.minWords);
      if (!group) break;
      triedIds.push(group.id);

      // Saring di depan: kata lebih panjang dari grid tidak akan muat,
      // jangan dibuang acak saat penempatan.
      const words = group.words.filter(w => w.length >= 3 && w.length <= tryConfig.size);
      if (words.length < tryConfig.minWords) continue;

      const placement = placeWithFallbackDrop(words, {
        size: tryConfig.size,
        minWords: tryConfig.minWords,
        directions: tryConfig.directions
      });

      if (placement.success) {
        saveUsedThemes(usedIds, group.id);
        const puzzle = writePuzzle(group.theme, placement, tryLevel);
        if (tryLevel !== level) {
          console.log(`⚠️  [Cari Kata] Bank level ${level} belum cukup terisi, turun ke level ${tryLevel}.`);
        }
        console.log(`✓ [Cari Kata] Berhasil pakai bank pohon "${group.theme}" (level ${tryLevel})`);
        return { success: true, puzzle, source: `bank-pohon:${group.id}`, level: tryLevel };
      }

      lastError = placement.error;
    }
  }

  return {
    success: false,
    error: lastError
      ? `Bank pohon nggak ada yang cocok. Error terakhir: ${lastError}`
      : 'Bank pohon masih kosong, Cari Kata istirahat dulu'
  };
}

module.exports = { generateNewRound, LEVEL_CONFIG };
