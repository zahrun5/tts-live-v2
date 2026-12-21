// Test game Arena Blade Matematika versi bilah saja.
// Jalankan: node --test server/test/test-arena-blade.js
'use strict';

// Rekor kemenangan test diarahkan ke file temp, jangan mengotori repo.
process.env.ARENA_BLADE_REKOR_FILE = require('node:path').join(
  require('node:os').tmpdir(), 'arena-blade-rekor-test-' + process.pid + '.json');
try { require('node:fs').unlinkSync(process.env.ARENA_BLADE_REKOR_FILE); } catch (e) {}
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const game = require('../games/arena-blade');

function jawabBenar(player) {
  const { items } = game.getAdminAnswers();
  const soal = items.find((i) => i.label.startsWith('Soal'));
  const parsed = game.parseComment(soal.answer);
  assert.ok(parsed && typeof parsed.arenaAnswer === 'number');
  return game.handleAnswer({ ...parsed, player });
}
const pemain = (nama) => game.buildStatePayload().players.find((p) => p.n === nama);

// Tabrakkan dua peserta yang sudah masuk: tumpuk posisi, diamkan,
// tunggu tick fisika. Bilah diatur dulu lewat map test.
async function tabrakkan(namaA, bilahA, namaB, bilahB) {
  const map = game._pemainUntukTest();
  const a = map.get(namaA); const b = map.get(namaB);
  a.bilah = bilahA; b.bilah = bilahB;
  a.x = 50; a.y = 36; b.x = 50.5; b.y = 36;
  a.vx = a.vy = b.vx = b.vy = 0;
  a.cdUntil = b.cdUntil = 0;
  await new Promise((res) => setTimeout(res, 180));
}

test('parse komentar: angka jawaban saja, huruf tukar sudah tidak ada', () => {
  assert.deepEqual(game.parseComment('42'), { arenaAnswer: 42 });
  assert.deepEqual(game.parseComment('= 7'), { arenaAnswer: 7 });
  assert.equal(game.parseComment('B'), null);
  assert.equal(game.parseComment('halo semua'), null);
});

test('damage 5% murni dari jumlah bilah, minimal 1, tanpa tingkatan', () => {
  // 1-29 bilah damage 1: yang 10 bilah pukulannya sama dengan yang 5.
  for (const bilah of [1, 4, 5, 9, 10, 19, 29]) {
    assert.equal(game._damageBilah(bilah), 1, `${bilah} bilah`);
  }
  assert.equal(game._damageBilah(30), 2);
  assert.equal(game._damageBilah(49), 2);
  assert.equal(game._damageBilah(50), 3);
  assert.equal(game._damageBilah(100), 5);
  assert.equal(game._damageBilah(200), 10);
  assert.equal(game._damageBilah(600), 30);
  assert.equal(game._damageBilah(700), 35);
  assert.equal(game._damageBilah(1000), 50);
});

test('duel raksasa 600 lawan 700: selisih melebar dan yang 600 bisa mati', async () => {
  game.init();
  jawabBenar('Raksasa600'); jawabBenar('Raksasa700');
  await tabrakkan('Raksasa600', 600, 'Raksasa700', 700);
  // Sekali tabrak: yang 600 kena 35, yang 700 kena 30.
  assert.equal(pemain('Raksasa600').bilah, 565);
  assert.equal(pemain('Raksasa700').bilah, 670);
  // Simulasikan tabrakan berulang dengan rumus yang sama: selisih
  // melebar tiap tabrakan dan yang 600 mati dalam jumlah masuk akal,
  // bukan 120 tabrakan seperti damage mentok 5 dulu.
  let a = 600; let b = 700; let tabrakan = 0;
  while (a > 0 && tabrakan < 100) {
    const kenaA = game._damageBilah(b);
    const kenaB = game._damageBilah(a);
    a -= kenaA; b -= kenaB; tabrakan++;
    if (tabrakan === 1) assert.ok(b - a > 100, 'selisih harus melebar');
  }
  assert.ok(a <= 0, 'yang 600 harus bisa mati');
  assert.ok(b > 0, 'yang 700 masih hidup');
  assert.ok(tabrakan <= 30, `mati dalam ${tabrakan} tabrakan, harus masuk akal`);
});

test('masuk 5 bilah, benar berikutnya +1, Rose +10, Heart +50 (1 koin = 10 Blade)', () => {
  game.init();
  jawabBenar('Rara');
  assert.equal(pemain('Rara').bilah, 5);
  jawabBenar('Rara');
  assert.equal(pemain('Rara').bilah, 6);
  const r = game.handleGift({ sender: 'Rara', giftName: 'Rose', giftCoins: 1 });
  assert.equal(r.handled, true);
  assert.equal(pemain('Rara').bilah, 16);
  game.handleGift({ sender: 'Rara', giftName: 'Heart', giftCoins: 5 });
  assert.equal(pemain('Rara').bilah, 66);
  // Gift dari peserta baru: masuk 5 bilah lalu tambah gift-nya.
  game.handleGift({ sender: 'Baru', giftName: 'Rose', giftCoins: 1 });
  assert.equal(pemain('Baru').bilah, 15);
  // 12 soal, jawaban semua beda.
  const jawaban = game.getAdminAnswers().items
    .filter((i) => i.label.startsWith('Soal')).map((i) => i.answer);
  assert.equal(jawaban.length, 12);
  assert.equal(new Set(jawaban).size, 12);
});

test('gift raksasa dibatasi maks +500 bilah, semua gift sama', () => {
  game.init();
  jawabBenar('Sultan');
  // Lion 29999 koin: gain dibatasi maks +500 bilah.
  game.handleGift({ sender: 'Sultan', giftName: 'Lion', giftCoins: 29999 });
  assert.equal(pemain('Sultan').bilah, 5 + 500);
  // Perfume/Cap/Doughnut tidak ada efek khusus, +10 per koin kena cap +500.
  jawabBenar('Biasa');
  game.handleGift({ sender: 'Biasa', giftName: 'Cap', giftCoins: 99 });
  assert.equal(pemain('Biasa').bilah, 5 + 500);
  assert.equal(pemain('Biasa').mati, false);
});

test('tabrakan 5 lawan 5: dua-duanya kurang 1', async () => {
  game.init();
  jawabBenar('A'); jawabBenar('B');
  await tabrakkan('A', 5, 'B', 5);
  assert.equal(pemain('A').bilah, 4);
  assert.equal(pemain('B').bilah, 4);
  assert.equal(pemain('A').mati, false);
  assert.equal(pemain('B').mati, false);
});

test('duel kecil 10 lawan 5: dua-duanya damage 1', async () => {
  game.init();
  jawabBenar('Besar'); jawabBenar('Kecil');
  await tabrakkan('Besar', 10, 'Kecil', 5);
  // Yang 10 unggul karena bilahnya lebih banyak, bukan pukulannya.
  assert.equal(pemain('Besar').bilah, 9);
  assert.equal(pemain('Kecil').bilah, 4);
  assert.equal(pemain('Besar').mati, false);
  assert.equal(pemain('Kecil').mati, false);
});

test('tabrakan 1 lawan 12: yang kecil mati, pengeksekusi +3 bilah bonus', async () => {
  game.init();
  jawabBenar('Kecil'); jawabBenar('Besar');
  await tabrakkan('Kecil', 1, 'Besar', 12);
  assert.equal(pemain('Kecil').mati, true);
  assert.equal(pemain('Kecil').bilah, 0);
  // Besar: 12 - 1 damage Kecil + 3 bonus eksekusi = 14.
  assert.equal(pemain('Besar').bilah, 14);
  const s = game.buildStatePayload();
  assert.ok(s.feed.some((f) => f.teks.includes('bonus eksekusi')));
  assert.ok(s.feed.some((f) => f.jenis === 'pop' && f.teks.includes('eksekusi')));
  // Mati bisa hidup lagi: jawab benar pertama = mulai 5 bilah lagi,
  // jawab benar berikutnya +1 seperti biasa.
  jawabBenar('Kecil');
  assert.equal(pemain('Kecil').mati, false);
  assert.equal(pemain('Kecil').bilah, 5);
  jawabBenar('Kecil');
  assert.equal(pemain('Kecil').bilah, 6);
  assert.ok(game.buildStatePayload().feed.some((f) => f.teks.includes('hidup lagi')));
  // Mati lagi lalu gift: hidup lagi 5 bilah + bilah gift, sama
  // persis pendatang baru lewat gift (Rose 1 koin = 5 + 10).
  const map = game._pemainUntukTest();
  map.get('Kecil').bilah = 0;
  game._cekKO(map.get('Kecil'), map.get('Besar'));
  assert.equal(pemain('Kecil').mati, true);
  const rg = game.handleGift({ sender: 'Kecil', giftName: 'Rose', giftCoins: 1 });
  assert.equal(rg.handled, true);
  assert.equal(pemain('Kecil').mati, false);
  assert.equal(pemain('Kecil').bilah, 15);
});

test('dua-duanya mati bersamaan: tidak ada yang hidup lagi karena bonus', async () => {
  game.init();
  jawabBenar('A'); jawabBenar('B');
  // 2 lawan 2: damage 1... pakai 5 lawan 2 supaya dua-duanya habis:
  // A kena damage B (1) tidak habis. Jadi pakai cekKO langsung untuk
  // kejadian bersamaan: bilah dua-duanya 0.
  const map = game._pemainUntukTest();
  const a = map.get('A'); const b = map.get('B');
  a.bilah = 0; b.bilah = 0;
  game._cekKO(a, b);
  game._cekKO(b, a);
  assert.equal(pemain('A').mati, true);
  assert.equal(pemain('B').mati, true);
  assert.equal(pemain('A').bilah, 0);
  assert.equal(pemain('B').bilah, 0);
  assert.equal(game.buildStatePayload().alive, 0);
});

test('ronde 3 menit: penuh menit pertama, menyusut 2 menit terakhir sampai kecil banget', () => {
  game.init();
  for (let i = 0; i < 20; i++) jawabBenar('T' + i);
  const t0 = game.buildStatePayload().startedAt;
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.endsAt, t0 + 180000);
  assert.equal(s.faseRonde.menyusutPada, t0 + 60000);
  assert.equal(s.faseRonde.durasiDetik, 180);
  assert.equal(s.faseRonde.bisaMasuk, true);
  assert.equal(s.damageMult, undefined);
  game._cekRonde(t0 + 59000);
  s = game.buildStatePayload();
  assert.equal(s.sudahMenyusut, false);
  assert.equal(s.menyempit, 0);
  game._cekRonde(t0 + 60000);
  s = game.buildStatePayload();
  assert.equal(s.sudahMenyusut, true);
  assert.ok(s.feed.some((f) => f.jenis === 'gerbang' && f.teks.includes('menyusut')));
  // Tengah penyusutan (menit 2): inset separuh jalan, 17,5 per sisi.
  game._cekRonde(t0 + 120000);
  assert.equal(game.buildStatePayload().menyempit, 17.5);
  // Peringatan hanya 5 detik terakhir.
  game._cekRonde(t0 + 174000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, false);
  game._cekRonde(t0 + 176000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, true);
  // Hampir akhir: arena sudah kecil banget, pendatang baru tetap masuk
  // mulai 5 bilah dan spawn DI DALAM area main yang menyempit.
  game._cekRonde(t0 + 179000);
  const sempit = game.buildStatePayload().menyempit;
  assert.ok(sempit > 34 && sempit <= 35, `menyempit akhir ${sempit}`);
  jawabBenar('PendatangTelat');
  assert.equal(pemain('PendatangTelat').bilah, 5);
  assert.equal(pemain('PendatangTelat').mati, false);
  const telat = game._pemainUntukTest().get('PendatangTelat');
  assert.ok(telat.x >= sempit && telat.x <= 100 - sempit, `spawn x ${telat.x} di luar area ${sempit}`);
  assert.ok(telat.y >= sempit * 0.72 && telat.y <= 72 - sempit * 0.72, `spawn y ${telat.y} di luar area`);
  // Menit 3: juara + podium bilah, penyusutan sampai penuh 35.
  game._cekRonde(t0 + 180000);
  assert.equal(game.buildStatePayload().menyempit, 35);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.ok(s.juara);
  assert.ok(s.podium.length >= 1 && s.podium.length <= 3);
  assert.equal(typeof s.podium[0].bilah, 'number');
});

test('juara bilah terbanyak yang masih hidup, leaderboard 100/60/30', () => {
  game.init();
  const skor = [];
  game.setBroadcaster(() => {}, () => {}, (player, points) => skor.push([player, points]));
  jawabBenar('Sinta'); jawabBenar('Dimas'); jawabBenar('Rara');
  const map = game._pemainUntukTest();
  map.get('Sinta').bilah = 40;
  map.get('Dimas').bilah = 25;
  map.get('Rara').bilah = 99;
  map.get('Rara').bilah = 0;
  game._cekKO(map.get('Rara'), map.get('Sinta')); // Sinta 40 + 3 bonus
  assert.equal(pemain('Sinta').bilah, 43);
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 180000);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'Sinta');
  assert.deepEqual(s.podium.map((p) => p.player), ['Sinta', 'Dimas']);
  assert.deepEqual(skor, [['Sinta', 100], ['Dimas', 60]]);
});

test('semua mati sebelum menit 3: menunggu pendatang, juara dari yang hidup', () => {
  game.init();
  jawabBenar('A'); jawabBenar('B');
  const map = game._pemainUntukTest();
  map.get('A').bilah = 0; map.get('B').bilah = 0;
  game._cekKO(map.get('A'), map.get('B'));
  game._cekKO(map.get('B'), map.get('A'));
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.alive, 0);
  jawabBenar('Penyelamat');
  assert.equal(pemain('Penyelamat').mati, false);
  const t0 = s.startedAt;
  game._cekRonde(t0 + 180000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'Penyelamat');
});

test('menit 3 tidak ada yang hidup: juara bilah terbanyak semua peserta', () => {
  game.init();
  jawabBenar('A'); jawabBenar('B');
  const map = game._pemainUntukTest();
  map.get('A').bilah = 30; map.get('B').bilah = 10;
  // A dieksekusi B? Atur mati tanpa mengubah urutan: dua-duanya 0 lewat
  // kejadian bersamaan, tapi bilah akhir 0 semua. Pakai bilah negatif
  // beda supaya urutan terbanyak tetap terbaca dari sisa bilah.
  map.get('A').bilah = -1; map.get('B').bilah = -5;
  game._cekKO(map.get('A'), map.get('B'));
  game._cekKO(map.get('B'), map.get('A'));
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 180000);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'A');
});

test('peserta sendirian: sebelum menit 1 menunggu, sesudah menyusut hitung mundur 10 detik lalu juara', () => {
  game.init();
  const skor = [];
  game.setBroadcaster(() => {}, () => {}, (player, points) => skor.push([player, points]));
  jawabBenar('MamangTest');
  const t0 = game.buildStatePayload().startedAt;
  assert.equal(game.buildStatePayload().faseRonde.menungguLawan, true);
  // Sebelum arena menyusut tidak ada hitung mundur akhir.
  game._cekRonde(t0 + 59000);
  assert.equal(game.buildStatePayload().hitungSisaSatu.aktif, false);
  assert.equal(game.buildStatePayload().phase, 'main');
  // Menit 1 arena menyusut, sisa 1 pemain: hitung mundur 10 detik mulai.
  game._cekRonde(t0 + 60000);
  let s = game.buildStatePayload();
  assert.equal(s.hitungSisaSatu.aktif, true);
  assert.equal(s.hitungSisaSatu.pemain, 'MamangTest');
  assert.equal(s.hitungSisaSatu.berakhirPada, t0 + 70000);
  assert.ok(s.feed.some((f) => f.jenis === 'sisa-satu'));
  // Belum habis: masih main, blade tidak hilang.
  game._cekRonde(t0 + 69000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.alive, 1);
  // 10 detik habis tanpa yang gabung: ronde berakhir, dia juara + podium.
  game._cekRonde(t0 + 70000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'MamangTest');
  assert.equal(s.endReason, 'sisa-satu');
  assert.deepEqual(s.podium.map((x) => x.player), ['MamangTest']);
  assert.deepEqual(skor, [['MamangTest', 100]]);
  game.init();
});

test('sisa 1 sesudah menyusut: ada yang gabung hitung mundur batal, tinggal 1 lagi mulai lagi', () => {
  game.init();
  jawabBenar('Veteran'); jawabBenar('Korban');
  const map = game._pemainUntukTest();
  map.get('Korban').bilah = 0;
  game._cekKO(map.get('Korban'), map.get('Veteran'));
  const t0 = game.buildStatePayload().startedAt;
  // Sebelum menit 1 sisa 1 tidak memicu hitung mundur.
  game._cekRonde(t0 + 30000);
  assert.equal(game.buildStatePayload().hitungSisaSatu.aktif, false);
  game._cekRonde(t0 + 60000);
  assert.equal(game.buildStatePayload().hitungSisaSatu.aktif, true);
  // Yang mati hidup lagi lewat jawab benar: hitung mundur batal juga.
  jawabBenar('Korban');
  let s = game.buildStatePayload();
  assert.equal(s.hitungSisaSatu.aktif, false);
  assert.equal(s.phase, 'main');
  assert.equal(s.alive, 2);
  assert.equal(pemain('Korban').bilah, 5);
  assert.ok(s.feed.some((f) => f.teks.includes('Hitung mundur batal')));
  // Korban mati lagi, tinggal 1 lagi: hitung mundur mulai lagi dari awal.
  map.get('Korban').bilah = 0;
  game._cekKO(map.get('Korban'), map.get('Veteran'));
  game._cekRonde(t0 + 80000);
  s = game.buildStatePayload();
  assert.equal(s.hitungSisaSatu.aktif, true);
  assert.equal(s.hitungSisaSatu.berakhirPada, t0 + 90000);
  // Kali ini peserta baru gabung lewat gift: batal juga.
  game.handleGift({ sender: 'PenyelamatGift', giftName: 'Rose', giftCoins: 1 });
  s = game.buildStatePayload();
  assert.equal(s.hitungSisaSatu.aktif, false);
  assert.equal(s.alive, 2);
  game.init();
});

test('gambar gift asli diteruskan ke pop dan feed, URL tidak aman dibuang', () => {
  game.init();
  jawabBenar('Rara');
  const url = 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/rose~tplv-obj.webp';
  game.handleGift({ sender: 'Rara', giftName: 'Rose', giftCoins: 1, giftPictureUrl: url });
  const s = game.buildStatePayload();
  assert.ok(s.feed.some((f) => f.jenis === 'pop' && f.giftImg === url));
  assert.ok(s.feed.some((f) => f.jenis === 'gift' && f.giftImg === url));
  game.handleGift({ sender: 'Rara', giftName: 'Rose', giftCoins: 1, giftPictureUrl: 'javascript:alert(1)' });
  assert.ok(!game.buildStatePayload().feed.some((f) => f.giftImg && f.giftImg.startsWith('javascript:')));
});

test('kosong: ronde menunggu, jam tidak jalan dan arena tidak menyusut', () => {
  game.init();
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'menunggu');
  assert.equal(s.startedAt, null);
  assert.equal(s.endsAt, null);
  assert.equal(s.menyusutPada, null);
  assert.equal(s.faseRonde.menungguPemain, true);
  assert.equal(s.faseRonde.bisaMasuk, true);
  assert.equal(s.soal.length, 12, 'soal tetap tampil saat menunggu');
  // Simulasi 2 menit berlalu (bahkan jauh lewat 3 menit): tetap
  // menunggu, tidak menyusut, tidak selesai, tidak ada siklus scene.
  const sekarang = Date.now();
  game._cekRonde(sekarang + 120000);
  game._cekRonde(sekarang + 600000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'menunggu');
  assert.equal(s.sudahMenyusut, false);
  assert.equal(s.menyempit, 0);
  assert.equal(s.endsAt, null);
  assert.equal(game.isComplete(), false);
  // Overlay menampilkan keadaan menunggu yang jelas.
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'arena-blade', 'index.html'), 'utf8');
  assert.ok(html.includes('id="menungguPemain"'), 'panel menunggu ada di arena');
  assert.ok(html.includes('Menunggu pemain'), 'tulisan menunggu pemain');
  assert.ok(html.includes("s.phase==='menunggu'"), 'overlay mengikuti fase menunggu');
});

test('pemain pertama masuk memulai ronde: jam 3 menit dari awal', () => {
  game.init();
  const sebelum = Date.now();
  jawabBenar('Pertama');
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.ok(s.startedAt >= sebelum && s.startedAt <= Date.now());
  assert.equal(s.endsAt, s.startedAt + 180000);
  assert.equal(s.menyusutPada, s.startedAt + 60000);
  assert.equal(s.faseRonde.menungguPemain, false);
  assert.equal(pemain('Pertama').bilah, 5);
  // Ronde normal: menyusut menit 1-3, sisa satu berlaku sesudahnya.
  game._cekRonde(s.startedAt + 59000);
  assert.equal(game.buildStatePayload().menyempit, 0);
  game._cekRonde(s.startedAt + 120000);
  s = game.buildStatePayload();
  assert.equal(s.menyempit, 17.5);
  assert.equal(s.hitungSisaSatu.aktif, true, 'sisa satu tetap berlaku');
  game.init();
  // Lewat gift juga memulai ronde.
  const r = game.handleGift({ sender: 'GiftPertama', giftName: 'Rose', giftCoins: 1 });
  assert.equal(r.handled, true);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.endsAt, s.startedAt + 180000);
  assert.equal(pemain('GiftPertama').bilah, 15);
  game.init();
});

test('state dan overlay tidak ada HP/poin/tukar lagi', () => {
  game.init();
  jawabBenar('Rara');
  const p = pemain('Rara');
  assert.equal(p.hp, undefined);
  assert.equal(p.poin, undefined);
  assert.equal(p.tier, undefined);
  assert.equal(p.shield, undefined);
  assert.equal(p.turbo, undefined);
  assert.equal(typeof p.bilah, 'number');
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'arena-blade', 'index.html'), 'utf8');
  assert.ok(!html.includes('panelGift'));
  assert.ok(!html.includes('panelTukar'));
  assert.ok(!html.includes('Tukar HP'));
  assert.ok(!html.includes('Efek Gift'));
  assert.ok(!html.includes('p.hp'));
  assert.ok(!html.includes('p.poin'));
  // Di atas arena hanya judul, tanpa keterangan status/aturan.
  assert.ok(html.includes('<h1>⚔️ Arena Blade Matematika</h1>'));
  assert.ok(!html.includes('id="status"'));
  assert.ok(!html.includes('id="aturan"'));
  assert.ok(!html.includes('statusEl'));
  assert.ok(!html.includes('statusTick'));
  assert.ok(html.includes('+1 bilah'));
  // Banner gift di BAWAH arena, DI ATAS soal-soal, gambar gift asli lewat
  // cache lokal STB (/cache-img, salinan CDN TikTok di data STB, bukan
  // aset yang ikut repo) dengan fallback emoji.
  const iArena = html.indexOf('id="arena"');
  const iBanner = html.indexOf('id="bannerGift"');
  const iGrid = html.indexOf('id="grid"');
  assert.ok(iArena !== -1 && iBanner > iArena && iGrid > iBanner);
  assert.ok(html.includes('1 koin = 10 Blade'));
  // Tulisan banner dulu, lalu deret gift asli 1..99 koin; mawar sekali,
  // tanpa ikon emoji palsu.
  const iTulis = html.indexOf('1 koin = 10 Blade');
  const iDeret = html.indexOf('deretGift', iTulis);
  assert.ok(iTulis !== -1 && iDeret > iTulis, 'deret gift sesudah tulisan');
  assert.equal((html.match(/alt="Rose"/g) || []).length, 1, 'mawar tampil sekali');
  for (const e of ['🧴', '🍩', '🧢']) assert.ok(!html.includes(e), 'tanpa ikon palsu ' + e);
  for (const n of ['GG', 'Heart', 'TikTok', 'Ice Cream Cone', 'Finger Heart',
    'Chocolate', 'Perfume', 'Doughnut', 'Cap'])
    assert.ok(html.includes(), 'ikon asli ' + n);
  assert.ok(html.includes('<small>99</small>'), 'label koin sampai 99');
  assert.ok(html.includes('/cache-img/'));
  assert.ok(html.includes('alt="Rose"'));
  assert.ok(html.includes('alt="Finger Heart"'));
  // Hitung mundur sisa-1: angka saja, digambar di canvas arena.
  assert.ok(html.includes('sisaTampil'));
  assert.ok(!html.includes('Sisa 1 pemain!'));
  assert.ok(!html.includes('Ronde berakhir dalam hitungan'));
  assert.ok(html.includes('hitungSisaSatu'));
  // Pop gift menampilkan gambar gift asli kalau ada.
  assert.ok(html.includes('f.giftImg'));
  assert.ok(html.includes('JUARA BILAH TERBANYAK'));
  // Layar HP ditahan biar tidak mati sendiri, sama kayak game lain.
  assert.ok(html.includes('navigator.wakeLock.request'));
  assert.ok(html.includes('startNoSleepFallback'));
  assert.ok(html.includes('visibilitychange'));
  // Regresi pop-up juara hilang: variabel daftar feed tidak boleh menimpa
  // elemen tampilan, kalau tidak render berhenti sebelum pop-up juara
  // digambar. Tab bawah sekarang klasemen, bukan log/feed lagi.
  assert.ok(html.includes('const daftarFeed=s.feed'));
  assert.ok(!html.includes('const feed=s.feed'));
  assert.ok(html.includes("juaraEl.classList.add('tampil')"));
});

test('fase podium disiarkan berulang, pop-up juara tidak bergantung satu paket', async () => {
  game.init();
  let siaranPodium = 0;
  game.setBroadcaster(() => {
    if (game.buildStatePayload().phase === 'podium') siaranPodium += 1;
  }, () => {}, () => {});
  jawabBenar('Sinta'); jawabBenar('Dimas');
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 180000);
  assert.equal(game.buildStatePayload().phase, 'podium');
  await new Promise((res) => setTimeout(res, 1300));
  assert.ok(siaranPodium >= 3, `siaran podium cuma ${siaranPodium}x`);
  assert.equal(game.buildStatePayload().phase, 'podium'); // masih tampil
  game.init(); // bersihkan timer podium
});

test('kecepatan dikencangkan dan adaptif: sepi lebih cepat, ramai normal', () => {
  assert.equal(game._pengaliCepat(1), 1.6);
  assert.equal(game._pengaliCepat(4), 1.6);
  assert.equal(game._pengaliCepat(5), 1.35);
  assert.equal(game._pengaliCepat(8), 1.35);
  assert.equal(game._pengaliCepat(9), 1.15);
  assert.equal(game._pengaliCepat(12), 1.15);
  assert.equal(game._pengaliCepat(13), 1);
  assert.equal(game._pengaliCepat(40), 1);
  // Kecepatan dasar spawn 9-15 satuan/detik (dari 7-12).
  game.init();
  for (let i = 0; i < 30; i++) jawabBenar('Cepat' + i);
  for (const p of game._pemainUntukTest().values()) {
    const v = Math.hypot(p.vx, p.vy);
    assert.ok(v >= 9 && v <= 15, `kecepatan ${v} di luar 9-15`);
    // Langkah per tick tercepat (pengali sepi 1.6) jauh di bawah radius
    // blade terkecil, tidak menembus dinding/lawan.
    assert.ok(v * 1.6 * 0.05 < 2);
  }
});

test('ledakan gift: pop pemain sama digabung, gambar cache lokal diterima', () => {
  game.init();
  const imgLokal = '/cache-img/d568060888663f54cc25bba90901f011';
  for (let i = 0; i < 3; i++) {
    game.handleGift({ sender: 'Burst', giftName: 'Rose', giftCoins: 1, giftPictureUrl: imgLokal });
  }
  const feed = game.buildStatePayload().feed;
  const pops = feed.filter((f) => f.jenis === 'pop' && f.player === 'Burst');
  assert.equal(pops.length, 1, 'pop harus digabung jadi satu');
  assert.equal(pops[0].jumlahPop, 30);
  assert.equal(pops[0].teks, '+30 bilah');
  assert.equal(pops[0].giftImg, imgLokal);
  assert.equal(pemain('Burst').bilah, 5 + 30);
});

test('gift beruntun sesudah mati: hidup lagi sekali, bilah nambah terus', () => {
  game.init();
  jawabBenar('Kalah'); jawabBenar('Menang');
  const map = game._pemainUntukTest();
  map.get('Kalah').bilah = 0;
  game._cekKO(map.get('Kalah'), map.get('Menang'));
  game.handleGift({ sender: 'Kalah', giftName: 'Rose', giftCoins: 1 });
  assert.equal(pemain('Kalah').mati, false);
  assert.equal(pemain('Kalah').bilah, 15);
  assert.ok(game.buildStatePayload().feed
    .some((f) => f.teks.includes('hidup lagi')));
  for (let i = 0; i < 9; i++) {
    game.handleGift({ sender: 'Kalah', giftName: 'Rose', giftCoins: 1 });
  }
  // Gift pertama hidup lagi 5 + 10, sembilan berikutnya +10 tiap gift.
  assert.equal(pemain('Kalah').bilah, 105);
});

test('cache gambar lokal: whitelist CDN TikTok saja, bukan proxy terbuka', () => {
  const imageCache = require('../services/imageCache');
  const rose = 'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.webp';
  assert.match(imageCache.urlLokal(rose), /^\/cache-img\/[a-f0-9]{32}$/);
  assert.equal(imageCache.urlLokal(rose), imageCache.urlLokal(rose));
  // Host lain / http / URL jahat tidak di-cache dan tidak di-fetch server.
  assert.equal(imageCache.urlLokal('https://evil.example.com/x.png'), 'https://evil.example.com/x.png');
  assert.equal(imageCache.urlLokal('http://p16-webcast.tiktokcdn.com/x.webp'), 'http://p16-webcast.tiktokcdn.com/x.webp');
  assert.equal(imageCache._urlDiizinkan('https://tiktokcdn.com.evil.com/x.webp'), false);
  assert.equal(imageCache._urlDiizinkan('https://p16-sign.tiktokcdn-us.com/x.jpg'), true);
});

test('overlay ringan: cache gambar, pop gabungan, klasemen dipakai ulang, bunyi dibatasi', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'arena-blade', 'index.html'), 'utf8');
  assert.ok(html.includes('cacheGambar'), 'cache gambar browser');
  assert.ok(html.includes('/cache-img/d568060888663f54cc25bba90901f011'), 'banner pakai cache lokal STB');
  assert.ok(!html.includes('p16-webcast.tiktokcdn.com'), 'overlay tidak lagi memuat langsung dari CDN TikTok');
  assert.ok(html.includes('popAktif'), 'pop digabung per pemain');
  assert.ok(html.includes('jadwalRenderKlasemen'), 'klasemen dibatasi + baris dipakai ulang');
  assert.ok(!html.includes('id="feed"'), 'log/feed di tab bawah sudah dibuang');
  assert.ok(html.includes('terakhirBunyi'), 'bunyi gift dibatasi rate-nya');
  // Arena satu canvas: tidak ada DOM/SVG per bola lagi.
  assert.ok(html.includes('id="kanvas"'), 'arena digambar di satu canvas');
  assert.ok(!html.includes('buatBlade') && !html.includes('class="ring"'), 'tidak ada elemen DOM per bola');
  assert.ok(html.includes('ambilSpriteRing') && html.includes('ambilSpriteDisc'), 'ring + foto jadi sprite offscreen');
  assert.ok(html.includes('Math.min(window.devicePixelRatio||1,1.5)'), 'DPR canvas dibatasi 1.5');
  assert.ok(!html.includes('filter:drop-shadow'), 'tidak ada filter drop-shadow yang repaint');
});

test('gerakan rata: buffer interpolasi klien, snapshot ber-seq, pengali bertahap', () => {
  game.init();
  jawabBenar('Rata');
  const a = game.buildStatePayload();
  const b = game.buildStatePayload();
  assert.equal(typeof a.serverTime, 'number');
  assert.ok(b.seq > a.seq, 'seq snapshot harus naik');
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'arena-blade', 'index.html'), 'utf8');
  assert.ok(html.includes('BUFFER_INTERPOLASI_MS=180'), 'buffer interpolasi 180ms');
  assert.ok(html.includes('posisiInterpolasi') && html.includes('jamRender'),
    'posisi diinterpolasi antar snapshot, jam render digeser bertahap');
  assert.ok(!html.includes('b.tTarget'), 'ekstrapolasi tebakan kedatangan lama sudah dibuang');
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'games', 'arena-blade', 'index.js'), 'utf8');
  assert.ok(src.includes('BROADCAST_MS = 67'), 'broadcast ~15x/detik buat buffer interpolasi');
  assert.ok(src.includes('pengaliAktual'), 'pengali adaptif digeser bertahap, tidak melompat');
  assert.ok(src.includes('broadcastTerakhir'), 'jadwal broadcast sejajar, tidak bergoyang 100-150ms');
});

test('foto profil: path cache lokal lolos sanitize dan sampai ke bola', () => {
  const { cleanProfileUrl } = require('../services/sanitize');
  const lokal = '/cache-img/198bd9e54171ca6aafef18320f2a458e';
  // Regresi: tiktokManager menukar URL foto jadi /cache-img/..., lalu
  // Room.handleChat membersihkannya lagi. Dulu dibuang karena bukan
  // http(s), jadi pemain dari chat tidak pernah berfoto di bola.
  assert.equal(cleanProfileUrl(lokal), lokal);
  assert.equal(cleanProfileUrl('/cache-img/evil'), '');
  assert.equal(cleanProfileUrl('/cache-img/../secret'), '');
  game.init();
  const { items } = game.getAdminAnswers();
  const soal = items.find((i) => i.label.startsWith('Soal'));
  game.handleAnswer({ ...game.parseComment(soal.answer), player: 'Berfoto', profileUrl: cleanProfileUrl(lokal) });
  assert.equal(pemain('Berfoto').img, lokal);
  game.handleGift({ sender: 'GiftBerfoto', giftName: 'Rose', giftCoins: 1, profileUrl: lokal });
  assert.equal(pemain('GiftBerfoto').img, lokal);
});

test('rekor kemenangan: juara +1, tersimpan persisten, payload 5 teratas', () => {
  game.init();
  jawabBenar('RekorSatu'); jawabBenar('RekorDua');
  const map = game._pemainUntukTest();
  map.get('RekorSatu').bilah = 50;
  map.get('RekorDua').bilah = 10;
  const sebelum = (game._rekorTeratas().find((r) => r.player === 'RekorSatu') || {}).menang || 0;
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 180000);
  const s = game.buildStatePayload();
  assert.equal(s.juara, 'RekorSatu');
  const entri = s.rekorMenang.find((r) => r.player === 'RekorSatu');
  assert.ok(entri, 'juara harus masuk rekorMenang payload');
  assert.equal(entri.menang, sebelum + 1);
  assert.ok(s.rekorMenang.length <= 5);
  // Urut menurun jumlah menang.
  for (let i = 1; i < s.rekorMenang.length; i++) {
    assert.ok(s.rekorMenang[i - 1].menang >= s.rekorMenang[i].menang);
  }
  // Persisten di file: isi file memuat hitungan yang sama.
  const diFile = JSON.parse(fs.readFileSync(process.env.ARENA_BLADE_REKOR_FILE, 'utf8'));
  assert.equal(diFile.RekorSatu, sebelum + 1);
  game.init();
});

test('reset rekor menang: backup bertanggal dibuat, rekor kosong di memori+file', () => {
  const file = process.env.ARENA_BLADE_REKOR_FILE;
  const sebelum = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(Object.keys(sebelum).length > 0, 'ada data rekor sebelum reset');
  const hasil = game.resetRekorMenang();
  assert.equal(hasil.jumlahSebelumnya, Object.keys(sebelum).length);
  assert.match(hasil.backup, /\.bak-\d{8}-\d{6}(-\d+)?$/, 'nama backup bertanggal');
  const backupPath = path.join(path.dirname(file), hasil.backup);
  assert.deepEqual(JSON.parse(fs.readFileSync(backupPath, 'utf8')), sebelum,
    'isi backup sama dengan data sebelum reset');
  assert.deepEqual(game._rekorTeratas(), [], 'rekor teratas kosong sesudah reset');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {}, 'file rekor kosong');
  assert.deepEqual(game.buildStatePayload().rekorMenang, [], 'payload overlay langsung kosong');
  fs.unlinkSync(backupPath);
});

test('overlay: panel rekor menang kanan atas transparan, soal dibesarkan', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'arena-blade', 'index.html'), 'utf8');
  assert.ok(html.includes('id="rekorMenang"'), 'panel rekor menang ada');
  assert.ok(html.includes('👑 Rekor Menang'), 'judul rekor menang');
  assert.ok(html.includes('#rekorMenang{position:absolute;top:8px;right:8px'),
    'panel di kanan atas arena');
  assert.ok(html.includes('background:rgba(10,12,28,.55)'), 'latar agak transparan');
  assert.ok(html.includes('renderRekor(s.rekorMenang)'), 'rekor dirender dari payload');
  assert.ok(html.includes('font-size:clamp(17px,5.2vw,23px)'), 'angka soal besar 17-23px responsif 4 kolom');
});

test('overlay: tab bawah klasemen real-time gaya GP, bukan log', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'arena-blade', 'index.html'), 'utf8');
  assert.ok(html.includes('id="klasemen"'), 'panel klasemen ada di tab bawah');
  assert.ok(html.includes('🏁 Klasemen'), 'judul klasemen gaya GP');
  assert.ok(!html.includes('id="feed"'), 'log/feed lama dibuang dari tampilan');
  assert.ok(html.includes('MAKS_BARIS_KLASEMEN=10'), 'maks 10 teratas, sisanya diringkas');
  assert.ok(html.includes('barisPerKolom'), 'kapasitas baris mengikuti tinggi layar HP');
  assert.ok(html.includes('grid-template-columns:1fr 1fr'), 'dua kolom biar muat di HP vertikal');
  assert.ok(html.includes('urutKlasemen'), 'klasemen diurutkan dari bilah terbanyak');
  assert.ok(html.includes('(a.mati?1:0)-(b.mati?1:0)||b.bilah-a.bilah'),
    'yang hidup di atas yang mati, lalu urut bilah');
  assert.ok(html.includes("baris.d.className='barisKlasemen'"), 'baris dipakai ulang');
  assert.ok(html.includes('250-(performance.now()-klasemenRenderTerakhir)'),
    'render klasemen dibatasi maks 4x/detik');
  assert.ok(html.includes('fotoKlasemen') && html.includes('bilahKlasemen'),
    'baris berisi foto profil, nama, dan jumlah bilah');
  assert.ok(html.includes('jadwalRenderKlasemen(s)'), 'klasemen mengikuti broadcast');
  assert.ok(html.includes('id="rekorMenang"'), 'panel rekor menang kanan atas tetap');
});

test('soal ganti di tempat: terjawab diganti di kotak sama, soal lain tidak bergerak', () => {
  game.init();
  const sebelum = game.buildStatePayload().soal;
  assert.equal(sebelum.length, 12);
  assert.ok(sebelum.every((s) => typeof s.id === 'number' && typeof s.t === 'string'));
  assert.equal(new Set(sebelum.map((s) => s.id)).size, 12);
  // Jawab soal nomor 2 (indeks 1).
  const { items } = game.getAdminAnswers();
  const jawaban = items.filter((i) => i.label.startsWith('Soal')).map((i) => i.answer);
  game.handleAnswer({ arenaAnswer: Number(jawaban[1]), player: 'Geser' });
  const sesudah = game.buildStatePayload().soal;
  assert.equal(sesudah.length, 12);
  // Semua soal lain tetap di posisinya; hanya kotak terjawab yang berganti.
  for (let i = 0; i < 12; i++) {
    if (i === 1) continue;
    assert.equal(sesudah[i].id, sebelum[i].id, `soal posisi ${i} tidak bergerak`);
  }
  assert.ok(!sebelum.some((s) => s.id === sesudah[1].id), 'soal baru di kotak yang sama');
  assert.ok(!sesudah.some((s) => s.id === sebelum[1].id), 'soal terjawab hilang');
  // Jawaban tetap unik, tidak ada duplikat.
  const jawabanBaru = game.getAdminAnswers().items
    .filter((i) => i.label.startsWith('Soal')).map((i) => i.answer);
  assert.equal(new Set(jawabanBaru).size, 12);
  // Tema ronde ada di payload buat ganti warna arena tiap ronde.
  const tema = game.buildStatePayload().tema;
  assert.ok(Number.isInteger(tema) && tema >= 0 && tema < 4);
  // Pola lantai arena ada di payload, 0..5, bergilir tiap ronde.
  const pola = game.buildStatePayload().pola;
  assert.ok(Number.isInteger(pola) && pola >= 0 && pola < 6);
});

test('overlay: scene juara + mulai layar penuh, soal ganti di tempat, tema ronde', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'public', 'arena-blade', 'index.html'), 'utf8');
  assert.ok(html.includes('#juara{position:fixed;inset:0;z-index:60'),
    'scene juara menutupi seluruh layar, bukan pop-up di arena');
  assert.ok(html.includes('fotoJuara') && html.includes('s.juaraImg'),
    'foto profil besar juara di scene akhir');
  assert.ok(html.includes('rekorJuara'), 'rekor menang tampil di scene juara');
  assert.ok(html.includes('id="sceneMulai"') && html.includes('tampilSceneMulai(s)'),
    'scene mulai ronde layar penuh');
  assert.ok(html.includes('RONDE ') && html.includes('MULAI!'),
    'hitung mundur mulai ronde');
  assert.ok(html.includes('renderSoal(s.soal)') && html.includes('soalSlots'),
    'kotak soal tetap per posisi');
  assert.ok(!html.includes('soalbox keluar') && !html.includes('soalKeluar'),
    'tidak ada animasi soal terbang/bergeser');
  assert.ok(html.includes("classList.add('kena')"),
    'soal terjawab menyala hijau di tempat sebelum berganti');
  assert.ok(html.includes('body.tema1') && html.includes('body.tema3'),
    'tema warna arena berganti tiap ronde');
  assert.ok(html.includes('gambarLantai()') && html.includes('lantaiCache'),
    'pola lantai arena di-prerender ke cache, digambar sekali per frame');
  assert.ok(html.includes('polaSekarang') && html.includes('s.pola'),
    'pola lantai mengikuti ronde dari server');
});

test('multi stream: nama sama dari TikTok dan YouTube jadi dua bola terpisah', () => {
  game.init();
  const jawab = (playerKey, foto) => {
    const { items } = game.getAdminAnswers();
    const soal = items.find((i) => i.label.startsWith('Soal'));
    const parsed = game.parseComment(soal.answer);
    return game.handleAnswer({ ...parsed, player: 'Lia', playerKey, profileUrl: foto });
  };
  jawab('tiktok:Lia', 'https://p16.tiktokcdn.com/lia-tt.jpg');
  jawab('youtube:Lia', 'https://yt3.ggpht.com/lia-yt.jpg');
  const map = game._pemainUntukTest();
  assert.equal(map.size, 2, 'dua peserta walau namanya sama');
  assert.equal(map.get('tiktok:Lia').nama, 'Lia');
  assert.equal(map.get('youtube:Lia').nama, 'Lia');
  assert.ok(map.get('tiktok:Lia').profileUrl.includes('lia-tt'));
  assert.ok(map.get('youtube:Lia').profileUrl.includes('lia-yt'));
  // Gift TikTok menambah bola TikTok saja, bola YouTube tidak ikut naik.
  const sebelumYT = map.get('youtube:Lia').bilah;
  const r = game.handleGift({ sender: 'Lia', senderKey: 'tiktok:Lia', giftName: 'Rose', giftCoins: 1 });
  assert.ok(r.handled);
  assert.equal(map.get('youtube:Lia').bilah, sebelumYT);
  assert.ok(map.get('tiktok:Lia').bilah > sebelumYT);
  // Payload overlay membawa kunci identitas per platform: overlay yang
  // mengunci bola dari nama tampil menimpa bola YouTube dengan bola
  // TikTok bernama sama, peserta YouTube jadi tidak kelihatan masuk
  // padahal soalnya terjawab (laporan live 2026-12-21).
  const payload = game.buildStatePayload();
  assert.equal(payload.players.length, 2);
  assert.deepEqual(payload.players.map((pl) => pl.k).sort(),
    ['tiktok:Lia', 'youtube:Lia']);
  assert.ok(payload.players.every((pl) => pl.n === 'Lia'),
    'nama tampil tetap bersih tanpa embel-embel platform');
  const html = require('fs').readFileSync(
    require('path').join(__dirname, '../public/arena-blade/index.html'), 'utf8');
  assert.ok(html.includes('const idPemain=p=>p.k||p.n'),
    'overlay mengunci bola dari kunci identitas, bukan nama tampil');
  assert.ok(!html.includes('pemainCanvas.set(p.n'),
    'overlay tidak lagi menimpa bola bernama sama');
});
