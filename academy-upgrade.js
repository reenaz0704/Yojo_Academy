/* Yojo Student Academy: "Upgrade Plan" (owner, 19 Nov 2026).
   Free-plan students cannot buy courses. Buy Now, "Request paid access" (bottom of Courses), the Training Grid lock
   and the Upgrade Plan button in the profile menu all open one form; it is sent to the admins as a paid-plan request
   (POST /public/submissions, type course_enrolment), which shows in the Admin console's Enquiries inbox.
   Paid-plan students keep Buy Now, which opens checkout. */
(function () {
  'use strict';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var isPaid = function () { try { return me && me.stats && (me.stats.plan === 'paid'); } catch (e) { return false; } };
  var api = function () { return window.YojoAPI; };
  var say = function (m) { if (typeof toast === 'function') toast(m); };

  function open(course) {
    if (document.getElementById('upForm')) return;
    var P = (typeof me !== 'undefined' && me && me.profile) || {};
    var ov = document.createElement('div'); ov.className = 'overlay'; ov.id = 'upOv';
    ov.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="upT" style="max-width:520px">' +
      '<div class="row"><h2 id="upT" style="margin:0">⭐ Upgrade Plan</h2><button class="btn btn-sm" type="button" data-close aria-label="Close">✕</button></div>' +
      '<p class="note" style="margin:.4rem 0 1rem">Request the paid plan. An admin reviews it and contacts you with the fee and batch details. ' +
      'The paid plan unlocks the Training Grid, a trainer and mentor, live classes, graded assessments, certificates and course purchases.</p>' +
      '<style>#upForm label{display:grid;gap:.3rem;font-size:.85rem}#upForm input,#upForm select,#upForm textarea{width:100%;box-sizing:border-box;padding:.6rem .7rem}</style>' +
      '<form id="upForm" novalidate style="display:grid;gap:.7rem">' +
      '<label>Full name<input name="name" required maxlength="80" value="' + esc(P.name || (me && me.name) || '') + '"></label>' +
      '<label>Phone<input name="phone" required inputmode="tel" maxlength="15" placeholder="98xxxxxx10" value="' + esc(P.phone || '') + '"></label>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">' +
      '<label>How you want to learn<select name="mode"><option>Online</option><option>Classroom (Visakhapatnam)</option><option>Either</option></select></label>' +
      '<label>Track<select name="track"><option>Not sure yet</option><option>Offensive (Red Team)</option><option>Defensive (Blue Team)</option><option>GRC (Green Team)</option></select></label></div>' +
      '<label>Course you are interested in<input name="course" maxlength="120" placeholder="e.g. SOC Analyst" value="' + esc(course || '') + '"></label>' +
      '<label>When would you like to start?<select name="start"><option>This month</option><option>Next month</option><option>In 2 to 3 months</option></select></label>' +
      '<label>Anything else? (optional)<textarea name="msg" rows="3" maxlength="600" placeholder="Questions about fees, timings or batches"></textarea></label>' +
      '<p class="note" id="upErr" role="alert" style="color:var(--red,#ff5c5c);min-height:1em;margin:0"></p>' +
      '<button class="btn btn-primary" type="submit">Send request to admin</button></form></div>';
    document.body.appendChild(ov);
    var close = function () { ov.remove(); document.removeEventListener('keydown', key); };
    var key = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('[data-close]')) close(); });
    var f = ov.querySelector('#upForm'); setTimeout(function () { (f.name.value ? f.phone : f.name).focus(); }, 30);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = ov.querySelector('#upErr'), phone = f.phone.value.replace(/\D/g, '');
      if (!f.name.value.trim()) { err.textContent = 'Enter your name.'; return; }
      if (!/^\d{10,13}$/.test(phone)) { err.textContent = 'Enter a valid phone number.'; return; }
      var message = ['Name: ' + f.name.value.trim(), 'Phone: ' + phone, 'Mode: ' + f.mode.value, 'Track: ' + f.track.value,
        'Course: ' + (f.course.value.trim() || 'Not specified'), 'Start: ' + f.start.value, f.msg.value.trim() ? 'Note: ' + f.msg.value.trim() : ''].filter(Boolean).join('\n');
      var btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Sending…';
      var a = api();
      if (!a) { close(); say('Request noted. An admin will contact you.'); return; }
      a.post('/public/submissions', { type: 'course_enrolment', topic: 'Paid plan access', message: message.slice(0, 1900) }).then(function (r) {
        close();
        say(r && r.duplicate ? 'You already asked for the paid plan (' + r.reference + '). An admin will contact you.' : 'Request sent' + (r && r.reference ? ' (' + r.reference + ')' : '') + '. An admin will contact you about the paid plan.');
      }, function (x) { btn.disabled = false; btn.textContent = 'Send request to admin'; err.textContent = (x && (x.message || (x.problem && x.problem.message))) || 'Could not send the request. Try again.'; });
    });
  }
  window.YojoUpgrade = { open: open, isPaid: isPaid };

  // One capture listener: Upgrade buttons, "Request paid access", and Buy Now while on the free plan.
  document.addEventListener('click', function (e) {
    var up = e.target.closest('[data-upgrade], #goPaid');
    if (up) { e.preventDefault(); e.stopImmediatePropagation(); open(up.dataset.course || ''); return; }
    var buy = e.target.closest('a[href^="checkout.html?course="]');
    if (buy && !isPaid()) {
      e.preventDefault(); e.stopImmediatePropagation();
      var card = buy.closest('[data-title], .cx-card, .ac-detail, article, section');
      var t = (card && (card.getAttribute('data-title') || (card.querySelector('h1,h2,h3') || {}).textContent)) || (document.querySelector('#view h1') || {}).textContent || '';
      open(String(t).trim().slice(0, 120));
    }
  }, true);
})();

/* Job Hunter in the Training Grid's Placement Mission (owner, 19 Nov). The live placement page adds it itself; this
   also adds it to the sample (demo-data) placement page, so every signed-in student sees all roles they fit. */
(function () {
  'use strict';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function resumeText() {
    var api = window.YojoAPI, t = [];
    try { var k = Object.keys(localStorage).filter(function (x) { return x.indexOf('yojo_resume_builder_') === 0; })[0]; var b = k && JSON.parse(localStorage.getItem(k));
      if (b) t.push((b.personal && b.personal.headline) || '', b.summary || '', (b.skills || []).join(', '), JSON.stringify(b.experience || []), JSON.stringify(b.projects || []), JSON.stringify(b.certifications || [])); } catch (e) {}
    var P = (typeof me !== 'undefined' && me && me.profile) || {};
    t.push(P.headline || '', P.objective || '', (P.skills || []).join(', '), (P.certs || P.certifications || []).join ? (P.certs || P.certifications || []).join(', ') : '');
    if (!api) return Promise.resolve(t.filter(Boolean).join('\n'));
    return api.get('/student/resume').then(function (r) { var rv = r.resume || r; t.push(rv.headline || '', rv.objective || '', (rv.skills || []).join(', '), (rv.certifications || []).join(', ')); return t.filter(Boolean).join('\n'); }, function () { return t.filter(Boolean).join('\n'); });
  }
  function mount(host) {
    var sec = document.createElement('section'); sec.className = 'card'; sec.id = 'plJobs'; sec.style.marginTop = '1rem';
    sec.innerHTML = '<h3>🎯 Job Hunter <span class="note">Roles you fit, from your resume</span></h3>' +
      '<p class="note">We read your resume once to find your skills and experience, then match live openings (or sample roles when live search is unavailable). Nothing is stored.</p>' +
      '<div class="row" style="justify-content:flex-start;gap:.5rem;flex-wrap:wrap;margin:.6rem 0"><button type="button" class="btn btn-sm btn-primary" data-jh="mine">Match my Yojo resume</button>' +
      '<label class="btn btn-sm" style="cursor:pointer">Upload a PDF or DOCX<input type="file" accept=".pdf,.docx" hidden data-jh="file"></label></div><div data-jh="out"></div>';
    host.appendChild(sec);
    var out = sec.querySelector('[data-jh="out"]');
    var card = function (j) {
      return '<div class="item" style="display:grid;gap:.25rem"><div class="row"><b>' + esc(j.title) + '</b><span class="chip g">' + j.match + '% match</span></div>' +
        '<span class="note">' + esc(j.company) + ' · ' + esc(j.location) + (j.salary ? ' · ' + esc(j.salary) : '') + (j.url ? ' · <a href="' + esc(j.url) + '" target="_blank" rel="noopener nofollow">View posting ↗</a>' : '') + '</span>' +
        (j.matched && j.matched.length ? '<span class="note">Matched: ' + j.matched.map(esc).join(', ') + '</span>' : '') + '</div>';
    };
    var run = function (file) {
      out.innerHTML = '<p class="note">Reading your resume and searching for roles…</p>';
      var fd = new FormData(); fd.append('resume', file, file.name);
      fetch(((window.YojoAPI && window.YojoAPI.base) || '/api/v1') + '/public/job-matches', { method: 'POST', body: fd, credentials: 'include' })
        .then(function (res) { return res.json().then(function (j) { if (!res.ok) throw new Error(j.message || 'Could not read that resume.'); return j; }); })
        .then(function (r) {
          out.innerHTML = '<p class="note">Best fit: <b>' + esc(r.searchedFor) + '</b> · ' + esc(r.level) + (r.skills && r.skills.length ? ' · Skills found: ' + r.skills.slice(0, 8).map(esc).join(', ') : '') + '</p>' +
            (r.roles.length ? '<div class="list">' + r.roles.map(card).join('') + '</div>' : '<p class="note">No matching roles yet. Add your skills and tools to your resume and try again.</p>') +
            '<p class="note" style="margin-top:.5rem">' + esc(r.sourceNote) + '</p>';
        }, function (e) { out.innerHTML = '<p class="note" style="color:var(--red,#ff5c5c)">' + esc(e.message) + '</p>'; });
    };
    sec.querySelector('[data-jh="mine"]').addEventListener('click', function () {
      resumeText().then(function (t) {
        if (t.replace(/\s/g, '').length < 80) { out.innerHTML = '<p class="note">Your Yojo resume is still short. Add your skills and a few lines in My Resume, or upload a PDF or DOCX.</p>'; return; }
        run(new File([t], 'yojo_resume.txt', { type: 'text/plain' }));
      });
    });
    sec.querySelector('[data-jh="file"]').addEventListener('change', function (e) { var f = e.target.files[0]; if (f) run(f); e.target.value = ''; });
  }
  var check = function () {
    var host = document.querySelector('.lms-main[data-page="placement"]');
    if (host && !document.getElementById('plJobs') && !host.querySelector('.lms-lock')) mount(host);
  };
  var view = document.getElementById('view');
  if (view) new MutationObserver(function () { clearTimeout(check.t); check.t = setTimeout(check, 400); }).observe(view, { childList: true, subtree: true });
})();
