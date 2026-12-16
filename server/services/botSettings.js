// services/botSettings.js
// Pengaturan Ghost Bot per pengguna: bawaan, normalisasi, validasi rentang.
// Dipakai bersama oleh routes/api.js (simpan/baca) dan services/room.js
// (memakai saat live), supaya aturan angkanya tidak dobel.

const BOT_DEFAULT_NAMES = ['Nindy', 'Rara', 'Sinta', 'Amel', 'Devi', 'Tiara', 'Nisa', 'Putri', 'Lala', 'Mega'];

const BOT_DEFAULTS = {
  enabled: true,
  // Bot menjawab setelah sekian detik tidak ada jawaban benar.
  answerAfterSec: 10,
  // Jeda minimum antar jawaban bot, supaya bot tidak memborong.
  cooldownSec: 10,
  // Maksimal jawaban bot per ronde. 0 = tanpa batas.
  maxPerRound: 0,
  // Anti-macet: 'off' | 'reveal' (buka satu jawaban) | 'skip' (skip soal).
  antiStuckMode: 'off',
  // Anti-macet jalan setelah sekian detik tanpa kemajuan sama sekali.
  antiStuckSec: 60,
  // Nama samaran bot, daftar pisah koma. Kosong = nama bawaan.
  names: ''
};

// Rentang yang diterima API. Di luar ini ditolak dengan pesan jelas.
const BOT_RANGES = {
  answerAfterSec: [5, 120],
  cooldownSec: [0, 120],
  maxPerRound: [0, 50],
  antiStuckSec: [15, 600]
};

const ANTI_STUCK_MODES = ['off', 'reveal', 'skip'];

function clampInt(value, [min, max], fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// Daftar nama bersih dari string pisah koma atau array. Maks 20 nama,
// tiap nama maks 24 karakter, tanpa duplikat.
function cleanBotNames(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(',');
  const seen = new Set();
  const names = [];
  for (const item of raw) {
    const name = String(item || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
    if (names.length >= 20) break;
  }
  return names;
}

// Gabungkan pengaturan tersimpan dengan bawaan, angka selalu di dalam rentang.
// Aman dipanggil dengan null/objek lama yang belum punya field bot.
function normalizeBotSettings(input) {
  const s = (input && typeof input === 'object') ? input : {};
  return {
    enabled: s.enabled !== false,
    answerAfterSec: clampInt(s.answerAfterSec, BOT_RANGES.answerAfterSec, BOT_DEFAULTS.answerAfterSec),
    cooldownSec: clampInt(s.cooldownSec, BOT_RANGES.cooldownSec, BOT_DEFAULTS.cooldownSec),
    maxPerRound: clampInt(s.maxPerRound, BOT_RANGES.maxPerRound, BOT_DEFAULTS.maxPerRound),
    antiStuckMode: ANTI_STUCK_MODES.includes(s.antiStuckMode) ? s.antiStuckMode : BOT_DEFAULTS.antiStuckMode,
    antiStuckSec: clampInt(s.antiStuckSec, BOT_RANGES.antiStuckSec, BOT_DEFAULTS.antiStuckSec),
    names: cleanBotNames(s.names).join(', ')
  };
}

// Validasi input dari dashboard. Return { ok, value } atau { ok:false, error }.
// Field yang tidak dikirim memakai nilai lama (current), bukan bawaan.
function validateBotSettings(input, current) {
  const s = (input && typeof input === 'object') ? input : {};
  const base = normalizeBotSettings(current);
  const merged = { ...base };

  if (s.enabled !== undefined) {
    if (typeof s.enabled !== 'boolean') return { ok: false, error: 'Bot aktif harus ya/tidak' };
    merged.enabled = s.enabled;
  }
  for (const field of Object.keys(BOT_RANGES)) {
    if (s[field] === undefined) continue;
    const n = Number(s[field]);
    const [min, max] = BOT_RANGES[field];
    if (!Number.isFinite(n) || n < min || n > max) {
      return { ok: false, error: `${field} harus antara ${min} dan ${max}` };
    }
    merged[field] = Math.round(n);
  }
  if (s.antiStuckMode !== undefined) {
    if (!ANTI_STUCK_MODES.includes(s.antiStuckMode)) {
      return { ok: false, error: 'Mode anti-macet tidak dikenal' };
    }
    merged.antiStuckMode = s.antiStuckMode;
  }
  if (s.names !== undefined) {
    if (typeof s.names !== 'string' && !Array.isArray(s.names)) {
      return { ok: false, error: 'Nama bot harus teks pisah koma' };
    }
    merged.names = cleanBotNames(s.names).join(', ');
  }
  return { ok: true, value: normalizeBotSettings(merged) };
}

// Nama yang dipakai bot: daftar pengguna kalau ada, kalau kosong bawaan.
function botNamePool(settings) {
  const names = cleanBotNames(settings && settings.names);
  return names.length > 0 ? names : BOT_DEFAULT_NAMES;
}

module.exports = {
  BOT_DEFAULT_NAMES,
  BOT_DEFAULTS,
  BOT_RANGES,
  ANTI_STUCK_MODES,
  cleanBotNames,
  normalizeBotSettings,
  validateBotSettings,
  botNamePool
};
