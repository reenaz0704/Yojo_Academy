/* Yojo Student Academy · city campaign (owner, 9 Nov)
   - World Breach Map on the dashboard: New Delhi first, then Mumbai, then the other cities. Only the current city is
     open; the next city unlocks when the one before it is saved. Hovering a city shows what the unknown force did there
     (or, for a locked city, which city to save first).
   - Each city's bar fills from the student's activity (POINTS below). A full bar saves the city.
   - When a city is saved, Orbi flies the student to the next city's landmark and gives the mission briefing.
   - Lab results (from academy-mission1.js): a "city saved" celebration, or an encouraging "try again" message.
   Uses academy.html globals: me, $, esc. Progress is kept per student in this browser (localStorage) and merged with
   the labs the profile already lists as cleared. */
(function () {
  'use strict';

  /* ---- how a city's bar fills: points per activity; CITY_POINTS fills one city ----
     (owner, 9 Nov) A cleared lab, a submitted challenge (LMS assessment) and a claimed daily patch each add points to
     the city under attack. A city is saved at CITY_POINTS. Points never carry over to the next city: whatever goes
     past a full bar is paid to the student as bonus XP instead. */
  var CITY_POINTS = 100;
  // the same values as the Academy server (backend src/academy/campaign.ts CAMPAIGN_POINTS; course_done is "course" there)
  var POINTS = { lab: 40, challenge: 25, patch: 10, lesson: 2, course_done: 40 };
  var RULES = 3;  // bump when the rules change, so saved cities are counted again from the activity log

  var LABS = { 'INT-01': 'Introduction to Cybersecurity', 'REC-01': 'Reconnaissance Fundamentals', 'WEB-01': 'Web Technology Fingerprinting',
    'INFO-01': 'Information Gathering', 'DOM-01': 'Domain Expiration Intelligence', 'SUB-01': 'Subdomain Enumeration',
    'END-01': 'Endpoint Discovery', 'DIR-01': 'Hidden Directory Discovery', 'IMG-01': 'Image Metadata Analysis',
    'XSS-01': 'Reflected Cross-Site Scripting',
    'DXSS-01': 'DOM-Based Cross-Site Scripting',
    'SXSS-01': 'Stored Cross-Site Scripting',
    'PATH-01': 'File Path Traversal',
    'PATH-02': 'Path Traversal: Absolute Path Bypass',
    'PATH-03': 'Path Traversal: Non-Recursive Filter Bypass',
    'PATH-04': 'Path Traversal: Double URL-Encode Bypass',
    'PATH-05': 'Path Traversal: Start-of-Path Validation Bypass',
    'AC-01': 'Access Control: Unprotected Admin Functionality',
    'AC-02': 'Access Control: Privilege Escalation via Mass Assignment',
    'AC-03': 'Access Control: Insecure Direct Object Reference',
    'AC-04': 'Access Control: HTTP Method Bypass',
    'AC-05': 'Access Control: Multi-Step Bypass',
    'BIZ-01': 'Business Logic: Client-Side Price Manipulation',
    'BIZ-02': 'Business Logic: Coupon Validation Bypass',
    'BIZ-03': 'Business Logic: Negative Quantity',
    'BIZ-05': 'Business Logic: Password-Change Isolation',
    'AUTH-02': 'Authentication: Password Reset Logic Flaw',
    'AUTH-03': 'Authentication: Brute-Force Protection Bypass',
    'AUTH-04': 'Authentication: Persistent Cookie Brute-Force',
    'AUTH-05': 'Authentication: Brute-Force via Password Change',
    'BIZ-06': 'Business Logic: Order-Confirmation Replay',
    'SQLI-01': 'SQL Injection: Determining the Number of Columns',
    'SQLI-02': 'SQL Injection: Retrieving Data from Other Tables',
    'SQLI-03': 'SQL Injection: Retrieving Hidden Data',
    'SQLI-04': 'SQL Injection: Listing Database Contents (Oracle)',
    'SQLI-05': 'SQL Injection: Finding a Column Containing Text',
    'SOC-01': 'SOC Lab 01: Brute Force Attack Investigation' };
  var LAB_SEQ = Object.keys(LABS);

  // order of the campaign: New Delhi, Mumbai, then the rest of the World Breach Map
  var ORDER = ['delhi', 'mumbai', 'tokyo', 'paris', 'newyork', 'london', 'dubai', 'singapore', 'sydney', 'rio', 'cairo', 'berlin', 'toronto', 'seoul', 'capetown'];
  var CITY = {
    delhi: { name: 'New Delhi', country: 'India', emoji: '🕌', col: '#FF9933', ll: [77.2, 28.6], landmark: 'India Gate',
      damage: 'The unknown force slipped into the city’s smart-traffic grid. Signals on Rajpath blink at random, metro ticket gates reject every card, and fake “challan” texts are draining people’s bank accounts.',
      mission: 'trace how the attackers learned so much about the city’s systems, and shut the door they came through.' },
    mumbai: { name: 'Mumbai', country: 'India', emoji: '🌊', col: '#00BFA5', ll: [72.9, 19.1], landmark: 'Gateway of India',
      damage: 'Local-train displays show the wrong platforms, port cranes at the docks froze mid-lift, and a cloned banking site is harvesting passwords from thousands of commuters.',
      mission: 'map every system the attackers can see from the outside before they strike the port again.' },
    tokyo: { name: 'Tokyo', country: 'Japan', emoji: '🗼', col: '#FF4D6D', ll: [139.7, 35.7], landmark: 'Tokyo Tower',
      damage: 'Billboards across Shibuya flash ransom notes, and the bullet-train booking system has gone dark during the holiday rush.',
      mission: 'identify the software running the hijacked screens and find its weak spot.' },
    paris: { name: 'Paris', country: 'France', emoji: '🥐', col: '#7B61FF', ll: [2.35, 48.86], landmark: 'Eiffel Tower',
      damage: 'Museum ticket systems leak visitor passports, and a fake city portal is collecting card details from tourists.',
      mission: 'find what the city’s websites expose by accident, before the attackers use it.' },
    newyork: { name: 'New York', country: 'USA', emoji: '🗽', col: '#3FA9F5', ll: [-74, 40.7], landmark: 'Statue of Liberty',
      damage: 'Subway signals stall at rush hour and a forged emergency alert sent half of Manhattan the wrong evacuation route.',
      mission: 'check which city domains are about to expire and could be stolen.' },
    london: { name: 'London', country: 'United Kingdom', emoji: '🎡', col: '#E53935', ll: [-0.13, 51.5], landmark: 'Tower Bridge',
      damage: 'Tower Bridge lifted itself twice overnight and hospital appointment systems are cancelling patients at random.',
      mission: 'uncover the hidden subdomains the attackers are hiding behind.' },
    dubai: { name: 'Dubai', country: 'UAE', emoji: '🏙️', col: '#F5A623', ll: [55.3, 25.2], landmark: 'Burj Khalifa',
      damage: 'Elevators in the tallest towers stopped between floors, and airport baggage belts are sending luggage to the wrong planes.',
      mission: 'crawl the compromised site and find every endpoint the attackers can reach.' },
    singapore: { name: 'Singapore', country: 'Singapore', emoji: '🦁', col: '#EF3340', ll: [103.8, 1.35], landmark: 'Marina Bay Sands',
      damage: 'Payment terminals in hawker centres freeze mid-transaction and a fake-news botnet is spreading panic about the water supply.',
      mission: 'find the hidden directory where the attackers stash their tools.' },
    sydney: { name: 'Sydney', country: 'Australia', emoji: '🌉', col: '#00B4D8', ll: [151.2, -33.9], landmark: 'Sydney Opera House',
      damage: 'Ferry timetables are scrambled and leaked photos from city cameras reveal where officials live.',
      mission: 'read the metadata hidden in the leaked images and trace who took them.' },
    rio: { name: 'Rio de Janeiro', country: 'Brazil', emoji: '⛰️', col: '#2ECC71', ll: [-43.2, -22.9], landmark: 'Christ the Redeemer',
      damage: 'Cable cars stopped over the bay and carnival ticket sites are selling thousands of fake passes.',
      mission: 'trace the fake ticket sites back to the people running them.' },
    cairo: { name: 'Cairo', country: 'Egypt', emoji: '🔺', col: '#D4A017', ll: [31.2, 30.0], landmark: 'Pyramids of Giza',
      damage: 'Power to the Nile-side districts flickers on a schedule, and museum archives were copied overnight.',
      mission: 'find how the attackers got into the power company’s network.' },
    berlin: { name: 'Berlin', country: 'Germany', emoji: '🐻', col: '#9E9E9E', ll: [13.4, 52.5], landmark: 'Brandenburg Gate',
      damage: 'Rail ticket machines print blank tickets and a ransomware siege has locked a university’s research files.',
      mission: 'identify the systems the attackers scanned before the siege.' },
    toronto: { name: 'Toronto', country: 'Canada', emoji: '🍁', col: '#FF3B30', ll: [-79.4, 43.7], landmark: 'CN Tower',
      damage: 'Streetcar routes reroute themselves and fake payroll emails are tricking city staff into sharing logins.',
      mission: 'expose the phishing pages and the domains behind them.' },
    seoul: { name: 'Seoul', country: 'South Korea', emoji: '🏯', col: '#1E88E5', ll: [127, 37.6], landmark: 'N Seoul Tower',
      damage: 'Delivery apps send riders in circles and a stolen hospital database is up for sale on a dark-web forum.',
      mission: 'find the exposed endpoints that leaked the hospital data.' },
    capetown: { name: 'Cape Town', country: 'South Africa', emoji: '🏔️', col: '#8BC34A', ll: [18.4, -33.9], landmark: 'Table Mountain',
      damage: 'The final stronghold: the unknown force controls the desalination plant and the harbour’s shipping schedules.',
      mission: 'put everything you learned together and take the city back.' }
  };

  /* ---- per-student progress ---- */
  function who() { try { return (typeof me !== 'undefined' && me && me.email) || 'guest'; } catch (e) { return 'guest'; } }
  function key() { return 'yojo_cities_' + who(); }
  function read() { var d; try { d = JSON.parse(localStorage.getItem(key())); } catch (e) {} d = d || {}; d.labs = d.labs || []; d.ch = d.ch || []; d.patches = d.patches || []; d.log = d.log || []; d.more = d.more || {};
    if (d.v !== RULES) { d.v = RULES; d.seen = null; }  // rules changed: re-count quietly, no replay of old saves
    return d; }
  function write(d) { try { localStorage.setItem(key(), JSON.stringify(d)); } catch (e) {} }
  function labsCleared(d, without) {
    var set = {}; (d || read()).labs.forEach(function (c) { set[c] = 1; });
    try { ((me && me.stats && me.stats.cleared) || []).forEach(function (c) { if (LABS[c]) set[c] = 1; }); } catch (e) {}
    if (without) delete set[without];
    return Object.keys(set);
  }
  /** every activity in the order it happened; activities recorded before the log existed (or labs known only from
      the profile) follow in a fixed order: labs, then challenges, then patches */
  function entries(d, without) {
    var log = d.log.slice(), have = {};
    log.forEach(function (e) { have[e[0] + ':' + e[1]] = 1; });
    labsCleared(d).forEach(function (c) { if (!have['lab:' + c]) log.push(['lab', c]); });
    d.ch.forEach(function (c) { if (!have['challenge:' + c]) log.push(['challenge', c]); });
    d.patches.forEach(function (c) { if (!have['patch:' + c]) log.push(['patch', c]); });
    Object.keys(d.more).forEach(function (k) { d.more[k].forEach(function (c) { if (!have[k + ':' + c]) log.push([k, c]); }); });
    return without ? log.filter(function (e) { return !(e[0] === 'lab' && e[1] === without); }) : log;
  }
  /** replays the activities: each one fills the city under attack; anything past a full bar becomes bonus XP.
      without: leave one lab out (the progress just before that lab was cleared) */
  function state(d, without) {
    if (!d && !without && srv && isLive()) return srv;
    d = d || read();
    var pts = ORDER.map(function () { return 0; }), at = 0, bonus = 0, total = 0, by = {};
    entries(d, without).forEach(function (e) {
      var v = POINTS[e[0]] || 0; total += v;
      if (at >= ORDER.length) { bonus += v; return; }  // every city saved: kept here only (the server pays per city)
      var room = CITY_POINTS - pts[at];
      if (v >= room) { pts[at] = CITY_POINTS; if (v > room) { bonus += v - room; by[ORDER[at]] = v - room; } at++; } else pts[at] += v;
    });
    var list = ORDER.map(function (k, i) { var pct = Math.round(100 * pts[i] / CITY_POINTS); return { key: k, i: i, c: CITY[k], pct: pct, saved: pts[i] >= CITY_POINTS }; });
    list.forEach(function (x, i) { x.open = i === 0 || list[i - 1].saved; x.current = x.open && !x.saved; });
    var saved = list.filter(function (x) { return x.saved; }).length;
    return { list: list, saved: saved, points: total, bonus: bonus, bonusBy: by, current: list[Math.min(saved, list.length - 1)] };
  }
  function isLive() { try { return !!(me && me.live && window.YojoAPI); } catch (e) { return false; } }

  /* ---- live Academy: the server owns the campaign. POST /student/campaign/sync replays the student's verified events,
     pulls lab results from mission-api, and pays lab XP and city bonuses into the XP ledger (so they count on the
     leaderboard and in the league). This page only shows the result; it never sends points. ---- */
  var srv = null, srvP = null, srvTimer = null;
  function fromServer(r) {
    var list = r.cities.map(function (c, i) { return { key: c.key, i: i, c: CITY[c.key], pct: c.pct, saved: c.saved, open: c.open, current: c.current }; });
    var bonus = 0; Object.keys(r.bonus || {}).forEach(function (k) { bonus += r.bonus[k]; });
    return { list: list, saved: r.saved, points: 0, bonus: bonus, bonusBy: r.bonus || {}, current: list[Math.min(r.saved, list.length - 1)], seen: r.seen || {}, paidNow: 0 };
  }
  function liveRead() { return window.YojoAPI.get('/student/campaign').then(function (r) { srv = fromServer(r); return srv; }); }
  function liveSync() {
    if (srvP) return srvP;
    srvP = window.YojoAPI.post('/student/campaign/sync').then(function (r) {
      srvP = null; srv = fromServer(r);
      srv.paidNow = (r.bonusPaid || []).reduce(function (a, b) { return a + b.xp; }, 0);
      if (typeof r.xp === 'number' && me && me.stats && me.stats.xp !== r.xp) { me.stats.xp = r.xp; try { renderHeader(); } catch (e) {} }
      refreshBoard(); return srv;
    }, function (e) { srvP = null; throw e; });
    return srvP;
  }
  function liveSoon() { clearTimeout(srvTimer); srvTimer = setTimeout(function () { liveSync().catch(function () {}); }, 1200); }
  function liveSeen(body) {
    return window.YojoAPI.raw('PUT', '/student/campaign/seen', body).then(function (s) { if (srv) srv.seen = s; return s; }, function () {});
  }
  /** Demo mode: pays bonus XP not paid yet through the page's addXp. Returns the XP paid now (for the pop-up). */
  function payBonus(d) {
    if (isLive()) return 0;  // live: the server pays city bonuses (POST /student/campaign/sync)
    var s = state(d);
    var owed = s.bonus - (d.xpPaid || 0);
    if (owed <= 0) return 0;
    d.xpPaid = s.bonus; write(d);
    try { if (typeof addXp === 'function') addXp(owed); if (typeof saveDb === 'function') saveDb(); if (typeof renderHeader === 'function') renderHeader(); } catch (e) {}
    return owed;
  }
  var lastBonus = {};  // lab code -> bonus XP paid when it was recorded (shown in the lab pop-up)
  function nextLab(d) { var done = labsCleared(d); return LAB_SEQ.filter(function (c) { return done.indexOf(c) < 0; })[0] || null; }

  /** record an activity: kind 'lab' | 'challenge' | 'patch', id unique per activity. Returns true when it was new. */
  function add(kind, id) {
    if (isLive()) { liveSoon(); return false; }  // live: the server records every event itself
    var d = read(), arr = kind === 'lab' ? d.labs : kind === 'challenge' ? d.ch : kind === 'patch' ? d.patches : POINTS[kind] ? (d.more[kind] = d.more[kind] || []) : null;
    if (!arr || !id || arr.indexOf(id) >= 0) return false;
    arr.push(id); d.log.push([kind, id]); write(d);
    var bonus = payBonus(d);
    if (kind === 'lab') lastBonus[id] = bonus;
    else if (bonus && typeof toast === 'function') toast('City fully secured: +' + bonus + ' XP bonus');
    if (kind !== 'lab') cityToast(kind, d);
    refreshBoard(); return true;
  }

  /** a short note for course and LMS activity: how much of the city it secured */
  function cityToast(kind, d) {
    if (typeof toast !== 'function' || ['lesson', 'course_done'].indexOf(kind) < 0) return;
    var s = state(d), c = s.current; setTimeout(function () { toast((kind === 'course_done' ? '🎓 Course complete' : '📗 Lesson done') + ': +' + POINTS[kind] + '% to ' + c.c.name + ' (' + c.pct + '% secured)'); }, 900);
  }

  /* ---- small helpers ---- */
  function h(s) { return typeof esc === 'function' ? esc(s) : String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function vid(name, cls) { return '<video class="' + (cls || 'cy-orbi') + '" src="assets/characters/' + name + '.webm" autoplay muted playsinline loop aria-hidden="true"></video>'; }
  function overlay(cls, html) {
    var old = document.getElementById('cyFx'); if (old) { if (old.close) old.close(); else old.remove(); }
    var ov = document.createElement('div'); ov.id = 'cyFx'; ov.className = 'cy-ov ' + (cls || ''); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = html; document.body.appendChild(ov);
    var keyFn = function (e) { if (e.key === 'Escape') close(); };
    function close() { if (ov.cleanup) ov.cleanup(); ov.remove(); document.removeEventListener('keydown', keyFn); }
    document.addEventListener('keydown', keyFn);
    ov.close = close; return ov;
  }
  function confetti(root) {
    if (REDUCED) return;
    var cols = ['#00F0FF', '#2EFF6A', '#FFB000', '#FF2E7E', '#9D7BFF', '#2E8BFF'];
    for (var i = 0; i < 80; i++) { var c = document.createElement('i'); c.className = 'cy-bit'; c.style.cssText = 'left:' + Math.random() * 100 + '%;background:' + cols[i % cols.length] + ';animation-delay:' + (Math.random() * 0.8).toFixed(2) + 's;animation-duration:' + (2 + Math.random() * 1.8).toFixed(2) + 's'; root.appendChild(c); }
  }

  /* ---- World Breach Map (dashboard) ---- */
  function boardHtml() {
    var s = state();
    return '<h3>World Breach Map <span class="note">' + s.saved + ' of ' + ORDER.length + ' cities saved · clear labs, challenges and daily patches to fill a city’s bar</span></h3>' +
      '<div class="cy-grid">' + s.list.map(function (x) {
        var st = x.saved ? '✔ SAVED' : x.open ? '⚠ Under attack' : '🔒 Locked';
        return '<div class="cy-city ' + (x.saved ? 'saved' : x.open ? 'current' : 'locked') + '" tabindex="0" data-city="' + x.key + '" style="--pc:' + x.c.col + '" aria-label="' + h(x.c.name + ', ' + st + ', ' + x.pct + '% secured') + '">' +
          '<span class="cy-badge" aria-hidden="true">' + (x.open ? x.c.emoji : '🔒') + '</span><div class="cy-info"><b>' + h(x.c.name) + '</b><small>' + h(x.c.country) + ' · ' + st + '</small>' +
          '<div class="bar ' + (x.saved ? 'blade-green' : 'blade-red') + '"><i style="width:' + x.pct + '%"></i></div><small class="cy-pct">' + x.pct + '% secured</small></div></div>';
      }).join('') + '</div><p class="note cy-legend">Fill the city under attack: a cleared lab adds +' + POINTS.lab + '%, a completed challenge +' + POINTS.challenge + '%, a claimed daily patch +' + POINTS.patch + '%, each completed lesson +' + POINTS.lesson + '% and a completed course +' + POINTS.course_done + '%. At 100% the city is saved and the next one opens. Anything past 100% is paid to you as bonus XP' + (s.bonus ? ' (' + s.bonus + ' XP so far)' : '') + '.</p>';
  }
  function tipText(k) {
    var s = state(), x = s.list.filter(function (y) { return y.key === k; })[0]; if (!x) return '';
    if (!x.open) { var prev = s.list[x.i - 1].c.name; return '<b>🔒 ' + h(x.c.name) + ' is locked</b><p>Save ' + h(prev) + ' to unlock this city and travel here.</p>'; }
    return '<b>' + h(x.c.emoji + ' ' + x.c.name) + (x.saved ? ' · saved' : ' · under attack') + '</b><p>' + h(x.c.damage) + '</p>' +
      (x.saved ? '<p class="cy-ok">✔ You pushed the unknown force out of ' + h(x.c.name) + '.</p>' : '<p class="cy-warn">' + x.pct + '% secured. Your mission: ' + h(x.c.mission) + '</p>');
  }
  var tip;
  function showTip(el) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'cy-tip'; tip.setAttribute('role', 'tooltip'); tip.id = 'cyTip'; document.body.appendChild(tip); }
    tip.innerHTML = tipText(el.dataset.city); tip.hidden = false; el.setAttribute('aria-describedby', 'cyTip');
    var r = el.getBoundingClientRect(), tw = Math.min(320, innerWidth - 24); tip.style.width = tw + 'px';
    var left = Math.max(12, Math.min(innerWidth - tw - 12, r.left + r.width / 2 - tw / 2));
    var top = r.top - tip.offsetHeight - 10; if (top < 8) top = r.bottom + 10;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }
  function hideTip() { if (tip) tip.hidden = true; }
  function bindBoard(card) {
    card.querySelectorAll('.cy-city').forEach(function (el) {
      el.addEventListener('mouseenter', function () { showTip(el); }); el.addEventListener('focus', function () { showTip(el); });
      el.addEventListener('mouseleave', hideTip); el.addEventListener('blur', hideTip);
      el.addEventListener('click', function () { showTip(el); });
    });
  }
  function refreshBoard() {
    var card = document.getElementById('villainBoard'); if (!card) return;
    card.classList.add('cy-board'); card.innerHTML = boardHtml(); bindBoard(card);
  }
  /** called by academy-story.js when it builds the dashboard card */
  function mount(card) {
    card.classList.add('cy-board'); card.innerHTML = boardHtml(); bindBoard(card);
    if (isLive()) {  // the server pulls lab results itself; seen flags come from the server too (every device agrees)
      liveSync().then(function (s) {
        if (s.paidNow && typeof toast === 'function') toast('+' + s.paidNow + ' XP bonus from fully secured cities');
        if (s.seen.saved == null) { liveSeen({ saved: s.saved }); return; }  // first visit: no replay of old saves
        if (s.saved > s.seen.saved && document.getElementById('villainBoard')) { liveSeen({ saved: s.saved }); travel(s.saved - 1); }
      }, function () {});
      return;
    }
    // load lab progress from the mission service once, then catch up on any city saved since the last visit
    var ms = (window.YOJO_MKEYS || []).map(function (k) { return window[k]; }).filter(function (m) { return m && m.progress; });
    Promise.all(ms.map(function (m) { return m.progress().catch(function () {}); })).then(function () {
      refreshBoard();
      var d = read(), paid = payBonus(d), s = state(d);
      if (paid && typeof toast === 'function') toast('+' + paid + ' XP bonus from fully secured cities');
      if (d.seen == null) { d.seen = s.saved; write(d); return; }  // first visit: no replay of old saves
      if (s.saved > d.seen && document.getElementById('villainBoard')) { d.seen = s.saved; write(d); travel(s.saved - 1); }
    });
  }

  /* ---- lab results ---- */
  function labResult(e) {
    var r = e.detail || {}; if (!r.code) return;
    if (isLive()) {  // before = the campaign as the server had it; after = once the server pulled this lab and paid it
      var got = srv ? Promise.resolve(srv) : liveRead();
      got.then(function (before) {
        if (!r.ok) return showResult(r, before, before, 0);
        return liveSync().then(function (after) {
          if (after.saved > before.saved) liveSeen({ saved: after.saved });
          showResult(r, before, after, after.paidNow);
        });
      }).catch(function () { showResult(r, state(), state(), 0); });
      return;
    }
    var first = r.ok && r.first, before = first ? state(null, r.code) : state();
    if (r.ok) add('lab', r.code);
    var after = state();
    if (after.saved > before.saved) { var d = read(); d.seen = after.saved; write(d); }
    showResult(r, before, after, lastBonus[r.code] || 0);
  }
  function showResult(r, before, after, bonusXp) {
    var city = before.current;
    if (r.ok) {
      var isNew = !!r.first, newlySaved = after.saved > before.saved;
      var savedCity = newlySaved ? after.list[after.saved - 1] : null, next = newlySaved ? after.list[after.saved] : null;
      var c = (savedCity || city).c;
      var ov = overlay('cy-win', '<div class="cy-bits" aria-hidden="true"></div><div class="cy-card">' + vid('orbi-celebrate') +
        '<span class="cy-eyebrow">MISSION ACCOMPLISHED</span>' +
        (savedCity ? '<h2>🛡️ ' + h(c.name) + ' is saved!</h2><p>You cleared <b>' + h(r.code + ' · ' + (LABS[r.code] || r.title || '')) + '</b> and drove the unknown force out of ' + h(c.name) + '. The lights are back on and the people of ' + h(c.name) + ' are cheering for you, Agent!</p>'
          : isNew ? '<h2>' + h(c.name) + ' ' + after.current.pct + '% secured</h2><p>You cleared <b>' + h(r.code + ' · ' + (LABS[r.code] || r.title || '')) + '</b> and pushed the unknown force back. Fill the bar to 100% to save ' + h(c.name) + ': more labs, challenges and daily patches.</p>'
          : '<h2>✅ Lab cleared again</h2><p>Practice run complete. ' + h(c.name) + ' stays safe. No extra XP for a replay.</p>') +
        '<div class="cy-meter"><span>' + h(c.emoji + ' ' + c.name) + ' · ' + (savedCity ? 100 : after.current.pct) + '% secured</span><div class="bar blade-green"><i style="width:' + (savedCity ? 100 : after.current.pct) + '%"></i></div></div>' +
        (bonusXp ? '<p class="cy-bonus">⚡ +' + bonusXp + ' XP bonus <small>(points past 100%)</small></p>' : '') +
        '<div class="cy-acts">' + (next ? '<button class="btn btn-primary" id="cyGo">✈ Travel to ' + h(next.c.name) + '</button>' : '') + '<button class="btn" id="cyBack">Back to labs</button></div></div>');
      confetti(ov.querySelector('.cy-bits'));
      ov.querySelector('#cyBack').onclick = function () { ov.close(); location.hash = '#/academy/missions'; };
      var go = ov.querySelector('#cyGo'); if (go) go.onclick = function () { ov.close(); travel(after.saved - 1); };
      (go || ov.querySelector('#cyBack')).focus();
    } else {
      var ov2 = overlay('cy-lose', '<div class="cy-card">' + vid('orbi-think') + '<span class="cy-eyebrow warn">NOT CLEARED YET</span>' +
        '<h2>Don’t give up, Agent!</h2><p>' + h(r.msg || 'That was not quite right.') + '</p>' +
        '<p>The people of <b>' + h(city.c.name) + '</b> are still waiting to be saved. ' + (r.last ? 'Use what you learned in the next lab.' : 'Check your steps, use what you learned and try again.') + ' Every expert failed before they succeeded.</p>' +
        '<div class="cy-meter"><span>' + h(city.c.emoji + ' ' + city.c.name) + '</span><div class="bar blade-red"><i style="width:' + city.pct + '%"></i></div></div>' +
        '<div class="cy-acts"><button class="btn btn-primary" id="cyRetry">' + (r.last ? 'Close' : '↻ Try again') + '</button></div></div>');
      ov2.querySelector('#cyRetry').onclick = ov2.close; ov2.querySelector('#cyRetry').focus();
    }
  }

  /* ---- generic celebration (field ops, clearance promotion): waits for an open pop-up to close first ---- */
  function celebrate(o) {
    if (document.getElementById('cyFx')) { var tries = 0, iv = setInterval(function () { if (!document.getElementById('cyFx') || ++tries > 60) { clearInterval(iv); celebrate(o); } }, 1000); return; }
    var ov = overlay('cy-win' + (o.big ? ' cy-big' : ''), '<div class="cy-bits" aria-hidden="true"></div><div class="cy-card">' + vid(o.big ? 'orbi-celebrate' : 'orbi-cheer') +
      '<span class="cy-eyebrow">' + h(o.eyebrow || 'SUCCESS') + '</span><h2>' + h(o.title) + '</h2>' + (o.text ? '<p>' + h(o.text) + '</p>' : '') +
      (o.xp ? '<p class="cy-bonus">⚡ +' + h(o.xp) + ' XP</p>' : '') + '<div class="cy-acts"><button class="btn btn-primary" id="cyOk">' + h(o.button || 'Continue') + '</button></div></div>');
    confetti(ov.querySelector('.cy-bits')); if (o.big) confetti(ov.querySelector('.cy-bits'));
    ov.querySelector('#cyOk').onclick = ov.close; ov.querySelector('#cyOk').focus();
  }
  /** Weekly field ops: ops = [{ id, title, done, xp }], week = a key for this week. Celebrates each op once when it is
      complete, and the whole week once when every op is complete. */
  function fieldOps(ops, week) {
    if (!ops || !ops.length || !week) return;
    if (isLive()) {  // seen flags on the server, so a celebration shows once on any device
      (srv ? Promise.resolve(srv) : liveRead()).then(function (s) {
        var seen = s.seen.fieldOpsWeek === week ? (s.seen.fieldOps || []).slice() : [];
        var r = opsDue(ops, seen); if (!r) return;
        liveSeen({ fieldOpsWeek: week, fieldOps: r.ids }); showOps(ops, r);
      }, function () {});
      return;
    }
    var d = read(); d.ops = d.ops || {}; var seen = d.ops[week] = d.ops[week] || [];
    var r = opsDue(ops, seen); if (!r) return;
    r.ids.forEach(function (x) { if (seen.indexOf(x) < 0) seen.push(x); });
    Object.keys(d.ops).forEach(function (k) { if (k !== week) delete d.ops[k]; });  // keep this week only
    write(d); showOps(ops, r);
  }
  function opsDue(ops, seen) {
    var fresh = ops.filter(function (o) { return o.done && seen.indexOf(o.id) < 0; });
    var all = ops.every(function (o) { return o.done; }) && seen.indexOf('*all') < 0;
    if (!fresh.length && !all) return null;
    return { fresh: fresh, all: all, ids: fresh.map(function (o) { return o.id; }).concat(all ? ['*all'] : []) };
  }
  function showOps(ops, r) {
    var fresh = r.fresh, all = r.all;
    setTimeout(function () {
      if (all) celebrate({ big: true, eyebrow: 'WEEKLY FIELD OPS COMPLETE', title: '🏆 Every field op cleared!', text: 'You finished all ' + ops.length + ' field ops this week. HQ is impressed, Agent. New ops arrive next week.', xp: ops.reduce(function (a, o) { return a + (+o.xp || 0); }, 0) || null, button: 'Awesome!' });
      else fresh.forEach(function (o) { celebrate({ eyebrow: 'FIELD OP COMPLETE', title: '✅ ' + o.title, text: 'Field op cleared. Keep going to finish this week’s ops.', xp: o.xp || null }); });
    }, 600);
  }

  /** Clearance promotion: calls show() once when the clearance index went up since it was last shown. */
  function clearance(i, show) {
    if (isLive()) {
      (srv ? Promise.resolve(srv) : liveRead()).then(function (s) {
        var seen = s.seen.clearance;
        if (seen != null && i > seen) show();
        if (seen == null || i > seen) liveSeen({ clearance: i });
      }, function () {});
      return;
    }
    var k = 'yojo_clearance_' + who(), last = null; try { last = localStorage.getItem(k); } catch (e) {}
    if (last != null && !isNaN(+last) && i > +last) show();
    try { localStorage.setItem(k, i); } catch (e) {}
  }

  /* ---- travel to the next city + mission briefing ---- */
  function xy(ll) { return [(ll[0] + 180) / 360 * 1000, (90 - ll[1]) / 180 * 500]; }
  function landmark(k) {
    var c = CITY[k], sky = '<path d="M0 200V150h30v-30h20v30h25v-50h18v50h22v-20h30v20h20v-40h16v40h30v-25h25v25h24v-60h18v60h30v-30h22v30h30v-45h20v45h28V200z" fill="#0c1a33"/>';
    var art;
    if (k === 'delhi') art = '<g fill="#e8c9a0" stroke="#7a5a3a" stroke-width="2"><rect x="150" y="60" width="100" height="120"/><path d="M175 180v-70a25 25 0 0150 0v70z" fill="#1a2b4a"/><rect x="140" y="48" width="120" height="14"/><rect x="160" y="34" width="80" height="14"/><path d="M190 34q10-18 20 0" fill="none"/></g><text x="200" y="76" text-anchor="middle" font-size="9" fill="#7a5a3a" font-family="monospace">INDIA</text>';
    else if (k === 'mumbai') art = '<g fill="#e3c39a" stroke="#7a5a3a" stroke-width="2"><rect x="120" y="80" width="160" height="100"/><path d="M175 180v-60a25 25 0 0150 0v60z" fill="#1a2b4a"/><rect x="112" y="60" width="26" height="120"/><rect x="262" y="60" width="26" height="120"/><circle cx="125" cy="56" r="13"/><circle cx="275" cy="56" r="13"/><path d="M170 80q30-34 60 0z"/><path d="M140 110h20M240 110h20" /></g><path d="M0 188q100-10 200 0t200 0V200H0z" fill="#1d5b8f" opacity=".8"/>';
    else art = '<circle cx="200" cy="110" r="62" fill="' + c.col + '" opacity=".25"/><text x="200" y="135" text-anchor="middle" font-size="72">' + c.emoji + '</text>';
    return '<svg viewBox="0 0 400 200" class="cy-lm" role="img" aria-label="' + h(c.landmark + ', ' + c.name) + '"><defs><linearGradient id="cySky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1630"/><stop offset="1" stop-color="' + c.col + '" stop-opacity=".45"/></linearGradient></defs><rect width="400" height="200" fill="url(#cySky)"/>' + sky + art + '</svg>';
  }
  /** fromIdx: the city just saved; flies to the next city and briefs the mission */
  function travel(fromIdx) {
    var s = state(), from = s.list[fromIdx], to = s.list[fromIdx + 1];
    if (!to) { // every city saved
      var ovEnd = overlay('cy-win', '<div class="cy-bits"></div><div class="cy-card">' + vid('orbi-celebrate') + '<span class="cy-eyebrow">WORLD SECURED</span><h2>🏆 Every city is safe!</h2><p>The unknown force is gone. Legendary work, Agent.</p><div class="cy-acts"><button class="btn btn-primary" id="cyBack">Close</button></div></div>');
      confetti(ovEnd.querySelector('.cy-bits')); ovEnd.querySelector('#cyBack').onclick = ovEnd.close; return;
    }
    var a = xy(from.c.ll), b = xy(to.c.ll);
    // frame the two cities (zoomed in when they are close, like New Delhi and Mumbai); z scales sizes to the frame
    var w = Math.min(1000, Math.max(220, Math.abs(a[0] - b[0]) * 1.8 + 140, Math.abs(a[1] - b[1]) * 3.6 + 140)), hh = w / 2, z = w / 1000;
    var vx = (a[0] + b[0]) / 2 - w / 2, vy = (a[1] + b[1]) / 2 - hh / 2 - hh * 0.08;
    var mx = (a[0] + b[0]) / 2, my = Math.min(a[1], b[1]) - Math.max(hh * 0.28, Math.abs(a[0] - b[0]) / 3);
    var path = 'M' + a[0] + ' ' + a[1] + ' Q' + mx + ' ' + my + ' ' + b[0] + ' ' + b[1];
    var grid = '', step = 50 * Math.max(0.2, Math.round(z * 5) / 5); for (var gx = Math.floor(vx / step) * step; gx <= vx + w; gx += step) grid += '<path d="M' + gx + ' ' + vy + 'V' + (vy + hh) + '" />'; for (var gy = Math.floor(vy / step) * step; gy <= vy + hh; gy += step) grid += '<path d="M' + vx + ' ' + gy + 'H' + (vx + w) + '" />';
    var dots = ORDER.map(function (k) { var p = xy(CITY[k].ll); return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (k === from.key || k === to.key ? 9 : 4) * z + '" fill="' + (k === from.key ? '#2EFF6A' : k === to.key ? '#FF2E2E' : '#2a4a7a') + '"/>'; }).join('');
    var fs = 20 * z, ly = function (p, other) { return p[1] + (p[1] >= other[1] ? 32 : -18) * z; };
    var ov = overlay('cy-travel', '<div class="cy-stage" id="cyStage">' +
      '<div class="cy-scene cy-fly"><span class="cy-eyebrow">EN ROUTE · ' + h(from.c.name.toUpperCase()) + ' → ' + h(to.c.name.toUpperCase()) + '</span>' +
      '<svg viewBox="' + [vx, vy, w, hh].map(function (n) { return n.toFixed(1); }).join(' ') + '" class="cy-map" aria-hidden="true"><g stroke="rgba(0,240,255,.1)" stroke-width="' + z + '">' + grid + '</g>' + dots +
      '<path id="cyPath" d="' + path + '" fill="none" stroke="#00F0FF" stroke-width="' + 3 * z + '" stroke-dasharray="' + 8 * z + ' ' + 8 * z + '"/><text id="cyPlane" font-size="' + 34 * z + '" text-anchor="middle" dominant-baseline="middle">✈️</text>' +
      '<text x="' + a[0] + '" y="' + ly(a, b) + '" text-anchor="middle" fill="#2EFF6A" font-size="' + fs + '">' + h(from.c.name) + ' ✔</text><text x="' + b[0] + '" y="' + ly(b, a) + '" text-anchor="middle" fill="#FF6B6B" font-size="' + fs + '">' + h(to.c.name) + '</text></svg>' +
      '<div class="cy-say">' + vid('orbi-point', 'cy-orbi sm') + '<p><b>Orbi:</b> ' + h(from.c.name) + ' is safe. Pack your bags, Agent. Next stop: <b>' + h(to.c.name) + '</b>!</p></div>' +
      '<button class="btn btn-sm cy-skip" id="cySkip">Skip ▸</button></div></div>');
    var stage = ov.querySelector('#cyStage'), step = 0, timers = [];
    ov.cleanup = function () { timers.forEach(clearTimeout); timers = []; step = 9; };
    function later(fn, ms) { timers.push(setTimeout(fn, REDUCED ? Math.min(ms, 300) : ms)); }
    var p = ov.querySelector('#cyPath'), plane = ov.querySelector('#cyPlane'), len = p.getTotalLength(), t0 = performance.now(), DUR = REDUCED ? 200 : 3200;
    (function fly(t) { if (!plane.isConnected) return; var k = Math.min(1, (t - t0) / DUR), pt = p.getPointAtLength(len * k); plane.setAttribute('x', pt.x); plane.setAttribute('y', pt.y); if (k < 1) requestAnimationFrame(fly); })(t0);
    function arrive() {
      if (step >= 1) return; step = 1;
      stage.innerHTML = '<div class="cy-scene cy-arrive"><span class="cy-eyebrow">ARRIVED · ' + h(to.c.landmark.toUpperCase()) + '</span>' + landmark(to.key) +
        '<h2>' + h(to.c.emoji + ' ' + to.c.name) + ', ' + h(to.c.country) + '</h2><p class="note">You touch down near ' + h(to.c.landmark) + '. Orbi is opening a secure channel…</p></div>';
      later(brief, 3000);
    }
    function brief() {
      if (step >= 2) return; step = 2;
      var lab = nextLab(), labTxt = lab ? lab + ' · ' + LABS[lab] : 'the final challenge';
      var text = 'Good evening, Agent. ' + to.c.damage + ' Your mission, should you choose to accept it: ' + to.c.mission + ' Start with lab ' + labTxt + '. As always, should you be caught, Yojo HQ will disavow all knowledge of your actions. This message will self-destruct in five seconds.';
      stage.innerHTML = '<div class="cy-scene cy-brief"><div class="cy-tape"><span class="cy-eyebrow">INCOMING TRANSMISSION · EYES ONLY · ' + h(to.c.name.toUpperCase()) + '</span>' +
        '<div class="cy-tape-body">' + vid('orbi-talk', 'cy-orbi') + '<p id="cyType" aria-live="polite"></p></div><div class="cy-fuse" hidden><span id="cyCount">5</span></div></div>' +
        '<div class="cy-acts"><button class="btn btn-primary" id="cyAccept">▶ Accept mission</button><button class="btn" id="cyLater">Not now</button></div></div>';
      var el = stage.querySelector('#cyType'), i = 0;
      ov.querySelector('#cyAccept').onclick = function () { ov.close(); location.hash = '#/academy/missions'; };
      ov.querySelector('#cyLater').onclick = ov.close;
      (function type() { if (!el.isConnected) return; if (REDUCED) { el.textContent = text; return fuse(); } i += 2; el.textContent = text.slice(0, i); if (i < text.length) timers.push(setTimeout(type, 28)); else fuse(); })();
      function fuse() {
        var f = stage.querySelector('.cy-fuse'), n = 5; f.hidden = false;
        (function tick() { if (!f.isConnected) return; stage.querySelector('#cyCount').textContent = n; if (n-- > 0) return timers.push(setTimeout(tick, 1000));
          var tape = stage.querySelector('.cy-tape'); tape.classList.add('cy-burn'); later(function () { tape.outerHTML = '<div class="cy-ash"><span class="cy-eyebrow">TRANSMISSION DESTROYED</span><p>Mission: <b>' + h(to.c.name) + '</b> · ' + h(labTxt) + '</p></div>'; }, 1400); })();
      }
    }
    ov.querySelector('#cySkip').onclick = function () { timers.forEach(clearTimeout); step < 1 ? (arrive(), timers.forEach(clearTimeout), brief()) : brief(); };
    later(arrive, 3600);
  }

  /* ---- styles ---- */
  var css = document.createElement('style');
  css.textContent =
    '.cy-board .cy-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:.6rem;margin-top:.6rem}' +
    '.cy-city{position:relative;display:flex;gap:.6rem;align-items:center;padding:.6rem .7rem;border:1px solid rgba(255,255,255,.08);background:linear-gradient(160deg,rgba(14,24,46,.85),rgba(5,8,15,.85));cursor:help;outline:none;transition:transform .15s,border-color .15s}' +
    '.cy-city:hover,.cy-city:focus-visible{transform:translateY(-2px);border-color:var(--pc)}.cy-city:focus-visible{box-shadow:0 0 0 2px var(--pc)}' +
    '.cy-city.current{border-color:var(--pc);box-shadow:0 0 18px color-mix(in srgb,var(--pc) 35%,transparent)}.cy-city.current .cy-badge{animation:cyPulse 1.6s infinite}' +
    '.cy-city.saved{border-color:rgba(46,255,106,.4)}.cy-city.locked{opacity:.55;filter:grayscale(.7)}' +
    '.cy-badge{flex:0 0 42px;height:42px;display:grid;place-items:center;font-size:1.4rem;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--pc) 45%,transparent),rgba(5,8,15,.9));border:1px solid var(--pc)}' +
    '.cy-info{flex:1;min-width:0;display:grid;gap:.2rem}.cy-info b{font-size:.85rem}.cy-info small{color:var(--muted,#9fb0c8);font-size:.7rem}.cy-info .bar{margin:.15rem 0 0}.cy-pct{font-family:var(--f-mono,monospace)}' +
    '.cy-big .cy-card{max-width:540px;border-color:rgba(255,201,60,.6);box-shadow:0 0 80px rgba(255,201,60,.3)}.cy-big .cy-card h2{font-size:1.8rem}.cy-legend{margin-top:.7rem}.cy-bonus{color:#FFB000!important;font:700 .95rem var(--f-mono,monospace)}.cy-bonus small{font-weight:400;color:#9fb0c8}' +
    '.cy-tip{position:fixed;z-index:2100;padding:.7rem .85rem;background:rgba(6,12,24,.97);border:1px solid rgba(0,240,255,.45);box-shadow:0 10px 30px rgba(0,0,0,.5);font-size:.82rem;line-height:1.45;pointer-events:none;border-radius:10px}' +
    '.cy-tip p{margin:.35rem 0 0;color:#cfe0f5}.cy-tip .cy-ok{color:#2EFF6A}.cy-tip .cy-warn{color:#FFB000}' +
    '.cy-ov{position:fixed;inset:0;z-index:2000;display:grid;place-items:center;padding:16px;overflow:auto;animation:cyIn .3s ease-out}' +
    '.cy-win{background:radial-gradient(circle at 50% 40%,rgba(46,255,106,.2),rgba(3,6,12,.94) 70%)}.cy-lose{background:radial-gradient(circle at 50% 40%,rgba(255,176,0,.16),rgba(3,6,12,.94) 70%)}.cy-travel{background:rgba(3,6,12,.96)}' +
    '.cy-card{position:relative;z-index:2;max-width:480px;width:100%;text-align:center;display:grid;gap:.7rem;justify-items:center;padding:1.5rem 1.3rem;border-radius:18px;background:linear-gradient(160deg,rgba(14,22,38,.97),rgba(6,10,20,.97));border:1px solid rgba(46,255,106,.45);box-shadow:0 0 60px rgba(46,255,106,.22)}' +
    '.cy-lose .cy-card{border-color:rgba(255,176,0,.5);box-shadow:0 0 60px rgba(255,176,0,.18)}' +
    '.cy-card h2{margin:0;font-size:1.5rem}.cy-card p{margin:0;color:#b8c7dc}.cy-orbi{width:150px;height:150px;object-fit:contain}.cy-orbi.sm{width:84px;height:84px;flex:0 0 84px}' +
    '.cy-eyebrow{font:700 .72rem var(--f-mono,monospace);letter-spacing:.2em;color:#2EFF6A}.cy-eyebrow.warn{color:#FFB000}' +
    '.cy-meter{width:100%;display:grid;gap:.3rem;text-align:left;font-size:.8rem}.cy-acts{display:flex;gap:.6rem;flex-wrap:wrap;justify-content:center}' +
    '.cy-bits{position:absolute;inset:0;pointer-events:none;overflow:hidden}.cy-bit{position:absolute;top:-12px;width:8px;height:14px;border-radius:2px;animation:cyFall linear forwards}' +
    '.cy-stage{width:min(920px,100%);display:grid;gap:.8rem;justify-items:center;text-align:center;position:relative}.cy-scene{width:100%;display:grid;gap:.8rem;justify-items:center;animation:cyIn .5s ease-out}' +
    '.cy-map{width:100%;max-height:52vh;background:radial-gradient(circle at 50% 50%,#0c1a33,#050a14);border:1px solid rgba(0,240,255,.25);border-radius:12px}#cyPath{stroke-dashoffset:0;animation:cyDash 1s linear infinite}' +
    '.cy-say{display:flex;gap:.7rem;align-items:center;text-align:left;max-width:620px;padding:.6rem .9rem;border-radius:12px;background:rgba(46,139,255,.12);border:1px solid rgba(46,139,255,.4)}.cy-say p{margin:0}' +
    '.cy-skip{position:absolute;top:0;right:0}' +
    '.cy-lm{width:min(560px,100%);border-radius:12px;border:1px solid rgba(255,255,255,.15);animation:cyZoom 3s ease-out both}.cy-arrive h2{margin:0}' +
    '.cy-tape{width:min(680px,100%);padding:1rem 1.1rem;border:1px solid rgba(255,46,46,.5);background:repeating-linear-gradient(0deg,rgba(255,255,255,.02) 0 2px,transparent 2px 4px),linear-gradient(160deg,#120a0a,#05080f);box-shadow:0 0 40px rgba(255,46,46,.2);display:grid;gap:.6rem;text-align:left;position:relative}' +
    '.cy-tape .cy-eyebrow{color:#FF6B6B}.cy-tape-body{display:flex;gap:.8rem;align-items:flex-start}.cy-tape-body .cy-orbi{width:110px;height:110px;flex:0 0 110px}.cy-tape p{margin:0;font:500 .95rem/1.55 var(--f-mono,monospace);color:#e8eef7;min-height:6.5em}' +
    '.cy-fuse{justify-self:end;display:flex;align-items:center;gap:.4rem;color:#FF2E2E;font:700 1.4rem var(--f-mono,monospace)}.cy-fuse::before{content:"💣 SELF-DESTRUCT";font-size:.7rem;letter-spacing:.15em}' +
    '.cy-burn{animation:cyBurn 1.4s ease-in forwards}.cy-ash{padding:1rem;border:1px dashed rgba(255,255,255,.2);border-radius:10px;animation:cyIn .5s}' +
    '@keyframes cyPulse{50%{box-shadow:0 0 0 6px color-mix(in srgb,var(--pc) 25%,transparent)}}@keyframes cyFall{to{top:105%;transform:rotate(720deg)}}@keyframes cyIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
    '@keyframes cyDash{to{stroke-dashoffset:-32}}@keyframes cyZoom{from{transform:scale(1.25);filter:blur(4px);opacity:0}to{transform:none;filter:none;opacity:1}}' +
    '@keyframes cyBurn{0%{filter:none}30%{filter:brightness(2) sepia(1) hue-rotate(-20deg);transform:skewX(-2deg)}100%{opacity:0;filter:blur(10px) brightness(3);transform:scale(.9) translateY(-20px)}}' +
    '@media (max-width:560px){.cy-board .cy-grid{grid-template-columns:1fr 1fr}.cy-tape-body{flex-direction:column;align-items:center}.cy-orbi{width:110px;height:110px}}' +
    '@media (prefers-reduced-motion:reduce){.cy-bit{display:none}.cy-ov,.cy-scene,.cy-lm,#cyPath,.cy-city.current .cy-badge{animation:none}}';
  document.head.appendChild(css);

  addEventListener('yojo:lab-done', function (e) { if (e.detail && LABS[e.detail.code]) add('lab', e.detail.code); });
  addEventListener('yojo:lab-result', labResult);

  window.YojoCities = { add: add, state: state, mount: mount, refresh: refreshBoard, travel: travel, celebrate: celebrate, fieldOps: fieldOps, clearance: clearance, sync: function () { return isLive() ? liveSync() : Promise.resolve(state()); }, POINTS: POINTS, ORDER: ORDER, CITY: CITY };
})();
