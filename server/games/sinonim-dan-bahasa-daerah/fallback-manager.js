/**
 * Fallback Manager - Sinonim dan Bahasa Daerah (adaptor bank kurasi)
 *
 * Sumber soal: bank-pohon/sinonim.json (kurasi manual, satu bank
 * bersama yang ikut tersalin ke room saat BANK_VERSION naik).
 * Bentuk entri: { word, answers } -- word kata yang ditampilkan,
 * answers persamaan kata / arti yang diterima.
 *
 * Bank lama sudah dihapus. Simpan otomatis dari runtime tidak ada:
 * bank hanya diisi manual. Ekspor dipertahankan sama.
 */

const fs = require('fs');
const path = require('path');

const BANK_FILE = path.join(__dirname, '..', 'bank-pohon', 'sinonim.json');

function normalizeWord(word) {
  return String(word || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function getAllEntries() {
  try {
    const data = JSON.parse(fs.readFileSync(BANK_FILE, 'utf8'));
    if (!Array.isArray(data)) return [];
    return data
      .map(e => ({
        word: normalizeWord(e.word),
        answers: (e.answers || []).map(r => normalizeWord(r)).filter(Boolean)
      }))
      .filter(e => e.word && e.answers.length > 0);
  } catch (e) {
    return []; // bank belum ada = stok kosong, bukan error
  }
}

function getTotalCount() {
  return getAllEntries().length;
}

module.exports = {
  normalizeWord,
  getAllEntries,
  getTotalCount
};
