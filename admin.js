/* Admin Panel — Fase 1: Kerangka + Monitor Harian */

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
  catch (e) {
    const err = new Error('Respons backend bukan JSON (mungkin URL salah)');
    err.code = 'PARSE';
    throw err;
  }
  if (!data.ok) {
    const err = new Error(data.error?.message || 'Gagal');
    err.code = data.error?.code;
    throw err;
  }
  return data.data;
}

function isAuthError(e) {
  return e && (e.code === 'AUTH' || e.code === 'FORBIDDEN');
}

async function init() {
  state.token = localStorage.getItem('token');
  if (!state.token) {
    location.href = 'index.html';
    return;
  }

  try {
    const me = await api('me');
    state.user = me;

    const allowed = ['SUPERADMIN', 'CEO', 'ADMIN'];
    if (allowed.indexOf(me.systemRole) === -1) {
      alert('Akses ditolak. Halaman ini hanya untuk admin.');
      location.href = 'index.html';
      return;
    }

    $('admin-user-name').textContent = me.employeeName || me.username || '—';
    $('admin-user-role').textContent = me.systemRole;

    // CEO = read-only — sembunyikan tab yang butuh aksi tulis
    if (me.systemRole === 'CEO') {
      ['branches', 'employees', 'positions', 'holidays'].forEach(t => {
        const btn = document.querySelector('[data-tab="' + t + '"]');
        if (btn) btn.style.display = 'none';
      });
    }

    $('monitor-date').value = todayStr();

    document.querySelectorAll('.admin-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    $('monitor-refresh').addEventListener('click', loadMonitor);
    $('monitor-date').addEventListener('change', loadMonitor);
    $('admin-logout').addEventListener('click', doLogout);

    loadMonitor();
  } catch (e) {
    if (isAuthError(e)) {
      localStorage.removeItem('token');
      location.href = 'index.html';
      return;
    }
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
  if (name === 'monitor') loadMonitor();
}

async function doLogout() {
  try { await api('logout'); } catch (e) {}
  localStorage.removeItem('token');
  location.href = 'index.html';
}

async function loadMonitor() {
  const date = $('monitor-date').value;
  if (!date) return;
  const container = $('monitor-content');
  container.className = 'empty-state';
  container.textContent = 'Memuat...';

  try {
    // Panggil dua endpoint paralel: absensi hari itu + daftar semua user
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

    // Hanya karyawan aktif yang WAJIB absen (attendanceRequired: true)
    const eligible = allUsers.filter(function (u) {
      return u && u.accountStatus === 'ACTIVE' && u.attendanceRequired === true;
    });

    // Peta absensi berdasarkan employeeId
    const attByEmpId = {};
    attendance.forEach(function (a) {
      if (a && a.employeeId) attByEmpId[a.employeeId] = a;
    });

    // Gabungkan: iterasi karyawan eligible, tarik absensinya (atau kosong)
    const merged = eligible.map(function (u) {
      const a = attByEmpId[u.employeeId] || {};
      return {
        employeeId: u.employeeId,
        employeeName: u.employeeName || '—',
        branchName: a.checkInBranchName || a.checkOutBranchName || '',
        checkInTime: a.checkInTime,
        checkOutTime: a.checkOutTime,
        attendanceStatus: a.attendanceStatus || '',
        lateMinutes: a.lateMinutes,
        earlyLeaveMinutes: a.earlyLeaveMinutes,
        checkInPhotoFileId: a.checkInPhotoFileId,
        checkOutPhotoFileId: a.checkOutPhotoFileId
      };
    });

    if (!merged.length) {
      container.className = 'empty-state';
      container.textContent = 'Belum ada karyawan aktif yang wajib absen.';
      return;
    }

    container.className = '';
    container.innerHTML = renderMonitorTable(merged);
    container.querySelectorAll('[data-fileid]').forEach(function (btn) {
      btn.addEventListener('click', function () { showPhoto(btn.dataset.fileid); });
    });
  } catch (e) {
    if (isAuthError(e)) {
      localStorage.removeItem('token');
      location.href = 'index.html';
      return;
    }
    container.className = '';
    container.innerHTML =
      '<div class="error-box"><strong>Gagal memuat:</strong> ' +
      esc(e.message) +
      '<br><small>Kode: ' + esc(e.code || '-') + '</small></div>';
    console.error('loadMonitor error:', e);
  }
}

function renderMonitorTable(items) {
  const rows = items.map(r => {
    const name = r.employeeName || r.employeeNameSnapshot || '—';
    const branch = r.checkInBranchName || r.checkOutBranchName || '—';
    const inTime = fmtTimeOnly(r.checkInTime);
    const outTime = fmtTimeOnly(r.checkOutTime);
    const status = r.attendanceStatus || r.status || '';
    const badge = renderStatusBadge(status, r.lateMinutes, r.earlyLeaveMinutes);
    const photos =
      (r.checkInPhotoFileId
        ? '<button class="photo-btn" data-fileid="' + esc(r.checkInPhotoFileId) + '">📷 Masuk</button>'
        : '') +
      (r.checkOutPhotoFileId
        ? '<button class="photo-btn" data-fileid="' + esc(r.checkOutPhotoFileId) + '">📷 Pulang</button>'
        : '');
    return '<tr>' +
      '<td>' + esc(name) + '</td>' +
      '<td>' + esc(branch) + '</td>' +
      '<td>' + inTime + '</td>' +
      '<td>' + outTime + '</td>' +
      '<td>' + badge + '</td>' +
      '<td>' + (photos || '—') + '</td>' +
      '</tr>';
  }).join('');

  return '<table class="data-table">' +
    '<thead><tr>' +
    '<th>Nama</th><th>Proyek</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Foto</th>' +
    '</tr></thead>' +
    '<tbody>' + rows + '</tbody>' +
    '</table>';
}

ffunction renderStatusBadge(status, lateMin, earlyMin) {
  if (!status) {
    return '<span class="badge badge-neutral">Belum absen</span>';
  }
  if (status === 'LATE') {
    return '<span class="badge badge-warn">Telat ' + (lateMin || 0) + 'm</span>';
  }
  if (status === 'EARLY_LEAVE') {
    return '<span class="badge badge-warn">Pulang Awal</span>';
  }
  if (status === 'LATE_AND_EARLY_LEAVE') {
    return '<span class="badge badge-warn">Telat &amp; Pulang Awal</span>';
  }
  if (status === 'PRESENT' || status === 'ON_TIME') {
    return '<span class="badge badge-ok">Hadir</span>';
  }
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
