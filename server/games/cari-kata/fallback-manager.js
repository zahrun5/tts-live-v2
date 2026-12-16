/**
 * Fallback Manager - Cari Kata
 *
 * Bank tema sekarang satu bank bersama berbentuk pohon kategori
 * (games/bank-pohon/): satu turunan = satu tema + daftar kata.
 * Isinya hanya kurasi manual; tidak ada AI worker yang mengisi bank,
 * dan file statis fallback-wordbank.json lama sudah dihapus.
 *
 * Nama fungsi ekspor dipertahankan sama seperti versi lama.
 * Anti-repeat sekarang berdasarkan id turunan, bukan teks tema.
 */

const bankPohon = require('../bank-pohon/loader');

function getAllFallbackGroups() {
  return bankPohon.getAllTurunan().map(t => ({
    id: t.id,
    theme: t.nama,
    words: t.anggota.map(a => a.kata)
  }));
}

// Bank hanya diisi manual lewat kategori.json, jadi simpan otomatis
// dari runtime dimatikan permanen.
function saveFallbackGroup() {
  return false;
}

// minWords: kalau dikasih, cuma pilih turunan yang jumlah katanya cukup
// buat level yang lagi dipakai (perilaku lama dipertahankan di loader).
function pickFallbackGroup(usedIds = [], minWords = 0) {
  return bankPohon.pickTema(usedIds, minWords);
}

function getTotalCount() {
  return bankPohon.getTotalCount();
}

module.exports = {
  getAllFallbackGroups,
  saveFallbackGroup,
  pickFallbackGroup,
  getTotalCount
};
