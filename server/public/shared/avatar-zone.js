/* shared/avatar-zone.js
 * Tata letak avatar yang SAMA untuk semua game (menggantikan jalan acak per game).
 *
 * Masalah lama: tiap game menaruh avatar di posisi `left` acak dan menggesernya
 * dengan timer sendiri, jadi avatar (apalagi >6 orang) saling tumpuk dan
 * nama/poinnya jadi tidak terbaca.
 *
 * Cara kerja: script ini TIDAK mengubah kode game. Game tetap membuat elemen
 * `.mini-avatar` di `#avatarZone`; di sini avatar BEBAS berkeliaran seperti
 * buatan Paman dulu: tiap avatar memilih tujuan acak di zona, jalan atau
 * lari ke sana, sesekali lompat, berhenti sebentar, lalu tujuan baru.
 * Tidak ada slot grid / barisan rapi. Nama/poin dijaga terbaca sebisa
 * mungkin dengan pemisahan ringan antar avatar (bukan slot), dan avatar
 * dikecilkan bertahap kalau penonton sangat banyak. Yang paling lama diam
 * disembunyikan kalau melebihi batas tampil.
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

  var AV_W = 72;       // lebar avatar (px)
  var AV_H = 104;      // tinggi avatar: nama + badan + poin
  var PAD = 4;
  var PIN_TOP = 3;     // juara skor yang selalu tampil
  var MAX_SHOW = 30;   // batas avatar tampil sekaligus

  function injectStyle() {
    if (document.getElementById('avatar-zone-css')) return;
    var st = document.createElement('style');
    st.id = 'avatar-zone-css';
    st.textContent =
      '#avatarZone{overflow:visible}' +
      '#avatarZone .mini-avatar{' +
        'left:0!important;bottom:0!important;width:' + AV_W + 'px;' +
        'transform:translate(var(--ax,0px),calc(-1 * var(--ay,' + PAD + 'px))) scale(var(--ascale,1));' +
        'transform-origin:50% 100%;will-change:transform}' +
      '#avatarZone .mini-avatar.az-hidden{display:none!important}' +
      '#avatarZone .mini-avatar .name-tag{max-width:76px!important;' +
        'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-sizing:border-box}' +
      '#avatarZone .mini-avatar .av-score{max-width:100%;overflow:hidden;text-overflow:clip}' +
      '#avatarZone .mini-avatar .comment-bubble{z-index:6}' +
      '#avatarZone .mini-avatar .emoji svg{width:52px;height:62px;display:block;overflow:visible}' +
      /* sendi: semua bagian SVG berputar dari pangkalnya sendiri */
      '#avatarZone .az-part{transform-box:fill-box}' +
      '#avatarZone .az-head{transform-origin:50% 88%}' +
      '#avatarZone .az-body{transform-origin:50% 92%}' +
      '#avatarZone .az-arm-l{transform-origin:88% 12%}' +
      '#avatarZone .az-arm-r{transform-origin:12% 12%}' +
      '#avatarZone .az-leg-l{transform-origin:50% 8%}' +
      '#avatarZone .az-leg-r{transform-origin:50% 8%}' +
      '#avatarZone .az-ear-l{transform-origin:78% 92%}' +
      '#avatarZone .az-ear-r{transform-origin:22% 92%}' +
      '#avatarZone .az-tail{transform-origin:92% 50%}' +
      '#avatarZone .az-eye{transform-origin:50% 50%}' +
      '#avatarZone .mini-avatar.az-face-left .emoji svg,#avatarZone .mini-avatar.az-face-left img{transform:scaleX(-1)}' +
      '@keyframes az-breathe{0%,100%{transform:scaleY(1)}50%{transform:scaleY(1.035)}}' +
      '@keyframes az-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.08)}}' +
      '@keyframes az-earwig{0%,100%{transform:rotate(0)}30%{transform:rotate(-7deg)}60%{transform:rotate(5deg)}}' +
      '@keyframes az-tailwag{0%,100%{transform:rotate(-9deg)}50%{transform:rotate(13deg)}}' +
      '@keyframes az-headbob{0%,100%{transform:rotate(-2deg) translateY(0)}50%{transform:rotate(2.5deg) translateY(-.7px)}}' +
      '#avatarZone .az-idle .az-body,#avatarZone .az-wave .az-body{animation:az-breathe 1.7s ease-in-out infinite}' +
      '#avatarZone .az-eye{animation:az-blink 3.4s ease-in-out infinite}' +
      '#avatarZone .az-ear-l,#avatarZone .az-ear-r{animation:az-earwig 2.6s ease-in-out infinite}' +
      '#avatarZone .az-ear-r{animation-delay:.35s}' +
      '#avatarZone .az-tail{animation:az-tailwag .85s ease-in-out infinite}' +
      '#avatarZone .az-idle .az-head{animation:az-headbob 2.2s ease-in-out infinite}' +
      '@keyframes az-swing{0%,100%{transform:rotate(26deg)}50%{transform:rotate(-26deg)}}' +
      '@keyframes az-swing2{0%,100%{transform:rotate(-26deg)}50%{transform:rotate(26deg)}}' +
      '@keyframes az-walkbob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-2.6px) rotate(2deg)}}' +
      '#avatarZone .az-walk .az-leg-l,#avatarZone .az-walk .az-arm-r{animation:az-swing .52s ease-in-out infinite}' +
      '#avatarZone .az-walk .az-leg-r,#avatarZone .az-walk .az-arm-l{animation:az-swing2 .52s ease-in-out infinite}' +
      '#avatarZone .az-walk .az-body{animation:az-walkbob .52s ease-in-out infinite}' +
      '#avatarZone .az-walk .az-head{animation:az-headbob .52s ease-in-out infinite}' +
      '@keyframes az-runswing{0%,100%{transform:rotate(52deg)}50%{transform:rotate(-52deg)}}' +
      '@keyframes az-runswing2{0%,100%{transform:rotate(-52deg)}50%{transform:rotate(52deg)}}' +
      '@keyframes az-runbob{0%,100%{transform:translateY(0) rotate(9deg)}50%{transform:translateY(-4.5px) rotate(13deg)}}' +
      '@keyframes az-earback{0%,100%{transform:rotate(16deg)}50%{transform:rotate(26deg)}}' +
      '#avatarZone .az-run .az-leg-l,#avatarZone .az-run .az-arm-r{animation:az-runswing .3s ease-in-out infinite}' +
      '#avatarZone .az-run .az-leg-r,#avatarZone .az-run .az-arm-l{animation:az-runswing2 .3s ease-in-out infinite}' +
      '#avatarZone .az-run .az-body{animation:az-runbob .3s ease-in-out infinite}' +
      '#avatarZone .az-run .az-ear-l,#avatarZone .az-run .az-ear-r{animation:az-earback .3s ease-in-out infinite}' +
      '@keyframes az-jump{0%{transform:translateY(0) scale(1,1)}16%{transform:translateY(2px) scale(1.16,.78)}' +
        '34%{transform:translateY(-17px) scale(.9,1.14)}52%{transform:translateY(-27px) scale(.97,1.05)}' +
        '70%{transform:translateY(-13px) scale(.94,1.1)}86%{transform:translateY(1px) scale(1.18,.76)}' +
        '100%{transform:translateY(0) scale(1,1)}}' +
      '@keyframes az-jumparm{0%{transform:rotate(0)}30%{transform:rotate(-148deg)}62%{transform:rotate(-162deg)}100%{transform:rotate(0)}}' +
      '@keyframes az-jumparm2{0%{transform:rotate(0)}30%{transform:rotate(148deg)}62%{transform:rotate(162deg)}100%{transform:rotate(0)}}' +
      '@keyframes az-jumpleg{0%,100%{transform:rotate(0)}45%{transform:rotate(34deg)}75%{transform:rotate(-14deg)}}' +
      '#avatarZone .az-jump .emoji,#avatarZone .az-jump img{animation:az-jump .74s cubic-bezier(.34,1.3,.5,1) 1;transform-origin:50% 100%}' +
      '#avatarZone .az-jump .az-arm-l{animation:az-jumparm .74s ease-in-out 1}' +
      '#avatarZone .az-jump .az-arm-r{animation:az-jumparm2 .74s ease-in-out 1}' +
      '#avatarZone .az-jump .az-leg-l{animation:az-jumpleg .74s ease-in-out 1}' +
      '#avatarZone .az-jump .az-leg-r{animation:az-jumpleg .74s ease-in-out .06s 1}' +
      '@keyframes az-wavearm{0%,100%{transform:rotate(152deg)}50%{transform:rotate(112deg)}}' +
      '@keyframes az-wavesway{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg)}}' +
      '#avatarZone .az-wave .az-arm-r{animation:az-wavearm .42s ease-in-out infinite}' +
      '#avatarZone .az-wave .az-head{animation:az-wavesway .84s ease-in-out infinite}' +
      '#avatarZone .az-wave .emoji{animation:az-wavesway .84s ease-in-out infinite;transform-origin:50% 100%}' +
      '@keyframes az-dance{0%{transform:translateY(0) rotate(0) scale(1,1)}18%{transform:translateY(-11px) rotate(-11deg) scale(.95,1.07)}' +
        '36%{transform:translateY(0) rotate(0) scale(1.1,.88)}54%{transform:translateY(-13px) rotate(11deg) scale(.95,1.07)}' +
        '72%{transform:translateY(0) rotate(0) scale(1.1,.88)}88%{transform:translateY(-8px) rotate(360deg)}100%{transform:translateY(0) rotate(360deg)}}' +
      '#avatarZone .az-dance .emoji,#avatarZone .az-dance img{animation:az-dance 1.15s ease-in-out infinite;transform-origin:50% 92%}' +
      '#avatarZone .az-dance .az-arm-l{animation:az-jumparm .58s ease-in-out infinite}' +
      '#avatarZone .az-dance .az-arm-r{animation:az-jumparm2 .58s ease-in-out .29s infinite}' +
      '#avatarZone .az-dance .az-leg-l{animation:az-runswing .58s ease-in-out infinite}' +
      '#avatarZone .az-dance .az-leg-r{animation:az-runswing2 .58s ease-in-out infinite}' +
      '#avatarZone .az-dance .az-ear-l,#avatarZone .az-dance .az-ear-r{animation:az-earwig .58s ease-in-out infinite}';
    (document.head || document.documentElement).appendChild(st);
  }

  // ── Bentuk avatar beda-beda ──────────────────────────────────────────
  // 8 hewan (kucing, anjing, kelinci, panda, rubah, lumba-lumba, beruang,
  // katak) x 5 aksesoris netral (topi, kacamata, syal, headphone, tanpa)
  // dipilih dari hash username: penonton yang sama selalu dapat kombinasi
  // yang sama antar sesi, penonton berbeda terlihat berbeda. SVG inline
  // ringan, menggantikan emoji di elemen .emoji (foto profil TikTok tetap).
  var AZ_COLORS = [
    ['#f59e0b', '#fde68a'], ['#38bdf8', '#e0f2fe'], ['#2dd4bf', '#ccfbf1'],
    ['#a78bfa', '#ede9fe'], ['#34d399', '#d1fae5'], ['#fb923c', '#ffedd5'],
    ['#facc15', '#fef9c3'], ['#94a3b8', '#f1f5f9']
  ];
  function azHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function azEyes(x1, x2, y, col) {
    return '<circle class="az-part az-eye" cx="' + x1 + '" cy="' + y + '" r="2.3" fill="' + (col || '#1f2937') + '"/>' +
      '<circle class="az-part az-eye" cx="' + x2 + '" cy="' + y + '" r="2.3" fill="' + (col || '#1f2937') + '"/>';
  }
  // Kepala per hewan, semua bagian bergerak dibungkus <g class="az-part ...">
  // supaya telinga bisa bergoyang sendiri (secondary motion).
  function azHead(kind, c) {
    var dark = '#374151';
    switch (kind) {
      case 0: // kucing
        return '<g class="az-part az-ear-l"><path d="M16 16L18 3l9 8z" fill="' + c[0] + '"/><path d="M19 13l1-5 4 3z" fill="#fda4af"/></g>' +
          '<g class="az-part az-ear-r"><path d="M44 16L42 3l-9 8z" fill="' + c[0] + '"/><path d="M41 13l-1-5-4 3z" fill="#fda4af"/></g>' +
          '<circle cx="30" cy="24" r="15" fill="' + c[0] + '"/>' + azEyes(24, 36, 22) +
          '<ellipse cx="30" cy="29" rx="6" ry="4.4" fill="' + c[1] + '"/>' +
          '<path d="M27.5 27.5h5L30 30z" fill="#e11d48"/>' +
          '<path d="M30 30v1.6M30 31.6q-2.6 2.6-5.4.8M30 31.6q2.6 2.6 5.4.8" stroke="#1f2937" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
          '<path d="M8 26h8M9 31l7-1.6M52 26h-8M51 31l-7-1.6" stroke="#9ca3af" stroke-width="1.2" stroke-linecap="round"/>';
      case 1: // anjing: telinga terkulai ikut bergoyang
        return '<g class="az-part az-ear-l"><ellipse cx="15" cy="24" rx="5.4" ry="12" fill="' + dark + '"/></g>' +
          '<g class="az-part az-ear-r"><ellipse cx="45" cy="24" rx="5.4" ry="12" fill="' + dark + '"/></g>' +
          '<circle cx="30" cy="23" r="15" fill="' + c[0] + '"/>' + azEyes(24, 36, 21) +
          '<ellipse cx="30" cy="30" rx="8" ry="6" fill="' + c[1] + '"/>' +
          '<ellipse cx="30" cy="27.4" rx="3.6" ry="2.7" fill="#1f2937"/>' +
          '<path d="M30 30v2.4M26.6 35q3.4 2.6 6.8 0" stroke="#1f2937" stroke-width="1.3" fill="none" stroke-linecap="round"/>';
      case 2: // kelinci
        return '<g class="az-part az-ear-l"><ellipse cx="22" cy="8" rx="4.4" ry="9.6" fill="' + c[0] + '"/><ellipse cx="22" cy="9" rx="2" ry="6" fill="#fda4af"/></g>' +
          '<g class="az-part az-ear-r"><ellipse cx="38" cy="8" rx="4.4" ry="9.6" fill="' + c[0] + '"/><ellipse cx="38" cy="9" rx="2" ry="6" fill="#fda4af"/></g>' +
          '<circle cx="30" cy="27" r="14" fill="' + c[0] + '"/>' + azEyes(24.5, 35.5, 25) +
          '<path d="M27.5 29.5h5L30 32z" fill="#e11d48"/>' +
          '<rect x="27.8" y="33" width="4.4" height="4.6" rx="1" fill="#fff" stroke="#d1d5db"/>';
      case 3: // panda
        return '<g class="az-part az-ear-l"><circle cx="17" cy="12" r="7" fill="#1f2937"/></g>' +
          '<g class="az-part az-ear-r"><circle cx="43" cy="12" r="7" fill="#1f2937"/></g>' +
          '<circle cx="30" cy="25" r="16" fill="#f8fafc"/>' +
          '<ellipse cx="22" cy="22" rx="4.4" ry="6.2" fill="#1f2937" transform="rotate(-18 22 22)"/>' +
          '<ellipse cx="38" cy="22" rx="4.4" ry="6.2" fill="#1f2937" transform="rotate(18 38 22)"/>' +
          azEyes(23, 37, 21.4, '#fff') +
          '<ellipse cx="30" cy="29" rx="3" ry="2.3" fill="#1f2937"/>' +
          '<path d="M25.6 34.6q4.4 2.8 8.8 0" stroke="#1f2937" stroke-width="1.3" fill="none" stroke-linecap="round"/>';
      case 4: // rubah
        return '<g class="az-part az-ear-l"><path d="M14 17L15 2l11 9z" fill="' + c[0] + '"/><path d="M17 14l.6-7 6 5z" fill="#1f2937"/></g>' +
          '<g class="az-part az-ear-r"><path d="M46 17L45 2L34 11z" fill="' + c[0] + '"/><path d="M43 14l-.6-7-6 5z" fill="#1f2937"/></g>' +
          '<circle cx="30" cy="24" r="15" fill="' + c[0] + '"/>' +
          '<path d="M16 26q5 12 14 13q9-1 14-13q-7 4.4-14 4.4T16 26z" fill="#fff7ed"/>' +
          azEyes(24, 36, 21.6) + '<path d="M26.6 31.6h6.8L30 35z" fill="#1f2937"/>';
      case 6: // beruang
        return '<g class="az-part az-ear-l"><circle cx="17" cy="13" r="7" fill="' + c[0] + '"/><circle cx="17" cy="13" r="3.2" fill="' + c[1] + '"/></g>' +
          '<g class="az-part az-ear-r"><circle cx="43" cy="13" r="7" fill="' + c[0] + '"/><circle cx="43" cy="13" r="3.2" fill="' + c[1] + '"/></g>' +
          '<circle cx="30" cy="25" r="15" fill="' + c[0] + '"/>' + azEyes(24, 36, 21.6) +
          '<ellipse cx="30" cy="30" rx="8" ry="6" fill="' + c[1] + '"/>' +
          '<ellipse cx="30" cy="27.4" rx="3.6" ry="2.7" fill="#1f2937"/>' +
          '<path d="M30 30v2.4M26.6 35q3.4 2.6 6.8 0" stroke="#1f2937" stroke-width="1.3" fill="none" stroke-linecap="round"/>';
      default: // katak: mata menonjol ikut berkedip
        return '<ellipse cx="30" cy="27" rx="17" ry="13.4" fill="' + c[0] + '"/>' +
          '<g class="az-part az-ear-l"><circle cx="19" cy="14" r="7" fill="' + c[0] + '"/><circle cx="19" cy="14" r="4" fill="#fff"/></g>' +
          '<g class="az-part az-ear-r"><circle cx="41" cy="14" r="7" fill="' + c[0] + '"/><circle cx="41" cy="14" r="4" fill="#fff"/></g>' +
          '<circle class="az-part az-eye" cx="19" cy="15" r="2.1" fill="#1f2937"/>' +
          '<circle class="az-part az-eye" cx="41" cy="15" r="2.1" fill="#1f2937"/>' +
          '<path d="M18 30q12 8 24 0" stroke="#14532d" stroke-width="1.9" fill="none" stroke-linecap="round"/>' +
          '<circle cx="16" cy="27" r="3" fill="#fda4af" opacity=".7"/><circle cx="44" cy="27" r="3" fill="#fda4af" opacity=".7"/>';
    }
  }
  // Karakter berbadan: kaki, ekor, badan, lengan, kepala — semua sendi.
  function azShape(kind, c) {
    if (kind === 5) { // lumba-lumba: badan melengkung, ekor + sirip bergerak
      return '<g class="az-part az-body">' +
        '<g class="az-part az-tail"><path d="M13 44q-8-1-11-8q7 1 10 5q1-5 5-7q1 7-1 11z" fill="' + c[0] + '"/></g>' +
        '<path d="M10 46q3-19 22-23q15-3 23 7l-6 2.4q2.4 5.4-2 9Q33 50 19 48q-6-.6-9-2z" fill="' + c[0] + '"/>' +
        '<path d="M18 47q12 2.4 22-4q-6 7-17 6.4q-4.4-.4-5-2.4z" fill="' + c[1] + '"/>' +
        '<g class="az-part az-ear-l"><path d="M27 24q2.4-8 9-10q-.6 7-4.4 10.4z" fill="' + c[0] + '"/></g>' +
        '<g class="az-part az-arm-r"><path d="M34 42q7 4 6 11q-7-1-9.4-7z" fill="' + c[0] + '"/></g>' +
        '<g class="az-part az-arm-l"><path d="M24 44q-6 5-4 11q6-2 7.4-8z" fill="' + c[0] + '"/></g>' +
        '<circle class="az-part az-eye" cx="46" cy="29" r="2.1" fill="#1f2937"/>' +
        '<path d="M48.6 34.6q3.6 1 5.4-1" stroke="#1f2937" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
        '<g class="az-part az-leg-l"></g><g class="az-part az-leg-r"></g></g>';
    }
    var tail = (kind === 0 || kind === 4)
      ? '<g class="az-part az-tail"><path d="M18 56q-11 2-13-9q8 1 12 6z" fill="' + c[0] + '"/></g>'
      : (kind === 2 ? '<g class="az-part az-tail"><circle cx="16" cy="54" r="4.6" fill="#fff"/></g>' : '');
    var legCol = kind === 3 ? '#1f2937' : c[0];
    return tail +
      '<g class="az-part az-leg-l"><rect x="21" y="56" width="6.4" height="11" rx="3.2" fill="' + legCol + '"/>' +
        '<ellipse cx="23" cy="68" rx="4.6" ry="2.6" fill="' + legCol + '"/></g>' +
      '<g class="az-part az-leg-r"><rect x="32.6" y="56" width="6.4" height="11" rx="3.2" fill="' + legCol + '"/>' +
        '<ellipse cx="37" cy="68" rx="4.6" ry="2.6" fill="' + legCol + '"/></g>' +
      '<g class="az-part az-body">' +
        '<ellipse cx="30" cy="50" rx="12.6" ry="11" fill="' + c[0] + '"/>' +
        '<ellipse cx="30" cy="53" rx="7.6" ry="7.4" fill="' + c[1] + '"/>' +
        '<g class="az-part az-arm-l"><rect x="13.4" y="42" width="5.6" height="13" rx="2.8" fill="' + c[0] + '" transform="rotate(18 16 44)"/></g>' +
        '<g class="az-part az-arm-r"><rect x="41" y="42" width="5.6" height="13" rx="2.8" fill="' + c[0] + '" transform="rotate(-18 44 44)"/></g>' +
        '<g class="az-part az-head">' + azHead(kind, c) + '</g>' +
      '</g>';
  }
  function azAccessory(kind, c) {
    switch (kind) {
      case 0: // topi di atas kepala
        return '<path d="M17 13a13 10 0 0 1 26 0z" fill="#7c3aed"/><rect x="12" y="12" width="36" height="4.4" rx="2.2" fill="#5b21b6"/>';
      case 1: // kacamata
        return '<g fill="none" stroke="#111827" stroke-width="2"><circle cx="24" cy="22" r="6.4"/><circle cx="36" cy="22" r="6.4"/><path d="M30.4 22h-.8M17.6 20l-4.6-1.8M42.4 20l4.6-1.8"/></g>';
      case 2: // syal di leher, ujungnya ikut badan
        return '<path d="M18 39q12 5.4 24 0l-1.6 6.4q-10.8 4-20.8 0z" fill="#dc2626"/><path d="M38 43l2.4 10h-6.4l-.8-9z" fill="#b91c1c"/>';
      case 3: // headphone: bando + bantalan telinga, netral
        return '<path d="M14 26a17 17 0 0 1 32 0" fill="none" stroke="#111827" stroke-width="3.4" stroke-linecap="round"/>' +
          '<rect x="9.4" y="23" width="7.6" height="13" rx="3.4" fill="#111827"/>' +
          '<rect x="43" y="23" width="7.6" height="13" rx="3.4" fill="#111827"/>' +
          '<rect x="11.6" y="26" width="3.2" height="7" rx="1.6" fill="#f59e0b"/>' +
          '<rect x="45.2" y="26" width="3.2" height="7" rx="1.6" fill="#f59e0b"/>';
      default: return '';
    }
  }
  function decorateAvatar(el) {
    if (!el || el.dataset.azShape) return;
    var em = el.querySelector('.emoji');
    if (!em) { el.classList.add('az-idle'); return; } // foto profil: tetap dapat gerakan badan
    var nameEl = el.querySelector('.name-tag');
    var name = nameEl ? nameEl.textContent.trim() : '';
    if (!name) return;
    el.dataset.azShape = '1';
    var h = azHash(name.toLowerCase());
    // h tak bertanda (>>> 0) dan bisa > 2^31: geser HARUS pakai >>>,
    // kalau >> hasilnya negatif dan SVG tidak pernah terpasang.
    var shape = el.dataset.azForceShape !== undefined
      ? parseInt(el.dataset.azForceShape, 10) % 8 : h % 8;
    var acc = el.dataset.azForceAcc !== undefined
      ? parseInt(el.dataset.azForceAcc, 10) % 5 : (h >>> 3) % 5;
    var c = AZ_COLORS[el.dataset.azForceColor !== undefined
      ? parseInt(el.dataset.azForceColor, 10) % AZ_COLORS.length
      : (h >>> 6) % AZ_COLORS.length];
    em.innerHTML = '<svg viewBox="0 0 60 72" aria-hidden="true">' +
      azShape(shape, c) + azAccessory(acc, c) + '</svg>';
    if (!el.className.match(/az-(idle|walk|run|jump|wave|dance)/)) el.classList.add('az-idle');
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

  function zoneHeight(count) {
    // Zona cukup tinggi buat lari-larian bebas, tidak cuma dua baris.
    if (count <= 8) return 190;
    if (count <= 18) return 240;
    return 290;
  }
  function scaleFor(count) {
    if (count <= 10) return 1;
    if (count <= 18) return 0.86;
    if (count <= 26) return 0.74;
    return 0.64;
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
    var cap = Math.min(MAX_SHOW, Math.max(8, Math.floor(W / 26)));
    var pinned = all.filter(function (el) { return scoreOf(el) > 0; })
      .sort(function (a, b) { return scoreOf(b) - scoreOf(a); })
      .slice(0, Math.min(PIN_TOP, cap));
    var pinnedSet = new Set(pinned);
    var byActive = all.filter(function (el) { return !pinnedSet.has(el); })
      .sort(function (a, b) { return info(b).active - info(a).active; });
    var shown = pinned.concat(byActive.slice(0, cap - pinned.length));
    var shownSet = new Set(shown);
    all.forEach(function (el) { el.classList.toggle('az-hidden', !shownSet.has(el)); });
    var h = zoneHeight(shown.length);
    if (h !== lastRows) {
      lastRows = h;
      zone.style.setProperty('height', h + 'px', 'important');
      zone.style.setProperty('min-height', h + 'px', 'important');
      zone.style.setProperty('flex', '0 0 ' + h + 'px', 'important');
    }
    var sc = scaleFor(shown.length);
    shown.forEach(function (el) {
      var m = info(el);
      if (m.x === undefined) {
        m.x = Math.random() * Math.max(1, W - AV_W);
        m.y = Math.random() * Math.max(1, h - AV_H) * 0.7;
        m.tx = m.x; m.ty = m.y;
      }
      m.x = Math.max(0, Math.min(W - AV_W, m.x));
      m.y = Math.max(0, Math.min(h - AV_H, m.y));
      el.style.setProperty('--ascale', sc);
      paint(el, m);
    });
  }
  function paint(el, m) {
    var W = zone ? zone.clientWidth : 360;
    m.x = Math.max(0, Math.min(Math.max(0, W - AV_W), m.x));
    m.y = Math.max(0, Math.min(Math.max(0, (lastRows || 220) - AV_H), m.y));
    el.style.setProperty('--ax', m.x.toFixed(1) + 'px');
    el.style.setProperty('--ay', (PAD + m.y).toFixed(1) + 'px');
    el.style.zIndex = String(100 - Math.round(m.y)); // yang di depan menimpa
  }

  function schedule() { if (!raf) raf = requestAnimationFrame(layout); }

  function onMutations(muts) {
    muts.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.classList.contains('mini-avatar')) {
          var mm = info(n); mm.active = Date.now(); decorateAvatar(n);
          setState(n, 'wave', 1700); // baru muncul: melambai menyapa
        } else if (n.classList.contains('comment-bubble')) {
          var p = n.closest && n.closest('.mini-avatar');
          if (p) { info(p).active = Date.now();   // komen = aktif lagi
            if (!p.classList.contains('az-dance')) setState(p, 'jump', 760); }
        }
      });
    });
    schedule();
    startWander();
  }

  // ── Mesin keadaan gerakan ──────────────────────────────────────────────
  // idle (napas/kedip) -> jalan -> lari -> lompat -> melambai -> menari.
  // Avatar bebas berkeliaran ke tujuan acak di zona, lari dan lompat
  // sesukanya, melambai saat baru muncul, menari saat jawaban benar.
  var STATES = ['az-idle', 'az-walk', 'az-run', 'az-jump', 'az-wave', 'az-dance'];
  function pickTarget(el, m) {
    var W = zone ? zone.clientWidth : 360;
    var H = lastRows || 220;
    // Tujuan acak di mana saja di zona, agak condong ke bawah (lantai).
    m.tx = Math.random() * Math.max(1, W - AV_W);
    m.ty = Math.pow(Math.random(), 1.4) * Math.max(1, H - AV_H);
    if (m.x !== undefined && Math.abs(m.tx - m.x) < 70)
      m.tx = m.tx < W / 2 ? W - AV_W - Math.random() * 60 : Math.random() * 60;
  }
  function setState(el, state, durMs) {
    if (!el) return;
    STATES.forEach(function (c) { el.classList.remove(c); });
    el.classList.add('az-' + state);
    var m = info(el);
    m.state = state;
    m.stateUntil = durMs ? Date.now() + durMs : 0;
    if (state === 'walk' || state === 'run') pickTarget(el, m);
  }
  // Dipakai halaman demo untuk memperlihatkan gerakan bergantian.
  window.__azSetState = setState;

  var walkTimer = 0;
  function wander() {
    if (!zone || !enabled) return;
    var now = Date.now();
    var els = Array.prototype.slice.call(
      zone.querySelectorAll('.mini-avatar:not(.az-hidden)'));
    // Pemisahan ringan: dorong pelan avatar yang terlalu berdekatan supaya
    // nama/poin tidak tumpuk persis. Bukan slot, cuma jangan nempel.
    for (var i = 0; i < els.length; i++) {
      var a = info(els[i]);
      if (a.x === undefined) continue;
      for (var j = i + 1; j < els.length; j++) {
        var b = info(els[j]);
        if (b.x === undefined) continue;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d2 = dx * dx + dy * dy;
        if (d2 > 0.01 && d2 < 42 * 42) {
          var d = Math.sqrt(d2), push = (42 - d) / d * 0.9;
          a.x -= dx * push; a.y -= dy * push * 0.6;
          b.x += dx * push; b.y += dy * push * 0.6;
        }
      }
    }
    els.forEach(function (el) {
      var m = info(el);
      if (m.x === undefined) { layout(); return; }
      if (!m.state) { m.state = 'idle'; m.stateUntil = now + 300 + Math.random() * 1200; }
      if (m.state === 'walk' || m.state === 'run') {
        var dx = m.tx - m.x, dy = m.ty - m.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var speed = m.state === 'run' ? 7.5 : 2.6; // px per 90ms
        if (dist < 4) { setState(el, 'idle', 400 + Math.random() * 1800); paint(el, m); return; }
        var step = Math.min(dist, speed);
        m.x += dx / dist * step;
        m.y += dy / dist * step;
        if (Math.abs(dx) > 3) el.classList.toggle('az-face-left', dx < 0);
        paint(el, m);
        return;
      }
      paint(el, m);
      if (m.stateUntil && now < m.stateUntil) return;
      var r = Math.random();
      if (r < 0.44) setState(el, 'walk');
      else if (r < 0.74) setState(el, 'run');
      else if (r < 0.88) setState(el, 'jump', 760);
      else setState(el, 'idle', 600 + Math.random() * 2000);
    });
  }
  function startWander() {
    if (walkTimer) return;
    walkTimer = setInterval(wander, 90);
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
  function danceFor(player) {
    if (!zone || !player) return;
    zone.querySelectorAll('.mini-avatar').forEach(function (el) {
      var n = el.querySelector('.name-tag');
      if (n && n.textContent.trim() === player) setState(el, 'dance', 2400);
    });
  }
  window.__azDanceFor = danceFor;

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
      socket.on('answer:correct', function (data) { danceFor(data && data.player); });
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
