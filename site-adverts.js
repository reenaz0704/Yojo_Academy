/* Website adverts (owner, 10 Dec), managed in Admin -> Adverts (GET /public/adverts).
   - Side margins: one poster on each side on wide screens (room for at least 220px), flipping every few seconds to
     the next pair, so four adverts show as two pairs. Hidden where the margins are too narrow.
   - Pop-up: two seconds after the site opens, the first advert marked "pop-up" or "both", with a close (X) button.
     Shown once per browser session, so it does not come back on every page change.
   Everything shown is plain text and image URLs from the server (escaped); links are checked again here. */
(function () {
  'use strict';
  var FLIP_MS = 7000, POPUP_DELAY_MS = 2000, SEEN = 'yojo_ad_popup_seen';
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
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var css = document.createElement('style');
  css.textContent = [
    '.yad-side{position:fixed;top:calc(50% + 70px);transform:translateY(-50%);z-index:30;width:min(300px,calc((100vw - 1200px) / 2 - 40px));perspective:1400px;display:none}',
    '.yad-side.l{left:calc((100vw - 1200px) / 4);margin-left:calc(min(300px,calc((100vw - 1200px) / 2 - 40px)) / -2)}',
    '.yad-side.r{right:calc((100vw - 1200px) / 4);margin-right:calc(min(300px,calc((100vw - 1200px) / 2 - 40px)) / -2)}',
    '@media (min-width:1660px) and (min-height:700px){.yad-side.on{display:block}}',
    '.yad-card{position:relative;transform-style:preserve-3d;transition:transform .9s cubic-bezier(.4,.2,.2,1)}',
    '.yad-card.flip{transform:rotateY(180deg)}',
    '.yad-face{display:block;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:14px;overflow:hidden;border:1px solid rgba(57,217,138,.35);box-shadow:0 18px 50px rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.04);background:#0B1830}',
    '.yad-face.back{position:absolute;inset:0;transform:rotateY(180deg)}',
    '.yad-face img{display:block;width:100%;height:auto;max-height:calc(100vh - 230px);object-fit:contain;background:#0B1830}',
    '.yad-face:hover{border-color:#39D98A}',
    '.yad-tag{position:absolute;top:8px;left:8px;z-index:2;font:600 .62rem "Share Tech Mono",ui-monospace,monospace;letter-spacing:.14em;color:#04121F;background:linear-gradient(90deg,#39D98A,#3B82F6);padding:.15rem .4rem;border-radius:5px}',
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
    '@media (prefers-reduced-motion:reduce){.yad-card{transition:none}#yadPop{animation:none}}'
  ].join('\n');
  document.head.appendChild(css);

  function face(a, back) {
    var link = okLink(a.linkUrl), img = okImg(a.image);
    var inner = '<span class="yad-tag">AD</span><img src="' + esc(img) + '" alt="' + esc(a.title) + '" loading="lazy" decoding="async">';
    return link
      ? '<a class="yad-face' + (back ? ' back' : '') + '" href="' + esc(link) + '"' + (/^https:/.test(link) ? ' target="_blank" rel="noopener noreferrer"' : '') + ' title="' + esc(a.title) + '">' + inner + '</a>'
      : '<div class="yad-face' + (back ? ' back' : '') + '" title="' + esc(a.title) + '">' + inner + '</div>';
  }

  function sides(list) {
    if (!list.length) return;
    var pairs = [];
    for (var i = 0; i < list.length; i += 2) pairs.push([list[i], list[i + 1] || list[(i + 1) % list.length]]);
    var cols = ['l', 'r'].map(function (side, k) {
      var el = document.createElement('aside');
      el.className = 'yad-side ' + side + ' on'; el.setAttribute('aria-label', 'Advertisement');
      el.innerHTML = '<div class="yad-card">' + face(pairs[0][k], false) + (pairs.length > 1 ? face(pairs[1][k], true) : '') + '</div>';
      document.body.appendChild(el);
      return el;
    });
    if (pairs.length < 2) return;
    var shown = 0, flipped = false;
    setInterval(function () {
      if (document.hidden) return;
      var next = (shown + 1) % pairs.length;
      cols.forEach(function (el, k) {
        var card = el.querySelector('.yad-card');
        // the face that is turned away gets the next advert, then the card turns to it
        var tmp = document.createElement('div'); tmp.innerHTML = face(pairs[next][k], !flipped);
        card.replaceChild(tmp.firstChild, card.children[flipped ? 0 : 1]);
        card.classList.toggle('flip', !flipped);
      });
      flipped = !flipped; shown = next;
    }, reduce ? FLIP_MS * 1.5 : FLIP_MS);
  }

  function popup(list) {
    var a = list[0];
    if (!a) return;
    try { if (sessionStorage.getItem(SEEN)) return; } catch (e) { /* private mode: show it */ }
    setTimeout(function () {
      if (document.getElementById('authPop') || document.getElementById('yadPop')) return; // never on top of the login pop-up
      try { sessionStorage.setItem(SEEN, '1'); } catch (e) { /* ignore */ }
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
    }, POPUP_DELAY_MS);
  }

  function start(items) {
    var list = (items || []).filter(function (a) { return a && okImg(a.image); });
    sides(list.filter(function (a) { return a.placement === 'side' || a.placement === 'both'; }));
    popup(list.filter(function (a) { return a.placement === 'popup' || a.placement === 'both'; }));
  }

  var api = window.YojoAPI;
  if (api && api.get) api.get('/public/adverts').then(function (r) { start(r && r.items); }, function () { start(FALLBACK); });
  else start(FALLBACK);
})();
