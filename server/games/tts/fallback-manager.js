/**
 * Fallback Manager - TTS
 *
 * Bank lama game ini sudah dihapus dan AI worker/generator dicabut
 * permanen. Manager ini sekarang adaptor bank pohon bersama
 * (games/bank-pohon/): satu turunan kategori menjadi satu grup TTS,
 * petunjuknya petunjuk khusus per kata hasil kurasi manual di
 * kategori.json. Simpan otomatis dari runtime dimatikan (bank hanya
 * diisi manual).
 */

const { getAllTurunan } = require('../bank-pohon/loader');

// Papan TTS generator maksimal 50x50; kata jawaban dibatasi jauh di
// bawah itu supaya papan tetap terbaca di layar HP. Kata terpanjang
// di bank saat ini 12 huruf (PERPUSTAKAAN), jadi batas 15 tidak
// membuang kata apa pun, hanya menjaga kalau bank bertambah nanti.
const MIN_ANSWER_LENGTH = 3;
const MAX_ANSWER_LENGTH = 15;

// Jawaban untuk grid: huruf saja, tanda hubung/spasi dibuang
// (LUMBA-LUMBA -> LUMBALUMBA), sama seperti Cari Kata/TTS Tema.
function kataGrid(kata) {
  return String(kata).toUpperCase().replace(/[^A-Z]/g, '');
}

function turunanToGroup(turunan) {
  const seen = new Set();
  const words = [];
  for (const anggota of turunan.anggota) {
    const answer = kataGrid(anggota.kata);
    if (answer.length < MIN_ANSWER_LENGTH || answer.length > MAX_ANSWER_LENGTH) continue;
    if (!anggota.clue) continue;
    if (seen.has(answer)) continue;
    seen.add(answer);
    words.push({
      answer,
      // Generator TTS mewajibkan arah per kata; bergantian mendatar/
      // menurun supaya kata bisa saling bersilangan.
      direction: words.length % 2 === 0 ? 'across' : 'down',
      clue: anggota.clue
    });
  }
  return { name: turunan.nama, words };
}

function getAllFallbackGroups() {
  return getAllTurunan()
    .map(turunanToGroup)
    .filter(group => group.words.length >= 2);
}

function saveFallbackGroup() {
  return false;
}

// Pilih grup yang paling sedikit overlap sama used-words terbaru.
function pickFallbackGroup(usedWords = []) {
  const all = getAllFallbackGroups();
  if (all.length === 0) return null;

  const scored = all.map(group => {
    const overlap = group.words.filter(w => usedWords.includes(w.answer)).length;
    return { group, overlap };
  });

  const minOverlap = Math.min(...scored.map(s => s.overlap));
  const candidates = scored.filter(s => s.overlap === minOverlap);
  return candidates[Math.floor(Math.random() * candidates.length)].group;
}

function getTotalCount() {
  return getAllFallbackGroups().length;
}

module.exports = {
  getAllFallbackGroups,
  saveFallbackGroup,
  pickFallbackGroup,
  getTotalCount
};
