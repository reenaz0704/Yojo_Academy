/* Missions 1-3 front end. One engine, one config per mission. Uses academy.html globals: me, saveDb, $, $$, esc, toast, modal, addXp, renderHeader.
   All XP, quiz grading are decided by mission-api; this file only renders and relays. */
/* Lab access (owner, 9 Nov). LAB_ACCESS 'all': every lab is open to everyone (now). 'one-per-category': only the first
   lab of each category is open (planned after hosting). Set window.YOJO_LAB_ACCESS before this file loads to switch. */
const LAB_ACCESS = window.YOJO_LAB_ACCESS || 'all';
const SHOW_CLEARED_RIBBON = false;  // the diagonal "CLEARED" stamp on cleared cards (progress and XP are still kept)
const LAB_ORDER = ['INT-01', 'REC-01', 'WEB-01', 'INFO-01', 'DOM-01', 'SUB-01', 'END-01', 'DIR-01', 'IMG-01',
  'XSS-01', 'DXSS-01', 'SXSS-01', 'PATH-01', 'PATH-02', 'PATH-03', 'PATH-04', 'PATH-05', 'AC-01', 'AC-02', 'AC-03', 'AC-04', 'AC-05', 'BIZ-01', 'BIZ-02', 'BIZ-03', 'BIZ-05', 'AUTH-02', 'AUTH-03', 'AUTH-04', 'AUTH-05', 'BIZ-06', 'SQLI-01', 'SQLI-02', 'SQLI-03', 'SQLI-04', 'SQLI-05', 'SOC-01'];
const LAB_CATS = { 'INT-01': 'GRC', 'REC-01': 'Offensive', 'WEB-01': 'Offensive', 'INFO-01': 'Offensive', 'DOM-01': 'Defensive',
  'SUB-01': 'Offensive', 'END-01': 'Offensive', 'DIR-01': 'Offensive', 'IMG-01': 'Offensive',
  'XSS-01': 'Offensive', 'DXSS-01': 'Offensive', 'SXSS-01': 'Offensive', 'PATH-01': 'Offensive', 'PATH-02': 'Offensive', 'PATH-03': 'Offensive', 'PATH-04': 'Offensive', 'PATH-05': 'Offensive', 'AC-01': 'Offensive', 'AC-02': 'Offensive', 'AC-03': 'Offensive', 'AC-04': 'Offensive', 'AC-05': 'Offensive', 'BIZ-01': 'Offensive', 'BIZ-02': 'Offensive', 'BIZ-03': 'Offensive', 'BIZ-05': 'Offensive', 'AUTH-02': 'Offensive', 'AUTH-03': 'Offensive', 'AUTH-04': 'Offensive', 'AUTH-05': 'Offensive', 'BIZ-06': 'Offensive', 'SQLI-01': 'Offensive', 'SQLI-02': 'Offensive', 'SQLI-03': 'Offensive', 'SQLI-04': 'Offensive', 'SQLI-05': 'Offensive', 'SOC-01': 'Defensive' };  // drives the Missions filters
const labOpen = id => LAB_ACCESS !== 'one-per-category' || LAB_ORDER.find(x => LAB_CATS[x] === LAB_CATS[id]) === id;
/* Owner, 10 Dec: lab hints cost XP. Hint 1, 2, 3 = 5%, 10%, 15% of the student's current XP, opened in order after a
   Yes / No question; the Academy server takes the XP once, and an opened hint stays open. Local development: free. */
function hintGate(base) {
  const view = document.getElementById('view'); if (!view) return;
  const items = [...view.querySelectorAll('details')].map(d => [d, (/^\s*Hint\s+(\d)/.exec(d.querySelector('summary')?.textContent || '') || [])[1]]).filter(x => x[1]);
  if (!items.length || !window.YojoAPI) return;
  const lab = base.replace(/^\/api\//, ''), api = window.YojoAPI;
  let info = null;
  const show = (d, t) => { const sp = d.querySelector('[data-hint-text]'); if (sp && t) sp.innerHTML = t; d.dataset.paid = '1'; d.open = true; };
  const load = () => api.get('/student/labs/' + lab + '/hints').then(r => { info = r; items.forEach(([d, n]) => { if (r.opened.includes(+n)) show(d, r.texts[n]); }); }).catch(() => {});
  load();
  items.forEach(([d, n]) => {
    const sm = d.querySelector('summary'); if (sm.dataset.gate) return; sm.dataset.gate = '1';
    sm.addEventListener('click', ev => {
      if (d.dataset.paid || d.open) return;
      ev.preventDefault();
      const pct = (info && info.pcts[n - 1]) || [5, 10, 15][n - 1], total = (info && info.total) || 0, cost = Math.round(total * pct / 100);
      const ov = modal(`<h2>Unlock hint ${n}?</h2><p>If you sacrifice <b>${pct}%</b> of your current XP (<b>${cost} XP</b> of ${total}), you will receive this hint.</p><p class="note">Do you choose to accept it?</p>
        <div class="row" style="gap:.6rem;justify-content:flex-end"><button class="btn btn-ghost" data-close>No</button><button class="btn btn-primary" data-yes>Yes</button></div>`);
      ov.querySelector('[data-yes]').addEventListener('click', async e2 => {
        e2.target.disabled = true;
        try {
          const r = await api.post('/student/labs/' + lab + '/hints/' + n);
          show(d, r.text); ov.remove();
          if (info) { info.total = r.total; if (!info.opened.includes(+n)) info.opened.push(+n); }
          if (r.xpCost && typeof me !== 'undefined' && me.stats) { me.stats.xp = Math.max(0, me.stats.xp - r.xpCost); if (typeof saveDb === 'function') saveDb(); if (typeof renderHeader === 'function') renderHeader(); }
          toast(r.xpCost ? `Hint ${n} unlocked: −${r.xpCost} XP.` : `Hint ${n} unlocked.`);
        } catch (x) { e2.target.disabled = false; toast((x && x.problem && x.problem.message) || 'Could not open the hint. Try again.'); }
      });
    });
  });
}

/* One-by-one labs (owner, 28 Dec): the server opens the next lab after any judged answer, right or wrong, and allows one
   more try after a wrong one. This page only shows what the server says (locked_by, tries_left). */
const LAB_PAGES = {};      // lab code -> page name, filled by makeMission
let labAnswers = 0;        // goes up after each judged answer, so locked cards ask the server again
const labHref = id => '#/academy/mission/' + LAB_PAGES[id];
const nextLab = id => LAB_ORDER[LAB_ORDER.indexOf(id) + 1] || null;
const nextLabBtn = id => nextLab(id) && LAB_PAGES[nextLab(id)] ? `<a class="btn btn-primary" href="${labHref(nextLab(id))}">Go to the next lab: ${nextLab(id)}</a>` : '';

function makeMission(CFG) {
  const API = window.YOJO_M1_API || `http://${location.hostname}:8100`;
  // live site: go through the Academy API (it signs lab calls); local development keeps talking to mission-api directly
  const VIA_ACADEMY = !window.YOJO_M1_API && !!window.YojoAPI && !/^(localhost|127\.|\[::1\])/.test(location.hostname);
  let MAX = CFG.MAX;  // practical missions take the configured reward from the server
  const PRACTICAL = CFG.KIND === 'practical';
  const { ID, BASE, XPK, LESSON, SLUG, TITLE, DESC, LEVEL, MINS, LESSON_XP, PER_Q, KEYWORDS } = CFG;
  const pct = x => Math.min(100, Math.round(100 * (x || 0) / MAX));
  const CID = CFG.CARD;
  LAB_PAGES[ID] = SLUG;
  const st = { tab: 'lesson', sec: 0, mission: null, prog: null, sess: null, answers: [], qi: 0, result: null, busy: false, offline: false, token: null };
  async function http(path, opts = {}, retry = true) {
    if (VIA_ACADEMY) {  // live site: the Academy server signs each call for the signed-in student
      const p = '/student/labs/' + path.replace(/^\/api\//, '');
      const b = opts.body ? JSON.parse(opts.body) : undefined;
      try { return await (opts.method === 'POST' ? YojoAPI.post(p, b) : YojoAPI.get(p)); }
      catch (e) { throw { status: e.status || 0, msg: (e.problem && e.problem.message) || 'Something went wrong.' }; }
    }
    if (!st.token) {
      const r = await fetch(API + BASE+'/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: me.email, name: me.name || '' }) });
      if (!r.ok) throw { status: r.status };
      st.token = (await r.json()).token;
    }
    const r = await fetch(API + path, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + st.token } });
    if (r.status === 401 && retry) { st.token = null; return http(path, opts, false); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw { status: r.status, msg: typeof data.detail === 'string' ? data.detail : 'Something went wrong.' };
    return data;
  }
  const post = (p, b) => http(p, { method: 'POST', body: JSON.stringify(b || {}) });
  const failMsg = e => e && e.msg ? e.msg : 'Could not reach the mission service. Check your connection and try again.';

  /* Backend is the only XP authority; the local profile just mirrors what it confirmed. */
  function sync(p) {
    st.prog = p; const s = me.stats, prev = s[XPK] || 0;
    const gain = p.xp - prev;
    if (gain > 0) { addXp(gain); s[XPK] = p.xp; }
    if (p.completed && !s.cleared.includes(ID)) s.cleared.push(ID);
    if (p.completed) dispatchEvent(new CustomEvent('yojo:lab-done', { detail: { code: ID } }));  // city campaign (academy-cities.js)
    saveDb(); renderHeader();
    if (gain > 0) flashXp(gain);  // same tick as the header total, only after the server confirmed
  }
  /* "+N XP" pops up on the top-bar XP chip at the moment its total changes */
  function flashXp(n) {
    const el = $('#hXp'), chip = el && (el.closest('.stat-chip') || el.parentElement); if (!chip || !chip.animate) return;
    chip.style.position = 'relative';
    const f = document.createElement('span'); f.textContent = '+' + n + ' XP'; f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:absolute;left:50%;top:100%;transform:translateX(-50%);color:var(--amber);font:700 .8rem var(--f-mono);pointer-events:none;white-space:nowrap;z-index:50';
    chip.appendChild(f);
    f.animate([{ opacity: 0, transform: 'translate(-50%,-6px)' }, { opacity: 1, transform: 'translate(-50%,6px)', offset: .25 }, { opacity: 0, transform: 'translate(-50%,22px)' }], { duration: 1800 }).onfinish = () => f.remove();
    chip.animate([{ boxShadow: '0 0 0 0 rgba(255,176,0,.7)' }, { boxShadow: '0 0 0 8px rgba(255,176,0,0)' }], { duration: 900 });
  }
  async function load() {
    let d;
    try { d = await http(BASE+'/mission'); } catch (e) { st.offline = true; return; }  // only a failed request means offline
    st.mission = d; st.offline = false; st.seen = labAnswers; MAX = d.max_xp || MAX;
    try { sync(d.progress); } catch (e) { st.prog = d.progress; }  // the local profile not being ready yet is not an outage
    if (!PRACTICAL && !st.answers.length) st.answers = Array(d.questions.length).fill(null);
    if (PRACTICAL) st.sess = await http(BASE+'/session/current').catch(() => null);
  }
  const todo = p => [!p.lesson_completed && 'finish the lesson', !p.quiz_scored && 'take the quiz'].filter(Boolean).join(', ') || 'nothing';

  const live = () => st.sess && st.sess.status === 'active';
  const lockedBy = () => (st.prog && st.prog.locked_by) || null;
  const outOfTries = () => !!st.prog && !st.prog.completed && st.prog.tries_left === 0;

  function status() {
    const p = st.prog; if (!p) return '<span class="chip">Not started</span>';
    return p.completed ? '<span class="chip g">Completed</span>' : outOfTries() ? '<span class="chip">Answered · 0 XP</span>' : (p.lesson_completed || p.quiz_scored || p.attempts || live()) ? '<span class="chip b">In progress</span>' : '<span class="chip">Not started</span>';
  }
  /* ---- mission card on the Missions page ---- */
  async function card() {
    const CAT = LAB_CATS[ID] || 'Offensive', open = labOpen(ID);
    const grid = $('#mGrid'); if (!grid || (typeof mFilter !== 'undefined' && mFilter !== 'All' && mFilter !== CAT)) return;
    const q = (typeof mSearch !== 'undefined' ? mSearch : '').toLowerCase();
    if (q && !KEYWORDS.includes(q)) return;
    const el = document.createElement('div'); el.id = CID+'Card'; grid.append(el); $$('#mGrid > p.note').forEach(x => x.remove());
    const draw = () => {
      const p = st.prog || {}, done = p.completed;
      el.className = 'mission' + (done && SHOW_CLEARED_RIBBON ? ' cleared' : '') + (open ? '' : ' locked'); el.dataset.cat = CAT;
      const need = lockedBy();
      if (!open || need) {  // the lab before it has no answer yet (or LAB_ACCESS 'one-per-category')
        if (need) el.className = 'mission locked';
        el.innerHTML = `<div class="row"><span class="chip b">${ID}</span><span class="chip">${CAT}</span><span class="chip a">🔒 Locked</span></div><b>${TITLE}</b>
          <span class="note">${DESC}</span><div class="row note"><span>${LEVEL} · ${MINS} min</span><span class="mono" style="color:var(--amber)">${MAX} XP</span></div>
          ${need ? `<span class="note">Submit an answer in <a href="${labHref(need)}">${need}</a> to open this lab.</span>` : ''}
          <div class="row"><button class="btn btn-sm" disabled aria-disabled="true">🔒 Locked</button></div>`;
        return;
      }
      el.innerHTML = `<div class="row"><span class="chip b">${ID}</span><span class="chip">${CAT}</span><span class="chip g">Free &amp; Premium</span>${status()}</div><b>${TITLE}</b>
        <span class="note">${DESC}</span>
        <div class="row note"><span>${LEVEL} · ${MINS} min</span><span class="mono" style="color:var(--amber)">${p.xp || 0}/${MAX} XP</span></div>
        <div class="bar" aria-label="Mission progress"><i style="width:${pct(p.xp)}%"></i></div>
        ${st.offline ? '<span class="note" style="color:var(--red)">Mission service offline. Retry shortly.</span>' : ''}
        <div class="row"><button class="btn btn-sm btn-primary" id="${CID}Start" ${st.busy ? 'disabled' : ''}>${PRACTICAL ? (st.busy && !CFG.START_OPENS_PAGE ? 'Starting…' : live() ? '▶ Resume' : done ? 'Replay (0 XP)' : '▶ Start') : done ? 'Replay (0 XP)' : p.xp ? '▶ Resume' : '▶ Start'}</button>${PRACTICAL && live() ? `<button class="btn btn-sm btn-amber" id="${CID}Stop" ${st.busy ? 'disabled' : ''}>■ Stop</button>` : ''}<button class="btn btn-sm" id="${CID}Info">Info</button></div>`;
      $('#'+CID+'Start', el).onclick = async () => {
        if (!PRACTICAL || CFG.START_OPENS_PAGE || live() || done) { location.hash = '#/academy/mission/' + SLUG; return; }  // Replay and Resume open the mission page
        if (await startSession(draw)) location.href = st.sess.url;  // redirect to the assigned lab target
      };
      const sb = $('#'+CID+'Stop', el); if (sb) sb.onclick = () => stopSession(draw);
      $('#'+CID+'Info', el).onclick = info;
    };
    draw(); if (!st.mission || st.offline || (lockedBy() && st.seen !== labAnswers)) { await load(); if (el.isConnected) draw(); }
  }
  function info() {
    if (PRACTICAL) return modal(`<div class="row"><span class="chip b">${ID} · ${LEVEL}</span><button class="btn btn-sm" data-close>Close</button></div><h2>${TITLE}</h2>
      <p class="note">${CFG.INFO_DESC}</p>
      <div class="list"><div class="item"><span>Duration</span><b>${MINS} minutes</b></div><div class="item"><span>Type</span><b>Hands-on practical</b></div><div class="item"><span>Reward</span><b class="mono" style="color:var(--amber)">${MAX} XP, paid once</b></div></div>
      <p class="note"><b>You will be able to:</b> ${CFG.OBJECTIVES}</p>
      <p class="note"><b>To complete:</b> ${CFG.INFO_TODO}</p>
      <p class="note">Open to free and premium learners.</p>`);
    modal(`<div class="row"><span class="chip b">${ID} · ${LEVEL}</span><button class="btn btn-sm" data-close>Close</button></div><h2>${TITLE}</h2>
      <p class="note">${CFG.INFO_DESC}</p>
      <div class="list"><div class="item"><span>Duration</span><b>${MINS} minutes</b></div><div class="item"><span>Theory lesson</span><b class="mono" style="color:var(--amber)">+${LESSON_XP} XP</b></div><div class="item"><span>${CFG.QN}-question quiz</span><b class="mono" style="color:var(--amber)">+${PER_Q} XP each (${CFG.QN * PER_Q})</b></div><div class="item"><span>Maximum</span><b class="mono" style="color:var(--amber)">${MAX} XP</b></div></div>
      <p class="note"><b>You will be able to:</b> ${CFG.OBJECTIVES}</p>
      <p class="note"><b>To complete:</b> finish the lesson and take the quiz.</p>
      <p class="note">Open to free and premium learners. XP is paid once, by the server. Quiz retries are practice only.</p>`);
  }
  let counting = false;
  /* Start Lab: open the new tab NOW on the real /lab-launching.html page (so the browser allows the popup and the
     5→1 countdown shows IN that tab, never on the Academy page). Once the container is ready we post it the URL. */
  async function launchWithCountdown(redraw) {
    if (st.busy || counting) return; counting = true;
    const tab = window.open('lab-launching.html', '_blank');  // same-origin countdown page; it runs the timer itself
    const post = m => { try { tab && !tab.closed && tab.postMessage(m, location.origin); } catch (e) {} };
    try {
      const ok = await startSession(redraw);  // provisions the container while the tab counts down
      if (ok && st.sess && st.sess.url) {
        if (tab && !tab.closed) post({ yojoLabUrl: st.sess.url });
        else window.open(st.sess.url, '_blank', 'noopener');  // popup was blocked: open directly
      } else {
        post({ yojoLabError: true });
      }
    } finally { counting = false; }
  }
  async function startSession(redraw) {
    if (st.busy) return false; st.busy = true; redraw && redraw(); let ok = false;
    try { st.sess = await post(BASE+'/session/start'); ok = true; }
    catch (e) { toast(failMsg(e)); }
    st.busy = false; redraw && redraw(); return ok;
  }
  async function stopSession(redraw) {
    if (st.busy || !st.sess) return; st.busy = true; redraw && redraw();
    try { st.sess = await post(BASE+'/session/stop', { session_id: st.sess.session_id }); toast('Lab session stopped.'); }
    catch (e) { toast(failMsg(e)); }
    st.busy = false; redraw && redraw();
  }
  /* ---- practical mission page (lab target + submission form) ---- */
  function drawPractical() {
    const p = st.prog || { xp: 0 }, s = st.sess, active = live();
    const state = st.busy ? 'Working…' : active ? 'Lab ready' : !s || s.status === 'none' ? 'Not started' : { stopped: 'Stopped', expired: 'Session expired', failed: 'Failed to start', starting: 'Starting…' }[s.status] || s.status;
    $('#view').innerHTML = `<div class="row" style="flex-wrap:wrap;margin-bottom:.4rem"><div><a class="note" href="#/academy/missions">← Missions</a><h1>${TITLE}</h1><p class="note">${ID} · ${LEVEL} · ${MINS} min · Hands-on</p></div><div style="display:grid;gap:.3rem;justify-items:end">${status()}<span class="mono" style="color:var(--amber)">${p.xp}/${MAX} XP</span></div></div>
      <div class="bar" aria-label="Mission XP"><i style="width:${pct(p.xp)}%"></i></div>
      <div class="row note" style="margin:.5rem 0;flex-wrap:wrap" aria-label="Mission steps"><span>${active || p.completed || p.attempts ? '✅' : '⬜'} Start lab</span><span>${p.attempts || p.completed ? '✅' : '⬜'} Submit answer</span><span>${p.completed ? '✅' : '⬜'} Solved</span></div>
      ${st.offline ? '<div class="card" role="alert"><b>Mission service offline.</b> <span class="note">Starting the lab and submitting need the server.</span> <button class="btn btn-sm" id="m1Retry">Retry</button></div>' : ''}
      <section class="card" style="display:grid;gap:.8rem;margin-top:.8rem"><div class="row"><h2>Target lab</h2><span class="chip ${active ? 'g' : ''}" role="status">${state}</span></div>
        ${outOfTries() ? '<p class="note" role="status">You used both tries for this lab, so it gives no XP. The next lab is open.</p>' : ''}
        ${s && s.status === 'expired' ? '<p class="note" role="alert">Your lab session expired. Start a new one: your progress and earned XP are kept.</p>' : ''}
        ${typeof CFG.INSTR === 'function' ? CFG.INSTR(st.mission || {}, st.sess) : CFG.INSTR}
        ${active ? `<div class="item" style="display:grid;gap:.2rem"><b>Your target</b><code>${esc(s.url)}</code><span class="note">Only this URL is in scope.</span></div>` : ''}
        <div class="row">${active ? `<a class="btn btn-primary" href="${esc(s.url)}" id="m3Open" target="_blank" rel="noopener">Open target</a><button class="btn btn-amber" id="m3Stop" ${st.busy ? 'disabled' : ''}>■ Stop lab</button>` : `<button class="btn btn-primary" id="m3Start" ${st.busy || outOfTries() ? 'disabled' : ''}>${st.busy ? 'Starting…' : '▶ Start lab'}</button>`}</div></section>
      <section class="card" style="display:grid;gap:.6rem;margin-top:.8rem"><h2>${CFG.FORM.title}</h2>
        ${p.completed ? '<div class="item"><span>✅ Mission completed</span><span class="chip g">XP already awarded</span></div>' : ''}
        <form id="m3Form" style="display:grid;gap:.5rem" aria-label="${CFG.FORM.button}">
          <label for="m3Ans"><b>${CFG.FORM.label}</b> <span class="note">${CFG.FORM.note}</span></label>
          ${CFG.FORM.hint ? `<p class="note" style="margin:0">💡 <b>Hint:</b> ${CFG.FORM.hint}</p>` : ''}
          <div class="row"><input id="m3Ans" autocomplete="off" spellcheck="false" maxlength="200" placeholder="${CFG.FORM.placeholder}" value="${esc(st.answerText || '')}" style="flex:1;min-width:0"><button class="btn btn-primary" type="submit" ${st.busy || !active || outOfTries() ? 'disabled' : ''}>${st.busy ? 'Checking…' : CFG.FORM.button}</button></div>
          ${outOfTries() ? '' : !active ? '<span class="note">Start the lab to submit.</span>' : ''}
          ${!p.completed && p.tries_left === 2 ? '<span class="note">You have 2 tries. Any answer opens the next lab. Only a correct answer gives XP.</span>' : !p.completed && p.tries_left === 1 ? '<span class="note">You have 1 try left.</span>' : ''}
          <div id="m3Result" role="status" class="note">${st.feedback ? st.feedback : ''}</div></form>
        ${p.submitted && nextLabBtn(ID) ? `<div class="row" style="flex-wrap:wrap;gap:.6rem">${nextLabBtn(ID)}</div>` : ''}</section>`;
    const rb = $('#m1Retry'); if (rb) rb.onclick = view;
    const a = $('#m3Start'), b = $('#m3Stop'), o = $('#m3Open'), f = $('#m3Form'), inp = $('#m3Ans');
    if (a) a.onclick = () => launchWithCountdown(drawPractical);
    if (b) b.onclick = () => stopSession(drawPractical);
    if (inp) inp.oninput = () => { st.answerText = inp.value; };
    f.onsubmit = async e => {
      e.preventDefault(); const answer = inp.value.trim(); if (!answer || st.busy || !live()) return;
      st.answerText = answer; st.busy = true; st.feedback = ''; drawPractical();
      try {
        const r = await post(BASE+'/submit', { session_id: st.sess.session_id, answer }); labAnswers++; sync(r.progress);
        const again = r.progress.tries_left ? `${CFG.RETRY} You have ${r.progress.tries_left} more try.` : 'That was your last try, so this lab gives no XP.';
        st.feedback = r.accepted ? (r.awarded ? `✅ ${esc(r.message)} Mission completed: +${r.awarded} XP.` : `✅ ${esc(r.message)} You already completed this mission, so no extra XP.`) : `❌ ${esc(r.message)} ${again}${nextLab(ID) ? ' The next lab is open.' : ''}`;
        if (r.accepted) st.answerText = '';
        // city campaign pop-up: "city saved" or "try again" (academy-cities.js)
        dispatchEvent(new CustomEvent('yojo:lab-result', { detail: { ok: !!r.accepted, last: r.progress.tries_left === 0, first: !!(r.accepted && r.awarded), code: ID, title: TITLE, msg: r.accepted ? r.message : `${r.message} ${r.progress.tries_left ? 'You have 1 more try.' : 'That was your last try.'}${nextLab(ID) ? ' The next lab is open.' : ''}` } }));
      } catch (x) {
        st.feedback = `⚠️ ${esc(failMsg(x))} Your answer is kept, you can retry.`;
        if (x && x.status === 410) { try { st.sess = await http(BASE+'/session/current'); } catch (_) {} }
      }
      st.busy = false; drawPractical();
    };
    hintGate(BASE);
  }
  /* Coming back from the target (Back button, other tab, bfcache): re-read the session so the page never shows a stale lab state */
  if (PRACTICAL) {
    const refresh = async () => {
      if (location.hash !== '#/academy/mission/' + SLUG || st.busy) return;
      try {
        const cur = await http(BASE+'/session/current'), old = st.sess || {};
        if (cur.status !== old.status || cur.session_id !== old.session_id) { st.sess = cur; st.prog = (await http(BASE+'/progress')); drawPractical(); }
      } catch (_) { /* offline: keep what is shown */ }
    };
    addEventListener('pageshow', e => { if (e.persisted) refresh(); });
    addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }
  /* ---- mission page ---- */
  async function view() {
    $('#view').innerHTML = '<p class="note" role="status">Loading mission…</p>';
    await load(); render();
  }
  function drawLocked(need) {
    $('#view').innerHTML = `<a class="note" href="#/academy/missions">← Missions</a><h1>${TITLE}</h1><p class="note">${ID} · ${LEVEL} · ${MINS} min</p>
      <section class="card" style="display:grid;gap:.8rem;margin-top:.8rem"><h2>🔒 This lab is locked</h2><p>Labs open one by one. Submit an answer in <b>${need}</b> to open this one.</p>
      <div class="row"><a class="btn btn-primary" href="${labHref(need)}">Go to ${need}</a></div></section>`;
  }
  function render() {
    if (lockedBy()) return drawLocked(lockedBy());
    if (PRACTICAL) return drawPractical();
    const p = st.prog || { xp: 0 }, tabs = [['lesson', 'Lesson'], ['quiz', 'Quiz']];
    $('#view').innerHTML = `<div class="row" style="flex-wrap:wrap;margin-bottom:.4rem"><div><a class="note" href="#/academy/missions">← Missions</a><h1>${TITLE}</h1><p class="note">${ID} · ${LEVEL} · ${MINS} min</p></div><div style="display:grid;gap:.3rem;justify-items:end">${status()}<span class="mono" style="color:var(--amber)">${p.xp}/${MAX} XP</span></div></div>
      <div class="bar" aria-label="Mission XP"><i style="width:${pct(p.xp)}%"></i></div>
      <div class="row note" style="margin:.5rem 0;flex-wrap:wrap" aria-label="Mission steps"><span>${p.lesson_completed ? '✅' : '⬜'} Lesson</span><span>${p.quiz_scored ? '✅' : '⬜'} Quiz</span></div>
      ${st.offline ? '<div class="card" role="alert"><b>Mission service offline.</b> <span class="note">You can read the lesson, but completing it and taking the quiz need the server.</span> <button class="btn btn-sm" id="m1Retry">Retry</button></div>' : ''}
      <div class="filters" role="tablist" aria-label="Mission sections" style="margin:.8rem 0">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${k === st.tab}" aria-pressed="${k === st.tab}" data-m1t="${k}">${l}</button>`).join('')}</div><div id="m1Body"></div>`;
    $$('[data-m1t]').forEach(b => b.onclick = () => { st.tab = b.dataset.m1t; render(); });
    const rb = $('#m1Retry'); if (rb) rb.onclick = view;
    ({ lesson: drawLesson, quiz: drawQuiz }[st.tab])();
  }
  function drawLesson() {
    const p = st.prog || {}, i = st.sec, [t, body] = LESSON[i], last = i === LESSON.length - 1;
    $('#m1Body').innerHTML = `<section class="card" style="display:grid;gap:.8rem"><div class="row"><span class="chip">Section ${i + 1} of ${LESSON.length}</span>${p.lesson_completed ? '<span class="chip g">Lesson completed</span>' : ''}</div>
      <div class="filters" role="group" aria-label="Lesson sections">${LESSON.map((s, k) => `<button data-sec="${k}" aria-pressed="${k === i}" aria-label="Section ${k + 1}: ${s[0]}">${k + 1}</button>`).join('')}</div>
      <h2>${t}</h2>${body}
      <div class="row"><button class="btn" id="m1Prev" ${i ? '' : 'disabled'}>← Back</button>
      ${last ? `<button class="btn btn-primary" id="m1Done" ${st.busy || p.lesson_completed ? 'disabled' : ''}>${p.lesson_completed ? 'Lesson completed · XP already awarded' : `Mark Lesson Completed (+${LESSON_XP} XP)`}</button>` : '<button class="btn btn-primary" id="m1Next">Next →</button>'}</div></section>`;
    $$('[data-sec]').forEach(b => b.onclick = () => { st.sec = +b.dataset.sec; drawLesson(); });
    const pv = $('#m1Prev'), nx = $('#m1Next'), dn = $('#m1Done');
    if (pv) pv.onclick = () => { st.sec--; drawLesson(); }; if (nx) nx.onclick = () => { st.sec++; drawLesson(); };
    if (dn) dn.onclick = async () => {
      if (st.busy) return; st.busy = true; drawLesson();
      try { const r = await post(BASE+'/lesson/complete'); sync(r.progress); toast(r.awarded ? `Lesson completed: +${r.awarded} XP` : 'Lesson already completed. No extra XP.'); st.offline = false; }
      catch (e) { toast(failMsg(e)); }
      st.busy = false; render();
    };
  }
  function drawQuiz() {
    const m = st.mission, p = st.prog || {};
    if (!m) { $('#m1Body').innerHTML = '<section class="card"><p class="note">The quiz needs the mission service. Retry once it is back.</p></section>'; return; }
    if (st.result) return drawResult();
    if (p.tries_left === 0) {
      $('#m1Body').innerHTML = `<section class="card" style="display:grid;gap:.8rem"><h2>Quiz finished</h2><p>You used both tries for this quiz.${p.first_score === null ? '' : ` Your scored result is ${p.first_score}/${m.questions.length}.`}</p><div class="row" style="flex-wrap:wrap;gap:.6rem">${nextLabBtn(ID)}<a class="btn" href="#/academy/missions">Back to missions</a></div></section>`;
      return;
    }
    const q = m.questions[st.qi], n = m.questions.length, answered = st.answers.filter(a => a !== null).length;
    $('#m1Body').innerHTML = `<section class="card" style="display:grid;gap:.8rem"><div class="row"><span class="chip">Question ${st.qi + 1} of ${n}</span><span class="note">${answered}/${n} answered</span></div>
      ${p.quiz_scored ? '<p class="note">Your scored attempt is done. This one more try is practice and gives no XP.</p>' : ''}
      <fieldset style="border:0;padding:0;margin:0;display:grid;gap:.5rem"><legend><h2 style="font-size:1.05rem">${esc(q.q)}</h2></legend>
      ${q.options.map((o, k) => `<label class="item" style="cursor:pointer;${st.answers[st.qi] === k ? 'border-color:var(--quantum)' : ''}"><span><input type="radio" name="m1q" value="${k}" ${st.answers[st.qi] === k ? 'checked' : ''}> ${esc(o)}</span></label>`).join('')}</fieldset>
      <div class="row"><button class="btn" id="m1QP" ${st.qi ? '' : 'disabled'}>← Previous</button>
      ${st.qi < n - 1 ? '<button class="btn btn-primary" id="m1QN">Next →</button>' : `<button class="btn btn-primary" id="m1Sub" ${answered < n || st.busy ? 'disabled' : ''}>Submit quiz</button>`}</div></section>`;
    $$('[name=m1q]').forEach(r => r.onchange = () => { st.answers[st.qi] = +r.value; drawQuiz(); const f = $('[name=m1q]:checked'); f && f.focus(); });
    const a = $('#m1QP'), b = $('#m1QN'), s = $('#m1Sub');
    if (a) a.onclick = () => { st.qi--; drawQuiz(); }; if (b) b.onclick = () => { st.qi++; drawQuiz(); };
    if (s) s.onclick = async () => {
      st.busy = true; drawQuiz(); const wasDone = !!(st.prog && st.prog.completed);
      try { st.result = await post(BASE+'/quiz/submit', { answers: st.answers }); labAnswers++; sync(st.result.progress); st.offline = false;
        const q = st.result;  // city campaign pop-up: mission completed now, or a low score (academy-cities.js)
        if (q.progress.completed && !wasDone) dispatchEvent(new CustomEvent('yojo:lab-result', { detail: { ok: true, first: true, code: ID, title: TITLE } }));
        else if (q.total && q.score / q.total < 0.6) dispatchEvent(new CustomEvent('yojo:lab-result', { detail: { ok: false, code: ID, title: TITLE, msg: `You scored ${q.score}/${q.total}. You need at least 60% to hold the line.` } }));
      }
      catch (e) { toast(failMsg(e) + ' Your answers are kept. Try again.'); }  // answers stay in st.answers
      st.busy = false; render();
    };
  }
  function drawResult() {
    const r = st.result, p = r.progress;
    $('#m1Body').innerHTML = `<section class="card" style="display:grid;gap:.8rem" role="status"><h2>Score: ${r.score}/${r.total}</h2>
      <p>${r.scored_attempt ? `Quiz XP earned: <b class="mono" style="color:var(--amber)">+${r.awarded} XP</b>` : 'Practice attempt. No XP awarded; your XP was already paid on the first scored attempt.'}</p>
      <p>Mission XP: <b class="mono" style="color:var(--amber)">${p.xp}/${MAX}</b> ${p.completed ? '<span class="chip g">Mission completed</span>' : `<span class="chip b">Still to do: ${todo(p)}</span>`}</p>
      <div class="list">${r.review.map(v => `<div class="item" style="display:grid;gap:.15rem"><span>${v.correct ? '✅' : '❌'} <b>${esc(st.mission.questions[v.id].q)}</b></span>
        <span class="note">Your answer: ${esc(st.mission.questions[v.id].options[v.your_answer])}${v.correct ? '' : ' · Correct: ' + esc(st.mission.questions[v.id].options[v.correct_answer])}</span><span class="note">${esc(v.why)}</span></div>`).join('')}</div>
      <div class="row" style="flex-wrap:wrap;gap:.6rem">${nextLabBtn(ID)}${p.tries_left ? '<button class="btn" id="m1Retry2">Try once more (practice)</button>' : ''}<a class="btn" href="#/academy/missions">Back to missions</a></div></section>`;
    const again = $('#m1Retry2'); if (again) again.onclick = () => { st.result = null; st.answers = Array(st.mission.questions.length).fill(null); st.qi = 0; render(); };
  }
  /** the mission's progress from the server (loads it once); used by the city campaign on the dashboard */
  async function progress() { if (!st.mission || st.offline) await load(); return st.prog; }
  return { card, view, LESSON, progress, SLUG, ID };
}

/* ---- Mission 3 · Web Technology Fingerprinting (practical: lab target + backend-checked answer; the answer is never in this file) ---- */
window.M3 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'WEB-01', BASE: '/api/m3', XPK: 'm3xp', MAX: 50, SLUG: 'fingerprint', CARD: 'm3', TITLE: 'Web Technology Fingerprinting',
  DESC: 'Identify the technologies powering a web application using Wappalyzer and submit them for validation.', LEVEL: 'Beginner', MINS: '15-25',
  KEYWORDS: 'web technology fingerprinting wappalyzer recon',
  INFO_DESC: 'Identify the technologies powering a web application using Wappalyzer and submit the detected technologies for validation.',
  OBJECTIVES: 'use a browser extension to fingerprint a website · tell servers, languages and frameworks apart · report only what you actually observed.',
  INFO_TODO: 'press Start to open your lab target, inspect it with Wappalyzer, come back here and submit the technologies you found. The server checks your answer.',
  RETRY: 'Check Wappalyzer again and retry.',
  FORM: { title: 'Submit solution', label: 'Detected Technologies', note: 'Enter the technologies Wappalyzer detected for the web server and application, separated by commas.', hint: 'there are 3 technologies. Enter them in alphabetical order (A to Z).', placeholder: 'e.g. Alpha, Bravo, Charlie', button: 'Submit Solution' },
  INSTR: `<ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>. You are sent to your own target website.</li>
          <li>Install the <b>Wappalyzer</b> browser extension (Chrome, Edge or Firefox store) and pin it to the toolbar. If it is installed but quiet, allow it on this site in the extension's permissions.</li>
          <li>With the target open, click the Wappalyzer icon and read the technologies it lists.</li>
          <li>Come back to this page with your browser's Back button, or close the target tab if you opened it from here. Your lab keeps running.</li>
          <li>Enter the technologies you found and press <b>Submit Solution</b>.</li></ol>
        <p class="note"><b>Alternative if you cannot install Wappalyzer:</b> run <code>curl -I</code> on the target URL below and read the response headers, and view the page source. Same target, same answer.</p>` });

/* ---- Mission 4 · Information Gathering (practical: find the flag in the target's page source; the flag is made per session on the server) ---- */
window.M4 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'INFO-01', BASE: '/api/m4', XPK: 'm4xp', MAX: 50, SLUG: 'information', CARD: 'm4', TITLE: 'Information Gathering',
  DESC: 'Find information a website exposes by accident in its own source code, and submit the flag you discover.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'information gathering source code disclosure flag web',
  INFO_DESC: 'Learn how information can be exposed unintentionally through client-side source code. Inspect your target website, find the hidden flag and submit it for validation.',
  OBJECTIVES: 'view a page\'s HTML source in the browser · read comments and other client-side details · explain why leftover developer notes are a risk.',
  INFO_TODO: 'press Start to open your target website, inspect its source, find the flag, come back here and submit it. Flag format: YOJO_information_disclose_&lt;number&gt;.',
  RETRY: 'Look at the page source again and retry.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag exactly as you found it. Format: YOJO_information_disclose_&lt;number&gt;', hint: '', placeholder: 'YOJO_information_disclose_000000', button: 'Submit Flag' },
  INSTR: `<ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>. You are sent to your own target website.</li>
          <li>Explore the site like any visitor: the pages, the menu, the footer.</li>
          <li>Open the page's source: right-click and choose <b>View Page Source</b>, or press <code>Ctrl+U</code> (<code>Cmd+Option+U</code> on Mac). Developer tools (<code>F12</code>) also work.</li>
          <li>Read through the HTML, including comments, and look for an internal reference that matches the flag format.</li>
          <li>Come back to this page with your browser's Back button and submit the flag.</li></ol>` });

/* ---- Mission 5 · Domain Expiration Intelligence (practical: investigate a domain with WHOIS/RDAP; the verified date is server-side only) ---- */
window.M5 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'DOM-01', BASE: '/api/m5', XPK: 'm5xp', MAX: 50, SLUG: 'domain', CARD: 'm5', TITLE: 'Domain Expiration Intelligence',
  DESC: 'Use WHOIS or RDAP to find when a company domain registration expires, and learn why that matters.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'domain expiration intelligence whois rdap osint',
  INFO_DESC: 'Understand domain registration expiration dates, how to find them with WHOIS or RDAP, and why renewing a domain matters for security.',
  OBJECTIVES: 'look up a domain in WHOIS or RDAP · find the expiration date in the record · explain what can go wrong when a domain expires.',
  INFO_TODO: 'press Start, then Start lab to open your briefing page, look up the target domain with a WHOIS or RDAP service, come back here and submit the expiration date.',
  RETRY: 'Try again.',
  FORM: { title: 'Submit answer', label: 'Domain expiration date', note: 'Format YYYY-MM-DD works best (for example 2030-01-31). Other clear formats such as 31-01-2030 are accepted.', hint: '', placeholder: 'YYYY-MM-DD', button: 'Submit Answer' },
  INSTR: `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: Domain Expiration Investigation</b><span>You are performing a domain intelligence assessment for <b>YOJO Solutions</b>. Find when the company's domain registration expires and submit that date.</span><span>Target domain: <code>yojosolutions.com</code> &nbsp;·&nbsp; Official website: <code>https://www.yojosolutions.com/</code></span></div>
        <p class="note">If a lookup service is down, try another one from the briefing page, or run <code>whois yojosolutions.com</code> in a terminal. This is a read-only investigation: never try to renew, transfer or change a domain.</p>` });

/* ---- Mission 6 · Subdomain Enumeration (practical: run Subfinder in the lab terminal against a controlled dataset; the count is checked server-side) ---- */
window.M6 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SUB-01', BASE: '/api/m6', XPK: 'm6xp', MAX: 50, SLUG: 'subdomains', CARD: 'm6', TITLE: 'Subdomain Enumeration',
  DESC: 'Use Subfinder to discover the subdomains of an authorized target and count the unique results.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'subdomain enumeration subfinder recon osint',
  INFO_DESC: 'Learn how subdomain enumeration works with Subfinder-style passive discovery and why it matters during authorized reconnaissance. The lab uses a controlled training dataset, run from your own terminal, so everyone reaches the same, verifiable result.',
  OBJECTIVES: 'run subdomain enumeration against an authorized target from your own terminal · read and count unique results · explain why enumerating subdomains matters in recon.',
  INFO_TODO: 'press Start, then Start lab to open the target company website, run the lab helper in your own terminal against the target, count the unique subdomains, come back here (the Submit Solution button on the site brings you back) and submit the number.',
  RETRY: 'Try again.',
  FORM: { title: 'Submit answer', label: 'Number of unique subdomains', note: 'Enter a whole number.', hint: '', placeholder: 'e.g. 7', button: 'Submit Answer' },
  INSTR: (m, s) => { const d = esc(m.target_domain || '<target>'), u = s && s.status === 'active' ? esc(s.url.replace(/\/$/, '')) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: Subdomain Enumeration Assessment</b><span>You are performing an authorized reconnaissance exercise for YOJO Solutions. Discover the subdomains of the assigned target with Subfinder, count the unique subdomains and submit the total.</span><span>Target domain: <code>${d}</code></span><span class="note">This is a controlled simulation: you run the lab's helper in your own terminal and it answers from a fixed training dataset, not live public sources.</span></div>
        <ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b> to open the target company website.</li>
          <li>In your own terminal, fetch the helper: <code>curl -fsS ${u}/tools/subfinder.sh -o subfinder-lab.sh</code> (a short script you can read first; it makes one request to your lab).</li>
          <li>Run the enumeration: <code>sh subfinder-lab.sh -d ${d} -silent</code></li>
          <li>Count each subdomain once. Handy: <code>sh subfinder-lab.sh -d ${d} -silent | sort -u | wc -l</code></li>
          <li>Enter the number below, or press <b>Submit Solution</b> on the target website to come back here.</li></ol>
        <p class="note">If the lab or helper is unavailable, stop the lab and start it again. The helper only works for the target above.</p>`; } });

/* ---- Mission 7 · Endpoint Discovery (practical: real Katana from the student's terminal against their own lab site; count checked server-side) ---- */
window.M7 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'END-01', BASE: '/api/m7', XPK: 'm7xp', MAX: 50, SLUG: 'endpoints', CARD: 'm7', TITLE: 'Endpoint Discovery',
  DESC: 'Crawl a training website with Katana and count the unique endpoints it discovers.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'endpoint discovery katana crawler web recon',
  INFO_DESC: 'Learn how to discover website endpoints with Katana and how endpoint discovery builds an inventory of a web application attack surface.',
  OBJECTIVES: 'run a web crawler against an authorized target · read and de-duplicate its output · explain why an endpoint inventory matters.',
  INFO_TODO: 'press Start, then Start lab to open your training website, run Katana against your lab URL from your own terminal, count the unique endpoints and submit the number.',
  RETRY: 'Try again.',
  FORM: { title: 'Submit answer', label: 'Number of unique endpoints', note: 'Count every unique URL Katana prints, including the homepage.', hint: '', placeholder: 'e.g. 5', button: 'Submit Answer' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: Web Endpoint Discovery Assessment</b><span>You are performing an authorized web reconnaissance assessment. Explore your assigned training website with Katana, identify the endpoints the crawler discovers and submit the total number of unique endpoints.</span><span>Target URL: <code>${u}</code></span></div>
        <ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>. Your training website gets its own address (shown above once it is running).</li>
          <li>In your own terminal (for example Kali) run: <code>katana -u ${u} -silent</code></li>
          <li>Count each unique URL once, <b>including the homepage</b>: <code>katana -u ${u} -silent | sort -u | wc -l</code></li>
          <li>Enter the number below and press <b>Submit Answer</b>.</li></ol>
        <p class="note">Katana is a web crawler: it follows the links on pages it can reach. Only crawl this lab URL. If Katana cannot connect, stop the lab and start it again, and check you used the current URL.</p>`; } });

/* ---- Mission 8 · Hidden Directory Discovery (practical: directory enumeration finds /s3r3ct; per-session flag checked server-side) ---- */
window.M8 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'DIR-01', BASE: '/api/m8', XPK: 'm8xp', MAX: 50, SLUG: 'directory', CARD: 'm8', TITLE: 'Hidden Directory Discovery',
  DESC: 'Find a web directory that is not linked anywhere, using directory enumeration, and submit the flag inside it.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'hidden directory discovery brute force gobuster feroxbuster enumeration web',
  INFO_DESC: 'Learn how directory brute-forcing finds unlinked web paths, and why exposed directories should be reviewed during an authorized assessment.',
  OBJECTIVES: 'run a directory enumeration tool against an authorized target · read HTTP status codes · explain why unlinked directories are a risk.',
  INFO_TODO: 'press Start, then Start lab to open your target website, enumerate its directories from your own terminal, open the hidden directory, read the flag and submit it here.',
  RETRY: 'Open the hidden directory again and check the flag.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag from the hidden directory. Format: YOJO_directory_bruteforcing_&lt;number&gt;', hint: '', placeholder: 'YOJO_directory_bruteforcing_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Hint:</b> <span>Find the hidden directory…</span><span>Target URL: <code>${u}</code></span></div>
        <ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>. Your target website opens; it looks ordinary, with no link to the hidden directory.</li>
          <li>In your own terminal, run a directory enumeration tool against your lab URL. A wordlist is served at <code>${u}tools/wordlist.txt</code>. For example, with gobuster:<br><code>gobuster dir -u ${u} -w wordlist.txt</code></li>
          <li>Look for a path that returns HTTP <b>200</b> or <b>301/302</b> while most return 404. Open it in your browser.</li>
          <li>Read the flag inside that directory (try its <code>flag.txt</code>), then paste it below and press <b>Submit Flag</b>.</li></ol>
        <p class="note">Only enumerate this lab URL. If the tool cannot connect, stop the lab and start it again, and check you used the current URL.</p>`; } });

/* ---- Mission 9 · Image Metadata Analysis (practical: ExifTool on product images; per-session flag in one image's metadata) ---- */
window.M9 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'IMG-01', BASE: '/api/m9', XPK: 'm9xp', MAX: 50, SLUG: 'metadata', CARD: 'm9', TITLE: 'Image Metadata Analysis',
  DESC: 'Inspect product images with ExifTool and find the flag hidden in an image\'s metadata.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'image metadata analysis exif exiftool osint forensics',
  INFO_DESC: 'Learn how image files can carry metadata beyond what you see, and how to read it with ExifTool to find information that was not meant to be shared.',
  OBJECTIVES: 'read EXIF and other image metadata · tell visible content from embedded metadata · explain why metadata can leak sensitive information.',
  INFO_TODO: 'press Start, then Start lab to open the shopping site, download the product images, inspect their metadata with ExifTool from your own terminal, find the flag and submit it here.',
  RETRY: 'Check the image metadata again.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag you found in an image\'s metadata. Format: YOJO_image_metadata_&lt;number&gt;', hint: '', placeholder: 'YOJO_image_metadata_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Image metadata</b><span>Image files can carry hidden metadata (EXIF) such as a camera model, GPS location, or a text comment, separate from what the picture shows. One product image on this store hides a flag in its metadata.</span><span>Target URL: <code>${u}</code></span></div>
        <ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>. Your YOJO Shopping store opens with several product images.</li>
          <li>Download the images to a folder, for example:<br><code>for i in $(seq -w 1 10); do wget -q ${u}images/product-$i.jpg; done</code></li>
          <li>Inspect their metadata with <b>ExifTool</b> (pre-installed on Kali):<br><code>exiftool -Comment -ImageDescription *.jpg</code></li>
          <li>One image's <code>Comment</code> field holds the flag. Paste it below and press <b>Submit Flag</b>.</li></ol>
        <p class="note">Only inspect images from this lab URL. If an image will not download, stop the lab and start it again, and check you used the current URL.</p>`; } });

/* ---- Mission 10 · Reflected XSS (practical: inject into the search page; only one of the four hint vectors passes this session's filter; flag revealed on real execution) ---- */
const XSS_HINTS = [['Script tag', "<script>alert('XSS')</script>"], ['Image tag', "<img src=x onerror=alert('XSS')>"], ['SVG tag', "<svg/onload=alert('XSS')>"], ['Div tag', '<div onpointerover="alert(45)">MOVE HERE</div>']];
window.M10 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'XSS-01', BASE: '/api/m10', XPK: 'm10xp', MAX: 50, SLUG: 'xss', CARD: 'm10', TITLE: 'Reflected Cross-Site Scripting',
  DESC: 'Find a search page that reflects your input, get past its filter and make your own JavaScript run.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'reflected xss cross-site scripting injection payload filter web',
  INFO_DESC: 'Learn how reflected cross-site scripting happens when a page echoes user input without encoding it, and why simple blocklist filters are not a fix.',
  OBJECTIVES: 'spot input that is reflected into a page · try different XSS payloads against a filter · explain why output encoding stops reflected XSS.',
  INFO_TODO: 'press Start, then Start lab to open the shop, inject a payload through its search box until an alert pops up, copy the flag the page then shows and submit it here.',
  RETRY: 'Make the alert fire again and copy the flag it shows.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the lab shows after your payload runs. Format: YOJO_reflected_xss_&lt;number&gt;', hint: '', placeholder: 'YOJO_reflected_xss_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: Reflected XSS</b><span>The YOJO Shopping search page prints whatever you search for straight back into the page. A filter called <b>YOJO Shield</b> blocks most injection attempts, but in every lab session exactly one of the payloads below gets through.</span><span>Target URL: <code>${u}</code></span></div>
        <ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>. Your shop opens in a new tab.</li>
          <li>Search for a normal word, for example <code>mug</code>. Notice your text appears in <i>Showing results for:</i> and in the address bar as <code>?q=</code>.</li>
          <li>Search for each payload below in turn. A blocked one shows <b>Blocked by YOJO Shield</b>. Move on to the next one.</li>
          <li>When a payload works, an alert box pops up. Close it, and the page shows your flag. (For the div payload, move your mouse over <i>MOVE HERE</i>.)</li>
          <li>Paste the flag below and press <b>Submit Flag</b>.</li></ol>
        <div class="item" style="display:grid;gap:.35rem"><b>💡 Hint: payloads to try (only one works)</b>${XSS_HINTS.map(([n, p]) => `<span><span class="note">${n}:</span> <code>${esc(p)}</code></span>`).join('')}</div>
        <p class="note">The flag only appears when your injected code really runs in the page. Only test this lab URL.</p>`; } });

/* ---- Mission 11 · DOM-based XSS (practical: payload in the URL #fragment, written by the page's own JS with innerHTML; one vector per session; flag on real execution) ---- */
window.M11 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'DXSS-01', BASE: '/api/m11', XPK: 'm11xp', MAX: 50, SLUG: 'domxss', CARD: 'm11', TITLE: 'DOM-Based Cross-Site Scripting',
  DESC: 'Exploit a page whose own JavaScript writes the URL #fragment into the page, without the payload ever reaching the server.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'dom xss dom-based cross-site scripting innerhtml fragment hash source sink javascript web',
  INFO_DESC: 'Learn how DOM-based XSS happens entirely in the browser: client-side JavaScript reads attacker-controlled input (a source, here location.hash) and writes it into a dangerous place (a sink, here innerHTML).',
  OBJECTIVES: 'find a source and a sink in client-side JavaScript · explain why the #fragment never reaches the server · know why &lt;script&gt; does not run through innerHTML while event handlers do.',
  INFO_TODO: 'press Start, then Start lab to open the order tracking page, put a payload in the URL after #, make an alert pop up, copy the flag the page then shows and submit it here.',
  RETRY: 'Make the alert fire on the tracking page again and copy the flag it shows.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the lab shows after your payload runs. Format: YOJO_dom_xss_&lt;number&gt;', hint: '', placeholder: 'YOJO_dom_xss_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: DOM-based XSS</b><span>The YOJO Shopping <b>Track your order</b> page reads the order ID from the part of the URL after <code>#</code> and its own JavaScript writes it into the page with <code>innerHTML</code>. A client-side filter called <b>YOJO Shield</b> blocks most payloads, but in every lab session exactly one of the payloads below works.</span><span>Target URL: <code>${u}track</code></span></div>
        <ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>, then open <code>${u}track#ORD-10482</code>. Your order ID appears in the page.</li>
          <li>Open DevTools (<code>F12</code>): in <b>Sources</b>, find where the page reads <code>location.hash</code> (the source) and where it writes <code>innerHTML</code> (the sink). In <b>Network</b>, notice the request is just <code>/track</code>: the part after <code>#</code> never leaves your browser.</li>
          <li>Replace the order ID after <code>#</code> with each payload below, or type it in the Order ID box. A blocked one shows <b>Blocked by YOJO Shield</b>.</li>
          <li>When a payload works, an alert pops up. Close it, and the page shows your flag. (For the div payload, move your mouse over <i>MOVE HERE</i>.)</li>
          <li>Paste the flag below and press <b>Submit Flag</b>.</li></ol>
        <div class="item" style="display:grid;gap:.35rem"><b>💡 Hint: payloads to try (only one works)</b>${XSS_HINTS.map(([n, p]) => `<span><span class="note">${n}:</span> <code>${esc(p)}</code></span>`).join('')}
          <span class="note">Why does the script payload never pop up here, even when it is not blocked? Browsers do not run <code>&lt;script&gt;</code> tags inserted with <code>innerHTML</code>. Event handlers like <code>onerror</code> still run.</span></div>
        <p class="note">The flag only appears when your injected code really runs in the page. Only test this lab URL.</p>`; } });

/* ---- Mission 12 · Stored XSS (practical: a saved review is printed raw on the product page; one vector per session; flag when a saved payload runs) ---- */
window.M12 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SXSS-01', BASE: '/api/m12', XPK: 'm12xp', MAX: 50, SLUG: 'storedxss', CARD: 'm12', TITLE: 'Stored Cross-Site Scripting',
  DESC: 'Save a payload in a product review so it runs for everyone who opens the page.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'stored xss persistent cross-site scripting review comment injection payload filter web',
  INFO_DESC: 'Learn how stored (persistent) cross-site scripting happens when a site saves user input and later prints it into pages without encoding it, so the attack runs for every visitor.',
  OBJECTIVES: 'find input that is saved and shown to other visitors · get a payload past a filter and into storage · explain why stored XSS hits more people than reflected XSS.',
  INFO_TODO: 'press Start, then Start lab to open the product page, post a review containing a payload until one is saved and an alert pops up, copy the flag the page then shows and submit it here.',
  RETRY: 'Reload the product page so your saved review runs again, and copy the flag it shows.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the lab shows after your saved payload runs. Format: YOJO_stored_xss_&lt;number&gt;', hint: '', placeholder: 'YOJO_stored_xss_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: Stored XSS</b><span>The YOJO Shopping product page lets customers post reviews. Reviews are saved on the server and printed for every visitor without encoding. A filter called <b>YOJO Shield</b> checks reviews before saving them, but in every lab session exactly one of the payloads below gets through.</span><span>Target URL: <code>${u}product</code></span></div>
        <ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Press <b>Start lab</b>, then open <code>${u}product</code>.</li>
          <li>Post a normal review first, for example <i>Nice headphones</i>. It is saved and shown for everyone, even after a reload.</li>
          <li>Now post each payload below as the review text. A blocked one shows <b>Blocked by YOJO Shield</b> and is not saved.</li>
          <li>When a payload is saved, the page reloads, your review runs and an alert pops up. Close it, and the page shows your flag. (For the div payload, move your mouse over <i>MOVE HERE</i>.)</li>
          <li>Paste the flag below and press <b>Submit Flag</b>.</li></ol>
        <div class="item" style="display:grid;gap:.35rem"><b>💡 Hint: payloads to try (only one works)</b>${XSS_HINTS.map(([n, p]) => `<span><span class="note">${n}:</span> <code>${esc(p)}</code></span>`).join('')}
          <span class="note">Notice the difference from reflected XSS: you do not need to send anyone a link. The payload is saved, so it runs every time anyone opens the page. Use <b>Delete my reviews</b> on the site to clean up.</span></div>
        <p class="note">Your reviews are only visible in your own lab. The flag only appears when your saved code really runs. Only test this lab URL.</p>`; } });


/* ---- Mission 13 · File Path Traversal (practical: abuse /image?filename= on YOJO Store; flag in the synthetic /etc/passwd) ---- */
window.M13 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'PATH-01', BASE: '/api/m13', XPK: 'm13xp', MAX: 50, SLUG: 'pathtraversal', CARD: 'm13', TITLE: 'File Path Traversal',
  DESC: 'Abuse an image endpoint that does not validate its filename to read a file outside the image folder.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'file path traversal directory lfi filename etc passwd cwe-22 web',
  INFO_DESC: 'Learn how an unvalidated filename parameter lets you read files outside the intended folder (CWE-22). Read the container\'s synthetic /etc/passwd to find the flag.',
  OBJECTIVES: 'read a file the application should never expose · understand how user-controlled filenames break out of a folder · explain why filenames must be validated.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Store, study how it serves product images, read the file that holds the flag and submit it here. Work out the method yourself; use the hints if you get stuck.',
  RETRY: 'Not quite. Look again at how the application fetches files, then submit the flag you recover.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag you recovered. Format: YOJO_PATH_TRAVERSAL_&lt;number&gt;', hint: '', placeholder: 'YOJO_PATH_TRAVERSAL_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: YOJO Store</b><span>YOJO Store is a fictional shop with a <b>File Path Traversal</b> weakness (CWE-22). Your job is to abuse it to read a file the application was never meant to serve, and submit the flag hidden inside it.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. Your own YOJO Store opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is sandboxed to synthetic training files, so no real secrets are exposed.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Recover the contents of the container's <code>/etc/passwd</code>. It ends with a <code>FLAG:</code> line — paste that flag below and press <b>Submit Flag</b>.</span></div>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span>
          <details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });


/* ---- Mission 14 · Path Traversal, absolute-path bypass (practical: ../ is filtered, an absolute path is not) ---- */
window.M14 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'PATH-02', BASE: '/api/m14', XPK: 'm14xp', MAX: 100, SLUG: 'abspath', CARD: 'm14', TITLE: 'Path Traversal: Absolute Path Bypass',
  DESC: 'A shop blocks directory traversal, but its filter is incomplete. Read a file it should never serve.', LEVEL: 'Intermediate', MINS: '20-30',
  KEYWORDS: 'path traversal absolute path bypass filter etc passwd cwe-22 web intermediate',
  INFO_DESC: 'Learn why blocking ../ sequences is not enough: an application that still accepts absolute file paths can be made to read files outside its intended folder (CWE-22).',
  OBJECTIVES: 'confirm that directory traversal is filtered · find a different way to reference a file the app did not intend · explain why a blocklist of ../ is an incomplete fix.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Store, study how it serves images, get past its traversal filter, read the file that holds the flag and submit it here. Work out the method yourself; use the hints if you get stuck.',
  RETRY: 'Not quite. The obvious traversal is filtered here; recover the file another way, then submit its flag.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag you recovered. Format: YOJO_PATH_TRAVERSAL_ABSOLUTE_&lt;number&gt;', hint: '', placeholder: 'YOJO_PATH_TRAVERSAL_ABSOLUTE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: YOJO Store</b><span>This shop has a <b>File Path Traversal</b> weakness (CWE-22), but it <b>blocks the usual <code>../</code> sequences</b>. The filter is incomplete, though — there is another way to point at a file outside the image folder.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. Your own YOJO Store opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is sandboxed to synthetic training files, so no real secrets are exposed.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Recover the contents of the container's <code>/etc/passwd</code>. It ends with a <code>FLAG:</code> line — paste that flag below and press <b>Submit Flag</b>.</span></div>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span>
          <details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });


/* ---- Mission 15 · Path Traversal, non-recursive strip bypass (../ is stripped once; nested sequences re-form) ---- */
window.M15 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'PATH-03', BASE: '/api/m15', XPK: 'm15xp', MAX: 100, SLUG: 'nonrecursive', CARD: 'm15', TITLE: 'Path Traversal: Non-Recursive Filter Bypass',
  DESC: 'A shop strips traversal sequences from the filename, but only once. Make the filter work against itself.', LEVEL: 'Intermediate', MINS: '20-30',
  KEYWORDS: 'path traversal non-recursive strip filter nested sequence etc passwd cwe-22 web intermediate',
  INFO_DESC: 'Learn why removing ../ from input in a single pass is not safe: a crafted sequence can re-form a new ../ after the filter has already run (CWE-22).',
  OBJECTIVES: 'confirm that plain traversal is cleaned away · craft input that survives one cleaning pass · explain why sanitising input once is not enough.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Store, study how it cleans the filename, defeat that cleaning, read the file that holds the flag and submit it here. Work out the method yourself; use the hints if you get stuck.',
  RETRY: 'Not quite. A single ../ just gets removed; craft something that survives one cleaning pass, then submit the flag.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag you recovered. Format: YOJO_PATH_TRAVERSAL_NON_RECURSIVE_&lt;number&gt;', hint: '', placeholder: 'YOJO_PATH_TRAVERSAL_NON_RECURSIVE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: YOJO Store</b><span>This shop has a <b>File Path Traversal</b> weakness (CWE-22). It tries to defend itself by <b>stripping traversal sequences from the filename</b>, and it also blocks absolute paths. But the cleaning runs only once.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. Your own YOJO Store opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is sandboxed to synthetic training files, so no real secrets are exposed.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Recover the contents of the container's <code>/etc/passwd</code>. It ends with a <code>FLAG:</code> line — paste that flag below and press <b>Submit Flag</b>.</span></div>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span>
          <details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });


/* ---- Mission 16 · Path Traversal, superfluous URL-decode (filter decodes, strips ../, decodes again) ---- */
window.M16 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'PATH-04', BASE: '/api/m16', XPK: 'm16xp', MAX: 100, SLUG: 'doubleencode', CARD: 'm16', TITLE: 'Path Traversal: Double URL-Encode Bypass',
  DESC: 'A shop decodes the filename, filters traversal, then decodes again. Hide your traversal from the filter.', LEVEL: 'Intermediate', MINS: '30-40',
  KEYWORDS: 'path traversal double url encode percent encoding filter etc passwd cwe-22 web intermediate',
  INFO_DESC: 'Learn URL encoding and double URL encoding, and why decoding input again after a security check lets an encoded ../ slip through (CWE-22).',
  OBJECTIVES: 'see that plain and single-encoded traversal are caught · hide a ../ from the filter with encoding · explain why decoding after validation is unsafe.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Store, study how it decodes and filters the filename, hide your traversal from the filter, read the file that holds the flag and submit it here. Work out the method yourself; use the hints if you get stuck.',
  RETRY: 'Not quite. Plain and single-encoded traversal are both caught; the filter decodes more than once. Recover the file, then submit the flag.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag you recovered. Format: YOJO_PATH_TRAVERSAL_DOUBLE_ENCODE_&lt;number&gt;', hint: '', placeholder: 'YOJO_PATH_TRAVERSAL_DOUBLE_ENCODE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: YOJO Store</b><span>This shop has a <b>File Path Traversal</b> weakness (CWE-22). It decodes the filename, removes traversal sequences, and then decodes it <b>a second time</b> before using it. Absolute paths are blocked.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. Your own YOJO Store opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is sandboxed to synthetic training files, so no real secrets are exposed.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Recover the contents of the container's <code>/etc/passwd</code>. It ends with a <code>FLAG:</code> line — paste that flag below and press <b>Submit Flag</b>.</span></div>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span>
          <details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 17 · Path Traversal, start-of-path validation (checks prefix only, not the resolved path) ---- */
window.M17 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'PATH-05', BASE: '/api/m17', XPK: 'm17xp', MAX: 100, SLUG: 'startofpath', CARD: 'm17', TITLE: 'Path Traversal: Start-of-Path Validation Bypass',
  DESC: 'A shop accepts a full file path and checks only that it starts in the image folder. Escape anyway.', LEVEL: 'Intermediate', MINS: '30-40',
  KEYWORDS: 'path traversal prefix start of path full path validation etc passwd cwe-22 web intermediate',
  INFO_DESC: 'Learn why checking only the beginning of a file path is not enough: a path can start in the allowed folder and still resolve outside it (CWE-22).',
  OBJECTIVES: 'notice the filename is a full path checked only at its start · keep the required start but resolve elsewhere · explain why the final resolved path must be validated.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Store, look at the full image path it uses, keep the part it checks while still escaping the folder, read the file that holds the flag and submit it here. Work out the method yourself; use the hints if you get stuck.',
  RETRY: 'Not quite. The path has to start in the image folder; keep that start but still climb out, then submit the flag.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag you recovered. Format: YOJO_PATH_TRAVERSAL_PREFIX_&lt;number&gt;', hint: '', placeholder: 'YOJO_PATH_TRAVERSAL_PREFIX_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario: YOJO Store</b><span>This shop has a <b>File Path Traversal</b> weakness (CWE-22). The filename is a <b>full file path</b>, and the app only checks that it <b>starts with the image directory</b>. It never checks where the path finally resolves.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. Your own YOJO Store opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is sandboxed to synthetic training files, so no real secrets are exposed.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Recover the contents of the container's <code>/etc/passwd</code>. It ends with a <code>FLAG:</code> line — paste that flag below and press <b>Submit Flag</b>.</span></div>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span>
          <details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details>
          <details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });


/* ---- Mission 18 · Access Control: Unprotected Admin Functionality (Broken Access Control; flag revealed when the bypass succeeds) ---- */
window.M18 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AC-01', BASE: '/api/m18', XPK: 'm18xp', MAX: 50, SLUG: 'unprotectedadmin', CARD: 'm18', TITLE: 'Access Control: Unprotected Admin Functionality',
  DESC: 'An admin page is only hidden from the menu, not protected on the server. Reach it anyway.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'broken access control admin unprotected authorization security by obscurity web',
  INFO_DESC: 'Learn why hiding a page from the menu is not access control: if the server never checks your role, anyone who requests the admin URL gets in.',
  OBJECTIVES: 'find a privileged page that is not linked for you · confirm the server never checks your role · explain why security-by-obscurity fails.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Portal, perform the access-control bypass yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Perform the bypass so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the app shows after the bypass. Format: YOJO_ACCESS_ADMIN_&lt;number&gt;', hint: '', placeholder: 'YOJO_ACCESS_ADMIN_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Sign in with the demo student account <code>student</code> / <code>student</code>. You land on the student dashboard. There is an admin area, but it is not in your menu — the server relies on it simply being unlinked.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Portal opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Reach the admin dashboard even though you are a student. The flag appears in the response as a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (Proxy &rarr; HTTP history &rarr; send to Repeater) to edit and resend the request, or your browser's dev tools / <code>curl</code>. After each send, check the status code (200 = success, 403 = blocked).</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 19 · Access Control: User Role Manipulation (Broken Access Control; flag revealed when the bypass succeeds) ---- */
window.M19 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AC-02', BASE: '/api/m19', XPK: 'm19xp', MAX: 100, SLUG: 'massassign', CARD: 'm19', TITLE: 'Access Control: Privilege Escalation via Mass Assignment',
  DESC: 'The profile-update API blindly stores every field you send, including a hidden admin property. Escalate to admin.', LEVEL: 'Intermediate', MINS: '25-35',
  KEYWORDS: 'broken access control mass assignment privilege escalation json api isadmin burp web',
  INFO_DESC: 'Learn how mass assignment lets a client set server-side properties the UI never exposes — such as an admin flag — by adding fields to an API request.',
  OBJECTIVES: 'use the JSON profile-update API · discover a hidden administrative property · add it to the request to escalate, then reach user management.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Portal, perform the escalation yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Escalate to administrator server-side so /admin/users returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag /admin/users shows after escalating. Format: YOJO_ACCESS_MASS_&lt;number&gt;', hint: '', placeholder: 'YOJO_ACCESS_MASS_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Sign in with the demo student account <code>riya</code> / <code>riya123</code>. You can edit your name, email and phone, which the page saves via <code>POST /api/profile/update</code> (JSON). Admin rights are stored on the server — not in a cookie.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Portal opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Become an administrator so <code>/admin/users</code> loads. It shows a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>. Before escalating, <code>/admin/users</code> returns 403.</span></div>
        <p class="note">Use <b>Burp Suite</b>: save your profile, catch the <code>POST /api/profile/update</code> request in HTTP history, send it to Repeater and edit the JSON body.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 20 · Access Control: Insecure Direct Object Reference (Broken Access Control; flag revealed when the bypass succeeds) ---- */
window.M20 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AC-03', BASE: '/api/m20', XPK: 'm20xp', MAX: 50, SLUG: 'idor', CARD: 'm20', TITLE: 'Access Control: Unauthorized Access to Customer Invoices',
  DESC: 'YOJO Customer Portal lets customers manage their account, subscriptions and invoices. Investigate its access controls and reach another customer\'s confidential billing data.', LEVEL: 'Apprentice', MINS: '20-30',
  KEYWORDS: 'broken access control idor insecure direct object reference invoice ownership billing portal customer web',
  INFO_DESC: 'Learn how IDOR works: when the server returns a record identified by a value from the request but never checks you are allowed to see it, you can read records that belong to other users.',
  OBJECTIVES: 'sign in to the customer portal · explore how invoices are addressed · demonstrate access to billing data that is not yours · explain why ownership must be checked server-side.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Customer Portal, sign in with the credentials above, investigate the access controls yourself, copy the flag a confidential invoice shows and submit it here. Use the hint if you get stuck.',
  RETRY: 'Not quite. Open another customer\'s confidential invoice so the server returns the flag, then submit it.',
  FORM: { title: 'Submit solution', label: 'Flag', note: 'Paste the flag from the confidential invoice. Format: YOJO_ACCESS_IDOR_&lt;number&gt;', hint: '', placeholder: 'YOJO_ACCESS_IDOR_000000', button: 'Submit Solution' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    const copyBtn = (label, val) => `<button type="button" onclick="(navigator.clipboard&&navigator.clipboard.writeText('${val}'));var b=this;b.textContent='Copied';setTimeout(function(){b.textContent='${label}'},1200)" style="cursor:pointer;border:1px solid var(--line,#2a3754);background:transparent;color:inherit;border-radius:8px;padding:.25rem .7rem;font-size:.8rem;font-weight:600">${label}</button>`;
    return `<div class="item" style="display:grid;gap:.5rem"><b>Lab Credentials</b>
        <div style="border:1px solid var(--line,#2a3754);border-radius:12px;padding:.9rem 1.1rem;display:grid;gap:.6rem">
          <div style="display:flex;justify-content:space-between;gap:1rem;align-items:center"><span style="opacity:.6">Name</span><span>Alex Morgan</span></div>
          <div style="display:flex;justify-content:space-between;gap:1rem;align-items:center;flex-wrap:wrap"><span style="opacity:.6">Email</span><span style="display:flex;gap:.5rem;align-items:center"><code>alex.morgan@example.test</code>${copyBtn('Copy Email', 'alex.morgan@example.test')}</span></div>
          <div style="display:flex;justify-content:space-between;gap:1rem;align-items:center;flex-wrap:wrap"><span style="opacity:.6">Password</span><span style="display:flex;gap:.5rem;align-items:center"><code>Alex@123</code>${copyBtn('Copy Password', 'Alex@123')}</span></div>
        </div></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>YOJO Customer Portal allows registered customers to manage their accounts, subscriptions, invoices and payment history. You have been provided with a standard customer account. Investigate the application's access control mechanisms and demonstrate whether confidential billing information belonging to another customer can be accessed.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start Lab</b>. The portal opens in a new tab at:</span><code>${u}</code><span class="note">You are NOT logged in automatically — sign in with the credentials above. Only this URL is in scope; synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Demonstrate that confidential billing information belonging to another customer can be read. The affected invoice shows a <code>FLAG:</code> value — paste it below and press <b>Submit Solution</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (Proxy &rarr; HTTP history &rarr; send to Repeater) to inspect and replay the portal's requests.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 View Hint</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 21 · Access Control: HTTP Method Bypass (Broken Access Control; flag revealed when the bypass succeeds) ---- */
window.M21 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AC-04', BASE: '/api/m21', XPK: 'm21xp', MAX: 100, SLUG: 'httpmethod', CARD: 'm21', TITLE: 'Access Control: HTTP Method Bypass',
  DESC: 'The authorization check only guards one HTTP method. Reach the action with another.', LEVEL: 'Intermediate', MINS: '20-30',
  KEYWORDS: 'broken access control http method verb tampering put post authorization web',
  INFO_DESC: 'Learn how an authorization check tied to a single HTTP method can be bypassed by using a different method the same route also accepts.',
  OBJECTIVES: 'see that a restricted action is blocked for your method · reach it with a different method · explain why checks must not depend on the verb.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Portal, perform the access-control bypass yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Perform the bypass so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the app shows after the bypass. Format: YOJO_ACCESS_METHOD_&lt;number&gt;', hint: '', placeholder: 'YOJO_ACCESS_METHOD_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>You are signed in as a <b>student</b>. Updating an announcement is blocked for you, but the block is wired to a single HTTP method.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Portal opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Perform the restricted announcement update. The flag appears in the response as a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (Proxy &rarr; HTTP history &rarr; send to Repeater) to edit and resend the request, or your browser's dev tools / <code>curl</code>. After each send, check the status code (200 = success, 403 = blocked).</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 22 · Access Control: Multi-Step Bypass (Broken Access Control; flag revealed when the bypass succeeds) ---- */
window.M22 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AC-05', BASE: '/api/m22', XPK: 'm22xp', MAX: 100, SLUG: 'multistep', CARD: 'm22', TITLE: 'Access Control: Multi-Step Bypass',
  DESC: 'Authorization is only checked at step one of a workflow. Jump straight to the final step.', LEVEL: 'Intermediate', MINS: '20-30',
  KEYWORDS: 'broken access control multi step workflow forced browsing authorization web',
  INFO_DESC: 'Learn why checking authorization only at the start of a multi-step workflow is unsafe: the final step may assume the earlier one passed.',
  OBJECTIVES: 'map a multi-step workflow · skip the guarded step and call the final one · explain why every step must re-validate authorization.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Portal, perform the access-control bypass yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Perform the bypass so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the app shows after the bypass. Format: YOJO_ACCESS_MULTISTEP_&lt;number&gt;', hint: '', placeholder: 'YOJO_ACCESS_MULTISTEP_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>You are signed in as a <b>student</b>. An approval workflow checks your role only at the first step; the final step assumes the first already succeeded.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Portal opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Get a request approved without permission to start the workflow. The flag appears in the response as a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (Proxy &rarr; HTTP history &rarr; send to Repeater) to edit and resend the request, or your browser's dev tools / <code>curl</code>. After each send, check the status code (200 = success, 403 = blocked).</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 23 · Business Logic: Client-Side Price Manipulation (flag revealed on a successful checkout) ---- */
window.M23 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'BIZ-01', BASE: '/api/m23', XPK: 'm23xp', MAX: 50, SLUG: 'pricemanip', CARD: 'm23', TITLE: 'Business Logic: Client-Side Price Manipulation',
  DESC: 'The shop trusts the price your browser sends instead of its own database. Buy a $1,337 jacket on $100 credit.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'business logic price manipulation client side tampering burp repeater web',
  INFO_DESC: 'Learn why a server must never trust a price sent by the client: if the add-to-cart request carries the price, you can change it.',
  OBJECTIVES: 'spot that the price travels in the request · change only the price and re-send · check out within your store credit.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Shop, perform the business-logic attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Make the checkout succeed so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the app shows after checkout. Format: YOJO_BIZLOGIC_PRICE_&lt;number&gt;', hint: '', placeholder: 'YOJO_BIZLOGIC_PRICE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>You have <b>$100.00</b> of store credit. The only item is a <b>Leather Jacket</b> at <b>$1,337.00</b>, so a normal checkout fails with "Not enough store credit".</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Shop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Complete the purchase anyway. On a successful checkout the response shows a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (Proxy &rarr; HTTP history &rarr; send to Repeater) to edit and resend the add-to-cart request, or your browser's dev tools / <code>curl</code>.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 24 · Business Logic: Coupon Validation Bypass (flag revealed on a successful checkout) ---- */
window.M24 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'BIZ-02', BASE: '/api/m24', XPK: 'm24xp', MAX: 100, SLUG: 'couponbypass', CARD: 'm24', TITLE: 'Business Logic: Coupon Validation Bypass',
  DESC: 'The shop only blocks repeating the same coupon twice in a row. Alternate two codes to stack the discount.', LEVEL: 'Intermediate', MINS: '20-30',
  KEYWORDS: 'business logic coupon discount bypass state validation burp repeater web',
  INFO_DESC: 'Learn how a weak "already used" check — comparing only against the last coupon, not a full history — lets you reuse codes by alternating them.',
  OBJECTIVES: 'see that only the last coupon is remembered · alternate two valid codes to compound the discount · check out within your store credit.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Shop, perform the business-logic attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Make the checkout succeed so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the app shows after checkout. Format: YOJO_BIZLOGIC_COUPON_&lt;number&gt;', hint: '', placeholder: 'YOJO_BIZLOGIC_COUPON_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Your cart holds a <b>$1,337.00</b> jacket and you have <b>$700.00</b> credit. Two promo codes exist — <code>WELCOME10</code> (10% off) and <code>SAVE20</code> (20% off) — and they compound.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Shop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Drive the total within your credit and check out. The response then shows a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (send <code>POST /cart/coupon</code> to Repeater and change the coupon between sends), or the on-page form / <code>curl</code>.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 25 · Business Logic: Negative Quantity (flag revealed on a successful checkout) ---- */
window.M25 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'BIZ-03', BASE: '/api/m25', XPK: 'm25xp', MAX: 50, SLUG: 'negativeqty', CARD: 'm25', TITLE: 'Business Logic: Negative Quantity',
  DESC: 'The shop multiplies price by quantity without checking quantity is positive. A negative line becomes a credit.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'business logic negative quantity integer validation burp repeater web',
  INFO_DESC: 'Learn why every quantity must be validated as a sensible positive number: a negative quantity turns a charge into a refund.',
  OBJECTIVES: 'notice quantity is not validated · add a cheap item with a negative quantity to offset the total · check out within your store credit.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Shop, perform the business-logic attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Make the checkout succeed so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the app shows after checkout. Format: YOJO_BIZLOGIC_QTY_&lt;number&gt;', hint: '', placeholder: 'YOJO_BIZLOGIC_QTY_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>You have <b>$100.00</b> credit. The shop sells a <b>Leather Jacket</b> ($1,337.00) and a cheap <b>Keyring</b> ($5.00). The server uses its own prices but trusts the quantity you send.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Shop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Buy the jacket for under your credit. On a successful checkout the response shows a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (send <code>POST /cart</code> to Repeater) or <code>curl</code> to send a quantity the on-page form will not.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 27 · Business Logic: Password-Change Isolation (flag revealed after taking over the admin account) ---- */
window.M27 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'BIZ-05', BASE: '/api/m27', XPK: 'm27xp', MAX: 100, SLUG: 'pwchange', CARD: 'm27', TITLE: 'Business Logic: Password-Change Isolation',
  DESC: 'The change-password endpoint picks the account from a client field and skips the current-password check. Take over admin.', LEVEL: 'Intermediate', MINS: '20-30',
  KEYWORDS: 'business logic privilege escalation password reset account takeover burp repeater web',
  INFO_DESC: 'Learn why the account to modify must come from the session, not a request field, and why the current password must be enforced.',
  OBJECTIVES: 'see the current-password check is not enforced · change the target account via a client field · take over the administrator account.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO Shop, perform the business-logic attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Take over the admin account so its dashboard shows the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Paste the flag the admin dashboard shows. Format: YOJO_BIZLOGIC_PWRESET_&lt;number&gt;', hint: '', placeholder: 'YOJO_BIZLOGIC_PWRESET_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Sign in as the shopper <code>shopper1</code> / <code>Tulip42!</code>. The account page's change-password form sends a <code>username</code> field and a <code>current-password</code> field. There is also an <code>administrator</code> account.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. The YOJO Shop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. The lab is isolated and uses synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Take over the administrator account and open its dashboard, which shows a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Use <b>Burp Suite</b> (send <code>POST /my-account/change-password</code> to Repeater) or <code>curl</code> to change the request body.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal these only if you are stuck; try it yourself first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 34 · Authentication: Password Reset Logic Flaw ---- */
window.M34 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AUTH-02', BASE: '/api/m34', XPK: 'm34xp', MAX: 100, SLUG: 'resetlogic', CARD: 'm34', TITLE: 'Authentication: Password Reset Logic Flaw',
  DESC: 'A reset token is not bound to an account. Use your own valid token to reset someone else\'s password.', LEVEL: 'Intermediate', MINS: '25-35',
  KEYWORDS: 'authentication password reset token binding account takeover burp web',
  INFO_DESC: 'Learn why a reset token must be bound to a single account and the account derived from the token, not from a request field.',
  OBJECTIVES: 'request a reset token for your own account · submit the reset for a different account · take over the target and sign in.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Connect, perform the attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Take over the target account so its dashboard shows the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_AUTH_RESET_&lt;number&gt;', hint: '', placeholder: 'YOJO_AUTH_RESET_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Your account is <code>wiener</code>/<code>peter</code>; the target is <code>carlos</code>. The reset form sends a token, a username and a new password.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YOJO Connect opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Take over <code>carlos</code> and sign in — the admin console shows a <code>FLAG:</code> value.</span></div>
        <p class="note">Use <b>Burp</b>: capture the reset POST and change the account it targets.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 35 · Authentication: Brute-Force Protection Bypass ---- */
window.M35 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AUTH-03', BASE: '/api/m35', XPK: 'm35xp', MAX: 100, SLUG: 'bruteforce', CARD: 'm35', TITLE: 'Authentication: Brute-Force Protection Bypass',
  DESC: 'The login lockout clears on any successful login. Keep it reset with your own logins while brute-forcing the target.', LEVEL: 'Intermediate', MINS: '25-35',
  KEYWORDS: 'authentication brute force rate limit ip lockout bypass burp intruder web',
  INFO_DESC: 'Learn why a failure counter that resets on an unrelated successful login fails to limit brute-force attacks.',
  OBJECTIVES: 'confirm the lockout after failures · reset it with your own valid login · brute-force the target password.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Connect, perform the attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Sign in as the target so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_AUTH_BRUTEFORCE_&lt;number&gt;', hint: '', placeholder: 'YOJO_AUTH_BRUTEFORCE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Your account is <code>alex</code>/<code>Alex2024!</code>; the target is <code>carlos</code>. Login locks after 3 failed attempts; a candidate list is on the page and at <code>/candidates</code>.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YOJO Connect opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Sign in as <code>carlos</code> — its dashboard shows a <code>FLAG:</code> value.</span></div>
        <p class="note">Use <b>Burp Intruder</b>: brute-force carlos, interleaving your own valid login to keep the counter down.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 36 · Authentication: Persistent Cookie Brute-Force ---- */
window.M36 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AUTH-04', BASE: '/api/m36', XPK: 'm36xp', MAX: 100, SLUG: 'staycookie', CARD: 'm36', TITLE: 'Authentication: Persistent Cookie Brute-Force',
  DESC: 'The stay-logged-in cookie is derived from the password. Forge the target\'s cookie by guessing its weak password.', LEVEL: 'Intermediate', MINS: '25-35',
  KEYWORDS: 'authentication persistent cookie token brute force md5 base64 burp decoder web',
  INFO_DESC: 'Learn why persistent-login tokens must be unpredictable and stored server-side, not derived from the password.',
  OBJECTIVES: 'inspect your own persistent cookie · work out its format · forge the target cookie by brute-forcing its password.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Connect, perform the attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Reach the target account with a forged cookie so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_AUTH_COOKIE_&lt;number&gt;', hint: '', placeholder: 'YOJO_AUTH_COOKIE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Your account is <code>wiener</code>/<code>peter</code>; the target is <code>carlos</code>. "Stay logged in" issues a cookie; a candidate password list is on the page and at <code>/candidates</code>.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YOJO Connect opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Open <code>carlos</code>'s account page with a forged cookie — it shows a <code>FLAG:</code> value.</span></div>
        <p class="note">Use <b>Burp</b> (Decoder + Intruder): decode your own cookie to learn its structure, then forge the target's.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 37 · Authentication: Brute-Force via Password Change ---- */
window.M37 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'AUTH-05', BASE: '/api/m37', XPK: 'm37xp', MAX: 100, SLUG: 'pwchangebrute', CARD: 'm37', TITLE: 'Authentication: Brute-Force via Password Change',
  DESC: 'The change-password endpoint gives distinguishable responses and no rate limit. Use it as a password oracle.', LEVEL: 'Intermediate', MINS: '25-35',
  KEYWORDS: 'authentication password change oracle brute force throttling burp intruder web',
  INFO_DESC: 'Learn how distinguishable responses on a change-password endpoint, without throttling, leak whether a current password guess is correct.',
  OBJECTIVES: 'see the two different error responses · use mismatched new passwords as an oracle · brute-force the target current password.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Connect, perform the attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Brute-force the target password and change it so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_AUTH_PWCHANGE_&lt;number&gt;', hint: '', placeholder: 'YOJO_AUTH_PWCHANGE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Sign in as <code>wiener</code>/<code>peter</code>; the target is <code>carlos</code>. The change-password form takes a username, current password and two new-password fields. A candidate list is on the page and at <code>/candidates</code>.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YOJO Connect opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Find carlos's password and change it. The success response shows a <code>FLAG:</code> value.</span></div>
        <p class="note">Use <b>Burp Intruder</b>: brute-force the current password; the two error responses tell you when you are right.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 38 · Business Logic: Order-Confirmation Replay (flag when a replayed confirmation finalizes a changed cart) ---- */
window.M38 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'BIZ-06', BASE: '/api/m38', XPK: 'm38xp', MAX: 100, SLUG: 'orderreplay', CARD: 'm38', TITLE: 'Business Logic: Order-Confirmation Replay',
  DESC: 'The order-confirmation link finalizes whatever is in the cart, and it can be replayed after the cart changes. Buy the jacket for free.', LEVEL: 'Intermediate', MINS: '25-35',
  KEYWORDS: 'business logic order confirmation replay workflow session flag burp repeater web',
  INFO_DESC: 'Learn why a confirmation step must be bound to a specific order and single-use: if it only trusts a session flag, it can finalize a different cart on replay.',
  OBJECTIVES: 'complete a normal cheap checkout · capture the confirmation request · change the cart and replay the confirmation.',
  INFO_TODO: 'press Start, then Start lab to open YOJO Store, perform the attack yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Replay the confirmation on a cart that was never checked out so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_BIZLOGIC_REPLAY_&lt;number&gt;', hint: '', placeholder: 'YOJO_BIZLOGIC_REPLAY_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>You have <b>$100</b> store credit. A <b>$5 Keyring</b> is affordable; the <b>$1,337 Leather Jacket</b> is not. Checkout redirects to <code>GET /cart/order-confirmation?order-confirmation=true</code>, which is what actually finalizes the order.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YOJO Store opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Get the Leather Jacket marked as purchased without paying for it. The confirmation response then shows a <code>FLAG:</code> value — paste it below.</span></div>
        <p class="note">Use <b>Burp</b>: buy the keyring normally, send the confirmation <code>GET</code> to Repeater, add the jacket to the cart, then resend the saved confirmation request unchanged.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 39 · SQL Injection: Determining the Number of Columns ---- */
window.M39 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SQLI-01', BASE: '/api/m39', XPK: 'm39xp', MAX: 50, SLUG: 'sqlicolumns', CARD: 'm39', TITLE: 'SQL Injection: Determining the Number of Columns',
  DESC: 'The category filter is injectable. Work out how many columns the query returns with a UNION attack.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'sql injection union columns null burp repeater web',
  INFO_DESC: 'Learn the first step of a UNION-based SQL injection: finding how many columns the original query returns so your UNION lines up.',
  OBJECTIVES: 'find the injectable parameter · add UNION SELECT NULLs until the query succeeds · note the column count.',
  INFO_TODO: 'press Start, then Start lab to open YojoShop, perform the injection yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Make a UNION with the right number of columns succeed so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_SQLI_COLUMNS_&lt;number&gt;', hint: '', placeholder: 'YOJO_SQLI_COLUMNS_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>Browsing a category hits <code>GET /filter?category=...</code>. The category value goes straight into a SQL query.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YojoShop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Make a UNION injection with the correct number of columns succeed. The page then shows a <code>FLAG:</code> value — paste it below.</span></div>
        <p class="note">Use <b>Burp</b>: send the <code>/filter</code> request to Repeater and edit the <code>category</code> value. A wrong column count returns a database error.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 40 · SQL Injection: Retrieving Data from Other Tables ---- */
window.M40 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SQLI-02', BASE: '/api/m40', XPK: 'm40xp', MAX: 50, SLUG: 'sqlidata', CARD: 'm40', TITLE: 'SQL Injection: Retrieving Data from Other Tables',
  DESC: 'Use a UNION injection to read the users table and recover the administrator password.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'sql injection union users password administrator burp web',
  INFO_DESC: 'Learn to pull data from a different table with a UNION-based SQL injection once you know the column count.',
  OBJECTIVES: 'confirm a two-column query · UNION the users table · read the administrator credentials.',
  INFO_TODO: 'press Start, then Start lab to open YojoShop, perform the injection yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Retrieve the administrator credentials so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_SQLI_DATA_&lt;number&gt;', hint: '', placeholder: 'YOJO_SQLI_DATA_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>The injectable <code>/filter?category=</code> query returns two columns. There is a <code>users</code> table.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YojoShop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Recover the <code>administrator</code> password — it is the <code>FLAG:</code> value on the page. Paste it below.</span></div>
        <p class="note">Use <b>Burp</b> Repeater on the <code>/filter</code> request.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 41 · SQL Injection: Retrieving Hidden Data ---- */
window.M41 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SQLI-03', BASE: '/api/m41', XPK: 'm41xp', MAX: 50, SLUG: 'sqlihidden', CARD: 'm41', TITLE: 'SQL Injection: Retrieving Hidden Data',
  DESC: 'The query only shows released products. Break out of the WHERE clause to reveal the hidden one.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'sql injection where clause or 1=1 hidden data burp web',
  INFO_DESC: 'Learn how modifying a WHERE clause with injected logic (OR 1=1) exposes records the application meant to hide.',
  OBJECTIVES: 'notice only released products show · inject OR 1=1 to defeat the filter · reveal the hidden product.',
  INFO_TODO: 'press Start, then Start lab to open YojoShop, perform the injection yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Reveal the hidden unreleased product so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_SQLI_HIDDEN_&lt;number&gt;', hint: '', placeholder: 'YOJO_SQLI_HIDDEN_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>The category page only lists released products: <code>... WHERE category='...' AND released=1</code>. One unreleased product is hidden.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YojoShop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Make the hidden product appear — its description is the <code>FLAG:</code> value. Paste it below.</span></div>
        <p class="note">Use <b>Burp</b> Repeater on the <code>/filter</code> request; URL-encode as needed.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 42 · SQL Injection: Listing Database Contents (Oracle) ---- */
window.M42 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SQLI-04', BASE: '/api/m42', XPK: 'm42xp', MAX: 100, SLUG: 'sqlioracle', CARD: 'm42', TITLE: 'SQL Injection: Listing Database Contents (Oracle)',
  DESC: 'Enumerate an Oracle database: list tables and columns, then read the administrator account.', LEVEL: 'Intermediate', MINS: '25-35',
  KEYWORDS: 'sql injection oracle all_tables all_tab_columns dual enumeration burp web',
  INFO_DESC: 'Learn to map an unfamiliar (Oracle) database through its metadata views and extract credentials.',
  OBJECTIVES: 'confirm the Oracle syntax (FROM dual) · list tables and columns · retrieve the admin credentials.',
  INFO_TODO: 'press Start, then Start lab to open YojoShop, perform the injection yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Retrieve the administrator credentials from the users table so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_SQLI_ORACLE_&lt;number&gt;', hint: '', placeholder: 'YOJO_SQLI_ORACLE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>The injectable <code>/filter?category=</code> runs on <b>Oracle</b> (two-column query). You must discover the schema yourself.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YojoShop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Read the administrator's password from the users table — it is the <code>FLAG:</code> value. Paste it below.</span></div>
        <p class="note">Use <b>Burp</b> Repeater. On Oracle, a UNION needs <code>FROM dual</code>, and metadata lives in <code>all_tables</code> / <code>all_tab_columns</code>.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 43 · SQL Injection: Finding a Column Containing Text ---- */
window.M43 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SQLI-05', BASE: '/api/m43', XPK: 'm43xp', MAX: 50, SLUG: 'sqlitext', CARD: 'm43', TITLE: 'SQL Injection: Finding a Column Containing Text',
  DESC: 'Identify which column of the query is displayed as text by reflecting a chosen string.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'sql injection union text column reflection burp web',
  INFO_DESC: 'Learn to find a column whose value is rendered, so you know where to place extracted data in a UNION attack.',
  OBJECTIVES: 'confirm the column count (three) · UNION a chosen string into each column · see which one is shown.',
  INFO_TODO: 'press Start, then Start lab to open YojoShop, perform the injection yourself, copy the flag the app shows and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Reflect your string in the displayed column so the server returns the flag, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Format: YOJO_SQLI_TEXTCOL_&lt;number&gt;', hint: '', placeholder: 'YOJO_SQLI_TEXTCOL_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>The injectable <code>/filter?category=</code> returns three columns. The homepage shows a target string (e.g. <b>YOJO7X9</b>). Find the column that is displayed.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start lab</b>. YojoShop opens in a new tab at:</span><code>${u}</code><span class="note">Only this URL is in scope. Isolated, synthetic data.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Make your string appear on the page by placing it in the right column. That reveals a <code>FLAG:</code> value — paste it below.</span></div>
        <p class="note">Use <b>Burp</b> Repeater on the <code>/filter</code> request.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 Hints</b> <span class="note">Reveal only if stuck.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* ---- Mission 44 · SOC Lab 01: Brute Force Attack Investigation (DEFENSIVE / blue-team; flag revealed after all investigation answers verify inside the YOJO SOC dashboard) ---- */
window.M44 = makeMission({ KIND: 'practical', START_OPENS_PAGE: true, ID: 'SOC-01', BASE: '/api/m44', XPK: 'm44xp', MAX: 100, SLUG: 'socbruteforce', CARD: 'm44', TITLE: 'SOC Lab 01: Brute Force Attack Investigation',
  DESC: 'Defensive SOC investigation. Analyse SIEM logs in the YOJO SOC dashboard, identify a brute-force attack and report your findings.', LEVEL: 'Beginner', MINS: '20-30',
  KEYWORDS: 'soc blue team defensive siem log analysis brute force authentication incident investigation mitre t1110 detection',
  INFO_DESC: 'A defensive (blue-team) lab. You are a SOC analyst: investigate authentication logs and security events in a realistic SIEM, detect a brute-force attack (MITRE ATT&CK T1110), and document the incident.',
  OBJECTIVES: 'review the alert queue and authentication logs · correlate failed logins to a source and a targeted account · determine the affected server, attempt count, start time and outcome · recommend containment.',
  INFO_TODO: 'press Start, then Start lab to open the YOJO SOC dashboard, investigate the evidence yourself, answer all seven investigation questions correctly to reveal the flag, and submit it here. Use the hints if you get stuck.',
  RETRY: 'Not quite. Complete every investigation question in the YOJO SOC workspace so the flag is revealed, then submit it.',
  FORM: { title: 'Submit flag', label: 'Flag', note: 'Revealed in the SOC Investigation workspace after all answers verify. Format: YOJO_SOC_BRUTEFORCE_&lt;number&gt;', hint: '', placeholder: 'YOJO_SOC_BRUTEFORCE_000000', button: 'Submit Flag' },
  INSTR: (m, s) => { const u = s && s.status === 'active' ? esc(s.url) : '&lt;your lab URL&gt;';
    return `<div class="item" style="display:grid;gap:.2rem"><b>Scenario</b><span>YOJO's Security Operations Center has raised a high-severity alert: an unusual number of failed authentication attempts against an internal server. As the SOC analyst, investigate the security events, determine the source and target of the activity, establish whether it succeeded, and recommend containment.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Access</b><span>Press <b>Start Lab</b>. The <b>YOJO SOC</b> dashboard opens in a new tab at:</span><code>${u}</code><span class="note">This is a defensive lab — you analyse evidence, you do not attack anything. Only this URL is in scope; all data is synthetic.</span></div>
        <div class="item" style="display:grid;gap:.2rem"><b>Your goal</b><span>Work through the Overview, Security Alerts, Event Explorer and Authentication Logs, then answer the seven questions in the <b>Investigation</b> workspace. When every answer is verified, the workspace reveals a <code>FLAG:</code> value — paste it below and press <b>Submit Flag</b>.</span></div>
        <p class="note">Optional: download the evidence files (<code>authentication.log</code>, <code>security-events.json</code>, …) from the Investigation page to analyse with your own tools.</p>
        <div class="item" style="display:grid;gap:.25rem"><b>💡 View Hint</b> <span class="note">Reveal these only if you are stuck; investigate first.</span><details><summary class="note">Hint 1</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 2</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details><details><summary class="note">Hint 3</summary><span class="note" data-hint-text>🔒 Locked. Open it to see the hint.</span></details></div>`; } });

/* every mission engine in lab order (academy.html, academy-live.js and academy-cities.js walk this list) */
window.YOJO_MKEYS = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "M10", "M11", "M12", "M13", "M14", "M15", "M16", "M17", "M18", "M19", "M20", "M21", "M22", "M23", "M24", "M25", "M27", "M34", "M35", "M36", "M37", "M38", "M39", "M40", "M41", "M42", "M43", "M44"];

/* academy.html boots before this file loads: redraw if the first route needed a mission */

/* academy.html boots before this file loads: redraw if the first route needed Mission 1 */

window.M1 = makeMission({ ID: 'INT-01', BASE: '/api/m1', XPK: 'm1xp', MAX: 100, SLUG: 'intro', CARD: 'm1', TITLE: 'Introduction to Cybersecurity',
  DESC: 'Learn the CIA triad, common threats, security domains, essential tools and career paths.', LEVEL: 'Beginner', MINS: '20-30', LESSON_XP: 20, PER_Q: 10, QN: 8,
  KEYWORDS: 'introduction to cybersecurity cia triad threats tools careers',
  INFO_DESC: 'Learn the fundamentals of cybersecurity, the CIA triad, common cyber threats, security domains, essential tools, and career paths.',
  OBJECTIVES: 'explain the CIA triad · tell threats from vulnerabilities and risks · recognise common attacks · compare security domains · name key tools and roles.',
  LESSON: (() => {
    return [
    ['Introduction to Cybersecurity', `<p><b>Cybersecurity</b> is the practice of protecting systems, networks and data from harm. It matters because almost everything we do, from banking to messaging, runs on computers.</p>
      <div class="list"><div class="item"><span><b>Assets</b> · data, devices, accounts, networks, people's trust</span></div><div class="item"><span><b>Threat</b> · something that could cause harm (a criminal, malware)</span></div><div class="item"><span><b>Vulnerability</b> · a weakness (an unpatched app, a weak password)</span></div><div class="item"><span><b>Risk</b> · the chance a threat uses a vulnerability, times the damage</span></div><div class="item"><span><b>Attack</b> · a deliberate attempt to exploit a weakness</span></div></div>
      <p><b>Everyday examples:</b> a phone lock screen, two-step login on email, software updates, a padlock in your browser.</p><p>Organizations hold customer data and run services people depend on, so they need professionals who prevent, detect and respond to attacks.</p>`],
    ['CIA Triad', `<p>Three goals guide almost every security decision.</p><div class="list">
      <div class="item"><span><b>Confidentiality</b> · only authorized people can see information. <i>Example: only HR can open salary files.</i></span></div>
      <div class="item"><span><b>Integrity</b> · information stays accurate and is not changed without permission. <i>Example: nobody can edit the amount of a bank transaction.</i></span></div>
      <div class="item"><span><b>Availability</b> · systems and data work when needed. <i>Example: a company website stays up for real customers.</i></span></div></div>
      <p><b>Quick difference:</b> Confidentiality = who can look. Integrity = is it correct. Availability = can I use it.</p>`],
    ['Common Threats', `<div class="list">${[
      ['Phishing', 'Fake messages that trick you into giving data or clicking.', 'A fake bank email asking you to log in.', 'Check the sender and link; use MFA.'],
      ['Malware', 'Software built to harm or spy.', 'A cracked app that installs a keylogger.', 'Install software only from trusted sources; keep antivirus on.'],
      ['Ransomware', 'Malware that locks files and demands payment.', 'A hospital losing access to records.', 'Keep offline backups and patch systems.'],
      ['Password attacks', 'Guessing or stealing passwords.', 'Trying common passwords on many accounts.', 'Long unique passwords and MFA.'],
      ['Social engineering', 'Manipulating people instead of machines.', 'A caller pretending to be IT support.', 'Verify identity through a second channel.'],
      ['SQL injection', 'Sending database commands through input fields.', 'Typing a quote and extra SQL into a login box.', 'Use parameterized queries.'],
      ['Cross-site scripting (XSS)', 'Injecting scripts into pages other users view.', 'A comment containing a script that runs in readers\' browsers.', 'Encode output and validate input.'],
      ['Denial-of-service', 'Overwhelming a service so real users cannot use it.', 'Huge fake traffic taking a shop offline.', 'Rate limiting and traffic filtering.'],
      ['Data breach', 'Unauthorized exposure of stored data.', 'A leaked customer database.', 'Encrypt data and limit access.'],
      ['Insider threat', 'Harm from someone with legitimate access.', 'An employee copying files before leaving.', 'Least privilege and activity monitoring.']
    ].map(([n, w, e, p]) => `<div class="item" style="display:grid;gap:.15rem"><b>${n}</b><span>${w}</span><span class="note">Example: ${e}</span><span class="note">Prevention: ${p}</span></div>`).join('')}</div>`],
    ['Cybersecurity Domains', `<div class="list">
      <div class="item" style="display:grid;gap:.15rem"><b>Offensive Security</b><span>Authorized penetration testing, vulnerability assessment, ethical hacking and security testing. The goal is to find weaknesses before criminals do.</span></div>
      <div class="item" style="display:grid;gap:.15rem"><b>Defensive Security</b><span>Security monitoring in a Security Operations Center (SOC), incident detection and response, threat hunting and log analysis.</span></div>
      <div class="item" style="display:grid;gap:.15rem"><b>Governance, Risk and Compliance (GRC)</b><span>Security policies, risk assessment and management, compliance requirements and audits.</span></div></div>
      <p><b>Together:</b> GRC sets the rules and priorities, offensive teams test whether they hold, and defensive teams watch and respond every day.</p>`],
    ['Common Tools', `<p class="note">You do not need to install these for this mission. Just know what they are for.</p><div class="list">${[
      ['Nmap', 'Network discovery and port scanning.', 'Penetration testers, network admins'],
      ['Burp Suite', 'Testing web applications by inspecting and modifying requests.', 'Web penetration testers'],
      ['Wireshark', 'Capturing and analyzing network traffic.', 'SOC analysts, incident responders'],
      ['Metasploit Framework', 'Authorized security testing of known weaknesses.', 'Penetration testers'],
      ['Nessus', 'Scanning systems for known vulnerabilities.', 'Security engineers, consultants'],
      ['Splunk', 'Collecting and searching security logs for monitoring.', 'SOC analysts, threat hunters'],
      ['Kali Linux', 'A Linux distribution packed with security-testing tools.', 'Penetration testers, students']
    ].map(([n, w, r]) => `<div class="item" style="display:grid;gap:.15rem"><b>${n}</b><span>${w}</span><span class="note">Used by: ${r}</span></div>`).join('')}</div>`],
    ['Career Paths', `<div class="list">${[
      ['Penetration Tester', 'Runs authorized attacks to find weaknesses.', 'Networking, web security, Nmap, Burp Suite'],
      ['SOC Analyst', 'Watches alerts and logs and triages possible incidents.', 'Log analysis, SIEM, Splunk, Wireshark'],
      ['Incident Responder', 'Contains and investigates a breach, then helps recover.', 'Forensics basics, malware triage, communication'],
      ['Security Engineer', 'Builds and maintains security controls and tooling.', 'Linux, cloud, scripting, vulnerability scanning'],
      ['GRC Analyst', 'Manages policies, risk assessments and audits.', 'Risk frameworks, documentation, compliance'],
      ['Security Consultant', 'Advises organizations on improving their security.', 'Broad technical skills, reporting, client communication']
    ].map(([n, w, s]) => `<div class="item" style="display:grid;gap:.15rem"><b>${n}</b><span>${w}</span><span class="note">Skills: ${s}</span></div>`).join('')}</div>`]
  ];
  })() });

/* ---- Mission 2 · Reconnaissance Fundamentals ---- */
const REC_ROWS = (rows) => `<div class="list">${rows.map(([n, ...cols]) => `<div class="item" style="display:grid;gap:.15rem"><b>${n}</b>${cols.map(c => `<span>${c}</span>`).join('')}</div>`).join('')}</div>`;
window.M2 = makeMission({ ID: 'REC-01', BASE: '/api/m2', XPK: 'm2xp', MAX: 50, SLUG: 'recon', CARD: 'm2', TITLE: 'Reconnaissance Fundamentals',
  DESC: 'Learn how professionals gather information about an authorized target, passive vs active recon, common tools and scope.', LEVEL: 'Beginner', MINS: '20-30', LESSON_XP: 20, PER_Q: 5, QN: 6,
  KEYWORDS: 'reconnaissance fundamentals recon passive active nmap whois scope osint',
  INFO_DESC: 'Learn how security professionals gather information about an authorized target, distinguish passive and active reconnaissance, understand common tools, and follow defined testing scope.',
  OBJECTIVES: 'explain why reconnaissance comes first · separate passive from active methods · pick a suitable tool · stay inside written scope · document observations without overstating them.',
  LESSON: [
    ['What Is Reconnaissance?', `<p><b>Reconnaissance</b> (recon) means gathering information about a target before and during a security assessment. Testers do it first so they understand what an organization exposes publicly, its <b>attack surface</b>, and can plan safe, focused work.</p>
      <div class="list"><div class="item"><span><b>Collecting information</b> · learning what exists (domains, services, technologies)</span></div><div class="item"><span><b>Exploiting a vulnerability</b> · using a weakness to gain access or cause an effect. Recon does <i>not</i> include this.</span></div></div>
      <p><b>Where it fits:</b> in an authorized penetration test, recon comes right after agreeing scope and before vulnerability assessment and testing.</p>
      <p class="note"><b>Important:</b> finding a system during recon does not mean you may test it. Permission and scope decide what is allowed.</p>`],
    ['Passive Reconnaissance', `<p><b>Passive recon</b> collects information from public or otherwise authorized sources <i>without directly probing</i> the target's infrastructure.</p>
      ${REC_ROWS([['Public websites and documentation', 'Product pages, help docs and technology descriptions.'], ['Search engines', 'Indexed pages, documents and mentions of the organization.'], ['Public DNS and historical DNS', 'Records that show hostnames and mail or hosting providers, and how they changed.'], ['WHOIS or RDAP', 'Domain registration details, where available (often redacted for privacy).'], ['Certificate Transparency logs', 'Public records of TLS certificates that can reveal hostnames.'], ['Public code repositories', 'Open-source projects that may mention technologies or internal naming.'], ['Job postings and technology docs', 'Hints about which products and platforms a company uses.'], ['Archived pages (Wayback Machine)', 'Older versions of public pages.']])}
      <p><b>Benefits:</b> low impact, rarely noticed, good for planning. <b>Limits:</b> sources can be incomplete, outdated or wrong. <b>Privacy:</b> people's names and emails may appear in public data; collect only what the engagement needs.</p>`],
    ['Active Reconnaissance', `<p><b>Active recon</b> means interacting directly with a target system to learn about it. Beginner examples, always against an explicitly authorized target:</p>
      <div class="list"><div class="item"><span>Checking that an authorized host is reachable</span></div><div class="item"><span>A limited port scan of a permitted lab target</span></div><div class="item"><span>Identifying exposed services inside the approved scope</span></div><div class="item"><span>Reading a test web server's HTTP response headers</span></div></div>
      <p><b>Tools:</b> Nmap, curl, browser developer tools and WhatWeb (where appropriate).</p>
      <p class="note"><b>Care needed:</b> active checks can create logs, trigger alerts, load a service, or cross an authorization boundary if done carelessly. Only ever practise on systems you own or have explicit written permission to test.</p>`],
    ['Passive vs. Active', REC_ROWS([['Target contacted directly?', 'Passive: no. Active: yes.'], ['Typical sources', 'Passive: public records, search, archives. Active: the target\'s own hosts and services.'], ['Advantages', 'Passive: low impact, easy to start. Active: current, precise answers.'], ['Limitations', 'Passive: may be stale or incomplete. Active: can disturb services.'], ['Detection', 'Passive: usually not seen by the target. Active: may appear in logs and alerts.'], ['Common tools', 'Passive: search engines, RDAP, Wayback, CT search. Active: Nmap, curl, WhatWeb.'], ['Authorization', 'Passive still needs care with privacy and rules. Active needs explicit permission and defined scope.']]) + `<p class="note">Passive is not automatically risk-free, and active is not automatically malicious. What matters is the source, method, permission and scope.</p>`],
    ['Common Recon Tools', REC_ROWS([
      ['Nmap', 'Host discovery and port/service enumeration. Reveals open ports and service names. Beginner use: check which port a lab web server listens on. Limits: results can be filtered or inaccurate; scanning needs authorization.'],
      ['WHOIS / RDAP', 'Domain registration information. Reveals registrar and dates, sometimes contacts. Beginner use: see when a domain was registered. Limits: often redacted. Privacy: avoid collecting personal data you do not need.'],
      ['WhatWeb', 'Identifies web technologies. Reveals servers, frameworks and versions. Beginner use: fingerprint a lab site. Limits: guesses can be wrong; it contacts the target, so it is active.'],
      ['curl', 'Sends HTTP requests and shows responses. Reveals headers, redirects, status codes. Beginner use: <code>curl -I</code> on a lab server. Limits: sees only what the server returns; needs permission.'],
      ['Wayback Machine', 'Archived public pages. Reveals old content and paths. Beginner use: compare an old page with today\'s. Limits: archives are incomplete and may be outdated.'],
      ['Certificate Transparency search', 'Searches publicly logged TLS certificates. Reveals hostnames. Beginner use: list names that had certificates. Limits: a name found is not proof it is live or in scope.'],
      ['Search engines', 'Find publicly indexed information. Reveals pages, documents and mentions. Beginner use: check what an organization publishes. Limits: results are incomplete; respect privacy.']
    ]) + '<p class="note">You do not need to install any of these for this mission.</p>'],
    ['Scope and Responsible Recon', `<div class="list"><div class="item"><span><b>Scope</b> · the written list of assets and activities you are authorized to test, agreed with the owner.</span></div><div class="item"><span><b>Written permission</b> · protects you and the client; verbal "okay" is not enough.</span></div><div class="item"><span><b>In-scope / out-of-scope</b> · only listed assets are in scope; everything else is out.</span></div></div>
      <p><b>Name vocabulary:</b> a <b>domain</b> is a name like <code>example.test</code>; a <b>subdomain</b> is a name under it, such as <code>app.example.test</code>; a <b>hostname</b> is the name of a specific machine or service; an <b>IP address</b> is its network address.</p>
      <p>Discovering a new hostname does <b>not</b> authorize testing it. Keep request rates low, avoid unnecessary requests, respect availability and organizational policies, record findings accurately without overstating them, and <b>stop and ask</b> if a target is outside scope.</p>
      <div class="item" style="display:grid;gap:.15rem"><b>Illustrative example (fictional)</b><span>Scope document: only <code>app.example.test</code> and the lab-provided IP address are in scope. You also see <code>admin.example.test</code> in a certificate log: it is not listed, so you note it and ask the client. This is not authorization to test any real domain.</span></div>`],
    ['Recon Workflow', `<ol style="display:grid;gap:.35rem;padding-left:1.2rem"><li>Confirm written authorization and scope.</li><li>Identify the approved target assets.</li><li>Collect relevant public information.</li><li>Record domain, DNS, certificate and technology observations.</li><li>Perform only the active checks the scope allows.</li><li>Validate observations and remove false positives.</li><li>Document evidence, timestamps and limitations.</li><li>Report findings responsibly.</li></ol>
      <div class="item" style="display:grid;gap:.2rem"><b>Example notes for a fictional company, Example Lab Corp</b>
        <span class="note">2026-10-21 10:02 · Scope confirmed: app.example.test + lab IP (ticket #12).</span>
        <span class="note">10:15 · Passive: certificate log lists app.example.test (observed). admin.example.test also listed (out of scope, reported to client).</span>
        <span class="note">10:40 · Active (allowed): <code>curl -I</code> shows <i>Server: nginx</i> (observed). Likely nginx (assumption, unverified).</span>
        <span class="note">Limits: CT logs and headers can be incomplete or misleading.</span></div>`]
  ] });

/* academy.html boots before this file loads: redraw if the first route needed a mission */
if (/#\/academy\/mission\//.test(location.hash) && window.route && typeof me !== 'undefined' && me) route();  // a single mission page only, once signed in
