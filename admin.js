/* Admin Panel — Beranda + Monitor + Realtime (patch nested attendance) */
const API_URL = 'https://script.google.com/macros/s/AKfycbyiopiu30K0YvWCoYBwYyb7RuK3F27Tczg9LmWwv9pJu2Q2naywG3t2XCqsM9P7tOMP/exec';
const state = { user: null, token: null };

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function pad2(n) { return String(n).padStart(2, '0'); }
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function fmtTimeOnly(v) {
  if (!v) return '—';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '—';
    return pad2(v.getHours()) + ':' + pad2(v.getMinutes());
  }
  const s = String(v).trim();
  if (!s) return '—';
  let m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) return pad2(m[1]) + ':' + m[2];
  m = s.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m) return pad2(m[1]) + ':' + m[2];
  return s;
}
function fmtDateId(yyyymmdd) {
  const days = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
  const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const d = new Date(yyyymmdd + 'T00:00:00');
  if (isNaN(d.getTime())) return yyyymmdd;
  return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
}
function getGreeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}
function nowHHMM() {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function toast(msg, type) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show ' + (type || 'info');
  setTimeout(() => { el.className = 'toast'; }, 3000);
}

async function api(action, payload) {
  const body = {
    action,
    token: state.token || localStorage.getItem('token') || '',
    payload: payload || {}
  };
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  });
  let data;
  try { data = await res.json(); }
  catch (e) { const err = new Error('Respons backend bukan JSON'); err.code = 'PARSE'; throw err; }
  if (!data.ok) {
    const err = new Error((data.error && data.error.message) || 'Gagal');
    err.code = data.error && data.error.code;
    throw err;
  }
  return data.data;
}

function isAuthError(e) { return e && (e.code === 'AUTH' || e.code === 'FORBIDDEN'); }

/* ---------- DATA FETCH (shared) ---------- */

async function fetchCombined(date) {
  const [attData, usersData] = await Promise.all([
    api('getDailyAttendance', { date }),
    api('listUsers', { pageSize: 200 })
  ]);

  const attendance =
    (attData && (attData.result || attData.items || attData.records)) ||
    (Array.isArray(attData) ? attData : []);

  const allUsers =
    (usersData && (usersData.items || usersData.users)) ||
    (Array.isArray(usersData) ? usersData : []);

  const eligible = allUsers.filter(u =>
    u && u.accountStatus === 'ACTIVE' && u.attendanceRequired === true
  );

  const attByEmpId = {};
  attendance.forEach(a => {
    if (a && a.employeeId) attByEmpId[String(a.employeeId).trim()] = a;
  });

  return eligible.map(u => {
    const raw = attByEmpId[String(u.employeeId).trim()] || {};
    // Data absensi bisa nested di .attendance atau langsung di level atas
    const a = raw.attendance || raw;
    const ci = a.checkIn || {};
    const co = a.checkOut || {};
    return {
      employeeId: u.employeeId,
      employeeName: u.employeeName || raw.employeeName || '—',
      branchName: ci.branchName || co.branchName || '',
      checkInTime: ci.time,
      checkOutTime: co.time,
      attendanceStatus: a.attendanceStatus || '',
      lateMinutes: a.lateMinutes,
      earlyLeaveMinutes: a.earlyLeaveMinutes,
      checkInPhotoFileId: ci.photoFileId,
      checkOutPhotoFileId: co.photoFileId
    };
  });
}

/* ---------- INIT ---------- */

async function init() {
  state.token = localStorage.getItem('token');
  if (!state.token) { location.href = 'index.html'; return; }

  try {
    const me = await api('me');
    state.user = me;

    if (['SUPERADMIN','CEO','ADMIN'].indexOf(me.systemRole) === -1) {
      alert('Akses ditolak.');
      location.href = 'index.html';
      return;
    }

    $('admin-user-name').textContent = me.employeeName || me.username || '—';
    $('admin-user-role').textContent = me.systemRole;
    $('beranda-name').textContent = me.employeeName || me.username || '—';
    $('beranda-greeting').textContent = getGreeting();
    $('beranda-date').textContent = fmtDateId(todayStr());

    if (me.systemRole === 'CEO') {
      ['branches','employees','positions','holidays'].forEach(t => {
        const btn = document.querySelector('[data-tab="' + t + '"]');
        if (btn) btn.style.display = 'none';
      });
    }

    $('monitor-date').value = todayStr();

    document.querySelectorAll('.admin-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    $('monitor-refresh').addEventListener('click', () => loadMonitor());
    $('monitor-date').addEventListener('change', () => loadMonitor());
    $('admin-logout').addEventListener('click', doLogout);

    loadBeranda();
    startPolling();
  } catch (e) {
    if (isAuthError(e)) { localStorage.removeItem('token'); location.href = 'index.html'; return; }
    alert('Gagal memuat sesi: ' + e.message);
  }
}

function switchTab(name) {
  document.querySelectorAll('.admin-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === name);
  });
  document.querySelectorAll('.admin-section').forEach(s => {
    s.classList.toggle('active', s.id === 'tab-' + name);
  });
  if (name === 'beranda') loadBeranda();
  if (name === 'monitor') loadMonitor();
}

async function doLogout() {
  stopPolling();
  try { await api('logout'); } catch (e) {}
  localStorage.removeItem('token');
  location.href = 'index.html';
}

/* ---------- REALTIME POLLING ---------- */

let _pollTimer = null;
function startPolling() {
  stopPolling();
  _pollTimer = setInterval(() => {
    if (document.hidden) return;
    const active = document.querySelector('.admin-tab.active');
    if (!active) return;
    if (active.dataset.tab === 'beranda') loadBeranda();
    else if (active.dataset.tab === 'monitor') loadMonitor();
  }, 60000);
}
function stopPolling() {
  if (_pollTimer) { clearInterval(_pollTimer); _pollTimer = null; }
}

/* ---------- BERANDA ---------- */

async function loadBeranda() {
  const container = $('beranda-content');
  if (!container.dataset.loaded) {
    container.className = 'loading-spinner';
    container.textContent = 'Memuat data...';
  }

  try {
    const merged = await fetchCombined(todayStr());
    const total = merged.length;
    const hadir = merged.filter(m => m.attendanceStatus).length;
    const belum = total - hadir;
    const telat = merged.filter(m => m.lateMinutes && m.lateMinutes > 0).length;

    $('stat-total').textContent = total;
    $('stat-hadir').textContent = hadir;
    $('stat-belum').textContent = belum;
    $('stat-telat').textContent = telat;
    $('beranda-updated').textContent = 'Update ' + nowHHMM();

    if (!merged.length) {
      container.className = 'empty-state';
      container.textContent = 'Belum ada karyawan aktif yang wajib absen.';
      container.dataset.loaded = '1';
      return;
    }

    container.className = '';
    container.innerHTML = renderAttCards(merged);
    container.querySelectorAll('[data-fileid]').forEach(btn => {
      btn.addEventListener('click', () => showPhoto(btn.dataset.fileid));
    });
    container.dataset.loaded = '1';
  } catch (e) {
    if (isAuthError(e)) { localStorage.removeItem('token'); location.href = 'index.html'; return; }
    container.className = '';
    container.innerHTML = '<div class="error-box"><strong>Gagal memuat:</strong> ' + esc(e.message) + '</div>';
    console.error('loadBeranda:', e);
  }
}

/* ---------- MONITOR ---------- */

async function loadMonitor() {
  const date = $('monitor-date').value;
  if (!date) return;
  const container = $('monitor-content');
  if (!container.dataset.loaded) {
    container.className = 'loading-spinner';
    container.textContent = 'Memuat data...';
  }

  try {
    const merged = await fetchCombined(date);
    $('monitor-updated').textContent = 'Update ' + nowHHMM();

    if (!merged.length) {
      container.className = 'empty-state';
      container.textContent = 'Belum ada karyawan aktif yang wajib absen.';
      container.dataset.loaded = '1';
      return;
    }

    container.className = '';
    container.innerHTML = renderAttCards(merged);
    container.querySelectorAll('[data-fileid]').forEach(btn => {
      btn.addEventListener('click', () => showPhoto(btn.dataset.fileid));
    });
    container.dataset.loaded = '1';
  } catch (e) {
    if (isAuthError(e)) { localStorage.removeItem('token'); location.href = 'index.html'; return; }
    container.className = '';
    container.innerHTML = '<div class="error-box"><strong>Gagal memuat:</strong> ' + esc(e.message) + '</div>';
    console.error('loadMonitor:', e);
  }
}

/* ---------- RENDER ---------- */

function renderAttCards(items) {
  const cards = items.map(r => {
    const status = renderStatusBadge(r.attendanceStatus, r.lateMinutes, r.earlyLeaveMinutes);
    let photos = '';
    if (r.checkInPhotoFileId) {
      photos += '<button class="photo-btn" data-fileid="' + esc(r.checkInPhotoFileId) + '">📷 Masuk</button>';
    }
    if (r.checkOutPhotoFileId) {
      photos += '<button class="photo-btn" data-fileid="' + esc(r.checkOutPhotoFileId) + '">📷 Pulang</button>';
    }
    return '<div class="att-card">' +
      '<div class="att-card-head"><span class="att-name">' + esc(r.employeeName) + '</span>' + status + '</div>' +
      (r.branchName ? '<div class="att-branch">📍 ' + esc(r.branchName) + '</div>' : '') +
      '<div class="att-times">' +
        '<div class="att-time"><span class="att-label">Masuk</span><span class="att-val">' + fmtTimeOnly(r.checkInTime) + '</span></div>' +
        '<div class="att-time"><span class="att-label">Pulang</span><span class="att-val">' + fmtTimeOnly(r.checkOutTime) + '</span></div>' +
      '</div>' +
      (photos ? '<div class="att-photos">' + photos + '</div>' : '') +
      '</div>';
  }).join('');
  return '<div class="att-list">' + cards + '</div>';
}

function renderStatusBadge(status, lateMin, earlyMin) {
  if (!status) return '<span class="badge badge-neutral">Belum absen</span>';
  if (status === 'LATE') return '<span class="badge badge-warn">Telat ' + (lateMin || 0) + 'm</span>';
  if (status === 'EARLY_LEAVE') return '<span class="badge badge-warn">Pulang Awal</span>';
  if (status === 'LATE_AND_EARLY_LEAVE') return '<span class="badge badge-warn">Telat &amp; Pulang Awal</span>';
  if (status === 'PRESENT' || status === 'ON_TIME') return '<span class="badge badge-ok">Hadir</span>';
  return '<span class="badge badge-neutral">' + esc(status) + '</span>';
}

async function showPhoto(fileId) {
  try {
    const data = await api('getPhoto', { fileId });
    const uri = data.dataUri || ('data:image/jpeg;base64,' + (data.base64 || ''));
    const overlay = $('photo-overlay');
    overlay.innerHTML = '<div class="photo-modal">' +
      '<img src="' + uri + '" alt="Foto absensi">' +
      '<button class="photo-close">Tutup</button></div>';
    overlay.classList.add('show');
    overlay.querySelector('.photo-close').addEventListener('click', () => {
      overlay.classList.remove('show');
      overlay.innerHTML = '';
    });
  } catch (e) {
    toast('Gagal memuat foto: ' + e.message, 'error');
  }
}

document.addEventListener('DOMContentLoaded', init);
