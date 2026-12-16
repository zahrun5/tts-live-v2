/**
 * Fallback Manager - Susun Kalimat
 *
 * Bank lama game ini sudah dihapus dan AI worker/generator dicabut
 * permanen. Manager ini hanya membaca bank lokal (folder fallback/)
 * kalau nanti diisi kurasi manual; selama folder/file tidak ada,
 * semua fungsi aman: pick mengembalikan null, daftar kosong, total 0.
 * Simpan otomatis dari runtime dimatikan (bank hanya diisi manual).
 */

const fs = require('fs');
const path = require('path');

const FALLBACK_DIR = path.join(__dirname, 'fallback');

function readBankFiles() {
  let files = [];
  try {
    files = fs.readdirSync(FALLBACK_DIR).filter(f => f.endsWith('.json')).sort();
  } catch (e) {
    return []; // folder bank belum ada = stok kosong, bukan error
  }
  let all = [];
  for (const file of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(FALLBACK_DIR, file), 'utf8'));
      if (Array.isArray(data)) all = all.concat(data);
    } catch (e) {
      console.error(`Gagal baca fallback file ${file}:`, e.message);
    }
  }
  return all;
}

function getAllFallbackSentences() {
  return readBankFiles();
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
