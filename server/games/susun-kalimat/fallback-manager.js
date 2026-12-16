/**
 * Fallback Manager - Susun Kalimat (adaptor bank kurasi)
 *
 * Sumber soal: bank-pohon/kalimat.json (kurasi manual, satu bank
 * bersama yang ikut tersalin ke room saat BANK_VERSION naik).
 * Bentuk entri: { sentence, words }.
 *
 * Bank lama dan AI worker/generator sudah dicabut permanen. Simpan
 * otomatis dari runtime dimatikan: bank hanya diisi manual.
 * Ekspor dipertahankan sama seperti sebelumnya.
 */

const fs = require('fs');
const path = require('path');

const BANK_FILE = path.join(__dirname, '..', 'bank-pohon', 'kalimat.json');

function getAllFallbackSentences() {
  try {
    const data = JSON.parse(fs.readFileSync(BANK_FILE, 'utf8'));
    if (!Array.isArray(data)) return [];
    return data.filter(s =>
      s && typeof s.sentence === 'string' &&
      Array.isArray(s.words) && s.words.length >= 3);
  } catch (e) {
    return []; // bank belum ada = stok kosong, bukan error
  }
}

function saveFallbackSentence() {
  return false;
}

function pickFallbackSentence(usedSentences) {
  const all = getAllFallbackSentences();
  if (all.length === 0) return null;

  const used = Array.isArray(usedSentences) ? usedSentences : [];
  const notUsed = all.filter(s => !used.includes(s.sentence));
  if (notUsed.length > 0) return notUsed[0];
  return all[0];
}

// Ambil beberapa kalimat sekaligus buat 1 ronde, tanpa duplikat.
// Bank kosong -> [] (ronde gagal rapi di index.js).
function pickFallbackSentences(usedSentences, count) {
  const all = getAllFallbackSentences();
  if (all.length === 0) return [];

  const used = Array.isArray(usedSentences) ? usedSentences : [];
  const notUsed = all.filter(s => !used.includes(s.sentence));
  const pool = notUsed.length >= count ? notUsed : all;

  const poolCopy = [...pool];
  const picked = [];
  while (picked.length < count && poolCopy.length > 0) {
    const idx = Math.floor(Math.random() * poolCopy.length);
    picked.push(poolCopy.splice(idx, 1)[0]);
  }
  return picked;
}

function getTotalCount() {
  return getAllFallbackSentences().length;
}

module.exports = {
  getAllFallbackSentences,
  saveFallbackSentence,
  pickFallbackSentence,
  pickFallbackSentences,
  getTotalCount
};
