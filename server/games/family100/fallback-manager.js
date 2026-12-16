/**
 * Fallback Manager - Family 100
 *
 * Bank soal sekarang satu bank bersama berbentuk pohon kategori
 * (games/bank-pohon/), bukan lagi folder fallback/ per game.
 * Isinya hanya kurasi manual; tidak ada AI worker yang mengisi bank.
 *
 * Nama fungsi ekspor dipertahankan sama seperti versi lama supaya
 * index.js dan pemanggil lain tidak perlu berubah banyak.
 * Anti-repeat sekarang berdasarkan id turunan, bukan teks pertanyaan.
 */

const bankPohon = require('../bank-pohon/loader');

function getAllFallbackQuestions() {
  return bankPohon.getAllTurunan().map(t => ({
    id: t.id,
    question: t.pertanyaan || `Sebutkan ${t.nama.toLowerCase()}`,
    answers: t.anggota.map(a => a.kata)
  }));
}

// Bank hanya diisi manual lewat kategori.json, jadi simpan otomatis
// dari runtime dimatikan permanen.
function saveFallbackQuestion() {
  return false;
}

function pickFallbackQuestion(usedIds) {
  return bankPohon.pickFamily100(usedIds || []);
}

function getTotalCount() {
  return bankPohon.getTotalCount();
}

function clearCache() {
  bankPohon.clearCache();
}

module.exports = {
  getAllFallbackQuestions,
  saveFallbackQuestion,
  pickFallbackQuestion,
  getTotalCount,
  clearCache
};
