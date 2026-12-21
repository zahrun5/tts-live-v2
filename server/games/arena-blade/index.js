// Arena Blade Matematika — versi bilah saja, ronde 3 menit.
//
// Penonton masuk arena dengan menjawab soal matematika (12 soal sekaligus, 3 baris x 4,
// jawaban tiap kotak beda, yang terjawab langsung diganti). Foto profil
// penonton jadi bola, bilah pisau mengelilinginya dan berputar; angka di
// tengah adalah JUMLAH BILAH dan diam (tidak ikut berputar). Blade
// bergerak dan bertabrakan sendiri (fisika di server, disiarkan ke
// overlay).
//
// SATU angka saja (keputusan Paman 2026-12-19, menggantikan HP + poin +
// tukar A-E yang terlalu rumit buat penonton random): jumlah bilah.
// Bilah adalah nyawa, kekuatan, dan skor sekaligus — sekali lihat
// langsung paham:
//   masuk jawab benar      : mulai 5 bilah
//   jawab benar lagi       : +1 bilah
//   gift                   : +10 bilah per koin (Rose 1 koin +10,
//                            Heart 5 koin +50, Cap 99 koin +500
//                            kena cap), semua gift sama, tidak ada
//                            efek khusus; gain dibatasi maks +500
//                            bilah per gift supaya Lion tidak absurd
//   damage tabrakan        : 5% bilah penyerang dibulatkan, minimal 1,
//                            tanpa tingkatan lantai dan tanpa batas
//                            atas (keputusan Paman 2026-12-19: 1-29
//                            bilah damage 1, 30-49 damage 2, 50
//                            damage 3, 100 damage 5, 600 damage 30).
//                            Yang besar unggul karena bilahnya lebih
//                            banyak, bukan pukulannya lebih sakit di
//                            ukuran kecil, dan duel raksasa seperti
//                            600 lawan 700 tetap bisa selesai dengan
//                            ada yang mati. Tabrakan dua-duanya kena
//                            damage lawan bersamaan.
//   bonus eksekusi         : +3 bilah per korban yang mati olehmu
//                            (dicoba lagi atas permintaan Paman
//                            2026-12-19; kalau terlalu besar turun ke 2)
//   bilah habis (<= 0)     : mati, tapi BISA HIDUP LAGI di ronde yang
//                            sama (keputusan Paman 2026-12-19): jawab
//                            benar pertama sesudah mati = hidup lagi
//                            mulai 5 bilah seperti pendatang baru;
//                            gift sesudah mati = hidup lagi 5 bilah +
//                            bilah gift, sama persis pendatang baru
// Ronde total 3 menit, masuk KAPAN SAJA selama ronde (keputusan Paman
// 2026-12-19 saat live). Selama belum ada pemain yang masuk, ronde
// MENUNGGU: jam tidak jalan, arena ukuran penuh dan tidak menyusut,
// soal tetap tampil dan bisa dijawab. Pemain pertama yang masuk
// (jawab benar atau gift) memulai jam 3 menit dari awal. Menit 0-1
// arena ukuran penuh; menit 1-3 arena
// menyusut terus sampai kecil banget (sisa lebar main 30% lebar awal,
// tidak berhenti di tengah) supaya bentrok makin sering, tanpa pengali
// damage. Di menit 3 juara adalah bilah terbanyak di antara peserta
// yang masih hidup. Kalau semua mati sebelum menit 3, arena kosong
// menunggu pendatang baru; kalau di menit 3 tidak ada yang hidup, juara
// bilah terbanyak dari semua peserta ronde itu (usulan pus). Sesudah
// penyusutan dimulai (menit >= 1), kalau pemain yang hidup tinggal 1,
// hitung mundur 10 detik tampil jelas di arena: ada peserta baru yang
// gabung/hidup lagi, hitung mundur batal dan ronde lanjut; tidak ada
// yang gabung, ronde otomatis berakhir dan pemain tunggal itu juara.
// Sebelum menit 1 peserta tunggal tetap menunggu tanpa hitung mundur.
//
// CATATAN KONTRAK (pola sama seperti Labirin):
//  - handleAnswer() return { ok:false } untuk jawaban benar biasa, supaya
//    room tidak membanjiri socket + leaderboard tiap jawaban. State
//    disiarkan lewat broadcaster (di-throttle). Poin leaderboard diberikan
//    sekali di akhir ronde lewat callback addScore (juara + podium).
//  - Rekor kemenangan (juara ronde terbanyak) disimpan persisten per
//    room di rekor-menang.json di folder game milik room ini
//    (data/rooms/<username>/games/arena-blade/), jadi melewati restart
//    server dan ronde. syncTemplate hanya menimpa file .js, file rekor
//    tidak ketimpa update kode. Template repo tidak membawa file rekor.
//  - Gift TIDAK lewat mapping gift trigger biasa: giftTrigger mendelegasikan
//    ke handleGift() game aktif kalau ada, jadi gift besar tidak memicu
//    next_question di tengah arena.

'use strict';

// ---------- konfigurasi ----------
const RONDE_MS = 3 * 60 * 1000;        // ronde total 3 menit
const MENYUSUT_MS = 1 * 60 * 1000;     // arena mulai menyusut di menit 1
const DURASI_MENYUSUT_MS = 2 * 60 * 1000; // menyusut terus 2 menit terakhir
const MENYEMPIT_MAKS = 35;             // inset maks per sisi: sisa lebar main 30%
const PERPANJANGAN_MS = 3 * 60 * 1000; // peserta sendirian: perpanjang 3 menit menunggu lawan
const PERINGATAN_MS = 5 * 1000;        // peringatan bunyi 5 detik terakhir ronde
const PODIUM_MS = 10000;               // lama papan juara tampil
const PODIUM_BROADCAST_MS = 500;       // selama podium state disiarkan ulang, jangan bergantung satu paket
const BILAH_AWAL = 5;                  // masuk arena mulai 5 bilah
const BILAH_BENAR = 1;                 // jawab benar lagi +1 bilah
const BILAH_PER_KOIN = 10;             // gift +10 bilah per koin (1 koin = 10 Blade)
const SISA_SATU_MS = 10 * 1000;        // hitung mundur akhir saat sisa 1 pemain sesudah menyusut
const MAKS_BILAH_GIFT = 500;           // batas gain per gift: Cap 99 koin terasa besar, Lion tidak absurd
const BONUS_EKSEKUSI = 3;              // +3 bilah per eksekusi
const ARENA_W = 100;                   // ruang fisika: lebar 100 satuan
const ARENA_H = 72;                    // tinggi 72 satuan (rasio arena di layar)
const TICK_MS = 50;                    // fisika 20x/detik
const BROADCAST_MS = 67;               // siaran state maks ~15x/detik: snapshot lebih rapat
                                       // buat buffer interpolasi klien, payload tetap ramping
const MAKS_PEMAIN = 200;
const POIN_JUARA = [100, 60, 30];      // poin leaderboard juara + podium
const JUMLAH_TEMA = 4;                 // tema warna arena berganti tiap ronde
const JUMLAH_POLA = 6;                 // pola lantai arena (garis/catur/bulat/diagonal/polos) berganti tiap ronde

const fs = require('fs');
const path = require('path');
// File rekor kemenangan per room. Di produksi modul ini jalan dari
// salinan folder games milik room, jadi __dirname adalah folder room
// itu sendiri. Test mengarahkan ke file temp lewat env supaya repo
// template tidak kotor data juara test.
const REKOR_FILE = process.env.ARENA_BLADE_REKOR_FILE
  || path.join(__dirname, 'rekor-menang.json');
let rekorMenang = null; // { nama: jumlahMenang }, dimuat sekali malas
function muatRekor() {
  if (rekorMenang) return rekorMenang;
  rekorMenang = {};
  try {
    const data = JSON.parse(fs.readFileSync(REKOR_FILE, 'utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [nama, n] of Object.entries(data)) {
        const jumlah = Math.floor(Number(n));
        if (nama && jumlah > 0) rekorMenang[String(nama).slice(0, 64)] = jumlah;
      }
    }
  } catch (e) { /* belum ada file / rusak: mulai dari kosong, jangan crash */ }
  return rekorMenang;
}
function simpanRekor() {
  try {
    const tmp = REKOR_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(rekorMenang), 'utf8');
    fs.renameSync(tmp, REKOR_FILE); // atomik: restart di tengah tidak merusak
  } catch (e) { /* rekor gagal simpan tidak boleh menjatuhkan ronde */ }
}
function catatKemenangan(nama) {
  if (!nama) return;
  const rekor = muatRekor();
  rekor[nama] = (rekor[nama] || 0) + 1;
  // Jaga file tetap ramping: simpan 200 teratas saja.
  const entri = Object.entries(rekor);
  if (entri.length > 200) {
    entri.sort((a, b) => b[1] - a[1]);
    rekorMenang = Object.fromEntries(entri.slice(0, 200));
  }
  simpanRekor();
}
// Reset rekor menang dari dashboard pemilik room: data lama di-backup
// dulu ke berkas bertanggal di folder yang sama, baru dikosongkan di
// memori + file, jadi panel overlay langsung kosong tanpa restart dan
// data lama masih bisa dikembalikan manual kalau berubah pikiran.
function resetRekorMenang() {
  const lama = { ...muatRekor() };
  const kini = new Date();
  const cap = kini.getFullYear()
    + String(kini.getMonth() + 1).padStart(2, '0')
    + String(kini.getDate()).padStart(2, '0')
    + '-' + String(kini.getHours()).padStart(2, '0')
    + String(kini.getMinutes()).padStart(2, '0')
    + String(kini.getSeconds()).padStart(2, '0');
  let backup = REKOR_FILE + '.bak-' + cap;
  for (let i = 2; fs.existsSync(backup); i++) backup = REKOR_FILE + '.bak-' + cap + '-' + i;
  fs.writeFileSync(backup, JSON.stringify(lama), 'utf8');
  rekorMenang = {};
  try {
    const tmp = REKOR_FILE + '.tmp';
    fs.writeFileSync(tmp, '{}', 'utf8');
    fs.renameSync(tmp, REKOR_FILE);
  } catch (e) {
    rekorMenang = lama; // gagal kosongkan file: jangan pura-pura berhasil
    throw e;
  }
  return { backup: path.basename(backup), jumlahSebelumnya: Object.keys(lama).length };
}
function rekorTeratas() {
  return Object.entries(muatRekor())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([player, menang]) => ({ player: String(player).slice(0, 24), menang }));
}

// Damage tabrakan: 5% bilah penyerang dibulatkan, minimal 1, tanpa
// tingkatan lantai dan tanpa batas atas. Contoh: 1-29 bilah damage 1,
// 30-49 damage 2, 50 damage 3, 100 damage 5, 600 damage 30, 700
// damage 35. Penyerang tetap ikut kena damage lawan.
function damageBilah(bilah) {
  return Math.max(1, Math.round(bilah * 0.05));
}

// Ukuran bola mengikuti jumlah bilah (bilah menipis = mengecil jelas),
// tumbuh melandai dengan batas, semua mengecil kalau peserta banyak.
// Satuan: piksel pada lebar arena acuan 480px, sama seperti overlay.
function ukuran(p, jumlahHidup) {
  const f = Math.max(0.7, Math.min(1, Math.sqrt(10 / Math.max(10, jumlahHidup))));
  return (26 + 38 * (1 - Math.exp(-Math.max(0, p.bilah) / 30))) * f;
}
const radiusSatuan = (p, jumlahHidup) => (ukuran(p, jumlahHidup) * 1.6) / 2 / 4.8;

// Kecepatan gerak adaptif: pas peserta sedikit blade bergerak lebih cepat
// supaya gampang ketemu dan kena, pas ramai kembali normal biar tidak
// terlalu rusuh. Pengali diterapkan di tick saja, vx/vy dasar peserta
// tidak diubah permanen.
function pengaliCepat(jumlahHidup) {
  if (jumlahHidup <= 4) return 1.6;
  if (jumlahHidup <= 8) return 1.35;
  if (jumlahHidup <= 12) return 1.15;
  return 1;
}

// ---------- soal matematika ----------
let soalSeq = 0; // id unik tiap soal, klien mendeteksi kotak yang berganti pakai id ini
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
  return { id: ++soalSeq, t, jw };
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
let podiumBroadcastTimer = null;
let broadcastTimer = null;
let eventSeq = 0;
let stateSeq = 0;          // nomor urut snapshot posisi buat klien
let broadcastTerakhir = 0; // jadwal siaran sejajar, bukan 100-150ms acak

function unref(t) { if (t && t.unref) t.unref(); return t; }
function clearTimers() {
  clearInterval(tickTimer); clearTimeout(faseTimer);
  clearTimeout(podiumTimer); clearTimeout(broadcastTimer);
  clearInterval(podiumBroadcastTimer);
  tickTimer = faseTimer = podiumTimer = broadcastTimer = podiumBroadcastTimer = null;
}
function scheduleBroadcast() {
  if (!broadcast || broadcastTimer) return;
  // Sejajarkan ke siaran terakhir. Cara lama (timer 100ms dari panggilan
  // pertama, panggilan tick berikutnya baru sesudah timer mati) membuat
  // jarak siaran bergoyang 100-150ms tergantung fase tick/event, dan
  // goyangan itu yang terasa sebagai gerakan pelan-kencang di overlay.
  const tunggu = Math.max(0, BROADCAST_MS - (Date.now() - broadcastTerakhir));
  broadcastTimer = unref(setTimeout(() => {
    broadcastTimer = null;
    broadcastTerakhir = Date.now();
    if (broadcast) broadcast();
  }, tunggu));
}
const hidup = () => [...state.players.values()].filter((p) => !p.mati);
const namaPendek = (n) => String(n).slice(0, 24);

function catat(jenis, teks, extra) {
  state.feed.unshift({ id: ++eventSeq, jenis, teks, waktu: Date.now(), ...(extra || {}) });
  if (state.feed.length > 6) state.feed.length = 6;
}

function posisiSpawn() {
  // Titik paling kosong dari beberapa kandidat, biar pendatang baru tidak
  // langsung menempel blade veteran.
  const h = hidup();
  // Spawn/hidup lagi harus di dalam area main saat ini: di fase
  // menyusut dinding sudah masuk jauh, titik spawn lama bisa di luar.
  const sx = state ? state.menyempit : 0;
  const sy = sx * 0.72;
  const xMin = Math.min(ARENA_W / 2, sx + 7);
  const xMaks = Math.max(ARENA_W / 2, ARENA_W - sx - 7);
  const yMin = Math.min(ARENA_H / 2, sy + 7);
  const yMaks = Math.max(ARENA_H / 2, ARENA_H - sy - 7);
  let best = null;
  for (let i = 0; i < 14; i++) {
    const x = xMin + Math.random() * Math.max(0, xMaks - xMin);
    const y = yMin + Math.random() * Math.max(0, yMaks - yMin);
    let minD = Infinity;
    for (const p of h) minD = Math.min(minD, Math.hypot(p.x - x, p.y - y));
    if (!best || minD > best.minD) best = { x, y, minD };
  }
  return best;
}

function buatPemain(nama, profileUrl, kunci) {
  const pos = posisiSpawn();
  const sudut = Math.random() * Math.PI * 2;
  const cepat = 9 + Math.random() * 6; // satuan/detik, dikencangkan dari 7-12
  return {
    nama, kunci: kunci || nama, profileUrl: profileUrl || '', bilah: BILAH_AWAL,
    x: pos.x, y: pos.y, vx: Math.cos(sudut) * cepat, vy: Math.sin(sudut) * cepat,
    cdUntil: 0, mati: false, joinedAt: Date.now()
  };
}

// Hidup lagi sesudah mati: persis pendatang baru (posisi spawn baru,
// kecepatan baru, bilah mulai BILAH_AWAL), foto profil tetap.
function hidupLagi(p, profileUrl) {
  const segar = buatPemain(p.nama, profileUrl || p.profileUrl, p.kunci);
  Object.assign(p, segar);
  return p;
}

function tambahBilah(p, jumlah, teksPop, extraPop) {
  const damageSebelum = damageBilah(p.bilah);
  p.bilah += jumlah;
  if (teksPop) {
    // Pop bonus pemain yang sama dalam jendela 900ms digabung jadi satu
    // "+N bilah": saat gift datang bersamaan overlay tidak perlu membuat
    // belasan elemen pop + gambar sekaligus.
    const now = Date.now();
    const lama = state.feed.find((f) => f.jenis === 'pop' && f.player === p.nama
      && typeof f.jumlahPop === 'number' && now - (f.waktu || 0) < 900);
    if (lama) {
      lama.jumlahPop += jumlah;
      lama.teks = `+${lama.jumlahPop} bilah`;
      lama.waktu = now;
      lama.id = ++eventSeq;
      if (extraPop && extraPop.giftImg) lama.giftImg = extraPop.giftImg;
      state.feed.splice(state.feed.indexOf(lama), 1);
      state.feed.unshift(lama);
    } else {
      catat('pop', teksPop, { player: p.nama, playerKey: p.kunci || p.nama, jumlahPop: jumlah, ...(extraPop || {}) });
    }
  }
  if (damageBilah(p.bilah) > damageSebelum) {
    catat('upgrade', `${p.nama} damage naik jadi ${damageBilah(p.bilah)} (${p.bilah} bilah)!`, { player: p.nama });
  }
}

function newRound() {
  clearTimers();
  round += 1;
  const soal = [];
  for (let i = 0; i < 12; i++) soal.push(buatSoal(soal.map((s) => s.jw)));
  state = {
    // Menunggu pemain pertama: jam ronde belum jalan, arena tidak
    // menyusut sendiri. startedAt/endsAt/menyusutPada baru diisi saat
    // pemain pertama masuk (mulaiRonde).
    phase: 'menunggu', round, soal, players: new Map(), feed: [],
    startedAt: null, endsAt: null, menyusutPada: null,
    sudahMenyusut: false, peringatanAkhir: false, sisaSatu: null,
    menyempit: 0, bentrokSeq: 0, juara: null, juaraImg: '', podium: [], endReason: null,
    tema: (round - 1) % JUMLAH_TEMA,
    // Pola lantai bergilir 6 pola: tidak pernah sama dua ronde berurutan,
    // kombinasinya dengan 4 tema warna berulang tiap 12 ronde.
    pola: (round - 1) % JUMLAH_POLA,
    pengaliAktual: pengaliCepat(0)
  };
  catat('info', 'Menunggu pemain… jawab soal buat masuk arena');
  tickTimer = unref(setInterval(tick, TICK_MS));
  scheduleBroadcast();
}

// Pemain pertama masuk: jam ronde 3 menit mulai dari awal sekarang.
// Overlay melihat phase berubah menunggu -> main dan menampilkan scene
// mulai ronde 3-2-1. Dipanggil dari jalur masuk jawab benar dan gift.
function mulaiRonde() {
  if (!state || state.phase !== 'menunggu') return;
  const now = Date.now();
  state.phase = 'main';
  state.startedAt = now;
  state.endsAt = now + RONDE_MS;
  state.menyusutPada = now + MENYUSUT_MS;
  clearTimeout(faseTimer);
  faseTimer = unref(setTimeout(() => cekRonde(Date.now()), RONDE_MS));
  catat('info', 'Ronde dimulai! Jawab soal buat ikut, bisa masuk kapan saja, ronde 3 menit');
  scheduleBroadcast();
}

// Peserta BARU pertama kali masuk ronde ini; penanda titik masuk (dan
// tempat status menunggu lawan berubah jadi battle biasa).
function catatPesertaBaru(baru = true) {
  // Pemain pertama yang masuk memulai jam ronde.
  if (state.phase === 'menunggu') mulaiRonde();
  // Yang benar-benar masuk hidup membatalkan hitung mundur sisa-1,
  // termasuk pemain mati yang hidup lagi.
  if (state.sisaSatu && hidup().length >= 2) {
    state.sisaSatu = null;
    catat('info', 'Ada yang gabung! Hitung mundur batal, battle lanjut!');
    scheduleBroadcast();
  }
  if (baru && state.players.size === 2) {
    catat('info', 'Lawan datang! Battle beneran dimulai, juara bilah terbanyak di akhir ronde');
  }
}

// Peserta cuma 1 orang saat ronde habis: jangan akhiri ronde, jangan
// hilangkan dia. Ronde diperpanjang 3 menit lagi menunggu lawan; blade
// tetap tampil berputar dan dia tetap bisa jawab soal menambah bilah.
function perpanjangMenungguLawan(now) {
  state.endsAt = now + PERPANJANGAN_MS;
  state.peringatanAkhir = false;
  const solo = [...state.players.values()][0];
  catat('info', `Baru ${solo ? solo.nama : '1 peserta'} sendirian di arena, menunggu lawan... Jawab benar buat ikut battle!`,
    solo ? { player: solo.nama } : undefined);
  clearTimeout(faseTimer);
  faseTimer = unref(setTimeout(() => cekRonde(Date.now()), PERPANJANGAN_MS));
  scheduleBroadcast();
}

// Evaluasi jalannya ronde: mulai menyusut di menit 1, peringatan 5 detik
// terakhir, dan akhir ronde di menit 3. Dipanggil tiap tick dan oleh
// timer. now bisa disuntik test.
function cekRonde(now) {
  if (!state || state.phase !== 'main') return;
  if (!state.sudahMenyusut && now >= state.menyusutPada) {
    state.sudahMenyusut = true;
    catat('gerbang', 'Arena mulai menyusut! Peserta baru tetap bisa masuk!');
    scheduleBroadcast();
  }
  if (state.sudahMenyusut) {
    // Menyusut halus terus selama 2 menit terakhir sampai inset 35
    // per sisi (sisa lebar main 30, tinggi sisa 30% juga karena sy
    // = 0,72*sx). Bola terbesar diameternya ~21 satuan, masih muat.
    const f = Math.min(1, (now - state.menyusutPada) / DURASI_MENYUSUT_MS);
    state.menyempit = MENYEMPIT_MAKS * f;
  }
  // Sisa 1 pemain sesudah arena menyusut: hitung mundur 10 detik yang
  // tampil jelas di overlay. Ada peserta baru gabung -> batal (di
  // catatPesertaBaru / di sini kalau hidup kembali >= 2). Habis tanpa
  // yang gabung -> ronde berakhir, pemain tunggal juara.
  if (state.sudahMenyusut && now < state.endsAt) {
    const h = hidup();
    if (h.length === 1 && !state.sisaSatu) {
      state.sisaSatu = { pemain: h[0].nama, mulaiPada: now, berakhirPada: now + SISA_SATU_MS };
      catat('sisa-satu', `Sisa 1 pemain! ${h[0].nama} sendirian, ronde berakhir dalam 10 detik kalau tidak ada yang gabung!`,
        { player: h[0].nama });
      scheduleBroadcast();
    } else if (h.length !== 1 && state.sisaSatu) {
      state.sisaSatu = null;
      scheduleBroadcast();
    }
    if (state.sisaSatu && now >= state.sisaSatu.berakhirPada) {
      state.sisaSatu = null;
      selesaiRonde('sisa-satu');
      return;
    }
  }
  // Peringatan 5 detik terakhir, hanya kalau ronde memang akan selesai
  // (peserta sendirian rondenya diperpanjang, bukan selesai).
  if (!state.peringatanAkhir && state.players.size !== 1
      && now >= state.endsAt - PERINGATAN_MS && now < state.endsAt) {
    state.peringatanAkhir = true;
    catat('peringatan', 'Ronde mau selesai! Juara bilah terbanyak yang masih hidup!');
    scheduleBroadcast();
  }
  if (now >= state.endsAt) akhiriRonde(now);
}

function akhiriRonde(now) {
  if (!state || state.phase !== 'main') return;
  if (state.players.size === 0) {
    // Tidak tercapai dari menunggu (jam belum jalan), jaga-jaga saja.
    state.phase = 'done';
    state.endReason = 'kosong';
    scheduleBroadcast();
    if (typeof requestCompletion === 'function') requestCompletion();
    return;
  }
  if (state.players.size === 1 && !state.sudahMenyusut) { perpanjangMenungguLawan(now); return; }
  if (hidup().length === 1) { state.sisaSatu = null; selesaiRonde('sisa-satu'); return; }
  selesaiRonde('waktu');
}

function selesaiRonde(alasan) {
  if (!state || state.phase === 'podium' || state.phase === 'done') return;
  // Juara/podium minimal 2 peserta, kecuali akhir sisa-1 sesudah menyusut:
  // pemain tunggal yang tidak ada yang menyusul dalam 10 detik adalah juara.
  if (state.players.size < 2 && alasan !== 'sisa-satu') return;
  if (state.players.size === 0) return;
  clearTimeout(faseTimer); faseTimer = null;
  state.phase = 'podium';
  state.endReason = alasan;
  // Juara = bilah terbanyak di antara yang masih hidup. Kalau tidak ada
  // yang hidup di akhir ronde, dari semua peserta ronde itu (usulan pus).
  const pool = hidup().length ? hidup() : [...state.players.values()];
  const urutBilah = pool.sort((a, b) => b.bilah - a.bilah);
  const juara = urutBilah[0];
  state.juara = juara ? juara.nama : null;
  state.juaraImg = juara ? (juara.profileUrl || '') : '';
  state.podium = urutBilah.slice(0, 3).map((p) => ({
    player: namaPendek(p.nama), bilah: Math.max(0, p.bilah), img: p.profileUrl || ''
  }));
  catat('juara', `${juara ? juara.nama : '-'} juara bilah terbanyak (${juara ? Math.max(0, juara.bilah) : 0} bilah)!`,
    { player: juara ? juara.nama : '' });
  // Rekor kemenangan persisten per room: juara ronde +1 menang.
  if (juara) catatKemenangan(juara.nama);
  // Poin leaderboard sekali di akhir: juara 100, podium berikutnya 60/30.
  if (typeof addScoreFn === 'function') {
    state.podium.forEach((p, i) => {
      const asli = [...state.players.values()].find((x) => namaPendek(x.nama) === p.player);
      try { addScoreFn(asli ? asli.nama : p.player, POIN_JUARA[i]); } catch (e) { /* noop */ }
    });
  }
  scheduleBroadcast();
  // Fisika berhenti di fase podium, jadi tanpa ini overlay cuma menerima
  // satu broadcast juara. Siaran ulang berkala supaya pop-up juara tidak
  // kelewat gara-gara satu paket hilang / tab baru reconnect.
  clearInterval(podiumBroadcastTimer);
  podiumBroadcastTimer = unref(setInterval(() => {
    if (state && state.phase === 'podium' && broadcast) broadcast();
  }, PODIUM_BROADCAST_MS));
  podiumTimer = unref(setTimeout(() => {
    podiumTimer = null;
    clearInterval(podiumBroadcastTimer); podiumBroadcastTimer = null;
    if (!state) return;
    state.phase = 'done';
    if (typeof requestCompletion === 'function') requestCompletion();
    else newRound();
  }, PODIUM_MS));
}

function cekKO(p, oleh) {
  if (p.bilah > 0 || p.mati) return;
  p.mati = true;
  // Bonus eksekusi: +3 bilah per korban ke pengeksekusinya. Kalau
  // pengeksekusi ikut mati di kejadian yang sama (bilah sudah <= 0 atau
  // sudah mati), tidak ada bonus dan tidak ada yang hidup lagi. Bunuh
  // diri tidak memberi bonus.
  let bonusTeks = '';
  if (oleh && oleh !== p && !oleh.mati && oleh.bilah > 0) {
    tambahBilah(oleh, BONUS_EKSEKUSI, `+${BONUS_EKSEKUSI} eksekusi ⚔️`);
    bonusTeks = ` ${oleh.nama} +${BONUS_EKSEKUSI} bilah bonus eksekusi!`;
  }
  catat('eliminasi',
    `${p.nama} bilahnya habis, mati${oleh ? ` oleh ${oleh.nama}` : ''}!${bonusTeks} Sisa ${hidup().length} blade hidup`,
    { player: p.nama });
  scheduleBroadcast();
}

// ---------- fisika ----------
function tick() {
  // Battle jalan penuh sepanjang ronde: fisika, bentrok, dan gift aktif,
  // peserta baru bisa masuk kapan saja.
  if (!state || state.phase !== 'main') return;
  const now = Date.now();
  cekRonde(now);
  if (state.phase !== 'main') return;
  const dt = TICK_MS / 1000;
  const h = hidup();
  const sx = state.menyempit;
  const sy = state.menyempit * 0.72;

  // Pengali adaptif digeser bertahap ke targetnya (maks 0,5/detik),
  // tidak melompat 1,6 -> 1,35 -> 1,15 saat jumlah hidup melewati
  // ambang, supaya kecepatan semua bola tidak berubah mendadak.
  const targetPengali = pengaliCepat(h.length);
  const geserMaks = 0.5 * dt;
  state.pengaliAktual += Math.max(-geserMaks,
    Math.min(geserMaks, targetPengali - state.pengaliAktual));
  const pengali = state.pengaliAktual;
  // Radius dihitung sekali per pemain per tick, bukan per pasangan
  // tabrakan (pasangan tumbuh kuadrat, radiusSatuan pakai exp).
  const radii = h.map((p) => radiusSatuan(p, h.length));
  for (let i = 0; i < h.length; i++) {
    const p = h[i];
    p.x += p.vx * pengali * dt;
    p.y += p.vy * pengali * dt;
    const r = radii[i];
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
      const min = radii[i] + radii[j];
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
        // Dua-duanya kena damage lawan bersamaan, dihitung dari bilah
        // sebelum tabrakan.
        const kenaA = damageBilah(B.bilah);
        const kenaB = damageBilah(A.bilah);
        A.bilah -= kenaA;
        B.bilah -= kenaB;
        cekKO(A, B);
        cekKO(B, A);
      }
    }
  }
  if (h.length) scheduleBroadcast();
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
    const m = s.match(/^=?\s*(-?\d{1,4})$/);
    if (m) return { arenaAnswer: Number(m[1]) };
    return null;
  },

  handleAnswer({ arenaAnswer, player, playerKey, profileUrl }) {
    if (!state || state.phase === 'podium' || state.phase === 'done') return { ok: false, msg: 'Ronde belum jalan' };
    const nama = player ? String(player) : '';
    if (!nama) return { ok: false, msg: 'Pemain tidak valid' };
    // Kunci per platform (multi stream): nama sama dari TikTok dan YouTube
    // dua bola berbeda; nama tampil tetap bersih.
    const kunci = playerKey ? String(playerKey) : nama;
    let p = state.players.get(kunci);
    if (p && profileUrl && !p.profileUrl) p.profileUrl = profileUrl;
    if (typeof arenaAnswer !== 'number') return { ok: false, msg: 'Bukan jawaban' };

    const idx = state.soal.findIndex((s) => s.jw === arenaAnswer);
    if (idx === -1) return { ok: false, msg: 'Jawaban tidak ada di kotak' };

    const soalTerjawab = state.soal[idx];
    // Ganti di tempat: penonton protes soal bergeser bikin pusing dan
    // susah fokus, jadi soal baru muncul di kotak yang sama dan soal
    // lain tidak bergerak sama sekali.
    const jawabanLain = state.soal.filter((_, i) => i !== idx).map((s) => s.jw);
    state.soal[idx] = buatSoal(jawabanLain);

    if (!p) {
      if (state.players.size >= MAKS_PEMAIN) return { ok: false, msg: 'Arena penuh' };
      p = buatPemain(nama, profileUrl, kunci);
      state.players.set(kunci, p);
      catatPesertaBaru();
      catat('masuk', `${nama} masuk arena! ${BILAH_AWAL} bilah`, { player: nama });
    } else if (p.mati) {
      hidupLagi(p, profileUrl);
      catatPesertaBaru(false);
      catat('masuk', `${nama} hidup lagi! ${BILAH_AWAL} bilah`, { player: nama });
    } else {
      tambahBilah(p, BILAH_BENAR, `+${BILAH_BENAR} bilah`);
      catat('benar', `${nama} jawab ${soalTerjawab.t} = ${soalTerjawab.jw} benar! +1 bilah`, { player: nama, soal: idx, soalId: soalTerjawab.id });
    }
    scheduleBroadcast();
    return { ok: false, msg: 'Benar' };
  },

  // Dipanggil giftTrigger (delegasi, bukan mapping biasa) saat gift masuk
  // dan game ini aktif. Return { handled, action, message }.
  // Semua gift sama: +10 bilah per koin, dibatasi maks +500 bilah.
  // giftPictureUrl: gambar gift asli dari CDN TikTok (event gift),
  // diteruskan ke pop + feed overlay; hanya https yang diterima.
  handleGift({ sender, senderKey, giftName, giftCoins, profileUrl, giftPictureUrl }) {
    const nama = sender ? String(sender) : '';
    if (!nama || !state || state.phase === 'podium' || state.phase === 'done') {
      return { handled: false, reason: 'arena-tidak-jalan' };
    }
    const kunci = senderKey ? String(senderKey) : nama;
    let p = state.players.get(kunci);
    if (p && p.mati) {
      hidupLagi(p, profileUrl);
      catatPesertaBaru(false);
      catat('masuk', `${nama} hidup lagi lewat gift! ${BILAH_AWAL} bilah`, { player: nama });
    }
    if (!p) {
      if (state.players.size >= MAKS_PEMAIN) return { handled: false, reason: 'arena-penuh' };
      p = buatPemain(nama, profileUrl, kunci);
      state.players.set(kunci, p);
      catatPesertaBaru();
      catat('masuk', `${nama} masuk arena lewat gift! ${BILAH_AWAL} bilah`, { player: nama });
    }
    if (profileUrl && !p.profileUrl) p.profileUrl = profileUrl;

    const koin = Math.max(0, Number(giftCoins) || 0);
    const gain = Math.min(koin * BILAH_PER_KOIN, MAKS_BILAH_GIFT);
    const giftImg = (typeof giftPictureUrl === 'string'
      && (/^\/cache-img\/[a-f0-9]{32}$/.test(giftPictureUrl)
        || (/^https:\/\//i.test(giftPictureUrl) && giftPictureUrl.length <= 2048
          && !/["'<>`\s\\]/.test(giftPictureUrl)))) ? giftPictureUrl : '';
    const extraGift = giftImg ? { giftImg, giftName: String(giftName || '') } : {};
    tambahBilah(p, gain, `+${gain} bilah`, extraGift);
    const pesan = `${nama} gift ${giftName} (${koin} koin) +${gain} bilah`;
    catat('gift', pesan, { player: nama, ...extraGift });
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
    if (!state) return { phase: 'main', round: 1, soal: [], players: [], feed: [] };
    const now = Date.now();
    const h = hidup();
    return {
      phase: state.phase,
      round: state.round,
      startedAt: state.startedAt,
      endsAt: state.endsAt,
      faseRonde: {
        peserta: state.players.size,
        hidup: h.length,
        durasiDetik: RONDE_MS / 1000,
        menyusutPada: state.menyusutPada,
        sudahMenyusut: state.sudahMenyusut,
        bisaMasuk: state.phase === 'main' || state.phase === 'menunggu',
        menungguPemain: state.phase === 'menunggu',
        menungguLawan: state.phase === 'main' && state.players.size === 1,
        sisaSatu: !!state.sisaSatu,
        peringatanAkhir: state.peringatanAkhir
      },
      serverTime: now,
      seq: ++stateSeq,
      hitungSisaSatu: state.sisaSatu ? {
        aktif: true, pemain: namaPendek(state.sisaSatu.pemain),
        mulaiPada: state.sisaSatu.mulaiPada, berakhirPada: state.sisaSatu.berakhirPada
      } : { aktif: false },
      menyempit: Math.round(state.menyempit * 10) / 10,
      sudahMenyusut: state.sudahMenyusut,
      menyusutPada: state.menyusutPada,
      bentrokSeq: state.bentrokSeq,
      soal: state.soal.map((s) => ({ id: s.id, t: s.t })),
      tema: state.tema,
      pola: state.pola,
      totalPlayers: state.players.size,
      alive: h.length,
      // k = kunci identitas per platform. Overlay WAJIB memakai ini,
      // bukan nama tampil: nama sama dari TikTok dan YouTube adalah
      // dua peserta, dan kunci nama membuat bola YouTube tertimpa
      // bola TikTok sehingga peserta YouTube tidak kelihatan masuk.
      players: [...state.players.entries()].map(([kunci, p]) => ({
        k: kunci,
        n: namaPendek(p.nama),
        img: p.profileUrl || '',
        bilah: Math.max(0, p.bilah),
        // 2 desimal: 1 desimal membuat kecepatan antar snapshot
        // bergerigi +-8% di kecepatan biasa, ikut terasa berdenyut.
        x: Math.round(p.x * 100) / 100,
        y: Math.round((p.y / ARENA_H) * 10000) / 100,
        mati: p.mati
      })),
      // waktu tidak dipakai overlay, jangan ikut disiarkan 10x/detik
      feed: state.feed.map(({ waktu, ...f }) => f),
      juara: state.juara,
      juaraImg: state.juaraImg || '',
      podium: state.podium,
      rekorMenang: rekorTeratas(),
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
  _cekRonde: cekRonde,
  _cekKO: cekKO,
  _pemainUntukTest: () => state.players,
  resetRekorMenang,
  _rekorTeratas: rekorTeratas,
  _damageBilah: damageBilah,
  _pengaliCepat: pengaliCepat
};
