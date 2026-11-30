/* lembur.js v2 — Fitur lembur sisi member, berdiri sendiri.
 * Perubahan dari v1:
 * - Kartu Riwayat Lembur dipindah ke Beranda (disisipkan otomatis,
 *   karena Beranda dirender dinamis oleh app.js)
 * - Klik memakai listener fase capture di document, agar tidak
 *   bisa diblokir handler app.js (stopPropagation dsb.)
 */
(function () {
  'use strict';

  var API_URL = 'https://script.google.com/macros/s/AKfycbyiopiu30K0YvWCoYBwYyb7RuK3F27Tczg9LmWwv9pJu2Q2naywG3t2XCqsM9P7tOMP/exec';

  /* ---------- Util ---------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pad2(n) { return String(n).padStart(2, '0'); }

  function fmtTime(v) {
    if (!v) return '—';
    var m = String(v).trim().match(/\b(\d{1,2}):(\d{2})\b/);
    if (!m) return String(v);
    return pad2(m[1]) + ':' + m[2];
  }

  function fmtDateId(yyyymmdd) {
    var days = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
    var months = ['Januari','Februari','Maret','April','Mei','Juni',
                  'Juli','Agustus','September','Oktober','November','Desember'];
    var d = new Date(yyyymmdd + 'T00:00:00');
    if (isNaN(d.getTime())) return yyyymmdd;
    return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
  }

  function fmtDuration(min) {
    min = Number(min) || 0;
    if (min >= 60) return Math.floor(min / 60) + ' jam ' + (min % 60) + ' mnt';
    return min + ' menit';
  }

  /* ---------- CSS ---------- */

  var css = document.createElement('style');
  css.textContent =
    '.ot-toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);' +
    'background:#1e3a5f;color:#fff;padding:12px 18px;border-radius:10px;font-size:13px;' +
    'font-weight:600;z-index:3000;opacity:0;pointer-events:none;transition:opacity .25s;' +
    'max-width:90vw;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.25);}' +
    '.ot-toast.show{opacity:1;}' +
    '.ot-toast.ok{background:#10b981;}' +
    '.ot-home-btn{display:flex;align-items:center;justify-content:center;gap:8px;' +
    'width:100%;padding:14px;margin:10px 0;border:1px solid #dbeafe;background:#eff6ff;' +
    'border-radius:12px;color:#1d4ed8;font-weight:700;font-size:14px;cursor:pointer;' +
    'font-family:inherit;}' +
    '.ot-home-btn:active{background:#dbeafe;}' +
    '.ot-card{background:#fff;border-radius:12px;padding:12px 14px;margin-bottom:10px;' +
    'box-shadow:0 1px 3px rgba(0,0,0,.06);border-left:4px solid #cbd5e1;}' +
    '.ot-card.pending{border-left-color:#f59e0b;}' +
    '.ot-card.approved{border-left-color:#10b981;}' +
    '.ot-card.rejected{border-left-color:#ef4444;}' +
    '.ot-card-head{display:flex;justify-content:space-between;align-items:center;gap:10px;}' +
    '.ot-card-date{font-size:13px;font-weight:700;color:#0f172a;}' +
    '.ot-badge{display:inline-block;padding:3px 8px;border-radius:10px;font-size:10px;font-weight:700;}' +
    '.ot-badge.pending{background:#fef3c7;color:#92400e;}' +
    '.ot-badge.approved{background:#dcfce7;color:#166534;}' +
    '.ot-badge.rejected{background:#e2e8f0;color:#475569;}' +
    '.ot-card-times{display:flex;flex-wrap:wrap;gap:14px 20px;margin:8px 0;}' +
    '.ot-card-time{display:flex;flex-direction:column;}' +
    '.ot-card-label{font-size:10px;text-transform:uppercase;letter-spacing:.5px;' +
    'color:#94a3b8;font-weight:700;}' +
    '.ot-card-val{font-size:14px;font-weight:700;color:#1e3a5f;}' +
    '.ot-card-min{color:#d97706;}' +
    '.ot-card-reason{font-size:12px;color:#334155;background:#f8fafc;border-radius:6px;' +
    'padding:8px 10px;border-left:3px solid #cbd5e1;}' +
    '.ot-card-notes{font-size:12px;color:#64748b;margin-top:8px;padding-top:8px;' +
    'border-top:1px dashed #e2e8f0;}' +
    '.ot-empty{text-align:center;padding:40px 20px;color:#64748b;background:#fff;' +
    'border-radius:8px;font-size:14px;}' +
    '.ot-err{background:#fee2e2;border:1px solid #fecaca;color:#991b1b;padding:12px 16px;' +
    'border-radius:8px;font-size:13px;}';
  document.head.appendChild(css);

  /* ---------- Toast ---------- */

  var toastEl = null;
  function toast(msg, type) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'ot-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.className = 'ot-toast show' + (type ? ' ' + type : '');
    setTimeout(function () { toastEl.className = 'ot-toast'; }, 4000);
  }

  /* ---------- API ---------- */

  function getToken() {
    return localStorage.getItem('token') || '';
  }

  function api(action, payload) {
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: action,
        token: getToken(),
        payload: payload || {}
      })
    }).then(function (res) {
      return res.json();
    }).then(function (data) {
      if (!data.ok) {
        var err = new Error((data.error && data.error.message) || 'Gagal');
        err.code = data.error && data.error.code;
        throw err;
      }
      return data.data;
    });
  }

  /* ---------- Toast lembur setelah check-out ---------- */

  var _origFetch = window.fetch;
  window.fetch = function (url, opts) {
    var p = _origFetch.apply(this, arguments);
    try {
      if (typeof url === 'string' && url.indexOf(API_URL) !== -1 &&
          opts && typeof opts.body === 'string') {
        var body = JSON.parse(opts.body);
        if (body.action === 'checkOut') {
          p.then(function (res) {
            res.clone().json().then(function (j) {
              if (j && j.ok && j.data && Number(j.data.overtimeMinutes) > 0) {
                var menit = Number(j.data.overtimeMinutes);
                toast('Check-out tercatat. Lembur ' + fmtDuration(menit) +
                      ', menunggu ACC admin.', 'ok');
              }
            }).catch(function () {});
          }).catch(function () {});
        }
      }
    } catch (e) { /* abaikan */ }
    return p;
  };

  /* ---------- Navigasi layar ---------- */

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.add('hidden');
      s.classList.remove('active');
    });
    var target = document.getElementById(id);
    if (target) {
      target.classList.remove('hidden');
      target.classList.add('active');
    }
    window.scrollTo(0, 0);
  }

  /* ---------- Kartu di Beranda ----------
   * Beranda dirender dinamis oleh app.js ke #dynamic-content.
   * Pantau perubahan: setiap kali #screen-home aktif dan tombol
   * belum ada, sisipkan setelah tombol "Lihat Rekap Bulanan"
   * (atau di akhir konten bila tombol itu tidak ditemukan).
   */

  var HOME_BTN_ID = 'home-riwayat-lembur';

  function ensureHomeButton() {
    var home = document.getElementById('screen-home');
    if (!home || home.classList.contains('hidden')) return;

    if (document.getElementById(HOME_BTN_ID)) return;

    var dynamic = document.getElementById('dynamic-content');
    if (!dynamic || !dynamic.innerHTML.trim()) return;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = HOME_BTN_ID;
    btn.className = 'ot-home-btn';
    btn.innerHTML = '<span>🌙</span> Riwayat Lembur';

    var anchor = null;
    var candidates = dynamic.querySelectorAll('button, .card, div');
    for (var i = 0; i < candidates.length; i++) {
      var t = (candidates[i].textContent || '').trim();
      if (t.indexOf('Rekap Bulanan') !== -1) {
        anchor = candidates[i];
        break;
      }
    }

    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(btn, anchor.nextSibling);
    } else {
      dynamic.appendChild(btn);
    }
  }

  var mo = new MutationObserver(ensureHomeButton);
  document.addEventListener('DOMContentLoaded', function () {
    var dynamic = document.getElementById('dynamic-content');
    if (dynamic) {
      mo.observe(dynamic, { childList: true, subtree: true });
    }
    ensureHomeButton();
  });

  /* ---------- Riwayat lembur ---------- */

  var STATUS_LABEL = {
    PENDING:  ['pending',  'Menunggu'],
    APPROVED: ['approved', 'Disetujui'],
    REJECTED: ['rejected', 'Ditolak']
  };

  function renderCard(r) {
    var st = STATUS_LABEL[r.status] || ['pending', r.status];
    var notes = '';
    if (r.status !== 'PENDING') {
      notes = '<div class="ot-card-notes">' +
        'Diputuskan: ' + esc(r.decidedByName || r.decidedBy || '—') +
        (r.decidedAt ? ' · ' + fmtTime(r.decidedAt) : '') +
        (r.decisionNotes ? '<br>Catatan: ' + esc(r.decisionNotes) : '') +
        '</div>';
    }
    return '<div class="ot-card ' + st[0] + '">' +
      '<div class="ot-card-head">' +
        '<span class="ot-card-date">' + fmtDateId(r.date) + '</span>' +
        '<span class="ot-badge ' + st[0] + '">' + st[1] + '</span>' +
      '</div>' +
      '<div class="ot-card-times">' +
        '<div class="ot-card-time"><span class="ot-card-label">Masuk</span>' +
          '<span class="ot-card-val">' + fmtTime(r.checkInTime) + '</span></div>' +
        '<div class="ot-card-time"><span class="ot-card-label">Pulang</span>' +
          '<span class="ot-card-val">' + fmtTime(r.physicalCheckOutTime) + '</span></div>' +
        '<div class="ot-card-time"><span class="ot-card-label">Lembur</span>' +
          '<span class="ot-card-val ot-card-min">' + fmtDuration(r.overtimeMinutes) + '</span></div>' +
      '</div>' +
      (r.reason ? '<div class="ot-card-reason">💬 ' + esc(r.reason) + '</div>' : '') +
      notes +
      '</div>';
  }

  var loading = false;

  function openRiwayat() {
    showScreen('screen-lembur');

    var list = document.getElementById('lembur-list');
    if (!list) return;
    if (loading) return;
    loading = true;
    list.innerHTML = '<div class="ot-empty">Memuat...</div>';

    api('listMyOvertimeRequests', {}).then(function (res) {
      var items = (res && (res.items || res.requests)) ||
                  (Array.isArray(res) ? res : []);
      list.innerHTML = items.length
        ? items.map(renderCard).join('')
        : '<div class="ot-empty">Belum ada pengajuan lembur.</div>';
      loading = false;
    }).catch(function (e) {
      list.innerHTML = '<div class="ot-err"><strong>Gagal memuat:</strong> ' +
        esc(e.message) + '</div>';
      loading = false;
    });
  }

  function closeRiwayat() {
    showScreen('screen-home');
  }

  /* ---------- Klik fase capture ----------
   * Listener ini berjalan paling awal (sebelum handler app.js),
   * jadi stopPropagation atau preventDefault dari app.js
   * tidak bisa membloknya lagi.
   */

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;

    if (t.closest('#home-riwayat-lembur') ||
        t.closest('#profil-riwayat-lembur')) {
      ev.preventDefault();
      ev.stopPropagation();
      openRiwayat();
      return;
    }
    if (t.closest('#lembur-close')) {
      ev.preventDefault();
      ev.stopPropagation();
      closeRiwayat();
    }
  }, true);
})();
