// Arena Blade Matematika — last blade standing.
//
// Penonton masuk arena dengan menjawab soal matematika (9 soal sekaligus,
// jawaban tiap kotak beda, yang terjawab langsung diganti). Foto profil
// penonton jadi bola, bilah pisau mengelilinginya dan berputar; angka HP
// di tengah diam. Blade bergerak dan bertabrakan sendiri (fisika di server,
// disiarkan ke overlay), HP berkurang tiap bentrok.
//
// Ekonomi (keputusan Paman 2026-12-19):
//   jawaban pertama masuk arena : HP 50, poin 20
//   jawaban benar berikutnya    : +5 poin, +5 HP
//   1 koin gift                 : +25 poin, +25 HP (1 koin = 5 jawaban)
//   tiap +25 poin               : tambah 1 bilah (1 -> 8), gergaji penuh
//                                 petir di 250 poin
// End game: last blade standing. Fase masuk cukup hitung mundur 5 menit
// (arahan Paman 2026-12-19: "gausah pake target kayak 20 gituan cukup
// hitung mundur aja" — tidak ada target peserta, tidak ada tutup karena
// sepi). Battle jalan terus selama hitung mundur, gerbang tutup saat
// hitung mundur habis, dengan peringatan bunyi 5 detik terakhir.
// Pengecualian: kalau peserta cuma 1 orang saat hitung mundur habis,
// ronde TIDAK diakhiri dan dia tidak dihilangkan — hitung mundur mulai
// lagi 5 menit menunggu lawan (Paman pernah test komen sendirian, pergi
// ke dapur, balik-balik usernya sudah hilang karena dijadikan juara
// sendiri lalu ronde reset). Juara/podium hanya kalau minimal 2 peserta
// pernah masuk ronde itu.
// KO sesudah gerbang tutup = eliminasi, dinding arena menyempit dan
// damage naik bertahap supaya HP raksasa tidak bisa mengulur ronde.
//
// CATATAN KONTRAK (pola sama seperti Labirin):
//  - handleAnswer() return { ok:false } untuk jawaban benar biasa, supaya
//    room tidak membanjiri socket + leaderboard tiap jawaban. State
//    disiarkan lewat broadcaster (di-throttle). Poin leaderboard diberikan
//    sekali di akhir ronde lewat callback addScore (juara + podium poin).
//  - Gift TIDAK lewat mapping gift trigger biasa: giftTrigger mendelegasikan
//    ke handleGift() game aktif kalau ada, jadi gift besar tidak memicu
//    next_question di tengah arena.

'use strict';

// ---------- konfigurasi ----------
const FASE_MASUK_MS = 5 * 60 * 1000;   // hitung mundur fase masuk: 5 menit, sederhana
const PERINGATAN_MS = 5 * 1000;        // peringatan bunyi 5 detik terakhir sebelum gerbang tutup
const PODIUM_MS = 8000;                // lama papan juara tampil
const MAKS_BERTARUNG_MS = 6 * 60 * 1000; // pengaman anti-molor sesudah gerbang tutup
const HP_AWAL = 50;
const POIN_AWAL = 20;
const POIN_BENAR = 5;
const POIN_PER_KOIN = 25;
const HP_MAKS = 999;
const DAMAGE = [5, 8, 11, 14, 17, 20, 23, 26, 30]; // per jumlah bilah, terakhir gergaji penuh
const NAMA_TIER = ['1 bilah', '2 bilah', '3 bilah', '4 bilah', '5 bilah', '6 bilah', '7 bilah', '8 bilah', 'gergaji petir'];
const TUKAR = { a: 25, b: 50, c: 40, d: 25, e: 75 }; // harga tukar HP per huruf
const SISA_HP_MIN = 10;                // tukar HP tidak boleh membunuh diri sendiri
const ARENA_W = 100;                   // ruang fisika: lebar 100 satuan
const ARENA_H = 72;                    // tinggi 72 satuan (rasio arena di layar)
const TICK_MS = 50;                    // fisika 20x/detik
const BROADCAST_MS = 100;              // siaran state maks 10x/detik
const MAKS_PEMAIN = 200;
const POIN_JUARA = [100, 60, 30];      // poin leaderboard juara + podium poin

const tierPoin = (poin) => (poin >= 250 ? 8 : Math.min(7, Math.max(0, Math.floor((poin - POIN_AWAL) / 25))));
const tier = (p) => Math.max(tierPoin(p.poin), p.bonusTier || 0);

// Ukuran bola terutama mengikuti HP saat ini (HP menipis = mengecil jelas),
// tumbuh melandai dengan batas, semua mengecil kalau peserta banyak.
// Satuan: piksel pada lebar arena acuan 480px, sama seperti simulasi.
function ukuran(p, jumlahHidup) {
  const f = Math.max(0.7, Math.min(1, Math.sqrt(10 / Math.max(10, jumlahHidup))));
  return (27 + 40 * (1 - Math.exp(-Math.max(0, p.hp) / 95)) + 4 * (1 - Math.exp(-p.poin / 300))) * f;
}
const radiusSatuan = (p, jumlahHidup) => (ukuran(p, jumlahHidup) * 1.6) / 2 / 4.8;

// Kecepatan gerak adaptif: pas peserta sedikit blade bergerak lebih cepat
// supaya gampang ketemu dan kena, pas ramai kembali normal biar tidak
// terlalu rusuh. Pengali diterapkan di tick saja, vx/vy dasar peserta
// tidak diubah permanen, dan menumpuk dengan turbo seperti biasa.
function pengaliCepat(jumlahHidup) {
  if (jumlahHidup <= 4) return 1.5;
  if (jumlahHidup <= 8) return 1.3;
  if (jumlahHidup <= 12) return 1.15;
  return 1;
}

// ---------- soal matematika ----------
function buatSoal(terpakai) {
  let t; let jw; let tries = 0;
  do {
    const j = Math.floor(Math.random() * 3);
    let a; let b;
    if (j === 0) { a = 3 + Math.floor(Math.random() * 40); b = 3 + Math.floor(Math.random() * 40); t = `${a} + ${b}`; jw = a + b; }
    else if (j === 1) { a = 15 + Math.floor(Math.random() * 60); b = 3 + Math.floor(Math.random() * (a - 4)); t = `${a} - ${b}`; jw = a - b; }
    else { a = 3 + Math.floor(Math.random() * 9); b = 3 + Math.floor(Math.random() * 9); t = `${a} x ${b}`; jw = a * b; }
    tries += 1;
  } while (terpakai.includes(jw) && tries < 60);
  return { t, jw };
}

// ---------- state ----------
let state = null;
let round = 0;
let broadcast = null;
let requestCompletion = null;
let addScoreFn = null;
let tickTimer = null;
let faseTimer = null;
let podiumTimer = null;
let broadcastTimer = null;
let eventSeq = 0;

function unref(t) { if (t && t.unref) t.unref(); return t; }
function clearTimers() {
  clearInterval(tickTimer); clearTimeout(faseTimer);
  clearTimeout(podiumTimer); clearTimeout(broadcastTimer);
  tickTimer = faseTimer = podiumTimer = broadcastTimer = null;
}
function scheduleBroadcast() {
  if (!broadcast || broadcastTimer) return;
  broadcastTimer = unref(setTimeout(() => {
    broadcastTimer = null;
    if (broadcast) broadcast();
  }, BROADCAST_MS));
}
const hidup = () => [...state.players.values()].filter((p) => !p.mati);
const namaPendek = (n) => String(n).slice(0, 24);

function catat(jenis, teks, extra) {
  state.feed.unshift({ id: ++eventSeq, jenis, teks, ...(extra || {}) });
  if (state.feed.length > 6) state.feed.length = 6;
}

function posisiSpawn() {
  // Titik paling kosong dari beberapa kandidat, biar pendatang baru tidak
  // langsung menempel blade veteran.
  let best = null;
  for (let i = 0; i < 14; i++) {
    const x = 14 + Math.random() * (ARENA_W - 28);
    const y = 12 + Math.random() * (ARENA_H - 24);
    let minD = Infinity;
    for (const p of hidup()) minD = Math.min(minD, Math.hypot(p.x - x, p.y - y));
    if (!best || minD > best.minD) best = { x, y, minD };
  }
  return best;
}

function buatPemain(nama, profileUrl) {
  const pos = posisiSpawn();
  const sudut = Math.random() * Math.PI * 2;
  const cepat = 7 + Math.random() * 5; // satuan/detik
  return {
    nama, profileUrl: profileUrl || '', hp: HP_AWAL, poin: POIN_AWAL, bonusTier: 0,
    x: pos.x, y: pos.y, vx: Math.cos(sudut) * cepat, vy: Math.sin(sudut) * cepat,
    cdUntil: 0, shieldUntil: 0, turboUntil: 0, mati: false, joinedAt: Date.now()
  };
}

function tambah(p, poin, hp, teksPop) {
  const sebelum = tier(p);
  p.poin += poin;
  p.hp = Math.min(HP_MAKS, p.hp + hp);
  if (teksPop) catat('pop', teksPop, { player: p.nama });
  if (tier(p) > sebelum) {
    catat('upgrade', `${p.nama} naik jadi ${NAMA_TIER[tier(p)]}!`, { player: p.nama });
  }
}

function newRound() {
  clearTimers();
  round += 1;
  const soal = [];
  for (let i = 0; i < 9; i++) soal.push(buatSoal(soal.map((s) => s.jw)));
  const now = Date.now();
  state = {
    phase: 'masuk', round, soal, players: new Map(), feed: [], antrean: new Set(),
    startedAt: now, endsAt: now + FASE_MASUK_MS, gateAt: 0,
    peringatanMulaiAt: 0, tutupPada: 0, alasanTutup: null,
    menyempit: 0, damageMult: 1, bentrokSeq: 0, juara: null, podium: [], endReason: null
  };
  catat('info', 'Arena dibuka, battle langsung jalan! Jawab soal buat ikut bertarung, gerbang tutup dalam 5 menit');
  faseTimer = unref(setTimeout(() => cekGerbang(Date.now()), FASE_MASUK_MS));
  tickTimer = unref(setInterval(tick, TICK_MS));
  scheduleBroadcast();
}

// Peserta BARU pertama kali masuk ronde ini. Hitung mundur fase masuk
// tidak berubah oleh peserta baru; fungsi ini hanya penanda titik masuk
// (dan tempat status menunggu lawan berubah jadi battle biasa).
function catatPesertaBaru() {
  if (state.players.size === 2) {
    catat('info', 'Lawan datang! Battle beneran dimulai, gerbang tutup saat hitung mundur habis');
  }
}

function mulaiPeringatan(alasan, mulaiAt, tutupPada) {
  state.alasanTutup = alasan;
  state.peringatanMulaiAt = mulaiAt;
  state.tutupPada = tutupPada;
  state.endsAt = tutupPada;
  catat('peringatan', 'Gerbang mau tutup, hitung mundur hampir habis! Yang belum masuk, jawab sekarang!');
  scheduleBroadcast();
}

// Hitung mundur habis tapi peserta cuma 1: jangan akhiri ronde, jangan
// hilangkan dia. Hitung mundur mulai lagi 5 menit menunggu lawan; blade
// tetap tampil berputar dan dia tetap bisa jawab soal menambah poin/HP.
function perpanjangMenungguLawan(now) {
  state.startedAt = now;
  state.endsAt = now + FASE_MASUK_MS;
  state.peringatanMulaiAt = 0;
  state.tutupPada = 0;
  state.alasanTutup = null;
  const solo = [...state.players.values()][0];
  catat('info', `Baru ${solo ? solo.nama : '1 peserta'} sendirian di arena, menunggu lawan... Jawab benar buat ikut battle!`,
    solo ? { player: solo.nama } : undefined);
  clearTimeout(faseTimer);
  faseTimer = unref(setTimeout(() => cekGerbang(Date.now()), FASE_MASUK_MS));
  scheduleBroadcast();
}

// Evaluasi hitung mundur fase masuk. Dipanggil tiap tick selama fase
// masuk dan oleh timer. now bisa disuntik test.
function cekGerbang(now) {
  if (!state || state.phase !== 'masuk') return;
  const elapsed = now - state.startedAt;
  if (elapsed >= FASE_MASUK_MS) {
    if (state.players.size === 1) { perpanjangMenungguLawan(now); return; }
    tutupGerbang('maks');
    return;
  }
  if (state.tutupPada) {
    if (now >= state.tutupPada) tutupGerbang(state.alasanTutup);
    return;
  }
  // Peringatan 5 detik terakhir, hanya kalau gerbang memang akan tutup
  // (peserta >= 2; sendirian hitung mundurnya mulai lagi, bukan tutup).
  if (state.players.size >= 2 && elapsed >= FASE_MASUK_MS - PERINGATAN_MS) {
    mulaiPeringatan('maks', state.startedAt + FASE_MASUK_MS - PERINGATAN_MS,
      state.startedAt + FASE_MASUK_MS);
  }
}

function tutupGerbang(alasan) {
  if (!state || state.phase !== 'masuk') return;
  state.alasanTutup = alasan || state.alasanTutup || 'maks';
  const h = hidup();
  if (h.length === 0) {
    // Tidak ada yang masuk: ronde selesai, rotasi lanjut ke game lain.
    state.phase = 'done';
    state.endReason = 'kosong';
    scheduleBroadcast();
    if (typeof requestCompletion === 'function') requestCompletion();
    return;
  }
  state.phase = 'bertarung';
  state.gateAt = Date.now();
  state.endsAt = state.gateAt + MAKS_BERTARUNG_MS;
  catat('gerbang', 'Gerbang ditutup, hitung mundur habis! KO = eliminasi, arena mulai menyempit!');
  faseTimer = unref(setTimeout(() => {
    const sisa = hidup().sort((a, b) => b.hp - a.hp);
    if (sisa.length) selesaiRonde(sisa[0], 'waktu');
  }, MAKS_BERTARUNG_MS));
  scheduleBroadcast();
  if (h.length === 1) selesaiRonde(h[0], 'sendiri');
}

function selesaiRonde(juara, alasan) {
  if (!state || state.phase === 'podium' || state.phase === 'done') return;
  // Juara/podium hanya kalau minimal 2 peserta pernah masuk ronde ini.
  if (state.players.size < 2) return;
  clearTimeout(faseTimer); faseTimer = null;
  state.phase = 'podium';
  state.endReason = alasan;
  state.juara = juara ? juara.nama : null;
  const urutPoin = [...state.players.values()].sort((a, b) => b.poin - a.poin);
  state.podium = urutPoin.slice(0, 3).map((p) => ({ player: namaPendek(p.nama), poin: p.poin }));
  catat('juara', `${juara ? juara.nama : '-'} juara, last blade standing!`, { player: juara ? juara.nama : '' });
  // Poin leaderboard sekali di akhir: juara 100, podium poin berikutnya 60/30.
  if (typeof addScoreFn === 'function') {
    const penerima = [];
    if (juara) penerima.push(juara.nama);
    for (const p of urutPoin) {
      if (penerima.length >= 3) break;
      if (!penerima.includes(p.nama)) penerima.push(p.nama);
    }
    penerima.forEach((nama, i) => { try { addScoreFn(nama, POIN_JUARA[i]); } catch (e) { /* noop */ } });
  }
  scheduleBroadcast();
  podiumTimer = unref(setTimeout(() => {
    podiumTimer = null;
    if (!state) return;
    state.phase = 'done';
    if (typeof requestCompletion === 'function') requestCompletion();
    else newRound();
  }, PODIUM_MS));
}

function cekKO(p, oleh) {
  if (p.hp > 0 || p.mati) return;
  p.mati = true;
  if (oleh && oleh !== p) oleh.poin += 15;
  if (state.phase === 'masuk') {
    catat('ko', `${p.nama} KO${oleh ? ` oleh ${oleh.nama}` : ''}! Jawab lagi buat masuk`, { player: p.nama });
    scheduleBroadcast();
    return;
  }
  catat('eliminasi', `${p.nama} tereliminasi${oleh ? ` oleh ${oleh.nama}` : ''}! Sisa ${hidup().length} blade`, { player: p.nama });
  const h = hidup();
  if (h.length <= 1) selesaiRonde(h[0] || oleh || p, 'terakhir');
  else scheduleBroadcast();
}

function ledakan(pelaku, radius, damage, label) {
  catat('boom', `${pelaku.nama} ${label}!`, { player: pelaku.nama, x: pelaku.x, y: pelaku.y });
  for (const o of hidup()) {
    if (o === pelaku) continue;
    const d = Math.hypot(o.x - pelaku.x, o.y - pelaku.y);
    if (d < radius) {
      if (Date.now() >= o.shieldUntil) o.hp -= damage;
      o.vx += (o.x > pelaku.x ? 1 : -1) * 6;
      o.vy += (o.y > pelaku.y ? 1 : -1) * 5;
      cekKO(o, pelaku);
    }
  }
}

// ---------- fisika ----------
function tick() {
  // Battle jalan penuh sejak fase masuk: fisika, bentrok, damage, upgrade
  // dan gift aktif sambil peserta baru masuk. Gerbang tutup hanya mengubah
  // KO jadi eliminasi supaya ronde bisa selesai dan ada juara.
  if (!state || (state.phase !== 'masuk' && state.phase !== 'bertarung')) return;
  const now = Date.now();
  if (state.phase === 'masuk') cekGerbang(now);
  const dt = TICK_MS / 1000;
  const h = hidup();

  if (state.phase === 'bertarung') {
    const t = (now - state.gateAt) / 1000;
    state.menyempit = Math.min(22, t * 0.22);
    state.damageMult = Math.min(3, 1 + Math.floor(t / 30) * 0.5);
  }
  const sx = state.menyempit;
  const sy = state.menyempit * 0.72;

  const pengali = pengaliCepat(h.length);
  for (const p of h) {
    const sp = (now < p.turboUntil ? 1.7 : 1) * pengali;
    p.x += p.vx * sp * dt;
    p.y += p.vy * sp * dt;
    const r = radiusSatuan(p, h.length);
    if (p.x < sx + r) { p.x = sx + r; p.vx = Math.abs(p.vx); }
    if (p.x > ARENA_W - sx - r) { p.x = ARENA_W - sx - r; p.vx = -Math.abs(p.vx); }
    if (p.y < sy + r) { p.y = sy + r; p.vy = Math.abs(p.vy); }
    if (p.y > ARENA_H - sy - r) { p.y = ARENA_H - sy - r; p.vy = -Math.abs(p.vy); }
  }

  for (let i = 0; i < h.length; i++) {
    for (let j = i + 1; j < h.length; j++) {
      const A = h[i]; const B = h[j];
      if (A.mati || B.mati) continue;
      const dx = A.x - B.x; const dy = A.y - B.y;
      const d = Math.hypot(dx, dy);
      const min = radiusSatuan(A, h.length) + radiusSatuan(B, h.length);
      if (d >= min || d === 0) continue;
      const nx = dx / d; const ny = dy / d;
      const geser = (min - d) / 2 + 0.05;
      A.x += nx * geser; A.y += ny * geser;
      B.x -= nx * geser; B.y -= ny * geser;
      const tvx = A.vx; A.vx = B.vx; B.vx = tvx;
      const tvy = A.vy; A.vy = B.vy; B.vy = tvy;
      if (now >= A.cdUntil && now >= B.cdUntil) {
        A.cdUntil = B.cdUntil = now + 700;
        state.bentrokSeq += 1;
        if (now >= A.shieldUntil) A.hp -= DAMAGE[tier(B)] * state.damageMult * (now < B.turboUntil ? 2 : 1);
        if (now >= B.shieldUntil) B.hp -= DAMAGE[tier(A)] * state.damageMult * (now < A.turboUntil ? 2 : 1);
        cekKO(A, B);
        cekKO(B, A);
      }
    }
  }
  if (h.length) scheduleBroadcast();
}

// ---------- tukar HP (huruf A-E) ----------
function tukarHp(p, huruf) {
  const harga = TUKAR[huruf];
  if (!harga) return { ok: false, msg: 'Huruf tidak dikenal' };
  if (p.hp - harga < SISA_HP_MIN) {
    catat('info', `${p.nama} HP belum cukup buat tukar ${huruf.toUpperCase()} (${harga} HP)`, { player: p.nama });
    scheduleBroadcast();
    return { ok: false, msg: 'HP belum cukup' };
  }
  if (huruf === 'a' && tier(p) >= 8) return { ok: false, msg: 'Blade sudah gergaji penuh' };
  p.hp -= harga;
  const now = Date.now();
  if (huruf === 'a') {
    p.bonusTier = Math.min(8, tier(p) + 1);
    catat('upgrade', `${p.nama} tukar HP, blade naik jadi ${NAMA_TIER[tier(p)]}!`, { player: p.nama });
  } else if (huruf === 'b') {
    ledakan(p, 26, 50, 'tukar HP jadi Boom');
  } else if (huruf === 'c') {
    p.shieldUntil = now + 10000;
    catat('info', `${p.nama} pakai Shield 10 detik`, { player: p.nama });
  } else if (huruf === 'd') {
    p.turboUntil = now + 10000;
    catat('info', `${p.nama} Turbo 10 detik, damage 2x!`, { player: p.nama });
  } else if (huruf === 'e') {
    const target = hidup().filter((o) => o !== p).sort((a, b) => b.hp - a.hp)[0];
    if (target) {
      catat('boom', `${p.nama} petir menyambar ${target.nama}!`, { player: p.nama, x: target.x, y: target.y });
      if (now >= target.shieldUntil) target.hp -= 75;
      cekKO(target, p);
    }
  }
  scheduleBroadcast();
  return { ok: false, msg: 'Tukar HP jalan' };
}

// ---------- kontrak game ----------
module.exports = {
  id: 'arena-blade',

  setBroadcaster(fn, completeFn, scoreFn) {
    broadcast = fn;
    requestCompletion = typeof completeFn === 'function' ? completeFn : null;
    addScoreFn = typeof scoreFn === 'function' ? scoreFn : null;
  },

  init() { round = 0; newRound(); },

  parseComment(text) {
    const s = String(text || '').trim().toLowerCase();
    if (/^[a-e]$/.test(s)) return { arenaExchange: s };
    const m = s.match(/^=?\s*(-?\d{1,4})$/);
    if (m) return { arenaAnswer: Number(m[1]) };
    return null;
  },

  handleAnswer({ arenaAnswer, arenaExchange, player, profileUrl }) {
    if (!state || state.phase === 'podium' || state.phase === 'done') return { ok: false, msg: 'Ronde belum jalan' };
    const nama = player ? String(player) : '';
    if (!nama) return { ok: false, msg: 'Pemain tidak valid' };
    let p = state.players.get(nama);
    if (p && profileUrl && !p.profileUrl) p.profileUrl = profileUrl;

    if (arenaExchange) {
      if (!p || p.mati) return { ok: false, msg: 'Belum di arena' };
      return tukarHp(p, arenaExchange);
    }
    if (typeof arenaAnswer !== 'number') return { ok: false, msg: 'Bukan jawaban' };

    const idx = state.soal.findIndex((s) => s.jw === arenaAnswer);
    if (idx === -1) return { ok: false, msg: 'Jawaban tidak ada di kotak' };

    // Gerbang sudah tutup: pendatang baru antre ronde berikutnya, yang
    // tereliminasi tidak bisa masuk lagi.
    if (state.phase === 'bertarung' && (!p || p.mati)) {
      state.antrean.add(nama);
      catat('info', `${nama} antre ronde berikutnya (gerbang sudah tutup)`, { player: nama });
      scheduleBroadcast();
      return { ok: false, msg: 'Antre ronde berikutnya' };
    }

    const soalTerjawab = state.soal[idx];
    state.soal[idx] = buatSoal(state.soal.filter((_, i) => i !== idx).map((s) => s.jw));

    if (!p) {
      if (state.players.size >= MAKS_PEMAIN) return { ok: false, msg: 'Arena penuh' };
      p = buatPemain(nama, profileUrl);
      state.players.set(nama, p);
      catatPesertaBaru();
      catat('masuk', `${nama} masuk arena! HP ${HP_AWAL}`, { player: nama });
    } else if (p.mati) {
      // KO di fase masuk: jawab benar = masuk lagi, poin tetap.
      const pos = posisiSpawn();
      p.mati = false; p.hp = HP_AWAL; p.x = pos.x; p.y = pos.y;
      catat('masuk', `${nama} masuk lagi! HP ${HP_AWAL}`, { player: nama });
    } else {
      tambah(p, POIN_BENAR, POIN_BENAR, `+${POIN_BENAR}`);
      catat('benar', `${nama} jawab ${soalTerjawab.t} = ${soalTerjawab.jw} benar!`, { player: nama, soal: idx });
    }
    scheduleBroadcast();
    return { ok: false, msg: 'Benar' };
  },

  // Dipanggil giftTrigger (delegasi, bukan mapping biasa) saat gift masuk
  // dan game ini aktif. Return { handled, action, message }.
  handleGift({ sender, giftName, giftCoins, profileUrl }) {
    const nama = sender ? String(sender) : '';
    if (!nama || !state || state.phase === 'podium' || state.phase === 'done') {
      return { handled: false, reason: 'arena-tidak-jalan' };
    }
    let p = state.players.get(nama);
    if (state.phase === 'bertarung' && (!p || p.mati)) {
      state.antrean.add(nama);
      catat('gift', `${nama} gift ${giftName}, antre ronde berikutnya`, { player: nama });
      scheduleBroadcast();
      return { handled: true, action: 'arena_antre', message: 'Gift diterima, antre ronde berikutnya' };
    }
    if (!p) {
      if (state.players.size >= MAKS_PEMAIN) return { handled: false, reason: 'arena-penuh' };
      p = buatPemain(nama, profileUrl);
      state.players.set(nama, p);
      catatPesertaBaru();
      catat('masuk', `${nama} masuk arena lewat gift! HP ${HP_AWAL}`, { player: nama });
    } else if (p.mati) {
      const pos = posisiSpawn();
      p.mati = false; p.hp = HP_AWAL; p.x = pos.x; p.y = pos.y;
    }
    if (profileUrl && !p.profileUrl) p.profileUrl = profileUrl;

    const g = String(giftName || '').toLowerCase();
    const koin = Math.max(0, Number(giftCoins) || 0);
    let pesan;
    if (g.includes('perfume')) {
      p.bonusTier = 8;
      p.shieldUntil = Date.now() + 10000;
      tambah(p, Math.max(0, 250 - p.poin), 100);
      pesan = `${nama} Perfume! Blade jadi gergaji petir + Shield`;
    } else if (g.includes('doughnut') || g.includes('donut')) {
      tambah(p, 30 * POIN_PER_KOIN / 5, 100); // +150 poin, +100 HP
      pesan = `${nama} Doughnut! Boom besar`;
      catat('gift', pesan, { player: nama });
      ledakan(p, 36, 100, 'Boom besar Doughnut');
      scheduleBroadcast();
      return { handled: true, action: 'arena_gift', message: pesan };
    } else if (g.includes('cap')) {
      tambah(p, 99 * POIN_PER_KOIN / 5, 150);
      pesan = `${nama} Cap! Meteor ke semua lawan`;
      catat('gift', pesan, { player: nama });
      for (const o of hidup()) {
        if (o === p) continue;
        if (Date.now() >= o.shieldUntil) o.hp -= 75;
        cekKO(o, p);
      }
      scheduleBroadcast();
      return { handled: true, action: 'arena_gift', message: pesan };
    } else {
      // Rose, Heart, dan gift lain: 1 koin = +25 poin +25 HP.
      const gain = Math.min(koin, 99) * POIN_PER_KOIN;
      tambah(p, gain, gain, `+${gain}`);
      pesan = `${nama} gift ${giftName} (${koin} koin) +${gain} HP & poin`;
    }
    catat('gift', pesan, { player: nama });
    scheduleBroadcast();
    return { handled: true, action: 'arena_gift', message: pesan };
  },

  isComplete() { return !!state && state.phase === 'done'; },

  async onComplete() {
    newRound();
    return { success: true, source: 'arena-blade' };
  },

  reset() { round = 0; newRound(); },

  buildClueList() { return `Arena Blade Matematika - Ronde ${state ? state.round : 1}`; },

  buildStatePayload() {
    if (!state) return { phase: 'masuk', round: 1, soal: [], players: [], feed: [] };
    const now = Date.now();
    const h = hidup();
    return {
      phase: state.phase,
      round: state.round,
      startedAt: state.startedAt,
      endsAt: state.endsAt,
      faseMasuk: {
        peserta: state.players.size,
        durasiDetik: FASE_MASUK_MS / 1000,
        tutupPada: state.startedAt + FASE_MASUK_MS,
        menungguLawan: state.phase === 'masuk' && state.players.size === 1,
        peringatan: !!state.tutupPada,
        alasanTutup: state.alasanTutup
      },
      serverTime: now,
      menyempit: Math.round(state.menyempit * 10) / 10,
      damageMult: state.damageMult,
      bentrokSeq: state.bentrokSeq,
      soal: state.soal.map((s) => s.t),
      totalPlayers: state.players.size,
      alive: h.length,
      antrean: state.antrean.size,
      players: [...state.players.values()].map((p) => ({
        n: namaPendek(p.nama),
        img: p.profileUrl || '',
        hp: Math.max(0, Math.round(p.hp)),
        poin: p.poin,
        tier: tier(p),
        x: Math.round(p.x * 10) / 10,
        y: Math.round((p.y / ARENA_H) * 1000) / 10,
        mati: p.mati,
        shield: now < p.shieldUntil,
        turbo: now < p.turboUntil
      })),
      feed: state.feed,
      juara: state.juara,
      podium: state.podium,
      endReason: state.endReason
    };
  },

  getAdminAnswers() {
    if (!state) return { title: 'Arena Blade Matematika', items: [] };
    return {
      title: `Arena Blade Matematika - Ronde ${state.round} (${state.phase})`,
      items: [
        ...state.soal.map((s, i) => ({ label: `Soal ${i + 1}: ${s.t}`, answer: String(s.jw), solved: false })),
        { label: 'Blade hidup', answer: `${hidup().length}/${state.players.size}`, solved: false },
        ...(state.juara ? [{ label: 'Juara', answer: state.juara, solved: true }] : [])
      ]
    };
  },

  // dipakai test
  _tutupGerbang: tutupGerbang,
  _cekGerbang: cekGerbang,
  _tierPoin: tierPoin,
  _pengaliCepat: pengaliCepat
};
