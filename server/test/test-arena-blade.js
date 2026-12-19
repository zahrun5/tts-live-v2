// Test game Arena Blade Matematika. Jalankan: node --test server/test/test-arena-blade.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const game = require('../games/arena-blade');

function jawabBenar(player) {
  const { items } = game.getAdminAnswers();
  const soal = items.find((i) => i.label.startsWith('Soal'));
  const parsed = game.parseComment(soal.answer);
  assert.ok(parsed && typeof parsed.arenaAnswer === 'number');
  return game.handleAnswer({ ...parsed, player });
}
const pemain = (nama) => game.buildStatePayload().players.find((p) => p.n === nama);

test('parse komentar: angka jawaban dan huruf tukar HP', () => {
  assert.deepEqual(game.parseComment('42'), { arenaAnswer: 42 });
  assert.deepEqual(game.parseComment('= 7'), { arenaAnswer: 7 });
  assert.deepEqual(game.parseComment('B'), { arenaExchange: 'b' });
  assert.equal(game.parseComment('halo semua'), null);
  assert.equal(game.parseComment('kiri'), null);
});

test('tier bilah nambah satu-satu tiap +25 poin', () => {
  assert.equal(game._tierPoin(20), 0);   // 1 bilah
  assert.equal(game._tierPoin(45), 1);   // 2 bilah
  assert.equal(game._tierPoin(95), 3);   // 4 bilah
  assert.equal(game._tierPoin(195), 7);  // 8 bilah
  assert.equal(game._tierPoin(250), 8);  // gergaji penuh
});

test('masuk arena HP 50 poin 20, benar berikutnya +5, Rose +25 dan naik bilah', () => {
  game.init();
  jawabBenar('Rara');
  let p = pemain('Rara');
  assert.equal(p.hp, 50);
  assert.equal(p.poin, 20);
  assert.equal(p.tier, 0);

  jawabBenar('Rara');
  p = pemain('Rara');
  assert.equal(p.hp, 55);
  assert.equal(p.poin, 25);

  const r = game.handleGift({ sender: 'Rara', giftName: 'Rose', giftCoins: 1 });
  assert.equal(r.handled, true);
  p = pemain('Rara');
  assert.equal(p.hp, 80);
  assert.equal(p.poin, 50);
  assert.equal(p.tier, 1); // 2 bilah

  // 9 soal, jawaban semua beda
  const jawaban = game.getAdminAnswers().items
    .filter((i) => i.label.startsWith('Soal')).map((i) => i.answer);
  assert.equal(jawaban.length, 9);
  assert.equal(new Set(jawaban).size, 9);
});

test('tukar HP huruf C shield memotong HP sesuai harga', () => {
  game.init();
  jawabBenar('Bimo');
  game.handleAnswer({ ...game.parseComment('c'), player: 'Bimo' });
  const p = pemain('Bimo');
  assert.equal(p.hp, 10); // 50 - 40
  assert.equal(p.shield, true);
  // HP tidak cukup buat Boom 50 (sisa minimum 10)
  game.handleAnswer({ ...game.parseComment('b'), player: 'Bimo' });
  assert.equal(pemain('Bimo').hp, 10);
});

test('ronde 10 menit: menyusut di menit 5, masuk kapan saja, tidak ada antrean', () => {
  game.init();
  for (let i = 0; i < 20; i++) jawabBenar('T' + i);
  const t0 = game.buildStatePayload().startedAt;
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.endsAt, t0 + 600000);
  assert.equal(s.faseRonde.menyusutPada, t0 + 300000);
  assert.equal(s.faseRonde.bisaMasuk, true);
  assert.equal(s.antrean, undefined);
  // Menit 0-5 arena ukuran penuh, belum menyusut, damage normal.
  game._cekRonde(t0 + 299000);
  s = game.buildStatePayload();
  assert.equal(s.sudahMenyusut, false);
  assert.equal(s.menyempit, 0);
  assert.equal(s.damageMult, 1);
  // Tepat menit 5 mulai menyusut, ada feed pemberitahuan.
  game._cekRonde(t0 + 300000);
  s = game.buildStatePayload();
  assert.equal(s.sudahMenyusut, true);
  assert.ok(s.feed.some((f) => f.jenis === 'gerbang' && f.teks.includes('menyusut')));
  // 100 detik sesudahnya menyempit penuh, damage naik bertahap.
  game._cekRonde(t0 + 400000);
  s = game.buildStatePayload();
  assert.equal(s.menyempit, 22);
  assert.equal(s.damageMult, 2.5);
  // Peserta baru tetap bisa masuk sesudah arena menyusut, mulai dari awal.
  jawabBenar('PendatangTelat');
  const pendatang = pemain('PendatangTelat');
  assert.equal(pendatang.hp, 50);
  assert.equal(pendatang.poin, 20);
  assert.equal(pendatang.tier, 0);
  // Peringatan hanya di 5 detik terakhir ronde.
  game._cekRonde(t0 + 594000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, false);
  game._cekRonde(t0 + 596000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, true);
  // Menit 10 ronde selesai, ada juara dan podium.
  game._cekRonde(t0 + 600000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.ok(s.juara);
  assert.ok(s.podium.length >= 1 && s.podium.length <= 3);
});

test('bonus eksekusi meteor: +25 poin & HP per korban, tereliminasi tidak bisa masuk lagi', () => {
  game.init();
  const skor = [];
  game.setBroadcaster(() => {}, () => {}, (player, points) => skor.push([player, points]));
  jawabBenar('Sinta');
  jawabBenar('Dimas');
  jawabBenar('Rara');
  // Cap = meteor 75 damage: Dimas dan Rara (HP 50) tereliminasi,
  // Sinta dapat bonus eksekusi 2 korban = +50 poin & +50 HP.
  const r = game.handleGift({ sender: 'Sinta', giftName: 'Cap', giftCoins: 99 });
  assert.equal(r.handled, true);
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main'); // ronde tidak selesai karena sisa satu
  assert.equal(pemain('Dimas').mati, true);
  assert.equal(pemain('Rara').mati, true);
  const sinta = pemain('Sinta');
  assert.equal(sinta.poin, 20 + 495 + 50);
  assert.equal(sinta.hp, 50 + 150 + 50);
  assert.ok(s.feed.some((f) => f.teks.includes('bonus eksekusi')));
  assert.ok(s.feed.some((f) => f.jenis === 'pop' && f.teks.includes('eksekusi')));
  // Tereliminasi jawab benar: tidak masuk lagi, ada pemberitahuan.
  jawabBenar('Dimas');
  assert.equal(pemain('Dimas').mati, true);
  assert.ok(game.buildStatePayload().feed.some((f) => f.teks.includes('sudah tereliminasi')));
  // Tereliminasi kirim gift: tidak hidup lagi, poin tidak berubah.
  const poinDimas = pemain('Dimas').poin;
  const rg = game.handleGift({ sender: 'Dimas', giftName: 'Rose', giftCoins: 1 });
  assert.equal(rg.handled, true);
  assert.equal(pemain('Dimas').mati, true);
  assert.equal(pemain('Dimas').poin, poinDimas);
  // Pendatang baru tetap bisa masuk sesudah eliminasi terjadi.
  jawabBenar('Baru');
  assert.equal(pemain('Baru').mati, false);
  // Akhir ronde: juara poin tertinggi yang masih hidup (Sinta).
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 600000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'Sinta');
  assert.equal(s.podium[0].player, 'Sinta');
  assert.equal(s.podium[1].player, 'Baru'); // podium hanya dari yang hidup
  assert.deepEqual(skor[0], ['Sinta', 100]);
  assert.deepEqual(skor[1], ['Baru', 60]);
});

test('bonus eksekusi bentrok dan tukar HP petir', async () => {
  game.init();
  jawabBenar('Penyerang');
  jawabBenar('Korban');
  const map = game._pemainUntukTest();
  const penyerang = map.get('Penyerang');
  const korban = map.get('Korban');
  // Bentrok: Korban HP tipis, posisi ditumpuk, tunggu tick fisika.
  korban.hp = 5;
  korban.x = penyerang.x + 0.5; korban.y = penyerang.y;
  korban.vx = 0; korban.vy = 0; penyerang.vx = 0; penyerang.vy = 0;
  await new Promise((res) => setTimeout(res, 180));
  assert.equal(pemain('Korban').mati, true);
  // Penyerang: poin 20 + 25 eksekusi, HP 50 - 5 damage bentrok + 25 bonus.
  assert.equal(pemain('Penyerang').poin, 45);
  assert.equal(pemain('Penyerang').hp, 70);

  // Petir tukar E: target HP tertinggi mati, pengeksekusi dapat bonus.
  game.init();
  jawabBenar('Penyambar');
  jawabBenar('Sasaran');
  const map2 = game._pemainUntukTest();
  map2.get('Penyambar').hp = 100;
  map2.get('Sasaran').hp = 70;
  game.handleAnswer({ ...game.parseComment('e'), player: 'Penyambar' });
  assert.equal(pemain('Sasaran').mati, true);
  // HP 100 - 75 harga petir + 25 bonus eksekusi; poin 20 + 25.
  assert.equal(pemain('Penyambar').hp, 50);
  assert.equal(pemain('Penyambar').poin, 45);
});

test('semua mati sebelum menit 10: arena menunggu pendatang, juara dari yang hidup', () => {
  game.init();
  jawabBenar('A');
  jawabBenar('B');
  const map = game._pemainUntukTest();
  const a = map.get('A'); const b = map.get('B');
  a.poin = 200; b.poin = 100;
  // KO bersamaan: bonus poin tetap dicatat, tidak ada yang hidup lagi.
  a.hp = 0; b.hp = 0;
  game._cekKO(a, b);
  game._cekKO(b, a);
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.alive, 0);
  assert.equal(pemain('A').poin, 225);
  assert.equal(pemain('B').poin, 125);
  assert.equal(pemain('A').mati, true);
  // Pendatang baru masuk ke arena kosong.
  jawabBenar('Penyelamat');
  assert.equal(pemain('Penyelamat').mati, false);
  // Juara poin tertinggi yang HIDUP, walau poin yang mati lebih tinggi.
  const t0 = s.startedAt;
  game._cekRonde(t0 + 600000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'Penyelamat');
  assert.equal(s.podium.length, 1);
});

test('di menit 10 tidak ada yang hidup: juara poin tertinggi semua peserta', () => {
  game.init();
  jawabBenar('A');
  jawabBenar('B');
  const map = game._pemainUntukTest();
  map.get('A').poin = 300;
  map.get('B').poin = 100;
  map.get('A').hp = 0; map.get('B').hp = 0;
  game._cekKO(map.get('A'), map.get('B'));
  game._cekKO(map.get('B'), map.get('A'));
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 600000);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'A'); // 325 poin sesudah bonus, tertinggi
  assert.equal(s.podium[0].player, 'A');
  assert.equal(s.podium[1].player, 'B');
});

test('peserta sendirian: menit 10 diperpanjang 5 menit menunggu lawan, tidak hilang', () => {
  game.init();
  jawabBenar('MamangTest');
  const t0 = game.buildStatePayload().startedAt;
  assert.equal(game.buildStatePayload().faseRonde.menungguLawan, true);
  // 5 detik terakhir: tidak ada peringatan akhir, ronde tidak selesai.
  game._cekRonde(t0 + 596000);
  assert.equal(game.buildStatePayload().faseRonde.peringatanAkhir, false);
  // Menit 10 sendirian: diperpanjang 5 menit, blade tetap ada, tanpa juara.
  game._cekRonde(t0 + 600000);
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'main');
  assert.equal(s.juara, null);
  assert.equal(s.totalPlayers, 1);
  assert.equal(s.alive, 1);
  assert.equal(pemain('MamangTest').mati, false);
  assert.equal(s.endsAt, t0 + 900000);
  // Selama menunggu tetap bisa jawab soal menambah poin/HP.
  jawabBenar('MamangTest');
  assert.equal(pemain('MamangTest').poin, 25);
  // Lawan datang di masa perpanjangan, ronde selesai di ujungnya.
  jawabBenar('Lawan');
  assert.equal(game.buildStatePayload().faseRonde.menungguLawan, false);
  game._cekRonde(t0 + 900000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'MamangTest'); // poin 25 lawan 20
});

test('tidak ada peserta sampai menit 10: ronde selesai kosong', () => {
  game.init();
  const t0 = game.buildStatePayload().startedAt;
  game._cekRonde(t0 + 600000);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'done');
  assert.equal(s.endReason, 'kosong');
});

test('battle jalan penuh sepanjang ronde: gift naik bilah, KO eliminasi permanen', () => {
  game.init();
  jawabBenar('Sinta');
  jawabBenar('Dimas');
  game.handleGift({ sender: 'Sinta', giftName: 'Rose', giftCoins: 1 });
  jawabBenar('Sinta');
  assert.equal(pemain('Sinta').tier, 1);
  // Cap meteor: Dimas tereliminasi dari awal ronde, tidak bisa masuk lagi.
  game.handleGift({ sender: 'Sinta', giftName: 'Cap', giftCoins: 99 });
  assert.equal(game.buildStatePayload().phase, 'main');
  assert.equal(pemain('Dimas').mati, true);
  jawabBenar('Dimas');
  assert.equal(pemain('Dimas').mati, true);
  // Bonus eksekusi Sinta: 20 + 25 Rose + 5 benar + 495 Cap + 25 eksekusi.
  assert.equal(pemain('Sinta').poin, 570);
  assert.equal(pemain('Sinta').hp, 255);
});

test('kecepatan adaptif: sepi lebih cepat, ramai normal', () => {
  // Tangga pengali menurut jumlah peserta hidup.
  assert.equal(game._pengaliCepat(1), 1.5);
  assert.equal(game._pengaliCepat(4), 1.5);
  assert.equal(game._pengaliCepat(5), 1.3);
  assert.equal(game._pengaliCepat(8), 1.3);
  assert.equal(game._pengaliCepat(9), 1.15);
  assert.equal(game._pengaliCepat(12), 1.15);
  assert.equal(game._pengaliCepat(13), 1);
  assert.equal(game._pengaliCepat(40), 1);
});
