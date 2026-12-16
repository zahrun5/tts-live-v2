/**
 * Pembuat ronde TTS dari bank pohon.
 *
 * Menggantikan ai-question-generator.js yang dicabut permanen: tidak
 * ada lagi pool kata karangan AI. Ronde dibangun dari satu turunan
 * bank pohon bersama (lewat fallback-manager) dengan petunjuk khusus
 * per kata hasil kurasi manual; kalau tidak ada grup yang cocok,
 * kembalikan { success: false, error } yang rapi -- game istirahat,
 * rotasi melewatinya.
 */

const fs = require('fs');
const path = require('path');
const { generateTTSFromFile } = require('./generator');
const { pickFallbackGroup } = require('./fallback-manager');

const INPUT_FILE = path.join(__dirname, 'puzzle-input.json');
const OUTPUT_FILE = path.join(__dirname, 'puzzle.json');
const USED_WORDS_FILE = path.join(__dirname, 'used-words.json');

const USED_WORDS_HISTORY_LIMIT = 600;

function loadUsedWords() {
  try {
    if (!fs.existsSync(USED_WORDS_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(USED_WORDS_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error('Gagal baca used-words.json, mulai dari kosong:', e.message);
    return [];
  }
}

function saveUsedWords(usedWords, newAnswers) {
  const merged = [...usedWords, ...newAnswers];
  const trimmed = merged.slice(-USED_WORDS_HISTORY_LIMIT);
  fs.writeFileSync(USED_WORDS_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
}

async function generateNewPuzzle() {
  const usedWords = loadUsedWords();
  let lastError = null;

  // Coba beberapa kandidat bank -- kalau kandidat pertama gagal
  // ditempatkan, coba kandidat lain sebelum benar-benar nyerah.
  const MAX_BANK_ATTEMPTS = 5;
  for (let i = 0; i < MAX_BANK_ATTEMPTS; i++) {
    const fallbackGroup = pickFallbackGroup(usedWords);
    if (!fallbackGroup) break;

    fs.writeFileSync(INPUT_FILE, JSON.stringify({ words: fallbackGroup.words }, null, 2), 'utf8');
    const fallbackResult = generateTTSFromFile(INPUT_FILE, OUTPUT_FILE, { backup: true, verbose: false });

    if (fallbackResult.success) {
      saveUsedWords(usedWords, fallbackGroup.words.map((w) => w.answer));
      console.log(`✓ [TTS] Berhasil pakai bank "${fallbackGroup.name}"`);
      return { success: true, puzzle: fallbackResult.puzzle, source: `bank:${fallbackGroup.name}`, error: null };
    }

    lastError = fallbackResult.error;
  }

  return {
    success: false,
    puzzle: null,
    source: null,
    error: lastError
      ? `Bank TTS nggak ada yang cocok. Error terakhir: ${lastError}`
      : 'Bank TTS masih kosong, TTS istirahat dulu'
  };
}

module.exports = { generateNewPuzzle };
