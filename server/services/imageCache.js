// services/imageCache.js
// Cache lokal gambar gift + foto profil TikTok di STB.
//
// Kenapa: overlay di HP sebelumnya memuat gambar gift/foto profil dari
// CDN TikTok berulang-ulang (tiap pop bonus dan baris feed bikin elemen
// img baru). Pas gift datang bersamaan, itu jadi ledakan request +
// decode gambar di HP dan layar terasa seret. Sekarang server menukar
// URL CDN jadi path lokal /cache-img/<hash>, menyimpan salinannya sekali
// di server/data/image-cache (sudah masuk .gitignore, TIDAK ikut repo),
// lalu menyajikannya dari STB sendiri dengan header cache panjang.
// Browser HP juga meng-cache path lokal itu, jadi gambar yang sama tidak
// dimuat ulang per pop/feed.
//
// Keamanan (ini BUKAN proxy terbuka):
//  - Route hanya menerima hash yang pernah didaftarkan server sendiri
//    lewat urlLokal(); tidak ada parameter URL dari klien.
//  - urlLokal() hanya menerima https dari host CDN TikTok (whitelist
//    *.tiktokcdn.com / *.tiktokcdn-us.com). Host lain dikembalikan
//    apa adanya (tidak di-cache, tidak di-fetch server).
//  - Batas ukuran per file 512KB, total cache 50MB, file >30 hari
//    dibersihkan berkala, fetch upstream timeout 5 detik, hanya
//    content-type image/* yang disimpan.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = process.env.IMAGE_CACHE_DIR
  || path.join(__dirname, '..', 'data', 'image-cache');
const INDEX_FILE = path.join(DIR, 'index.json');
const MAKS_FILE_BYTES = 512 * 1024;
const MAKS_TOTAL_BYTES = 50 * 1024 * 1024;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const HOST_IZIN = /(^|\.)tiktokcdn(-us)?\.com$/i;
const EKSTENSI_IZIN = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif' };

const petaUrl = new Map();   // url asli -> path lokal (hindari hash berulang per chat/gift)
const petaHash = new Map();  // hash -> { url, ext, type }
const sedangFetch = new Map(); // hash -> Promise (satu fetch untuk banyak permintaan bersamaan)
let indexKotor = false;
let timerSimpanIndex = null;
let terakhirBersih = 0;

function urlDiizinkan(url) {
  if (!url || typeof url !== 'string' || url.length > 2048) return false;
  let u;
  try { u = new URL(url); } catch { return false; }
  return u.protocol === 'https:' && HOST_IZIN.test(u.hostname);
}

function hashDari(url) {
  return crypto.createHash('sha256').update(url).digest('hex').slice(0, 32);
}

function ekstensiDari(url) {
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    return EKSTENSI_IZIN[ext] ? ext : '.webp';
  } catch { return '.webp'; }
}

function muatIndex() {
  try {
    const mentah = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
    for (const [hash, entri] of Object.entries(mentah || {})) {
      if (/^[a-f0-9]{32}$/.test(hash) && entri && urlDiizinkan(entri.url)) {
        petaHash.set(hash, { url: entri.url, ext: EKSTENSI_IZIN[entri.ext] ? entri.ext : '.webp', type: entri.type || '' });
      }
    }
  } catch { /* index belum ada / rusak: mulai kosong, file yatim dibersihkan berkala */ }
}
muatIndex();

function jadwalSimpanIndex() {
  indexKotor = true;
  if (timerSimpanIndex) return;
  timerSimpanIndex = setTimeout(() => {
    timerSimpanIndex = null;
    if (!indexKotor) return;
    indexKotor = false;
    try {
      fs.mkdirSync(DIR, { recursive: true });
      const tmp = INDEX_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(petaHash)));
      fs.renameSync(tmp, INDEX_FILE);
    } catch { /* cache gagal simpan index bukan fatal */ }
  }, 2000);
  if (timerSimpanIndex.unref) timerSimpanIndex.unref();
}

// Tukar URL CDN TikTok jadi path lokal. URL lain / tidak valid
// dikembalikan apa adanya supaya perilaku lama tidak berubah.
function urlLokal(url) {
  if (!url || typeof url !== 'string') return url || '';
  const sudah = petaUrl.get(url);
  if (sudah) return sudah;
  if (!urlDiizinkan(url)) return url;
  const hash = hashDari(url);
  if (!petaHash.has(hash)) {
    petaHash.set(hash, { url, ext: ekstensiDari(url), type: '' });
    jadwalSimpanIndex();
  }
  const lokal = '/cache-img/' + hash;
  if (petaUrl.size > 4000) petaUrl.clear();
  petaUrl.set(url, lokal);
  return lokal;
}

function daftarkan(urls) {
  for (const u of urls || []) if (u) urlLokal(u);
}

function fileUntuk(hash, ext) {
  return path.join(DIR, hash + ext);
}

// Bersihkan file kedaluwarsa dan jaga total cache di bawah batas.
// Dipanggil paling sering sejam sekali dari handler.
function bersihkan() {
  const now = Date.now();
  if (now - terakhirBersih < 60 * 60 * 1000) return;
  terakhirBersih = now;
  let daftar;
  try { daftar = fs.readdirSync(DIR); } catch { return; }
  const berkas = [];
  let total = 0;
  for (const nama of daftar) {
    if (!/^[a-f0-9]{32}\.(webp|png|jpg|jpeg|gif)$/.test(nama)) continue;
    try {
      const st = fs.statSync(path.join(DIR, nama));
      if (now - st.mtimeMs > TTL_MS) { fs.unlinkSync(path.join(DIR, nama)); continue; }
      berkas.push({ nama, ukuran: st.size, mtime: st.mtimeMs });
      total += st.size;
    } catch { /* abaikan */ }
  }
  berkas.sort((a, b) => a.mtime - b.mtime);
  for (const b of berkas) {
    if (total <= MAKS_TOTAL_BYTES) break;
    try { fs.unlinkSync(path.join(DIR, b.nama)); total -= b.ukuran; } catch { /* abaikan */ }
  }
}

async function ambilUpstream(hash, entri) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(entri.url, { signal: ctrl.signal, redirect: 'follow' });
    if (!resp.ok) throw new Error('upstream ' + resp.status);
    // Redirect tidak boleh keluar whitelist.
    if (resp.url && !urlDiizinkan(resp.url)) throw new Error('redirect keluar whitelist');
    const type = String(resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) throw new Error('bukan gambar: ' + type);
    const buf = Buffer.from(await resp.arrayBuffer());
    if (!buf.length || buf.length > MAKS_FILE_BYTES) throw new Error('ukuran tidak wajar: ' + buf.length);
    entri.type = type;
    fs.mkdirSync(DIR, { recursive: true });
    const tujuan = fileUntuk(hash, entri.ext);
    const tmp = tujuan + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, tujuan);
    jadwalSimpanIndex();
    return { buf, type };
  } finally {
    clearTimeout(timer);
  }
}

async function handler(req, res) {
  const hash = String(req.params.hash || '');
  const entri = /^[a-f0-9]{32}$/.test(hash) ? petaHash.get(hash) : null;
  if (!entri) return res.status(404).end();
  bersihkan();
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  res.setHeader('ETag', '"' + hash + '"');
  if (req.headers['if-none-match'] === '"' + hash + '"') return res.status(304).end();
  const file = fileUntuk(hash, entri.ext);
  try {
    const st = fs.statSync(file);
    if (st.size > 0 && st.size <= MAKS_FILE_BYTES) {
      res.setHeader('Content-Type', entri.type || EKSTENSI_IZIN[entri.ext] || 'image/webp');
      res.setHeader('Content-Length', st.size);
      return fs.createReadStream(file).pipe(res);
    }
  } catch { /* belum ada di disk: fetch sekali di bawah */ }
  try {
    let janji = sedangFetch.get(hash);
    if (!janji) {
      janji = ambilUpstream(hash, entri).finally(() => sedangFetch.delete(hash));
      sedangFetch.set(hash, janji);
    }
    const { buf, type } = await janji;
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', buf.length);
    return res.end(buf);
  } catch {
    // Upstream gagal: jangan cache kegagalan, HP menampilkan fallback.
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).end();
  }
}

module.exports = {
  urlLokal,
  daftarkan,
  handler,
  // dipakai test
  _urlDiizinkan: urlDiizinkan,
  _hashDari: hashDari,
  _petaHash: petaHash
};
