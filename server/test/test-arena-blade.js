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

test('gerbang tutup: pendatang antre, KO eliminasi, sisa satu juara + podium', () => {
  game.init();
  const skor = [];
  game.setBroadcaster(() => {}, () => {}, (player, points) => skor.push([player, points]));
  jawabBenar('Sinta');
  jawabBenar('Dimas');
  game._tutupGerbang();
  assert.equal(game.buildStatePayload().phase, 'bertarung');

  jawabBenar('Pendatang');
  assert.equal(pemain('Pendatang'), undefined);
  assert.equal(game.buildStatePayload().antrean, 1);

  // Cap = meteor 75 damage, Dimas HP 50 tereliminasi, Sinta juara.
  const r = game.handleGift({ sender: 'Sinta', giftName: 'Cap', giftCoins: 99 });
  assert.equal(r.handled, true);
  const s = game.buildStatePayload();
  assert.equal(s.phase, 'podium');
  assert.equal(s.juara, 'Sinta');
  assert.equal(s.podium[0].player, 'Sinta');
  assert.deepEqual(skor[0], ['Sinta', 100]);
});

test('fase masuk hitung mundur 5 menit: tidak ada tutup target 20 atau sepi', () => {
  game.init();
  for (let i = 0; i < 20; i++) jawabBenar('T' + i);
  const t0 = game.buildStatePayload().startedAt;
  // 20 peserta di 60 dan 90 detik: gerbang tetap terbuka, tanpa peringatan.
  game._cekGerbang(t0 + 60000);
  game._cekGerbang(t0 + 90000);
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'masuk');
  assert.equal(s.faseMasuk.peringatan, false);
  assert.equal(s.faseMasuk.peserta, 20);
  // Peringatan hanya di 5 detik terakhir hitung mundur.
  game._cekGerbang(t0 + 294000);
  assert.equal(game.buildStatePayload().faseMasuk.peringatan, false);
  game._cekGerbang(t0 + 296000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'masuk');
  assert.equal(s.faseMasuk.peringatan, true);
  assert.equal(s.faseMasuk.tutupPada, t0 + 300000);
  game._cekGerbang(t0 + 300000);
  assert.equal(game.buildStatePayload().phase, 'bertarung');
});

test('fase masuk hitung mundur: sepi lama tidak menutup gerbang lebih awal', () => {
  game.init();
  ['B1', 'B2', 'B3', 'B4'].forEach(jawabBenar);
  const t0 = game.buildStatePayload().startedAt;
  game._cekGerbang(t0 + 120000); // 2 menit tanpa peserta baru
  let s = game.buildStatePayload();
  assert.equal(s.phase, 'masuk');
  assert.equal(s.faseMasuk.peringatan, false);
  game._cekGerbang(t0 + 300000); // hitung mundur habis, peserta >= 2
  assert.equal(game.buildStatePayload().phase, 'bertarung');
});

test('peserta sendirian: hitung mundur habis tidak juara/reset/hilang, menunggu lawan', () => {
  game.init();
  jawabBenar('MamangTest');
  const t0 = game.buildStatePayload().startedAt;
  let s = game.buildStatePayload();
  assert.equal(s.faseMasuk.menungguLawan, true);
  // 5 detik terakhir: tidak ada peringatan tutup, karena tidak akan tutup.
  game._cekGerbang(t0 + 296000);
  assert.equal(game.buildStatePayload().faseMasuk.peringatan, false);
  // Hitung mundur habis sendirian: tetap fase masuk, blade tetap ada,
  // tidak ada juara, hitung mundur mulai lagi dari 5 menit.
  game._cekGerbang(t0 + 300000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'masuk');
  assert.equal(s.juara, null);
  assert.equal(s.totalPlayers, 1);
  assert.equal(s.alive, 1);
  assert.equal(pemain('MamangTest').mati, false);
  assert.equal(s.faseMasuk.menungguLawan, true);
  assert.equal(s.startedAt, t0 + 300000);
  assert.equal(s.endsAt, t0 + 600000);
  // Selama menunggu dia tetap bisa jawab soal menambah poin/HP.
  jawabBenar('MamangTest');
  assert.equal(pemain('MamangTest').poin, 25);
  assert.equal(pemain('MamangTest').hp, 55);
  // Bertahan lagi melewati habisnya hitung mundur kedua.
  game._cekGerbang(t0 + 600000);
  s = game.buildStatePayload();
  assert.equal(s.phase, 'masuk');
  assert.equal(s.totalPlayers, 1);
  assert.equal(s.endsAt, t0 + 900000);
  // Peserta kedua masuk: aturan normal berlaku lagi, gerbang tutup
  // saat hitung mundur yang sedang jalan habis.
  jawabBenar('Lawan');
  s = game.buildStatePayload();
  assert.equal(s.faseMasuk.menungguLawan, false);
  assert.equal(s.totalPlayers, 2);
  game._cekGerbang(t0 + 900000);
  assert.equal(game.buildStatePayload().phase, 'bertarung');
});

test('battle jalan penuh selama fase masuk: gift, KO, dan masuk lagi', () => {
  game.init();
  jawabBenar('Sinta');
  jawabBenar('Dimas');
  // Gift aktif di fase masuk: Rose menaikkan bilah Sinta.
  game.handleGift({ sender: 'Sinta', giftName: 'Rose', giftCoins: 1 });
  jawabBenar('Sinta');
  assert.equal(pemain('Sinta').tier, 1);
  // Cap meteor di fase masuk: Dimas KO tapi ronde tetap fase masuk,
  // dan Dimas bisa masuk lagi dengan menjawab benar.
  game.handleGift({ sender: 'Sinta', giftName: 'Cap', giftCoins: 99 });
  assert.equal(game.buildStatePayload().phase, 'masuk');
  assert.equal(pemain('Dimas').mati, true);
  jawabBenar('Dimas');
  const d = pemain('Dimas');
  assert.equal(d.mati, false);
  assert.equal(d.hp, 50);
  assert.equal(game.buildStatePayload().phase, 'masuk');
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
