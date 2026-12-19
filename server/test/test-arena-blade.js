// Test game Arena Blade Matematika versi bilah saja.
// Jalankan: node --test server/test/test-arena-blade.js
'use strict';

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

test('tangga damage dari jumlah bilah', () => {
  assert.equal(game._damageBilah(1), 1);
  assert.equal(game._damageBilah(4), 1);
  assert.equal(game._damageBilah(5), 2);
  assert.equal(game._damageBilah(9), 2);
  assert.equal(game._damageBilah(10), 3);
  assert.equal(game._damageBilah(19), 3);
  assert.equal(game._damageBilah(20), 4);
  assert.equal(game._damageBilah(34), 4);
  assert.equal(game._damageBilah(35), 5);
  assert.equal(game._damageBilah(200), 5);
});

test('masuk 5 bilah, benar berikutnya +1, Rose +10, Heart +50', () => {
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
  // 9 soal, jawaban semua beda.
  const jawaban = game.getAdminAnswers().items
    .filter((i) => i.label.startsWith('Soal')).map((i) => i.answer);
  assert.equal(jawaban.length, 9);
  assert.equal(new Set(jawaban).size, 9);
});

test('gift raksasa dibatasi maks +100 bilah, semua gift sama', () => {
  game.init();
  jawabBenar('Sultan');
  // Lion 29999 koin: gain dibatasi maks +100 bilah.
  game.handleGift({ sender: 'Sultan', giftName: 'Lion', giftCoins: 29999 });
  assert.equal(pemain('Sultan').bilah, 5 + 100);
  // Perfume/Cap/Doughnut tidak ada efek khusus lagi, cuma +10 per koin.
  jawabBenar('Biasa');
  game.handleGift({ sender: 'Biasa', giftName: 'Cap', giftCoins: 99 });
  assert.equal(pemain('Biasa').bilah, 5 + 100);
  assert.equal(pemain('Biasa').mati, false);
});

test('tabrakan 5 lawan 5: dua-duanya kurang 2', async () => {
  game.init();
  jawabBenar('A'); jawabBenar('B');
  await tabrakkan('A', 5, 'B', 5);
  assert.equal(pemain('A').bilah, 3);
  assert.equal(pemain('B').bilah, 3);
  assert.equal(pemain('A').mati, false);
  assert.equal(pemain('B').mati, false);
});

test('tabrakan 5 lawan 12: yang kecil kurang 3, yang besar kurang 2', async () => {
  game.init();
  jawabBenar('Kecil'); jawabBenar('Besar');
  await tabrakkan('Kecil', 5, 'Besar', 12);
  assert.equal(pemain('Kecil').bilah, 2);
  assert.equal(pemain('Besar').bilah, 10);
});

test('tabrakan 3 lawan 12: yang kecil mati, pengeksekusi +3 bilah bonus', async () => {
  game.init();
  jawabBenar('Kecil'); jawabBenar('Besar');
  await tabrakkan('Kecil', 3, 'Besar', 12);
  assert.equal(pemain('Kecil').mati, true);
  assert.equal(pemain('Kecil').bilah, 0);
  // Besar: 12 - 1 damage Kecil + 3 bonus eksekusi = 14.
  assert.equal(pemain('Besar').bilah, 14);
  const s = game.buildStatePayload();
  assert.ok(s.feed.some((f) => f.teks.includes('bonus eksekusi')));
  assert.ok(s.feed.some((f) => f.jenis === 'pop' && f.teks.includes('eksekusi')));
  // Tereliminasi jawab benar / kirim gift: tidak masuk lagi.
  jawabBenar('Kecil');
  assert.equal(pemain('Kecil').mati, true);
  const rg = game.handleGift({ sender: 'Kecil', giftName: 'Rose', giftCoins: 1 });
  assert.equal(rg.handled, true);
  assert.equal(pemain('Kecil').mati, true);
  assert.equal(pemain('Kecil').bilah, 0);
  assert.ok(game.buildStatePayload().feed.some((f) => f.teks.includes('sudah tereliminasi')));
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

test('ronde 10 menit: menyusut di menit 5 tanpa pengali damage, masuk kapan saja', () => {
  game.init();
  for (let i = 0; i < 20; i++) jawabBenar('T' + i);
  const t0 = game.buildStatePayload().startedAt;
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.endsAt, t0 + 600000);
  assert.equal(s.faseRonde.menyusutPada, t0 + 300000);
  assert.equal(s.faseRonde.bisaMasuk, true);
  assert.equal(s.damageMult, undefined);
  game._cekRonde(t0 + 299000);
  s = game.buildStatePayload();
  assert.equal(s.sudahMenyusut, false);
  assert.equal(s.menyempit, 0);
  game._cekRonde(t0 + 300000);
  s = game.buildStatePayload();
  assert.equal(s.sudahMenyusut, true);
  assert.ok(s.feed.some((f) => f.jenis === 'gerbang' && f.teks.includes('menyusut')));
  game._cekRonde(t0 + 400000);
  assert.equal(game.buildStatePayload().menyempit, 22);
  // Pendatang baru sesudah menyusut tetap masuk mulai 5 bilah.
  jawabBenar('PendatangTelat');
  assert.equal(pemain('PendatangTelat').bilah, 5);
  assert.equal(pemain('PendatangTelat').mati, false);
  // Peringatan hanya 5 detik terakhir, menit 10 ada juara + podium bilah.
  game._cekRonde(t0 + 594000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, false);
  game._cekRonde(t0 + 596000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, true);
  game._cekRonde(t0 + 600000);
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
  game._cekRonde(t0 + 600000);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'Sinta');
  assert.deepEqual(s.podium.map((p) => p.player), ['Sinta', 'Dimas']);
  assert.deepEqual(skor, [['Sinta', 100], ['Dimas', 60]]);
});

test('semua mati sebelum menit 10: menunggu pendatang, juara dari yang hidup', () => {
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
  game._cekRonde(t0 + 600000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'Penyelamat');
});

test('menit 10 tidak ada yang hidup: juara bilah terbanyak semua peserta', () => {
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
  game._cekRonde(t0 + 600000);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'A');
});

test('peserta sendirian: menit 10 diperpanjang 5 menit, tidak hilang', () => {
  game.init();
  jawabBenar('MamangTest');
  const t0 = game.buildStatePayload().startedAt;
  assert.equal(game.buildStatePayload().faseRonde.menungguLawan, true);
  game._cekRonde(t0 + 596000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, false);
  game._cekRonde(t0 + 600000);
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.juara, null);
  assert.equal(s.alive, 1);
  assert.equal(s.endsAt, t0 + 900000);
  jawabBenar('MamangTest');
  assert.equal(pemain('MamangTest').bilah, 6);
  jawabBenar('Lawan');
  game._cekRonde(t0 + 900000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'MamangTest'); // 6 bilah lawan 5
});

test('tidak ada peserta sampai menit 10: ronde selesai kosong', () => {
  game.init();
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 600000);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'done');
  assert.equal(s.endReason, 'kosong');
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
  assert.ok(html.includes('JUARA BILAH TERBANYAK'));
  // Regresi pop-up juara hilang: variabel daftar feed tidak boleh menimpa
  // elemen #feed, kalau tidak feed.appendChild melempar TypeError dan
  // render berhenti sebelum pop-up juara digambar.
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
  game._cekRonde(t0 + 600000);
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
