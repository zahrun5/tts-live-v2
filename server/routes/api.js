const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Subscription = require('../models/Subscription');
const auth = require('../middleware/auth');
const { requireActiveSubscription } = auth;
const tiktokManager = require('../services/tiktokManager');
const youtubeManager = require('../services/youtubeManager');
const roomManager = require('../services/roomManager');
const { TIKTOK_RE, VALID_GAMES } = require('../config');
const { getActiveSubscription } = require('../services/subscriptionHelper');
const { normalizeBotSettings, validateBotSettings } = require('../services/botSettings');
const { normalizeAvatarSettings, validateAvatarSettings } = require('../services/avatarSettings');

// Health check di-mount langsung di index.js pada /api/health (publik).
// Endpoint di sini (di bawah /api/sys) butuh auth.

// Bungkus handler async biar error nggak bikin request menggantung.
const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error('[API] error:', err);
  res.status(500).json({ error: 'Server error' });
});

async function currentUser(req) {
  return User.findById(req.user.id);
}

router.get('/me', auth, wrap(async (req, res) => {
  const user = await User.findById(req.user.id).select('-password');
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
  const subscription = await getActiveSubscription(user._id);
  res.json({
    user: user.toObject(),
    isConnected: tiktokManager.getStatus(user.username),
    isYoutubeConnected: youtubeManager.getStatus(user.username),
    subscription
  });
}));

router.post('/settings', auth, wrap(async (req, res) => {
  const { activeGame, randomGames, avatarType } = req.body || {};
  let { tiktokUsername } = req.body || {};

  const update = {};
  if (typeof tiktokUsername === 'string') {
    tiktokUsername = tiktokUsername.trim().replace(/^@/, '');
    if (tiktokUsername && !TIKTOK_RE.test(tiktokUsername)) {
      return res.status(400).json({ error: 'Username TikTok tidak valid' });
    }
    update.tiktokUsername = tiktokUsername;
  }
  if (activeGame !== undefined) {
    if (activeGame !== 'game-random' && !VALID_GAMES.includes(activeGame)) {
      return res.status(400).json({ error: 'Game tidak dikenal' });
    }
    update.activeGame = activeGame;
  }
  if (Array.isArray(randomGames)) {
    const clean = [...new Set(randomGames.filter(g => VALID_GAMES.includes(g)))];
    if (clean.length > 0) update.randomGames = clean;
  }
  if (typeof avatarType === 'string' && ['emoji', 'tiktok'].includes(avatarType)) {
    update.avatarType = avatarType;
  }

  const user = await User.findByIdAndUpdate(req.user.id, update, { new: true }).select('-password');
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });

  const room = await roomManager.getRoom(user.username);
  const result = await room.applySettings({ activeGame: user.activeGame, randomGames: user.randomGames, avatarType: user.avatarType });

  res.json({ message: 'Pengaturan disimpan', user, ...result });
}));

router.post('/tiktok/toggle', auth, requireActiveSubscription('free'), wrap(async (req, res) => {
  const { action } = req.body || {};
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
  if (action === 'start') {
    // Pakai username dari kolom di layar kalau dikirim client, jadi nggak
    // wajib tekan Simpan dulu. Kalau valid, sekalian disimpan ke database.
    const raw = (req.body || {}).tiktokUsername;
    if (typeof raw === 'string') {
      const name = raw.trim().replace(/^@/, '');
      if (name && !TIKTOK_RE.test(name)) {
        return res.status(400).json({ error: 'Username TikTok tidak valid' });
      }
      if (name && name !== user.tiktokUsername) {
        user.tiktokUsername = name;
        await user.save();
      }
    }
    if (!user.tiktokUsername) {
      return res.status(400).json({ error: 'Isi username TikTok target terlebih dahulu' });
    }
    // Multi stream: menyambung TikTok tidak memutus YouTube.
    await tiktokManager.startLive(user.username, user.tiktokUsername);
    return res.json({ message: 'Terhubung ke TikTok Live!', isConnected: true, isYoutubeConnected: youtubeManager.getStatus(user.username) });
  }
  tiktokManager.stopLive(user.username);
  res.json({ message: 'Terputus dari TikTok', isConnected: false, isYoutubeConnected: youtubeManager.getStatus(user.username) });
}));

router.post('/tiktok/test-connect', auth, requireActiveSubscription('free'), wrap(async (req, res) => {
  const name = String((req.body || {}).tiktokUsername || '').trim().replace(/^@/, '');
  if (!name || !TIKTOK_RE.test(name)) return res.status(400).json({ error: 'Username tidak valid' });
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
  await tiktokManager.startLive(user.username, name);
  res.json({ message: 'Berhasil terhubung ke @' + name + '! Chat real-time akan muncul di overlay.' });
}));

// YouTube Live (tanpa API key). Target: liveId, URL live, channelId (UC...), atau @handle.
router.post('/youtube/toggle', auth, requireActiveSubscription('free'), async (req, res) => {
  try {
    const { action } = req.body || {};
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });

    if (action === 'start') {
      const target = String((req.body || {}).youtubeTarget || '').trim().slice(0, 300);
      if (!target) return res.status(400).json({ error: 'Isi link live / @handle YouTube terlebih dahulu' });
      if (!youtubeManager.isValidTarget(target)) {
        return res.status(400).json({ error: 'Format target YouTube tidak dikenali. Pakai link live, ID live, atau @handle.' });
      }
      await youtubeManager.startLive(user.username, target);
      return res.json({ message: 'Terhubung ke YouTube Live!', isYoutubeConnected: true, isConnected: tiktokManager.getStatus(user.username) });
    }

    youtubeManager.stopLive(user.username);
    res.json({ message: 'Terputus dari YouTube', isYoutubeConnected: false, isConnected: tiktokManager.getStatus(user.username) });
  } catch (err) {
    console.error('[API] youtube toggle error:', err.message);
    res.status(400).json({ error: err.message || 'Gagal tersambung ke YouTube' });
  }
});

// Pengaturan Ghost Bot: baca dan simpan per pengguna.
// Simpan langsung berlaku ke room yang sedang live, tanpa restart.
router.get('/bot-settings', auth, wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
  res.json({ botSettings: normalizeBotSettings(user.botSettings) });
}));

router.post('/bot-settings', auth, wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
  const checked = validateBotSettings(req.body || {}, user.botSettings);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  user.botSettings = checked.value;
  await user.save();
  const room = await roomManager.getRoom(user.username);
  if (room && room.applyBotSettings) room.applyBotSettings(checked.value);
  res.json({ message: 'Pengaturan bot disimpan', botSettings: checked.value });
}));

// Pengaturan avatar penonton: baca dan simpan per pengguna.
// Simpan langsung berlaku ke overlay yang sedang live, tanpa restart.
router.get('/avatar-settings', auth, wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
  res.json({ avatarSettings: normalizeAvatarSettings(user.avatarSettings) });
}));

router.post('/avatar-settings', auth, wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });
  const checked = validateAvatarSettings(req.body || {}, user.avatarSettings);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  user.avatarSettings = checked.value;
  await user.save();
  const room = await roomManager.getRoom(user.username);
  if (room && room.applyAvatarSettings) room.applyAvatarSettings(checked.value);
  res.json({ message: 'Pengaturan avatar disimpan', avatarSettings: checked.value });
}));

router.post('/overlay/reload', auth, wrap(async (req, res) => {
  const room = await roomManager.getRoom(req.user.username);
  room.emit('force-reload');
  res.json({ message: 'Reload command sent' });
}));

// Cuma buat user itu sendiri, dan cuma balikin NAMA game aktif (bukan jawaban).
router.get('/game-state/:username', auth, wrap(async (req, res) => {
  if (req.params.username !== req.user.username) return res.status(403).json({ error: 'Bukan akun kamu' });
  const room = await roomManager.getRoom(req.user.username);
  const allStats = room.getAllGameStats();
  res.json({ state: { actualGame: room.activeGameId, mode: room.mode }, stats: allStats });
}));

// Daftar semua jawaban soal aktif buat admin (kalau game macet). Ber-auth,
// cuma balik untuk room milik user yang login.
router.get('/game/answers', auth, wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const room = await roomManager.getRoom(req.user.username);
  if (!room) return res.status(404).json({ error: 'Room tidak ditemukan' });
  const result = room.getAdminAnswers();
  res.status(result.ok ? 200 : 400).json(result);
}));

router.post('/game/skip', auth, wrap(async (req, res) => {
  const room = await roomManager.getRoom(req.user.username);
  const result = await room.performForceNext('skip');
  if (!result.ok) return res.status(500).json({ error: result.error });
  res.json({ message: 'Soal baru dimuat!' });
}));

router.post('/game/reveal', auth, wrap(async (req, res) => {
  const room = await roomManager.getRoom(req.user.username);
  const result = await room.performReveal();
  res.status(result.ok ? 200 : 400).json(result);
}));

router.post('/game/reset-leaderboard', auth, wrap(async (req, res) => {
  const room = await roomManager.getRoom(req.user.username);
  room.resetLeaderboard();
  res.json({ message: 'Leaderboard direset' });
}));

// Reset Rekor Menang Arena Blade (panel kanan atas arena), beda dari
// Reset Skor poin. Auth sama, hanya room milik user yang login; data
// lama di-backup server sebelum dikosongkan.
router.post('/game/reset-rekor-menang', auth, wrap(async (req, res) => {
  const room = await roomManager.getRoom(req.user.username);
  const result = room.resetRekorMenang();
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json({ message: 'Rekor menang direset', backup: result.backup, jumlahSebelumnya: result.jumlahSebelumnya });
}));

// Komentar palsu lewat jalur yang SAMA dengan chat TikTok asli
// (bubble -> vote -> parse -> validasi -> skor), buat ngetes tanpa live.
router.post('/game/test-comment', auth, wrap(async (req, res) => {
  const comment = String((req.body || {}).comment || '').trim();
  if (!comment) return res.status(400).json({ error: 'Komentar tidak boleh kosong' });
  const room = await roomManager.getRoom(req.user.username);
  await room.handleChat({ player: req.user.username + '-tester', text: comment });
  res.json({ message: 'Test comment sent!' });
}));

module.exports = router;
