/* admin.js — Panel Admin, versi 5 */

var API_URL = 'https://script.google.com/macros/s/AKfycbyiopiu30K0YvWCoYBwYyb7RuK3F27Tczg9LmWwv9pJu2Q2naywG3t2XCqsM9P7tOMP/exec';
var REQUEST_TIMEOUT_MS = 20000;

var state = {
  token: null,
  user: null,
  isSuperadmin: false,
  isCeo: false,
  canManage: false,
  activeTab: 'beranda',
  approvalSubtab: 'izin',
  pollTimer: null,
  toastTimer: null,
  loaded: {
    beranda: false,
    monitor: false,
    laporan: false,
    approvals: { izin: false, cuti: false, lembur: false }
  },
  cache: {
    monitorItems: [],
    laporanItems: [],
    laporanRange: ''
  },
  pending: { izin: 0, cuti: 0, lembur: 0 }
};

/* ================= HELPER ELEMEN AMAN ================= */

function $(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  var el = $(id);
  if (!el) return false;
  el.textContent = value == null ? '' : String(value);
  return true;
}

function setValue(id, value) {
  var el = $(id);
  if (!el) return false;
  el.value = value == null ? '' : String(value);
  return true;
}

function getValue(id) {
  var el = $(id);
  return el ? String(el.value || '').trim() : '';
}

function onClick(id, fn) {
  var el = $(id);
  if (!el) return false;
  el.addEventListener('click', fn);
  return true;
}

function onChange(id, fn) {
  var el = $(id);
  if (!el) return false;
  el.addEventListener('change', fn);
  return true;
}

function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

/* ================= HELPER FORMAT ================= */

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function fmtTimeOnly(v) {
  if (v === '' || v == null) return '—';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '—';
    return pad2(v.getHours()) + ':' + pad2(v.getMinutes());
  }
  var s = String(v).trim();
  if (!s) return '—';
  var m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) return pad2(m[1]) + ':' + m[2];
  m = s.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m) return pad2(m[1]) + ':' + m[2];
  return s;
}

function fmtDateId(yyyymmdd) {
  var days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var d = new Date(yyyymmdd + 'T00:00:00');
  if (isNaN(d.getTime())) return yyyymmdd;
  return days[d.getDay()] + ', ' + d.getDate() + ' ' +
    months[d.getMonth()] + ' ' + d.getFullYear();
}

function fmtMinutes(m) {
  m = Number(m) || 0;
  if (m <= 0) return '0m';
  if (m < 60) return m + 'm';
  var h = Math.floor(m / 60);
  var r = m % 60;
  return r ? h + 'j ' + r + 'm' : h + 'j';
}

function greetingNow() {
  var h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function nowHHMM() {
  var d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/* ================= TOAST ================= */

function toast(message, type) {
  var node = $('toast');
  if (!node) return;
  node.textContent = message;
  node.className = 'toast show ' + (type || 'info');
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(function () {
    node.className = 'toast';
  }, 3000);
}

/* ================= API ================= */

function api(action, payload) {
  var url = API_URL;
  var body = {
    action: action,
    token: state.token || localStorage.getItem('token') || '',
    payload: payload || {}
  };

  var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var timer = null;
  if (controller) {
    timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
  }

  var options = {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  };
  if (controller) options.signal = controller.signal;

  return fetch(url, options)
    .then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (text) {
        var data;
        try {
          data = JSON.parse(text);
        } catch (err) {
          var parseErr = new Error('Respons backend bukan JSON. Panjang: ' + text.length);
          parseErr.code = 'PARSE';
          throw parseErr;
        }
        if (!data || data.ok !== true) {
          var e = new Error(
            (data && data.error && data.error.message) || 'Permintaan gagal.'
          );
          e.code = (data && data.error && data.error.code) || 'ERROR';
          throw e;
        }
        return data.data;
      });
    })
    .catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'AbortError') {
        var t = new Error('Backend tidak merespons dalam ' +
          (REQUEST_TIMEOUT_MS / 1000) + ' detik.');
        t.code = 'TIMEOUT';
        throw t;
      }
      throw err;
    });
}

function isAuthError(e) {
  return e && (e.code === 'AUTH' || e.code === 'FORBIDDEN');
}

function redirectToLogin() {
  localStorage.removeItem('token');
  location.href = 'index.html';
}

/* ================= CSV ================= */

/**
 * Deteksi separator yang cocok untuk Excel sesuai locale browser.
 * Region Indonesia dan sebagian besar Eropa memakai titik-koma.
 */
function csvSeparator() {
  var lang = (navigator.language || navigator.userLanguage || '').toLowerCase();
  var semiLocales = ['id', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'ru', 'tr', 'vi'];
  for (var i = 0; i < semiLocales.length; i++) {
    if (lang.indexOf(semiLocales[i]) === 0) return ';';
  }
  return ',';
}

/**
 * Unduh CSV dengan separator yang sesuai locale.
 * Baris `sep=X` di awal file adalah direktif Microsoft yang dibaca Excel
 * untuk menentukan pemisah kolom secara eksplisit.
 */
function downloadCsv(filename, rows) {
  var sep = csvSeparator();

  var lines = rows.map(function (row) {
    return row.map(function (v) {
      var s = String(v == null ? '' : v);
      if (s === '') return '';
      // Kutip bila mengandung pemisah, kutip ganda, atau baris baru
      if (s.indexOf(sep) !== -1 || /["\n\r]/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    }).join(sep);
  });

  var csv = lines.join('\r\n');

  // BOM UTF-8 (untuk karakter non-ASCII) + direktif sep (untuk Excel)
  var content = '\ufeffsep=' + sep + '\r\n' + csv;

  var blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
}


/* ================= STATUS RENDER ================= */

function renderLoading(container, label) {
  if (!container) return;
  container.className = 'loading-state';
  container.textContent = label || 'Memuat...';
}

function renderEmpty(container, label) {
  if (!container) return;
  container.className = 'empty-state';
  container.textContent = label;
}

function renderError(container, label) {
  if (!container) return;
  container.className = '';
  container.innerHTML = '<div class="error-box">' + esc(label) + '</div>';
}

/* ================= DATA ABSENSI ================= */

function normalizeAttendanceList(data) {
  if (!data) return [];
  if (Array.isArray(data.result)) return data.result;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.records)) return data.records;
  if (Array.isArray(data)) return data;
  return [];
}

function mapAttendanceEntry(entry) {
  var att = entry && entry.attendance ? entry.attendance : null;
  var ci = (att && att.checkIn) ? att.checkIn : {};
  var co = (att && att.checkOut) ? att.checkOut : {};

  return {
    employeeId: String(entry && entry.employeeId || ''),
    employeeName: String(entry && entry.employeeName || (att && att.employeeNameSnapshot) || '—'),
    branchName: String(ci.branchName || co.branchName || ''),
    checkInTime: ci.time || '',
    checkOutTime: co.time || '',
    checkInPhotoFileId: ci.photoFileId || '',
    checkOutPhotoFileId: co.photoFileId || '',
    checkInReason: ci.reason || '',
    checkOutReason: co.reason || '',
    lateMinutes: Number(att && att.lateMinutes) || 0,
    earlyLeaveMinutes: Number(att && att.earlyLeaveMinutes) || 0,
    overtimeMinutes: Number(att && att.overtimeMinutes) || 0,
    overtimeApprovalStatus: String(att && att.overtimeApprovalStatus || ''),
    overtimeRequestId: String(att && att.overtimeRequestId || ''),
    attendanceStatus: String(att && att.attendanceStatus || ''),
    reviewStatus: String(att && att.reviewStatus || ''),
    effectiveCheckOutTime: String(att && att.effectiveCheckOutTime || ''),
    leaves: entry && entry.leaves ? entry.leaves : [],
    permissions: entry && entry.permissions ? entry.permissions : [],
    hasAttendance: !!att
  };
}

function fetchDaily(dateStr) {
  return api('getDailyAttendance', { date: dateStr }).then(function (data) {
    var list = normalizeAttendanceList(data);
    return list.map(mapAttendanceEntry);
  });
}

/* ================= RENDER KARTU ================= */

function statusBadge(item) {
  if (!item.hasAttendance) {
    return '<span class="badge badge-neutral">Belum absen</span>';
  }
  var s = item.attendanceStatus;
  if (s === 'PRESENT') {
    if (item.lateMinutes > 0) {
      return '<span class="badge badge-ok">Hadir (telat lunas)</span>';
    }
    return '<span class="badge badge-ok">Hadir</span>';
  }
  if (s === 'LATE') return '<span class="badge badge-warn">Telat ' + fmtMinutes(item.lateMinutes) + '</span>';
  if (s === 'EARLY_LEAVE') return '<span class="badge badge-warn">Pulang awal</span>';
  if (s === 'LATE_AND_EARLY_LEAVE') return '<span class="badge badge-warn">Telat dan pulang awal</span>';
  if (s === 'CHECKED_IN') return '<span class="badge badge-info">Sudah masuk</span>';
  if (s === 'ABSENT') return '<span class="badge badge-neutral">Belum absen</span>';
  return '<span class="badge badge-neutral">' + esc(s || '—') + '</span>';
}

function overtimeBadge(item) {
  if (!item.overtimeMinutes || item.overtimeMinutes <= 0) return '';
  var dur = fmtMinutes(item.overtimeMinutes);
  var st = item.overtimeApprovalStatus;
  if (st === 'APPROVED') return '<span class="badge badge-ok">Lembur ' + dur + ' disetujui</span>';
  if (st === 'REJECTED') return '<span class="badge badge-danger">Lembur ditolak</span>';
  if (st === 'PENDING') return '<span class="badge badge-warn">Lembur ' + dur + ' menunggu</span>';
  return '<span class="badge badge-info">Lembur ' + dur + '</span>';
}

function renderAttendanceList(items) {
  if (!items.length) {
    return '<div class="empty-state">Belum ada karyawan aktif yang wajib absen.</div>';
  }

  var html = '<div class="att-list">';

  items.forEach(function (item) {
    var photos = '';
    if (item.checkInPhotoFileId) {
      photos += '<button class="photo-btn" data-photo="' +
        esc(item.checkInPhotoFileId) + '">Foto masuk</button>';
    }
    if (item.checkOutPhotoFileId) {
      photos += '<button class="photo-btn" data-photo="' +
        esc(item.checkOutPhotoFileId) + '">Foto pulang</button>';
    }

    var ot = overtimeBadge(item);

    html += '<div class="att-card">';
    html += '<div class="att-card-head">';
    html += '<span class="att-name">' + esc(item.employeeName) + '</span>';
    html += '<span>' + statusBadge(item) + '</span>';
    html += '</div>';

    if (item.branchName) {
      html += '<div class="att-branch">Lokasi: ' + esc(item.branchName) + '</div>';
    }

    html += '<div class="att-times">';
    html += '<div class="att-time"><span class="att-label">Masuk</span>' +
      '<span class="att-val">' + esc(fmtTimeOnly(item.checkInTime)) + '</span></div>';
    html += '<div class="att-time"><span class="att-label">Pulang</span>' +
      '<span class="att-val">' + esc(fmtTimeOnly(item.checkOutTime)) + '</span></div>';
    html += '</div>';

    if (ot) html += '<div class="att-badges">' + ot + '</div>';
    if (photos) html += '<div class="att-photos">' + photos + '</div>';

    html += '</div>';
  });

  html += '</div>';
  return html;
}

function attachPhotoButtons(container) {
  if (!container) return;
  var buttons = container.querySelectorAll('[data-photo]');
  for (var i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener('click', function () {
      showPhoto(this.getAttribute('data-photo'));
    });
  }
}

/* ================= BERANDA ================= */

function loadBeranda() {
  var container = $('beranda-content');
  if (!container) return;

  if (!state.loaded.beranda) renderLoading(container, 'Memuat data absensi...');

  return fetchDaily(todayStr())
    .then(function (items) {
      state.loaded.beranda = true;

      var total = items.length;
      var hadir = items.filter(function (x) { return x.hasAttendance; }).length;
      var belum = items.filter(function (x) { return !x.hasAttendance; }).length;
      var telat = items.filter(function (x) { return x.lateMinutes > 0; }).length;

      setText('stat-total', total);
      setText('stat-hadir', hadir);
      setText('stat-belum', belum);
      setText('stat-telat', telat);
      setText('beranda-updated', 'Update ' + nowHHMM());

      container.className = '';
      container.innerHTML = renderAttendanceList(items);
      attachPhotoButtons(container);
    })
    .catch(function (e) {
      if (isAuthError(e)) { redirectToLogin(); return; }
      renderError(container, 'Gagal memuat data: ' + e.message);
      console.error('[beranda]', e);
    });
}

/* ================= MONITOR ================= */

function loadMonitor() {
  var container = $('monitor-content');
  if (!container) return;

  var dateStr = getValue('monitor-date') || todayStr();

  if (!state.loaded.monitor) renderLoading(container, 'Memuat data absensi...');

  return fetchDaily(dateStr)
    .then(function (items) {
      state.loaded.monitor = true;
      state.cache.monitorItems = items;
      setText('monitor-updated', 'Update ' + nowHHMM() + ' • ' + dateStr);

      container.className = '';
      container.innerHTML = renderAttendanceList(items);
      attachPhotoButtons(container);
    })
    .catch(function (e) {
      if (isAuthError(e)) { redirectToLogin(); return; }
      renderError(container, 'Gagal memuat data: ' + e.message);
      console.error('[monitor]', e);
    });
}

function downloadMonitorCsv() {
  var dateStr = getValue('monitor-date') || todayStr();
  var items = state.cache.monitorItems;

  if (!items.length) {
    toast('Data kosong. Tekan Muat dulu.', 'error');
    return;
  }

  var rows = [[
    'Tanggal', 'Nama', 'Proyek', 'Jam Masuk', 'Jam Pulang',
    'Telat (menit)', 'Pulang Awal (menit)', 'Lembur (menit)',
    'Status Lembur', 'Status Kehadiran', 'Alasan Pulang'
  ]];

  items.forEach(function (item) {
    rows.push([
      dateStr,
      item.employeeName,
      item.branchName,
      fmtTimeOnly(item.checkInTime),
      fmtTimeOnly(item.checkOutTime),
      item.lateMinutes,
      item.earlyLeaveMinutes,
      item.overtimeMinutes,
      item.overtimeApprovalStatus,
      item.attendanceStatus,
      item.checkOutReason
    ]);
  });

  downloadCsv('monitor_' + dateStr + '.csv', rows);
  toast('CSV diunduh', 'success');
}

/* ================= LAPORAN ================= */

function loadLaporan() {
  var container = $('laporan-content');
  if (!container) return;

  var from = getValue('report-from');
  var to = getValue('report-to');

  if (!from || !to) {
    toast('Isi tanggal Dari dan Sampai.', 'error');
    return;
  }
  if (from > to) {
    toast('Tanggal Dari harus lebih awal dari Sampai.', 'error');
    return;
  }

  renderLoading(container, 'Mengambil laporan ' + from + ' s/d ' + to + '...');

  // PERUBAHAN: getAttendanceReport -> getAttendanceReportRange
  api('getAttendanceReportRange', { from: from, to: to })
    .then(function (data) {
      state.loaded.laporan = true;

      var list = normalizeAttendanceList(data);
      var items = list.map(function (row) {
        return {
          date: String(row.date || row.attendanceDate || ''),
          employeeId: String(row.employeeId || ''),
          employeeName: String(row.employeeName || row.employeeNameSnapshot || '—'),
          branchName: String(row.branchName || row.checkInBranchName || row.checkInBranchNameSnapshot || ''),
          checkInTime: String(row.checkInTime || ''),
          checkOutTime: String(row.checkOutTime || ''),
          lateMinutes: Number(row.lateMinutes) || 0,
          earlyLeaveMinutes: Number(row.earlyLeaveMinutes) || 0,
          overtimeMinutes: Number(row.overtimeMinutes) || 0,
          overtimeApprovalStatus: String(row.overtimeApprovalStatus || ''),
          attendanceStatus: String(row.attendanceStatus || ''),
          checkOutReason: String(row.checkOutReason || '')
        };
      });

      items = items.filter(function (it) {
        return /^\d{4}-\d{2}-\d{2}$/.test(it.date);
      });

      state.cache.laporanItems = items;
      state.cache.laporanRange = from + ' s/d ' + to;

      if (!items.length) {
        renderEmpty(container,
          'Tidak ada data absensi pada rentang ' + from + ' s/d ' + to + '.');
        return;
      }

      container.className = '';
      container.innerHTML = renderLaporanTable(items, from, to);
    })
    .catch(function (e) {
      if (isAuthError(e)) { redirectToLogin(); return; }

      var hint = '';
      if (e.code === 'NOT_FOUND') {
        hint = ' Route getAttendanceReportRange belum terdaftar di Code.gs.';
      } else if (e.code === 'VALIDATION') {
        hint = ' Periksa format tanggal: YYYY-MM-DD.';
      } else if (e.code === 'TIMEOUT') {
        hint = ' Backend lambat. Coba rentang lebih pendek.';
      }

      renderError(container, 'Gagal memuat laporan: ' + e.message + '.' + hint);
      console.error('[laporan]', e);
    });
}


function renderLaporanTable(items, from, to) {
  var head = ['Tanggal', 'Nama', 'Proyek', 'Masuk', 'Pulang',
    'Telat', 'Pulang Awal', 'Lembur', 'Status'];

  var html = '<div class="table-wrap"><table class="data-table"><thead><tr>';
  head.forEach(function (h) { html += '<th>' + esc(h) + '</th>'; });
  html += '</tr></thead><tbody>';

  items.forEach(function (item) {
    html += '<tr>';
    html += '<td>' + esc(item.date || '—') + '</td>';
    html += '<td>' + esc(item.employeeName) + '</td>';
    html += '<td>' + esc(item.branchName || '—') + '</td>';
    html += '<td>' + esc(fmtTimeOnly(item.checkInTime)) + '</td>';
    html += '<td>' + esc(fmtTimeOnly(item.checkOutTime)) + '</td>';
    html += '<td>' + esc(item.lateMinutes > 0 ? fmtMinutes(item.lateMinutes) : '—') + '</td>';
    html += '<td>' + esc(item.earlyLeaveMinutes > 0 ? fmtMinutes(item.earlyLeaveMinutes) : '—') + '</td>';
    html += '<td>' + esc(item.overtimeMinutes > 0 ? fmtMinutes(item.overtimeMinutes) : '—') + '</td>';
    html += '<td>' + esc(item.attendanceStatus || '—') + '</td>';
    html += '</tr>';
  });

  html += '</tbody></table></div>';
  html += '<div class="table-note">' + items.length + ' baris • ' + esc(from) + ' s/d ' + esc(to) + '</div>';
  return html;
}

function downloadLaporanCsv() {
  var from = getValue('report-from');
  var to = getValue('report-to');
  var items = state.cache.laporanItems;

  if (!from || !to) {
    toast('Isi tanggal Dari dan Sampai.', 'error');
    return;
  }
  if (!items.length) {
    toast('Klik Muat dulu.', 'error');
    return;
  }

  var rows = [[
    'Tanggal', 'Nama', 'Proyek', 'Jam Masuk', 'Jam Pulang',
    'Telat (menit)', 'Pulang Awal (menit)', 'Lembur (menit)',
    'Status Lembur', 'Status Kehadiran', 'Alasan Pulang'
  ]];

  items.forEach(function (item) {
    rows.push([
      item.date || '',
      item.employeeName,
      item.branchName,
      fmtTimeOnly(item.checkInTime),
      fmtTimeOnly(item.checkOutTime),
      item.lateMinutes,
      item.earlyLeaveMinutes,
      item.overtimeMinutes,
      item.overtimeApprovalStatus,
      item.attendanceStatus,
      item.checkOutReason
    ]);
  });

  downloadCsv('laporan_' + from + '_' + to + '.csv', rows);
  toast('CSV diunduh', 'success');
}

/* ================= APPROVAL ================= */

function refreshPendingCounts() {
  return Promise.all([
    api('listPermissionRequests', { status: 'PENDING', pageSize: 200 })
      .catch(function () { return { items: [] }; }),
    api('listLeaveRequests', { status: 'PENDING', pageSize: 200 })
      .catch(function () { return { items: [] }; }),
    api('getPendingOvertimeCount')
      .catch(function () { return { pending: 0 }; })
  ]).then(function (results) {
    var izin = normalizeAttendanceList(results[0]);
    var cuti = normalizeAttendanceList(results[1]);
    var ot = results[2] || {};

    state.pending.izin = izin.length;
    state.pending.cuti = cuti.length;
    state.pending.lembur = Number(ot.pending) || 0;

    var total = state.pending.izin + state.pending.cuti + state.pending.lembur;
    var badge = $('approval-badge');
    if (badge) {
      if (total > 0) {
        badge.textContent = String(total);
        badge.style.display = 'inline-block';
      } else {
        badge.style.display = 'none';
      }
    }
  });
}

function loadApproval(subtab) {
  var container = $('approval-content');
  if (!container) return;

  var sub = subtab || state.approvalSubtab;

  if (!state.loaded.approvals[sub]) renderLoading(container, 'Memuat...');

  var request;
  if (sub === 'izin') {
    request = api('listPermissionRequests', { status: 'PENDING', pageSize: 200 })
      .then(function (data) {
        return { type: 'izin', items: normalizeAttendanceList(data) };
      });
  } else if (sub === 'cuti') {
    request = api('listLeaveRequests', { status: 'PENDING', pageSize: 200 })
      .then(function (data) {
        return { type: 'cuti', items: normalizeAttendanceList(data) };
      });
  } else {
    request = api('listOvertimeRequests', { status: 'PENDING', pageSize: 200 })
      .then(function (data) {
        return { type: 'lembur', items: normalizeAttendanceList(data) };
      });
  }

  return request
    .then(function (result) {
      state.loaded.approvals[sub] = true;
      var items = result.items;

      if (!items.length) {
        var labels = { izin: 'izin', cuti: 'cuti', lembur: 'lembur' };
        renderEmpty(container, 'Tidak ada pengajuan ' + labels[sub] + ' yang menunggu.');
        return;
      }

      container.className = '';
      if (result.type === 'izin') container.innerHTML = items.map(renderPermissionCard).join('');
      else if (result.type === 'cuti') container.innerHTML = items.map(renderLeaveCard).join('');
      else container.innerHTML = items.map(renderOvertimeCard).join('');

      attachApprovalHandlers(container, result.type);
    })
    .catch(function (e) {
      if (isAuthError(e)) { redirectToLogin(); return; }
      renderError(container, 'Gagal memuat approval: ' + e.message);
      console.error('[approval]', e);
    });
}

var PERMISSION_LABELS = {
  SICK: 'Sakit',
  PERSONAL: 'Keperluan pribadi',
  EMERGENCY: 'Darurat',
  OTHER: 'Lainnya'
};

function renderPermissionCard(item) {
  var label = PERMISSION_LABELS[item.permissionType] || item.permissionType || 'Izin';
  var html = '<div class="approve-card">';
  html += '<div class="approve-head">';
  html += '<div>';
  html += '<div class="approve-name">' +
    esc(item.employeeNameSnapshot || item.employeeName || '—') + '</div>';
  html += '<div class="approve-meta">' + esc(label) + ' • ' +
    esc(item.startDate || '—') + ' sampai ' + esc(item.endDate || '—') + '</div>';
  html += '</div>';
  html += '<span class="badge badge-info">Izin</span>';
  html += '</div>';
  html += '<div class="approve-reason">' +
    esc(item.reason || '(tanpa alasan)') + '</div>';

  if (state.canManage) {
    html += '<div class="approve-actions">';
    html += '<button class="btn-success" data-decide="APPROVE" data-kind="izin" data-id="' +
      esc(item.requestId) + '">Setujui</button>';
    html += '<button class="btn-danger" data-decide="REJECT" data-kind="izin" data-id="' +
      esc(item.requestId) + '">Tolak</button>';
    html += '</div>';
  } else {
    html += '<div class="readonly-note">Hanya dapat dilihat.</div>';
  }

  html += '</div>';
  return html;
}

function renderLeaveCard(item) {
  var days = Number(item.totalDays) || 0;
  var html = '<div class="approve-card">';
  html += '<div class="approve-head">';
  html += '<div>';
  html += '<div class="approve-name">' +
    esc(item.employeeNameSnapshot || item.employeeName || '—') + '</div>';
  html += '<div class="approve-meta">' + esc(item.startDate || '—') + ' sampai ' +
    esc(item.endDate || '—') + ' • ' + days + ' hari</div>';
  html += '</div>';
  html += '<span class="badge badge-info">Cuti</span>';
  html += '</div>';
  html += '<div class="approve-reason">' +
    esc(item.reason || '(tanpa alasan)') + '</div>';

  if (state.canManage) {
    html += '<div class="approve-actions">';
    html += '<button class="btn-success" data-decide="APPROVE" data-kind="cuti" data-id="' +
      esc(item.requestId) + '">Setujui</button>';
    html += '<button class="btn-danger" data-decide="REJECT" data-kind="cuti" data-id="' +
      esc(item.requestId) + '">Tolak</button>';
    html += '</div>';
  } else {
    html += '<div class="readonly-note">Hanya dapat dilihat.</div>';
  }

  html += '</div>';
  return html;
}

function renderOvertimeCard(item) {
  var dur = fmtMinutes(item.overtimeMinutes);
  var html = '<div class="approve-card">';
  html += '<div class="approve-head">';
  html += '<div>';
  html += '<div class="approve-name">' +
    esc(item.employeeName || item.employeeNameSnapshot || '—') + '</div>';
  html += '<div class="approve-meta">Tanggal ' + esc(item.date || '—') +
    ' • Masuk ' + esc(fmtTimeOnly(item.checkInTime)) +
    ' • Pulang ' + esc(fmtTimeOnly(item.physicalCheckOutTime)) + '</div>';
  html += '</div>';
  html += '<span class="badge badge-warn">Lembur ' + esc(dur) + '</span>';
  html += '</div>';
  html += '<div class="approve-reason">' +
    esc(item.reason || '(tanpa alasan)') + '</div>';

  if (state.isSuperadmin) {
    html += '<div class="approve-actions">';
    html += '<button class="btn-success" data-decide="APPROVE" data-kind="lembur" data-id="' +
      esc(item.overtimeId) + '">Setujui</button>';
    html += '<button class="btn-danger" data-decide="REJECT" data-kind="lembur" data-id="' +
      esc(item.overtimeId) + '">Tolak</button>';
    html += '</div>';
  } else {
    html += '<div class="readonly-note">Keputusan lembur hanya oleh SUPERADMIN.</div>';
  }

  html += '</div>';
  return html;
}

function attachApprovalHandlers(container, kind) {
  var buttons = container.querySelectorAll('[data-decide][data-kind="' + kind + '"]');
  for (var i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener('click', function () {
      var action = this.getAttribute('data-decide');
      var type = this.getAttribute('data-kind');
      var id = this.getAttribute('data-id');
      decide(type, id, action);
    });
  }
}

function decide(kind, id, action) {
  var verb = action === 'APPROVE' ? 'SETUJUI' : 'TOLAK';
  var nouns = { izin: 'izin', cuti: 'cuti', lembur: 'lembur' };
  if (!confirm('Yakin ' + verb + ' ' + (nouns[kind] || kind) + ' ini?')) return;

  var promise;
  if (kind === 'izin') {
    promise = api('decidePermissionRequest', {
      requestId: id, decision: action, notes: ''
    });
  } else if (kind === 'cuti') {
    promise = api('decideLeaveRequest', {
      requestId: id, decision: action, notes: ''
    });
  } else {
    promise = api('decideOvertimeRequest', {
      overtimeId: id, decision: action, notes: ''
    });
  }

  promise
    .then(function () {
      toast('Keputusan tersimpan.', 'success');
      state.loaded.approvals[kind] = false;
      loadApproval(kind);
      refreshPendingCounts();
    })
    .catch(function (e) {
      if (isAuthError(e)) { redirectToLogin(); return; }
      toast('Gagal: ' + e.message, 'error');
      console.error('[decide]', kind, e);
    });
}

/* ================= FOTO ================= */

function showPhoto(fileId) {
  if (!fileId) return;

  api('getPhoto', { fileId: fileId })
    .then(function (data) {
      var uri = data && data.dataUri
        ? data.dataUri
        : 'data:image/jpeg;base64,' + ((data && data.base64) || '');

      var overlay = $('photo-overlay');
      if (!overlay) return;

      overlay.innerHTML = '';
      var modal = el('div', 'photo-modal');
      var img = el('img');
      img.src = uri;
      img.alt = 'Foto absensi';
      var close = el('button', 'photo-close', 'Tutup');

      modal.appendChild(img);
      modal.appendChild(close);
      overlay.appendChild(modal);
      overlay.classList.add('show');

      close.addEventListener('click', function () {
        overlay.classList.remove('show');
        overlay.innerHTML = '';
      });
    })
    .catch(function (e) {
      toast('Gagal memuat foto: ' + e.message, 'error');
    });
}

/* ================= NAVIGASI ================= */

function switchTab(name) {
  state.activeTab = name;

  var tabs = document.querySelectorAll('.admin-tab');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === name);
  }

  var sections = document.querySelectorAll('.admin-section');
  for (var j = 0; j < sections.length; j++) {
    sections[j].classList.toggle('active', sections[j].id === 'tab-' + name);
  }

  if (name === 'beranda') loadBeranda();
  else if (name === 'monitor') loadMonitor();
  else if (name === 'approvals') {
    loadApproval(state.approvalSubtab);
    refreshPendingCounts();
  }
}

function switchApprovalSubtab(sub) {
  state.approvalSubtab = sub;

  var subtabs = document.querySelectorAll('.subtab');
  for (var i = 0; i < subtabs.length; i++) {
    subtabs[i].classList.toggle('active', subtabs[i].getAttribute('data-subtab') === sub);
  }

  loadApproval(sub);
}

/* ================= POLLING ================= */

function startPolling() {
  stopPolling();
  state.pollTimer = setInterval(function () {
    if (document.hidden) return;
    if (state.activeTab === 'beranda') loadBeranda();
    else if (state.activeTab === 'monitor') loadMonitor();
    else if (state.activeTab === 'approvals') {
      loadApproval(state.approvalSubtab);
      refreshPendingCounts();
    }
  }, 60000);
}

function stopPolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

/* ================= LOGOUT ================= */

function doLogout() {
  stopPolling();
  api('logout')
    .catch(function () { return null; })
    .then(function () {
      localStorage.removeItem('token');
      location.href = 'index.html';
    });
}

/* ================= INIT ================= */

function init() {
  state.token = localStorage.getItem('token');

  if (!state.token) {
    redirectToLogin();
    return;
  }

  api('me')
    .then(function (me) {
      state.user = me;
      var role = String(me.systemRole || '');

      state.isSuperadmin = role === 'SUPERADMIN';
      state.isCeo = role === 'CEO';
      state.canManage = state.isSuperadmin || role === 'ADMIN';

      if (['SUPERADMIN', 'CEO', 'ADMIN'].indexOf(role) === -1) {
        alert('Akses ditolak. Halaman ini untuk admin.');
        redirectToLogin();
        return;
      }

      // Identitas pengguna di header
      setText('admin-user-name', me.employeeName || me.username || '—');
      setText('admin-user-role', role);

      // Kartu sapaan di Beranda
      setText('beranda-name', me.employeeName || me.username || '—');
      setText('beranda-greeting', greetingNow());
      setText('beranda-date', fmtDateId(todayStr()));

      // CEO tidak perlu tab manajemen data
      if (state.isCeo) {
        ['branches', 'employees', 'positions', 'holidays'].forEach(function (name) {
          var btn = document.querySelector('.admin-tab[data-tab="' + name + '"]');
          if (btn) btn.style.display = 'none';
        });
      }

      // Isi tanggal default pada input tanggal
      setValue('monitor-date', todayStr());
      setValue('report-from', todayStr());
      setValue('report-to', todayStr());

      // Listener tab utama
      var tabs = document.querySelectorAll('.admin-tab');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].addEventListener('click', function () {
          switchTab(this.getAttribute('data-tab'));
        });
      }

      // Listener sub-tab Approval
      var subtabs = document.querySelectorAll('.subtab');
      for (var j = 0; j < subtabs.length; j++) {
        subtabs[j].addEventListener('click', function () {
          switchApprovalSubtab(this.getAttribute('data-subtab'));
        });
      }

      // Tombol aksi
      onClick('monitor-refresh', loadMonitor);
      onClick('monitor-download', downloadMonitorCsv);
      onChange('monitor-date', loadMonitor);
      onClick('report-load', loadLaporan);
      onClick('report-download', downloadLaporanCsv);
      onClick('admin-logout', doLogout);

      // Overlay foto: klik di luar gambar untuk menutup
      var overlay = $('photo-overlay');
      if (overlay) {
        overlay.addEventListener('click', function (evt) {
          if (evt.target === overlay) {
            overlay.classList.remove('show');
            overlay.innerHTML = '';
          }
        });
      }

      // Muat data awal
      loadBeranda();
      refreshPendingCounts();
      startPolling();
    })
    .catch(function (e) {
      if (isAuthError(e)) {
        redirectToLogin();
        return;
      }
      console.error('[init]', e);
      alert('Gagal memuat sesi: ' + e.message +
        '\n\nCek Console (F12) untuk detail. ' +
        'Kemungkinan admin.html belum diperbarui, atau token kedaluwarsa.');
    });
}

function _escH(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

function muatMonitor(){
  var tgl=document.getElementById('monTanggal');
  var t=tgl&&tgl.value?tgl.value:'';
  document.getElementById('gridMonitor').innerHTML='<div class="kosong">Memuat…</div>';
  google.script.run.withSuccessHandler(renderMonitor)
    .withFailureHandler(function(e){
      document.getElementById('gridMonitor').innerHTML='<div class="kosong">Gagal: '+_escH(e.message)+'</div>';
    }).getMonitorHarian(t);
}

function renderMonitor(res){
  var g=document.getElementById('gridMonitor');
  var list=(res&&res.karyawan)||[];
  if(!list.length){g.innerHTML='<div class="kosong">Tidak ada data.</div>';return;}
  var h='';
  list.forEach(function(k,i){
    var telat=k.lateMinutes>0
      ? ' <span class="badge b-telat">Telat '+k.lateMinutes+'m</span>':'';
    var cls=k.status==='PULANG'?'pulang':(k.status==='MASUK'?(telat?'telat':'hadir'):'belum');
    var badgeCls=k.status==='PULANG'?'b-pulang':(k.status==='MASUK'?(k.lateMinutes>0?'b-telat':'b-hadir'):'b-belum');
    h+='<div class="kartu '+cls+'">'
      +'<div class="baris1"><div><div class="nama">'+_escH(k.nama)+'</div>'
      +'<div class="jabatan">'+_escH(k.jabatan)+'</div></div>'
      +'<span class="badge '+badgeCls+'">'+k.status+'</span></div>'
      +'<div class="baris2"><div class="jam">'
      +(k.jamMasuk?'Masuk <b>'+k.jamMasuk+'</b>'+telat:'')+(k.jamMasuk&&k.jamPulang?' &nbsp;·&nbsp; ':'')
      +(k.jamPulang?'Pulang <b>'+k.jamPulang+'</b>':'')
      +(!k.jamMasuk?'Belum absen':'')
      +'</div><div class="foto-btns">'
      +'<button title="Foto masuk" '+(k.fotoMasukId?'':'disabled')+' onclick="lihatFoto(\''+k.fotoMasukId+'\',\''+_escH(k.nama)+'\',\'Masuk\')">📥</button>'
      +'<button title="Foto keluar" '+(k.fotoKeluarId?'':'disabled')+' onclick="lihatFoto(\''+k.fotoKeluarId+'\',\''+_escH(k.nama)+'\',\'Pulang\')">📤</button>'
      +'</div></div></div>';
    // preload biar modal foto langsung muncul
    if(k.fotoMasukId){var im1=new Image();im1.src=thumbUrl(k.fotoMasukId);}
    if(k.fotoKeluarId){var im2=new Image();im2.src=thumbUrl(k.fotoKeluarId);}
  });
  g.innerHTML=h;
}

function thumbUrl(id){return 'https://drive.google.com/thumbnail?id='+id+'&sz=w1000';}

function lihatFoto(fileId,nama,tipe){
  if(!fileId)return;
  var m=document.getElementById('fotoModal');
  var img=document.getElementById('fotoModalImg');
  document.getElementById('fotoModalTitle').textContent=nama+' — Foto '+tipe;
  img.onerror=function(){
    img.onerror=null;
    google.script.run.withSuccessHandler(function(b64){if(b64)img.src=b64;}).getFotoBase64(fileId);
  };
  img.src=thumbUrl(fileId); // sudah di-preload → instan
  m.classList.add('show');
  m.onclick=function(){m.classList.remove('show');img.src='';};
}

/* ================= BOOTSTRAP ================= */

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
