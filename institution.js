/* Yojo Institution Console (owner, 20 Nov 2026). A college management head sees, read-only, only the students who
   picked their college at sign-up. Every view and download is recorded in Yojo's audit log on the server. */
(function () {
  'use strict';
  var api = window.YojoAPI, $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fD = function (t) { if (!t) return '–'; var d = new Date(t); return isNaN(d) ? '–' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };
  var view = $('#view'), INST = null, ROWS = null;
  var NAV = [
    ['overview', 'Overview', 'M4 13h7V4H4zM13 20h7v-9h-7zM13 4v5h7V4zM4 20h7v-5H4z'],
    ['students', 'Students', 'M16 20v-2a4 4 0 0 0-8 0v2M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7'],
    ['performance', 'Performance', 'M4 19h16M7 15l3-4 3 3 5-7'],
    ['attendance', 'Attendance', 'M5 5h14v15H5zM5 9h14M9 3v4M15 3v4'],
    ['labs', 'Labs & CTF', 'M9 3v6L4 19a1 1 0 0 0 .9 1.5h14.2A1 1 0 0 0 20 19l-5-10V3M8 3h8'],
    ['placement', 'Internships & Placement', 'M4 8h16v11H4zM9 8V5h6v3'],
    ['certificates', 'Certificates', 'M6 3h12v14l-6-3-6 3z'],
  ];
  var TITLES = {}; NAV.forEach(function (n) { TITLES[n[0]] = n[1]; });

  /* ---------------- boot: must be an institution session ---------------- */
  api.get('/institution/overview').then(function (o) {
    INST = o; $('#gate').remove(); $('#app').hidden = false;
    $('#instName').textContent = o.institution.name; $('#who').textContent = (o.user.name || o.user.email) + ' · read-only access';
    $('#nav').innerHTML = NAV.map(function (n) { return '<a href="#/' + n[0] + '" data-mod="' + n[0] + '"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + n[2] + '"/></svg></span><span class="lb">' + n[1] + '</span><span class="cnt" hidden></span></a>'; }).join('');
    addEventListener('hashchange', route); route();
  }, function () {
    $('#gate').innerHTML = '<div style="text-align:center;max-width:420px"><h2>Institution sign-in needed</h2><p class="note">Please sign in from the login page: Employee → Institution.</p><a class="btn btn-primary" href="login.html?role=employee">Go to login</a></div>';
  });
  $('#outBtn').addEventListener('click', function () { api.post('/auth/logout').then(null, function () {}).then(function () { location.href = 'index.html'; }); });

  function rows() { return ROWS ? Promise.resolve(ROWS) : api.get('/institution/students').then(function (r) { ROWS = r; return r; }); }
  function route() {
    var mod = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'overview'; if (!TITLES[mod]) mod = 'overview';
    $$('#nav a').forEach(function (a) { a.dataset.mod === mod ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    $('#crumb').textContent = INST.institution.name + ' › ' + TITLES[mod];
    view.innerHTML = '<p class="note">Loading…</p>';
    (PAGES[mod])();
  }
  var banner = function () { return '<div class="ro">🔒 <span><b>Read-only view</b> of ' + esc(INST.institution.name) + ' students who linked your college at sign-up. Fee, payment and personal contact details are not shown. Views and downloads are recorded by Yojo Solutions.</span></div>'; };
  var head = function (t, sub) { return '<div class="card-h"><div><h1>' + esc(t) + '</h1>' + (sub ? '<p class="note">' + esc(sub) + '</p>' : '') + '</div></div>'; };
  var pct = function (v) { return v == null ? '<span class="note">–</span>' : '<div class="mini"><i style="width:' + Math.min(100, v) + '%"></i></div><span class="note">' + v + '%</span>'; };

  /* ---------------- generic table page with search, filters and downloads ---------------- */
  function tablePage(title, sub, cols, opts) {
    return rows().then(function (all) {
      var f = { q: '', track: '', batch: '' }, sortK = opts.sort || null, asc = false;
      var batches = Array.from(new Set([].concat.apply([], all.map(function (r) { return r.batches; })))).sort();
      view.innerHTML = head(title, sub) + banner() +
        '<div class="tb"><label>Search<input data-f="q" placeholder="Name, student ID or email"></label>' +
        '<label>Track<select data-f="track"><option value="">All</option><option>Offensive</option><option>Defensive</option><option>GRC</option></select></label>' +
        (batches.length ? '<label>Batch<select data-f="batch"><option value="">All</option>' + batches.map(function (b) { return '<option>' + esc(b) + '</option>'; }).join('') + '</select></label>' : '') +
        '<div class="dl"><button class="btn btn-sm" data-dl="csv">⬇ CSV</button><button class="btn btn-sm" data-dl="doc">⬇ DOC</button><button class="btn btn-sm btn-primary" data-dl="pdf">⬇ PDF</button></div></div>' +
        '<section class="card"><div class="tw" id="tbl"></div></section>';
      var filtered = function () {
        var q = f.q.toLowerCase();
        var r = all.filter(function (x) { return (!q || [x.name, x.code, x.email].join(' ').toLowerCase().indexOf(q) >= 0) && (!f.track || x.track === f.track) && (!f.batch || x.batches.indexOf(f.batch) >= 0); });
        if (opts.filter) r = r.filter(opts.filter);
        if (sortK) r = r.slice().sort(function (a, b) { var A = a[sortK], B = b[sortK]; if (A == null) return 1; if (B == null) return -1; return (A > B ? 1 : A < B ? -1 : 0) * (asc ? 1 : -1); });
        return r;
      };
      var draw = function () {
        var r = filtered();
        $('#tbl').innerHTML = r.length ? '<table class="it"><thead><tr>' + cols.map(function (c) { return '<th data-s="' + (c[2] || '') + '">' + esc(c[0]) + (sortK && sortK === c[2] ? (asc ? ' ▲' : ' ▼') : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
          r.map(function (x) { return '<tr data-id="' + esc(x.id) + '" style="cursor:pointer">' + cols.map(function (c) { return '<td>' + c[1](x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table><p class="note" style="margin-top:.5rem">' + r.length + ' student' + (r.length === 1 ? '' : 's') + '. Click a row for the full student record.</p>'
          : '<p class="note">' + (all.length ? 'No students match.' : 'No students have linked your college yet. Students pick their college when they sign up.') + '</p>';
      };
      view.oninput = (function (e) { var k = e.target.dataset.f; if (k) { f[k] = e.target.value; draw(); } });
      view.onchange = (function (e) { var k = e.target.dataset.f; if (k) { f[k] = e.target.value; draw(); } });
      view.onclick = (function (e) {
        var th = e.target.closest('th[data-s]'); if (th && th.dataset.s) { if (sortK === th.dataset.s) asc = !asc; else { sortK = th.dataset.s; asc = false; } draw(); return; }
        var dl = e.target.closest('[data-dl]'); if (dl) { download(dl.dataset.dl, title, cols, filtered()); return; }
        var tr = e.target.closest('tr[data-id]'); if (tr) openStudent(tr.dataset.id);
      });
      draw();
    });
  }

  /* ---------------- downloads: CSV, Word (.doc) and PDF (print) ---------------- */
  function plain(html) { var d = document.createElement('div'); d.innerHTML = String(html).replace(/<br\s*\/?>/gi, ' · '); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }
  function download(fmt, title, cols, r) {
    var name = (INST.institution.name + ' ' + title).replace(/[^\w]+/g, '_') + '_' + new Date().toISOString().slice(0, 10);
    var head = cols.map(function (c) { return c[0]; }), body = r.map(function (x) { return cols.map(function (c) { return plain(c[1](x)); }); });
    var stamp = INST.institution.name + ' · ' + title + ' · generated ' + new Date().toLocaleString('en-IN') + ' · Yojo Cyber Academy · Confidential';
    api.post('/institution/downloads', { what: title.slice(0, 40), format: fmt }).then(null, function () {});
    if (fmt === 'csv') {
      var q = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      save(name + '.csv', 'text/csv', '﻿' + '# ' + stamp + '\n' + [head].concat(body).map(function (row) { return row.map(q).join(','); }).join('\n'));
      return;
    }
    var table = '<table border="1" cellspacing="0" cellpadding="5" style="border-collapse:collapse;font:10pt Arial;width:100%"><tr>' + head.map(function (h) { return '<th style="background:#0b2e59;color:#fff;text-align:left">' + esc(h) + '</th>'; }).join('') + '</tr>' +
      body.map(function (row) { return '<tr>' + row.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
    var doc = '<h2 style="font:bold 15pt Arial;color:#0b2e59;margin:0">' + esc(INST.institution.name) + ' · ' + esc(title) + '</h2><p style="font:9pt Arial;color:#555">' + esc(stamp) + '</p>' + table;
    if (fmt === 'doc') { save(name + '.doc', 'application/msword', '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"></head><body>' + doc + '</body></html>'); return; }
    var w = window.open('', '_blank'); if (!w) { alert('Allow pop-ups to download the PDF.'); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(name) + '</title><style>@page{size:A4 landscape;margin:12mm}body{font:10pt Arial;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}.hd{display:flex;align-items:center;gap:10px;border-bottom:3px solid #0b2e59;padding-bottom:8px;margin-bottom:8px}.hd img{width:40px;height:40px;border-radius:8px}</style></head><body><div class="hd"><img src="' + location.origin + location.pathname.replace(/[^/]*$/, '') + 'assets/brand/yojo-logo.jpg"><b style="font:bold 13pt Arial;color:#0b2e59;letter-spacing:.1em">YOJO SOLUTIONS · CYBER ACADEMY</b></div>' + doc + '<script>window.onload=function(){setTimeout(function(){print()},400)}<\/script></body></html>');
    w.document.close();
  }
  function save(fn, type, content) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: type })); a.download = fn; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

  /* ---------------- one student (drawer) ---------------- */
  function openStudent(id) {
    var ov = document.createElement('div'); ov.className = 'ov'; var dr = document.createElement('aside'); dr.className = 'drawer'; dr.setAttribute('role', 'dialog'); dr.innerHTML = '<p class="note">Loading…</p>';
    document.body.appendChild(ov); document.body.appendChild(dr);
    var close = function () { ov.remove(); dr.remove(); }; ov.addEventListener('click', close);
    api.get('/institution/students/' + id).then(function (r) {
      var p = r.profile || {}, g = r.gamification || {}, a = r.attendance || {}, pl = r.placement || { parts: {} }, asm = (r.assessments && (r.assessments.items || r.assessments)) || [];
      var row = function (k, v) { return '<tr><th style="width:38%">' + k + '</th><td>' + v + '</td></tr>'; };
      dr.innerHTML = '<div class="card-h"><div><h2>' + esc(p.name || p.email) + '</h2><p class="note">' + esc(p.code) + ' · ' + esc(p.email) + ' · joined ' + fD(p.joinedAt) + '</p></div><div class="r" style="display:flex;gap:.4rem"><button class="btn btn-sm btn-primary" data-x="pdf">⬇ PDF report</button><button class="btn btn-sm" data-x="close">Close</button></div></div>' +
        '<section class="card"><h3>Summary</h3><table class="it">' + row('Track', esc((r.careerPath && r.careerPath.path) || 'Not chosen')) + row('XP and rank', (g.xp || 0) + ' XP · ' + esc((g.rank && g.rank.name) || '–')) + row('Attendance', a.pct == null ? '–' : a.pct + '% (required ' + (a.requiredPct || 75) + '%)') + row('Labs cleared', (r.labs && r.labs.cleared) || 0) + row('Last active', fD(p.lastLogin)) + '</table></section>' +
        '<section class="card"><h3>Courses</h3>' + ((r.courses || []).length ? '<table class="it"><tr><th>Course</th><th>Status</th><th>Progress</th></tr>' + r.courses.map(function (c) { return '<tr><td>' + esc(c.title) + '</td><td>' + esc(c.state) + '</td><td>' + (c.progress ? c.progress.done + '/' + c.progress.total : '–') + '</td></tr>'; }).join('') + '</table>' : '<p class="note">No courses yet.</p>') + '</section>' +
        '<section class="card"><h3>Assessments</h3>' + (asm.length ? '<table class="it"><tr><th>Assessment</th><th>Score</th><th>Result</th></tr>' + asm.map(function (x) { return '<tr><td>' + esc(x.title) + '</td><td>' + (x.score == null ? '–' : x.score + '/' + x.maxMarks) + '</td><td>' + (x.passed == null ? '–' : x.passed ? '<span class="pill g">Passed</span>' : '<span class="pill r">Below pass</span>') + '</td></tr>'; }).join('') + '</table>' : '<p class="note">No assessments yet.</p>') + '</section>' +
        '<section class="card"><h3>Internships and placement</h3><table class="it">' + [['Resume', pl.parts.resume], ['Mock interviews', pl.parts.mock], ['Internship', pl.parts.internship], ['Portfolio', pl.parts.portfolio]].map(function (x) { return row(x[0], x[1] ? (x[1].pct != null ? x[1].pct + '%' : '–') + (x[1].status ? ' · ' + esc(x[1].status) : '') + (x[1].title ? ' · ' + esc(x[1].title) : '') : '–'); }).join('') + '</table></section>' +
        '<section class="card"><h3>Certificates</h3><p>' + ((r.certificates || []).length ? r.certificates.map(function (c) { return esc((c.course && c.course.title) || c.code) + (c.revokedAt ? ' (revoked)' : ''); }).join(', ') : '<span class="note">None yet.</span>') + '</p></section>';
      dr.addEventListener('click', function (e) { var b = e.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'close') close(); else { api.post('/institution/downloads', { what: 'student report', format: 'pdf' }).then(null, function () {}); window.YojoPrint && window.YojoPrint.report(r); } });
    }, function (e) { dr.innerHTML = '<p class="note">' + esc((e && e.message) || 'Could not open this student.') + '</p><button class="btn btn-sm" onclick="this.closest(\'.drawer\').previousSibling.click()">Close</button>'; });
  }

  /* ---------------- pages ---------------- */
  var nameCol = ['Student', function (x) { return '<b>' + esc(x.name || '(no name)') + '</b><br><span class="note">' + esc(x.code) + ' · ' + esc(x.email) + '</span>'; }, 'name'];
  var PAGES = {
    overview: function () {
      var o = INST, t = o.totals;
      view.innerHTML = head('Welcome, ' + (o.user.name || 'College management'), o.institution.name + (o.institution.city ? ' · ' + o.institution.city : '')) + banner() +
        '<div class="kp"><div><b>' + t.students + '</b><span>Students linked</span></div><div><b>' + t.activeThisWeek + '</b><span>Active this week</span></div><div><b>' + (t.avgAttendance == null ? '–' : t.avgAttendance + '%') + '</b><span>Average attendance</span></div><div><b>' + t.labsCleared + '</b><span>Labs cleared</span></div><div><b>' + t.ctfParticipants + '</b><span>Students in CTF events</span></div><div><b>' + t.certificates + '</b><span>Certificates earned</span></div></div>' +
        '<div class="dash" style="margin-top:1rem"><section class="card s6"><h3>Students by track</h3><table class="it">' + o.byTrack.map(function (b) { return '<tr><td>' + b.track + '</td><td>' + b.students + '</td></tr>'; }).join('') + '</table></section>' +
        '<section class="card s6"><h3>Needs attention <span class="note">(attendance under 75% or inactive 7+ days)</span></h3>' + (o.attention.length ? '<table class="it">' + o.attention.map(function (x) { return '<tr data-id="' + esc(x.id) + '" style="cursor:pointer"><td><b>' + esc(x.name || x.email) + '</b><br><span class="note">' + esc(x.code) + '</span></td><td>' + (x.attendancePct == null ? '–' : x.attendancePct + '%') + '</td><td class="note">last active ' + fD(x.lastActive) + '</td></tr>'; }).join('') + '</table>' : '<p class="note">Nothing needs attention.</p>') + '</section></div>';
      view.onclick = function (e) { var tr = e.target.closest('tr[data-id]'); if (tr) openStudent(tr.dataset.id); };
    },
    students: function () { view.onclick = null; tablePage('Students', 'Everyone who linked your college at sign-up', [nameCol, ['Branch', function (x) { return esc(x.branch || '–'); }, 'branch'], ['Graduation', function (x) { return esc(x.gradYear || '–'); }, 'gradYear'], ['Track', function (x) { return esc(x.track || '–'); }, 'track'], ['Batch', function (x) { return esc(x.batches.join(', ') || '–'); }], ['Joined', function (x) { return fD(x.joinedAt); }, 'joinedAt'], ['Last active', function (x) { return fD(x.lastActive); }, 'lastActive']], {}); },
    performance: function () { view.onclick = null; tablePage('Performance', 'XP, labs, attendance and certificates per student', [nameCol, ['Track', function (x) { return esc(x.track || '–'); }, 'track'], ['XP', function (x) { return x.xp; }, 'xp'], ['Labs cleared', function (x) { return x.labsCleared; }, 'labsCleared'], ['Attendance', function (x) { return pct(x.attendancePct); }, 'attendancePct'], ['Certificates', function (x) { return x.certificates; }, 'certificates']], { sort: 'xp' }); },
    attendance: function () { view.onclick = null; tablePage('Attendance', 'Class attendance per student (present and late count as attended)', [nameCol, ['Batch', function (x) { return esc(x.batches.join(', ') || '–'); }], ['Classes attended', function (x) { return x.classesMarked ? x.classesAttended + ' of ' + x.classesMarked : '–'; }, 'classesAttended'], ['Attendance', function (x) { return pct(x.attendancePct); }, 'attendancePct'], ['Status', function (x) { return x.attendancePct == null ? '<span class="note">No classes yet</span>' : x.attendancePct < 75 ? '<span class="pill r">Below 75%</span>' : '<span class="pill g">OK</span>'; }]], { sort: 'attendancePct' }); },
    labs: function () { view.onclick = null; tablePage('Labs & CTF', 'Hands-on labs cleared and CTF events joined', [nameCol, ['Labs cleared', function (x) { return x.labsCleared; }, 'labsCleared'], ['CTF events', function (x) { return x.ctfEvents; }, 'ctfEvents'], ['XP', function (x) { return x.xp; }, 'xp']], { sort: 'labsCleared' }); },
    placement: function () { view.onclick = null; tablePage('Internships & Placement', 'Open a student for resume, mock interview, internship and portfolio status', [nameCol, ['Track', function (x) { return esc(x.track || '–'); }, 'track'], ['Labs cleared', function (x) { return x.labsCleared; }, 'labsCleared'], ['Certificates', function (x) { return x.certificates; }, 'certificates'], ['Details', function () { return '<span class="note">Click to open ›</span>'; }]], {}); },
    certificates: function () { view.onclick = null; tablePage('Certificates', 'Students with Yojo certificates', [nameCol, ['Certificates', function (x) { return x.certificates; }, 'certificates'], ['Track', function (x) { return esc(x.track || '–'); }, 'track']], { sort: 'certificates', filter: function (x) { return x.certificates > 0; } }); },
  };
})();
