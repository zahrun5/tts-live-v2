/**
 * Fallback Manager - Lengkapi Kalimat (adaptor bank kurasi)
 *
 * Sumber soal: bank-pohon/lengkapi.json (kurasi manual, satu bank
 * bersama yang ikut tersalin ke room saat BANK_VERSION naik).
 * Bentuk entri: { sentence: "... ____ ...", answers: [...] },
 * answers[0] = bentuk yang ditampilkan saat terjawab.
 *
 * Bank lama sudah dihapus, tidak ada AI saat live. Ekspor dan
 * bentuk entri hasil (key/sentence/answers/norms/pos/tokens)
 * dipertahankan sama seperti sebelumnya.
 */

const fs = require('fs');
const path = require('path');

const BANK_FILE = path.join(__dirname, '..', 'bank-pohon', 'lengkapi.json');
const BLANK = '____';

function normalizeWord(word) {
  return String(word || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

// Posisi kata kosong di kalimat: 'awal' | 'tengah' | 'akhir'
function blankPosition(sentence) {
  const idx = sentence.indexOf(BLANK);
  const before = sentence.slice(0, idx).trim();
  const after = sentence.slice(idx + BLANK.length).replace(/[\s.,!?;:"')\]]+/g, '');
  if (!before) return 'awal';
  if (!after) return 'akhir';
  return 'tengah';
}

// Semua kata yang tampil di kalimat (tanpa kata kosongnya), huruf besar.
function tokenize(sentence) {
  const words = sentence.replace(BLANK, ' ').toUpperCase().match(/[A-Z]+/g) || [];
  return new Set(words);
}

function buildEntry(raw) {
  const sentence = String(raw.sentence || '').replace(/_{3,}/g, BLANK).replace(/\s+/g, ' ').trim();
  const answers = (raw.answers || []).map(a => String(a).trim()).filter(Boolean);
  // Wajib tepat 1 kata kosong dan minimal 1 jawaban
  if (sentence.split(BLANK).length !== 2 || answers.length === 0) return null;
  return {
    key: normalizeWord(sentence),
    sentence,
    answers,                          // bentuk tampil (answers[0] = utama)
    norms: answers.map(normalizeWord), // bentuk pembanding
    pos: blankPosition(sentence),
    tokens: tokenize(sentence)
  };
}

function getAllEntries() {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(BANK_FILE, 'utf8'));
  } catch (e) {
    return []; // bank belum ada = stok kosong, bukan error
  }
  if (!Array.isArray(data)) return [];
  const all = [];
  const seen = new Set();
  for (const raw of data) {
    const entry = buildEntry(raw);
    if (!entry || seen.has(entry.key)) continue;
    seen.add(entry.key);
    all.push(entry);
  }
  return all;
}

function getTotalCount() {
  return getAllEntries().length;
}

module.exports = { BLANK, normalizeWord, getAllEntries, getTotalCount };
