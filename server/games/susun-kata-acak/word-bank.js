/**
 * Word Bank - Susun Kata Acak
 *
 * Sumber kata: bank lokal (fallback-manager, folder fallback/) kalau
 * nanti diisi kurasi manual, ditambah file statis fallback-wordbank.json
 * kalau masih ada. Bank lama dan AI worker sudah dicabut permanen;
 * selama stok kosong, loadWordbank mengembalikan [] dan pickNextWord
 * mengembalikan null -- game istirahat, tidak crash.
 * Huruf Hilang ikut memakai loadWordbank dari sini.
 */

const fs = require('fs');
const path = require('path');
const { getAllFallbackWords } = require('./fallback-manager');

const WORDBANK_PATH = path.join(__dirname, 'fallback-wordbank.json');
const USED_WORDS_PATH = path.join(__dirname, 'used-words.json');
const USED_HISTORY_LIMIT = 900;

function loadWordbank() {
  let staticWords = [];
  try {
    const data = JSON.parse(fs.readFileSync(WORDBANK_PATH, 'utf8'));
    if (Array.isArray(data)) staticWords = data.filter(w => typeof w === 'string');
  } catch (e) {
    staticWords = []; // file statis sudah dihapus = stok dari bank lokal saja
  }
  const bankWords = getAllFallbackWords();
  return Array.from(new Set([...staticWords, ...bankWords]));
}

function loadUsedWords() {
  try {
    if (!fs.existsSync(USED_WORDS_PATH)) return [];
    const data = JSON.parse(fs.readFileSync(USED_WORDS_PATH, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error('⚠️ [Susun Kata Acak] Gagal baca used-words.json, mulai dari kosong:', e.message);
    return [];
  }
}

function saveUsedWords(used) {
  try {
    fs.writeFileSync(USED_WORDS_PATH, JSON.stringify(used.slice(-USED_HISTORY_LIMIT), null, 2), 'utf8');
  } catch (e) {
    console.error('⚠️ [Susun Kata Acak] Gagal simpan used-words.json:', e.message);
  }
}

/**
 * Ambil 1 kata baru yang belum kepakai di slot lain dan belum ada di
 * riwayat used-words terbaru. Bank kosong -> null.
 */
function pickNextWord(excludeWords = []) {
  const bank = loadWordbank();
  if (bank.length === 0) return null;
  const used = loadUsedWords();
  const excludeSet = new Set(excludeWords.map(w => String(w).toUpperCase()));

  let candidates = bank.filter(w => !used.includes(w) && !excludeSet.has(w));
  if (candidates.length === 0) {
    candidates = bank.filter(w => !excludeSet.has(w));
  }
  if (candidates.length === 0) {
    candidates = bank;
  }

  const word = candidates[Math.floor(Math.random() * candidates.length)];
  saveUsedWords([...used, word]);
  return word;
}

/**
 * Acak huruf 1 kata. Dijamin hasilnya beda dari kata asli (kecuali kata
 * cuma 1 huruf unik berulang semua).
 */
function scrambleWord(word) {
  const letters = String(word).split('');
  let attempt = 0;
  let scrambled = word;

  while (scrambled === word && attempt < 20) {
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    scrambled = letters.join('');
    attempt++;
  }

  return scrambled;
}

module.exports = { pickNextWord, scrambleWord, loadWordbank };
