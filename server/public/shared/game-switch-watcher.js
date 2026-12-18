// game-switch-watcher.js
// Dipasang di semua halaman game. Saat server ganti game (rotasi tiap
// ronde selesai):
// - Di dalam iframe shell: diam saja, shell menukar iframe dengan
//   crossfade. Reload di sini bikin reload ganda dan kedip.
// - Halaman overlay dibuka langsung (bukan iframe): pindah sekali ke
//   overlay-shell mode embed, sesudah itu ganti game tanpa reload
//   halaman lagi.
(function () {
  if (typeof socket === 'undefined' || !socket || typeof socket.on !== 'function') {
    console.warn('game-switch-watcher: variabel socket belum ada, watcher nggak aktif.');
    return;
  }
  var inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  if (inFrame) return;
  socket.on('game:switched', function () {
    var cfg = window.TTS_LIVE_V2_CONFIG || {};
    if (cfg.username) {
      window.location.replace('/overlay-shell/' + encodeURIComponent(cfg.username) + '?embed=1');
    } else {
      window.location.reload();
    }
  });
})();
