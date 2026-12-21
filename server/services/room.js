// services/room.js
//
// Satu Room = satu user (streamer). Ini port dari server.js V1, tapi state-nya
// per-instance (bukan variabel global), dan emit-nya cuma ke room Socket.IO
// milik user itu (`room_<username>`).
//
// Logika game (validasi jawaban, skor, grid, bank soal) TIDAK ditulis ulang:
// dipakai apa adanya dari modul V1 (games/*/index.js). Tiap user dapat SALINAN
// folder games sendiri di DATA_DIR/rooms/<username>/, jadi file state di disk
// (puzzle.json, used-*.json, state.json, fallback/) nggak bentrok antar user,
// dan tiap user otomatis punya instance modul sendiri.

const { cleanPlayerName, cleanProfileUrl } = require('./sanitize');
const fs = require('fs');
const path = require('path');

// ── Ghost Bot ────────────────────────────────────────────────────────────────
// Pengaturan per pengguna dari dashboard (services/botSettings.js):
// aktif/nonaktif, jeda sebelum bot menjawab, jeda antar jawaban bot,
// maksimal jawaban bot per ronde, anti-macet, dan nama samaran bot.
const { normalizeBotSettings, botNamePool } = require('./botSettings');
const { normalizeAvatarSettings } = require('./avatarSettings');
const GHOST_SKIP_GAMES = new Set(['ular-tangga', 'labirin', 'memory-card', 'spam-tap', 'arena-blade']);
// ─────────────────────────────────────────────────────────────────────────────

const createVoteController = require('../vote-controller');

const MODE_RANDOM = 'random';
const MODE_FIXED = 'fixed';

const AVATAR_POOL = [
  '🐱','🐶','🐰','🦊','🐻','🐼','🐨','🐯','🐸','🐵','🦁','🐷','🐹','🐮',
  '🐔','🐧','🐦','🦉','🐺','🐗','🐴','🦄','🐝','🐛','🐢','🐍','🦎','🐙',
  '🐳','🐬','🦈','🐊','🦒','🐘','🦏','🦛','🦘','🦥','🦦','🦡','🦨','🐿️',
  '🦔','🐐','🐑','🦙','🐫','🦌','🐇','🦫'
];
const MAX_AVATARS = 20;
const AVATAR_TIMEOUT = 120000; // 2 menit

const VOTABLE_GAMES = [
  { num: 1, id: 'family100', label: 'Family 100' },
  { num: 2, id: 'sambung-kata', label: 'Sambung Kata' },
  { num: 3, id: 'susun-kata-acak', label: 'Susun Kata Acak' },
  { num: 4, id: 'labirin', label: 'Labirin' },
  { num: 5, id: 'ular-tangga', label: 'Ular Tangga' }
];

function findCircularPath(obj) {
  const seen = new WeakSet();
  function walk(val, p) {
    if (val && typeof val === 'object') {
      if (seen.has(val)) return p;
      seen.add(val);
      for (const key of Object.keys(val)) {
        const found = walk(val[key], `${p}.${key}`);
        if (found) return found;
      }
    }
    return null;
  }
  return walk(obj, 'payload');
}

// Salin folder template games/ ke folder milik user.
// - file .js SELALU ditimpa (biar update kode ikut ke semua user)
// - file lain (puzzle.json, used-*.json, bank soal, dst) cuma disalin kalau
//   belum ada, supaya progres/riwayat soal user nggak ketimpa.
function syncTemplate(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      syncTemplate(src, dest);
    } else if (entry.name.endsWith('.js') || entry.name.endsWith('.md') || !fs.existsSync(dest)) {
      fs.copyFileSync(src, dest);
    }
  }
}

// Bank soal lama per-room tidak ikut bersih hanya dengan menghapus bank di
// repo: syncTemplate tidak pernah menghapus file di room. Jadi kalau isi
// games/BANK_VERSION di template berbeda dengan penanda di room, sisa bank
// lama di room dibersihkan sekali: folder fallback/ dan quarantine/, file
// used-*.json, state ronde lama (puzzle/question/state), file statis
// fallback-*.json, dan file ai-worker/ai-*-generator yang sudah dicabut.
// Pembersihan ini jalan walaupun template sudah tidak punya folder bank.
// Yang disentuh hanya nama-nama dikenal di dalam games/<game>/ room;
// data pengguna lain (leaderboard, room-state, pengaturan) tidak disentuh.
// Bank pohon bersama (bank-pohon/kategori.json) disalin ulang dari template
// supaya isi kurasi terbaru sampai ke room. Naikkan BANK_VERSION setiap
// kali isi bank di repo berubah.
const BANK_STATE_FILES = [
  'puzzle.json', 'puzzle-generated.json', 'puzzle-input.json',
  'question.json', 'state.json'
];
const BANK_STATIC_FILES = [
  'fallback-themes.json', 'fallback-wordbank.json'
];

function refreshBanksIfNeeded(srcDir, destDir) {
  let want = '';
  try { want = fs.readFileSync(path.join(srcDir, 'BANK_VERSION'), 'utf8').trim(); } catch (e) { return false; }
  if (!want) return false;
  const markerFile = path.join(destDir, '.bank-version');
  let have = '';
  try { have = fs.readFileSync(markerFile, 'utf8').trim(); } catch (e) {}
  if (have === want) return false;

  // Daftar folder game: gabungan template dan room (game yang sudah
  // tidak ada di template pun sisa banknya tetap dibersihkan).
  const gameNames = new Set();
  for (const dir of [srcDir, destDir]) {
    try {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) gameNames.add(e.name);
      }
    } catch (e) {}
  }

  for (const name of gameNames) {
    if (name === 'bank-pohon') continue;
    const gd = path.join(destDir, name);
    if (!fs.existsSync(gd)) continue;

    for (const sub of ['fallback', 'quarantine']) {
      fs.rmSync(path.join(gd, sub), { recursive: true, force: true });
    }
    let entries = [];
    try { entries = fs.readdirSync(gd); } catch (e) {}
    for (const file of entries) {
      const isUsed = /^used-.*\.json$/.test(file);
      const isState = BANK_STATE_FILES.includes(file);
      const isStatic = BANK_STATIC_FILES.includes(file);
      const isAiLeftover = file === 'ai-worker.js' || /^ai-.*-generator\.js$/.test(file);
      if (isUsed || isState || isStatic || isAiLeftover) {
        fs.rmSync(path.join(gd, file), { force: true });
      }
    }
  }

  // Bank bersama: salin semua file bank kurasi template (kategori,
  // kalimat, lengkapi, sinonim) menimpa salinan room.
  const bankSrcDir = path.join(srcDir, 'bank-pohon');
  try {
    const bankDestDir = path.join(destDir, 'bank-pohon');
    fs.mkdirSync(bankDestDir, { recursive: true });
    for (const file of fs.readdirSync(bankSrcDir)) {
      if (file.endsWith('.json')) {
        fs.copyFileSync(path.join(bankSrcDir, file), path.join(bankDestDir, file));
      }
    }
  } catch (e) {}

  fs.writeFileSync(markerFile, want);
  console.log(`[Room] Bank soal diperbarui ke versi ${want} (sisa bank lama dibersihkan)`);
  return true;
}

// Game yang menerima event LIKE (tap layar) dari TikTok.
const LIKE_GAMES = ['spam-tap', 'ular-tangga'];

// Papan hasil ronde: ditampilkan di overlay sebentar sebelum ganti ronde/game.
// Labirin & Ular Tangga sudah punya papan juara sendiri, jadi dilewati.
const SUMMARY_MS = 7000;
const SUMMARY_SKIP_GAMES = new Set(['labirin', 'ular-tangga', 'arena-blade']);
const SUMMARY_MAX_ANSWERS = 8;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Room {
  constructor({ username, io, dataDir, templateDir, aiClientPath, publicDir, settings }) {
    this.username = username;
    this.io = io;
    this.roomName = `room_${username}`;
    // Halaman avatar saja (aset terpisah) join ke room ini. Avatar di sana
    // SELALU tampil, tidak ikut sakelar avatar overlay kuis.
    this.avatarRoomName = `room_${username}_avatar`;
    this.roomDir = path.join(dataDir, 'rooms', username);
    this.templateDir = templateDir;
    this.aiClientPath = aiClientPath;
    this.publicDir = publicDir;
    this.stateFile = path.join(this.roomDir, 'room-state.json');

    this.games = null;
    this.activeGame = null;
    this.activeGameId = null;
    this.mode = MODE_RANDOM;
    this.pool = null;
    this.leaderboard = {};
    this.unlockedLevels = { 2: false, 3: false };
    this.sessionAvatars = {};
    // Status live per platform: TikTok dan YouTube bisa tersambung BARENGAN
    // (multi stream), jadi statusnya tidak boleh saling menimpa. liveStatus
    // adalah gabungannya buat overlay/dashboard lama: active kalau salah
    // satu platform aktif, plus rincian per platform di .platforms.
    this.livePlatforms = {
      tiktok: { active: false, username: null, error: null, updatedAt: null },
      youtube: { active: false, username: null, error: null, updatedAt: null }
    };
    this.liveStatus = { active: false, username: null, error: null, updatedAt: null, platforms: this.livePlatforms };
    // Akun TikTok yang HARUSNYA tersambung. Beda dari liveStatus (kondisi saat ini):
    // liveTarget cuma dikosongkan kalau user menekan Putuskan / live-nya memang selesai,
    // jadi tetap tersimpan di room-state.json walau server restart atau koneksi putus.
    this.liveTarget = null;
    // Target YouTube yang harusnya tersambung (sama seperti liveTarget TikTok):
    // cuma dikosongkan kalau user menekan Putus YouTube, jadi setelah server
    // restart YouTube ikut disambung ulang sendiri.
    this.youtubeTarget = null;
    this.isGeneratingNext = false;
    this.summaryActive = false;
    this.roundStats = { scores: {}, answers: [] };
    this.initialized = new Set(); // game yang sudah pernah dikasih ronde SEGAR di room ini
    this.voteController = null;
    this.initialSettings = settings || {};
    this.avatarType = this.initialSettings.avatarType || 'emoji';
    this.lastAnswerTime = Date.now();
    this.lastProgressTime = Date.now(); // jawaban benar/reveal terakhir, buat anti-macet
    this.lastBotAnswerTime = 0;
    this.botAnswersThisRound = 0;
    this.botBusy = false;
    this.botSettings = normalizeBotSettings(this.initialSettings.botSettings);
    this.avatarSettings = normalizeAvatarSettings(this.initialSettings.avatarSettings);
    this.ghostTimer = null;
  }

  // ---------- lifecycle ----------

  async start() {
    fs.mkdirSync(this.roomDir, { recursive: true });
    syncTemplate(this.templateDir, path.join(this.roomDir, 'games'));
    const bankRefreshed = refreshBanksIfNeeded(this.templateDir, path.join(this.roomDir, 'games'));
    // ai-client.js dan penjaga kualitas bank hanya disalin kalau file
    // sumbernya masih ada (AI generator soal sudah dicabut permanen,
    // jadi ketiadaan file ini tidak boleh bikin room gagal start).
    if (this.aiClientPath && fs.existsSync(this.aiClientPath)) {
      fs.copyFileSync(this.aiClientPath, path.join(this.roomDir, 'ai-client.js'));
    }
    const bankRulesSrc = path.join(__dirname, '../tools/bank-rules.js');
    if (fs.existsSync(bankRulesSrc)) {
      fs.mkdirSync(path.join(this.roomDir, 'tools'), { recursive: true });
      fs.copyFileSync(bankRulesSrc, path.join(this.roomDir, 'tools', 'bank-rules.js'));
      const commonWordsSrc = path.join(__dirname, '../tools/data/id-common.txt');
      if (fs.existsSync(commonWordsSrc)) {
        fs.mkdirSync(path.join(this.roomDir, 'tools', 'data'), { recursive: true });
        fs.copyFileSync(commonWordsSrc, path.join(this.roomDir, 'tools', 'data', 'id-common.txt'));
      }
    }

    this.games = require(path.join(this.roomDir, 'games', 'game-registry'));
    const allIds = Object.keys(this.games);

    const saved = this.loadSaved();
    this.liveTarget = saved.liveTarget || saved.liveUsername || null;
    this.youtubeTarget = saved.youtubeTarget || null;
    this.leaderboard = saved.leaderboard || {};
    this.initialized = new Set(saved.initialized || []);
    // Bank baru dibersihkan: state ronde lama ikut terhapus, jadi tanda
    // initialized lama tidak berlaku -- semua game harus ambil ronde segar.
    if (bankRefreshed) this.initialized.clear();

    const s = this.initialSettings;
    this.pool = this.cleanPool(s.randomGames) || saved.pool || allIds;

    if (s.activeGame && s.activeGame !== 'game-random' && this.games[s.activeGame]) {
      this.mode = MODE_FIXED;
      this.activeGameId = s.activeGame;
    } else if (s.activeGame === 'game-random') {
      this.mode = MODE_RANDOM;
      this.activeGameId = this.games[saved.gameId] && this.pool.includes(saved.gameId)
        ? saved.gameId
        : this.pickRandomGameId(null);
    } else {
      this.mode = saved.mode === MODE_FIXED ? MODE_FIXED : MODE_RANDOM;
      this.activeGameId = this.games[saved.gameId] ? saved.gameId : (this.pool[0] || 'tts');
    }

    this.activeGame = this.games[this.activeGameId];
    await this.activeGame.init();
    this.bindBroadcaster();
    await this.ensureRoundReady();
    // Ghost bot distart via setLiveStatus saat live connect, bukan saat room start

    this.voteController = createVoteController({
      safeEmit: (event, payload) => this.emit(event, payload),
      performSwitchGame: (id) => this.performSwitchGame(id),
      performForceNext: (src) => this.performForceNext(src),
      performReveal: () => this.performReveal(),
      votableGames: VOTABLE_GAMES.filter(g => this.games[g.id])
    });
    this.saveState();

    // Auto-reconnect TikTok Live setelah server restart. Target dibaca dari
    // this.liveTarget (di-load di atas, SEBELUM saveState() pertama), jadi nggak
    // ketimpa null lagi. Retry-nya sabar (lihat tiktokManager.restoreLive) karena
    // setelah restart jaringan / TikTok kadang belum siap di percobaan pertama.
    if (this.liveTarget) {
      const target = this.liveTarget;
      setImmediate(() => this.autoReconnectTikTok(target));
    }
    if (this.youtubeTarget) {
      const target = this.youtubeTarget;
      setImmediate(() => this.autoReconnectYouTube(target));
    }
  }

  // Dipanggil tiktokManager: set/hapus target koneksi dan simpan ke disk.
  setLiveTarget(tiktokUsername) {
    const next = tiktokUsername || null;
    if (this.liveTarget === next) return;
    this.liveTarget = next;
    this.saveState();
  }

  // Dipanggil youtubeManager: set/hapus target YouTube dan simpan ke disk.
  setYoutubeTarget(target) {
    const next = target || null;
    if (this.youtubeTarget === next) return;
    this.youtubeTarget = next;
    this.saveState();
  }

  async autoReconnectYouTube(target) {
    try {
      const youtubeManager = require('./youtubeManager');
      console.log(`[Room ${this.username}] auto-reconnect ke YouTube ${target}...`);
      await youtubeManager.restoreLive(this.username, target);
    } catch (err) {
      console.log(`[Room ${this.username}] ⚠️ auto-reconnect YouTube error: ${err.message}`);
    }
  }

  async autoReconnectTikTok(tiktokUsername) {
    try {
      const tiktokManager = require('./tiktokManager');
      console.log(`[Room ${this.username}] auto-reconnect ke TikTok @${tiktokUsername}...`);
      await tiktokManager.restoreLive(this.username, tiktokUsername);
    } catch (err) {
      console.log(`[Room ${this.username}] ⚠️ auto-reconnect TikTok error: ${err.message}`);
    }
  }

  dispose() {
    for (const p of Object.keys(this.sessionAvatars)) {
      clearTimeout(this.sessionAvatars[p].timer);
    }
    this.sessionAvatars = {};
  }

  // Template games/ bawa sisa state dari V1 (puzzle setengah terjawab dst).
  // Jadi PERTAMA KALI sebuah game dipakai di room ini, kita paksa ambil ronde
  // segar dari bank. Setelahnya cuma diganti kalau ronde tersimpan sudah selesai.
  async ensureRoundReady() {
    try {
      const g = this.activeGame;
      const needsFresh = !this.initialized.has(this.activeGameId) || (g.isComplete && g.isComplete());
      if (needsFresh && g.onComplete) {
        const result = await g.onComplete(this.getRandomLevel());
        if (result && result.success === false) {
          // Stok soal game ini kosong: jangan tandai initialized, biar
          // dicoba lagi nanti setelah bank terisi. Bukan error fatal.
          console.log(`[Room ${this.username}] ${this.activeGameId} belum ada soal: ${result.error || 'stok kosong'}`);
          return false;
        }
      }
      this.initialized.add(this.activeGameId);
      return true;
    } catch (err) {
      console.error(`[Room ${this.username}] ensureRoundReady gagal:`, err.message);
      return false;
    }
  }

  bindBroadcaster() {
    if (this.activeGame.setBroadcaster) {
      const game = this.activeGame;
      // Argumen ke-2 OPSIONAL: buat game yang rondenya selesai sendiri lewat timer
      // (mis. Labirin: timeout / jeda papan juara). Game lain nggak peduli dan
      // cukup pakai argumen pertama. Return false = game itu udah nggak aktif.
      const requestCompletion = () => {
        if (this.activeGame !== game) return false;
        if (this.isGeneratingNext) { setTimeout(requestCompletion, 1000); return true; }
        this.handleRoundCompleted();
        return true;
      };
      this.activeGame.setBroadcaster(
        () => this.emit('update', this.activeGame.buildStatePayload()),
        requestCompletion,
        // poin tambahan di luar jawaban benar (mis. poin ikut serta Ular Tangga)
        (player, points) => {
          this.addScore(player, points);
          this.recordRoundScore(player, points);
          this.emit('leaderboard:update', this.buildLeaderboardPayload()); this.emit('scores:update', this.buildFullScorePayload());
        }
      );
    }
  }

  // ---------- persistence ----------

  loadSaved() {
    try {
      if (fs.existsSync(this.stateFile)) return JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
    } catch (e) {
      console.error(`[Room ${this.username}] gagal baca room-state.json:`, e.message);
    }
    return {};
  }

  saveState() {
    try {
      fs.writeFileSync(this.stateFile, JSON.stringify({
        gameId: this.activeGameId,
        mode: this.mode,
        pool: this.pool,
        leaderboard: this.leaderboard,
        initialized: [...this.initialized],
        // Target live yang harus disambung ulang setelah restart (bukan status
        // sesaat -- lihat komentar liveTarget di constructor).
        liveTarget: this.liveTarget,
        youtubeTarget: this.youtubeTarget
      }, null, 2), 'utf8');
    } catch (e) {
      console.error(`[Room ${this.username}] gagal simpan room-state.json:`, e.message);
    }
  }

  // ---------- emit (aman dari circular reference) ----------

  emit(event, payload) {
    try {
      JSON.stringify(payload);
      this.io.to(this.roomName).emit(event, payload);
      // Halaman avatar saja butuh poin + bubble komentar juga.
      if (event === 'scores:update' || event === 'chat:comment' || event === 'answer:correct') {
        this.io.to(this.avatarRoomName).emit(event, payload);
      }
    } catch (err) {
      console.error(`❌ [Room ${this.username}] emit('${event}') dibatalkan, payload bermasalah (${findCircularPath(payload) || 'cek manual'}): ${err.message}`);
    }
  }

  emitTo(socket, event, payload) {
    try {
      JSON.stringify(payload);
      socket.emit(event, payload);
    } catch (err) {
      console.error(`❌ [Room ${this.username}] emitTo('${event}') dibatalkan: ${err.message}`);
    }
  }

  // Spawn avatar: overlay kuis hanya kalau sakelar nyala, halaman avatar
  // saja selalu menerima (justru itu gunanya aset terpisah).
  emitAvatarSpawn(payload) {
    if (this.avatarSettings.enabled) this.emit('avatar:spawn', payload);
    try { this.io.to(this.avatarRoomName).emit('avatar:spawn', payload); } catch (e) {}
  }

  // Dikirim ke satu overlay yang baru join (atau join ulang setelah reconnect).
  sendFullState(socket, opts) {
    if (opts && opts.avatarOnly) {
      this.emitTo(socket, 'scores:update', this.buildFullScorePayload());
      this.emitTo(socket, 'avatar:sync', this.avatarSyncPayload());
      return;
    }
    try {
      this.emitTo(socket, 'update', this.activeGame.buildStatePayload());
    } catch (err) {
      console.error(`[Room ${this.username}] buildStatePayload gagal:`, err.message);
    }
    this.emitTo(socket, 'leaderboard:update', this.buildLeaderboardPayload()); this.emitTo(socket, 'scores:update', this.buildFullScorePayload());
    this.emitTo(socket, 'live:status', this.liveStatus);
    this.emitTo(socket, 'status', { connected: this.liveStatus.active });
    this.emitTo(socket, 'avatar:settings', { enabled: this.avatarSettings.enabled });
    this.emitTo(socket, 'avatar:sync', this.avatarSettings.enabled ? this.avatarSyncPayload() : []);
  }

  avatarSyncPayload() {
    return Object.entries(this.sessionAvatars).map(([key, d]) => ({
      player: d.name || key, key, platform: d.platform || null,
      emoji: d.emoji, profileUrl: d.profileUrl, avatarType: this.avatarType
    }));
  }

  // ---------- leaderboard & level ----------

  addScore(player, points) {
    const name = player || 'Anonim';
    this.leaderboard[name] = (this.leaderboard[name] || 0) + points;
    this.saveState();
  }

  buildLeaderboardPayload() {
    return Object.entries(this.leaderboard)
      .map(([player, score]) => ({ player, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  }

  buildFullScorePayload() {
    return Object.fromEntries(
      Object.entries(this.leaderboard)
    );
  }
  getHighestScore() {
    return Math.max(0, ...Object.values(this.leaderboard));
  }

  checkLevelUnlock() {
    const high = this.getHighestScore();
    const unlocked = [];
    if (high >= 300 && !this.unlockedLevels[2]) { this.unlockedLevels[2] = true; unlocked.push(2); }
    if (high >= 500 && !this.unlockedLevels[3]) { this.unlockedLevels[3] = true; unlocked.push(3); }
    return unlocked;
  }

  getRandomLevel() {
    const available = [1];
    if (this.unlockedLevels[2]) available.push(2);
    if (this.unlockedLevels[3]) available.push(3);
    return available[Math.floor(Math.random() * available.length)];
  }

  resetLeaderboard() {
    this.leaderboard = {};
    this.unlockedLevels = { 2: false, 3: false };
    this.saveState();
    this.emit('leaderboard:update', this.buildLeaderboardPayload()); this.emit('scores:update', this.buildFullScorePayload());
  }

  // Reset Rekor Menang Arena Blade room ini saja (beda dari Reset Skor
  // poin di atas). Modul arena mem-backup data lama sebelum mengosongkan;
  // kalau arena sedang aktif, state disiarkan ulang supaya panel rekor
  // di overlay langsung kosong tanpa restart/refresh.
  resetRekorMenang() {
    const arena = this.games && this.games['arena-blade'];
    if (!arena || typeof arena.resetRekorMenang !== 'function') {
      return { ok: false, error: 'Game Arena Blade tidak tersedia di room ini' };
    }
    const hasil = arena.resetRekorMenang();
    if (this.activeGameId === 'arena-blade' && this.activeGame) {
      this.emit('update', this.activeGame.buildStatePayload());
    }
    return { ok: true, ...hasil };
  }

  // ---------- statistik & papan hasil ronde ----------

  resetRoundStats() {
    this.roundStats = { scores: {}, answers: [] };
    // Ronde baru: hitungan bot mulai dari nol, penonton dapat waktu
    // penuh sebelum bot ikut menjawab.
    this.botAnswersThisRound = 0;
    this.lastAnswerTime = Date.now();
    this.lastProgressTime = Date.now();
  }

  // label = teks jawaban (opsional). Kalau ada, ikut masuk daftar "siapa menjawab apa".
  recordRoundScore(player, points, label) {
    const name = player || 'Anonim';
    const pts = Number(points) || 0;
    this.roundStats.scores[name] = (this.roundStats.scores[name] || 0) + pts;
    if (label) {
      this.roundStats.answers.push({ player: name, points: pts, text: String(label).slice(0, 40) });
    }
  }

  // Bentuk payload event 'round:summary'. Return null kalau nggak ada yang perlu ditampilkan.
  buildRoundSummary() {
    const emojiOf = (p) => {
      const d = Object.values(this.sessionAvatars).find((a) => a.name === p);
      return (d && d.emoji) || '';
    };

    const top = Object.entries(this.roundStats.scores)
      .filter(([, pts]) => pts > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([player, points]) => ({ player, points, emoji: emojiOf(player) }));

    // Skor total: cuma pemain yang masih aktif (punya avatar sesi), skor di data tetap utuh.
    const total = Object.entries(this.leaderboard)
      .filter(([player]) => Object.values(this.sessionAvatars).some((a) => a.name === player))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([player, score]) => ({ player, score, emoji: emojiOf(player) }));

    if (top.length === 0 && total.length === 0) return null;

    return {
      gameId: this.activeGameId,
      durationMs: SUMMARY_MS,
      top,
      answers: this.roundStats.answers.slice(-SUMMARY_MAX_ANSWERS),
      total
    };
  }

  // ---------- avatar ----------

  removeAvatar(key) {
    const d = this.sessionAvatars[key];
    if (!d) return;
    clearTimeout(d.timer);
    delete this.sessionAvatars[key];
    const payload = { player: d.name || key, key, platform: d.platform || null };
    this.emit('avatar:remove', payload);
    try { this.io.to(this.avatarRoomName).emit('avatar:remove', payload); } catch (e) {}
  }

  // Kunci sesi dipisah per platform: penonton bernama sama dari TikTok dan
  // YouTube adalah dua orang berbeda, foto/avatarnya tidak boleh tertukar.
  // Nama tampil tetap bersih (tanpa embel-embel platform).
  assignAvatarIfNeeded(player, profileUrl, platform) {
    const name = player || 'Anonim';
    const plat = platform === 'tiktok' || platform === 'youtube' ? platform : null;
    let key = plat ? `${plat}:${name}` : name;
    if (!plat) {
      // Komentar tanpa penanda platform (mis. tombol test dashboard) ikut
      // sesi nama yang sama yang sudah ada, jangan bikin avatar dobel.
      const ada = Object.entries(this.sessionAvatars).find(([, d]) => d.name === name);
      if (ada) key = ada[0];
    }
    const existing = this.sessionAvatars[key];
    if (existing) {
      clearTimeout(existing.timer);
      existing.lastActive = Date.now();
      const profileBaru = !!(profileUrl && !existing.profileUrl);
      if (profileBaru) existing.profileUrl = profileUrl;
      existing.timer = setTimeout(() => this.removeAvatar(key), AVATAR_TIMEOUT);
      if (existing.timer.unref) existing.timer.unref();
      // WAJIB tetap kembalikan emoji + foto yang tersimpan: pemanggil
      // (handleChat) memakai nilai ini untuk chat:comment. Dulu di sini
      // return null, jadi hanya komentar PERTAMA tiap penonton yang
      // berfoto; komentar berikutnya profileUrl-nya null dan overlay-chat
      // menampilkan emoji cadangan (kepala kucing) terus.
      return { emoji: existing.emoji, avatarUrl: existing.profileUrl || profileUrl || '', useProfilePic: this.avatarType === 'tiktok', isNew: false, profileBaru, key, platform: plat, name };
    }
    if (Object.keys(this.sessionAvatars).length >= MAX_AVATARS) {
      const oldest = Object.entries(this.sessionAvatars).sort((a, b) => a[1].lastActive - b[1].lastActive)[0];
      this.removeAvatar(oldest[0]);
    }
    const used = new Set(Object.values(this.sessionAvatars).map(a => a.emoji));
    const available = AVATAR_POOL.filter(e => !used.has(e));
    const pool = available.length > 0 ? available : AVATAR_POOL;
    const emoji = pool[Math.floor(Math.random() * pool.length)];
    const timer = setTimeout(() => this.removeAvatar(key), AVATAR_TIMEOUT);
    if (timer.unref) timer.unref();
    this.sessionAvatars[key] = { emoji, profileUrl, name, platform: plat, lastActive: Date.now(), timer };
    return { emoji, avatarUrl: profileUrl, useProfilePic: this.avatarType === 'tiktok', isNew: true, profileBaru: !!profileUrl, key, platform: plat, name };
  }

  resetSessionAvatars() {
    for (const p of Object.keys(this.sessionAvatars)) clearTimeout(this.sessionAvatars[p].timer);
    this.sessionAvatars = {};
    this.emit('avatar:reset');
    try { this.io.to(this.avatarRoomName).emit('avatar:reset'); } catch (e) {}
  }

  // ---------- status live per platform (TikTok + YouTube barengan) ----------

  // platform: 'tiktok' (bawaan, pemanggil lama) atau 'youtube'. Memutus satu
  // platform tidak mengubah status platform lain; ghost bot dan avatar sesi
  // hanya berhenti/direset mengikuti gabungannya.
  setLiveStatus(active, username, error, platform) {
    const plat = platform === 'youtube' ? 'youtube' : 'tiktok';
    const wasActive = this.liveStatus.active;
    this.livePlatforms[plat] = {
      active: !!active,
      username: username || this.livePlatforms[plat].username || null,
      error: error || null,
      updatedAt: Date.now()
    };
    const anyActive = this.livePlatforms.tiktok.active || this.livePlatforms.youtube.active;
    this.liveStatus = {
      active: anyActive,
      username: this.livePlatforms.tiktok.username || this.livePlatforms.youtube.username || null,
      error: error || null,
      updatedAt: Date.now(),
      platforms: this.livePlatforms
    };
    this.emit('live:status', this.liveStatus);
    this.emit('status', { connected: anyActive });
    if (anyActive && !wasActive) this.resetSessionAvatars();
    // Ghost bot: jalan selama ada platform yang live, berhenti kalau semua putus
    if (anyActive) {
      this.startGhostBot();
    } else {
      this.stopGhostBot();
    }
    this.saveState();
  }

  // ---------- pengaturan dari dashboard ----------

  cleanPool(list) {
    if (!Array.isArray(list)) return null;
    const ids = list.filter(id => this.games ? this.games[id] : true);
    return ids.length > 0 ? ids : null;
  }

  pickRandomGameId(excludeId) {
    const pool = (this.pool && this.pool.length > 0) ? this.pool : Object.keys(this.games);
    const candidates = pool.filter(id => id !== excludeId && this.games[id]);
    const list = candidates.length > 0 ? candidates : pool;
    return list[Math.floor(Math.random() * list.length)];
  }

  hasReadyFrontend(gameId) {
    return fs.existsSync(path.join(this.publicDir, gameId, 'index.html'));
  }

  // Dipanggil dari POST /settings. Return { switched, mode, gameId }.
  async applySettings({ activeGame, randomGames, avatarType }) {
    if (avatarType && avatarType !== this.avatarType) {
      this.avatarType = avatarType;
      this.resetSessionAvatars();
    }
    const pool = this.cleanPool(randomGames);
    if (pool) this.pool = pool;

    let switched = false;
    if (activeGame === 'game-random') {
      this.mode = MODE_RANDOM;
      if (!this.pool.includes(this.activeGameId)) {
        const r = await this.performSwitchGame(this.pickRandomGameId(this.activeGameId));
        switched = !!(r.ok && !r.unchanged);
      }
    } else if (activeGame && this.games[activeGame]) {
      this.mode = MODE_FIXED;
      const r = await this.performSwitchGame(activeGame);
      switched = !!(r.ok && !r.unchanged);
    }
    this.saveState();
    this.emit('mode:changed', { mode: this.mode, gameId: this.activeGameId });
    return { switched, mode: this.mode, gameId: this.activeGameId };
  }

  // Dipanggil dari POST /bot-settings. Langsung berlaku tanpa restart,
  // termasuk saat sedang live.
  applyBotSettings(settings) {
    this.botSettings = normalizeBotSettings(settings);
    return this.botSettings;
  }

  // Dipanggil dari POST /avatar-settings. Langsung berlaku ke overlay
  // yang sedang live, tanpa restart. Nonaktif: avatar yang sudah tampil
  // dibersihkan dan spawn baru tidak dikirim. Aktif lagi: avatar sesi
  // yang masih tercatat dikirim ulang. Game dan skor tidak disentuh.
  applyAvatarSettings(settings) {
    this.avatarSettings = normalizeAvatarSettings(settings);
    this.emit('avatar:settings', { enabled: this.avatarSettings.enabled });
    if (this.avatarSettings.enabled) {
      this.emit('avatar:sync', this.avatarSyncPayload());
    } else {
      this.emit('avatar:reset');
    }
    return this.avatarSettings;
  }

  // ---------- ganti game / ronde ----------

  async performSwitchGame(gameId) {
    const nextGame = this.games[gameId];
    if (!nextGame) return { ok: false, error: `Game "${gameId}" tidak ada` };
    if (!this.hasReadyFrontend(gameId)) {
      return { ok: false, error: `public/${gameId}/index.html belum ada` };
    }
    if (gameId === this.activeGameId) return { ok: true, id: gameId, unchanged: true };

    try {
      await nextGame.init();
    } catch (err) {
      console.error(`❌ [Room ${this.username}] gagal init "${gameId}":`, err.message);
      return { ok: false, error: `Gagal menyiapkan game "${gameId}"` };
    }

    this.activeGame = nextGame;
    this.activeGameId = gameId;
    this.resetRoundStats();
    this.bindBroadcaster();
    await this.ensureRoundReady();
    this.saveState();

    this.emit('game:switched', { gameId, state: this.activeGame.buildStatePayload(), mode: this.mode });
    this.emit('leaderboard:update', this.buildLeaderboardPayload()); this.emit('scores:update', this.buildFullScorePayload());
    return { ok: true, id: gameId };
  }

  // Coba buat ronde di satu game. Return { ok, result } atau { ok: false, error }.
  // Game aktif room TIDAK diganti di sini; pemanggil yang memutuskan.
  async tryGenerateRound(gameId) {
    const game = this.games[gameId];
    if (!game) return { ok: false, error: `Game "${gameId}" tidak ada` };
    try {
      await game.init();
    } catch (err) {
      console.error(`❌ [Room ${this.username}] gagal init "${gameId}" (rotasi):`, err.message);
      return { ok: false, error: `Gagal menyiapkan game "${gameId}"` };
    }
    if (!game.onComplete) return { ok: true, result: { success: true } };
    try {
      const result = await game.onComplete(this.getRandomLevel());
      if (!result || result.success === false) {
        return { ok: false, error: (result && result.error) || `Stok soal "${gameId}" kosong` };
      }
      return { ok: true, result };
    } catch (err) {
      console.error(`❌ [Room ${this.username}] error generate ronde "${gameId}":`, err.stack || err.message);
      return { ok: false, error: 'Error internal saat ganti game' };
    }
  }

  // Rotasi: coba kandidat satu per satu. Game yang stok soalnya kosong
  // dilewati, bukan bikin rotasi macet. Kalau semua kandidat kosong,
  // game aktif lama tetap dipertahankan dan penonton dikasih tahu sekali.
  async switchGameAndGenerateRound(nextId) {
    const pool = (this.pool && this.pool.length > 0) ? this.pool : Object.keys(this.games);
    const candidates = [nextId, ...pool.filter(id => id !== nextId && id !== this.activeGameId)]
      .filter(id => this.games[id] && this.hasReadyFrontend(id));

    this.isGeneratingNext = true;
    try {
      for (const candidateId of candidates) {
        const attempt = await this.tryGenerateRound(candidateId);
        if (!attempt.ok) {
          console.log(`[Room ${this.username}] Rotasi melewati "${candidateId}": ${attempt.error}`);
          continue;
        }

        const result = attempt.result;
        this.activeGame = this.games[candidateId];
        this.activeGameId = candidateId;
        this.bindBroadcaster();
        this.initialized.add(candidateId);
        this.saveState();

        this.emit('puzzle:completed', { message: `Ronde selesai! Ganti ke game "${candidateId}"...` });
        const statePayload = this.activeGame.buildStatePayload();
        this.emit('game:switched', { gameId: candidateId, state: statePayload, mode: this.mode });
        this.emit('leaderboard:update', this.buildLeaderboardPayload()); this.emit('scores:update', this.buildFullScorePayload());
        this.emit('update', statePayload);
        this.emit('puzzle:new', {
          clues: this.activeGame.buildClueList ? this.activeGame.buildClueList() : null,
          source: result.source || 'random-rotation',
          level: result.level
        });
        setTimeout(() => this.emit('update', this.activeGame.buildStatePayload()), 500);
        return true;
      }

      this.emit('puzzle:error', { message: 'Semua game di rotasi belum ada soalnya' });
      return false;
    } finally {
      this.isGeneratingNext = false;
    }
  }

  async startNextRoundInSameGame() {
    this.isGeneratingNext = true;
    this.emit('puzzle:completed', { message: 'Ronde selesai! Menyiapkan soal berikutnya...' });
    try {
      const result = await this.performForceNext('next-round');
      if (!result.ok) this.emit('puzzle:error', { message: 'Gagal membuat soal baru' });
    } finally {
      this.isGeneratingNext = false;
    }
  }

  // Ronde selesai: tampilkan papan hasil dulu (kalau ada isinya), baru lanjut.
  async handleRoundCompleted() {
    if (this.summaryActive) return;

    const summary = SUMMARY_SKIP_GAMES.has(this.activeGameId) ? null : this.buildRoundSummary();
    if (!summary) {
      this.resetRoundStats();
      return this.advanceToNextRound();
    }

    this.summaryActive = true;
    this.isGeneratingNext = true; // jawaban masuk selama jeda diabaikan
    this.emit('round:summary', summary);
    try {
      await sleep(SUMMARY_MS);
      this.resetRoundStats();
      await this.advanceToNextRound();
    } finally {
      this.summaryActive = false;
      this.isGeneratingNext = false;
    }
  }

  async advanceToNextRound() {
    if (this.mode === MODE_FIXED) return this.startNextRoundInSameGame();

    const previousId = this.activeGameId;
    let nextId = this.pickRandomGameId(previousId);
    if (!this.hasReadyFrontend(nextId)) {
      nextId = (this.pool || Object.keys(this.games)).find(id => id !== previousId && this.hasReadyFrontend(id)) || previousId;
    }
    if (nextId === previousId) return this.startNextRoundInSameGame();
    await this.switchGameAndGenerateRound(nextId);
  }

  async performForceNext(fallbackSource = 'skip') {
    if (!this.activeGame || !this.activeGame.onComplete) {
      return { ok: false, error: 'Game aktif tidak mendukung skip' };
    }
    try {
      const result = await this.activeGame.onComplete(this.getRandomLevel());
      if (!result || result.success === false) {
        // Stok game aktif kosong: di mode random jangan macet di sini,
        // pindah ke game lain di pool yang masih punya soal.
        if (this.mode === MODE_RANDOM) {
          const moved = await this.switchGameAndGenerateRound(this.pickRandomGameId(this.activeGameId));
          if (moved) return { ok: true, source: 'random-rotation' };
        }
        return { ok: false, error: result ? result.error : 'Gagal skip soal' };
      }
      this.resetRoundStats();
      this.emit('update', this.activeGame.buildStatePayload());
      this.emit('puzzle:new', {
        clues: this.activeGame.buildClueList ? this.activeGame.buildClueList() : null,
        source: result.source || fallbackSource,
        level: result.level
      });
      setTimeout(() => this.emit('update', this.activeGame.buildStatePayload()), 500);
      return { ok: true, source: result.source };
    } catch (err) {
      console.error(`[Room ${this.username}] force next error:`, err);
      return { ok: false, error: 'Internal error saat skip' };
    }
  }

  async performReveal() {
    if (!this.activeGame || !this.activeGame.revealRandomAnswer) {
      return { ok: false, error: 'Game aktif tidak mendukung nyerah' };
    }
    const result = this.activeGame.revealRandomAnswer();
    if (!result.ok) return { ok: false, error: result.msg || 'Gagal membuka jawaban' };

    this.emit('update', this.activeGame.buildStatePayload());
    this.emit('answer:revealed', result.meta || {});
    if (this.activeGame.isComplete()) await this.handleRoundCompleted();
    return { ok: true, meta: result.meta };
  }

  // ---------- jawaban untuk admin (dashboard) ----------

  // Semua jawaban soal aktif, termasuk yang belum terjawab. HANYA lewat
  // endpoint ber-auth; jangan pernah di-emit ke socket overlay.
  getAllGameStats() {
    const stats = {};
    for (const [id, game] of Object.entries(this.games)) {
      if (game.getBankStats) {
        try { stats[id] = game.getBankStats(); } catch(e) { stats[id] = null; }
      }
    }
    return stats;
  }

  getAdminAnswers() {
    const g = this.activeGame;
    if (!g || !g.getAdminAnswers) return { ok: false, error: 'Game aktif belum mendukung tampilan jawaban' };
    try {
      return { ok: true, gameId: this.activeGameId, ...g.getAdminAnswers() };
    } catch (err) {
      console.error(`[Room ${this.username}] getAdminAnswers gagal:`, err.message);
      return { ok: false, error: 'Gagal membaca jawaban' };
    }
  }

  // ---------- komentar & jawaban ----------

  // Setara alur CHAT di tiktok-connector.js V1: bubble komentar -> vote ->
  // parse -> validasi jawaban. Dipakai TikTok asli maupun tombol test dashboard.
  async handleChat({ player, text, profileUrl, platform }) {
    const name = cleanPlayerName(player);
    profileUrl = cleanProfileUrl(profileUrl);
    const msg = (text || '').toString().slice(0, 120);
    if (!msg) return;
    // Platform asal komentar buat logo di chat overlay (multi stream).
    // Hanya dua yang dikenal; selain itu null, overlay tidak menampilkan
    // logo apa pun daripada logo palsu.
    const platformAsal = platform === 'tiktok' || platform === 'youtube' ? platform : null;

    const { emoji, avatarUrl, useProfilePic, isNew, profileBaru, key } = this.assignAvatarIfNeeded(name, profileUrl, platformAsal) || {};
    if (isNew || profileBaru) {
      this.emitAvatarSpawn({ player: name, key, platform: platformAsal, emoji, profileUrl: avatarUrl, avatarType: this.avatarType });
    }
    this.emit('chat:comment', { player: name, key, text: msg, emoji, profileUrl: avatarUrl || profileUrl || null, platform: platformAsal });

    try {
      await this.voteController.handleVoteComment(msg, key || name);
    } catch (err) {
      console.error(`[Room ${this.username}] vote error:`, err.message);
    }

    if (this.isGeneratingNext) return;
    try {
      const parsed = await this.activeGame.parseComment(msg);
      if (parsed) await this.handleAnswer({ ...parsed, player: name, playerKey: key, platform: platformAsal, profileUrl: avatarUrl || profileUrl });
    } catch (err) {
      console.error(`[Room ${this.username}] parse/answer error:`, err.message);
    }
  }

  // ── Ghost Bot ──────────────────────────────────────────────────────────────
  startGhostBot() {
    this.stopGhostBot();
    this.lastAnswerTime = Date.now();
    this.lastProgressTime = Date.now();
    // Cek tiap 1 detik supaya pengaturan detik terasa pas. Isi ceknya
    // ringan: banding waktu saja, getAdminAnswers hanya saat bot mau jalan.
    this.ghostTimer = setInterval(() => { this.ghostTick(); }, 1000);
  }

  stopGhostBot() {
    if (this.ghostTimer) { clearInterval(this.ghostTimer); this.ghostTimer = null; }
  }

  async ghostTick() {
    if (this.botBusy) return;
    this.botBusy = true;
    try {
      const cfg = this.botSettings;
      if (!this.activeGame || !this.activeGameId) return;
      if (this.isGeneratingNext || this.summaryActive) return;
      if (GHOST_SKIP_GAMES.has(this.activeGameId)) return;
      if (!this.activeGame.getAdminAnswers) return;

      const now = Date.now();
      const stuckMs = now - this.lastProgressTime;
      const idleMs = now - this.lastAnswerTime;
      const antiStuckDue = cfg.antiStuckMode !== 'off' && stuckMs >= cfg.antiStuckSec * 1000;
      const botDue = cfg.enabled
        && idleMs >= cfg.answerAfterSec * 1000
        && now - this.lastBotAnswerTime >= cfg.cooldownSec * 1000
        && (cfg.maxPerRound === 0 || this.botAnswersThisRound < cfg.maxPerRound);
      if (!antiStuckDue && !botDue) return;

      const { items } = this.activeGame.getAdminAnswers();
      const unsolved = (items || []).filter(it => !it.solved && it.answer);
      if (unsolved.length === 0) return;

      // Anti-macet didahulukan: soal yang benar-benar buntu dibuka
      // satu jawabannya atau di-skip, sesuai pilihan pemilik.
      if (antiStuckDue) {
        this.lastProgressTime = Date.now();
        this.lastAnswerTime = Date.now();
        if (cfg.antiStuckMode === 'skip') {
          await this.performForceNext('anti-macet');
        } else {
          const revealed = await this.performReveal();
          if (!revealed.ok) await this.performForceNext('anti-macet');
        }
        return;
      }

      // Bot menjawab satu jawaban yang belum terpecahkan, nama samaran.
      const pick = unsolved[Math.floor(Math.random() * unsolved.length)];
      const pool = botNamePool(cfg);
      const name = pool[Math.floor(Math.random() * pool.length)];
      const answer = String(pick.answer).trim();

      let parsed = null;
      if (this.activeGame.parseComment) {
        parsed = await this.activeGame.parseComment(answer);
      }
      const result = parsed
        ? await this.handleAnswer({ ...parsed, player: name })
        : await this.handleAnswer({ answer, player: name });
      this.lastBotAnswerTime = Date.now();
      if (result && result.ok) this.botAnswersThisRound += 1;
      this.lastAnswerTime = Date.now();
    } catch (err) {
      console.error('[GhostBot] error:', err.message);
    } finally {
      this.botBusy = false;
    }
  }
  // ───────────────────────────────────────────────────────────────────────────

  // Setara POST /api/answer di server.js V1.
  async handleAnswer(payload) {
    const game = this.activeGame;
    const result = game.handleAnswer(payload);
    if (!result.ok) return result;
    this.lastAnswerTime = Date.now(); // reset ghost bot timer
    this.lastProgressTime = Date.now();

    const player = payload.player || 'Anonim';
    this.addScore(player, result.points || 0);
    const meta = result.meta || {};
    this.recordRoundScore(player, result.points || 0, meta.answer || meta.word || meta.sentence || null);

    for (const level of this.checkLevelUnlock()) {
      this.emit('level:unlock', {
        level,
        message: level === 2
          ? '🎉 Level 2 terbuka! Grid 10x10 + diagonal unlocked (high score ≥300)'
          : '🔥 Level 3 terbuka! Grid 12x12 unlocked (high score ≥500)'
      });
    }

    const { emoji, avatarUrl, useProfilePic, isNew, profileBaru, key } = this.assignAvatarIfNeeded(player, payload.profileUrl, payload.platform) || {};
    if (isNew || profileBaru) {
      this.emitAvatarSpawn({ player, key, platform: payload.platform || null, emoji, profileUrl: avatarUrl, avatarType: this.avatarType });
    }

    this.emit('update', game.buildStatePayload());
    this.emit('leaderboard:update', this.buildLeaderboardPayload()); this.emit('scores:update', this.buildFullScorePayload());
    this.emit('answer:correct', { player, key, platform: payload.platform || null, points: result.points || 0, ...(result.meta || {}) });

    if (game.isComplete()) this.handleRoundCompleted();
    return result;
  }

  // Handle event LIKE TikTok (tap layar) - untuk game yang memakai tap (LIKE_GAMES).
  async handleLike({ player, profileUrl, count }) {
    const name = player || 'Anonim';
    const likeCount = count || 1;

    if (!LIKE_GAMES.includes(this.activeGameId)) return;
    if (this.isGeneratingNext) return;
    if (!this.activeGame || !this.activeGame.handleLike) return;

    try {
      const result = this.activeGame.handleLike({ player: name, playerKey: `tiktok:${name}`, platform: 'tiktok', count: likeCount, profileUrl });
      if (result && result.ok) {
        this.recordRoundScore(name, result.points || 0); // tap: masuk skor ronde, bukan daftar jawaban
        const { emoji, avatarUrl, useProfilePic, isNew, profileBaru, key } = this.assignAvatarIfNeeded(name, profileUrl, 'tiktok') || {};
        if (isNew || profileBaru) {
          this.emitAvatarSpawn({ player: name, key, platform: 'tiktok', emoji, profileUrl: avatarUrl, avatarType: this.avatarType });
        }
        if (this.activeGame.isComplete()) this.handleRoundCompleted();
      }
    } catch (err) {
      console.error(`[Room ${this.username}] like error:`, err.message);
    }
  }
}

module.exports = { Room, MODE_RANDOM, MODE_FIXED };


