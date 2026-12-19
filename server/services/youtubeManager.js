// services/youtubeManager.js
// Satu koneksi YouTube Live per user (tanpa API key, pakai youtubeConnector).
// Jalurnya sama dengan TikTok: komentar -> room.handleChat. Super Chat diabaikan dulu.
// TikTok dan YouTube bisa tersambung BARENGAN (multi stream): menyambung
// atau memutus YouTube tidak menyentuh koneksi TikTok, begitu juga sebaliknya.
// Status live di room disimpan per platform.
const roomManager = require('./roomManager');
const { YouTubeConnector, parseTarget } = require('./youtubeConnector');
const { cleanPlayerName } = require('./sanitize');

const sessions = new Map(); // username -> { connector, target, intentional }
const restoring = new Map(); // username -> token (loop auto-reconnect setelah restart)
const CONNECT_TIMEOUT_MS = 25000;

// Emoji custom YouTube datang sebagai ":nama-emoji:". Buang supaya tidak
// mengganggu parsing jawaban (emoji unicode biasa dibiarkan).
function cleanComment(text) {
  return String(text || '')
    .replace(/:[A-Za-z0-9_-]{2,60}:/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Nama tampilan YouTube berupa handle "@nama": buang "@" di depan.
function cleanName(name) {
  return cleanPlayerName(String(name || '').replace(/^@+/, ''), 'YouTubeUser');
}

// true kalau target valid (liveId, URL live, channelId, atau @handle)
exports.isValidTarget = (target) => {
  try { parseTarget(target); return true; } catch (e) { return false; }
};

function teardown(username) {
  const session = sessions.get(username);
  if (!session) return null;
  session.intentional = true;
  sessions.delete(username);
  try { session.connector.disconnect(); } catch (e) { /* abaikan */ }
  return session;
}

exports.startLive = async (username, target) => {
  const room = await roomManager.getRoom(username);
  if (!room) throw new Error('User tidak ditemukan');

  restoring.delete(username); // koneksi manual membatalkan loop restore
  const old = teardown(username);
  if (old) room.setLiveStatus(false, old.target, null, 'youtube');

  const connector = new YouTubeConnector(target); // lempar error kalau format target salah
  const session = { connector, target, intentional: false };
  sessions.set(username, session); // didaftarkan dulu supaya handler di bawah dianggap sesi aktif

  connector.on('comment', (c) => {
    if (sessions.get(username) !== session) return;
    const text = cleanComment(c.comment);
    if (!text) return;
    room.handleChat({ player: cleanName(c.nickname || c.username), profileUrl: c.profilePictureUrl, text, platform: 'youtube' })
      .catch((err) => console.error('[YouTube] handleChat error:', err.message));
  });

  connector.on('connected', ({ liveId }) => {
    if (sessions.get(username) !== session) return;
    room.setLiveStatus(true, target, null, 'youtube');
    console.log(`[YouTube] ${username} terhubung ke live ${liveId}`);
  });

  connector.on('disconnected', ({ reason }) => {
    if (sessions.get(username) !== session || session.intentional) return;
    room.setLiveStatus(false, target, null, 'youtube');
    console.log(`[YouTube] ${username} terputus (${reason}), konektor mencoba sambung lagi`);
  });

  connector.on('error', (err) => {
    console.error(`[YouTube] ${username} error:`, err && err.message);
  });

  // Tunggu sampai benar-benar terhubung (atau gagal) supaya dashboard dapat jawaban jelas.
  await new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      connector.removeListener('connected', onOk);
      connector.removeListener('error', onFail);
      fn(val);
    };
    const onOk = () => finish(resolve);
    const onFail = (err) => finish(reject, err);
    const timer = setTimeout(() => finish(reject, new Error('Timeout')), CONNECT_TIMEOUT_MS);
    connector.once('connected', onOk);
    connector.once('error', onFail);
    connector.connect().catch(onFail);
  }).catch((err) => {
    session.intentional = true;
    if (sessions.get(username) === session) sessions.delete(username);
    try { connector.disconnect(); } catch (e) { /* abaikan */ }
    room.setLiveStatus(false, target, err.message, 'youtube');
    throw new Error('Gagal tersambung ke live YouTube. Pastikan live sedang berjalan dan target benar.');
  });

  room.setYoutubeTarget(target); // simpan: server restart pun disambung ulang
  return true;
};

// Dipanggil dari dashboard (tombol Putus YouTube): pilihan sengaja user,
// target dihapus dan TikTok tidak ikut terputus.
exports.stopLive = (username) => {
  restoring.delete(username);
  const session = teardown(username);
  const room = roomManager.peekRoom(username);
  if (room) {
    room.setYoutubeTarget(null);
    if (session) room.setLiveStatus(false, session.target, null, 'youtube');
  }
};

// Dipanggil Room saat start (setelah server restart) kalau target YouTube
// tersimpan. Retry sabar sampai ~15 menit; gagalnya YouTube tidak mengganggu
// TikTok yang mungkin sudah tersambung.
const RESTORE_DELAYS = [5000, 10000, 20000, 30000];
const RESTORE_MAX_MS = 15 * 60 * 1000;

exports.restoreLive = async (username, target) => {
  if (sessions.has(username) || restoring.has(username)) return false;
  const room = roomManager.peekRoom(username) || await roomManager.getRoom(username);
  if (!room) return false;
  const token = {};
  restoring.set(username, token);
  const startedAt = Date.now();
  let attempt = 0;
  const stillWanted = () =>
    restoring.get(username) === token && room.youtubeTarget === target && !sessions.has(username);
  while (stillWanted() && Date.now() - startedAt < RESTORE_MAX_MS) {
    try {
      await exports.startLive(username, target);
      console.log(`[YouTube] ${username} auto-reconnect sukses (percobaan ${attempt + 1})`);
      return true;
    } catch (err) {
      console.log(`[YouTube] ${username} auto-reconnect #${attempt + 1} gagal: ${String(err.message).slice(0, 100)}`);
    }
    if (!sessions.has(username) && room.youtubeTarget === target) restoring.set(username, token);
    else break;
    const delay = RESTORE_DELAYS[Math.min(attempt, RESTORE_DELAYS.length - 1)];
    attempt += 1;
    await new Promise(r => setTimeout(r, delay));
  }
  if (restoring.get(username) === token) restoring.delete(username);
  return false;
};

exports.getStatus = (username) => sessions.has(username) && !sessions.get(username).intentional;
