/**
 * Fallback Manager - Susun Kata Acak (adaptor bank pohon)
 *
 * Sumber kata: bank pohon bersama (server/games/bank-pohon), diratakan
 * lewat getAllWords(). Huruf Hilang ikut hidup karena game itu membaca
 * loadWordbank() dari word-bank.js, yang membaca manager ini.
 *
 * Saringan kesulitan: hanya kata 4-8 huruf. Kata 3 huruf terlalu ambigu
 * kalau diacak/dibolongin, kata 9+ huruf bikin penonton turun (keluhan
 * live pemilik). Kata bertanda hubung sudah dinormalkan loader jadi
 * huruf saja (LUMBA-LUMBA -> LUMBALUMBA, 10 huruf, ikut tersaring keluar).
 *
 * Bank lama dan AI worker sudah dicabut permanen. Simpan otomatis dari
 * runtime dimatikan: bank hanya diisi kurasi manual di bank pohon.
 * Ekspor dipertahankan sama seperti sebelumnya.
 */

const { getAllWords } = require('../bank-pohon/loader');

const MIN_LEN = 4;
const MAX_LEN = 8;

function getAllFallbackWords() {
  return getAllWords().filter(
    w => /^[A-Z]+$/.test(w) && w.length >= MIN_LEN && w.length <= MAX_LEN
  );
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
