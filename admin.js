/* admin.js v5 — Panel admin lengkap.
 * Tab: Beranda, Monitor, Approval (izin+cuti+lembur),
 *      Proyek, Karyawan, Jabatan, Hari Libur.
 */

var API_URL = 'https://script.google.com/macros/s/AKfycbyiopiu30K0YvWCoYBwYyb7RuK3F27Tczg9LmWwv9pJu2Q2naywG3t2XCqsM9P7tOMP/exec';
var TOKEN_KEY = 'admin_token';

function $(id) { return document.getElementById(id); }

var state = {
  me: null,
  employees: [],
  branches: [],
  detailEmployeeId: null,
  posEmployeeId: null,
  editingBranchId: null,
  decision: null
};

/* ================= UTIL ================= */

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function pad2(n) { return String(n).padStart(2, '0'); }

function nowHHMM() {
  var d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function fmtTime(v) {
  if (!v) return '—';
  var m = String(v).trim().match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return String(v);
  return pad2(m[1]) + ':' + m[2];
}
function fmtDuration(min) {
  min = Number(min) || 0;
  if (min >= 60) return Math.floor(min / 60) + ' jam ' + (min % 60) + ' mnt';
  return min + ' menit';
}
function fmtDateId(yyyymmdd) {
  var days = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
  var months = ['Januari','Februari','Maret','April','Mei','Juni',
                'Juli','Agustus','September','Oktober','November','Desember'];
  var d = new Date(yyyymmdd + 'T00:00:00');
  if (isNaN(d.getTime())) return yyyymmdd;
  return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
}

var toastTimer = null;
function toast(msg, type) {
  var t = $('toast');
  t.textContent = msg;
  t.className = 'toast show ' + (type || 'info');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ t.className = 'toast'; }, 3500);
}

/* ================= API ================= */

function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }

function api(action, payload) {
  return fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: action, token: getToken(), payload: payload || {} })
  }).then(function(res){ return res.json(); })
    .then(function(data){
      if (!data.ok) {
        var err = new Error((data.error && data.error.message) || 'Gagal');
        err.code = data.error && data.error.code;
        throw err;
      }
      return data.data;
    });
}

function itemsOf(res) {
  if (Array.isArray(res)) return res;
  return (res && res.items) || [];
}

/* ================= LOGIN / LOGOUT ================= */

function bindLogin() {
  var form = $('admin-login-form');
  if (!form) return;
  form.addEventListener('submit', function(ev){
    ev.preventDefault();
    var btn = $('admin-login-btn');
    btn.disabled = true;
    btn.textContent = 'Masuk...';
    api('login', {
      username: $('admin-login-username').value.trim(),
      password: $('admin-login-password').value
    }).then(function(res){
      localStorage.setItem(TOKEN_KEY, res.token);
      location.reload();
    }).catch(function(e){
      $('admin-login-error').textContent = e.message;
      $('admin-login-error').classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Masuk';
    });
  });
}

function init() {
  bindLogin();
  $('admin-logout').addEventListener('click', function(){
    api('logout', {}).catch(function(){});
    localStorage.removeItem(TOKEN_KEY);
    location.reload();
  });

  var tabs = document.querySelectorAll('.admin-tab');
  tabs.forEach(function(t){
    t.addEventListener('click', function(){ switchTab(t.dataset.tab); });
  });

  api('me', {}).then(function(me){
    state.me = me;
   if (me.systemRole !== 'SUPERADMIN' && me.systemRole !== 'CEO') {
  document.body.innerHTML =
    '<div style="padding:40px;text-align:center;color:#64748b;">' +
    'Hanya SUPERADMIN dan CEO yang boleh membuka panel ini.</div>';
  return;
}

// Aktifkan mode read-only untuk CEO
if (me.systemRole === 'CEO') {
  document.body.classList.add('read-only');

  // Sembunyikan tab Laporan (khusus SUPERADMIN)
  var reportTab = document.querySelector('[data-tab="report"]');
  if (reportTab) reportTab.style.display = 'none';
}
    $('admin-user-name').textContent = me.employeeName;
    $('admin-user-role').textContent = me.systemRole;
    afterLogin();
  }).catch(function(){
    showLoginScreen();
  });
}

function showLoginScreen() {
  document.querySelector('.admin-main').innerHTML =
    '<div class="card att-card" style="max-width:360px;margin:60px auto;">' +
    '<h2 style="margin:0 0 12px;color:#1e3a5f;">Login Admin</h2>' +
    '<div id="admin-login-error" class="error-box hidden" style="margin-bottom:10px;"></div>' +
    '<form id="admin-login-form">' +
    '<div class="form-grid">' +
    '<div style="grid-column:1/-1;"><label>Username</label>' +
    '<input type="text" id="admin-login-username" autocomplete="username"></div>' +
    '<div style="grid-column:1/-1;"><label>Password</label>' +
    '<input type="password" id="admin-login-password" autocomplete="current-password"></div>' +
    '</div>' +
    '<button class="btn-primary" id="admin-login-btn" type="submit" style="width:100%;padding:10px;">Masuk</button>' +
    '</form></div>';
  bindLogin();
}

function afterLogin() {
  $('monitor-date').value = todayStr();
  $('hol-year').value = new Date().getFullYear();

  $('monitor-refresh').addEventListener('click', loadMonitor);
  $('ap-type').addEventListener('change', loadApprovals);
  $('ap-status').addEventListener('change', loadApprovals);
  $('br-filter').addEventListener('change', loadBranches);
  $('br-add').addEventListener('click', openBranchCreate);
  $('branch-cancel').addEventListener('click', function(){ $('branch-overlay').classList.remove('show'); });
  $('branch-save').addEventListener('click', saveBranch);
  $('emp-filter').addEventListener('change', loadEmployees);
  $('emp-refresh').addEventListener('click', loadEmployees);
  $('emp-add').addEventListener('click', function(){ $('emp-overlay').classList.add('show'); });
  $('emp-cancel').addEventListener('click', function(){ $('emp-overlay').classList.remove('show'); });
  $('emp-save').addEventListener('click', saveNewEmployee);
  $('pos-employee').addEventListener('change', function(){
    state.posEmployeeId = this.value;
    loadPositionsPanel();
  });
  $('hol-refresh').addEventListener('click', loadHolidays);
  $('hol-add').addEventListener('click', addHoliday);

  $('decision-cancel').addEventListener('click', closeDecision);
  $('decision-approve').addEventListener('click', function(){ sendDecision('APPROVED'); });
  $('decision-reject').addEventListener('click', function(){ sendDecision('REJECTED'); });

  loadDashboard();
}

/* ================= TAB ================= */

function switchTab(name) {
  document.querySelectorAll('.admin-tab').forEach(function(t){
    t.classList.toggle('active', t.dataset.tab === name);
  });
  document.querySelectorAll('.admin-section').forEach(function(s){
    s.classList.toggle('active', s.id === 'tab-' + name);
  });
  window.scrollTo(0, 0);
  if (name === 'beranda') loadDashboard();
  if (name === 'monitor') loadMonitor();
  if (name === 'approvals') loadApprovals();
  if (name === 'branches') loadBranches();
  if (name === 'employees') { loadEmployees(); ensureBranchesLoaded(); }
  if (name === 'positions') loadPositionsTab();
  if (name === 'holidays') loadHolidays();
}

/* ================= BERANDA ================= */

function loadDashboard() {
  var d = new Date();
  var days = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
  var months = ['Januari','Februari','Maret','April','Mei','Juni',
                'Juli','Agustus','September','Oktober','November','Desember'];
  $('beranda-date').textContent = days[d.getDay()] + ', ' + d.getDate() + ' ' +
    months[d.getMonth()] + ' ' + d.getFullYear();
  var h = d.getHours();
  $('beranda-greeting').textContent = h < 11 ? 'Selamat pagi,'
    : h < 15 ? 'Selamat siang,' : h < 18 ? 'Selamat sore,' : 'Selamat malam,';
  $('beranda-name').textContent = state.me.employeeName;

  $('beranda-content').innerHTML = '<div class="loading-spinner">Memuat...</div>';

  Promise.all([
    api('getDashboardSummary', {}),
    api('getDailyAttendance', { date: todayStr() })
  ]).then(function(results){
    var summary = results[0] || {};
    var daily = results[1] || {};

    $('stat-total').textContent = summary.totalActiveUsers != null ? summary.totalActiveUsers : '—';
    $('stat-hadir').textContent = summary.presentToday != null ? summary.presentToday : '—';
    $('stat-belum').textContent = summary.notYetCheckIn != null ? summary.notYetCheckIn : '—';
    $('stat-telat').textContent = summary.lateToday != null ? summary.lateToday : '—';
    $('beranda-updated').textContent = 'Update ' + nowHHMM();

    var items = daily.result || [];
    if (!items.length) {
      $('beranda-content').innerHTML =
        '<div class="empty-state">Belum ada karyawan wajib absen hari ini.</div>';
      return;
    }
    $('beranda-content').innerHTML =
      '<div class="att-list">' + items.map(renderAttCard).join('') + '</div>';
  }).catch(function(e){
    $('beranda-content').innerHTML =
      '<div class="error-box"><strong>Gagal memuat:</strong> ' + esc(e.message) + '</div>';
  });
}

function renderAttCard(raw) {
  var r = normalizeAttendanceRow_(raw);
  if (!r) return '';

  var btns = [];
  if (r.checkInPhotoFileId) {
    btns.push('<button class="photo-btn" data-photo="' + esc(r.checkInPhotoFileId) + '">Foto Masuk</button>');
  }
  if (r.checkOutPhotoFileId) {
    btns.push('<button class="photo-btn" data-photo="' + esc(r.checkOutPhotoFileId) + '">Foto Pulang</button>');
  }
  var photos = btns.length ? '<div class="att-photos">' + btns.join('') + '</div>' : '';

  var overtimeHtml = '';
  if (r.overtimeMinutes > 0) {
    var otLabel = r.overtimeApprovalStatus === 'APPROVED' ? 'disetujui'
                : r.overtimeApprovalStatus === 'REJECTED' ? 'ditolak'
                : 'menunggu';
    overtimeHtml =
      '<div class="att-time">' +
      '<span class="att-label">Lembur</span>' +
      '<span class="att-val ap-min">' + fmtDuration(r.overtimeMinutes) +
      ' <small>(' + otLabel + ')</small></span>' +
      '</div>';
  }

  // Bagian Badge Status (Hadir/Telat/Belum Absen)
  return '<div class="att-card">' +
    '<div class="att-card-head">' +
      '<span class="att-name">' + esc(r.employeeName || '—') + '</span>' +
      '<span class="badge ' + badgeClassForStatus_(r.overallStatus) + '">' +
      esc(labelForStatus_(r.overallStatus)) + '</span>' +
    '</div>' +
    '<div class="att-branch">' + esc(r.checkInBranchName || '') + '</div>' +
    '<div class="att-times">' +
      '<div class="att-time"><span class="att-label">Masuk</span>' +
        '<span class="att-val">' + fmtTime(r.checkInTime) + '</span></div>' +
      '<div class="att-time"><span class="att-label">Pulang</span>' +
        '<span class="att-val">' + fmtTime(r.checkOutTime) + '</span></div>' +
      (r.lateMinutes > 0
        ? '<div class="att-time"><span class="att-label">Telat</span>' +
          '<span class="att-val ap-min">' + r.lateMinutes + ' mnt</span></div>'
        : '') +
      overtimeHtml +
    '</div>' + photos + '</div>';
}


/* ================= MONITOR ================= */

function loadMonitor() {
  var date = $('monitor-date').value || todayStr();
  $('monitor-content').innerHTML = '<div class="loading-spinner">Memuat...</div>';
  api('getDailyAttendance', { date: date }).then(function(res){
    $('monitor-updated').textContent = 'Update ' + nowHHMM();
    var items = (res && res.result) || [];
    if (!items.length) {
      $('monitor-content').innerHTML =
        '<div class="empty-state">Tidak ada absensi pada tanggal ini.</div>';
      return;
    }
    $('monitor-content').innerHTML =
      '<div class="att-list">' + items.map(renderAttCard).join('') + '</div>';
  }).catch(function(e){
    $('monitor-content').innerHTML =
      '<div class="error-box"><strong>Gagal memuat:</strong> ' + esc(e.message) + '</div>';
  });
}


/* ================= APPROVAL GABUNGAN ================= */

function loadApprovals() {
  var type = $('ap-type').value;
  var status = $('ap-status').value;
  $('approvals-content').innerHTML = '<div class="loading-spinner">Memuat...</div>';

  var jobs = [];
  if (type === 'ALL' || type === 'OVERTIME') jobs.push(
    api('listOvertimeRequests', { status: status }).then(function(res){
      return itemsOf(res).map(function(r){ return normalizeOvertime_(r); });
    })
  );
  if (type === 'ALL' || type === 'LEAVE') jobs.push(
    api('listLeaveRequests', { status: status }).then(function(res){
      return itemsOf(res).map(function(r){ return normalizeLeave_(r); });
    })
  );
  if (type === 'ALL' || type === 'PERMISSION') jobs.push(
    api('listPermissionRequests', { status: status }).then(function(res){
      return itemsOf(res).map(function(r){ return normalizePermission_(r); });
    })
  );

  Promise.all(jobs).then(function(results){
    var all = [];
    results.forEach(function(arr){ all = all.concat(arr); });
    all.sort(function(a,b){ return String(b.createdAt).localeCompare(String(a.createdAt)); });
    if (!all.length) {
      $('approvals-content').innerHTML = '<div class="empty-state">Tidak ada pengajuan dengan filter ini.</div>';
      return;
    }
    $('approvals-content').innerHTML = '<div class="ap-list">' + all.map(renderApprovalCard).join('') + '</div>';
  }).catch(function(e){
    $('approvals-content').innerHTML = '<div class="error-box"><strong>Gagal memuat:</strong> ' + esc(e.message) + '</div>';
  });
}

function normalizeOvertime_(r) {
  return {
    kind: 'OVERTIME', kindLabel: 'Lembur',
    id: r.overtimeId, name: r.employeeNameSnapshot, date: r.date,
    createdAt: r.createdAt, status: r.status,
    metrics: [
      ['Masuk', fmtTime(r.checkInTime)],
      ['Pulang', fmtTime(r.physicalCheckOutTime)],
      ['Lembur', fmtDuration(r.overtimeMinutes)]
    ],
    reason: r.reason,
    decisionNotes: r.decisionNotes,
    decidedBy: r.decidedByNameSnapshot, decidedAt: r.decidedAt,
    idField: 'overtimeId'
  };
}
function normalizeLeave_(r) {
  return {
    kind: 'LEAVE', kindLabel: 'Cuti',
    id: r.requestId, name: r.employeeNameSnapshot, date: r.startDate + ' s/d ' + r.endDate,
    createdAt: r.createdAt, status: r.status,
    metrics: [
      ['Mulai', r.startDate], ['Selesai', r.endDate],
      ['Hari kerja', r.totalDays]
    ],
    reason: r.reason,
    decisionNotes: r.decisionNotes,
    decidedBy: r.decidedByUserId, decidedAt: r.decidedAt,
    idField: 'requestId'
  };
}
function normalizePermission_(r) {
  var typeMap = { SICK:'Sakit', PERSONAL:'Izin Pribadi', EMERGENCY:'Darurat', OTHER:'Lainnya' };
  return {
    kind: 'PERMISSION', kindLabel: 'Izin / ' + (typeMap[r.permissionType] || r.permissionType),
    id: r.requestId, name: r.employeeNameSnapshot, date: r.startDate + ' s/d ' + r.endDate,
    createdAt: r.createdAt, status: r.status,
    metrics: [
      ['Mulai', r.startDate], ['Selesai', r.endDate],
      ['Jenis', typeMap[r.permissionType] || r.permissionType]
    ],
    reason: r.reason,
    attachmentFileId: r.attachmentFileId,
    decisionNotes: r.decisionNotes || '',
    decidedBy: r.decidedByNameSnapshot || '', decidedAt: r.decidedAt || '',
    idField: 'requestId'
  };
}

function renderApprovalCard(r) {
  var stClass = r.status === 'PENDING' ? 'pending' : r.status === 'APPROVED' ? 'approved' : 'rejected';
  var stLabel = r.status === 'PENDING' ? 'Menunggu' : r.status === 'APPROVED' ? 'Disetujui' : 'Ditolak';
  var metrics = r.metrics.map(function(m){
    return '<div class="ap-time"><span class="ap-label">' + esc(m[0]) + '</span>' +
      '<span class="ap-val' + (m[0] === 'Lembur' ? ' ap-min' : '') + '">' + esc(m[1]) + '</span></div>';
  }).join('');
  var reason = r.reason ? '<div class="ap-reason">💬 ' + esc(r.reason) + '</div>' : '';
  var attach = r.attachmentFileId
    ? '<button class="photo-btn" data-photo="' + esc(r.attachmentFileId) + '">Lihat Lampiran</button>' : '';
  var actions = r.status === 'PENDING'
    ? '<div class="ap-actions">' +
      '<button class="btn-green" data-decide="APPROVED" data-kind="' + r.kind + '" data-id="' + esc(r.id) + '" data-name="' + esc(r.name) + '">ACC</button>' +
      '<button class="btn-red" data-decide="REJECTED" data-kind="' + r.kind + '" data-id="' + esc(r.id) + '" data-name="' + esc(r.name) + '">TOLAK</button>' +
      '</div>'
    : '<div class="ap-decided">Diputuskan: ' + esc(r.decidedBy || '—') +
      (r.decidedAt ? ' · ' + esc(r.decidedAt) : '') +
      (r.decisionNotes ? '<br>Catatan: ' + esc(r.decisionNotes) : '') + '</div>';
  return '<div class="ap-card ' + stClass + '">' +
    '<div class="ap-head"><span class="ap-name">' + esc(r.name) + '</span>' +
    '<span><span class="badge badge-blue">' + esc(r.kindLabel) + '</span> ' +
    '<span class="badge ' + (r.status === 'PENDING' ? 'badge-warn' : r.status === 'APPROVED' ? 'badge-ok' : 'badge-neutral') + '">' + stLabel + '</span></span></div>' +
    '<div class="ap-date">' + esc(r.date) + '</div>' +
    '<div class="ap-times">' + metrics + '</div>' +
    reason + attach + actions + '</div>';
}

function openDecision(kind, id, name, decision) {
  var labels = { OVERTIME:'lembur', LEAVE:'cuti', PERMISSION:'izin' };
  state.decision = { kind: kind, id: id, decision: decision };
  $('decision-title').textContent = (decision === 'APPROVED' ? 'Setujui ' : 'Tolak ') + labels[kind] + '?';
  $('decision-sub').textContent = 'Pengajuan milik ' + name + '.';
  $('decision-notes').value = '';
  $('decision-overlay').classList.add('show');
}
function closeDecision() {
  $('decision-overlay').classList.remove('show');
  state.decision = null;
}

function sendDecision() {
  if (!state.decision) return;
  var d = state.decision;
  var notes = $('decision-notes').value.trim();
  var payload = { decision: d.decision, notes: notes };
  payload[d.kind === 'OVERTIME' ? 'overtimeId' : 'requestId'] = d.id;
  var action = d.kind === 'OVERTIME' ? 'decideOvertimeRequest'
             : d.kind === 'LEAVE' ? 'decideLeaveRequest'
             : 'decidePermissionRequest';

  $('decision-approve').disabled = true;
  $('decision-reject').disabled = true;
  api(action, payload).then(function(){
    closeDecision();
    toast(d.decision === 'APPROVED' ? 'Pengajuan disetujui.' : 'Pengajuan ditolak.', 'success');
    loadApprovals();
  }).catch(function(e){
    toast('Gagal: ' + e.message, 'error');
  }).finally(function(){
    $('decision-approve').disabled = false;
    $('decision-reject').disabled = false;
  });
}

/* ================= PROYEK ================= */

function ensureBranchesLoaded() {
  if (state.branches.length) return;
  api('listBranches', {}).then(function(res){
    state.branches = itemsOf(res);
  }).catch(function(){});
}

function loadBranches() {
  $('branches-content').innerHTML = '<div class="loading-spinner">Memuat...</div>';
  var filter = $('br-filter').value;
  var p = filter
    ? api('listBranches', { status: filter }).then(function(r){ return itemsOf(r); })
    : Promise.all([
        api('listBranches', { status: 'ACTIVE' }),
        api('listBranches', { status: 'INACTIVE' })
      ]).then(function(rs){ return itemsOf(rs[0]).concat(itemsOf(rs[1])); });

  p.then(function(items){
    state.branches = items.filter(function(b){ return b.status === 'ACTIVE'; });
    if (!items.length) {
      $('branches-content').innerHTML = '<div class="empty-state">Belum ada proyek.</div>';
      return;
    }
    $('branches-content').innerHTML = items.map(renderBranchCard).join('');
  }).catch(function(e){
    $('branches-content').innerHTML = '<div class="error-box"><strong>Gagal memuat:</strong> ' + esc(e.message) + '</div>';
  });
}

function renderBranchCard(b) {
  return '<div class="br-card">' +
    '<div class="emp-head"><span class="br-name">' + esc(b.branchName) + '</span>' +
    '<span class="badge ' + (b.status === 'ACTIVE' ? 'badge-ok' : 'badge-neutral') + '">' +
    (b.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif') + '</span></div>' +
    '<div class="br-meta">' + esc(b.address || 'Tanpa alamat') + '<br>' +
    'Lat ' + esc(b.latitude) + ', Lng ' + esc(b.longitude) + ' · Radius ' + esc(b.radiusMeters) + ' m</div>' +
    '<div class="br-actions">' +
    '<button class="btn-ghost" data-branch-edit="' + esc(b.branchId) + '">Edit</button>' +
    '<button class="btn-ghost" data-branch-toggle="' + esc(b.branchId) + '" data-branch-status="' + esc(b.status) + '">' +
    (b.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan') + '</button>' +
    '</div></div>';
}

function openBranchCreate() {
  state.editingBranchId = null;
  $('branch-title').textContent = 'Proyek Baru';
  $('bf-name').value = ''; $('bf-address').value = '';
  $('bf-lat').value = ''; $('bf-lng').value = ''; $('bf-radius').value = 50;
  $('branch-overlay').classList.add('show');
}

function openBranchEdit(branchId) {
  var b = state.branches.find(function(x){ return x.branchId === branchId; });
  if (!b) return;
  state.editingBranchId = branchId;
  $('branch-title').textContent = 'Edit Proyek';
  $('bf-name').value = b.branchName; $('bf-address').value = b.address;
  $('bf-lat').value = b.latitude; $('bf-lng').value = b.longitude;
  $('bf-radius').value = b.radiusMeters;
  $('branch-overlay').classList.add('show');
}

function saveBranch() {
  var payload = {
    branchName: $('bf-name').value.trim(),
    address: $('bf-address').value.trim(),
    latitude: $('bf-lat').value.trim(),
    longitude: $('bf-lng').value.trim(),
    radiusMeters: $('bf-radius').value
  };
  if (!payload.branchName) { toast('Nama proyek wajib diisi.', 'error'); return; }
  var p = state.editingBranchId
    ? api('updateBranch', { branchId: state.editingBranchId, patch: payload })
    : api('createBranch', payload);
  p.then(function(){
    $('branch-overlay').classList.remove('show');
    toast('Proyek tersimpan.', 'success');
    loadBranches();
  }).catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
}

/* ================= KARYAWAN ================= */

function loadEmployees() {
  $('employees-content').innerHTML = '<div class="loading-spinner">Memuat...</div>';
  var payload = {
    status: $('emp-filter').value || undefined,
    search: $('emp-search').value.trim() || undefined,
    page: 1, pageSize: 200
  };
  api('listUsers', payload).then(function(res){
    state.employees = itemsOf(res);
    if (!state.employees.length) {
      $('employees-content').innerHTML = '<div class="empty-state">Tidak ada karyawan.</div>';
      return;
    }
    $('employees-content').innerHTML = state.employees.map(renderEmployeeCard).join('');
  }).catch(function(e){
    $('employees-content').innerHTML = '<div class="error-box"><strong>Gagal memuat:</strong> ' + esc(e.message) + '</div>';
  });
}

function renderEmployeeCard(u) {
  var roleMap = { SUPERADMIN:'Super Admin', CEO:'CEO', ADMIN:'Admin', EMPLOYEE:'Karyawan' };
  return '<div class="emp-card" id="emp-card-' + esc(u.employeeId) + '">' +
    '<div class="emp-head"><span class="emp-name">' + esc(u.employeeName) + '</span>' +
    '<span><span class="badge badge-blue">' + esc(roleMap[u.systemRole] || u.systemRole) + '</span> ' +
    '<span class="badge ' + (u.accountStatus === 'ACTIVE' ? 'badge-ok' : 'badge-red') + '">' +
    (u.accountStatus === 'ACTIVE' ? 'Aktif' : 'Nonaktif') + '</span>' +
    (u.attendanceRequired ? ' <span class="badge badge-warn">Wajib Absen</span>' : '') +
    '</span></div>' +
    '<div class="emp-meta">@' + esc(u.username) + (u.phone ? ' · ' + esc(u.phone) : '') + ' · ' + esc(u.employeeId) + '</div>' +
    '<div class="emp-actions">' +
    '<button class="btn-ghost" data-emp-detail="' + esc(u.employeeId) + '">Kelola</button>' +
    '<button class="btn-ghost" data-emp-status="' + esc(u.employeeId) + '" data-emp-cur="' + esc(u.accountStatus) + '">' +
    (u.accountStatus === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan') + '</button>' +
    '</div><div class="emp-detail" id="emp-detail-' + esc(u.employeeId) + '" style="display:none;"></div></div>';
}

function toggleEmployeeDetail(employeeId) {
  var panel = $('emp-detail-' + employeeId);
  if (!panel) return;
  if (panel.style.display !== 'none') { panel.style.display = 'none'; return; }
  panel.style.display = 'block';
  panel.innerHTML = '<div class="loading-spinner">Memuat detail...</div>';
  state.detailEmployeeId = employeeId;
  api('getUserDetail', { employeeId: employeeId }).then(function(d){
    renderEmployeeDetail(panel, d);
  }).catch(function(e){
    panel.innerHTML = '<div class="error-box">Gagal memuat detail: ' + esc(e.message) + '</div>';
  });
}

function renderEmployeeDetail(panel, d) {
  var posChips = d.positions.length
    ? d.positions.map(function(p){
        return '<span class="chip">' + esc(p.positionName || p.positionCode) +
          (p.isOperational ? ' <span class="chip-star" title="Operasional">●</span>' : '') +
          '<button class="chip-x" data-pos-remove="' + esc(p.id) + '" title="Hapus jabatan">✕</button></span>';
      }).join('')
    : '<span class="detail-msg">Belum ada jabatan.</span>';

  var brChips = d.branches.length
    ? d.branches.map(function(b){
        return '<span class="chip">' + (b.isPrimary ? '<span class="chip-star">★</span> ' : '') + esc(b.branchName) +
          (b.isPrimary ? '' : '<button class="chip-x" data-eb-primary="' + esc(b.id) + '" title="Jadikan utama">★</button>') +
          '<button class="chip-x" data-eb-remove="' + esc(b.id) + '" title="Hapus penugasan">✕</button></span>';
      }).join('')
    : '<span class="detail-msg">Belum ditugaskan di proyek mana pun.</span>';

  var brOptions = state.branches.map(function(b){
    var taken = d.branches.some(function(x){ return x.branchId === b.branchId; });
    return '<option value="' + esc(b.branchId) + '"' + (taken ? ' disabled' : '') + '>' +
      esc(b.branchName) + (taken ? ' (sudah)' : '') + '</option>';
  }).join('');

  panel.innerHTML =
    '<h4>Jabatan (● = operasional / wajib absen)</h4>' +
    '<div class="chip-list">' + posChips + '</div>' +
    '<div class="inline-form">' +
    '<input type="text" id="pos-code-' + d.employeeId + '" list="pos-codes" placeholder="Kode jabatan" style="width:150px;">' +
    '<input type="text" id="pos-name-' + d.employeeId + '" placeholder="Nama jabatan (opsional)" style="width:180px;">' +
    '<label style="font-size:12px;font-weight:600;"><input type="checkbox" id="pos-op-' + d.employeeId + '"> Operasional</label>' +
    '<button class="btn-primary btn-sm" data-pos-add="' + d.employeeId + '">Tambah Jabatan</button>' +
    '</div>' +
    '<h4>Proyek yang diizinkan (★ = utama)</h4>' +
    '<div class="chip-list">' + brChips + '</div>' +
    '<div class="inline-form">' +
    '<select id="eb-branch-' + d.employeeId + '">' + brOptions + '</select>' +
    '<button class="btn-primary btn-sm" data-eb-assign="' + d.employeeId + '">Tugaskan</button>' +
    '</div>' +
    '<h4>Edit Akun</h4>' +
    '<div class="form-grid">' +
    '<div><label>Nama</label><input type="text" id="ed-name-' + d.employeeId + '" value="' + esc(d.employeeName) + '"></div>' +
    '<div><label>No. HP</label><input type="text" id="ed-phone-' + d.employeeId + '" value="' + esc(d.phone) + '"></div>' +
    '<div><label>Role</label><select id="ed-role-' + d.employeeId + '">' +
    ['EMPLOYEE','ADMIN','CEO','SUPERADMIN'].map(function(r){
      return '<option value="' + r + '"' + (d.systemRole === r ? ' selected' : '') + '>' + r + '</option>';
    }).join('') +
    '</select></div></div>' +
    '<div class="inline-form"><button class="btn-primary btn-sm" data-emp-save="' + d.employeeId + '">Simpan Perubahan</button></div>';

  ensurePosDatalist();
}

function ensurePosDatalist() {
  if ($('pos-codes')) return;
  var dl = document.createElement('datalist');
  dl.id = 'pos-codes';
  dl.innerHTML = ['EMPLOYEE','ADMIN','CEO','SUPERADMIN','LOGISTIK','PURCHASING','SUPIR']
    .map(function(c){ return '<option value="' + c + '">'; }).join('');
  document.body.appendChild(dl);
}

function saveNewEmployee() {
  var payload = {
    employeeName: $('ef-name').value.trim(),
    username: $('ef-username').value.trim().toLowerCase(),
    phone: $('ef-phone').value.trim(),
    systemRole: $('ef-role').value
  };
  if (!payload.employeeName || !payload.username) {
    toast('Nama dan username wajib diisi.', 'error'); return;
  }
  api('createUser', payload).then(function(res){
    $('emp-overlay').classList.remove('show');
    alert('Akun dibuat.\n\nUsername: ' + res.username +
          '\nPassword sementara: ' + res.tempPassword +
          '\n\nCatat sekarang, password ini hanya ditampilkan sekali.');
    loadEmployees();
  }).catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
}

function saveEmployeeEdit(employeeId) {
  var payload = {
    employeeId: employeeId,
    patch: {
      employeeName: $('ed-name-' + employeeId).value.trim(),
      phone: $('ed-phone-' + employeeId).value.trim(),
      systemRole: $('ed-role-' + employeeId).value
    }
  };
  api('updateUser', payload).then(function(){
    toast('Perubahan tersimpan.', 'success');
    loadEmployees();
  }).catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
}

/* ================= JABATAN (tab) ================= */

function loadPositionsTab() {
  if (!state.employees.length) {
    api('listUsers', { page: 1, pageSize: 200 }).then(function(res){
      state.employees = itemsOf(res);
      fillEmployeeSelect();
    }).catch(function(e){
      $('positions-content').innerHTML =
        '<div class="error-box">Gagal memuat karyawan: ' + esc(e.message) + '</div>';
    });
  } else {
    fillEmployeeSelect();
  }
}

function fillEmployeeSelect() {
  var sel = $('pos-employee');
  var current = state.posEmployeeId;
  sel.innerHTML = '<option value="">Pilih karyawan</option>' +
    state.employees.map(function(u){
      return '<option value="' + esc(u.employeeId) + '">' +
        esc(u.employeeName) + ' (@' + esc(u.username) + ')</option>';
    }).join('');
  if (current) sel.value = current;
  if (sel.value) loadPositionsPanel();
}

function loadPositionsPanel() {
  var box = $('positions-content');
  if (!state.posEmployeeId) {
    box.className = 'empty-state';
    box.textContent = 'Pilih karyawan di atas.';
    return;
  }
  box.className = '';
  box.innerHTML = '<div class="loading-spinner">Memuat jabatan...</div>';

  api('listEmployeePositions', { employeeId: state.posEmployeeId })
    .then(function(res){
      var items = itemsOf(res);
      var emp = state.employees.find(function(u){
        return u.employeeId === state.posEmployeeId;
      });
      var empName = emp ? emp.employeeName : state.posEmployeeId;

      var rows = items.length
        ? items.map(function(p){
            return '<div class="hol-row">' +
              '<div><div class="hol-name">' + esc(p.positionName || p.positionCode) + '</div>' +
              '<div class="hol-sub">Kode: ' + esc(p.positionCode) +
              (p.isOperational ? ' · operasional (wajib absen)' : ' · non-operasional') +
              '</div></div>' +
              '<button class="btn-danger-ghost btn-sm" data-pos-remove="' + esc(p.id) + '">Hapus</button>' +
              '</div>';
          }).join('')
        : '<div class="empty-state">Karyawan ini belum punya jabatan.</div>';

      box.innerHTML =
        '<div class="section-title" style="margin-top:0;">Jabatan: ' + esc(empName) + '</div>' +
        rows +
        '<div class="card att-card" style="margin-top:12px;">' +
        '<div class="form-grid" style="grid-template-columns:1fr 1fr auto;align-items:end;">' +
        '<div><label>Kode jabatan</label>' +
        '<input type="text" id="pos-new-code" list="pos-codes" placeholder="Contoh: SUPIR"></div>' +
        '<div><label>Nama jabatan (opsional)</label>' +
        '<input type="text" id="pos-new-name" placeholder="Contoh: Supir"></div>' +
        '<div><button class="btn-green" id="pos-new-add">Tambah</button></div>' +
        '</div>' +
        '<p class="detail-msg">Centang "Operasional" bila jabatan ini wajib absen. ' +
        'Jabatan SUPERADMIN/CEO selalu non-operasional.</p>' +
        '<label style="font-size:13px;font-weight:600;display:flex;gap:6px;align-items:center;">' +
        '<input type="checkbox" id="pos-new-op"> Operasional</label>' +
        '</div>';

      ensurePosDatalist();
      $('pos-new-add').addEventListener('click', addPositionToEmployee);
    })
    .catch(function(e){
      box.innerHTML = '<div class="error-box">Gagal memuat: ' + esc(e.message) + '</div>';
    });
}

function addPositionToEmployee() {
  var code = $('pos-new-code').value.trim().toUpperCase();
  var name = $('pos-new-name').value.trim();
  var op = $('pos-new-op').checked;
  if (!code) { toast('Kode jabatan wajib diisi.', 'error'); return; }

  api('addPosition', {
    employeeId: state.posEmployeeId,
    positionCode: code,
    positionName: name || code,
    isOperational: op
  }).then(function(){
    toast('Jabatan ditambahkan.', 'success');
    loadPositionsPanel();
    state.employees = [];
  }).catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
}

/* ================= HARI LIBUR ================= */

function loadHolidays() {
  $('holidays-content').innerHTML = '<div class="loading-spinner">Memuat...</div>';
  var year = $('hol-year').value.trim();
  api('listHolidays', year ? { year: year } : {}).then(function(res){
    var items = itemsOf(res);
    if (!items.length) {
      $('holidays-content').innerHTML =
        '<div class="empty-state">Belum ada hari libur tercatat' +
        (year ? ' pada tahun ' + esc(year) : '') + '.</div>';
      return;
    }
    $('holidays-content').innerHTML = items.map(function(h){
      return '<div class="hol-row">' +
        '<div><div class="hol-date">' + esc(fmtDateId(h.date)) + '</div>' +
        '<div class="hol-name">' + esc(h.name) + '</div>' +
        (h.createdByName ? '<div class="hol-sub">Ditambahkan oleh ' + esc(h.createdByName) + '</div>' : '') +
        '</div>' +
        '<button class="btn-danger-ghost btn-sm" data-hol-remove="' + esc(h.date) + '">Hapus</button>' +
        '</div>';
    }).join('');
  }).catch(function(e){
    $('holidays-content').innerHTML =
      '<div class="error-box">Gagal memuat: ' + esc(e.message) + '</div>';
  });
}

function addHoliday() {
  var date = $('hol-date').value;
  var name = $('hol-name').value.trim();
  if (!date || !name) { toast('Tanggal dan nama liburan wajib diisi.', 'error'); return; }

  var d = new Date(date + 'T00:00:00');
  if (d.getDay() === 0) {
    toast('Hari Minggu sudah otomatis dihitung libur.', 'error');
    return;
  }

  api('addHoliday', { date: date, name: name }).then(function(){
    $('hol-name').value = '';
    toast('Hari libur ditambahkan.', 'success');
    loadHolidays();
  }).catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
}

/* ================= FOTO VIEWER ================= */

function openPhoto(fileId) {
  var overlay = $('photo-overlay');
  overlay.innerHTML =
    '<div class="photo-modal">' +
    '<div class="loading-spinner">Memuat foto...</div>' +
    '<button class="photo-close">Tutup</button>' +
    '</div>';
  overlay.classList.add('show');
  overlay.querySelector('.photo-close').addEventListener('click', closePhoto);

  api('getPhoto', { fileId: fileId }).then(function(res){
    var uri = res.dataUri || res.url || '';
    if (!uri) throw new Error('Foto tidak tersedia.');
    overlay.innerHTML =
      '<div class="photo-modal">' +
      '<img src="' + uri + '" alt="Foto absensi">' +
      '<button class="photo-close">Tutup</button>' +
      '</div>';
    overlay.querySelector('.photo-close').addEventListener('click', closePhoto);
  }).catch(function(e){
    overlay.innerHTML =
      '<div class="photo-modal">' +
      '<div class="error-box">Gagal memuat foto: ' + esc(e.message) + '</div>' +
      '<button class="photo-close">Tutup</button>' +
      '</div>';
    overlay.querySelector('.photo-close').addEventListener('click', closePhoto);
  });
}

function closePhoto() {
  $('photo-overlay').classList.remove('show');
  $('photo-overlay').innerHTML = '';
}

/* ================= EVENT DELEGATION ================= */

document.addEventListener('click', function(ev){
  var t = ev.target;
  if (!t || !t.closest) return;

  var photoBtn = t.closest('[data-photo]');
  if (photoBtn) { openPhoto(photoBtn.dataset.photo); return; }

  var dec = t.closest('[data-decide]');
  if (dec) {
    openDecision(dec.dataset.kind, dec.dataset.id, dec.dataset.name, dec.dataset.decide);
    return;
  }

  var brEdit = t.closest('[data-branch-edit]');
  if (brEdit) { openBranchEdit(brEdit.dataset.branchEdit); return; }
  var brToggle = t.closest('[data-branch-toggle]');
  if (brToggle) {
    var newStatus = brToggle.dataset.branchStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    var label = newStatus === 'ACTIVE' ? 'aktifkan' : 'nonaktifkan';
    if (!confirm('Yakin ' + label + ' proyek ini?')) return;
    api('setBranchStatus', { branchId: brToggle.dataset.branchToggle, status: newStatus })
      .then(function(){ toast('Status proyek diubah.', 'success'); loadBranches(); })
      .catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
    return;
  }

  var empDetail = t.closest('[data-emp-detail]');
  if (empDetail) { toggleEmployeeDetail(empDetail.dataset.empDetail); return; }
  var empStatus = t.closest('[data-emp-status]');
  if (empStatus) {
    var id = empStatus.dataset.empStatus;
    var cur = empStatus.dataset.empCur;
    var newSt = cur === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (!confirm('Yakin ' + (newSt === 'ACTIVE' ? 'aktifkan' : 'nonaktifkan') + ' akun ini?')) return;
    api('setAccountStatus', { employeeId: id, status: newSt })
      .then(function(){ toast('Status akun diubah.', 'success'); loadEmployees(); })
      .catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
    return;
  }
  var empSave = t.closest('[data-emp-save]');
  if (empSave) { saveEmployeeEdit(empSave.dataset.empSave); return; }

  var posAdd = t.closest('[data-pos-add]');
  if (posAdd) { addPositionInline(posAdd.dataset.posAdd); return; }
  var posRemove = t.closest('[data-pos-remove]');
  if (posRemove) {
    if (!confirm('Hapus jabatan ini?')) return;
    api('removePosition', { positionId: posRemove.dataset.posRemove })
      .then(function(){
        toast('Jabatan dihapus.', 'success');
        if ($('tab-positions').classList.contains('active') && state.posEmployeeId) {
          loadPositionsPanel();
        }
        if ($('tab-employees').classList.contains('active')) refreshDetail();
      })
      .catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
    return;
  }

  var ebAssign = t.closest('[data-eb-assign]');
  if (ebAssign) { assignBranchInline(ebAssign.dataset.ebAssign); return; }
  var ebPrimary = t.closest('[data-eb-primary]');
  if (ebPrimary) {
    api('setPrimaryEmployeeBranch', {
      employeeId: state.detailEmployeeId,
      assignmentId: ebPrimary.dataset.ebPrimary
    }).then(function(){ toast('Proyek utama diubah.', 'success'); refreshDetail(); })
      .catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
    return;
  }
  var ebRemove = t.closest('[data-eb-remove]');
  if (ebRemove) {
    if (!confirm('Hapus penugasan proyek ini?')) return;
    api('unassignEmployeeBranch', { assignmentId: ebRemove.dataset.ebRemove })
      .then(function(){ toast('Penugasan dihapus.', 'success'); refreshDetail(); })
      .catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
    return;
  }

  var holRemove = t.closest('[data-hol-remove]');
  if (holRemove) {
    if (!confirm('Hapus hari libur ini?')) return;
    api('removeHoliday', { date: holRemove.dataset.holRemove })
      .then(function(){ toast('Hari libur dihapus.', 'success'); loadHolidays(); })
      .catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
  }
});

function addPositionInline(employeeId) {
  var code = $('pos-code-' + employeeId).value.trim().toUpperCase();
  var name = $('pos-name-' + employeeId).value.trim();
  var op = $('pos-op-' + employeeId).checked;
  if (!code) { toast('Kode jabatan wajib diisi.', 'error'); return; }

  api('addPosition', {
    employeeId: employeeId,
    positionCode: code,
    positionName: name || code,
    isOperational: op
  }).then(function(){
    toast('Jabatan ditambahkan.', 'success');
    refreshDetail();
  }).catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
}

function assignBranchInline(employeeId) {
  var sel = $('eb-branch-' + employeeId);
  if (!sel || !sel.value) { toast('Pilih proyek dulu.', 'error'); return; }

  api('assignEmployeeBranch', {
    employeeId: employeeId,
    branchId: sel.value
  }).then(function(){
    toast('Penugasan ditambahkan.', 'success');
    refreshDetail();
  }).catch(function(e){ toast('Gagal: ' + e.message, 'error'); });
}

function refreshDetail() {
  if (!state.detailEmployeeId) return;
  var panel = $('emp-detail-' + state.detailEmployeeId);
  if (!panel || panel.style.display === 'none') return;
  toggleEmployeeDetail(state.detailEmployeeId);
  toggleEmployeeDetail(state.detailEmployeeId);
}

/* ================= NORMALISASI ABSENSI ================= */

function normalizeAttendanceRow_(raw) {
  if (!raw) return null;

  if (raw.attendance !== undefined) {
    var a = raw.attendance;
    if (!a) {
      return {
        employeeName: raw.employeeName,
        overallStatus: raw.overallStatus || 'ABSENT',
        checkInTime: '', checkOutTime: '',
        checkInPhotoFileId: '', checkOutPhotoFileId: '',
        checkInBranchName: '',
        lateMinutes: 0, overtimeMinutes: 0,
        overtimeApprovalStatus: 'NONE'
      };
    }
    
    // Membaca jam masuk (mendukung format nested & flat)
    var checkIn = '';
    if (a.checkIn && a.checkIn.time) checkIn = a.checkIn.time;
    else if (a.checkInTime) checkIn = a.checkInTime;

    // Membaca jam pulang
    var checkOut = '';
    if (a.checkOut && a.checkOut.time) checkOut = a.checkOut.time;
    else if (a.checkOutTime) checkOut = a.checkOutTime;

    // Membaca foto
    var photoIn = (a.checkIn && a.checkIn.photoFileId) || a.checkInPhotoFileId || '';
    var photoOut = (a.checkOut && a.checkOut.photoFileId) || a.checkOutPhotoFileId || '';

    // Membaca nama proyek
    var branch = (a.checkIn && a.checkIn.branchName) || a.checkInBranchName || '';

    return {
      employeeName: raw.employeeName || a.employeeName || '—',
      overallStatus: raw.overallStatus || a.attendanceStatus || 'ABSENT',
      checkInTime: checkIn,
      checkOutTime: checkOut,
      checkInPhotoFileId: photoIn,
      checkOutPhotoFileId: photoOut,
      checkInBranchName: branch,
      lateMinutes: Number(a.lateMinutes) || 0,
      overtimeMinutes: Number(a.overtimeMinutes) || 0,
      overtimeApprovalStatus: a.overtimeApprovalStatus || 'NONE'
    };
  }

  return {
    employeeName: raw.employeeNameSnapshot || raw.employeeName,
    overallStatus: raw.attendanceStatus,
    checkInTime: raw.checkInTime,
    checkOutTime: raw.checkOutTime,
    checkInPhotoFileId: raw.checkInPhotoFileId,
    checkOutPhotoFileId: raw.checkOutPhotoFileId,
    checkInBranchName: raw.checkInBranchName,
    lateMinutes: Number(raw.lateMinutes) || 0,
    overtimeMinutes: Number(raw.overtimeMinutes) || 0,
    overtimeApprovalStatus: raw.overtimeApprovalStatus || 'NONE'
  };
}

function labelForStatus_(s) {
  var map = {
    'PRESENT': 'Hadir',
    'LATE': 'Telat',
    'EARLY_LEAVE': 'Pulang Awal',
    'LATE_AND_EARLY_LEAVE': 'Telat & Pulang Awal',
    'CHECKED_IN': 'Sudah Masuk',
    'ABSENT': 'Belum Absen'
  };
  return map[s] || s || 'Belum Absen';
}

function badgeClassForStatus_(s) {
  if (s === 'PRESENT') return 'badge-ok';
  if (s === 'CHECKED_IN') return 'badge-blue';
  if (s === 'ABSENT') return 'badge-red';
  if (s === 'LATE' || s === 'EARLY_LEAVE' || s === 'LATE_AND_EARLY_LEAVE') return 'badge-warn';
  return 'badge-neutral';
}

function loadApprovalBadge() {
  Promise.all([
    api('listLeaveRequests', { status: 'PENDING' }),
    api('listPermissionRequests', { status: 'PENDING' }),
    api('listOvertimeRequests', { status: 'PENDING' })
  ]).then(function (results) {
    var total = 0;
    results.forEach(function (r) { total += itemsOf(r).length; });
    var badge = $('approval-badge');
    if (!badge) return;
    if (total > 0) {
      badge.textContent = total;
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }).catch(function () { /* diamkan */ });
}

/* ================= INIT ================= */

document.addEventListener('DOMContentLoaded', init);
