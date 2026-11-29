/* =====================================================================
   ABSENSI TIM BANGUN — app.js
   ===================================================================== */

/* ================= KONFIG ================= */
const API_URL = 'https://script.google.com/macros/s/AKfycbyiopiu30K0YvWCoYBwYyb7RuK3F27Tczg9LmWwv9pJu2Q2naywG3t2XCqsM9P7tOMP/exec';

const ACTIONS = {
  login:                 'login',
  logout:                'logout',
  me:                    'me',
  checkIn:               'checkIn',
  checkOut:              'checkOut',
  today:                 'getAttendanceForDate',
  monthly:               'listMyAttendance',
  myBranches:            'listEmployeeBranches',
  allBranches:           'listBranches',
  myPositions:           'listEmployeePositions',
  myPerms:               'listMyPermissionRequests',
  myLeaves:              'listMyLeaveRequests',
  createPerm:            'createPermissionRequest',
  createLeave:           'createLeaveRequest',
  leaveBalance:          'getLeaveBalance',
  photo:                 'getPhoto',
  changePassword:        'changePassword'
};

const IZIN_TYPES = {
  SAKIT: { label: 'Sakit',  action: 'perm', permType: 'SICK',     attachRequired: true  },
  IZIN:  { label: 'Izin',   action: 'perm', permType: 'PERSONAL', attachRequired: false },
  CUTI:  { label: 'Cuti',   action: 'leave', permType: 'ANNUAL',  attachRequired: false }
};

const IZIN_HELPERS = {
  SAKIT: 'Sakit: bisa mendadak. &gt;2 hari disarankan melampirkan surat dokter.',
  IZIN:  'Izin: keperluan pribadi. Lampiran foto opsional.',
  CUTI:  'Cuti: memakai saldo cuti tahunan. Minggu &amp; libur nasional tidak dihitung.'
};

const STATUS_LABEL = {
  PENDING:    { cls: 'pend', text: 'Menunggu' },
  APPROVED:   { cls: 'ok',   text: 'Disetujui' },
  REJECTED:   { cls: 'rej',  text: 'Ditolak' }
};

/* ================= STATE ================= */
const state = { token: null, user: null };

const camState = {
  stream: null, mode: 'CHECK_IN', photoBase64: null,
  branchId: null, lat: null, lng: null, branchInfo: null
};

const izinState = {
  attachBase64: null, attachFileName: null, attachDataUrl: null
};

const rekapState = {
  year: 0, month: 0, items: []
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
  return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate());
}

function todayMonthStr() {
  const n = new Date();
  return n.getFullYear() + '-' + pad2(n.getMonth() + 1);
}

function formatOvertime(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h + 'j' + pad2(m) + 'm';
}

function fmtDateID(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const B = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  return pad2(d.getDate()) + ' ' + B[d.getMonth()] + ' ' + d.getFullYear();
}
function fmtTimeOnly(v) {
  if (!v) return '--:--';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '--:--';
    return pad2(v.getHours()) + ':' + pad2(v.getMinutes());
  }
  const s = String(v).trim();
  if (!s) return '--:--';
  let m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) return pad2(m[1]) + ':' + m[2];
  m = s.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m) return pad2(m[1]) + ':' + m[2];
  return s;
}

function fmtMonthID(year, month) {
  const B = ['Januari','Februari','Maret','April','Mei','Juni','Juli',
             'Agustus','September','Oktober','November','Desember'];
  return B[month - 1] + ' ' + year;
}

function fmtMonthShort(year, month) {
  const B = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  return B[month - 1];
}

function calcCalendarDays(startIso, endIso) {
  if (!startIso || !endIso) return 0;
  const s = new Date(startIso + 'T00:00:00');
  const e = new Date(endIso + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return 0;
  return Math.round((e - s) / 86400000) + 1;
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

/* ================= NAVIGASI ================= */
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
    s.classList.add('hidden');
  });
  const t = $(id);
  if (t) {
    t.classList.remove('hidden');
    t.classList.add('active');
  }
  window.scrollTo(0, 0);
}

function goHome() { showScreen('screen-home'); }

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
      track.style.transform = 'translateX(-' + (idx * 100) + '%)';
    }, 3000);
    timers.banner.push(timer);
  });
}

/* ================= LOGIN ================= */
document.addEventListener('DOMContentLoaded', () => {
  $('login-form').addEventListener('submit', onLoginForm);
  initPasswordToggle();
  initIzinEvents();
  initRekapEvents();
  initProfilEvents();
  initPwModal();
  initCameraEvents();
  initPhotoViewer();
  initAttachEvents();
  init();
});

async function onLoginForm(e) {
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
     
    // Redirect admin/CEO ke admin panel
    const role = data.systemRole;  // langsung dari data
    if (role === 'SUPERADMIN' || role === 'CEO' || role === 'ADMIN') {
        location.href = 'admin.html';
        return;
    }
    initHome();
    showScreen('screen-home');
  } catch (err) {
    $('login-error').textContent = err.message || 'Gagal login';
    $('login-error').classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk';
  }
}

function initPasswordToggle() {
  const btn = $('toggle-pw');
  const input = $('login-password');
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? '🙈' : '👁️';
  });
}

/* ================= SESI ================= */
function clearSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  state.token = null;
  state.user = null;
  if (timers.clock) { clearInterval(timers.clock); timers.clock = null; }
  timers.banner.forEach(t => clearInterval(t));
  timers.banner = [];
  closeCamera();
}

async function doLogout() {
  if (!confirm('Keluar dari aplikasi?')) return;
  try { await api(ACTIONS.logout); } catch (e) { /* abaikan */ }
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
  badge.onclick = doLogout;

  if (u.systemRole === 'EMPLOYEE') {
    renderKaryawan();
  } else {
    $('dynamic-content').innerHTML =
      '<div class="card" style="text-align:center;padding:24px;">' +
      '<p><strong>Halo, ' + esc(u.employeeName) + '</strong></p>' +
      '<p style="color:#64748b;font-size:.85rem;margin-top:6px;">' +
      'Dashboard untuk role ' + esc(u.systemRole) + ' segera hadir.</p></div>';
  }
}

function renderKaryawan() {
  const u = state.user;
  const now = new Date();
  const hari = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
  const bulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli',
                 'Agustus','September','Oktober','November','Desember'];
  const tglStr = hari[now.getDay()] + ', ' + now.getDate() + ' ' +
                 bulan[now.getMonth()] + ' ' + now.getFullYear();

  $('dynamic-content').innerHTML =
    '<p class="home-date">' + tglStr + '</p>' +
    '<p class="home-greeting">Halo, <span id="greet-name">' + esc(u.employeeName) + '</span> <span id="greet-pos"></span></p>' +
    '<div class="home-time" id="home-clock">--:--:--</div>' +

    '<div class="banner-slider" style="margin-bottom:16px;">' +
    '<div class="banner-track">' +
    '<img src="assets/banner1.jpg" class="banner-img" alt="Banner 1" />' +
    '<img src="assets/banner2.jpg" class="banner-img" alt="Banner 2" />' +
    '<img src="assets/banner3.jpg" class="banner-img" alt="Banner 3" />' +
    '</div></div>' +

    '<div class="absensi-strip">' +
    '<div class="absensi-cell">' +
    '<div class="label">Jam Masuk</div>' +
    '<div class="time" id="strip-in">--:--</div>' +
    '<div class="meta" id="strip-in-meta"></div></div>' +
    '<div class="absensi-cell">' +
    '<div class="label">Jam Pulang</div>' +
    '<div class="time" id="strip-out">--:--</div>' +
    '<div class="meta" id="strip-out-meta"></div></div></div>' +

    '<div class="absen-buttons">' +
    '<button class="btn-absen btn-masuk" id="btn-masuk" disabled>' +
    '<span class="ic">📷</span> Absen Masuk</button>' +
    '<button class="btn-absen btn-keluar" id="btn-keluar" disabled>' +
    '<span class="ic">📷</span> Absen Pulang</button></div>' +

    '<div class="menu-grid">' +
    '<div class="menu-box" id="menu-izin"><div class="ic">📝</div><div class="txt">Izin</div></div>' +
    '<div class="menu-box" id="menu-cuti"><div class="ic">🌴</div><div class="txt">Cuti</div></div>' +
    '<div class="menu-box" id="menu-profil"><div class="ic">👤</div><div class="txt">Profil</div></div></div>' +

    '<p class="section-title">Statistik Bulan Ini</p>' +
    '<div class="stat-grid">' +
    '<div class="stat-card"><div class="num" id="st-masuk">-</div><div class="lbl">Total Masuk</div></div>' +
    '<div class="stat-card"><div class="num" id="st-lembur">-</div><div class="lbl">Lembur</div></div>' +
    '<div class="stat-card"><div class="num" id="st-telat">-</div><div class="lbl">Telat (mnt)</div></div>' +
    '<div class="stat-card"><div class="num" id="st-izin">-</div><div class="lbl">Izin / Cuti</div></div></div>' +

    '<button class="btn-outline-history" id="btn-lihat-rekap" type="button">' +
    '📊 Lihat Rekap Bulanan</button>' +

    '<footer class="login-footer">Asa Yantama 2026</footer>';

  $('btn-masuk').addEventListener('click', () => openCamera('CHECK_IN'));
  $('btn-keluar').addEventListener('click', () => openCamera('CHECK_OUT'));
  $('menu-izin').addEventListener('click', () => openIzinPage());
  $('menu-cuti').addEventListener('click', () => openIzinPage('CUTI'));
  $('menu-profil').addEventListener('click', openProfilPage);
  $('btn-lihat-rekap').addEventListener('click', openRekapPage);

  startClock();
  startBanner();
  loadPosition();
  loadTodayAttendance();
  loadMonthlyStats();
}

function startClock() {
  if (timers.clock) clearInterval(timers.clock);
  const tick = () => {
    const el = $('home-clock');
    if (!el) return;
    const n = new Date();
    el.textContent = pad2(n.getHours()) + ':' + pad2(n.getMinutes()) + ':' + pad2(n.getSeconds());
  };
  tick();
  timers.clock = setInterval(tick, 1000);
}

async function loadPosition() {
  try {
    const res = await api(ACTIONS.myPositions, { employeeId: state.user.employeeId });
    const items = Array.isArray(res) ? res : (res.items || []);
    const el = $('greet-pos');
    if (el && items.length) {
      el.textContent = '(' + (items[0].positionName || items[0].positionCode || '') + ')';
    }
  } catch (e) { if (isAuthError(e)) return; }
}

async function loadTodayAttendance() {
  const btnMasuk = $('btn-masuk');
  const btnKeluar = $('btn-keluar');
  if (!btnMasuk || !btnKeluar) return;
  try {
    const data = await api(ACTIONS.today, { employeeId: state.user.employeeId, date: todayStr() });
    const hasIn = !!(data && data.checkInTime);
    const hasOut = !!(data && data.checkOutTime);
    $('strip-in').textContent = hasIn ? fmtTimeOnly(data.checkInTime) : '--:--';
    $('strip-in-meta').textContent = hasIn ? (data.checkInBranchName || '') : '';
    $('strip-out').textContent = hasOut ? fmtTimeOnly(data.checkOutTime) : '--:--';
    $('strip-out-meta').textContent =
      hasIn && data.lateMinutes > 0 ? 'Telat ' + data.lateMinutes + ' mnt' : '';
    btnMasuk.disabled = hasIn;
    btnKeluar.disabled = !hasIn || hasOut;
  } catch (e) {
    if (isAuthError(e)) return;
    btnMasuk.disabled = false;
    btnKeluar.disabled = true;
  }
}

async function loadMonthlyStats() {
  try {
    const data = await api(ACTIONS.monthly, { month: todayMonthStr() });
    const items = data.items || [];
    let masuk = 0, lembur = 0, telat = 0;
    items.forEach(r => {
      if (r.checkInTime) masuk++;
      lembur += r.overtimeMinutes || 0;
      telat += r.lateMinutes || 0;
    });
    $('st-masuk').textContent = masuk;
    $('st-lembur').textContent = formatOvertime(lembur);
    $('st-telat').textContent = telat;
    $('st-izin').textContent = '—';
  } catch (e) { if (isAuthError(e)) return; }
}

/* ================= IZIN / CUTI / SAKIT ================= */
function openIzinPage(presetType) {
  showScreen('screen-izin');
  resetIzinForm();
  if (presetType && IZIN_TYPES[presetType]) {
    $('izin-jenis').value = presetType;
    onIzinJenisChange();
  }
}

function resetIzinForm() {
  $('izin-jenis').value = '';
  $('izin-helper').textContent = '';
  $('izin-start').value = '';
  $('izin-end').value = '';
  $('izin-total').textContent = 'Total: 0 hari';
  $('izin-reason').value = '';
  $('izin-error').classList.add('hidden');
  $('izin-error').textContent = '';
  $('izin-balance-info').classList.add('hidden');
  $('izin-balance-info').textContent = '';
  $('izin-attach-btn').disabled = false;
  izinState.attachBase64 = null;
  izinState.attachFileName = null;
  izinState.attachDataUrl = null;
  $('izin-attach-preview').classList.add('hidden');
  $('izin-attach-preview').innerHTML = '';
  $('izin-attach-label').innerHTML = '📷 Foto lampiran (opsional)';
  $('izin-attach-input').value = '';
  onIzinJenisChange();
}

function onIzinJenisChange() {
  const jenis = $('izin-jenis').value;
  const cfg = IZIN_TYPES[jenis];
  const helper = $('izin-helper');
  const balEl = $('izin-balance-info');
  const attachLabel = $('izin-attach-label');
  const attachBtn = $('izin-attach-btn');

  helper.innerHTML = '';
  balEl.classList.add('hidden');
  balEl.textContent = '';

  if (!jenis) {
    attachLabel.innerHTML = '📷 Foto lampiran (opsional)';
    attachBtn.style.display = '';
    return;
  }

  helper.innerHTML = IZIN_HELPERS[jenis] || '';

  if (cfg.action === 'leave') {
    attachBtn.style.display = 'none';
    attachLabel.innerHTML = '📷 Foto lampiran (tidak berlaku untuk cuti)';
    loadLeaveBalance();
  } else {
    attachBtn.style.display = '';
    if (cfg.attachRequired) {
      attachLabel.innerHTML = '📷 Foto surat dokter <span class="req">(wajib)</span>';
    } else {
      attachLabel.innerHTML = '📷 Foto lampiran (opsional)';
    }
  }
}

async function loadLeaveBalance() {
  const balEl = $('izin-balance-info');
  try {
    const year = new Date().getFullYear();
    const data = await api(ACTIONS.leaveBalance, { year: year });
    if (data && data.exists) {
      balEl.textContent = '📋 Sisa cuti ' + year + ': ' +
        data.remainingDays + ' dari ' + data.annualQuotaDays + ' hari';
      balEl.classList.remove('hidden');
    } else {
      balEl.textContent = '⚠️ Saldo cuti tahun ' + year + ' belum diisi. Hubungi admin.';
      balEl.classList.remove('hidden');
    }
  } catch (e) {
    if (isAuthError(e)) return;
    balEl.textContent = 'Gagal memuat saldo cuti: ' + e.message;
    balEl.classList.remove('hidden');
  }
}

function onIzinDateChange() {
  const s = $('izin-start').value;
  const e = $('izin-end').value;
  const days = calcCalendarDays(s, e);
  $('izin-total').textContent = 'Total: ' + days + ' hari';
}

async function submitIzin() {
  const jenis = $('izin-jenis').value;
  if (!jenis) { showIzinError('Pilih jenis izin / cuti / sakit.'); return; }

  const start = $('izin-start').value;
  const end = $('izin-end').value;
  const reason = $('izin-reason').value.trim();

  if (!start || !end) { showIzinError('Isi tanggal mulai dan tanggal akhir.'); return; }
  if (reason.length < 5) { showIzinError('Alasan minimal 5 karakter.'); return; }

  const cfg = IZIN_TYPES[jenis];

  if (cfg.action === 'perm' && cfg.attachRequired && !izinState.attachBase64) {
    showIzinError('Izin sakit wajib melampirkan foto surat dokter.');
    return;
  }

  const btn = $('izin-submit');
  btn.disabled = true;
  btn.textContent = '⏳ Mengirim...';
  $('izin-error').classList.add('hidden');

  try {
    if (cfg.action === 'perm') {
      const payload = {
        permissionType: cfg.permType,
        startDate: start,
        endDate: end,
        reason: reason
      };
      if (izinState.attachBase64) {
        payload.attachmentBase64 = izinState.attachBase64;
        payload.attachmentFileName = izinState.attachFileName || 'lampiran.jpg';
      }
      await api(ACTIONS.createPerm, payload);
      toast('✅ Pengajuan izin ' + cfg.label + ' berhasil dikirim.');
    } else {
      await api(ACTIONS.createLeave, {
        leaveType: cfg.permType,
        startDate: start,
        endDate: end,
        reason: reason
      });
      toast('✅ Pengajuan cuti berhasil dikirim.');
    }
    goHome();
    loadMonthlyStats();
  } catch (e) {
    if (isAuthError(e)) return;
    showIzinError(e.message || 'Gagal mengirim pengajuan.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'KIRIM PENGAJUAN';
  }
}

function showIzinError(msg) {
  const el = $('izin-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function initIzinEvents() {
  $('izin-close').addEventListener('click', goHome);
  $('btn-riwayat-izin').addEventListener('click', openRiwayatPage);
  $('izin-jenis').addEventListener('change', onIzinJenisChange);
  $('izin-start').addEventListener('change', onIzinDateChange);
  $('izin-end').addEventListener('change', onIzinDateChange);
  $('izin-attach-btn').addEventListener('click', () => $('izin-attach-input').click());
  $('izin-submit').addEventListener('click', submitIzin);
  $('riwayat-close').addEventListener('click', () => showScreen('screen-izin'));
}


function initAttachEvents() {
  const input = $('izin-attach-input');
  const preview = $('izin-attach-preview');

  input.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      izinState.attachBase64 = reader.result.split(',')[1];
      izinState.attachFileName = file.name;
      izinState.attachDataUrl = reader.result;
      preview.innerHTML =
        '<img src="' + reader.result + '" alt="Lampiran" />' +
        '<button type="button" id="izin-attach-remove" ' +
        'style="margin-left:10px;padding:8px 14px;border:1px solid var(--merah);' +
        'color:var(--merah);background:#fff;border-radius:10px;font-size:.82rem;cursor:pointer;">' +
        'Hapus</button>';
      preview.classList.remove('hidden');
      $('izin-attach-remove').addEventListener('click', () => {
        izinState.attachBase64 = null;
        izinState.attachFileName = null;
        izinState.attachDataUrl = null;
        preview.classList.add('hidden');
        preview.innerHTML = '';
        input.value = '';
      });
    };
    reader.readAsDataURL(file);
  });
}

/* ================= RIWAYAT IZIN ================= */
function openRiwayatPage() {
  showScreen('screen-izin-riwayat');
  loadRiwayat();
}

async function loadRiwayat() {
  const container = $('riwayat-list');
  container.innerHTML = '<p class="empty-state"><span class="ic">⏳</span>Memuat...</p>';

  try {
    const [perms, leaves] = await Promise.all([
      api(ACTIONS.myPerms, { pageSize: 100 }),
      api(ACTIONS.myLeaves, { pageSize: 100 })
    ]);

    const permItems = (perms.items || perms).map(r => ({
      kind: 'PERMISSION',
      title: IZIN_TYPES.SAKIT.permType === r.permissionType ? 'Izin Sakit' :
             r.permissionType === 'PERSONAL' ? 'Izin' : 'Izin (' + r.permissionType + ')',
      dateStart: r.startDate,
      dateEnd: r.endDate,
      totalDays: null,
      reason: r.reason,
      status: r.status,
      fileId: r.attachmentFileId || '',
      fileName: r.attachmentFileName || ''
    }));

    const leaveItems = (leaves.items || leaves).map(r => ({
      kind: 'LEAVE',
      title: 'Cuti',
      dateStart: r.startDate,
      dateEnd: r.endDate,
      totalDays: r.totalDays,
      reason: r.reason,
      status: r.status,
      fileId: '',
      fileName: ''
    }));

    const all = [...permItems, ...leaveItems].sort((a, b) =>
      (b.dateStart || '').localeCompare(a.dateStart || ''));

    if (!all.length) {
      container.innerHTML = '<p class="empty-state"><span class="ic">📭</span>' +
        'Belum ada pengajuan izin atau cuti.</p>';
      return;
    }

    container.innerHTML = all.map((r, i) => {
      const st = STATUS_LABEL[r.status] || { cls: 'pend', text: r.status };
      const range = fmtDateID(r.dateStart) +
        (r.dateEnd && r.dateEnd !== r.dateStart ? ' – ' + fmtDateID(r.dateEnd) : '');
      const daysStr = r.totalDays != null ? ' · ' + r.totalDays + ' hari kerja' : '';
      const photoBtn = r.fileId
        ? '<button class="riwayat-photo-btn" data-fileid="' + esc(r.fileId) + '" ' +
          'data-kind="riwayat">📎 ' + esc(r.fileName || 'Lampiran') + '</button>'
        : '';
      return '<div class="riwayat-item">' +
        '<div class="riwayat-item__head">' +
        '<div><div class="riwayat-item__title">' + esc(r.title) + daysStr + '</div>' +
        '<div class="riwayat-item__date">' + esc(range) + '</div></div>' +
        '<span class="badge-status ' + st.cls + '">' + st.text + '</span></div>' +
        '<div class="riwayat-item__reason">' + esc(r.reason) + '</div>' +
        photoBtn +
        '</div>';
    }).join('');

    container.querySelectorAll('[data-fileid]').forEach(btn => {
      btn.addEventListener('click', () => showPhoto(btn.dataset.fileid));
    });
  } catch (e) {
    if (isAuthError(e)) return;
    container.innerHTML = '<p class="msg msg-error">' + esc(e.message) + '</p>';
  }
}

/* ================= REKAP ================= */
function openRekapPage() {
  const now = new Date();
  rekapState.year = now.getFullYear();
  rekapState.month = now.getMonth() + 1;
  updateRekapLabels();
  showScreen('screen-rekap');
  loadRekap();
}

function updateRekapLabels() {
  $('rekap-month-label').textContent = fmtMonthID(rekapState.year, rekapState.month);

  const prevM = rekapState.month === 1 ? 12 : rekapState.month - 1;
  const prevY = rekapState.month === 1 ? rekapState.year - 1 : rekapState.year;
  $('rekap-prev-label').textContent = fmtMonthShort(prevY, prevM);

  const nextM = rekapState.month === 12 ? 1 : rekapState.month + 1;
  const nextY = rekapState.month === 12 ? rekapState.year + 1 : rekapState.year;
  $('rekap-next-label').textContent = fmtMonthShort(nextY, nextM);

  const nowDate = new Date();
  const isCurrentMonth = rekapState.year === nowDate.getFullYear() &&
                         rekapState.month === nowDate.getMonth() + 1;
  $('rekap-next').disabled = isCurrentMonth;
}

async function loadRekap() {
  const monthStr = rekapState.year + '-' + pad2(rekapState.month);
  const container = $('rekap-list');
  container.innerHTML = '<p class="empty-state"><span class="ic">⏳</span>Memuat...</p>';

  try {
    const data = await api(ACTIONS.monthly, { month: monthStr });
    const items = data.items || [];
    rekapState.items = items;

    let hadir = 0, telat = 0, lembur = 0;
    items.forEach(r => {
      if (r.checkInTime) hadir++;
      if (r.lateMinutes > 0) telat++;
      lembur += r.overtimeMinutes || 0;
    });

    $('rekap-hadir').textContent = hadir;
    $('rekap-telat').textContent = telat;
    $('rekap-lembur').textContent = formatOvertime(lembur);

    if (!items.length) {
      container.innerHTML = '<p class="empty-state"><span class="ic">📭</span>' +
        'Belum ada absensi di bulan ini.</p>';
      return;
    }

    const getTgl = x => x.attendanceDate || x.date || '';
    const getStatus = x => x.attendanceStatus || x.status || '';
    const sorted = [...items].sort((a, b) => getTgl(b).localeCompare(getTgl(a)));

    container.innerHTML = sorted.map(r => {
      const st = getStatus(r);
      let badge = '';
      if (st === 'LATE') {
        badge = '<span class="history-badge warn">Telat ' + r.lateMinutes + 'm</span>';
      } else if (st === 'EARLY_LEAVE') {
        badge = '<span class="history-badge danger">Pulang Awal</span>';
      } else if (st === 'LATE_AND_EARLY_LEAVE') {
        badge = '<span class="history-badge danger">Telat &amp; Pulang Awal</span>';
      } else {
        badge = '<span class="history-badge ok">Hadir</span>';
      }

      const reasons = [];
      if (r.checkInReason) reasons.push('Alasan masuk: ' + esc(r.checkInReason));
      if (r.checkOutReason) reasons.push('Alasan pulang: ' + esc(r.checkOutReason));

      return '<div class="history-item">' +
        '<div class="history-head">' +
        '<span class="history-date">' + fmtDateID(getTgl(r)) + '</span>' +
        badge + '</div>' +
        '<div class="history-row">' +
        '<span class="history-label">Masuk</span>' +
        '<span class="history-time">' + fmtTimeOnly(r.checkInTime) + '</span>' +
        '<span class="history-photos">' +
        (r.checkInPhotoFileId ? '<button class="history-photo-btn in" data-fileid="' +
          esc(r.checkInPhotoFileId) + '" title="Foto masuk">📷</button>' : '') +
        '</span></div>' +
        '<div class="history-row">' +
        '<span class="history-label">Pulang</span>' +
        '<span class="history-time">' + fmtTimeOnly(r.checkOutTime) + '</span>' +
        '<span class="history-photos">' +
        (r.checkOutPhotoFileId ? '<button class="history-photo-btn out" data-fileid="' +
          esc(r.checkOutPhotoFileId) + '" title="Foto pulang">📷</button>' : '') +
        '</span></div>' +
        (reasons.length ? '<p class="history-reason">' + reasons.join('<br>') + '</p>' : '') +
        '</div>';
    }).join('');

    container.querySelectorAll('[data-fileid]').forEach(btn => {
      btn.addEventListener('click', () => showPhoto(btn.dataset.fileid));
    });
  } catch (e) {
    if (isAuthError(e)) return;
    container.innerHTML = '<p class="msg msg-error">' + esc(e.message) + '</p>';
  }
}

function initRekapEvents() {
  $('rekap-close').addEventListener('click', goHome);

  $('rekap-prev').addEventListener('click', () => {
    rekapState.month--;
    if (rekapState.month < 1) { rekapState.month = 12; rekapState.year--; }
    updateRekapLabels();
    loadRekap();
  });

  $('rekap-next').addEventListener('click', () => {
    rekapState.month++;
    if (rekapState.month > 12) { rekapState.month = 1; rekapState.year++; }
    updateRekapLabels();
    loadRekap();
  });
}

/* ================= PROFIL ================= */
function openProfilPage() {
  showScreen('screen-profil');
  loadProfil();
}

async function loadProfil() {
  const u = state.user;
  $('profil-nama').textContent = u.employeeName || '-';
  $('profil-id').textContent = u.employeeId || '-';
  $('profil-username').textContent = u.username || '-';
  $('profil-peran').textContent = (u.systemRole || '').toLowerCase();

  $('profil-jabatan').textContent = '';
  $('profil-jabatan-2').textContent = '-';

  try {
    const posRes = await api(ACTIONS.myPositions, { employeeId: u.employeeId });
    const posItems = Array.isArray(posRes) ? posRes : (posRes.items || []);
    if (posItems.length) {
      const jabatan = posItems[0].positionName || posItems[0].positionCode || '';
      $('profil-jabatan').textContent = jabatan;
      $('profil-jabatan-2').textContent = jabatan;
    }
  } catch (e) { if (isAuthError(e)) return; }

  loadProfilProjects();
}

async function loadProfilProjects() {
  const container = $('profil-proyek-list');
  container.innerHTML = '<p style="font-size:.82rem;color:var(--teks-muted);">Memuat...</p>';
  try {
    const res = await api(ACTIONS.myBranches, { employeeId: state.user.employeeId });
    const items = Array.isArray(res) ? res : (res.items || []);
    if (!items.length) {
      container.innerHTML = '<p style="font-size:.82rem;color:var(--teks-muted);">' +
        'Belum ditugaskan ke proyek mana pun.</p>';
      return;
    }
    container.innerHTML = items.map(b =>
      '<div class="project-item">' +
      '<span class="project-dot"></span>' +
      '<span class="project-name">' + esc(b.branchName || b.branchId) + '</span>' +
      (b.isPrimary ? '<span class="project-primary-tag">Utama</span>' : '') +
      '</div>'
    ).join('');
  } catch (e) {
    if (isAuthError(e)) return;
    container.innerHTML = '<p style="font-size:.82rem;color:var(--merah);">' +
      esc(e.message) + '</p>';
  }
}

function initProfilEvents() {
  $('profil-close').addEventListener('click', goHome);
  $('profil-ganti-pw').addEventListener('click', () => {
    $('pw-lama').value = '';
    $('pw-baru').value = '';
    $('pw-konfirmasi').value = '';
    $('pw-error').classList.add('hidden');
    $('pw-modal').classList.remove('hidden');
  });
  $('profil-logout').addEventListener('click', doLogout);
}

/* ================= MODAL GANTI PASSWORD ================= */
function initPwModal() {
  $('pw-close').addEventListener('click', () => $('pw-modal').classList.add('hidden'));

  $('pw-submit').addEventListener('click', async () => {
    const lama = $('pw-lama').value;
    const baru = $('pw-baru').value;
    const konf = $('pw-konfirmasi').value;
    const errEl = $('pw-error');

    errEl.classList.add('hidden');

    if (!lama || !baru || !konf) {
      showPwErr('Semua field wajib diisi.'); return;
    }
    if (baru.length < 8) {
      showPwErr('Password baru minimal 8 karakter.'); return;
    }
    if (baru !== konf) {
      showPwErr('Konfirmasi password tidak cocok.'); return;
    }

    const btn = $('pw-submit');
    btn.disabled = true;
    btn.textContent = '⏳ Menyimpan...';

    try {
      await api(ACTIONS.changePassword, { oldPassword: lama, newPassword: baru });
      $('pw-modal').classList.add('hidden');
      clearSession();
      showScreen('screen-login');
      toast('Password diganti. Silakan login dengan password baru.', 4000);
      $('login-error').textContent = 'Password diganti. Silakan login dengan password baru.';
      const le = $('login-error');
      le.classList.remove('hidden');
      le.style.background = '#dcfce7';
      le.style.color = '#166534';
      le.style.borderColor = '#bbf7d0';
    } catch (e) {
      if (isAuthError(e)) return;
      showPwErr(e.message || 'Gagal mengganti password.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan';
    }
  });
}

function showPwErr(msg) {
  const el = $('pw-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

/* ================= PHOTO VIEWER ================= */
function initPhotoViewer() {
  $('photo-viewer-close').addEventListener('click', () => {
    $('photo-viewer').classList.add('hidden');
    $('photo-viewer-img').src = '';
  });
}

async function showPhoto(fileId) {
  if (!fileId) return;
  try {
    const data = await api(ACTIONS.photo, { fileId: fileId });
    const uri = data.dataUri ||
      ('data:image/jpeg;base64,' + (data.base64 || data.photoBase64 || ''));
    if (!uri) throw new Error('Foto tidak ditemukan.');
    $('photo-viewer-img').src = uri;
    $('photo-viewer').classList.remove('hidden');
  } catch (e) {
    if (isAuthError(e)) return;
    toast('Gagal memuat foto: ' + e.message);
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
      navigator.geolocation.getCurrentPosition(res, rej,
        { enableHighAccuracy: true, timeout: 15000 }));
    camState.lat = pos.coords.latitude;
    camState.lng = pos.coords.longitude;
  } catch (e) {
    showCamError('Gagal ambil lokasi GPS: ' + e.message + '. Aktifkan izin lokasi.');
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
      infoEl.textContent = '📍 ' + bi.name + ' (' + bi.dist + ' m dari titik lokasi)';
      infoEl.className = 'branch-info ok';
    } else {
      infoEl.textContent = '⚠️ Di luar radius. Terdekat: ' + bi.name +
        ' (' + bi.dist + ' m). Alasan wajib diisi.';
      infoEl.className = 'branch-info warn';
    }
  }

  /* 4. Kamera: depan dulu, fallback belakang */
  try {
    camState.stream = await navigator.mediaDevices.getUserMedia(
      { video: { facingMode: 'user' }, audio: false });
  } catch (e1) {
    try {
      camState.stream = await navigator.mediaDevices.getUserMedia(
        { video: { facingMode: 'environment' }, audio: false });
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

  if (!activeAssigned.length)
    throw new Error('Tidak ada lokasi aktif yang ditugaskan. Hubungi admin.');

  const inside = activeAssigned
    .filter(b => b.dist <= b.radiusMeters)
    .sort((a, b) => a.dist - b.dist);

  if (inside.length) {
    camState.branchInfo = { ok: true, name: inside[0].branchName, dist: Math.round(inside[0].dist) };
    return inside[0].branchId;
  }

  const primaryId = String((assignedItems.find(x => x.isPrimary) || {}).branchId || '');
  const primaryActive = activeAssigned.find(b => b.branchId === primaryId);
  const chosen = primaryActive ||
    [...activeAssigned].sort((a, b) => a.dist - b.dist)[0];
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

function initCameraEvents() {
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
        ? '✅ Absen masuk tercatat pukul ' + data.checkInTime
        : '✅ Absen pulang tercatat pukul ' + data.checkOutTime);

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
}

/* ================= INIT ================= */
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
