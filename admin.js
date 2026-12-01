/* admin.js — Panel Admin */
const API_URL = 'https://script.google.com/macros/s/AKfycbyiopiu30K0YvWCoYBwYyb7RuK3F27Tczg9LmWwv9pJu2Q2naywG3t2XCqsM9P7tOMP/exec';

const state = {
  user: null,
  token: null,
  isSuperadmin: false,
  isAdmin: false,
  isCeo: false,
  pollTimer: null,
  lastMonitorItems: [],
  lastLaporanItems: [],
  approvalSubtab: 'izin',
  pendingCounts: { izin: 0, cuti: 0, lembur: 0 }
};

/* ============ Helpers ============ */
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
function fmtDateShort(yyyymmdd) {
  const d = new Date(yyyymmdd + 'T00:00:00');
  if (isNaN(d.getTime())) return yyyymmdd;
  const months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
}
function fmtMinutes(m) {
  m = Number(m) || 0;
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60), r = m % 60;
  return r ? h + 'j ' + r + 'm' : h + 'j';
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

/* ============ Toast ============ */
let toastTimer = null;
function toast(msg, type) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show ' + (type || 'info');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3000);
}

/* ============ API ============ */
async function api(action, payload) {
  const body = {
    action: action,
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
    const err = new Error('Respons bukan JSON');
    err.code = 'PARSE';
    throw err;
  }
  if (!data.ok) {
    const err = new Error((data.error && data.error.message) || 'Gagal');
    err.code = data.error && data.error.code;
    throw err;
  }
  return data.data;
}

function isAuthError(e) {
  return e && (e.code === 'AUTH' || e.code === 'FORBIDDEN');
}

function handleAuthError(e) {
  if (isAuthError(e)) {
    localStorage.removeItem('token');
    location.href = 'index.html';
    return true;
  }
  return false;
}

/* ============ CSV ============ */
function downloadCsv(filename, rows) {
  const csv = rows.map(row =>
    row.map(v => {
      const s = String(v == null ? '' : v);
      if (s === '') return '';
      if (/[",\n\r]/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    }).join(',')
  ).join('\r\n');

  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ============ Data fetch ============ */
async function fetchDaily(date) {
  const data = await api('getDailyAttendance', { date: date });
  let items = [];
  if (data && Array.isArray(data.result)) items = data.result;
  else if (data && Array.isArray(data.items)) items = data.items;
  else if (Array.isArray(data)) items = data;

  return items.map(a => {
    const att = a.attendance || {};
    const ci = att.checkIn || {};
    const co = att.checkOut || {};
    return {
      employeeId: a.employeeId,
      employeeName: a.employeeName || '—',
      branchName: ci.branchName || co.branchName || '',
      checkInTime: ci.time,
      checkOutTime: co.time,
      attendanceStatus: att.attendanceStatus || '',
      lateMinutes: att.lateMinutes || 0,
      earlyLeaveMinutes: att.earlyLeaveMinutes || 0,
      overtimeMinutes: att.overtimeMinutes || 0,
      overtimeApprovalStatus: att.overtimeApprovalStatus || 'NONE',
      overtimeRequestId: att.overtimeRequestId || '',
      checkInPhotoFileId: ci.photoFileId,
      checkOutPhotoFileId: co.photoFileId,
      leaves: a.leaves || a.leave || [],
      permissions: a.permissions || [],
      overallStatus: a.overallStatus || ''
    };
  });
}

/* ============ Init ============ */
async function init() {
  state.token = localStorage.getItem('token');
  if (!state.token) {
    location.href = 'index.html';
    return;
  }

  try {
    const me = await api('me');
    state.user = me;
    const role = me.systemRole;
    state.isSuperadmin = role === 'SUPERADMIN';
    state.isAdmin = ['SUPERADMIN', 'ADMIN'].indexOf(role) !== -1;
    state.isCeo = role === 'CEO';

    if (['SUPERADMIN', 'CEO', 'ADMIN'].indexOf(role) === -1) {
      alert('Akses ditolak.');
      location.href = 'index.html';
      return;
    }

    $('admin-user-name').textContent = me.employeeName || me.username || '—';
    $('admin-user-role').textContent = role;
    $('beranda-name').textContent = me.employeeName || me.username || '—';
    $('beranda-greeting').textContent = getGreeting();
    $('beranda-date').textContent = fmtDateId(todayStr());

    // CEO: sembunyikan tab CRUD
    if (state.isCeo) {
      ['branches', 'employees', 'positions', 'holidays'].forEach(name => {
        const btn = document.querySelector('[data-tab="' + name + '"]');
        if (btn) btn.style.display = 'none';
      });
    }

    $('monitor-date').value = todayStr();
    $('report-from').value = todayStr();
    $('report-to').value = todayStr();

    document.querySelectorAll('.admin-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.querySelectorAll('.approval-subtab').forEach(btn => {
      btn.addEventListener('click', () => switchApprovalSubtab(btn.dataset.subtab));
    });

    $('monitor-refresh').addEventListener('click', loadMonitor);
    $('monitor-date').addEventListener('change', loadMonitor);
    $('monitor-download').addEventListener('click', downloadMonitorCsv);
    $('report-load').addEventListener('click', loadLaporan);
    $('report-download').addEventListener('click', downloadLaporanCsv);
    $('admin-logout').addEventListener('click', doLogout);

    loadBeranda();
    refreshPendingCounts();
    startPolling();
  } catch (e) {
    if (handleAuthError(e)) return;
    alert('Gagal memuat sesi: ' + e.message);
  }
}

/* ============ Navigation ============ */
function switchTab(name) {
  document.querySelectorAll('.admin-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === name);
  });
  document.querySelectorAll('.admin-section').forEach(s => {
    s.classList.toggle('active', s.id === 'tab-' + name);
  });

  if (name === 'beranda') loadBeranda();
  else if (name === 'monitor') loadMonitor();
  else if (name === 'laporan') { /* user klik Muat */ }
  else if (name === 'approvals') loadApproval(state.approvalSubtab);
}

function switchApprovalSubtab(sub) {
  state.approvalSubtab = sub;
  document.querySelectorAll('.approval-subtab').forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === sub);
  });
  loadApproval(sub);
}

async function doLogout() {
  stopPolling();
  try { await api('logout'); } catch (e) {}
  localStorage.removeItem('token');
  location.href = 'index.html';
}

/* ============ Polling ============ */
function startPolling() {
  stopPolling();
  state.pollTimer = setInterval(() => {
    if (document.hidden) return;
    const active = document.querySelector('.admin-tab.active');
    if (!active) return;
    if (active.dataset.tab === 'beranda') loadBeranda();
    else if (active.dataset.tab === 'monitor') loadMonitor();
    else if (active.dataset.tab === 'approvals') loadApproval(state.approvalSubtab);
  }, 60000);
}
function stopPolling() {
  if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
}

/* ============ Beranda ============ */
async function loadBeranda() {
  const container = $('beranda-content');
  if (!container.dataset.loaded) {
    container.className = 'loading-spinner';
    container.textContent = 'Memuat...';
  }

  try {
    const items = await fetchDaily(todayStr());
    const total = items.length;
    const hadir = items.filter(m => m.attendanceStatus && m.attendanceStatus !== 'CHECKED_IN').length;
    const belum = items.filter(m => !m.attendanceStatus).length;
    const telat = items.filter(m => m.lateMinutes > 0).length;

    $('stat-total').textContent = total;
    $('stat-hadir').textContent = hadir;
    $('stat-belum').textContent = belum;
    $('stat-telat').textContent = telat;
    $('beranda-updated').textContent = 'Update ' + nowHHMM();

    if (!items.length) {
      container.className = 'empty-state';
      container.textContent = 'Belum ada karyawan aktif.';
      container.dataset.loaded = '1';
      return;
    }

    container.className = '';
    container.innerHTML = renderAttCards(items);
    attachPhotoHandlers(container);
    container.dataset.loaded = '1';
  } catch (e) {
    if (handleAuthError(e)) return;
    container.className = '';
    container.innerHTML = '<div class="error-box">Gagal: ' + esc(e.message) + '</div>';
    console.error('loadBeranda', e);
  }
}

/* ============ Monitor ============ */
async function loadMonitor() {
  const date = $('monitor-date').value;
  if (!date) return;
  const container = $('monitor-content');
  if (!container.dataset.loaded) {
    container.className = 'loading-spinner';
    container.textContent = 'Memuat...';
  }

  try {
    const items = await fetchDaily(date);
    state.lastMonitorItems = items;
    $('monitor-updated').textContent = 'Update ' + nowHHMM();

    if (!items.length) {
      container.className = 'empty-state';
      container.textContent = 'Tidak ada karyawan aktif.';
      container.dataset.loaded = '1';
      return;
    }

    container.className = '';
    container.innerHTML = renderAttCards(items);
    attachPhotoHandlers(container);
    container.dataset.loaded = '1';
  } catch (e) {
    if (handleAuthError(e)) return;
    container.className = '';
    container.innerHTML = '<div class="error-box">Gagal: ' + esc(e.message) + '</div>';
    console.error('loadMonitor', e);
  }
}

function downloadMonitorCsv() {
  const date = $('monitor-date').value;
  if (!date) { toast('Pilih tanggal dulu', 'error'); return; }
  if (!state.lastMonitorItems.length) {
    toast('Data kosong, tekan Muat dulu', 'error');
    return;
  }

  const header = ['Tanggal','Nama','Proyek','Jam Masuk','Jam Pulang','Telat (m)','Pulang Awal (m)','Lembur (m)','Status Lembur','Status Kehadiran','Alasan'];
  const rows = [header];

  state.lastMonitorItems.forEach(it => {
    rows.push([
      date,
      it.employeeName,
      it.branchName || '',
      fmtTimeOnly(it.checkInTime),
      fmtTimeOnly(it.checkOutTime),
      it.lateMinutes || 0,
      it.earlyLeaveMinutes || 0,
      it.overtimeMinutes || 0,
      it.overtimeApprovalStatus || '',
      it.attendanceStatus || '',
      it.checkOutReason || ''
    ]);
  });

  downloadCsv('monitor_' + date + '.csv', rows);
  toast('CSV diunduh', 'success');
}

/* ============ Laporan ============ */
async function loadLaporan() {
  const from = $('report-from').value;
  const to = $('report-to').value;
  if (!from || !to) { toast('Isi rentang tanggal', 'error'); return; }
  if (from > to) { toast('Dari harus sebelum Sampai', 'error'); return; }

  const container = $('laporan-content');
  container.className = 'loading-spinner';
  container.textContent = 'Memuat...';

  try {
    let data;
    try {
      data = await api('getAttendanceReport', { from: from, to: to });
    } catch (e) {
      // Fallback: kalau backend tidak punya endpoint, ambil manual per tanggal
      throw e;
    }

    let items = [];
    if (data && Array.isArray(data.items)) items = data.items;
    else if (data && Array.isArray(data.result)) items = data.result;
    else if (data && Array.isArray(data.rows)) items = data.rows;
    else if (Array.isArray(data)) items = data;

    state.lastLaporanItems = items;

    if (!items.length) {
      container.className = 'empty-state';
      container.textContent = 'Tidak ada data pada rentang ini.';
      return;
    }

    container.className = '';
    container.innerHTML = renderLaporanTable(items, from, to);
  } catch (e) {
    if (handleAuthError(e)) return;
    container.className = '';
    container.innerHTML = '<div class="error-box">Gagal: ' + esc(e.message) + '</div>';
    console.error('loadLaporan', e);
  }
}

function renderLaporanTable(items, from, to) {
  const head = ['Tanggal','Nama','Proyek','Masuk','Pulang','Telat','Lembur','Status'];
  let html = '<div class="laporan-table-wrap"><table class="laporan-table">';
  html += '<thead><tr>' + head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead>';
  html += '<tbody>';
  items.forEach(it => {
    const date = it.date || it.attendanceDate || '';
    const name = it.employeeName || it.employeeNameSnapshot || '';
    const branch = it.branchName || it.checkInBranchName || it.checkInBranchNameSnapshot || '';
    const inTime = fmtTimeOnly(it.checkInTime || (it.checkIn && it.checkIn.time));
    const outTime = fmtTimeOnly(it.checkOutTime || (it.checkOut && it.checkOut.time));
    const late = it.lateMinutes || 0;
    const ot = it.overtimeMinutes || 0;
    const status = it.attendanceStatus || '';

    html += '<tr>';
    html += '<td>' + esc(date) + '</td>';
    html += '<td>' + esc(name) + '</td>';
    html += '<td>' + esc(branch) + '</td>';
    html += '<td>' + esc(inTime) + '</td>';
    html += '<td>' + esc(outTime) + '</td>';
    html += '<td>' + esc(late ? fmtMinutes(late) : '—') + '</td>';
    html += '<td>' + esc(ot ? fmtMinutes(ot) : '—') + '</td>';
    html += '<td>' + esc(status) + '</td>';
    html += '</tr>';
  });
  html += '</tbody></table></div>';
  html += '<div style="text-align:center; margin-top:10px; font-size:12px; color:#64748b;">' +
    items.length + ' baris (' + from + ' s/d ' + to + ')</div>';
  return html;
}

function downloadLaporanCsv() {
  const from = $('report-from').value;
  const to = $('report-to').value;
  if (!from || !to) { toast('Isi rentang tanggal', 'error'); return; }
  if (!state.lastLaporanItems.length) {
    toast('Klik Muat dulu', 'error');
    return;
  }

  const header = ['Tanggal','Nama','Proyek','Jam Masuk','Jam Pulang','Telat (m)','Pulang Awal (m)','Lembur (m)','Status'];
  const rows = [header];

  state.lastLaporanItems.forEach(it => {
    const date = it.date || it.attendanceDate || '';
    const name = it.employeeName || it.employeeNameSnapshot || '';
    const branch = it.branchName || it.checkInBranchName || it.checkInBranchNameSnapshot || '';
    const inTime = fmtTimeOnly(it.checkInTime || (it.checkIn && it.checkIn.time));
    const outTime = fmtTimeOnly(it.checkOutTime || (it.checkOut && it.checkOut.time));
    rows.push([
      date, name, branch, inTime, outTime,
      it.lateMinutes || 0,
      it.earlyLeaveMinutes || 0,
      it.overtimeMinutes || 0,
      it.attendanceStatus || ''
    ]);
  });

  downloadCsv('laporan_' + from + '_' + to + '.csv', rows);
  toast('CSV diunduh', 'success');
}

/* ============ Render kartu absensi ============ */
function renderAttCards(items) {
  const cards = items.map(r => {
    const statusBadge = renderStatusBadge(r);
    const otBadge = renderOvertimeBadge(r);
    let photoBtns = '';
    if (r.checkInPhotoFileId) {
      photoBtns += '<button class="photo-btn" data-fileid="' + esc(r.checkInPhotoFileId) + '">📷 Masuk</button>';
    }
    if (r.checkOutPhotoFileId) {
      photoBtns += '<button class="photo-btn" data-fileid="' + esc(r.checkOutPhotoFileId) + '">📷 Pulang</button>';
    }
    return '<div class="att-card">' +
      '<div class="att-card-head">' +
        '<span class="att-name">' + esc(r.employeeName) + '</span>' +
        '<div>' + statusBadge + '</div>' +
      '</div>' +
      (r.branchName ? '<div class="att-branch">📍 ' + esc(r.branchName) + '</div>' : '') +
      '<div class="att-times">' +
        '<div class="att-time"><span class="att-label">Masuk</span><span class="att-val">' + fmtTimeOnly(r.checkInTime) + '</span></div>' +
        '<div class="att-time"><span class="att-label">Pulang</span><span class="att-val">' + fmtTimeOnly(r.checkOutTime) + '</span></div>' +
      '</div>' +
      (otBadge ? '<div class="att-badges">' + otBadge + '</div>' : '') +
      (photoBtns ? '<div class="att-photos">' + photoBtns + '</div>' : '') +
      '</div>';
  }).join('');
  return '<div class="att-list">' + cards + '</div>';
}

function renderStatusBadge(r) {
  const s = r.attendanceStatus;
  if (!s) return '<span class="badge badge-neutral">Belum absen</span>';
  if (s === 'PRESENT') return '<span class="badge badge-ok">Hadir</span>';
  if (s === 'LATE') return '<span class="badge badge-warn">Telat ' + fmtMinutes(r.lateMinutes) + '</span>';
  if (s === 'EARLY_LEAVE') return '<span class="badge badge-warn">Pulang Awal</span>';
  if (s === 'LATE_AND_EARLY_LEAVE') return '<span class="badge badge-warn">Telat & Pulang Awal</span>';
  if (s === 'CHECKED_IN') return '<span class="badge badge-info">Sudah Masuk</span>';
  if (s === 'ABSENT') return '<span class="badge badge-neutral">Belum Absen</span>';
  return '<span class="badge badge-neutral">' + esc(s) + '</span>';
}

function renderOvertimeBadge(r) {
  if (!r.overtimeMinutes || r.overtimeMinutes <= 0) return '';
  const dur = fmtMinutes(r.overtimeMinutes);
  const st = r.overtimeApprovalStatus;
  if (st === 'APPROVED') return '<span class="badge badge-ok">Lembur ' + dur + ' disetujui</span>';
  if (st === 'REJECTED') return '<span class="badge badge-danger">Lembur ditolak</span>';
  if (st === 'PENDING') return '<span class="badge badge-warn">Lembur ' + dur + ' menunggu</span>';
  return '<span class="badge badge-info">Lembur ' + dur + '</span>';
}

function attachPhotoHandlers(container) {
  container.querySelectorAll('[data-fileid]').forEach(btn => {
    btn.addEventListener('click', () => showPhoto(btn.dataset.fileid));
  });
}

/* ============ Approval ============ */
async function refreshPendingCounts() {
  try {
    const [izinData, cutiData, otCount] = await Promise.all([
      api('listPermissionRequests', { status: 'PENDING', pageSize: 200 }).catch(() => ({ items: [] })),
      api('listLeaveRequests', { status: 'PENDING', pageSize: 200 }).catch(() => ({ items: [] })),
      api('getPendingOvertimeCount').catch(() => ({ pending: 0 }))
    ]);

    const izinItems = izinData.items || izinData.result || [];
    const cutiItems = cutiData.items || cutiData.result || [];
    state.pendingCounts.izin = izinItems.length;
    state.pendingCounts.cuti = cutiItems.length;
    state.pendingCounts.lembur = (otCount && otCount.pending) || 0;

    const total = state.pendingCounts.izin + state.pendingCounts.cuti + state.pendingCounts.lembur;
    const badge = $('approval-badge');
    if (total > 0) {
      badge.textContent = total;
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  } catch (e) {
    console.warn('refreshPendingCounts', e);
  }
}

async function loadApproval(sub) {
  const container = $('approval-content');
  container.className = 'loading-spinner';
  container.textContent = 'Memuat...';

  try {
    if (sub === 'izin') {
      const data = await api('listPermissionRequests', { status: 'PENDING', pageSize: 200 });
      const items = data.items || data.result || [];
      if (!items.length) {
        container.className = 'empty-state';
        container.textContent = 'Tidak ada izin menunggu.';
        return;
      }
      container.className = '';
      container.innerHTML = items.map(renderPermissionCard).join('');
      attachPermissionHandlers(container);
    } else if (sub === 'cuti') {
      const data = await api('listLeaveRequests', { status: 'PENDING', pageSize: 200 });
      const items = data.items || data.result || [];
      if (!items.length) {
        container.className = 'empty-state';
        container.textContent = 'Tidak ada cuti menunggu.';
        return;
      }
      container.className = '';
      container.innerHTML = items.map(renderLeaveCard).join('');
      attachLeaveHandlers(container);
    } else if (sub === 'lembur') {
      const data = await api('listOvertimeRequests', { status: 'PENDING', pageSize: 200 });
      const items = data.items || data.result || [];
      if (!items.length) {
        container.className = 'empty-state';
        container.textContent = 'Tidak ada lembur menunggu.';
        return;
      }
      container.className = '';
      container.innerHTML = items.map(renderOvertimeCard).join('');
      attachOvertimeHandlers(container);
    }
  } catch (e) {
    if (handleAuthError(e)) return;
    container.className = '';
    container.innerHTML = '<div class="error-box">Gagal: ' + esc(e.message) + '</div>';
    console.error('loadApproval', e);
  }
}

function renderPermissionCard(item) {
  const typeLabels = { SICK: 'Sakit', PERSONAL: 'Keperluan Pribadi', EMERGENCY: 'Darurat', OTHER: 'Lainnya' };
  const typeLabel = typeLabels[item.permissionType] || item.permissionType || '—';
  const noAction = state.isCeo;
  return '<div class="approve-card">' +
    '<div class="approve-head">' +
      '<div>' +
        '<div class="approve-name">' + esc(item.employeeNameSnapshot || item.employeeName || '—') + '</div>' +
        '<div class="approve-meta">' + esc(typeLabel) + ' • ' + esc(item.startDate || '') + ' s/d ' + esc(item.endDate || '') + '</div>' +
      '</div>' +
      '<span class="badge badge-warn">Izin</span>' +
    '</div>' +
    '<div class="approve-reason">' + esc(item.reason || '(tanpa alasan)') + '</div>' +
    (noAction ? '' :
      '<div class="approve-actions">' +
        '<button class="btn-success" data-action="approve" data-type="izin" data-id="' + esc(item.requestId) + '">Setujui</button>' +
        '<button class="btn-danger" data-action="reject" data-type="izin" data-id="' + esc(item.requestId) + '">Tolak</button>' +
      '</div>') +
    '</div>';
}

function renderLeaveCard(item) {
  const noAction = state.isCeo;
  return '<div class="approve-card">' +
    '<div class="approve-head">' +
      '<div>' +
        '<div class="approve-name">' + esc(item.employeeNameSnapshot || item.employeeName || '—') + '</div>' +
        '<div class="approve-meta">' + esc(item.startDate || '') + ' s/d ' + esc(item.endDate || '') + ' • ' + (item.totalDays || 0) + ' hari</div>' +
      '</div>' +
      '<span class="badge badge-info">Cuti</span>' +
    '</div>' +
    '<div class="approve-reason">' + esc(item.reason || '(tanpa alasan)') + '</div>' +
    (noAction ? '' :
      '<div class="approve-actions">' +
        '<button class="btn-success" data-action="approve" data-type="cuti" data-id="' + esc(item.requestId) + '">Setujui</button>' +
        '<button class="btn-danger" data-action="reject" data-type="cuti" data-id="' + esc(item.requestId) + '">Tolak</button>' +
      '</div>') +
    '</div>';
}

function renderOvertimeCard(item) {
  const dur = fmtMinutes(item.overtimeMinutes || 0);
  const noAction = state.isCeo;
  return '<div class="approve-card">' +
    '<div class="approve-head">' +
      '<div>' +
        '<div class="approve-name">' + esc(item.employeeName || item.employeeNameSnapshot || '—') + '</div>' +
        '<div class="approve-meta">' + esc(item.date || '') + ' • Masuk ' + fmtTimeOnly(item.checkInTime) + ' • Pulang ' + fmtTimeOnly(item.physicalCheckOutTime) + '</div>' +
      '</div>' +
      '<span class="badge badge-warn">Lembur ' + dur + '</span>' +
    '</div>' +
    '<div class="approve-reason">' + esc(item.reason || '(tanpa alasan)') + '</div>' +
    (noAction ?
      '<div style="font-size:12px; color:#94a3b8; margin-top:8px;">Hanya SUPERADMIN yang dapat memutuskan lembur.</div>' :
      '<div class="approve-actions">' +
        '<button class="btn-success" data-action="approve" data-type="lembur" data-id="' + esc(item.overtimeId) + '">Setujui</button>' +
        '<button class="btn-danger" data-action="reject" data-type="lembur" data-id="' + esc(item.overtimeId) + '">Tolak</button>' +
      '</div>') +
    '</div>';
}

function attachPermissionHandlers(container) {
  container.querySelectorAll('[data-action][data-type="izin"]').forEach(btn => {
    btn.addEventListener('click', () => decidePermission(btn.dataset.id, btn.dataset.action));
  });
}
function attachLeaveHandlers(container) {
  container.querySelectorAll('[data-action][data-type="cuti"]').forEach(btn => {
    btn.addEventListener('click', () => decideLeave(btn.dataset.id, btn.dataset.action));
  });
}
function attachOvertimeHandlers(container) {
  container.querySelectorAll('[data-action][data-type="lembur"]').forEach(btn => {
    btn.addEventListener('click', () => decideOvertime(btn.dataset.id, btn.dataset.action));
  });
}

async function decidePermission(id, action) {
  if (!confirm('Yakin ' + (action === 'approve' ? 'SETUJUI' : 'TOLAK') + ' izin ini?')) return;
  try {
    await api('decidePermissionRequest', {
      requestId: id,
      decision: action === 'approve' ? 'APPROVE' : 'REJECT',
      notes: ''
    });
    toast('Berhasil', 'success');
    loadApproval('izin');
    refreshPendingCounts();
  } catch (e) {
    if (handleAuthError(e)) return;
    toast('Gagal: ' + e.message, 'error');
  }
}

async function decideLeave(id, action) {
  if (!confirm('Yakin ' + (action === 'approve' ? 'SETUJUI' : 'TOLAK') + ' cuti ini?')) return;
  try {
    await api('decideLeaveRequest', {
      requestId: id,
      decision: action === 'approve' ? 'APPROVE' : 'REJECT',
      notes: ''
    });
    toast('Berhasil', 'success');
    loadApproval('cuti');
    refreshPendingCounts();
  } catch (e) {
    if (handleAuthError(e)) return;
    toast('Gagal: ' + e.message, 'error');
  }
}

async function decideOvertime(id, action) {
  if (!confirm('Yakin ' + (action === 'approve' ? 'SETUJUI' : 'TOLAK') + ' lembur ini?')) return;
  try {
    await api('decideOvertimeRequest', {
      overtimeId: id,
      decision: action === 'approve' ? 'APPROVE' : 'REJECT',
      notes: ''
    });
    toast('Berhasil', 'success');
    loadApproval('lembur');
    refreshPendingCounts();
  } catch (e) {
    if (handleAuthError(e)) return;
    toast('Gagal: ' + e.message, 'error');
  }
}

/* ============ Foto ============ */
async function showPhoto(fileId) {
  if (!fileId) return;
  try {
    const data = await api('getPhoto', { fileId: fileId });
    const uri = data.dataUri || ('data:image/jpeg;base64,' + (data.base64 || ''));
    const overlay = $('photo-overlay');
    overlay.innerHTML =
      '<div class="photo-modal">' +
        '<img src="' + uri + '" alt="Foto absensi">' +
        '<button class="photo-close">Tutup</button>' +
      '</div>';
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
