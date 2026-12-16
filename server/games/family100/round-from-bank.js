/**
 * Pembuat ronde Family 100 dari bank pohon.
 *
 * Menggantikan ai-question-generator.js yang dicabut permanen:
 * soal hanya diambil dari bank bersama (games/bank-pohon/) hasil
 * kurasi manual. Kalau stok turunan kosong, kembalikan
 * { success: false, error } yang rapi -- game istirahat, rotasi
 * melewatinya, tidak ada soal karangan.
 */

const fs = require('fs');
const path = require('path');
const { pickFallbackQuestion } = require('./fallback-manager');

const QUESTION_PATH = path.join(__dirname, 'question.json');
const USED_QUESTIONS_FILE = path.join(__dirname, 'used-questions.json');

const USED_HISTORY_LIMIT = 2000;
const BOARD_SLOTS = 7;

function generatePoints(count) {
  const points = [];
  const max = 30;
  const min = 3;
  if (count <= 1) return [max];
  for (let i = 0; i < count; i++) {
    const p = Math.round(max - ((max - min) * i / (count - 1)));
    points.push(p);
  }
  return points;
}

// Riwayat anti-repeat sekarang berisi id turunan bank pohon.
function loadUsedQuestions() {
  try {
    if (!fs.existsSync(USED_QUESTIONS_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(USED_QUESTIONS_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function saveUsedQuestions(used, newOne) {
  const merged = [...used, newOne].slice(-USED_HISTORY_LIMIT);
  fs.writeFileSync(USED_QUESTIONS_FILE, JSON.stringify(merged, null, 2), 'utf8');
}

function buildQuestion(question, answers) {
  const points = generatePoints(answers.length);
  const answerList = answers.map((text, i) => ({
    id: i,
    text,
    points: points[i],
    found: false,
    foundBy: null
  }));

  const state = {
    question,
    answers: answerList,
    board: Array(BOARD_SLOTS).fill(null),
    boardSlots: BOARD_SLOTS
  };

  fs.writeFileSync(QUESTION_PATH, JSON.stringify(state, null, 2), 'utf8');
  return state;
}

async function generateNewRound() {
  const usedIds = loadUsedQuestions();
  const pick = pickFallbackQuestion(usedIds);
  if (!pick) {
    return { success: false, error: 'Bank pohon masih kosong, Family 100 istirahat dulu' };
  }

  saveUsedQuestions(usedIds, pick.id);
  const state = buildQuestion(pick.question, pick.answers);
  console.log(`✓ [Family100 Game] Pakai bank pohon: "${pick.question}"`);
  return { success: true, state, source: `bank-pohon:${pick.id}` };
}

module.exports = {
  generateNewRound,
  BOARD_SLOTS
};
