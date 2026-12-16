/**
 * Pembuat ronde Sambung Kata dari bank lokal.
 *
 * Menggantikan ai-letter-generator.js yang dicabut permanen: tidak
 * ada lagi set huruf karangan AI. Ronde hanya dibangun dari grup bank
 * lokal (fallback-manager) kalau nanti diisi kurasi manual; selama
 * bank kosong, kembalikan { success: false, error } yang rapi --
 * game istirahat, rotasi melewatinya.
 */

const fs = require('fs');
const path = require('path');
const { generateTTS } = require('./generator');
const { pickFallbackGroup } = require('./fallback-manager');

const PUZZLE_PATH = path.join(__dirname, 'puzzle.json');
const USED_BASE_LETTERS_FILE = path.join(__dirname, 'used-base-letters.json');

const USED_HISTORY_LIMIT = 2000;

function loadUsedBaseLetters() {
  try {
    if (!fs.existsSync(USED_BASE_LETTERS_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(USED_BASE_LETTERS_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function saveUsedBaseLetters(used, newOne) {
  const merged = [...used, newOne].slice(-USED_HISTORY_LIMIT);
  fs.writeFileSync(USED_BASE_LETTERS_FILE, JSON.stringify(merged, null, 2), 'utf8');
}

async function generateNewRound() {
  const usedBaseLetters = loadUsedBaseLetters();

  const group = pickFallbackGroup(usedBaseLetters);
  if (!group) {
    return { success: false, error: 'Bank Sambung Kata masih kosong, Sambung Kata istirahat dulu' };
  }

  const result = generateTTS({ words: group.words }, { verbose: false });
  if (!result.success) {
    return { success: false, error: `Bank gagal ditempatkan: ${result.error}` };
  }

  result.puzzle.baseLetters = group.baseLetters;
  fs.writeFileSync(PUZZLE_PATH, JSON.stringify(result.puzzle, null, 2), 'utf8');
  saveUsedBaseLetters(usedBaseLetters, group.baseLetters);
  console.log(`✓ [Sambung Kata] Pakai bank: "${group.name || group.baseLetters}"`);
  return { success: true, puzzle: result.puzzle, source: `bank:${group.name || group.baseLetters}` };
}

module.exports = { generateNewRound };
