/* Yojo Student Academy · lab unlocking (owner, 6 Nov)
   All labs are locked at the start except the first. Clearing a lab protects a city from its crisis and unlocks the
   next lab, with a celebration. The live Academy takes the order, the city and the unlocked lab from the server;
   demo mode uses the same lab order and city list as the server seed. Uses academy.html globals: $, esc. */
(function () {
  'use strict';
  // the lab order and the World Breach Map cities, as in the server seed (prisma/seed.ts SERVICE_MISSIONS, CITIES)
  var ORDER = ['INT-01', 'REC-01', 'WEB-01', 'INFO-01', 'DOM-01', 'SUB-01', 'END-01', 'DIR-01', 'IMG-01',
    'XSS-01', 'DXSS-01', 'SXSS-01', 'PATH-01', 'PATH-02', 'PATH-03', 'PATH-04', 'PATH-05', 'AC-01', 'AC-02', 'AC-03', 'AC-04', 'AC-05', 'BIZ-01', 'BIZ-02', 'BIZ-03', 'BIZ-05', 'AUTH-02', 'AUTH-03', 'AUTH-04', 'AUTH-05', 'BIZ-06', 'SQLI-01', 'SQLI-02', 'SQLI-03', 'SQLI-04', 'SQLI-05', 'SOC-01'];
  var CITIES = ['Tokyo', 'Paris', 'New York', 'London', 'Dubai', 'New Delhi', 'Singapore', 'Sydney', 'Rio de Janeiro', 'Cairo', 'Berlin', 'Toronto', 'Seoul', 'Mumbai', 'Cape Town'];
  var CRISIS = ['a city-wide blackout', 'a ransomware siege', 'a data breach', 'a hijacked transit network', 'a poisoned water grid', 'a stolen hospital database', 'a fake-news botnet', 'a frozen payment system', 'a hacked airport'];

  function cityFor(code) { var i = ORDER.indexOf(code); return i < 0 ? null : { name: CITIES[i % CITIES.length], crisis: CRISIS[i % CRISIS.length] }; }
  /** demo mode: the lab that must be cleared before `code`, or null for the first lab */
  function previous(code) { var i = ORDER.indexOf(code); return i > 0 ? ORDER[i - 1] : null; }
  function isLocked(code, cleared) { var p = previous(code); return !!p && (cleared || []).indexOf(p) < 0; }

  function confetti(root) {
    var cols = ['#00F0FF', '#2EFF6A', '#FFB000', '#FF2E7E', '#9D7BFF', '#2E8BFF'];
    for (var i = 0; i < 90; i++) {
      var c = document.createElement('i');
      c.className = 'ul-bit';
      c.style.cssText = 'left:' + Math.random() * 100 + '%;background:' + cols[i % cols.length] + ';animation-delay:' + (Math.random() * 0.9).toFixed(2) + 's;animation-duration:' + (2.2 + Math.random() * 1.8).toFixed(2) + 's;transform:rotate(' + Math.round(Math.random() * 360) + 'deg)';
      root.appendChild(c);
    }
  }

  /**
   * The celebration after a first clear.
   * o: { lab: {code,title}, city: {name}|string, next: {code,title}|null, href(code) → link to a lab }
   */
  function celebrate(o) {
    var old = document.getElementById('unlockFx'); if (old) old.remove();
    var city = o.city && (o.city.name || o.city) || (cityFor(o.lab && o.lab.code) || {}).name || 'the city';
    var crisis = (cityFor(o.lab && o.lab.code) || {}).crisis || 'the crisis';
    var href = o.href || function (c) { return '#/academy/lab/' + encodeURIComponent(c); };
    var ov = document.createElement('div');
    ov.id = 'unlockFx'; ov.className = 'ul-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'ulTitle');
    ov.innerHTML = '<div class="ul-bits" aria-hidden="true"></div><div class="ul-card">' +
      '<video class="ul-orbi" src="assets/characters/orbi-celebrate.webm" autoplay muted playsinline loop aria-hidden="true"></video>' +
      '<span class="ul-eyebrow">MISSION ACCOMPLISHED</span>' +
      '<h2 id="ulTitle">🛡️ ' + esc(city) + ' is safe!</h2>' +
      '<p>You stopped ' + esc(crisis) + ' by clearing <b>' + esc(o.lab ? o.lab.code + ' · ' + o.lab.title : 'the lab') + '</b>.</p>' +
      (o.next ? '<div class="ul-next"><span class="ul-lock">🔓</span><span><small>Next lab unlocked</small><b>' + esc(o.next.code + ' · ' + o.next.title) + '</b></span></div>' : '<div class="ul-next"><span class="ul-lock">🏆</span><span><small>Every lab cleared</small><b>All cities are safe. Well fought, agent.</b></span></div>') +
      '<div class="ul-acts">' + (o.next ? '<a class="btn btn-primary" id="ulGo" href="' + esc(href(o.next.code)) + '">▶ Start next lab</a>' : '') + '<button class="btn" id="ulClose">Back to labs</button></div></div>';
    document.body.appendChild(ov);
    confetti(ov.querySelector('.ul-bits'));
    var close = function () { ov.remove(); document.removeEventListener('keydown', key); };
    var key = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    ov.querySelector('#ulClose').addEventListener('click', function () { close(); if (o.onBack) o.onBack(); else location.hash = '#/academy/missions'; });
    var go = ov.querySelector('#ulGo'); if (go) go.addEventListener('click', close);
    (go || ov.querySelector('#ulClose')).focus();
    return ov;
  }

  var css = document.createElement('style');
  css.textContent = '.ul-ov{position:fixed;inset:0;z-index:300;display:grid;place-items:center;padding:16px;background:radial-gradient(circle at 50% 40%,rgba(46,255,106,.18),rgba(3,6,12,.92) 70%);animation:ulIn .35s ease-out;overflow:hidden}' +
    '.ul-card{position:relative;z-index:2;max-width:460px;width:100%;text-align:center;display:grid;gap:.7rem;justify-items:center;padding:1.6rem 1.4rem;border-radius:18px;background:linear-gradient(160deg,rgba(14,22,38,.97),rgba(6,10,20,.97));border:1px solid rgba(46,255,106,.45);box-shadow:0 0 60px rgba(46,255,106,.25)}' +
    '.ul-orbi{width:150px;height:150px;object-fit:contain}.ul-eyebrow{font:700 .72rem var(--f-mono,monospace);letter-spacing:.2em;color:var(--green,#2EFF6A)}' +
    '.ul-card h2{margin:0;font-size:1.6rem}.ul-card p{margin:0;color:var(--muted,#9fb0c8)}' +
    '.ul-next{display:flex;gap:.7rem;align-items:center;text-align:left;width:100%;padding:.7rem .9rem;border-radius:12px;background:rgba(255,176,0,.1);border:1px solid rgba(255,176,0,.4)}.ul-next small{display:block;color:var(--amber,#FFB000);font-size:.75rem}.ul-lock{font-size:1.6rem;animation:ulPop .8s .4s both}' +
    '.ul-acts{display:flex;gap:.6rem;flex-wrap:wrap;justify-content:center}' +
    '.ul-bits{position:absolute;inset:0;pointer-events:none}.ul-bit{position:absolute;top:-12px;width:8px;height:14px;border-radius:2px;opacity:.9;animation:ulFall linear forwards}' +
    '@keyframes ulFall{to{top:105%;transform:rotate(720deg)}}@keyframes ulIn{from{opacity:0}to{opacity:1}}@keyframes ulPop{0%{transform:scale(.3);opacity:0}70%{transform:scale(1.25)}100%{transform:scale(1);opacity:1}}' +
    '@media (prefers-reduced-motion:reduce){.ul-bit{display:none}.ul-ov,.ul-lock{animation:none}}' +
    '.mission.locked{opacity:.72}.mission.locked .btn[aria-disabled=true]{pointer-events:none;opacity:.6}.ul-lockchip{display:inline-flex;gap:.3rem;align-items:center}';
  document.head.appendChild(css);

  window.YojoUnlock = { ORDER: ORDER, cityFor: cityFor, previous: previous, isLocked: isLocked, celebrate: celebrate };
})();
