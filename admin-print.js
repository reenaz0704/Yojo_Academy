/* Yojo Admin console: print layouts (owner, 20 Nov 2026).
   window.YojoPrint.report(r)       → A4 portrait "Student Performance Report" from GET /admin/student-reports/:id
   window.YojoPrint.certificate(c)  → A4 landscape "Certificate of Completion" from a GET /admin/certificates row
   Each opens a clean print window (no app chrome) and starts the browser's print / Save as PDF. Private trainer notes
   are never printed; only remarks meant for the record are. */
(function () {
  'use strict';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var D = function (t) { var d = new Date(t); return isNaN(d) ? '–' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); };
  var LOGO = location.origin + location.pathname.replace(/[^/]*$/, '') + 'assets/brand/yojo-logo.jpg';
  var VERIFY = location.origin + location.pathname.replace(/[^/]*$/, '') + 'index.html#verify/';

  function open(title, css, body) {
    var w = window.open('', '_blank');
    if (!w) { alert('Allow pop-ups for this site to print.'); return; }
    w.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + '</title>' +
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&family=Cormorant+Garamond:ital,wght@0,600;1,500&display=swap">' +
      '<style>' + css + '</style></head><body>' + body + '<script>window.onload=function(){setTimeout(function(){window.print()},500)}<\/script></body></html>');
    w.document.close();
  }

  /* ---------------- Student Performance Report ---------------- */
  var REPORT_CSS = '@page{size:A4;margin:14mm 14mm 16mm}*{box-sizing:border-box}body{margin:0;font:10.5pt/1.5 Inter,Arial,sans-serif;color:#1b2433;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '.hd{display:flex;align-items:center;gap:14px;border-bottom:3px solid #0b2e59;padding-bottom:10px}.hd img{width:54px;height:54px;border-radius:10px;object-fit:cover}' +
    '.hd .org b{display:block;font:700 15pt "Space Grotesk",Arial;letter-spacing:.08em;color:#0b2e59}.hd .org small{color:#5b6b82;font-size:8.5pt;letter-spacing:.04em}' +
    '.hd .meta{margin-left:auto;text-align:right;font-size:8.5pt;color:#5b6b82}.hd .meta b{display:block;font:700 12pt "Space Grotesk",Arial;color:#1b2433;letter-spacing:.02em}' +
    '.conf{background:#0b2e59;color:#fff;font-size:7.5pt;letter-spacing:.14em;text-transform:uppercase;padding:3px 10px;display:inline-block;margin:8px 0 0}' +
    'h1{font:700 17pt "Space Grotesk",Arial;margin:14px 0 2px}.sub{color:#5b6b82;font-size:9pt;margin:0 0 10px}' +
    '.prof{display:grid;grid-template-columns:repeat(4,1fr);gap:6px 14px;border:1px solid #d9e1ec;border-radius:8px;padding:10px 12px;background:#f7f9fc;font-size:9pt}.prof span{color:#5b6b82;display:block;font-size:7.5pt;text-transform:uppercase;letter-spacing:.08em}' +
    '.kpi{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:12px 0}.kpi div{border:1px solid #d9e1ec;border-top:3px solid #1f9d63;border-radius:8px;padding:8px 10px}.kpi b{display:block;font:700 15pt "Space Grotesk",Arial}.kpi span{font-size:8pt;color:#5b6b82}' +
    '.kpi .warn{border-top-color:#d97706}.kpi .bad{border-top-color:#c0392b}' +
    'h2{font:700 11pt "Space Grotesk",Arial;color:#0b2e59;border-bottom:1px solid #d9e1ec;padding-bottom:3px;margin:16px 0 6px;letter-spacing:.02em}' +
    'table{width:100%;border-collapse:collapse;font-size:9pt}th{background:#eef3f9;text-align:left;font-weight:600;padding:5px 7px;border:1px solid #d9e1ec}td{padding:5px 7px;border:1px solid #e3e9f1;vertical-align:top}' +
    '.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}.bar{height:7px;background:#e8edf4;border-radius:4px;overflow:hidden}.bar i{display:block;height:100%;background:#1f9d63}' +
    '.ok{color:#1f7a4d;font-weight:600}.no{color:#c0392b;font-weight:600}.muted{color:#5b6b82}' +
    '.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:28px;margin-top:34px}.sign div{border-top:1px solid #1b2433;padding-top:4px;font-size:8.5pt;color:#5b6b82}' +
    '.ft{margin-top:18px;border-top:1px solid #d9e1ec;padding-top:6px;font-size:7.5pt;color:#7a879a;display:flex;justify-content:space-between}section{break-inside:avoid}';

  function report(r) {
    var p = r.profile || {}, g = r.gamification || {}, a = r.attendance || {}, pl = r.placement || { parts: {} }, cp = r.careerPath || {};
    var asm = (r.assessments && (r.assessments.items || r.assessments)) || [];
    var graded = asm.filter(function (x) { return x.score != null && x.maxMarks; });
    var avg = graded.length ? Math.round(graded.reduce(function (s, x) { return s + 100 * x.score / x.maxMarks; }, 0) / graded.length) : null;
    var att = a.pct, req = a.requiredPct || 75, rid = 'YSR-' + String(p.code || '').replace(/\W/g, '') + '-' + new Date().toISOString().slice(0, 10).replace(/-/g, '');
    var kpi = function (v, l, cls) { return '<div class="' + (cls || '') + '"><b>' + v + '</b><span>' + l + '</span></div>'; };
    var latest = cp.history && cp.history[0];
    var remarks = (r.remarks || []).filter(function (m) { return m.kind === 'remark'; });
    var body =
      '<div class="hd"><img src="' + LOGO + '" alt=""><div class="org"><b>YOJO SOLUTIONS</b><small>Cyber Academy · Cybersecurity Training &amp; Placement</small></div>' +
      '<div class="meta"><b>Student Performance Report</b>Report ID ' + esc(rid) + '<br>Generated ' + D(Date.now()) + '</div></div>' +
      '<span class="conf">Confidential · for the student, guardian and authorised institution staff</span>' +
      '<h1>' + esc(p.name || p.email || 'Student') + '</h1><p class="sub">Report period: ' + D(p.joinedAt) + ' to ' + D(Date.now()) + '</p>' +
      '<div class="prof"><div><span>Student ID</span>' + esc(p.code || '–') + '</div><div><span>Email</span>' + esc(p.email || '–') + '</div><div><span>Track</span>' + esc(cp.path || 'Not chosen') + '</div><div><span>Programme</span>' + esc(({ yojo: 'Yojo student', external: 'Institution student', institution: 'Institution student' })[p.origin] || p.origin || '–') + '</div>' +
      '<div><span>Batch</span>' + esc(((r.enrolments || [])[0] || {}).batch || 'Not assigned') + '</div><div><span>Joined</span>' + D(p.joinedAt) + '</div><div><span>Rank</span>' + esc((g.rank && g.rank.name) || '–') + '</div><div><span>Last active</span>' + (p.lastLogin ? D(p.lastLogin) : '–') + '</div></div>' +
      '<div class="kpi">' + kpi(att == null ? '–' : att + '%', 'Attendance (required ' + req + '%)', att != null && att < req ? 'bad' : '') + kpi(avg == null ? '–' : avg + '%', 'Assessment average', avg != null && avg < 50 ? 'warn' : '') +
      kpi((r.labs && r.labs.cleared) || 0, 'Hands-on labs cleared') + kpi((g.xp || 0).toLocaleString('en-IN'), 'Experience points (XP)') + kpi((pl.overall != null ? pl.overall : '–') + (pl.overall != null ? '%' : ''), 'Placement readiness') + '</div>' +
      '<section><h2>1. Courses and enrolment</h2>' + ((r.courses || []).length ? '<table><tr><th>Course</th><th>Status</th><th style="width:30%">Progress</th></tr>' + r.courses.map(function (c) {
        var pct = c.progress && c.progress.total ? Math.round(100 * c.progress.done / c.progress.total) : 0;
        return '<tr><td>' + esc(c.title) + '</td><td>' + esc(c.state) + '</td><td><div class="bar"><i style="width:' + pct + '%"></i></div><span class="muted">' + (c.progress ? c.progress.done + ' of ' + c.progress.total + ' lessons' : '–') + '</span></td></tr>'; }).join('') + '</table>' : '<p class="muted">No course enrolment recorded.</p>') + '</section>' +
      '<div class="two"><section><h2>2. Attendance</h2><table><tr><th>Status</th><th>Sessions</th></tr>' + ['present', 'late', 'absent', 'excused'].map(function (k) { return '<tr><td style="text-transform:capitalize">' + k + '</td><td>' + ((a.counts || {})[k] || 0) + '</td></tr>'; }).join('') + '</table>' +
      ((a.byCourse || []).length ? '<p class="muted" style="margin:.4rem 0 0">' + a.byCourse.map(function (c) { return esc(c.course) + ': ' + (c.pct == null ? '–' : c.pct + '%'); }).join(' · ') + '</p>' : '') + '</section>' +
      '<section><h2>3. Career path assessment</h2>' + (latest ? (latest.skipped ? '<p>Quiz skipped; chose <b>' + esc(latest.chosenPath || '–') + '</b>.</p>' : '<table><tr><th>Track</th><th>Fit</th></tr>' + ['Offensive', 'Defensive', 'GRC'].map(function (t) { return '<tr><td>' + t + '</td><td>' + ((latest.percentages || {})[t] || 0) + '%</td></tr>'; }).join('') + '</table><p class="muted" style="margin:.4rem 0 0">Suggested ' + esc(latest.suggested || '–') + ' · chosen ' + esc(latest.chosenPath || cp.path || '–') + ' · ' + D(latest.at) + '</p>') : '<p class="muted">Not taken yet.</p>') + '</section></div>' +
      '<section><h2>4. Assessments</h2>' + (asm.length ? '<table><tr><th>Assessment</th><th>Score</th><th>Result</th></tr>' + asm.map(function (x) { return '<tr><td>' + esc(x.title) + '</td><td>' + (x.score == null ? 'Not graded' : x.score + ' / ' + x.maxMarks) + '</td><td>' + (x.passed == null ? '–' : x.passed ? '<span class="ok">Passed</span>' : '<span class="no">Below pass mark</span>') + '</td></tr>'; }).join('') + '</table>' : '<p class="muted">No assessments attempted yet.</p>') + '</section>' +
      '<div class="two"><section><h2>5. Hands-on labs</h2><p><b>' + ((r.labs && r.labs.cleared) || 0) + '</b> labs cleared.</p>' + ((r.labs && r.labs.recent || []).length ? '<table><tr><th>Lab</th><th>Cleared on</th></tr>' + r.labs.recent.slice(0, 8).map(function (l) { return '<tr><td>' + esc(l.code) + '</td><td>' + D(l.at) + '</td></tr>'; }).join('') + '</table>' : '') + '</section>' +
      '<section><h2>6. Placement readiness</h2><table>' + [['Resume', (pl.parts.resume || {}).pct], ['Mock interviews', (pl.parts.mock || {}).pct], ['Internship', (pl.parts.internship || {}).pct], ['Portfolio', (pl.parts.portfolio || {}).pct]].map(function (x) { return '<tr><td>' + x[0] + '</td><td style="width:45%"><div class="bar"><i style="width:' + (x[1] || 0) + '%"></i></div><span class="muted">' + (x[1] == null ? '–' : x[1] + '%') + '</span></td></tr>'; }).join('') + '</table></section></div>' +
      '<section><h2>7. Trainer remarks</h2>' + (remarks.length ? '<table><tr><th>Remark</th><th>Trainer</th><th>Date</th></tr>' + remarks.slice(0, 8).map(function (m) { return '<tr><td>' + esc(m.text) + '</td><td>' + esc(m.author) + '</td><td>' + D(m.createdAt) + '</td></tr>'; }).join('') + '</table>' : '<p class="muted">No remarks recorded.</p>') + '</section>' +
      '<div class="sign"><div>Trainer</div><div>Head of Training, Yojo Cyber Academy</div><div>Date and institution seal</div></div>' +
      '<div class="ft"><span>Yojo Solutions · Visakhapatnam · This report is generated from the Yojo Cyber Academy records on ' + D(Date.now()) + '.</span><span>' + esc(rid) + '</span></div>';
    open('Student report · ' + (p.name || p.email || ''), REPORT_CSS, body);
  }

  /* ---------------- Certificate of Completion ---------------- */
  var CERT_CSS = '@page{size:A4 landscape;margin:0}*{box-sizing:border-box}html,body{margin:0;height:100%}body{font-family:Inter,Arial,sans-serif;color:#13213a;-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#fff}' +
    '.cert{position:relative;width:297mm;height:210mm;padding:12mm;background:linear-gradient(135deg,#f7fbff 0%,#ffffff 45%,#f3fbf7 100%);overflow:hidden}' +
    '.frame{position:absolute;inset:10mm;border:2.2mm solid #0b2e59;border-radius:3mm}.frame2{position:absolute;inset:13mm;border:.5mm solid #c9a24a;border-radius:2mm}' +
    '.corner{position:absolute;width:30mm;height:30mm;border:1.2mm solid #c9a24a}.c1{top:16mm;left:16mm;border-right:0;border-bottom:0}.c2{top:16mm;right:16mm;border-left:0;border-bottom:0}.c3{bottom:16mm;left:16mm;border-right:0;border-top:0}.c4{bottom:16mm;right:16mm;border-left:0;border-top:0}' +
    '.wm{position:absolute;inset:0;display:grid;place-items:center;opacity:.05}.wm img{width:120mm;height:120mm;object-fit:cover;border-radius:50%}' +
    '.in{position:relative;height:100%;display:flex;flex-direction:column;align-items:center;text-align:center;padding:14mm 30mm 0}' +
    '.brand{display:flex;align-items:center;gap:4mm}.brand img{width:17mm;height:17mm;border-radius:3mm;object-fit:cover}.brand b{font:700 15pt "Space Grotesk",Arial;letter-spacing:.18em;color:#0b2e59;display:block;text-align:left}.brand small{font-size:8pt;letter-spacing:.2em;color:#1f9d63;text-transform:uppercase}' +
    '.t1{font:600 30pt "Cormorant Garamond",Georgia,serif;letter-spacing:.06em;color:#0b2e59;margin:7mm 0 0;text-transform:uppercase}.t2{font-size:9.5pt;letter-spacing:.32em;text-transform:uppercase;color:#c9a24a;margin:1mm 0 6mm}' +
    '.pre{font-size:11pt;color:#4a5872}.name{font:600 italic 34pt "Cormorant Garamond",Georgia,serif;color:#13213a;margin:2mm 0 1mm;padding:0 10mm 1mm;border-bottom:.4mm solid #c9a24a}' +
    '.txt{font-size:11pt;color:#4a5872;max-width:190mm;margin:4mm 0 1mm;line-height:1.5}.course{font:700 17pt "Space Grotesk",Arial;color:#0b2e59;margin:1mm 0}' +
    '.row{position:absolute;left:30mm;right:30mm;bottom:24mm;display:flex;align-items:flex-end;justify-content:space-between}.sig{width:60mm;text-align:center;font-size:9pt;color:#4a5872}.sig i{display:block;height:11mm}.sig b{display:block;border-top:.3mm solid #13213a;padding-top:1.5mm;color:#13213a;font-size:9.5pt}' +
    '.seal{width:30mm;height:30mm;border-radius:50%;background:radial-gradient(circle,#e8c873 0%,#c9a24a 60%,#a8842f 100%);display:grid;place-items:center;color:#fff;font:700 7pt Inter;letter-spacing:.12em;text-align:center;box-shadow:0 0 0 1.2mm #fff,0 0 0 1.6mm #c9a24a}' +
    '.meta{position:absolute;left:0;right:0;bottom:15.5mm;text-align:center;font-size:7.5pt;color:#6b778c;letter-spacing:.04em}' +
    '.void{position:absolute;inset:0;display:grid;place-items:center;font:700 70pt Inter;color:rgba(192,57,43,.18);transform:rotate(-18deg);letter-spacing:.1em}';

  function certificate(c) {
    var name = (c.student && c.student.name) || (c.student && c.student.email) || 'Student';
    var course = typeof c.course === 'string' ? c.course : (c.course && c.course.title) || '';
    var body = '<div class="cert"><div class="wm"><img src="' + LOGO + '" alt=""></div><div class="frame"></div><div class="frame2"></div><i class="corner c1"></i><i class="corner c2"></i><i class="corner c3"></i><i class="corner c4"></i>' +
      '<div class="in"><div class="brand"><img src="' + LOGO + '" alt=""><div><b>YOJO SOLUTIONS</b><small>Cyber Academy</small></div></div>' +
      '<div class="t1">Certificate of Completion</div><div class="t2">Cybersecurity Training Programme</div>' +
      '<div class="pre">This is to certify that</div><div class="name">' + esc(name) + '</div>' +
      '<div class="txt">has successfully completed all required lessons, hands-on labs and assessments of the course</div><div class="course">' + esc(course) + '</div>' +
      '<div class="txt" style="font-size:10pt">at Yojo Cyber Academy, awarded on ' + D(c.issuedAt) + '.</div></div>' +
      '<div class="row"><div class="sig"><i></i><b>Head of Training</b>Yojo Cyber Academy</div><div class="seal">YOJO<br>VERIFIED<br>★</div><div class="sig"><i></i><b>Director</b>Yojo Solutions</div></div>' +
      '<div class="meta">Certificate ID <b>' + esc(c.code) + '</b> · The authenticity of this certificate can be verified with Yojo Solutions using its certificate ID.</div>' +
      (c.revokedAt ? '<div class="void">REVOKED</div>' : '') + '</div>';
    open('Certificate ' + c.code, CERT_CSS, body);
  }

  window.YojoPrint = { report: report, certificate: certificate };
})();
