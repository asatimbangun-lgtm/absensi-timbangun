/* =====================================================================
   ABSENSI TIM BANGUN - app.js
   ===================================================================== */

/* ================= KONFIG ================= */
const API_URL = 'https://script.google.com/macros/s/AKfycbyiopiu30K0YvWCoYBwYyb7RuK3F27Tczg9LmWwv9pJu2Q2naywG3t2XCqsM9P7tOMP/exec';

const ACTIONS = {
  login:        'login',
  logout:       'logout',
  me:           'me',
  checkIn:      'checkIn',
  checkOut:     'checkOut',
  today:        'getAttendanceForDate',
  monthly:      'listMyAttendance',
  myBranches:   'listEmployeeBranches',
  allBranches:  'listBranches',
  myPositions:  'listEmployeePositions'
};

/* ================= STATE ================= */
const state = { token: null, user: null };

const camState = {
  stream: null,
  mode: 'CHECK_IN',
  photoBase64: null,
  branchId: null,
  lat: null,
  lng: null,
  branchInfo: null
};

const timers = { clock: null, banner: [] };

/* ================= UTILITAS ================= */
const $ = id => document.getElementById(id);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function pad2(n) { return String(n).padStart(2, '0'); }

function todayStr() {
  const n = new Date();
  return `${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}`;
}

function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.textContent = msg;
  Object.assign(t.style, {
    position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)',
    background: '#0f172a', color: '#fff', padding: '12px 18px', borderRadius: '12px',
    fontSize: '.85rem', zIndex: '2000', boxShadow: '0 8px 24px rgba(0,0,0,.25)',
    maxWidth: '90%', textAlign: 'center'
  });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/* ================= API ================= */
/* Pakai text/plain agar tidak memicu preflight CORS di Apps Script */
async function api(action, payload = {}) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: state.token || '', payload })
    });
  } catch (e) {
    throw new Error('Tidak bisa terhubung ke server. Periksa koneksi internet.');
  }

  let json;
  try { json = await res.json(); }
  catch (e) { throw new Error('Respons server tidak valid.'); }

  if (!json.ok) {
    const err = new Error((json.error && json.error.message) || 'Terjadi kesalahan.');
    err.code = json.error && json.error.code;
    throw err;
  }
  return json.data;
}

/* ================= SCREEN ================= */
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
    s.classList.add('hidden');
  });
  const target = $(id);
  target.classList.remove('hidden');
  target.classList.add('active');
}

/* ================= BANNER ================= */
function startBanner() {
  timers.banner.forEach(t => clearInterval(t));
  timers.banner = [];
  document.querySelectorAll('.banner-track').forEach(track => {
    let idx = 0;
    const timer = setInterval(() => {
      const total = track.children.length;
      if (!total) return;
      idx = (idx + 1) % total;
      track.style.transform = `translateX(-${idx * 100}%)`;
    }, 3000);
    timers.banner.push(timer);
  });
}

/* ================= LOGIN ================= */
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = $('login-username').value.trim();
  const password = $('login-password').value;
  const btn = $('login-btn');

  btn.disabled = true;
  btn.textContent = '⏳ Masuk...';
  $('login-error').classList.add('hidden');

  try {
    const data = await api(ACTIONS.login, { username, password });
    state.token = data.token;
    state.user = data;
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data));
    initHome();
    showScreen('screen-home');
  } catch (err) {
    $('login-error').textContent = err.message || 'Gagal login';
    $('login-error').classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk';
  }
});

/* Toggle tampil/sembunyi password */
(function initPasswordToggle() {
  const btn = $('toggle-pw');
  const input = $('login-password');
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? '🙈' : '👁️';
    btn.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
  });
})();

/* ================= SESI ================= */
function clearSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  state.token = null;
  state.user = null;
  if (timers.clock) clearInterval(timers.clock);
  timers.clock = null;
  closeCamera();
}

async function logout() {
  if (!confirm('Keluar dari aplikasi?')) return;
  try { await api(ACTIONS.logout); } catch (e) { /* abaikan, sesi tetap dibersihkan */ }
  clearSession();
  $('login-password').value = '';
  $('login-error').classList.add('hidden');
  showScreen('screen-login');
}

function isAuthError(e) {
  if (e && e.code === 'AUTH') {
    toast('Sesi berakhir. Silakan login lagi.');
    clearSession();
    showScreen('screen-login');
    return true;
  }
  return false;
}

/* ================= HOME ================= */
function initHome() {
  const u = state.user;
  const badge = $('user-role-badge');
  badge.textContent = u.systemRole || '';
  badge.style.cursor = 'pointer';
  badge.title = 'Klik untuk keluar';
  badge.onclick = logout;

  if (u.systemRole === 'EMPLOYEE') {
    renderKaryawan();
  } else {
    $('dynamic-content').innerHTML = `
      <div class="card" style="text-align:center;padding:24px;">
        <p><strong>Halo, ${esc(u.employeeName)}</strong></p>
        <p style="color:#64748b;font-size:.85rem;margin-top:6px;">
          Dashboard untuk role ${esc(u.systemRole)} sedang dibuat.
        </p>
      </div>`;
  }
}

function renderKaryawan() {
  const u = state.user;
  const now = new Date();
  const hari = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
  const bulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli',
                 'Agustus','September','Oktober','November','Desember'];
  const tglStr = `${hari[now.getDay()]}, ${now.getDate()} ${bulan[now.getMonth()]} ${now.getFullYear()}`;

  $('dynamic-content').innerHTML = `
    <p class="home-date">${tglStr}</p>
    <p class="home-greeting">Halo, <span id="greet-name">${esc(u.employeeName)}</span> <span id="greet-pos"></span></p>
    <div class="home-time" id="home-clock">--:--:--</div>

    <div class="banner-slider" style="margin-bottom:16px;">
      <div class="banner-track">
        <img src="assets/banner1.jpg" class="banner-img" alt="Banner 1" />
        <img src="assets/banner2.jpg" class="banner-img" alt="Banner 2" />
        <img src="assets/banner3.jpg" class="banner-img" alt="Banner 3" />
      </div>
    </div>

    <div class="absensi-strip">
      <div class="absensi-cell">
        <div class="label">Jam Masuk</div>
        <div class="time" id="strip-in">--:--</div>
        <div class="meta" id="strip-in-meta"></div>
      </div>
      <div class="absensi-cell">
        <div class="label">Jam Pulang</div>
        <div class="time" id="strip-out">--:--</div>
        <div class="meta" id="strip-out-meta"></div>
      </div>
    </div>

    <div class="absen-buttons">
      <button class="btn-absen btn-masuk" id="btn-masuk" disabled>
        <span class="ic">📷</span> Absen Masuk
      </button>
      <button class="btn-absen btn-keluar" id="btn-keluar" disabled>
        <span class="ic">📷</span> Absen Pulang
      </button>
    </div>

    <div class="menu-grid">
      <div class="menu-box" id="menu-izin"><div class="ic">📝</div><div class="txt">Izin</div></div>
      <div class="menu-box" id="menu-cuti"><div class="ic">🌴</div><div class="txt">Cuti</div></div>
      <div class="menu-box" id="menu-profil"><div class="ic">👤</div><div class="txt">Profil</div></div>
    </div>

    <p class="section-title">Statistik Bulan Ini</p>
    <div class="stat-grid">
      <div class="stat-card"><div class="num" id="st-masuk">-</div><div class="lbl">Total Masuk</div></div>
      <div class="stat-card"><div class="num" id="st-lembur">-</div><div class="lbl">Lembur (menit)</div></div>
      <div class="stat-card"><div class="num" id="st-telat">-</div><div class="lbl">Telat (menit)</div></div>
      <div class="stat-card"><div class="num" id="st-izin">-</div><div class="lbl">Izin / Cuti</div></div>
    </div>

    <footer class="login-footer">Asa Yantama 2026</footer>
  `;

  $('btn-masuk').addEventListener('click', () => openCamera('CHECK_IN'));
  $('btn-keluar').addEventListener('click', () => openCamera('CHECK_OUT'));
  $('menu-izin').addEventListener('click', () => toast('Menu Izin segera hadir'));
  $('menu-cuti').addEventListener('click', () => toast('Menu Cuti segera hadir'));
  $('menu-profil').addEventListener('click', () => toast('Menu Profil segera hadir'));

  startClock();
  startBanner();
  loadPosition();
  loadTodayAttendance();
  loadMonthlyStats();
}

/* Jam real-time */
function startClock() {
  if (timers.clock) clearInterval(timers.clock);
  const tick = () => {
    const el = $('home-clock');
    if (!el) return;
    const n = new Date();
    el.textContent = [n.getHours(), n.getMinutes(), n.getSeconds()].map(pad2).join(':');
  };
  tick();
  timers.clock = setInterval(tick, 1000);
}

/* Jabatan karyawan */
async function loadPosition() {
  try {
    const res = await api(ACTIONS.myPositions, { employeeId: state.user.employeeId });
    const items = Array.isArray(res) ? res : (res.items || []);
    const el = $('greet-pos');
    if (el && items.length) {
      el.textContent = `(${items[0].positionName || items[0].positionCode})`;
    }
  } catch (e) {
    if (isAuthError(e)) return;
    console.warn('Gagal muat jabatan:', e.message);
  }
}

/* Absensi hari ini */
async function loadTodayAttendance() {
  const btnMasuk = $('btn-masuk');
  const btnKeluar = $('btn-keluar');
  try {
    const data = await api(ACTIONS.today, { employeeId: state.user.employeeId, date: todayStr() });
    const hasIn = !!(data && data.checkInTime);
    const hasOut = !!(data && data.checkOutTime);

    $('strip-in').textContent = hasIn ? data.checkInTime : '--:--';
    $('strip-in-meta').textContent = hasIn ? (data.checkInBranchName || '') : '';
    $('strip-out').textContent = hasOut ? data.checkOutTime : '--:--';
    $('strip-out-meta').textContent =
      hasIn && data.lateMinutes > 0 ? `Telat ${data.lateMinutes} mnt` : '';

    btnMasuk.disabled = hasIn;
    btnKeluar.disabled = !hasIn || hasOut;
  } catch (e) {
    if (isAuthError(e)) return;
    console.warn('Gagal muat absensi hari ini:', e.message);
    btnMasuk.disabled = false;
    btnKeluar.disabled = true;
  }
}

/* Statistik bulan berjalan */
async function loadMonthlyStats() {
  try {
    const data = await api(ACTIONS.monthly, {});
    const items = data.items || [];
    let masuk = 0, lembur = 0, telat = 0;
    items.forEach(r => {
      if (r.checkInTime) masuk++;
      lembur += r.overtimeMinutes || 0;
      telat += r.lateMinutes || 0;
    });
    $('st-masuk').textContent = masuk;
    $('st-lembur').textContent = lembur;
    $('st-telat').textContent = telat;
    $('st-izin').textContent = 0; // diisi setelah modul Izin/Cuti dibuat
  } catch (e) {
    if (isAuthError(e)) return;
    console.warn('Gagal muat statistik:', e.message);
  }
}

/* ================= KAMERA + ABSEN ================= */
async function openCamera(mode) {
  camState.mode = mode;
  camState.photoBase64 = null;
  camState.branchId = null;
  camState.lat = camState.lng = null;
  camState.branchInfo = null;

  if (camState.stream) {
    camState.stream.getTracks().forEach(t => t.stop());
    camState.stream = null;
  }

  $('camera-title').textContent = mode === 'CHECK_IN' ? 'Absen Masuk' : 'Absen Pulang';
  $('camera-modal').classList.remove('hidden');
  $('reason-wrap').classList.add('hidden');
  $('reason-info').textContent = '';
  $('camera-error').classList.add('hidden');
  $('btn-submit-absen').classList.add('hidden');
  $('btn-submit-absen').disabled = false;
  $('btn-submit-absen').textContent = 'Kirim Absen';
  $('btn-shutter').classList.remove('hidden');
  $('absen-reason').value = '';
  $('camera-canvas').classList.add('hidden');
  $('camera-video').classList.remove('hidden');
  $('camera-video').classList.add('mirror');

  const infoEl = $('branch-info');
  infoEl.className = 'branch-info hidden';
  infoEl.textContent = '';

  /* 1. GPS */
  try {
    const pos = await new Promise((res, rej) =>
      navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000 })
    );
    camState.lat = pos.coords.latitude;
    camState.lng = pos.coords.longitude;
  } catch (e) {
    showCamError('Gagal ambil lokasi GPS: ' + e.message + '. Aktifkan izin lokasi di browser.');
    return;
  }

  /* 2. Tentukan proyek */
  try {
    camState.branchId = await pickBranchForAttendance(camState.lat, camState.lng);
  } catch (e) {
    if (isAuthError(e)) return;
    showCamError('Gagal ambil data proyek: ' + e.message);
    return;
  }

  /* 3. Info lokasi */
  const bi = camState.branchInfo;
  if (bi) {
    if (bi.ok) {
      infoEl.textContent = `📍 ${bi.name} (${bi.dist} m dari titik lokasi)`;
      infoEl.className = 'branch-info ok';
    } else {
      infoEl.textContent = `⚠️ Di luar radius. Terdekat: ${bi.name} (${bi.dist} m). Alasan wajib diisi.`;
      infoEl.className = 'branch-info warn';
    }
  }

  /* 4. Kamera: depan dulu, fallback belakang */
  try {
    camState.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user' }, audio: false
    });
  } catch (e1) {
    try {
      camState.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }, audio: false
      });
      $('camera-video').classList.remove('mirror');
    } catch (e2) {
      showCamError('Tidak bisa mengakses kamera: ' + e2.message);
      return;
    }
  }
  $('camera-video').srcObject = camState.stream;
}

/* Pilih proyek: di dalam radius salah satu → itu; jika tidak → primary */
async function pickBranchForAttendance(lat, lng) {
  const assigned = await api(ACTIONS.myBranches, { employeeId: state.user.employeeId });
  const assignedItems = Array.isArray(assigned) ? assigned : (assigned.items || []);
  if (!assignedItems.length) throw new Error('Anda belum ditugaskan ke proyek mana pun.');
  const assignedIds = new Set(assignedItems.map(b => String(b.branchId)));

  const allRes = await api(ACTIONS.allBranches, { status: 'ACTIVE', page: 1, pageSize: 200 });
  const allItems = Array.isArray(allRes) ? allRes : (allRes.items || []);

  const activeAssigned = allItems
    .filter(b => assignedIds.has(String(b.branchId)))
    .filter(b => Number.isFinite(Number(b.latitude)) && Number.isFinite(Number(b.longitude)))
    .map(b => ({
      branchId: String(b.branchId),
      branchName: String(b.branchName),
      radiusMeters: Number(b.radiusMeters) || 100,
      dist: haversineMeters(lat, lng, Number(b.latitude), Number(b.longitude))
    }));

  if (!activeAssigned.length) throw new Error('Tidak ada lokasi aktif yang ditugaskan. Hubungi admin.');

  const inside = activeAssigned
    .filter(b => b.dist <= b.radiusMeters)
    .sort((a, b) => a.dist - b.dist);

  if (inside.length) {
    camState.branchInfo = { ok: true, name: inside[0].branchName, dist: Math.round(inside[0].dist) };
    return inside[0].branchId;
  }

  const primaryId = String((assignedItems.find(x => x.isPrimary) || {}).branchId || '');
  const primaryActive = activeAssigned.find(b => b.branchId === primaryId);
  const chosen = primaryActive || [...activeAssigned].sort((a, b) => a.dist - b.dist)[0];

  camState.branchInfo = { ok: false, name: chosen.branchName, dist: Math.round(chosen.dist) };
  return chosen.branchId;
}

function showCamError(msg) {
  const el = $('camera-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function closeCamera() {
  if (camState.stream) {
    camState.stream.getTracks().forEach(t => t.stop());
    camState.stream = null;
  }
  const modal = $('camera-modal');
  if (modal) modal.classList.add('hidden');
}

/* Jepret: bekukan frame, tanpa mirror */
$('btn-shutter').addEventListener('click', () => {
  const video = $('camera-video');
  const canvas = $('camera-canvas');
  if (!video.videoWidth) {
    showCamError('Kamera belum siap, tunggu sebentar lalu coba lagi.');
    return;
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  camState.photoBase64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];

  if (camState.stream) {
    camState.stream.getTracks().forEach(t => t.stop());
    camState.stream = null;
  }
  video.classList.add('hidden');
  canvas.classList.remove('hidden');
  $('btn-shutter').classList.add('hidden');
  $('btn-submit-absen').classList.remove('hidden');
  $('camera-error').classList.add('hidden');
});

$('camera-close').addEventListener('click', closeCamera);

/* Kirim absen */
$('btn-submit-absen').addEventListener('click', async () => {
  const btn = $('btn-submit-absen');
  const reason = $('absen-reason').value.trim();

  if (!camState.photoBase64) {
    showCamError('Foto belum diambil.');
    return;
  }

  btn.disabled = true;
  btn.textContent = '⏳ Mengirim...';
  $('camera-error').classList.add('hidden');

  try {
    const payload = {
      branchId: camState.branchId,
      latitude: camState.lat,
      longitude: camState.lng,
      photoBase64: camState.photoBase64,
      photoFileName: camState.mode + '_' + Date.now() + '.jpg',
      reason: reason,
      idempotencyKey: (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'ik_' + Date.now() + '_' + Math.random().toString(36).slice(2)
    };

    const action = camState.mode === 'CHECK_IN' ? ACTIONS.checkIn : ACTIONS.checkOut;
    const data = await api(action, payload);

    toast(camState.mode === 'CHECK_IN'
      ? `✅ Absen masuk tercatat pukul ${data.checkInTime}`
      : `✅ Absen pulang tercatat pukul ${data.checkOutTime}`);

    closeCamera();
    loadTodayAttendance();
    loadMonthlyStats();
  } catch (err) {
    if (isAuthError(err)) { closeCamera(); return; }

    const needReason =
      err.code === 'REASON_REQUIRED' ||
      (err.code === 'VALIDATION' && /alasan/i.test(err.message || ''));

    if (needReason) {
      $('reason-info').textContent = err.message;
      $('reason-wrap').classList.remove('hidden');
      showCamError('Isi alasan dulu, lalu kirim lagi. Foto tidak perlu diulang.');
    } else {
      showCamError(err.message || 'Gagal absen.');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Kirim Absen';
  }
});

/* ================= START ================= */
async function init() {
  startBanner(); // banner di layar login

  const token = localStorage.getItem('token');
  const savedUser = localStorage.getItem('user');

  if (token && savedUser) {
    state.token = token;
    try {
      state.user = JSON.parse(savedUser);
    } catch (e) {
      clearSession();
      showScreen('screen-login');
      return;
    }
    try {
      const me = await api(ACTIONS.me);
      state.user = Object.assign({}, state.user, me);
      initHome();
      showScreen('screen-home');
      return;
    } catch (e) {
      clearSession();
    }
  }

  showScreen('screen-login');
}

document.addEventListener('DOMContentLoaded', init);
