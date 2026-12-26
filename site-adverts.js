/* Website adverts (owner, 10 Dec; side posters removed 22 Dec), managed in Admin -> Adverts (GET /public/adverts).
   - Opening pop-up: two seconds after the site opens, if an advert is marked "pop-up" or "both". Once per browser session.
   - Idle pop-up: after 30 seconds with no mouse, touch, key or scroll. It comes back only after the visitor has been active
     and gone idle again, and starts with the advert after the last one shown. Every live advert takes a turn.
   While a pop-up is open the adverts change every 5 seconds (owner, 26 Dec); there are dots and a pause button.
   Both show on the home page only, never over another pop-up, and have a close (X) button.
   Everything shown is plain text and image URLs from the server (escaped); links are checked again here. */
(function () {
  'use strict';
  var IDLE_MS = 30000, SLIDE_MS = 5000, POPUP_DELAY_MS = 2000, SEEN = 'yojo_ad_popup_seen';
  // Used only if the advert service cannot be reached (for example the local preview without an API).
  var FALLBACK = [
    { id: 'b1', title: 'Career & Soft Skills Readiness', caption: 'Build the professional skills that make you job-ready.', linkUrl: '#training', linkLabel: 'Explore training', placement: 'both', image: 'assets/adverts/career-soft-skills.webp' },
    { id: 'b2', title: 'From Student to Cybersecurity Professional', caption: 'Build your future-ready IT career with us.', linkUrl: '#training', linkLabel: 'Explore training', placement: 'both', image: 'assets/adverts/student-to-professional.webp' },
    { id: 'b3', title: 'Cyber Security Internship', caption: 'Hands-on labs, VAPT, SOC operations and real-time projects.', linkUrl: '#internships', linkLabel: 'Explore internships', placement: 'both', image: 'assets/adverts/cyber-security-internship.webp' },
    { id: 'b4', title: 'Internship Programs for Students & Graduates', caption: 'Cyber Security and AI/ML. Job-oriented programs also available.', linkUrl: '#internships', linkLabel: 'Explore internships', placement: 'both', image: 'assets/adverts/internship-programs-2026.webp' },
    { id: 'b5', title: '1016+ Placements', caption: 'Your trusted path to a successful IT career.', linkUrl: '#placements', linkLabel: 'See placements', placement: 'both', image: 'assets/adverts/placements-1016.webp' },
    { id: 'b6', title: 'AI / ML Internship Program', caption: 'For students and graduates. Build real-world AI projects.', linkUrl: '#internships', linkLabel: 'Explore internships', placement: 'both', image: 'assets/adverts/ai-ml-internship.webp' }
  ];
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var okLink = function (u) { return typeof u === 'string' && (/^#[A-Za-z0-9/_-]*$/.test(u) || /^\/(?!\/)/.test(u) || /^https:\/\//.test(u)) ? u : ''; };
  var okImg = function (u) { return typeof u === 'string' && (/^assets\/adverts\/[a-z0-9._-]+$/.test(u) || /^\/api\/v1\/public\/adverts\/[0-9a-f-]{36}\/image\?[a-z0-9=&]*$/.test(u)) ? u : ''; };
  var css = document.createElement('style');
  css.textContent = [
    '#yadPop{position:fixed;inset:0;z-index:190;display:grid;place-items:center;padding:16px;background:rgba(3,8,18,.7);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);animation:yadIn .3s ease}',
    '#yadPop .yp{position:relative;width:min(420px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;border-radius:18px;overflow:hidden;background:#0B1830;border:1px solid rgba(57,217,138,.45);box-shadow:0 30px 90px rgba(0,0,0,.6)}',
    '#yadPop .yp.wide{width:min(960px,100%,calc((100vh - 160px)*16/9))}',
    '#yadPop .yp a.img{display:block;min-height:0;flex:1 1 auto;overflow:hidden}',
    '#yadPop .yp img{display:block;width:100%;height:100%;max-height:calc(100vh - 150px);object-fit:contain;background:#0B1830}',
    '#yadPop .yp .ft{display:flex;align-items:center;justify-content:space-between;gap:.8rem;padding:.75rem .9rem;border-top:1px solid rgba(255,255,255,.08);color:#C9D6EA;font:500 .9rem Inter,system-ui,sans-serif}',
    '#yadPop .yp .ft b{display:block;color:#E6EDF7;font-size:.95rem}',
    '#yadPop .yp .ft small{display:block;color:#9FB0C8;font-size:.78rem;margin-top:.15rem}',
    '#yadPop .yp .go{flex:none;padding:.55rem .9rem;border-radius:999px;background:linear-gradient(90deg,#39D98A,#3B82F6);color:#04121F;font-weight:700;text-decoration:none;white-space:nowrap}',
    '#yadPop .nav{display:flex;align-items:center;justify-content:center;gap:2px;padding:0 .9rem .45rem}',
    '#yadPop .nav button{display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;background:none;color:#C9D6EA;font-size:.7rem;cursor:pointer}',
    '#yadPop .nav i{width:9px;height:9px;border-radius:50%;background:rgba(201,214,234,.35)}',
    '#yadPop .nav [aria-current] i{background:#39D98A}',
    '#yadPop .nav button:focus-visible{outline:2px solid #39D98A;border-radius:6px}',
    '#yadPop .yp img{animation:yadFade .45s ease}',
    '@keyframes yadFade{from{opacity:.25}}',
    '#yadPop .x{position:absolute;top:10px;right:10px;z-index:2;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.35);background:rgba(10,18,32,.8);color:#fff;font-size:1.5rem;line-height:1;cursor:pointer}',
    '#yadPop .x:hover,#yadPop .x:focus-visible{border-color:#39D98A;outline:none}',
    '@keyframes yadIn{from{opacity:0;transform:scale(.97)}}',
    '@media (prefers-reduced-motion:reduce){#yadPop,#yadPop .yp img{animation:none}}'
  ].join('\n');
  document.head.appendChild(css);

  // The big centred view with a close (X) button: used by the opening and the idle pop-up. Starts at list[at] and changes
  // every 5 seconds; onShow(i) reports each advert shown, so the next pop-up can carry on after it.
  function view(list, at, onShow) {
    var old = document.getElementById('yadPop'); if (old) old.remove();
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches, paused = still, timer;
    var ov = document.createElement('div');
    ov.id = 'yadPop'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="yp"><button type="button" class="x" aria-label="Close">&times;</button><div class="slide" style="display:contents"></div>' +
      (list.length > 1 ? '<div class="nav">' + list.map(function (a, i) { return '<button type="button" data-i="' + i + '" aria-label="Show ' + esc(a.title) + '"><i></i></button>'; }).join('') + '<button type="button" class="pp"></button></div>' : '') + '</div>';
    var box = ov.firstChild, slide = ov.querySelector('.slide'), pp = ov.querySelector('.pp');
    var show = function (i) {
      at = (i + list.length) % list.length;
      var a = list[at], link = okLink(a.linkUrl), ext = /^https:/.test(link) ? ' target="_blank" rel="noopener noreferrer"' : '';
      var img = '<img src="' + esc(okImg(a.image)) + '" alt="' + esc(a.title) + '">';
      ov.setAttribute('aria-label', a.title);
      slide.innerHTML = (link ? '<a class="img" href="' + esc(link) + '"' + ext + '>' + img + '</a>' : '<div class="img">' + img + '</div>') +
        '<div class="ft"><div><b>' + esc(a.title) + '</b>' + (a.caption ? '<small>' + esc(a.caption) + '</small>' : '') + '</div>' +
        (link ? '<a class="go" href="' + esc(link) + '"' + ext + '>' + esc(a.linkLabel || 'Learn more') + '</a>' : '') + '</div>';
      // Landscape banners get a wide pop-up; portrait posters keep the narrow one.
      var pic = slide.querySelector('img'), fit = function () { box.classList.toggle('wide', pic.naturalWidth > pic.naturalHeight); };
      if (pic.complete && pic.naturalWidth) fit(); else pic.addEventListener('load', fit);
      ov.querySelectorAll('.nav [data-i]').forEach(function (b, k) { if (k === at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      new Image().src = okImg(list[(at + 1) % list.length].image); // ready before its turn
      if (onShow) onShow(at);
      play();
    };
    var play = function () {
      clearTimeout(timer);
      if (pp) { pp.innerHTML = paused ? '&#9654;' : '&#10074;&#10074;'; pp.setAttribute('aria-label', paused ? 'Play adverts' : 'Pause adverts'); }
      if (!paused && list.length > 1) timer = setTimeout(function () { if (document.hidden) play(); else show(at + 1); }, SLIDE_MS);
    };
    var prev = document.activeElement;
    var close = function () { clearTimeout(timer); ov.remove(); document.removeEventListener('keydown', key); if (prev && prev.focus) try { prev.focus(); } catch (e) { /* ignore */ } };
    var key = function (e) { if (e.key === 'Escape') close(); };
    ov.addEventListener('click', function (e) {
      var dot = e.target.closest('[data-i]');
      if (dot) show(+dot.dataset.i);
      else if (e.target.closest('.pp')) { paused = !paused; play(); }
      else if (e.target === ov || e.target.closest('.x') || e.target.closest('a[href^="#"]')) close();
    });
    document.addEventListener('keydown', key);
    document.body.appendChild(ov);
    show(at);
    ov.querySelector('.x').focus();
  }

  // Home page only, and never over the login pop-up, another advert or any open dialog.
  function clear() { return onHome() && !document.getElementById('authPop') && !document.getElementById('yadPop') && !document.querySelector('dialog[open], #modal:not([hidden])'); }

  var next = 0; // the advert the next pop-up starts with
  function idle(list) {
    if (!list.length) return;
    var timer;
    var arm = function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (document.hidden || !clear()) return;
        view(list, next % list.length, function (i) { next = i + 1; });
      }, IDLE_MS);
    };
    ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(function (t) { addEventListener(t, arm, { passive: true }); });
    document.addEventListener('visibilitychange', arm);
    arm();
  }

  function popup(list, all) {
    if (!list.length) return;
    try { if (sessionStorage.getItem(SEEN)) return; } catch (e) { /* private mode: show it */ }
    setTimeout(function () {
      if (!clear()) return;
      try { sessionStorage.setItem(SEEN, '1'); } catch (e) { /* ignore */ }
      view(list, 0, function (i) { next = all.indexOf(list[i]) + 1; });
    }, POPUP_DELAY_MS);
  }

  // Adverts belong to the landing (home) page only.
  var homeEl = document.querySelector('.page[data-page="home"]');
  function onHome() { return !homeEl || homeEl.classList.contains('active') || !location.hash || /^#home\b/.test(location.hash); }

  function start(items) {
    var list = (items || []).filter(function (a) { return a && okImg(a.image); });
    var opening = list.filter(function (a) { return a.placement === 'popup' || a.placement === 'both'; });
    popup(opening, list);
    idle(list);
  }

  var api = window.YojoAPI;
  if (api && api.get) api.get('/public/adverts').then(function (r) { start(r && r.items); }, function () { start(FALLBACK); });
  else start(FALLBACK);
})();
