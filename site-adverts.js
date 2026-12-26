/* Website adverts (owner, 10 Dec; side posters removed 22 Dec), managed in Admin -> Adverts (GET /public/adverts).
   - Opening pop-up: two seconds after the site opens, the first advert marked "pop-up" or "both". Once per browser session.
   - Idle pop-up: after a minute with no mouse, touch, key or scroll, the next advert. It comes back only after the
     visitor has been active and gone idle again. Every live advert takes a turn, whatever its placement.
   Both show on the home page only, never over another pop-up, and have a close (X) button.
   Everything shown is plain text and image URLs from the server (escaped); links are checked again here. */
(function () {
  'use strict';
  var IDLE_MS = 60000, POPUP_DELAY_MS = 2000, SEEN = 'yojo_ad_popup_seen';
  // Used only if the advert service cannot be reached (for example the local preview without an API).
  var FALLBACK = [
    { id: 'a1', title: 'Cyber Security Program', caption: 'Job-oriented training with EMI options. Limited seats.', linkUrl: '#training', linkLabel: 'Enroll now', placement: 'both', image: 'assets/adverts/cyber-security-program.webp' },
    { id: 'a2', title: 'Cyber Security Internship Programs', caption: 'For students and graduates. Job-oriented programs also available.', linkUrl: '#internships', linkLabel: 'Explore internships', placement: 'both', image: 'assets/adverts/internship-programs.webp' },
    { id: 'a3', title: "We're hiring: Cyber Security Trainers", caption: 'SOC Analyst Trainer and VAPT Trainer. Send your CV to info@yojosolutions.com.', linkUrl: '#contact', linkLabel: 'Apply now', placement: 'side', image: 'assets/adverts/hiring-trainers.webp' },
    { id: 'a4', title: "We're hiring: Business Development Executive (Intern)", caption: 'Freshers, any graduate. Send your resume to info@yojosolutions.com.', linkUrl: '#contact', linkLabel: 'Apply now', placement: 'side', image: 'assets/adverts/hiring-bde-intern.webp' }
  ];
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var okLink = function (u) { return typeof u === 'string' && (/^#[A-Za-z0-9/_-]*$/.test(u) || /^\/(?!\/)/.test(u) || /^https:\/\//.test(u)) ? u : ''; };
  var okImg = function (u) { return typeof u === 'string' && (/^assets\/adverts\/[a-z0-9._-]+$/.test(u) || /^\/api\/v1\/public\/adverts\/[0-9a-f-]{36}\/image\?[a-z0-9=&]*$/.test(u)) ? u : ''; };
  var css = document.createElement('style');
  css.textContent = [
    '#yadPop{position:fixed;inset:0;z-index:190;display:grid;place-items:center;padding:16px;background:rgba(3,8,18,.7);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);animation:yadIn .3s ease}',
    '#yadPop .yp{position:relative;width:min(420px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;border-radius:18px;overflow:hidden;background:#0B1830;border:1px solid rgba(57,217,138,.45);box-shadow:0 30px 90px rgba(0,0,0,.6)}',
    '#yadPop .yp a.img{display:block;min-height:0;flex:1 1 auto;overflow:hidden}',
    '#yadPop .yp img{display:block;width:100%;height:100%;max-height:calc(100vh - 150px);object-fit:contain;background:#0B1830}',
    '#yadPop .yp .ft{display:flex;align-items:center;justify-content:space-between;gap:.8rem;padding:.75rem .9rem;border-top:1px solid rgba(255,255,255,.08);color:#C9D6EA;font:500 .9rem Inter,system-ui,sans-serif}',
    '#yadPop .yp .ft b{display:block;color:#E6EDF7;font-size:.95rem}',
    '#yadPop .yp .ft small{display:block;color:#9FB0C8;font-size:.78rem;margin-top:.15rem}',
    '#yadPop .yp .go{flex:none;padding:.55rem .9rem;border-radius:999px;background:linear-gradient(90deg,#39D98A,#3B82F6);color:#04121F;font-weight:700;text-decoration:none;white-space:nowrap}',
    '#yadPop .x{position:absolute;top:10px;right:10px;z-index:2;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.35);background:rgba(10,18,32,.8);color:#fff;font-size:1.5rem;line-height:1;cursor:pointer}',
    '#yadPop .x:hover,#yadPop .x:focus-visible{border-color:#39D98A;outline:none}',
    '@keyframes yadIn{from{opacity:0;transform:scale(.97)}}',
    '@media (prefers-reduced-motion:reduce){#yadPop{animation:none}}'
  ].join('\n');
  document.head.appendChild(css);

  // The big centred view with a close (X) button: used by the opening and the idle pop-up.
  function view(a) {
    var old = document.getElementById('yadPop'); if (old) old.remove();
    var link = okLink(a.linkUrl), img = okImg(a.image), ext = /^https:/.test(link) ? ' target="_blank" rel="noopener noreferrer"' : '';
    var ov = document.createElement('div');
    ov.id = 'yadPop'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', a.title);
    ov.innerHTML = '<div class="yp"><button type="button" class="x" aria-label="Close">&times;</button>' +
      (link ? '<a class="img" href="' + esc(link) + '"' + ext + '><img src="' + esc(img) + '" alt="' + esc(a.title) + '"></a>' : '<div class="img"><img src="' + esc(img) + '" alt="' + esc(a.title) + '"></div>') +
      '<div class="ft"><div><b>' + esc(a.title) + '</b>' + (a.caption ? '<small>' + esc(a.caption) + '</small>' : '') + '</div>' +
      (link ? '<a class="go" href="' + esc(link) + '"' + ext + '>' + esc(a.linkLabel || 'Learn more') + '</a>' : '') + '</div></div>';
    document.body.appendChild(ov);
    var prev = document.activeElement;
    var close = function () { ov.remove(); document.removeEventListener('keydown', key); if (prev && prev.focus) try { prev.focus(); } catch (e) { /* ignore */ } };
    var key = function (e) { if (e.key === 'Escape') close(); };
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.x') || e.target.closest('a[href^="#"]')) close(); });
    document.addEventListener('keydown', key);
    ov.querySelector('.x').focus();
  }

  // Home page only, and never over the login pop-up, another advert or any open dialog.
  function clear() { return onHome() && !document.getElementById('authPop') && !document.getElementById('yadPop') && !document.querySelector('dialog[open], #modal:not([hidden])'); }

  function idle(list) {
    if (!list.length) return;
    var next = list.length > 1 ? 1 : 0, timer; // the opening pop-up already showed the first one
    var arm = function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (document.hidden || !clear()) return;
        view(list[next % list.length]); next++;
      }, IDLE_MS);
    };
    ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(function (t) { addEventListener(t, arm, { passive: true }); });
    document.addEventListener('visibilitychange', arm);
    arm();
  }

  function popup(list) {
    var a = list[0];
    if (!a) return;
    try { if (sessionStorage.getItem(SEEN)) return; } catch (e) { /* private mode: show it */ }
    setTimeout(function () {
      if (!clear()) return;
      try { sessionStorage.setItem(SEEN, '1'); } catch (e) { /* ignore */ }
      view(a);
    }, POPUP_DELAY_MS);
  }

  // Adverts belong to the landing (home) page only.
  var homeEl = document.querySelector('.page[data-page="home"]');
  function onHome() { return !homeEl || homeEl.classList.contains('active') || !location.hash || /^#home\b/.test(location.hash); }

  function start(items) {
    var list = (items || []).filter(function (a) { return a && okImg(a.image); });
    popup(list.filter(function (a) { return a.placement === 'popup' || a.placement === 'both'; }));
    idle(list);
  }

  var api = window.YojoAPI;
  if (api && api.get) api.get('/public/adverts').then(function (r) { start(r && r.items); }, function () { start(FALLBACK); });
  else start(FALLBACK);
})();
