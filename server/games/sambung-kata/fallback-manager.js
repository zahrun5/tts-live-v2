/**
 * Fallback Manager - Sambung Kata (adaptor bank pohon)
 *
 * Sambung Kata menampilkan roda huruf (baseLetters) ke penonton, lalu
 * kata-kata ronde disusun bersilangan di grid. Kata ronde harus bisa
 * dibentuk dari huruf roda itu, jadi grup tidak bisa diambil mentah
 * dari satu turunan kategori.
 *
 * Adaptor ini membentuk grup dari bank pohon yang sama:
 * - Kata dasar = anggota bank 8-12 huruf yang punya cukup kata turunan.
 * - Kata ronde = anggota bank lain (4-8 huruf) yang hurufnya muat di
 *   dalam kata dasar (multiset: huruf dobel di kata dasar boleh
 *   dipakai dobel, selebihnya tidak).
 * - Satu ronde maksimal 10 kata, dipilih yang hurufnya paling banyak
 *   bersilangan supaya generator papan punya peluang menempatkan
 *   semuanya. Kata dasar yang sama diulang dengan pilihan kata yang
 *   bergeser (siklus), jadi roda huruf yang sama tidak selalu berisi
 *   kata yang sama persis.
 *
 * Bank lama dan AI worker sudah dicabut permanen. Tidak ada soal
 * karangan: semua kata berasal dari bank pohon kurasi manual.
 * Simpan otomatis dari runtime dimatikan. Ekspor dipertahankan sama
 * seperti sebelumnya: getAllFallbackGroups, saveFallbackGroup,
 * pickFallbackGroup, getTotalCount.
 */

const { getAllTurunan } = require('../bank-pohon/loader');

const MIN_BASE_LENGTH = 8;
const MAX_BASE_LENGTH = 12;
const MIN_WORD_LENGTH = 4;
const MAX_WORD_LENGTH = 8;
const MIN_WORDS_PER_GROUP = 8;
const MAX_WORDS_PER_GROUP = 10;

function kataGrid(kata) {
  return String(kata).toUpperCase().replace(/[^A-Z]/g, '');
}

function hitungHuruf(kata) {
  const hitung = {};
  for (const ch of kata) hitung[ch] = (hitung[ch] || 0) + 1;
  return hitung;
}

// Kata muat dibentuk dari huruf dasar? (multiset)
function muatDiDasar(kata, hitungDasar) {
  const hitung = hitungHuruf(kata);
  return Object.entries(hitung).every(
    ([ch, n]) => (hitungDasar[ch] || 0) >= n
  );
}

// Hash kecil deterministik, buat menggeser pilihan kata per siklus
// tanpa acak murni (hasilnya stabil dan bisa dicek ulang).
function hashKata(teks) {
  let h = 0;
  for (let i = 0; i < teks.length; i++) {
    h = (h * 31 + teks.charCodeAt(i)) >>> 0;
  }
  return h;
}

// Semua kata bank unik + petunjuk pertamanya.
function semuaKataBank() {
  const peta = new Map();
  for (const turunan of getAllTurunan()) {
    for (const anggota of turunan.anggota) {
      const kata = kataGrid(anggota.kata);
      if (kata.length < MIN_WORD_LENGTH) continue;
      if (!peta.has(kata)) {
        peta.set(kata, anggota.clue || turunan.nama);
      }
    }
  }
  return peta;
}

// Kandidat kata dasar beserta kata-kata yang muat di dalamnya.
function kandidatDasar() {
  const peta = semuaKataBank();
  const semua = [...peta.keys()];
  const hasil = [];
  for (const dasar of semua) {
    if (dasar.length < MIN_BASE_LENGTH || dasar.length > MAX_BASE_LENGTH) {
      continue;
    }
    const hitungDasar = hitungHuruf(dasar);
    const turunan = semua.filter(
      kata =>
        kata !== dasar &&
        kata.length <= MAX_WORD_LENGTH &&
        muatDiDasar(kata, hitungDasar)
    );
    if (turunan.length >= MIN_WORDS_PER_GROUP) {
      hasil.push({ dasar, turunan, peta });
    }
  }
  return hasil;
}

// Pilih kata ronde: mulai dari kata yang digeser siklus, lalu tambah
// kata yang hurufnya paling banyak bersilangan dengan yang sudah
// terpilih, supaya graf persilangannya rapat.
function pilihKataRonde(kandidat, siklus) {
  const urut = [...kandidat.turunan].sort(
    (a, b) =>
      hashKata(`${kandidat.dasar}:${siklus}:${a}`) -
      hashKata(`${kandidat.dasar}:${siklus}:${b}`)
  );
  const terpilih = [urut[0]];
  const sisa = new Set(urut.slice(1));
  while (terpilih.length < MAX_WORDS_PER_GROUP && sisa.size > 0) {
    let terbaik = null;
    let skorTerbaik = -1;
    for (const kata of sisa) {
      const hurufKata = new Set(kata);
      let skor = 0;
      for (const lain of terpilih) {
        for (const ch of new Set(lain)) {
          if (hurufKata.has(ch)) skor++;
        }
      }
      // Sedikit bonus kata lebih panjang: lebih banyak sel silang.
      skor = skor * 10 + kata.length;
      if (skor > skorTerbaik) {
        skorTerbaik = skor;
        terbaik = kata;
      }
    }
    terpilih.push(terbaik);
    sisa.delete(terbaik);
  }
  return terpilih;
}

function kandidatKeGrup(kandidat, siklus) {
  const kataRonde = pilihKataRonde(kandidat, siklus)
    .sort((a, b) => b.length - a.length);
  return {
    name: kandidat.dasar,
    baseLetters: kandidat.dasar,
    words: kataRonde.map((answer, i) => ({
      answer,
      // Generator papan mewajibkan arah per kata; bergantian
      // mendatar/menurun supaya kata bisa saling bersilangan.
      direction: i % 2 === 0 ? 'across' : 'down',
      clue: kandidat.peta.get(answer) || kandidat.dasar
    }))
  };
}

function getAllFallbackGroups() {
  return kandidatDasar().map(kandidat => kandidatKeGrup(kandidat, 0));
}

function saveFallbackGroup() {
  return false;
}

// Pilih kata dasar yang paling jarang dipakai; siklus = berapa kali
// kata dasar itu sudah pernah keluar, buat menggeser pilihan katanya.
function pickFallbackGroup(usedBaseLetters) {
  const kandidat = kandidatDasar();
  if (kandidat.length === 0) return null;

  const used = Array.isArray(usedBaseLetters) ? usedBaseLetters : [];
  const jumlahPakai = dasar => used.filter(u => u === dasar).length;
  const minPakai = Math.min(...kandidat.map(k => jumlahPakai(k.dasar)));
  const pool = kandidat.filter(k => jumlahPakai(k.dasar) === minPakai);
  const terpilih = pool[Math.floor(Math.random() * pool.length)];
  return kandidatKeGrup(terpilih, jumlahPakai(terpilih.dasar));
}

function getTotalCount() {
  return kandidatDasar().length;
}

module.exports = {
  getAllFallbackGroups,
  saveFallbackGroup,
  pickFallbackGroup,
  getTotalCount
};
