import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import axios from 'axios';

axios.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

function Login() {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  // Tangkap ?oauth=success&code=... dari redirect backend, lalu tukar code
  // sekali-pakai itu jadi token (token tidak pernah lewat URL).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('oauth');
    const code = params.get('code');
    if (status === 'success' && code) {
      window.history.replaceState({}, '', '/login'); // buang code dari URL secepatnya
      axios.post('/api/auth/google/exchange', { code })
        .then(({ data }) => {
          localStorage.setItem('token', data.token);
          const u = data.user;
          // Simpan info user biar Dashboard bisa baca nama & avatar
          if (u?.username) localStorage.setItem('username', u.username);
          if (u?.id) localStorage.setItem('userId', u.id);
          if (u?.avatar) localStorage.setItem('avatar', u.avatar);
          if (u?.tiktokUsername) localStorage.setItem('tiktokUsername', u.tiktokUsername);
          navigate('/dashboard', { replace: true });
        })
        .catch((e) => setError(e?.response?.data?.error || 'Login Google gagal.'));
      return;
    }
    if (status === 'error') {
      setError(params.get('reason') || 'Login Google gagal.');
      window.history.replaceState({}, '', '/login');
    }
  }, [navigate]);

  const handleGoogleLogin = () => {
    setError(''); setLoading(true);
    // Redirect ke endpoint Google OAuth di backend
    window.location.href = '/api/auth/google';
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#111827] px-4 py-8">
      <div className="w-full max-w-sm rounded-2xl border border-gray-700 bg-[#1f2937] p-6 sm:p-8">
        <div className="mb-6">
          <h2 className="text-2xl font-extrabold text-gray-50">TTS<span className="text-amber-500">-Live</span> Studio</h2>
          <p className="mt-1 text-sm text-gray-400">Masuk ke ruang kontrol game interaktif</p>
        </div>
        {error && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        )}
        <button
          onClick={handleGoogleLogin}
          disabled={loading}
          className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl bg-amber-500 px-4 py-3 font-bold text-gray-900 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Mengarahkan ke Google...
            </span>
          ) : (
            <>
              <svg className="w-5 h-5" viewBox="0 0 48 48">
                <path fill="#4285F4" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                <path fill="#34A853" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                <path fill="#EA4335" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              </svg>
              Masuk dengan Google
              Masuk dengan Google
            </>
          )}
        </button>
        <p className="mt-4 text-center text-xs text-gray-400">
          Login hanya dengan akun Google. Akun baru otomatis dibuat.
        </p>
      </div>
    </div>
  );
}

function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [tiktokUsername, setTiktokUsername] = useState('');
  const [activeGame, setActiveGame] = useState('tts');
  const [randomGames, setRandomGames] = useState(['tts', 'susun-kata-acak', 'family100', 'cari-kata', 'sambung-kata', 'tts-tema', 'susun-kalimat']);
  const [avatarType, setAvatarType] = useState('emoji');
  const [isConnected, setIsConnected] = useState(false);
  const [youtubeTarget, setYoutubeTarget] = useState(() => {
    try { return localStorage.getItem('youtubeTarget') || ''; } catch (e) { return ''; }
  });
  const [isYoutubeConnected, setIsYoutubeConnected] = useState(false);
  const [activeSoal, setActiveSoal] = useState(null);
  const [gameStats, setGameStats] = useState({});
  const [statusMsg, setStatusMsg] = useState({ text: '', type: '' });
  const [testUsername, setTestUsername] = useState('');
  const [testComment, setTestComment] = useState('');
  const [testHistory, setTestHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAnswers, setShowAnswers] = useState(false);
  const [answers, setAnswers] = useState(null);
  const [answersError, setAnswersError] = useState('');
  const [botSettings, setBotSettings] = useState({
    enabled: true, answerAfterSec: 10, cooldownSec: 10, maxPerRound: 0,
    antiStuckMode: 'off', antiStuckSec: 60, names: ''
  });
  const [botSaving, setBotSaving] = useState(false);
  const [avatarSettings, setAvatarSettings] = useState({ enabled: true });
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [giftMappings, setGiftMappings] = useState([]);
  const [giftLoading, setGiftLoading] = useState(true);
  const [giftSaving, setGiftSaving] = useState(false);
  const [giftForm, setGiftForm] = useState({ giftName: '', action: 'bonus_score', value: 10 });

  const allGames = [
    { id: 'game-random', label: 'Game Random' },
    { id: 'family100', label: 'Family 100' },
    { id: 'cari-kata', label: 'Cari Kata' },
    { id: 'tts', label: 'Teka Teki Silang' },
    { id: 'tts-tema', label: 'TTS Tema' },
    { id: 'sambung-kata', label: 'Sambung Kata' },
    { id: 'susun-kalimat', label: 'Susun Kalimat' },
    { id: 'hitung-cepat', label: 'Hitung Cepat' },
    { id: 'tebak-bendera', label: 'Tebak Bendera' },
    { id: 'susun-kata-acak', label: 'Susun Kata Acak' },
    { id: 'huruf-hilang', label: 'Huruf Hilang' },
    { id: 'sinonim-dan-bahasa-daerah', label: 'Sinonim dan Bahasa Daerah' },
    { id: 'lengkapi-kalimat', label: 'Lengkapi Kalimat' },
    { id: 'spam-tap', label: 'Spam Tap Battle' },
    { id: 'memory-card', label: 'Memory Card' },
    { id: 'labirin', label: 'Labirin' },
    { id: 'ular-tangga', label: 'Ular Tangga' },
    { id: 'arena-blade', label: 'Arena Blade Matematika' },
  ];
  const andalanIds = ['family100', 'cari-kata', 'tts', 'tts-tema', 'sambung-kata', 'susun-kalimat', 'hitung-cepat', 'tebak-bendera'];
  const tanpaBankIds = ['hitung-cepat', 'tebak-bendera', 'spam-tap', 'memory-card', 'labirin', 'ular-tangga', 'arena-blade'];
  const satuanStok = {
    'family100': 'kategori', 'cari-kata': 'kategori', 'tts': 'papan', 'tts-tema': 'kategori',
    'susun-kata-acak': 'kata', 'huruf-hilang': 'kata', 'sambung-kata': 'roda huruf',
    'susun-kalimat': 'kalimat', 'lengkapi-kalimat': 'soal', 'sinonim-dan-bahasa-daerah': 'soal',
  };
  const giftActions = [
    { value: 'bonus_score', label: 'Bonus poin' },
    { value: 'reveal_answer', label: 'Buka satu jawaban' },
    { value: 'next_question', label: 'Soal berikutnya' },
    { value: 'skip_round', label: 'Skip ronde' },
  ];
  const giftActionLabel = (action, value) => {
    const found = giftActions.find(a => a.value === action);
    const label = found ? found.label : action;
    return action === 'bonus_score' ? `${label} +${Number(value) || 0}` : label;
  };
  // Jumlah koin perkiraan katalog TikTok, bisa berubah menurut wilayah.
  const giftSuggestions = [
    { name: 'Rose', coins: 1 }, { name: 'TikTok', coins: 1 }, { name: 'GG', coins: 1 },
    { name: 'Ice Cream Cone', coins: 1 }, { name: 'Finger Heart', coins: 5 },
    { name: 'Perfume', coins: 20 }, { name: 'Doughnut', coins: 30 }, { name: 'Cap', coins: 99 },
    { name: 'Money Gun', coins: 500 }, { name: 'Galaxy', coins: 1000 },
    { name: 'Sports Car', coins: 7000 }, { name: 'Yacht', coins: 7499 },
    { name: 'Lion', coins: 29999 }, { name: 'Universe', coins: 44999 }
  ];
  const statusGame = (game) => {
    if (tanpaBankIds.includes(game.id)) return { teks: 'Siap', kosong: false };
    const stats = gameStats[game.id];
    if (!stats) return { teks: 'Siap', kosong: false };
    const total = stats.total || 0;
    if (total <= 0) return { teks: 'Belum ada stok', kosong: true };
    return { teks: `Siap • ${total} ${satuanStok[game.id] || 'stok'}`, kosong: false };
  };
  const refreshActiveSoal = async (username) => {
    if (!username) return;
    try {
      const res = await axios.get(`/api/sys/game-state/${username}`);
      setActiveSoal(res.data.state && res.data.state.actualGame ? res.data.state.actualGame : null);
      if (res.data.stats) setGameStats(res.data.stats);
    } catch (err) {
      setActiveSoal(null);
    }
  };

  const fetchAnswers = async () => {
    try {
      const res = await axios.get('/api/sys/game/answers');
      setAnswers(res.data);
      setAnswersError('');
    } catch (err) {
      setAnswers(null);
      setAnswersError(err.response?.data?.error || 'Gagal memuat jawaban');
    }
  };

  useEffect(() => {
    if (!showAnswers) return;
    fetchAnswers();
    const t = setInterval(fetchAnswers, 4000);
    return () => clearInterval(t);
  }, [showAnswers]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await axios.get('/api/sys/me');
        setUser(res.data.user);
        setTiktokUsername(res.data.user.tiktokUsername || '');
        setActiveGame(res.data.user.activeGame || 'tts');
        setRandomGames(res.data.user.randomGames || ['tts', 'susun-kata-acak', 'family100', 'cari-kata', 'sambung-kata', 'tts-tema', 'susun-kalimat']);
        setAvatarType(res.data.user.avatarType || 'emoji');
        if (res.data.user.botSettings) {
          setBotSettings(prev => ({ ...prev, ...res.data.user.botSettings }));
        }
        if (res.data.user.avatarSettings) {
          setAvatarSettings(prev => ({ ...prev, ...res.data.user.avatarSettings }));
        }
        setIsConnected(res.data.isConnected);
        setIsYoutubeConnected(!!res.data.isYoutubeConnected);
        refreshActiveSoal(res.data.user.username);
        fetchGiftMappings();
      } catch (err) {
        navigate('/login');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [navigate]);

  const saveSettings = async () => {
    try {
      await axios.post('/api/sys/settings', { tiktokUsername, activeGame, randomGames, avatarType });
      setStatusMsg({ text: 'Pengaturan berhasil disimpan!', type: 'success' });
      await axios.post('/api/sys/overlay/reload');
      if (user) await refreshActiveSoal(user.username);
      setTimeout(() => setStatusMsg({text:'', type:''}), 3000);
    } catch (err) {
      setStatusMsg({ text: 'Gagal menyimpan', type: 'error' });
    }
  };

  const saveBotSettings = async () => {
    setBotSaving(true);
    try {
      const res = await axios.post('/api/sys/bot-settings', {
        ...botSettings,
        answerAfterSec: Number(botSettings.answerAfterSec),
        cooldownSec: Number(botSettings.cooldownSec),
        maxPerRound: Number(botSettings.maxPerRound),
        antiStuckSec: Number(botSettings.antiStuckSec)
      });
      setBotSettings(res.data.botSettings);
      setStatusMsg({ text: 'Pengaturan bot disimpan, langsung berlaku.', type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 3000);
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal menyimpan pengaturan bot', type: 'error' });
    } finally {
      setBotSaving(false);
    }
  };

  // Sakelar avatar penonton: langsung disimpan dan langsung berlaku
  // ke overlay yang sedang live, tanpa tombol simpan terpisah.
  const toggleAvatarSettings = async (enabled) => {
    setAvatarSettings({ enabled });
    setAvatarSaving(true);
    try {
      const res = await axios.post('/api/sys/avatar-settings', { enabled });
      setAvatarSettings(res.data.avatarSettings);
      setStatusMsg({ text: enabled ? 'Avatar penonton ditampilkan.' : 'Avatar penonton disembunyikan, game dan skor tetap jalan.', type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 3000);
    } catch (err) {
      setAvatarSettings({ enabled: !enabled });
      setStatusMsg({ text: err.response?.data?.error || 'Gagal menyimpan pengaturan avatar', type: 'error' });
    } finally {
      setAvatarSaving(false);
    }
  };

  const fetchGiftMappings = async () => {
    try {
      const res = await axios.get('/api/gift-mappings');
      setGiftMappings(res.data.mappings || []);
    } catch (err) {
      setGiftMappings([]);
    } finally {
      setGiftLoading(false);
    }
  };

  const addGiftMapping = async () => {
    const giftName = giftForm.giftName.trim();
    if (!giftName) {
      setStatusMsg({ text: 'Isi nama gift dulu, atau pilih dari saran.', type: 'error' });
      return;
    }
    setGiftSaving(true);
    try {
      await axios.post('/api/gift-mappings', {
        giftName,
        action: giftForm.action,
        value: giftForm.action === 'bonus_score' ? Math.max(1, Number(giftForm.value) || 1) : 0,
        enabled: true
      });
      setGiftForm(prev => ({ ...prev, giftName: '' }));
      await fetchGiftMappings();
      setStatusMsg({ text: `Gift "${giftName}" sekarang memicu: ${giftActionLabel(giftForm.action, giftForm.value)}.`, type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 3000);
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal menyimpan gift trigger', type: 'error' });
    } finally {
      setGiftSaving(false);
    }
  };

  const toggleGiftMapping = async (mapping) => {
    try {
      const res = await axios.patch(`/api/gift-mappings/${mapping._id}`, { enabled: !mapping.enabled });
      setGiftMappings(prev => prev.map(m => (m._id === mapping._id ? res.data.mapping : m)));
      setStatusMsg({ text: `Gift "${mapping.giftName}" ${res.data.mapping.enabled ? 'diaktifkan' : 'dimatikan'}.`, type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 3000);
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal mengubah gift trigger', type: 'error' });
    }
  };

  const deleteGiftMapping = async (mapping) => {
    if (!window.confirm(`Hapus aturan gift "${mapping.giftName}"?`)) return;
    try {
      await axios.delete(`/api/gift-mappings/${mapping._id}`);
      setGiftMappings(prev => prev.filter(m => m._id !== mapping._id));
      setStatusMsg({ text: `Aturan gift "${mapping.giftName}" dihapus.`, type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 3000);
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal menghapus gift trigger', type: 'error' });
    }
  };

  const toggleConnection = async () => {
    setStatusMsg({ text: 'Memproses...', type: 'info' });
    try {
      const action = isConnected ? 'stop' : 'start';
      const res = await axios.post('/api/sys/tiktok/toggle', { action, tiktokUsername });
      setIsConnected(res.data.isConnected);
      if (typeof res.data.isYoutubeConnected === 'boolean') setIsYoutubeConnected(res.data.isYoutubeConnected);
      setStatusMsg({ text: res.data.message, type: 'success' });
      if (user) await refreshActiveSoal(user.username);
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal tersambung', type: 'error' });
    }
  };

  const toggleYoutube = async () => {
    setStatusMsg({ text: 'Menyambung ke YouTube...', type: 'info' });
    try {
      const action = isYoutubeConnected ? 'stop' : 'start';
      const res = await axios.post('/api/sys/youtube/toggle', { action, youtubeTarget });
      setIsYoutubeConnected(res.data.isYoutubeConnected);
      if (typeof res.data.isConnected === 'boolean') setIsConnected(res.data.isConnected);
      if (res.data.isYoutubeConnected) {
        try { localStorage.setItem('youtubeTarget', youtubeTarget); } catch (e) { /* abaikan */ }
      }
      setStatusMsg({ text: res.data.message, type: 'success' });
      if (user) await refreshActiveSoal(user.username);
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal tersambung ke YouTube', type: 'error' });
    }
  };

  const resetLeaderboard = async () => {
    if (!window.confirm('Yakin ingin mereset skor semua pemain jadi 0?')) return;
    setStatusMsg({ text: 'Mereset leaderboard...', type: 'info' });
    try {
      await axios.post('/api/sys/game/reset-leaderboard');
      setStatusMsg({ text: 'Leaderboard berhasil direset!', type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 2000);
    } catch (err) {
      setStatusMsg({ text: 'Gagal mereset leaderboard', type: 'error' });
    }
  };

  const resetRekorMenang = async () => {
    if (!window.confirm('Yakin ingin mereset Rekor Menang Arena Blade (panel kanan atas arena) jadi kosong? Ini beda dari Reset Skor poin. Data lama di-backup server sebelum dikosongkan.')) return;
    setStatusMsg({ text: 'Mereset rekor menang...', type: 'info' });
    try {
      await axios.post('/api/sys/game/reset-rekor-menang');
      setStatusMsg({ text: 'Rekor menang berhasil direset!', type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 2000);
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal mereset rekor menang', type: 'error' });
    }
  };

  const skipRound = async () => {
    setStatusMsg({ text: 'Memuat soal baru...', type: 'info' });
    try {
      await axios.post('/api/sys/game/skip');
      setStatusMsg({ text: 'Soal baru dimuat!', type: 'success' });
      setTimeout(() => setStatusMsg({text:'', type:''}), 2000);
    } catch (err) {
      setStatusMsg({ text: 'Gagal memuat soal baru', type: 'error' });
    }
  };

  const sendTestComment = async (e) => {
    e.preventDefault();
    if (!testComment.trim()) return;
    try {
      await axios.post('/api/sys/game/test-comment', { comment: testComment });
      setTestHistory(prev => [{ text: testComment.trim(), sent: true, time: new Date().toLocaleTimeString() }, ...prev].slice(0, 5));
      setTestComment('');
    } catch (err) {
      setStatusMsg({ text: 'Gagal kirim test comment', type: 'error' });
    }
  };

  const testConnectStreamer = async () => {
    if (!testUsername.trim()) return;
    setStatusMsg({ text: `Menghubungi live @${testUsername.trim()}...`, type: 'info' });
    try {
      const res = await axios.post('/api/sys/tiktok/test-connect', { tiktokUsername: testUsername.trim() });
      setStatusMsg({ text: res.data.message, type: 'success' });
      setIsConnected(true);
      setTiktokUsername(testUsername.trim());
      await axios.post('/api/sys/settings', { tiktokUsername: testUsername.trim(), activeGame, randomGames, avatarType });
      setTestHistory(prev => [{ text: `@${testUsername.trim()} - connected!`, sent: false, time: new Date().toLocaleTimeString() }, ...prev].slice(0, 5));
    } catch (err) {
      setStatusMsg({ text: err.response?.data?.error || 'Gagal menyambung ke streamer', type: 'error' });
    }
  };

  const toggleRandomGame = (gameId) => {
    setRandomGames(prev => {
      if (prev.includes(gameId)) {
        if (prev.length <= 1) return prev;
        return prev.filter(g => g !== gameId);
      }
      return [...prev, gameId];
    });
  };


  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#111827]">
        <div className="text-center">
          <div className="mb-4 inline-block h-12 w-12 animate-spin rounded-full border-4 border-gray-700 border-t-amber-500"></div>
          <p className="text-gray-300">Memuat dashboard...</p>
        </div>
      </div>
    );
  }

  const paket = user?.plan || user?.package || user?.subscriptionPlan || null;
  const statusLive = isConnected && isYoutubeConnected
    ? 'Multi stream: TikTok + YouTube'
    : isConnected ? 'Tersambung TikTok'
    : isYoutubeConnected ? 'Tersambung YouTube'
    : 'Belum tersambung';
  const gameAktifLabel = allGames.find(g => g.id === (activeSoal || activeGame))?.label || activeSoal || activeGame;

  const kartuGame = (game) => {
    const status = statusGame(game);
    const aktif = activeGame === game.id;
    return (
      <label
        key={game.id}
        className={`relative block min-h-[64px] cursor-pointer rounded-xl border p-3 transition sm:p-4 ${
          aktif
            ? 'border-amber-500 bg-[#292524]'
            : 'border-gray-700 bg-[#1f2937] hover:border-gray-500'
        } ${status.kosong && !aktif ? 'opacity-50' : ''}`}
      >
        <input
          type="radio"
          name="game"
          checked={activeGame === game.id}
          onChange={() => setActiveGame(game.id)}
          className="hidden"
        />
        <span className="block pr-6 text-sm font-bold text-gray-50">{game.label}</span>
        <span className={`mt-1 block text-xs ${status.kosong ? 'text-red-400' : 'text-emerald-400'}`}>{status.teks}</span>
        {aktif && (
          <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-gray-900">✓</span>
        )}
      </label>
    );
  };

  return (
    <div
      className="min-h-screen overflow-x-hidden bg-[#111827] text-gray-50"
    >
      <nav className="border-b border-gray-700 bg-[#111827]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-xl font-extrabold sm:text-2xl">TTS<span className="text-amber-500">-Live</span> Studio</h1>
            <p className="text-xs text-gray-400">Ruang kontrol streamer</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-gray-700 bg-[#1f2937] px-3 py-1.5 text-xs">
              <span className={`h-2 w-2 rounded-full ${(isConnected || isYoutubeConnected) ? 'bg-emerald-400' : 'bg-gray-500'}`}></span>
              {statusLive}
            </span>
            {paket && (
              <span className="rounded-full border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-400">Paket {paket}</span>
            )}
            <span className="rounded-full border border-gray-700 bg-[#1f2937] px-3 py-1.5 text-xs text-gray-300">
              Halo, <strong className="text-gray-50">{user?.username}</strong>
            </span>
            <button
              onClick={() => { localStorage.clear(); navigate('/login'); }}
              className="min-h-[36px] rounded-xl border border-gray-700 bg-[#1f2937] px-3 py-1.5 text-xs font-medium text-gray-200 transition hover:border-red-400 hover:text-red-300"
            >
              Logout
            </button>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
        {statusMsg.text && (
          <div className={`mb-5 rounded-xl border p-4 font-medium ${
            statusMsg.type === 'error'
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : statusMsg.type === 'info'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}>
            {statusMsg.text}
          </div>
        )}

        {/* Kartu status */}
        <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-gray-700 bg-[#1f2937] p-4">
            <span className="block text-xs text-gray-400">Status live</span>
            <strong className="mt-1 block text-base">{statusLive}</strong>
          </div>
          <div className="rounded-xl border border-gray-700 bg-[#1f2937] p-4">
            <span className="block text-xs text-gray-400">Game aktif</span>
            <strong className="mt-1 block text-base">{gameAktifLabel}</strong>
          </div>
          <div className="rounded-xl border border-gray-700 bg-[#1f2937] p-4">
            <span className="block text-xs text-gray-400">Mode</span>
            <strong className="mt-1 block text-base">{activeGame === 'game-random' ? 'Rotasi random' : 'Satu game'}</strong>
          </div>
          <div className="rounded-xl border border-gray-700 bg-[#1f2937] p-4">
            <span className="block text-xs text-gray-400">Soal aktif</span>
            <strong className="mt-1 block text-base">{activeSoal ? 'Sudah ada' : 'Belum ada'}</strong>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Kolom kiri: koneksi & test */}
          <div className="space-y-6 lg:col-span-1">
            <section className="rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">Koneksi TikTok</h2>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${isConnected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-gray-700/60 text-gray-400'}`}>
                  <span className={`h-2 w-2 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-gray-500'}`}></span>
                  {isConnected ? 'Tersambung' : 'Belum tersambung'}
                </span>
              </div>
              <label className="mb-2 block text-sm font-medium text-gray-300">Username TikTok Target</label>
              <input
                type="text"
                value={tiktokUsername}
                onChange={e => setTiktokUsername(e.target.value)}
                className="mb-4 min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 placeholder-gray-500 focus:border-amber-500 focus:outline-none"
                placeholder="@username_tiktok"
              />
              <label className="mb-2 block text-sm font-medium text-gray-300">Tampilan Avatar</label>
              <div className="mb-4 flex gap-3">
                <label className={`flex min-h-[48px] flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 py-2.5 text-sm font-medium transition ${avatarType === 'emoji' ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-gray-600 text-gray-300 hover:border-gray-400'}`}>
                  <input type="radio" name="avatarType" value="emoji" checked={avatarType === 'emoji'} onChange={() => setAvatarType('emoji')} className="hidden" />
                  Emoji
                </label>
                <label className={`flex min-h-[48px] flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 py-2.5 text-sm font-medium transition ${avatarType === 'tiktok' ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-gray-600 text-gray-300 hover:border-gray-400'}`}>
                  <input type="radio" name="avatarType" value="tiktok" checked={avatarType === 'tiktok'} onChange={() => setAvatarType('tiktok')} className="hidden" />
                  Profil TT
                </label>
              </div>
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-gray-700 bg-[#111827] p-3">
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-gray-200">Avatar penonton</span>
                  <span className="block text-xs text-gray-400">Matikan kalau layar glitch saat avatar tampil. Game dan skor tetap jalan.</span>
                </div>
                <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm text-gray-300">
                  <span>{avatarSettings.enabled ? 'Aktif' : 'Nonaktif'}</span>
                  <input
                    type="checkbox"
                    checked={avatarSettings.enabled}
                    disabled={avatarSaving}
                    onChange={e => toggleAvatarSettings(e.target.checked)}
                    className="h-5 w-5 accent-amber-500 disabled:opacity-50"
                  />
                </label>
              </div>
              <div className="mb-3 flex gap-2">
                <button onClick={saveSettings} className="min-h-[48px] rounded-xl border border-gray-600 px-4 py-2.5 text-sm font-medium text-gray-100 transition hover:border-amber-500 hover:text-amber-300">
                  Simpan
                </button>
                <button
                  onClick={toggleConnection}
                  className={`min-h-[48px] flex-1 rounded-xl py-2.5 font-bold transition ${isConnected ? 'bg-red-600 text-white hover:bg-red-500' : 'bg-amber-500 text-gray-900 hover:bg-amber-400'}`}
                >
                  {isConnected ? 'Putus TikTok' : 'Sambungkan TikTok'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={skipRound} className="min-h-[48px] rounded-xl border border-gray-600 px-3 py-2.5 text-sm font-medium text-gray-100 transition hover:border-amber-500 hover:text-amber-300">
                  Skip Soal
                </button>
                <button onClick={resetLeaderboard} className="min-h-[48px] rounded-xl border border-gray-600 px-3 py-2.5 text-sm font-medium text-gray-100 transition hover:border-red-400 hover:text-red-300">
                  Reset Skor
                </button>
                <button onClick={resetRekorMenang} title="Kosongkan panel Rekor Menang Arena Blade (bukan skor poin)" className="col-span-2 min-h-[48px] rounded-xl border border-amber-600/60 px-3 py-2.5 text-sm font-medium text-amber-200 transition hover:border-red-400 hover:text-red-300">
                  👑 Reset Rekor Menang
                </button>
              </div>
              <p className="mt-2 text-xs text-gray-400">Reset Skor mengosongkan poin pemain. Reset Rekor Menang mengosongkan panel juara ronde Arena Blade; data lama di-backup server dulu.</p>
            </section>

            <section className="rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">Koneksi YouTube</h2>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${isYoutubeConnected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-gray-700/60 text-gray-400'}`}>
                  <span className={`h-2 w-2 rounded-full ${isYoutubeConnected ? 'bg-emerald-400' : 'bg-gray-500'}`}></span>
                  {isYoutubeConnected ? 'Tersambung' : 'Belum tersambung'}
                </span>
              </div>
              <label className="mb-2 block text-sm font-medium text-gray-300">Link Live / @handle YouTube</label>
              <input
                type="text"
                value={youtubeTarget}
                onChange={e => setYoutubeTarget(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 placeholder-gray-500 focus:border-amber-500 focus:outline-none"
                placeholder="https://youtube.com/live/... atau @channel"
              />
              <p className="mb-4 mt-2 text-xs text-gray-400">Live harus sudah berjalan. TikTok dan YouTube bisa tersambung barengan (multi stream); memutus salah satu tidak memutus yang lain.</p>
              <button
                onClick={toggleYoutube}
                className={`min-h-[48px] w-full rounded-xl py-2.5 font-bold transition ${isYoutubeConnected ? 'bg-red-600 text-white hover:bg-red-500' : 'bg-amber-500 text-gray-900 hover:bg-amber-400'}`}
              >
                {isYoutubeConnected ? 'Putus YouTube' : 'Sambungkan YouTube'}
              </button>
            </section>


            <section className="rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 className="text-base font-bold">Pengaturan Bot</h2>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-300">
                  <span>{botSettings.enabled ? 'Aktif' : 'Nonaktif'}</span>
                  <input
                    type="checkbox"
                    checked={botSettings.enabled}
                    onChange={e => setBotSettings(prev => ({ ...prev, enabled: e.target.checked }))}
                    className="h-5 w-5 accent-amber-500"
                  />
                </label>
              </div>
              <p className="mb-4 text-xs text-gray-400">Bot ikut menjawab kalau penonton buntu, supaya game tidak macet di pertanyaan sulit.</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-300">Bot menjawab setelah (detik)</label>
                  <input type="number" min="5" max="120" value={botSettings.answerAfterSec}
                    onChange={e => setBotSettings(prev => ({ ...prev, answerAfterSec: e.target.value }))}
                    className="min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 focus:border-amber-500 focus:outline-none" />
                  <p className="mt-1 text-xs text-gray-500">Tanpa jawaban benar, 5-120</p>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-300">Jeda antar jawaban bot (detik)</label>
                  <input type="number" min="0" max="120" value={botSettings.cooldownSec}
                    onChange={e => setBotSettings(prev => ({ ...prev, cooldownSec: e.target.value }))}
                    className="min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 focus:border-amber-500 focus:outline-none" />
                  <p className="mt-1 text-xs text-gray-500">Biar bot tidak memborong</p>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-300">Maksimal jawaban bot per ronde</label>
                  <input type="number" min="0" max="50" value={botSettings.maxPerRound}
                    onChange={e => setBotSettings(prev => ({ ...prev, maxPerRound: e.target.value }))}
                    className="min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 focus:border-amber-500 focus:outline-none" />
                  <p className="mt-1 text-xs text-gray-500">0 = tanpa batas</p>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-300">Anti-macet setelah (detik)</label>
                  <input type="number" min="15" max="600" value={botSettings.antiStuckSec}
                    onChange={e => setBotSettings(prev => ({ ...prev, antiStuckSec: e.target.value }))}
                    className="min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 focus:border-amber-500 focus:outline-none" />
                  <p className="mt-1 text-xs text-gray-500">Tanpa kemajuan sama sekali</p>
                </div>
              </div>
              <label className="mb-2 mt-4 block text-sm font-medium text-gray-300">Kalau macet, bot</label>
              <div className="mb-4 grid grid-cols-3 gap-2">
                {[['off', 'Diam saja'], ['reveal', 'Buka jawaban'], ['skip', 'Skip soal']].map(([value, label]) => (
                  <label key={value} className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border px-2 py-2.5 text-center text-sm font-medium transition ${botSettings.antiStuckMode === value ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-gray-600 text-gray-300 hover:border-gray-400'}`}>
                    <input type="radio" name="antiStuckMode" value={value} checked={botSettings.antiStuckMode === value}
                      onChange={() => setBotSettings(prev => ({ ...prev, antiStuckMode: value }))} className="hidden" />
                    {label}
                  </label>
                ))}
              </div>
              <label className="mb-2 block text-sm font-medium text-gray-300">Nama bot</label>
              <input type="text" value={botSettings.names}
                onChange={e => setBotSettings(prev => ({ ...prev, names: e.target.value }))}
                className="mb-1 min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 placeholder-gray-500 focus:border-amber-500 focus:outline-none"
                placeholder="Nindy, Rara, Sinta" />
              <p className="mb-4 text-xs text-gray-500">Pisahkan dengan koma. Kosongkan untuk nama bawaan.</p>
              <button onClick={saveBotSettings} disabled={botSaving}
                className="min-h-[48px] w-full rounded-xl bg-amber-500 py-2.5 font-bold text-gray-900 transition hover:bg-amber-400 disabled:opacity-50">
                {botSaving ? 'Menyimpan...' : 'Simpan Pengaturan Bot'}
              </button>
            </section>

            <section className="rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
              <h2 className="text-base font-bold">Gift Trigger</h2>
              <p className="mb-4 mt-1 text-xs text-gray-400">Atur gift TikTok apa yang memicu aksi di game. Nama gift tidak peka huruf besar-kecil.</p>

              <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                Aturan bawaan tanpa pengaturan: gift senilai <strong>1.000 koin atau lebih</strong> langsung memuat soal berikutnya.
              </div>

              {giftLoading ? (
                <p className="mb-4 text-sm text-gray-400">Memuat aturan gift...</p>
              ) : giftMappings.length === 0 ? (
                <p className="mb-4 text-sm text-gray-400">Belum ada aturan gift. Tambahkan di bawah ini.</p>
              ) : (
                <ul className="mb-4 space-y-2">
                  {giftMappings.map(mapping => (
                    <li key={mapping._id} className={`flex items-center gap-3 rounded-xl border border-gray-700 bg-[#111827] p-3 ${mapping.enabled ? '' : 'opacity-50'}`}>
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold capitalize">{mapping.giftName}</span>
                        <span className="block text-xs text-gray-400">{giftActionLabel(mapping.action, mapping.value)}</span>
                      </div>
                      <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-gray-300">
                        <span>{mapping.enabled ? 'Aktif' : 'Mati'}</span>
                        <input type="checkbox" checked={!!mapping.enabled} onChange={() => toggleGiftMapping(mapping)} className="h-5 w-5 accent-amber-500" />
                      </label>
                      <button onClick={() => deleteGiftMapping(mapping)}
                        className="min-h-[44px] shrink-0 rounded-xl border border-gray-600 px-3 py-2 text-xs font-medium text-gray-100 transition hover:border-red-400 hover:text-red-300">
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <label className="mb-2 block text-sm font-medium text-gray-300">Tambah aturan gift</label>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {giftSuggestions.map(({ name, coins }) => (
                  <button key={name} onClick={() => setGiftForm(prev => ({ ...prev, giftName: name }))}
                    className={`min-h-[36px] rounded-full border px-3 py-1.5 text-xs font-medium transition ${giftForm.giftName === name ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-gray-600 text-gray-300 hover:border-gray-400'}`}>
                    {name} <span className="text-amber-400">• {coins.toLocaleString('id-ID')} koin</span>
                  </button>
                ))}
              </div>
              <input type="text" value={giftForm.giftName} maxLength={60}
                onChange={e => setGiftForm(prev => ({ ...prev, giftName: e.target.value }))}
                className="mb-3 min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 placeholder-gray-500 focus:border-amber-500 focus:outline-none"
                placeholder="Nama gift, mis. Rose" />
              <div className="mb-3 grid grid-cols-2 gap-2">
                {giftActions.map(({ value, label }) => (
                  <label key={value} className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border px-2 py-2.5 text-center text-sm font-medium transition ${giftForm.action === value ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-gray-600 text-gray-300 hover:border-gray-400'}`}>
                    <input type="radio" name="giftAction" value={value} checked={giftForm.action === value}
                      onChange={() => setGiftForm(prev => ({ ...prev, action: value }))} className="hidden" />
                    {label}
                  </label>
                ))}
              </div>
              {giftForm.action === 'bonus_score' && (
                <div className="mb-3">
                  <label className="mb-2 block text-sm font-medium text-gray-300">Bonus poin</label>
                  <input type="number" min="1" max="10000" value={giftForm.value}
                    onChange={e => setGiftForm(prev => ({ ...prev, value: e.target.value }))}
                    className="min-h-[48px] w-full rounded-xl border border-gray-600 bg-[#111827] px-4 py-3 text-gray-50 focus:border-amber-500 focus:outline-none" />
                </div>
              )}
              <button onClick={addGiftMapping} disabled={giftSaving}
                className="min-h-[48px] w-full rounded-xl bg-amber-500 py-2.5 font-bold text-gray-900 transition hover:bg-amber-400 disabled:opacity-50">
                {giftSaving ? 'Menyimpan...' : 'Tambah Gift Trigger'}
              </button>
              <p className="mt-2 text-xs text-gray-500">Menambah gift yang sudah ada akan memperbarui aksinya. Jumlah aturan mengikuti batas paket.</p>
            </section>

            <section className="rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
              <h2 className="mb-4 text-base font-bold">Test &amp; Debug</h2>
              <label className="mb-2 block text-sm font-medium text-gray-300">Test Koneksi ke Live:</label>
              <div className="mb-4 flex gap-2">
                <input
                  type="text"
                  value={testUsername}
                  onChange={e => setTestUsername(e.target.value)}
                  className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-gray-600 bg-[#111827] px-4 py-2.5 text-sm text-gray-50 placeholder-gray-500 focus:border-amber-500 focus:outline-none"
                  placeholder="username"
                />
                <button onClick={testConnectStreamer} className="min-h-[48px] shrink-0 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-gray-900 transition hover:bg-amber-400">
                  Sambung
                </button>
              </div>
              <label className="mb-2 block text-sm font-medium text-gray-300">Kirim Test Comment:</label>
              <form onSubmit={sendTestComment} className="flex gap-2">
                <input
                  type="text"
                  value={testComment}
                  onChange={e => setTestComment(e.target.value)}
                  className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-gray-600 bg-[#111827] px-4 py-2.5 text-sm text-gray-50 placeholder-gray-500 focus:border-amber-500 focus:outline-none"
                  placeholder="Ketik jawaban..."
                />
                <button type="submit" className="min-h-[48px] shrink-0 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-gray-900 transition hover:bg-amber-400">
                  Kirim
                </button>
              </form>
              {testHistory.length > 0 && (
                <div className="mt-4 max-h-32 space-y-1 overflow-y-auto border-t border-gray-700 pt-3">
                  {testHistory.map((h, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg bg-[#111827] px-3 py-2 text-xs text-gray-300">
                      <span className="min-w-0 flex-1 truncate">{h.sent ? '→' : '•'} {h.text}</span>
                      <span className="ml-2 shrink-0 text-gray-500">{h.time}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Kolom kanan: pilih game */}
          <div className="lg:col-span-2">
            <section className="rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
              <h2 className="mb-4 text-base font-bold">Pilih Game Aktif</h2>

              <div className={`mb-5 rounded-xl border px-4 py-3 ${activeSoal ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/40 bg-amber-500/10 text-amber-200'}`}>
                {activeSoal ? (
                  <div>
                    <div className="text-xs font-medium opacity-80">Soal aktif:</div>
                    <div className="font-bold">{allGames.find(g => g.id === activeSoal)?.label || activeSoal}</div>
                  </div>
                ) : (
                  <div>
                    <div className="font-medium">Belum ada soal aktif</div>
                    <div className="text-xs opacity-80">Pilih game lalu klik Simpan</div>
                  </div>
                )}
              </div>

              <label className={`mb-5 block cursor-pointer rounded-xl border p-4 transition ${activeGame === 'game-random' ? 'border-amber-500 bg-amber-500' : 'border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/20'}`}>
                <input
                  type="radio"
                  name="game"
                  checked={activeGame === 'game-random'}
                  onChange={() => setActiveGame('game-random')}
                  className="hidden"
                />
                <span className={`block text-base font-extrabold ${activeGame === 'game-random' ? 'text-gray-900' : 'text-amber-300'}`}>Mulai rotasi random</span>
                <span className={`mt-1 block text-xs ${activeGame === 'game-random' ? 'text-gray-800' : 'text-gray-400'}`}>Game berganti acak dari daftar pilihan di bawah, lalu klik Simpan &amp; Ganti Game.</span>
              </label>

              {activeGame === 'game-random' && (
                <div className="mb-5 rounded-xl border border-gray-700 bg-[#111827] p-4">
                  <p className="mb-3 text-sm font-medium text-gray-200">Pilih game yang akan diacak:</p>
                  <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {allGames.filter(g => g.id !== 'game-random').map(game => (
                      <label
                        key={game.id}
                        className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-xs transition ${randomGames.includes(game.id) ? 'border-amber-500 bg-amber-500/10 text-gray-50' : 'border-gray-700 text-gray-300 hover:border-gray-500'}`}
                      >
                        <input type="checkbox" checked={randomGames.includes(game.id)} onChange={() => toggleRandomGame(game.id)} className="hidden" />
                        <span className="min-w-0 flex-1 truncate">{game.label}</span>
                        {randomGames.includes(game.id) && <span className="font-bold text-amber-400">✓</span>}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <h3 className="mb-2 text-sm font-bold text-amber-400">Game andalan</h3>
              <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {allGames.filter(g => andalanIds.includes(g.id)).map(kartuGame)}
              </div>

              <h3 className="mb-2 text-sm font-bold text-amber-400">Game lainnya</h3>
              <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {allGames.filter(g => g.id !== 'game-random' && !andalanIds.includes(g.id)).map(kartuGame)}
              </div>

              <button onClick={saveSettings} className="min-h-[52px] w-full rounded-xl bg-amber-500 py-3 font-extrabold text-gray-900 transition hover:bg-amber-400">
                Simpan &amp; Ganti Game
              </button>
            </section>
          </div>
        </div>

        {/* Jawaban admin */}
        <section className="mt-6 rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold">Jawaban Soal Aktif (Admin)</h2>
            <button
              onClick={() => setShowAnswers(v => !v)}
              className={`min-h-[44px] rounded-xl border px-4 py-2 text-sm font-medium transition ${showAnswers ? 'border-gray-600 text-gray-200 hover:border-gray-400' : 'border-amber-500/60 text-amber-300 hover:bg-amber-500/10'}`}
            >
              {showAnswers ? 'Sembunyikan' : 'Tampilkan'}
            </button>
          </div>
          {!showAnswers && (
            <p className="rounded-xl border border-gray-700 bg-[#111827] px-4 py-3 text-sm text-gray-400">
              Disembunyikan supaya aman kalau layar dashboard ikut terlihat di stream. Klik Tampilkan kalau game macet atau perlu cek jawaban.
            </p>
          )}
          {showAnswers && (
            <div>
              {answersError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">{answersError}</div>
              )}
              {answers && answers.ok && (
                <div>
                  <div className="mb-4 rounded-xl border border-gray-700 bg-[#111827] px-4 py-3">
                    <div className="font-bold text-gray-50">{allGames.find(g => g.id === answers.gameId)?.label || answers.gameId}</div>
                    {answers.title && <div className="text-sm text-gray-400">{answers.title}</div>}
                  </div>
                  <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                    {answers.items.map((it, i) => (
                      <div key={i} className={`flex items-start gap-3 rounded-xl border p-4 ${it.solved ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-gray-700 bg-[#111827]'}`}>
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1f2937] text-xs font-bold text-gray-100">{i + 1}</div>
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 text-xs font-medium text-gray-400">{it.label}</div>
                          <div className={`break-words text-lg font-bold ${it.solved ? 'text-gray-500 line-through' : 'text-gray-50'}`}>{it.answer}</div>
                          {it.hint && <div className="mt-1 break-words text-xs text-gray-400">{it.hint}</div>}
                        </div>
                        <div className="shrink-0 text-sm font-semibold">{it.solved ? <span className="text-emerald-400">Terjawab</span> : <span className="text-gray-500">Menunggu</span>}</div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 rounded-lg bg-[#111827] px-3 py-2 text-center text-xs text-gray-500">
                    Update otomatis tiap 4 detik • Jawab lewat komentar atau kolom test di atas
                  </p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Link overlay + pratinjau */}
        <section className="mt-6 rounded-2xl border border-gray-700 bg-[#1f2937] p-5">
          <h2 className="text-base font-bold">Overlay</h2>
          <p className="mb-4 text-xs text-gray-400">Pratinjau tampilan yang dilihat penonton. Tombol di bawah membuka overlay layar penuh, ketuk 2x di overlay untuk keluar.</p>
          <button
            type="button"
            onClick={() => { window.location.href = 'https://live.albiontools.fun/overlay/' + user?.username; }}
            className="mb-4 min-h-[52px] w-full rounded-xl bg-amber-500 px-4 py-3 font-bold text-gray-900 transition hover:bg-amber-400"
          >
            Buka Overlay Layar Penuh
          </button>
          <div className="mb-5 overflow-hidden rounded-xl border border-gray-700 bg-black">
            <iframe
              title="Pratinjau overlay"
              src={'https://live.albiontools.fun/overlay/' + user?.username}
              loading="lazy"
              className="aspect-video w-full border-0"
            />
          </div>
          <label className="mb-2 block text-sm font-medium text-gray-300">OBS Browser Source</label>
          <code className="mb-4 block overflow-x-auto whitespace-nowrap rounded-xl border border-gray-700 bg-[#111827] px-4 py-3 font-mono text-sm text-amber-300 select-all">
            https://live.albiontools.fun/overlay/{user?.username}
          </code>
          <label className="mb-2 block text-sm font-medium text-gray-300">Fullscreen PC</label>
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl border border-gray-700 bg-[#111827] px-4 py-3 font-mono text-sm text-amber-300 select-all">
              https://live.albiontools.fun/overlay-shell/{user?.username}
            </code>
            <a
              href={'https://live.albiontools.fun/overlay-shell/' + user?.username}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center rounded-xl bg-amber-500 px-5 py-3 font-bold text-gray-900 transition hover:bg-amber-400"
            >
              Buka
            </a>
          </div>
          <label className="mb-2 mt-5 block text-sm font-medium text-gray-300">Avatar penonton saja (aset terpisah)</label>
          <p className="mb-2 text-xs text-gray-400">Halaman avatar saja dengan latar transparan, buat ditambahkan sebagai layer sendiri di aplikasi live. Tetap tampil walaupun sakelar avatar di overlay kuis dimatikan. Dibuka langsung di browser tampil putih kosong, itu normal: avatar baru muncul saat penonton live berkomentar. Buat melihat contohnya, buka pratinjau.</p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl border border-gray-700 bg-[#111827] px-4 py-3 font-mono text-sm text-amber-300 select-all">
              https://live.albiontools.fun/overlay-avatar/{user?.username}
            </code>
            <button
              type="button"
              onClick={() => { if (navigator.clipboard) navigator.clipboard.writeText('https://live.albiontools.fun/overlay-avatar/' + user?.username); }}
              className="inline-flex min-h-[48px] items-center rounded-xl bg-amber-500 px-5 py-3 font-bold text-gray-900 transition hover:bg-amber-400"
            >
              Salin link
            </button>
            <a
              href={'https://live.albiontools.fun/overlay-avatar/' + user?.username + '?demo=1'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center rounded-xl border border-gray-600 px-5 py-3 font-bold text-gray-100 transition hover:bg-gray-700"
            >
              Buka pratinjau
            </a>
          </div>
          <label className="mb-2 mt-5 block text-sm font-medium text-gray-300">Chat penonton saja (aset terpisah)</label>
          <p className="mb-2 text-xs text-gray-400">Halaman chat saja dengan latar transparan, gaya chat PusLive, buat ditambahkan sebagai layer sendiri di aplikasi live. Dibuka langsung di browser tampil putih kosong, itu normal: komentar baru muncul saat penonton live berkomentar. Buat melihat contohnya, buka pratinjau.</p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl border border-gray-700 bg-[#111827] px-4 py-3 font-mono text-sm text-amber-300 select-all">
              https://live.albiontools.fun/overlay-chat/{user?.username}
            </code>
            <button
              type="button"
              onClick={() => { if (navigator.clipboard) navigator.clipboard.writeText('https://live.albiontools.fun/overlay-chat/' + user?.username); }}
              className="inline-flex min-h-[48px] items-center rounded-xl bg-amber-500 px-5 py-3 font-bold text-gray-900 transition hover:bg-amber-400"
            >
              Salin link
            </button>
            <a
              href={'https://live.albiontools.fun/overlay-chat/' + user?.username + '?demo=1'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center rounded-xl border border-gray-600 px-5 py-3 font-bold text-gray-100 transition hover:bg-gray-700"
            >
              Buka pratinjau
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    </BrowserRouter>
  );
}
