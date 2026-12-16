/**
 * Fallback Manager - Susun Kata Acak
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

function getAllFallbackWords() {
  return readBankFiles().filter(w => typeof w === 'string');
}

function saveFallbackWord() {
  return false;
}

function getTotalCount() {
  return getAllFallbackWords().length;
}

module.exports = {
  getAllFallbackWords,
  saveFallbackWord,
  getTotalCount
};
