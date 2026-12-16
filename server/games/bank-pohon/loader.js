/**
 * Bank Pohon - pembaca bank soal bersama
 *
 * Satu bank untuk Family 100, Cari Kata, dan TTS Tema, berbentuk pohon:
 * kategori induk -> turunan -> anggota (lihat kategori.json).
 * Contoh: induk "Kendaraan" -> turunan "Kendaraan Berat" -> anggota
 * ["TRUK", "TRAKTOR", ...].
 *
 * Isi bank HANYA dari kurasi manual yang sudah dicek pemilik.
 * Tidak ada AI worker / generator soal lagi: kalau stok turunan kosong,
 * fungsi pick mengembalikan null dan game istirahat, bukan mengarang soal.
 *
 * Anggota boleh string ("TRUK") atau objek { kata: "TRUK", clue: "..." }
 * untuk game yang butuh petunjuk per kata.
 * Turunan boleh punya field "pertanyaan" (dipakai Family 100); kalau
 * kosong, pertanyaan dibuat dari nama turunan.
 *
 * Anti-repeat memakai id turunan: game menyimpan id yang sudah dipakai
 * di file used-*.json masing-masing, lalu menyerahkannya ke fungsi pick.
 */

const fs = require('fs');
const path = require('path');

const KATEGORI_PATH = path.join(__dirname, 'kategori.json');

// Cache: bank tidak berubah di runtime (sama seperti fallback-manager lama).
let _cache = null;

function loadBank(forceRefresh = false) {
  if (!forceRefresh && _cache) return _cache;
  let bank = { versi: null, induk: [] };
  try {
    const data = JSON.parse(fs.readFileSync(KATEGORI_PATH, 'utf8'));
    if (data && Array.isArray(data.induk)) bank = data;
  } catch (e) {
    console.error('[Bank Pohon] Gagal baca kategori.json, bank dianggap kosong:', e.message);
  }
  _cache = bank;
  return bank;
}

function clearCache() {
  _cache = null;
}

function normalizeAnggota(anggota) {
  if (typeof anggota === 'string') {
    const kata = anggota.trim();
    return kata ? { kata, clue: null } : null;
  }
  if (anggota && typeof anggota === 'object') {
    const kata = String(anggota.kata || '').trim();
    if (!kata) return null;
    return { kata, clue: anggota.clue ? String(anggota.clue) : null };
  }
  return null;
}

// Semua turunan yang punya minimal 1 anggota, diratakan dari semua induk.
// Bentuk: { id, nama, pertanyaan, indukId, indukNama, anggota: [{kata, clue}] }
function getAllTurunan() {
  const bank = loadBank();
  const hasil = [];
  for (const induk of bank.induk) {
    if (!induk || !Array.isArray(induk.turunan)) continue;
    for (const turunan of induk.turunan) {
      if (!turunan || !turunan.id || !Array.isArray(turunan.anggota)) continue;
      const anggota = turunan.anggota.map(normalizeAnggota).filter(Boolean);
      if (anggota.length === 0) continue;
      hasil.push({
        id: String(turunan.id),
        nama: String(turunan.nama || turunan.id),
        pertanyaan: turunan.pertanyaan ? String(turunan.pertanyaan) : null,
        indukId: induk.id ? String(induk.id) : null,
        indukNama: induk.nama ? String(induk.nama) : null,
        anggota
      });
    }
  }
  return hasil;
}

function getTotalCount() {
  return getAllTurunan().length;
}

// Pilih 1 turunan acak yang id-nya belum ada di usedIds. Kalau semua
// sudah kepakai, mulai siklus dari awal (pola lama). Bank kosong -> null.
function pickTurunan(usedIds = [], minAnggota = 0) {
  let semua = getAllTurunan();
  if (semua.length === 0) return null;

  if (minAnggota > 0) {
    const cukup = semua.filter(t => t.anggota.length >= minAnggota);
    if (cukup.length > 0) semua = cukup;
    // Kalau tidak ada yang cukup anggota, tetap coba semua; penempatan
    // grid yang memutuskan berhasil/gagal (pola lama Cari Kata).
  }

  const used = new Set((usedIds || []).map(String));
  const belum = semua.filter(t => !used.has(t.id));
  const pool = belum.length > 0 ? belum : semua;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Family 100: { id, question, answers }
function pickFamily100(usedIds = []) {
  const turunan = pickTurunan(usedIds);
  if (!turunan) return null;
  return {
    id: turunan.id,
    question: turunan.pertanyaan || `Sebutkan ${turunan.nama.toLowerCase()}`,
    answers: turunan.anggota.map(a => a.kata)
  };
}

// Kata untuk grid: huruf saja. Tanda hubung/spasi dibuang supaya tidak
// ada sel "-" di grid (LUMBA-LUMBA -> LUMBALUMBA). Pencocokan jawaban
// chat juga menormalkan dengan cara yang sama, jadi penonton boleh
// mengetik dengan atau tanpa tanda hubung.
function kataGrid(kata) {
  return String(kata).toUpperCase().replace(/[^A-Z]/g, '');
}

// Cari Kata / TTS Tema: { id, theme, words }
function pickTema(usedIds = [], minWords = 0) {
  const turunan = pickTurunan(usedIds, minWords);
  if (!turunan) return null;
  const words = [...new Set(turunan.anggota.map(a => kataGrid(a.kata)).filter(w => w.length >= 3))];
  return {
    id: turunan.id,
    theme: turunan.nama,
    words
  };
}

// Semua kata anggota dari semua turunan, diratakan dan tanpa duplikat.
// Disiapkan untuk game kata polos (Susun Kata Acak / Huruf Hilang) kalau
// nanti mau diberi makan dari bank yang sama.
function getAllWords() {
  const kata = new Set();
  for (const turunan of getAllTurunan()) {
    for (const a of turunan.anggota) { const w = kataGrid(a.kata); if (w.length >= 3) kata.add(w); }
  }
  return [...kata];
}

module.exports = {
  loadBank,
  clearCache,
  getAllTurunan,
  getTotalCount,
  pickTurunan,
  pickFamily100,
  pickTema,
  getAllWords
};
