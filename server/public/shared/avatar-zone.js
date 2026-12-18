/* shared/avatar-zone.js
 * Tata letak avatar yang SAMA untuk semua game (menggantikan jalan acak per game).
 *
 * Masalah lama: tiap game menaruh avatar di posisi `left` acak dan menggesernya
 * dengan timer sendiri, jadi avatar (apalagi >6 orang) saling tumpuk dan
 * nama/poinnya jadi tidak terbaca.
 *
 * Cara kerja: script ini TIDAK mengubah kode game. Game tetap membuat elemen
 * `.mini-avatar` di `#avatarZone`; di sini kita
 *   1. membagi avatar ke slot grid (maks 2 baris), tidak mungkin tumpang tindih,
 *   2. avatar jalan-jalan di dalam slotnya sendiri (geser kiri-kanan +
 *      memantul kecil + arah hadap mengikuti arah jalan), jadi tetap hidup
 *      tapi nama/poin tidak saling tumpuk,
 *   3. mematikan posisi acak milik game lewat CSS `!important` (aturan stylesheet
 *      !important mengalahkan `el.style.left = ...` dari game),
 *   4. kalau penonton lebih banyak dari slot, yang paling lama diam disembunyikan
 *      dan yang baru komen/masuk dapat slot.
 *
 * Sakelar avatar penonton (pengaturan per pengguna di dashboard):
 * keadaan awal dari window.TTS_LIVE_V2_CONFIG.avatarEnabled, perubahan
 * saat live diterima lewat socket 'avatar:settings'. Nonaktif berarti
 * zone disembunyikan dan tidak ada avatar yang digambar; game dan skor
 * tetap jalan.
 *
 * Pasang SETELAH script game: <script src="/shared/avatar-zone.js"></script>
 */
(function () {
  'use strict';
  if (window.__avatarZoneInit) return;
  window.__avatarZoneInit = true;

  var SLOT_MIN = 64;   // lebar minimum satu slot (px) -> menentukan jumlah kolom
  var SLOT_MAX = 84;   // lebar maksimum satu slot kalau avatar sedikit
  var ROW_H = 88;      // tinggi satu baris: nama + foto + poin
  var MAX_ROWS = 2;
  var PAD_BOTTOM = 4;
  var PIN_TOP = 3;     // juara skor yang selalu tampil

  function injectStyle() {
    if (document.getElementById('avatar-zone-css')) return;
    var st = document.createElement('style');
    st.id = 'avatar-zone-css';
    st.textContent =
      '#avatarZone{overflow:visible}' +
      '#avatarZone .mini-avatar{' +
        'left:var(--ax,0px)!important;bottom:var(--ay,' + PAD_BOTTOM + 'px)!important;' +
        'width:var(--aw,' + SLOT_MIN + 'px);' +
        'transition:left .6s ease,bottom .6s ease!important}' +
      '#avatarZone .mini-avatar.az-hidden{display:none!important}' +
      /* jalan-jalan di dalam slot: geser halus mengikuti --walk (px) */
      '#avatarZone .mini-avatar{transform:translateX(var(--walk,0px))}' +
      '#avatarZone .mini-avatar .emoji,#avatarZone .mini-avatar img{transition:transform .3s ease}' +
      '#avatarZone .mini-avatar.az-face-left .emoji,#avatarZone .mini-avatar.az-face-left img{transform:scaleX(-1)}' +
      '@keyframes az-bob{0%,100%{margin-bottom:0}50%{margin-bottom:4px}}' +
      '#avatarZone .mini-avatar .emoji,#avatarZone .mini-avatar img{animation:az-bob .9s ease-in-out infinite}' +
      '#avatarZone .mini-avatar .name-tag{max-width:calc(var(--aw,' + SLOT_MIN + 'px) - 6px)!important;' +
        'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-sizing:border-box}' +
      '#avatarZone .mini-avatar .av-score{max-width:100%;overflow:hidden;text-overflow:clip}' +
      '#avatarZone .mini-avatar .comment-bubble{z-index:6}' +
      '#avatarZone .mini-avatar .emoji svg{width:44px;height:44px;display:block}';
    (document.head || document.documentElement).appendChild(st);
  }


  // ── Bentuk avatar beda-beda ──────────────────────────────────────────
  // 8 hewan (kucing, anjing, kelinci, panda, rubah, lumba-lumba, beruang,
  // katak) x 5 aksesoris (topi, kacamata, syal, pita, tanpa) x palet warna,
  // dipilih dari hash username: penonton yang sama selalu dapat kombinasi
  // yang sama antar sesi, penonton berbeda terlihat berbeda. SVG inline
  // ringan, menggantikan emoji di elemen .emoji (foto profil TikTok tetap).
  var AZ_COLORS = [
    ['#f59e0b', '#fde68a'], ['#38bdf8', '#e0f2fe'], ['#f472b6', '#fce7f3'],
    ['#a78bfa', '#ede9fe'], ['#34d399', '#d1fae5'], ['#fb7185', '#ffe4e6'],
    ['#facc15', '#fef9c3'], ['#94a3b8', '#f1f5f9']
  ];
  function azHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function azFace(c, dark) {
    return '<circle cx="22" cy="26" r="2.4" fill="#1f2937"/><circle cx="38" cy="26" r="2.4" fill="#1f2937"/>' +
      '<ellipse cx="30" cy="34" rx="7" ry="5" fill="' + c[1] + '"/>' +
      '<path d="M27 32h6l-3 3z" fill="' + dark + '"/>' +
      '<path d="M30 35v2M30 37q-3 3-6 1M30 37q3 3 6 1" stroke="#1f2937" stroke-width="1.4" fill="none" stroke-linecap="round"/>';
  }
  function azShape(kind, c) {
    var dark = '#374151';
    switch (kind) {
      case 0: // kucing: telinga segitiga + kumis
        return '<path d="M14 18L16 4l10 8M46 18L44 4L34 12" fill="' + c[0] + '"/>' +
          '<path d="M17 15l1-6 5 4M43 15l-1-6-5 4" fill="#fda4af"/>' +
          '<circle cx="30" cy="28" r="17" fill="' + c[0] + '"/>' + azFace(c, '#e11d48') +
          '<path d="M6 30h9M7 36l8-2M54 30h-9M53 36l-8-2" stroke="#9ca3af" stroke-width="1.3" stroke-linecap="round"/>';
      case 1: // anjing: telinga panjang terkulai
        return '<ellipse cx="13" cy="28" rx="6" ry="14" fill="' + dark + '"/>' +
          '<ellipse cx="47" cy="28" rx="6" ry="14" fill="' + dark + '"/>' +
          '<circle cx="30" cy="27" r="17" fill="' + c[0] + '"/>' +
          '<ellipse cx="30" cy="35" rx="9" ry="7" fill="' + c[1] + '"/>' +
          '<circle cx="22" cy="25" r="2.4" fill="#1f2937"/><circle cx="38" cy="25" r="2.4" fill="#1f2937"/>' +
          '<ellipse cx="30" cy="32" rx="4" ry="3" fill="#1f2937"/>' +
          '<path d="M30 35v3M26 41q4 3 8 0" stroke="#1f2937" stroke-width="1.4" fill="none" stroke-linecap="round"/>';
      case 2: // kelinci: telinga panjang tegak + gigi
        return '<ellipse cx="21" cy="10" rx="5" ry="11" fill="' + c[0] + '"/>' +
          '<ellipse cx="39" cy="10" rx="5" ry="11" fill="' + c[0] + '"/>' +
          '<ellipse cx="21" cy="11" rx="2.4" ry="7" fill="#fda4af"/>' +
          '<ellipse cx="39" cy="11" rx="2.4" ry="7" fill="#fda4af"/>' +
          '<circle cx="30" cy="32" r="16" fill="' + c[0] + '"/>' +
          '<circle cx="23" cy="30" r="2.4" fill="#1f2937"/><circle cx="37" cy="30" r="2.4" fill="#1f2937"/>' +
          '<path d="M27 35h6l-3 3z" fill="#e11d48"/>' +
          '<rect x="27.5" y="39" width="5" height="5" rx="1" fill="#fff" stroke="#d1d5db"/>';
      case 3: // panda: telinga bulat hitam + bercak mata
        return '<circle cx="15" cy="14" r="8" fill="#1f2937"/><circle cx="45" cy="14" r="8" fill="#1f2937"/>' +
          '<circle cx="30" cy="29" r="18" fill="#f8fafc"/>' +
          '<ellipse cx="21" cy="26" rx="5" ry="7" fill="#1f2937" transform="rotate(-18 21 26)"/>' +
          '<ellipse cx="39" cy="26" rx="5" ry="7" fill="#1f2937" transform="rotate(18 39 26)"/>' +
          '<circle cx="22" cy="25" r="2" fill="#fff"/><circle cx="38" cy="25" r="2" fill="#fff"/>' +
          '<ellipse cx="30" cy="34" rx="3.4" ry="2.6" fill="#1f2937"/>' +
          '<path d="M25 41q5 3 10 0" stroke="#1f2937" stroke-width="1.4" fill="none" stroke-linecap="round"/>';
      case 4: // rubah: telinga runcing + pipi putih segitiga
        return '<path d="M12 20L13 3l13 10M48 20L47 3L34 13" fill="' + c[0] + '"/>' +
          '<path d="M15 16l1-8 7 6M45 16l-1-8-7 6" fill="#1f2937"/>' +
          '<circle cx="30" cy="28" r="17" fill="' + c[0] + '"/>' +
          '<path d="M14 30q6 14 16 15q10-1 16-15q-8 5-16 5t-16-5z" fill="#fff7ed"/>' +
          '<circle cx="22" cy="25" r="2.4" fill="#1f2937"/><circle cx="38" cy="25" r="2.4" fill="#1f2937"/>' +
          '<path d="M26 37h8l-4 4z" fill="#1f2937"/>';
      case 5: // lumba-lumba: badan melengkung + sirip
        return '<path d="M8 38q4-20 24-22q16-1 22 10l-7 2q2 6-3 9q-16 8-30 3q-5 4-9 2q4-2 3-4z" fill="' + c[0] + '"/>' +
          '<path d="M28 17q3-8 10-9q-1 7-5 10z" fill="' + c[0] + '"/>' +
          '<path d="M16 40q14 4 26-3q-8 8-20 7q-5 0-6-4z" fill="' + c[1] + '"/>' +
          '<circle cx="44" cy="25" r="2.2" fill="#1f2937"/>' +
          '<path d="M47 31q4 1 6-1" stroke="#1f2937" stroke-width="1.4" fill="none" stroke-linecap="round"/>';
      case 6: // beruang: telinga bulat + moncong besar
        return '<circle cx="15" cy="15" r="8" fill="' + c[0] + '"/><circle cx="45" cy="15" r="8" fill="' + c[0] + '"/>' +
          '<circle cx="15" cy="15" r="3.6" fill="' + c[1] + '"/><circle cx="45" cy="15" r="3.6" fill="' + c[1] + '"/>' +
          '<circle cx="30" cy="29" r="17" fill="' + c[0] + '"/>' +
          '<ellipse cx="30" cy="35" rx="9" ry="7" fill="' + c[1] + '"/>' +
          '<circle cx="22" cy="25" r="2.4" fill="#1f2937"/><circle cx="38" cy="25" r="2.4" fill="#1f2937"/>' +
          '<ellipse cx="30" cy="32" rx="4" ry="3" fill="#1f2937"/>' +
          '<path d="M30 35v3M26 41q4 3 8 0" stroke="#1f2937" stroke-width="1.4" fill="none" stroke-linecap="round"/>';
      default: // katak: mata menonjol di atas kepala
        return '<circle cx="18" cy="14" r="8" fill="' + c[0] + '"/><circle cx="42" cy="14" r="8" fill="' + c[0] + '"/>' +
          '<ellipse cx="30" cy="33" rx="19" ry="15" fill="' + c[0] + '"/>' +
          '<circle cx="18" cy="14" r="4.6" fill="#fff"/><circle cx="42" cy="14" r="4.6" fill="#fff"/>' +
          '<circle cx="18" cy="15" r="2.4" fill="#1f2937"/><circle cx="42" cy="15" r="2.4" fill="#1f2937"/>' +
          '<path d="M17 36q13 9 26 0" stroke="#14532d" stroke-width="2" fill="none" stroke-linecap="round"/>' +
          '<circle cx="15" cy="33" r="3.4" fill="#fda4af" opacity=".7"/><circle cx="45" cy="33" r="3.4" fill="#fda4af" opacity=".7"/>';
    }
  }
  function azAccessory(kind, c) {
    switch (kind) {
      case 0: // topi
        return '<path d="M16 16a14 11 0 0 1 28 0z" fill="#7c3aed"/><rect x="11" y="15" width="38" height="4.6" rx="2.3" fill="#5b21b6"/>';
      case 1: // kacamata
        return '<g fill="none" stroke="#111827" stroke-width="2.2"><circle cx="22" cy="26" r="7"/><circle cx="38" cy="26" r="7"/><path d="M29 26h2M15 24l-5-2M45 24l5-2"/></g>';
      case 2: // syal
        return '<path d="M13 43q17 7 34 0l-2 8q-15 5-30 0z" fill="#dc2626"/><path d="M40 47l3 11h-7l-1-10z" fill="#b91c1c"/>';
      case 3: // pita
        return '<path d="M42 10l10-6v12zM42 10L32 4v12z" fill="#ec4899"/><circle cx="42" cy="10" r="3.4" fill="#be185d"/>';
      default: return '';
    }
  }
  function decorateAvatar(el) {
    if (!el || el.dataset.azShape) return;
    var em = el.querySelector('.emoji');
    if (!em) return; // foto profil TikTok: biarkan apa adanya
    var nameEl = el.querySelector('.name-tag');
    var name = nameEl ? nameEl.textContent.trim() : '';
    if (!name) return;
    el.dataset.azShape = '1';
    var h = azHash(name.toLowerCase());
    // h tak bertanda (>>> 0) dan bisa > 2^31: geser HARUS pakai >>>,
    // kalau >> hasilnya negatif, indeks palet/aksesoris jadi negatif,
    // AZ_COLORS[negatif] undefined dan fungsi ini error sebelum SVG
    // terpasang (emoji kucing bawaan tidak pernah terganti).
    // Mode demo boleh memaksa bentuk/warna/aksesoris lewat data-az-*.
    var shape = el.dataset.azForceShape !== undefined
      ? parseInt(el.dataset.azForceShape, 10) % 8 : h % 8;
    var acc = el.dataset.azForceAcc !== undefined
      ? parseInt(el.dataset.azForceAcc, 10) % 5 : (h >>> 3) % 5;
    var c = AZ_COLORS[el.dataset.azForceColor !== undefined
      ? parseInt(el.dataset.azForceColor, 10) % AZ_COLORS.length
      : (h >>> 6) % AZ_COLORS.length];
    em.innerHTML = '<svg viewBox="0 0 60 60" aria-hidden="true">' +
      azShape(shape, c) + azAccessory(acc, c) + '</svg>';
  }

  var zone = null;
  var cfg = window.TTS_LIVE_V2_CONFIG || {};
  // Halaman avatar saja (aset terpisah) selalu tampil, tidak ikut sakelar
  // avatar overlay kuis.
  var enabled = cfg.avatarOnly ? true : cfg.avatarEnabled !== false;
  var seq = 0;                 // urutan masuk, biar posisi stabil
  var meta = new WeakMap();    // el -> { seq, active }
  var raf = 0;
  var lastRows = 0;

  function info(el) {
    var m = meta.get(el);
    if (!m) { m = { seq: ++seq, active: Date.now() }; meta.set(el, m); }
    return m;
  }

  // Poin diisi v2-bootstrap.js ke elemen `.av-score` ("586 poin").
  function scoreOf(el) {
    var s = el.querySelector('.av-score');
    return s ? (parseInt(s.textContent, 10) || 0) : 0;
  }

  function layout() {
    raf = 0;
    if (!zone || !enabled) return;
    var W = zone.clientWidth;
    if (!W) return;

    var all = [];
    for (var i = 0; i < zone.children.length; i++) {
      var c = zone.children[i];
      if (c.classList && c.classList.contains('mini-avatar')) all.push(c);
    }

    var perRow = Math.max(1, Math.floor(W / SLOT_MIN));
    var slotW = Math.min(SLOT_MAX, W / perRow);
    var cap = perRow * MAX_ROWS;

    // Yang tampil = 3 skor tertinggi (selalu, biar juara tidak hilang) + sisanya
    // yang paling baru aktif (masuk / komen), total maksimal `cap`.
    var pinned = all.filter(function (el) { return scoreOf(el) > 0; })
      .sort(function (a, b) { return scoreOf(b) - scoreOf(a); })
      .slice(0, Math.min(PIN_TOP, cap));
    var pinnedSet = new Set(pinned);
    var byActive = all.filter(function (el) { return !pinnedSet.has(el); })
      .sort(function (a, b) { return info(b).active - info(a).active; });
    var shown = pinned.concat(byActive.slice(0, cap - pinned.length));
    var shownSet = new Set(shown);
    all.forEach(function (el) { el.classList.toggle('az-hidden', !shownSet.has(el)); });

    // Urutan slot: berdasarkan urutan masuk (stabil), bukan urutan aktivitas.
    shown.sort(function (a, b) { return info(a).seq - info(b).seq; });

    var rows = Math.max(1, Math.ceil(shown.length / perRow));
    shown.forEach(function (el, idx) {
      var row = Math.floor(idx / perRow);
      var col = idx % perRow;
      var inRow = Math.min(perRow, shown.length - row * perRow);
      var x = (W - inRow * slotW) / 2 + col * slotW;
      el.style.setProperty('--ax', x.toFixed(1) + 'px');
      el.style.setProperty('--ay', (PAD_BOTTOM + row * ROW_H) + 'px');
      el.style.setProperty('--aw', slotW.toFixed(1) + 'px');
    });

    if (rows !== lastRows) {
      lastRows = rows;
      var h = Math.max(96, rows * ROW_H + PAD_BOTTOM + 6);
      zone.style.setProperty('height', h + 'px', 'important');
      zone.style.setProperty('min-height', h + 'px', 'important');
      zone.style.setProperty('flex', '0 0 ' + h + 'px', 'important');
    }
  }

  function schedule() { if (!raf) raf = requestAnimationFrame(layout); }

  function onMutations(muts) {
    muts.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.classList.contains('mini-avatar')) {
          var mm = info(n); mm.active = Date.now(); decorateAvatar(n);
        } else if (n.classList.contains('comment-bubble')) {
          var p = n.closest && n.closest('.mini-avatar');
          if (p) info(p).active = Date.now();   // komen = aktif lagi
        }
      });
    });
    schedule();
    startWander();
  }

  // ── Jalan-jalan di dalam slot ──────────────────────────────────────────
  // Tiap avatar punya target geser acak di dalam slotnya (maks setengah
  // lebar slot dikurangi sedikit), bergerak pelan ke sana, berhenti
  // sebentar, lalu jalan lagi. Slot tetap, jadi tidak pernah tumpuk.
  var walkTimer = 0;
  function wander() {
    if (!zone || !enabled) return;
    var els = zone.querySelectorAll('.mini-avatar:not(.az-hidden)');
    els.forEach(function (el) {
      var m = info(el);
      var slotW = parseFloat(el.style.getPropertyValue('--aw')) || SLOT_MIN;
      var maxOff = Math.max(0, slotW / 2 - 14);
      if (m.walkX === undefined) { m.walkX = 0; m.walkTarget = 0; m.walkWait = Math.random() * 2000; }
      if (m.walkWait > 0) { m.walkWait -= 120; return; }
      var dx = m.walkTarget - m.walkX;
      if (Math.abs(dx) < 1.5) {
        m.walkTarget = (Math.random() * 2 - 1) * maxOff;
        m.walkWait = 600 + Math.random() * 2400; // berhenti sebentar
        return;
      }
      var step = Math.sign(dx) * Math.min(Math.abs(dx), 1.6); // kecepatan jalan
      m.walkX += step;
      el.style.setProperty('--walk', m.walkX.toFixed(1) + 'px');
      el.classList.toggle('az-face-left', step < 0);
    });
  }
  function startWander() {
    if (walkTimer) return;
    walkTimer = setInterval(wander, 120);
  }

  // ── Sakelar avatar penonton ────────────────────────────────────────────
  function setEnabled(on) {
    enabled = on !== false;
    if (!zone) return;
    if (enabled) {
      zone.style.removeProperty('display');
      lastRows = 0; // paksa hitung ulang tinggi zone
      schedule();
      startWander();
    } else {
      zone.style.setProperty('display', 'none', 'important');
    }
  }

  // Koneksi socket sendiri khusus mendengar sakelar. Game punya socket-nya
  // sendiri; yang ini tidak menggambar apa pun, cuma menerima
  // 'avatar:settings' (termasuk keadaan awal dari sendFullState server).
  var socketTries = 0;
  function connectSettingsSocket() {
    if (!cfg.username || cfg.avatarOnly) return; // halaman avatar saja: sakelar diabaikan
    if (typeof window.io !== 'function') {
      if (++socketTries <= 20) setTimeout(connectSettingsSocket, 500);
      return;
    }
    try {
      var socket = window.io({ reconnection: true, reconnectionDelay: 1000 });
      socket.on('connect', function () { socket.emit('join-overlay', cfg.username); });
      socket.on('avatar:settings', function (data) {
        if (data) setEnabled(data.enabled !== false);
      });
    } catch (e) { /* overlay tetap jalan tanpa sakelar langsung */ }
  }

  function start() {
    zone = document.getElementById('avatarZone');
    if (!zone) return;
    injectStyle();
    new MutationObserver(onMutations).observe(zone, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    zone.querySelectorAll('.mini-avatar').forEach(decorateAvatar);
    if (!enabled) zone.style.setProperty('display', 'none', 'important');
    schedule();
    startWander();
    connectSettingsSocket();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
