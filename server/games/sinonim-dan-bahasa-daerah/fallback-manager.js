/**
 * Fallback Manager - Sinonim dan Bahasa Daerah
 *
 * Bank lama game ini sudah dihapus. Manager ini hanya membaca file
 * seed-*.json di folder fallback/ kalau nanti diisi kurasi manual;
 * selama folder/file tidak ada, daftar kosong dan total 0 (aman,
 * tidak throw). Tidak lagi bergantung ke paket glob.
 */

const fs = require('fs');
const path = require('path');

const FALLBACK_DIR = path.join(__dirname, 'fallback');

function normalizeWord(word) {
  return String(word || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function getAllEntries() {
  let files = [];
  try {
    files = fs.readdirSync(FALLBACK_DIR)
      .filter(f => /^seed-.*\.json$/.test(f))
      .sort()
      .map(f => path.join(FALLBACK_DIR, f));
  } catch (e) {
    return []; // folder bank belum ada = stok kosong, bukan error
  }
  const all = [];
  for (const file of files) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data)) {
        all.push(...data.map(e => ({
          word: normalizeWord(e.word),
          answers: (e.answers || []).map(r => normalizeWord(r))
        })));
      }
    } catch (e) {
      console.error('⚠️ [Bahasa Daerah] Gagal load', file, e.message);
    }
  }
  return all;
}

function getTotalCount() {
  return getAllEntries().length;
}

module.exports = {
  normalizeWord,
  getAllEntries,
  getTotalCount
};
