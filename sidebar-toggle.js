/* Admin and Trainer consoles: a collapse button at the top of the sidebar (owner, 20 Nov 2026).
   Collapsed = icons only. The choice is remembered per console in this browser. */
(function () {
  'use strict';
  var side = document.getElementById('side'); if (!side || document.getElementById('sideTog')) return;
  var isAdmin = document.body.classList.contains('admin') || /admin\.html/.test(location.pathname);
  var KEY = isAdmin ? 'yojo_admin_compact' : 'yojo_trainer_compact';
  var b = document.createElement('button');
  b.type = 'button'; b.id = 'sideTog'; b.className = 'side-tog';
  var crest = side.querySelector('.crest');
  var row = document.createElement('div'); row.className = 'side-top';
  if (crest) { crest.parentNode.insertBefore(row, crest); row.appendChild(crest); }
  else side.insertBefore(row, side.firstChild);
  row.appendChild(b);
  var st = document.createElement('style');
  st.textContent = '.side-top{display:flex;align-items:center;gap:.4rem}.side-top .crest{flex:1;min-width:0}' +
    '.side-tog{flex:none;width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:inherit;cursor:pointer;display:grid;place-items:center;font-size:1rem;line-height:1}' +
    '.side-tog:hover{background:rgba(255,255,255,.1)}.side-tog:focus-visible{outline:2px solid #38bdf8;outline-offset:2px}' +
    'body.compact .shell{grid-template-columns:78px minmax(0,1fr)!important}body.compact .side-top{flex-direction:column}body.compact .crest span,body.compact .nav .lb,body.compact .nav .sub,body.compact .demo-badge,body.compact .nav a .cnt{display:none!important}.side-foot .compact-btn{display:none!important}' +
    'body.compact .nav a{justify-content:center;padding:.6rem}body.compact .crest{justify-content:center;padding-bottom:.4rem}body.compact .nav a .cnt:not([hidden]){display:none!important}' +
    'body.compact .nav a{position:relative}body.compact .nav a.has-cnt::after{content:"";position:absolute;top:6px;right:8px;width:8px;height:8px;border-radius:50%;background:#ef4444}';
  document.head.appendChild(st);
  var set = function (on) {
    document.body.classList.toggle('compact', on);
    b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Expand sidebar' : 'Collapse sidebar'); b.title = on ? 'Expand sidebar' : 'Collapse sidebar';
    b.textContent = on ? '»' : '«';
    var old = document.getElementById('compactBtn'); if (old) old.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem(KEY, on ? '1' : ''); } catch (e) {}
  };
  var on0 = false; try { on0 = !!localStorage.getItem(KEY); } catch (e) {}
  set(on0);
  b.addEventListener('click', function () { set(!document.body.classList.contains('compact')); });
  // a dot on collapsed items that have a waiting count
  var nav = document.getElementById('nav');
  if (nav) new MutationObserver(function () { nav.querySelectorAll('a').forEach(function (a) { var c = a.querySelector('.cnt'); a.classList.toggle('has-cnt', !!(c && !c.hidden && c.textContent)); }); }).observe(nav, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
})();
