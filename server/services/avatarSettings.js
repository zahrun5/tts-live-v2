// services/avatarSettings.js
// Pengaturan avatar penonton per pengguna: bawaan, normalisasi, validasi.
// Dipakai bersama oleh routes/api.js (simpan/baca) dan services/room.js
// (memakai saat live), pola yang sama dengan services/botSettings.js.
//
// enabled = false berarti overlay tidak menggambar avatar penonton sama
// sekali. Game, komentar, dan skor tetap jalan seperti biasa.

const AVATAR_DEFAULTS = {
  enabled: true
};

// Gabungkan pengaturan tersimpan dengan bawaan.
// Aman dipanggil dengan null/objek lama yang belum punya field ini.
function normalizeAvatarSettings(input) {
  const s = (input && typeof input === 'object') ? input : {};
  return {
    enabled: s.enabled !== false
  };
}

// Validasi input dari dashboard. Return { ok, value } atau { ok:false, error }.
// Field yang tidak dikirim memakai nilai lama (current), bukan bawaan.
function validateAvatarSettings(input, current) {
  const s = (input && typeof input === 'object') ? input : {};
  const merged = { ...normalizeAvatarSettings(current) };

  if (s.enabled !== undefined) {
    if (typeof s.enabled !== 'boolean') return { ok: false, error: 'Avatar penonton harus ya/tidak' };
    merged.enabled = s.enabled;
  }
  return { ok: true, value: normalizeAvatarSettings(merged) };
}

module.exports = {
  AVATAR_DEFAULTS,
  normalizeAvatarSettings,
  validateAvatarSettings
};
