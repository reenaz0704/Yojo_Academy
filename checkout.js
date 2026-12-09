/* Yojo secure checkout (checkout.html). One page for both entry points:
     checkout.html?course=<slug>&from=academy|site   pick a course and pay
     checkout.html?order=<id>                        the result of a payment (success, pending, failed, cancelled)
   The page never decides a price or a payment result. It sends a course ID (and an optional promo code); the API
   computes the amount, creates the order, talks to the payment provider and verifies the payment server-to-server.
   Coming back from the provider's page is only a hint to ask the API for the order's real status. */
(function () {
  'use strict';
  var api = window.YojoAPI;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var P = new URLSearchParams(location.search);
  var slug = /^[a-z0-9][a-z0-9-]{1,79}$/.test(P.get('course') || '') ? P.get('course') : '';
  var orderParam = /^[0-9a-f-]{36}$/i.test(P.get('order') || '') ? P.get('order') : '';
  var from = P.get('from') || (function () { try { return sessionStorage.getItem('yojo_checkout_from'); } catch (e) { return null; } })();
  from = from === 'site' ? 'site' : 'academy';
  try { sessionStorage.setItem('yojo_checkout_from', from); } catch (e) {}
  var main = $('#main');
  var S = null; // the checkout summary from the API
  var idemKey = null;
  var ICON = {
    ok: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    bad: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    wait: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    neutral: '<svg class="i" viewBox="0 0 24 24"><path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 0 1 0 10h-2"/></svg>',
    lock: '<svg class="i" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  };
  var METHOD_ICON = { upi: '⚡', card: '💳', netbanking: '🏦', wallet: '👛', emi: '📆', paylater: '🕒' };

  var money = function (paise) {
    var r = paise / 100;
    return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
  };
  var when = function (t) { return t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; };
  var newKey = function () { return (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^\w-]/g, ''); };
  var msgOf = function (e) {
    if (e && e.problem && e.problem.message) return e.problem.message;
    if (e && e.status === 429) return 'Too many attempts from this connection. Wait a little and try again.';
    if (e && e.status) return 'Something went wrong on our side (' + e.status + '). Nothing was charged by this step. Try again.';
    return 'We could not reach the server. Check your connection and try again. Nothing was charged.';
  };
  var courseHref = function (s) {
    s = s || slug;
    return from === 'site' ? 'index.html#course/' + encodeURIComponent(s) : 'academy.html#/courses/' + encodeURIComponent(s);
  };
  var setBack = function (s, label) {
    var a = $('#backLink');
    a.href = s ? courseHref(s) : from === 'site' ? 'index.html#courses' : 'academy.html#/courses';
    $('span', a).textContent = label || 'Back to course';
  };
  var support = function () {
    var em = S && S.checkout && S.checkout.supportEmail;
    return em ? 'Questions about a payment? Write to <a href="mailto:' + esc(em) + '">' + esc(em) + '</a> with your order number.'
      : 'Questions about a payment? <a href="index.html#contact">Talk to a counsellor</a> and mention your order number.';
  };
  var fail = function (html) { main.innerHTML = '<div class="result bad"><div class="icon">' + ICON.bad + '</div><h1>Checkout is not available</h1><p class="lead">' + html + '</p><div class="acts"><a class="btn" href="' + (slug ? courseHref() : 'index.html#courses') + '">Back to courses</a></div></div>'; };

  if (!api) return fail('The page could not load its scripts. Refresh to try again.');
  if (!slug && !orderParam) return fail('No course was chosen. Pick a course and press <b>Buy Now</b>.');

  api.available().then(function (ok) {
    if (!ok) return fail('We cannot reach the Yojo server right now, so no payment can be started. Nothing was charged. Try again in a minute.');
    return api.init().then(function () { return orderParam ? resultFlow(orderParam) : checkoutFlow(); });
  }).catch(function (e) { fail(esc(msgOf(e))); });

  /* ================= checkout ================= */
  function checkoutFlow() {
    return api.get('/checkout/courses/' + slug).then(function (s) {
      S = s; setBack(slug); document.title = 'Checkout: ' + s.course.title + ' | Yojo Cyber Academy';
      if (s.student) return renderCheckout();
      // Not signed in as a student: find out why, so the message is right.
      return api.get('/me').then(function (me) { S.signedInAs = me.role; renderCheckout(); }, function () { renderCheckout(); });
    }, function (e) { fail(e && e.status === 404 ? 'This course is not available. It may have been unpublished.' : esc(msgOf(e))); });
  }

  function loginHref() {
    var next = 'checkout.html?course=' + encodeURIComponent(slug) + '&from=' + from;
    try { sessionStorage.setItem('yojo_checkout_next', next); } catch (e) {}
    return 'login.html?next=' + encodeURIComponent(next);
  }

  function renderCheckout() {
    var c = S.course, q = S.quote, cfg = S.checkout, o = S.order, a = S.access;
    var meta = [c.category, c.level, c.duration, (c.format || []).join(' · ')].filter(Boolean);
    var blocked = statusBlock();
    main.innerHTML =
      (cfg.testMode ? '<div class="test-banner" role="note"><b>Test mode.</b> This checkout uses a test payment gateway. No real money moves and nothing you see here is a real charge.</div>' : '') +
      '<div class="title"><div><span class="eyebrow">Checkout</span><h1>Complete your enrolment</h1></div><p class="note">' + ICON.lock + ' Prices are calculated on our server.</p></div>' +
      '<div class="layout"><div>' +
        // B. course
        '<section class="card" aria-labelledby="hB"><h2 id="hB"><span class="n">1</span>Selected course</h2><div class="course">' +
          '<div class="thumb">' + (c.imageUrl ? '<img src="' + esc(c.imageUrl) + '" alt="">' : '<span>' + esc(((c.title || '').match(/[A-Za-z0-9]/) || ['?'])[0]) + '</span>') + '</div>' +
          '<div><span class="chip gold">' + esc(c.category) + '</span><h3>' + esc(c.title) + '</h3><p class="note">' + esc(c.summary || 'Course details are being prepared.') + '</p>' +
          '<div class="chips">' + meta.slice(1).map(function (m) { return '<span class="chip">' + esc(m) + '</span>'; }).join('') + (c.certificate ? '<span class="chip">Certificate</span>' : '') + (c.trainer ? '<span class="chip">Trainer: ' + esc(c.trainer) + '</span>' : '') + '</div>' +
          (q ? '<div class="price-line">' + (q.discountPaise ? '<s>' + money(q.listPricePaise) + '</s>' : '') + '<b>' + money(q.listPricePaise - q.discountPaise) + '</b>' + (q.discountPaise ? '<span class="chip g">' + esc(q.promoCode) + ' applied</span>' : '') + '</div>' : '') +
          '</div></div>' +
          '<div class="access">' + accessText() + '</div></section>' +
        // C. student
        '<section class="card" aria-labelledby="hC"><h2 id="hC"><span class="n">2</span>Your details</h2>' + studentBlock() + '</section>' +
        // E. methods
        '<section class="card" aria-labelledby="hE"><h2 id="hE"><span class="n">3</span>Payment methods</h2>' + methodsBlock(cfg) + '</section>' +
      '</div><div class="sticky">' +
        // D + F. order summary and action
        '<section class="card" aria-labelledby="hD"><h2 id="hD"><span class="n">4</span>Order summary</h2>' + (q ? summaryTable(q) : '<p class="note">No price is published for this course.</p>') +
          (q && S.student && !blocked ? '<form class="promo" id="promoF" novalidate><label class="sr" for="promo" style="position:absolute;left:-9999px">Promo code</label><input id="promo" maxlength="20" placeholder="Promo code (optional)" autocomplete="off" value="' + esc(q.promoCode || '') + '"><button class="btn btn-sm" type="submit">Apply</button></form><p class="err" id="promoErr" role="alert"></p>' : '') +
          '<div style="margin-top:1rem">' + (blocked || actionBlock()) + '</div>' +
          '<p class="fine">' + ICON.lock + '<span>You pay on the payment provider\'s secure page. Yojo never sees or stores card numbers, CVV, UPI PIN or bank passwords. ' + (cfg.approval === 'manual' ? 'After the payment is verified an admin approves your access and adds you to a batch.' : 'After the payment is verified your access is activated and an admin adds you to a batch.') + '</span></p>' +
        '</section></div></div>';
    var pf = $('#promoF'); if (pf) pf.addEventListener('submit', applyPromo);
    var pb = $('#payBtn'); if (pb) pb.addEventListener('click', proceed);
  }

  function accessText() {
    var c = S.course, a = S.access;
    if (a && a.state === 'enrolled') return 'You are enrolled in this course. Every lesson is open to you.';
    return 'Buying unlocks <b>this course only</b>. Full lessons, labs and assessments open once ' + (S.checkout.approval === 'manual' ? 'an admin approves your verified payment and ' : '') + 'you are added to a batch that runs it.';
  }

  function studentBlock() {
    var st = S.student;
    if (st) return '<dl class="kv"><dt>Name</dt><dd>' + esc(st.name || '–') + '</dd><dt>Email</dt><dd>' + esc(st.email) + '</dd><dt>Phone</dt><dd>' + (st.phone ? esc(st.phone) : '<span class="note">Not added</span>') + '</dd></dl>' +
      '<p class="note" style="margin-top:.7rem">These come from your Yojo account. The receipt and payment emails go to this address. To change them, update your profile in the Student Academy.</p>';
    if (S.signedInAs && S.signedInAs !== 'student') return '<p>You are signed in with a <b>' + esc(S.signedInAs) + '</b> account. Courses are bought with a student account.</p><p class="note" style="margin-top:.5rem">Sign out of the staff console, then sign in as a student.</p>';
    return '<div class="signin"><p>Sign in or create a free student account to buy this course. Your selection is kept: you come straight back here.</p><div style="display:flex;flex-wrap:wrap;gap:.6rem"><a class="btn btn-gold" href="' + esc(loginHref()) + '">Sign in to continue</a><a class="btn" href="' + esc(loginHref()) + '&mode=signup">Create an account</a></div></div>';
  }

  function methodsBlock(cfg) {
    if (!cfg.enabled) return '<p class="note">Online payment is not switched on yet.</p>';
    if (!cfg.methods.length) return '<p class="note">The payment provider shows the methods available to you on its secure page.</p>';
    return '<ul class="methods">' + cfg.methods.map(function (m) { return '<li class="chip" style="padding:.4rem .8rem;font-size:.86rem;color:var(--text)"><span aria-hidden="true">' + (METHOD_ICON[m.id] || '•') + '</span>' + esc(m.label) + '</li>'; }).join('') + '</ul><p class="note" style="margin-top:.7rem">You choose the method on the ' + (cfg.provider === 'razorpay' ? 'Razorpay' : 'payment provider\'s') + ' page.</p>';
  }

  function summaryTable(q) {
    var rows = [['Course price', money(q.listPricePaise)]];
    if (q.discountPaise) rows.push(['Discount (' + esc(q.promoCode) + ')', '− ' + money(q.discountPaise)]);
    if (q.taxRateBp) rows.push([esc(q.taxLabel) + ' ' + (q.taxRateBp / 100) + '%' + (q.taxInclusive ? ' (included)' : ''), money(q.taxPaise)]);
    return '<table class="sum"><tbody>' + rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join('') +
      '<tr class="total"><td>Total payable</td><td>' + money(q.totalPaise) + '</td></tr></tbody></table>' +
      (!q.taxRateBp ? '<p class="note" style="margin-top:.4rem">No tax is added to this price.</p>' : '');
  }

  /** Reasons the pay button must not show (already bought, verifying, not for sale, not signed in). */
  function statusBlock() {
    var o = S.order, a = S.access, cfg = S.checkout;
    if (!S.purchasable) return '<p class="note">' + (S.blockedReason === 'FREE_COURSE' ? 'This course is free: no payment is needed.' : 'The price for this course is not published yet, so it cannot be paid online today.' + (S.student ? ' Your account is ready: come back to this page once the price is live.' : '')) + '</p><a class="btn btn-block" style="margin-top:.6rem" href="' + courseHref() + '">' + (S.blockedReason === 'FREE_COURSE' ? 'Open the course' : 'Back to the course') + '</a>';
    if (!cfg.enabled) return '<p class="note">Online payment is not switched on yet.</p><a class="btn btn-block" style="margin-top:.6rem" href="' + courseHref() + '">Back to the course</a>';
    if (!S.student) return '<a class="btn btn-gold btn-block" href="' + esc(loginHref()) + '">Sign in to continue</a>';
    if (a && a.state === 'enrolled') return '<a class="btn btn-gold btn-block" href="academy.html#/courses/' + encodeURIComponent(slug) + '">Continue learning</a>';
    if (o && ['paid', 'refund_pending', 'partially_refunded'].indexOf(o.status) >= 0 && o.approval !== 'rejected')
      return '<p class="note">You already bought this course (' + esc(o.code) + ').</p><a class="btn btn-gold btn-block" style="margin-top:.6rem" href="checkout.html?order=' + o.id + '&from=' + from + '">View order status</a>';
    if (o && o.status === 'processing') return '<p class="note">A payment for this course is being verified (' + esc(o.code) + '). Do not pay again.</p><a class="btn btn-gold btn-block" style="margin-top:.6rem" href="checkout.html?order=' + o.id + '&from=' + from + '">Check payment status</a>';
    if (a && a.paidAccess && a.pendingReason !== 'payment') return '<p class="note">Your plan already includes paid access to this course. An admin adds you to a batch that runs it.</p>';
    return '';
  }

  function actionBlock() {
    var o = S.order, cont = o && ['created', 'pending', 'failed'].indexOf(o.status) >= 0;
    return '<button class="btn btn-gold btn-block" id="payBtn" type="button">' + ICON.lock + '<span>Proceed to Secure Payment</span></button>' +
      (cont ? '<p class="note" style="margin-top:.5rem">You have an unfinished order (' + esc(o.code) + '). Paying continues that order; you will not be charged twice.</p>' : '') +
      '<p class="err" id="payErr" role="alert"></p>';
  }

  function applyPromo(e) {
    e.preventDefault();
    var code = $('#promo').value.trim().toUpperCase(), er = $('#promoErr');
    er.textContent = '';
    api.post('/checkout/quote', code ? { courseId: S.course.id, promoCode: code } : { courseId: S.course.id }).then(function (q) {
      S.quote = q; idemKey = null; renderCheckout();
    }, function (x) { er.textContent = msgOf(x); });
  }

  function busy(on, label) {
    var b = $('#payBtn'); if (!b) return;
    b.disabled = on;
    b.innerHTML = on ? '<span class="spin" aria-hidden="true"></span><span>' + esc(label || 'Preparing your secure payment…') + '</span>' : ICON.lock + '<span>Proceed to Secure Payment</span>';
  }

  function proceed() {
    var er = $('#payErr'); er.textContent = '';
    busy(true);
    // One key per checkout attempt: a double click or a retried request returns the same order, never a second one.
    idemKey = idemKey || newKey();
    var body = { courseId: S.course.id, source: from };
    if (S.quote && S.quote.promoCode) body.promoCode = S.quote.promoCode;
    api.post('/checkout/orders', body, { 'Idempotency-Key': idemKey }).then(function (order) {
      if (['paid', 'processing'].indexOf(order.status) >= 0) { location.replace('checkout.html?order=' + order.id + '&from=' + from); return; }
      busy(true, 'Opening the secure payment page…');
      return api.post('/payments/' + order.id + '/initiate').then(function (r) { openProvider(r.order, r.checkout); });
    }).catch(function (x) {
      busy(false);
      var d = x && x.problem && x.problem.details;
      if (d && d.orderId) { location.replace('checkout.html?order=' + d.orderId + '&from=' + from); return; }
      er.textContent = msgOf(x);
    });
  }

  /* ================= the provider's payment interface ================= */
  function openProvider(order, co) {
    if (co.kind === 'redirect') {
      // Only the API's own gateway path is accepted (the server built it; nothing from the URL bar).
      if (!/^\/payments\/[\w-]+\/?[\w-]*\?t=[\w-]+$/.test(co.url)) throw new Error('Unexpected payment address.');
      location.assign(api.base + co.url);
      return;
    }
    if (co.kind === 'razorpay') {
      return loadScript('https://checkout.razorpay.com/v1/checkout.js').then(function () {
        var rzp = new window.Razorpay({
          key: co.keyId, order_id: co.orderId, amount: co.amount, currency: co.currency, name: co.name, description: co.description,
          image: new URL('assets/brand/yojo-logo.jpg', location.href).href, prefill: co.prefill, notes: co.notes, theme: { color: '#FFB000' },
          handler: function (resp) { finish(order.id, resp); },
          modal: { ondismiss: function () { location.replace('checkout.html?order=' + order.id + '&from=' + from + '&cancelled=1'); }, confirm_close: true },
        });
        rzp.open();
        busy(false);
      }, function () { busy(false); $('#payErr').textContent = 'The payment window could not load. Check your connection or ad blocker and try again. Nothing was charged.'; });
    }
  }
  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (window.Razorpay) return res();
      var s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  /** The provider says the browser finished. The API checks the signature and asks the provider itself. */
  function finish(orderId, fields) {
    main.innerHTML = '<div class="result wait"><div class="icon">' + ICON.wait + '</div><h1>Confirming your payment…</h1><p class="lead">We are checking the payment with the provider. Please do not close this page or pay again.</p></div>';
    api.post('/payments/' + orderId + '/callback', fields).catch(function () {}).then(function () { location.replace('checkout.html?order=' + orderId + '&from=' + from); });
  }

  /* ================= result ================= */
  function resultFlow(id) {
    var tgwPay = P.get('tgw_payment_id'), tgwSig = P.get('tgw_signature'), cancelled = P.get('cancelled') === '1';
    // Remove the gateway's fields from the address bar (they are one-time hints, not something to bookmark).
    try { history.replaceState(null, '', 'checkout.html?order=' + id + '&from=' + from); } catch (e) {}
    var pre = tgwPay && tgwSig ? api.post('/payments/' + id + '/callback', { payment_id: tgwPay, signature: tgwSig }).catch(function () {}) : Promise.resolve();
    return Promise.all([pre, api.get('/checkout/config').then(function (c) { S = { checkout: c }; }, function () { S = { checkout: {} }; })]).then(function () { return load(id, cancelled, 0); });
  }

  /** The bank holds a payment that the provider has not confirmed yet (not: a failed attempt on an open order). */
  var verifying = function (o, cancelled) { return o.status === 'processing' || (o.status === 'pending' && !cancelled && !!o.payment && o.payment.status === 'authorized'); };
  var pollTimer = null;
  function load(id, cancelled, n) {
    clearTimeout(pollTimer);
    return api.get('/checkout/orders/' + id + '?refresh=1').then(function (o) {
      setBack(o.course.slug, from === 'site' ? 'Back to course' : 'Back to course');
      document.title = o.code + ' | Yojo Cyber Academy';
      render(o, cancelled);
      // Pending and processing settle on their own (webhook or reconciliation): keep checking for a few minutes.
      if (verifying(o, cancelled) && n < 45)
        pollTimer = setTimeout(function () { load(id, false, n + 1); }, n < 10 ? 3000 : 8000);
    }, function (e) {
      if (e && e.status === 401) { location.replace('login.html?next=' + encodeURIComponent('checkout.html?order=' + id + '&from=' + from)); return; }
      fail(e && e.status === 404 ? 'We could not find this order in your account. Sign in with the account that placed it.' : esc(msgOf(e)));
    });
  }

  function details(o, extra) {
    var rows = [['Course', esc(o.course.title)], ['Order ID', '<span class="mono">' + esc(o.code) + '</span>']];
    if (o.payment && o.payment.reference && ['captured', 'refunded', 'partially_refunded', 'authorized', 'failed'].indexOf(o.payment.status) >= 0) rows.push(['Transaction reference', '<span class="mono">' + esc(o.payment.reference) + '</span>']);
    rows.push([o.paidAt ? 'Amount paid' : 'Amount', '<b>' + money(o.totalPaise) + '</b>' + (o.discountPaise ? ' <span class="note">(' + esc(o.promoCode) + ': −' + money(o.discountPaise) + ')</span>' : '')]);
    if (o.paidAt) rows.push(['Payment date', esc(when(o.paidAt))]);
    if (o.payment && o.payment.method) rows.push(['Method', esc({ upi: 'UPI', card: 'Card', netbanking: 'Net banking', wallet: 'Wallet' }[o.payment.method] || o.payment.method)]);
    if (o.receiptNumber) rows.push(['Receipt', '<span class="mono">' + esc(o.receiptNumber) + '</span>']);
    return '<section class="card"><dl class="kv">' + rows.concat(extra || []).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl></section>';
  }
  function accessRow(o) {
    if (o.access.state === 'enrolled') return ['Course access', '<span class="chip g">Open: you are in a batch</span>'];
    if (o.approval === 'awaiting_approval') return ['Course access', '<span class="chip gold">Waiting for admin approval</span>'];
    if (o.approval === 'approved') return ['Course access', '<span class="chip gold">Approved · waiting for batch assignment</span>'];
    if (o.approval === 'rejected') return ['Course access', '<span class="chip r">Not approved</span>'];
    return ['Course access', '<span class="chip">Not active</span>'];
  }
  function emailRow(o) {
    var t = { sent: 'Sent to your registered email.', queued: 'Queued: it is sent within a couple of minutes.', dev_mailbox: 'Written to the local development mailbox (no email provider is connected yet).', not_configured: 'Not sent: email delivery is not set up yet. This page is your confirmation.' }[o.email];
    return t ? ['Confirmation email', '<span class="note">' + esc(t) + '</span>'] : null;
  }

  function render(o, cancelled) {
    var testNote = o.testMode ? '<div class="test-banner" role="note" style="text-align:left"><b>Test payment.</b> This order used a test gateway: no real money moved.</div>' : '';
    var academy = 'academy.html#/courses/' + encodeURIComponent(o.course.slug);
    var head = function (kind, title, lead) { return testNote + '<div class="result ' + kind + '"><div class="icon">' + ICON[kind] + '</div><h1>' + title + '</h1><p class="lead">' + lead + '</p>'; };
    var html;
    if (o.status === 'paid' || o.status === 'partially_refunded' || (o.status === 'refund_pending' && o.approval !== 'rejected')) {
      try { if (sessionStorage.getItem('yojo_intro_deferred') === '1') sessionStorage.setItem('yojo_intro_after_pay', '1'); } catch (e) {} // Orbi greets them back in the Academy
      var next = o.access.state === 'enrolled' ? 'Your course is open. Every lesson, lab and assessment in your batch is available now.'
        : o.approval === 'awaiting_approval' ? '<b>What happens next:</b> an admin checks your verified payment and approves your access (usually within a working day). Then an admin adds you to a batch that runs this course; the lessons open at that point. You get a notification at each step.'
        : '<b>What happens next:</b> your access is approved. An admin adds you to a batch that runs this course; the lessons open at that point and you get a notification.';
      var er = emailRow(o);
      html = head('ok', 'Payment successful', 'Thank you. Your payment for <b>' + esc(o.course.title) + '</b> is verified with the payment provider.') +
        details(o, [accessRow(o)].concat(er ? [er] : [])) + '<div class="next">' + next + '</div>' +
        '<div class="acts"><a class="btn btn-gold" href="' + (o.access.state === 'enrolled' ? academy : 'academy.html#/courses/purchases') + '">Continue to Academy</a><button class="btn" id="rcBtn" type="button">Download receipt</button></div>' +
        '<p class="note" style="margin-top:1rem">' + support() + '</p></div>';
    } else if (verifying(o, cancelled)) {
      html = head('wait', 'Payment processing', 'Your bank or UPI app has the payment and we are waiting for the provider\'s confirmation. This usually takes under a minute.') +
        details(o) + '<div class="next"><b>Please do not pay again.</b> If money left your account it is matched to order <span class="mono">' + esc(o.code) + '</span> automatically. If the payment does not complete, the bank returns it.</div>' +
        '<div class="acts"><button class="btn btn-gold" id="refBtn" type="button">Check status</button><a class="btn" href="academy.html#/courses/purchases">My purchases</a></div><p class="note" style="margin-top:1rem">This page checks again on its own. ' + support() + '</p></div>';
    } else if (o.status === 'failed') {
      html = head('bad', 'Payment failed', esc(o.failureReason || 'The payment did not go through.') + ' No money was taken for this attempt; if it was, the bank returns it.') +
        details(o) + '<div class="acts"><button class="btn btn-gold" id="retryBtn" type="button">Retry payment</button><a class="btn" href="' + esc(courseHref(o.course.slug)) + '">Return to course</a></div>' +
        '<p class="err" id="payErr" role="alert"></p><p class="note" style="margin-top:1rem">Retrying uses the same order, so you are never charged twice. ' + support() + '</p></div>';
    } else if (cancelled && ['pending', 'created'].indexOf(o.status) >= 0) {
      html = head('neutral', 'Payment cancelled', 'You closed the payment page before paying. Nothing was charged. Your order is kept, so you can pick up where you left off.') +
        details(o) + '<div class="acts"><button class="btn btn-gold" id="retryBtn" type="button">Try again</button><a class="btn" href="' + esc(courseHref(o.course.slug)) + '">Return to course</a><button class="btn" id="cancelBtn" type="button">Cancel this order</button></div><p class="err" id="payErr" role="alert"></p></div>';
    } else if (o.status === 'pending' || o.status === 'created') {
      html = head('neutral', 'Payment not completed', 'This order is waiting for payment. Nothing has been charged yet.') +
        details(o) + '<div class="acts"><button class="btn btn-gold" id="retryBtn" type="button">Continue to payment</button><a class="btn" href="' + esc(courseHref(o.course.slug)) + '">Return to course</a></div><p class="err" id="payErr" role="alert"></p></div>';
    } else if (o.status === 'cancelled' || o.status === 'expired') {
      html = head('neutral', o.status === 'expired' ? 'Order expired' : 'Order cancelled', (o.status === 'expired' ? 'This order was not paid in time.' : 'This order was cancelled.') + ' Nothing was charged. Start a new checkout to buy the course.') +
        details(o) + '<div class="acts"><a class="btn btn-gold" href="checkout.html?course=' + encodeURIComponent(o.course.slug) + '&from=' + from + '">Start again</a><a class="btn" href="' + esc(courseHref(o.course.slug)) + '">Return to course</a></div></div>';
    } else {
      var rej = o.approval === 'rejected';
      html = head('neutral', o.status === 'refunded' ? 'Refunded' : 'Refund in progress', (rej ? 'This payment was not approved, so it is being returned in full. ' : '') + (o.status === 'refunded' ? 'The money was returned to your original payment method. Banks can take 5 to 7 working days to show it.' : 'A refund has been started to your original payment method.')) +
        details(o) + '<div class="acts"><a class="btn" href="academy.html#/courses/purchases">My purchases</a><a class="btn" href="' + esc(courseHref(o.course.slug)) + '">Return to course</a></div><p class="note" style="margin-top:1rem">' + support() + '</p></div>';
    }
    main.innerHTML = html;
    // Each handler gets its own button (one shared variable would end up null after the last lookup).
    var on = function (sel, fn) { var el = $(sel); if (el) el.addEventListener('click', function () { fn(el); }); };
    on('#rcBtn', function (el) { receipt(o.id, el); });
    on('#refBtn', function (el) { el.disabled = true; load(o.id, false, 0); });
    on('#retryBtn', function (el) {
      el.disabled = true; $('#payErr').textContent = '';
      api.post('/payments/' + o.id + '/initiate').then(function (r) { openProvider(r.order, r.checkout); }, function (x) {
        el.disabled = false;
        if (x && x.problem && /ORDER_(EXPIRED|CLOSED|REPLACED)/.test(x.problem.code)) { location.replace('checkout.html?course=' + encodeURIComponent(o.course.slug) + '&from=' + from); return; }
        $('#payErr').textContent = msgOf(x);
      });
    });
    on('#cancelBtn', function (el) {
      el.disabled = true;
      api.post('/payments/' + o.id + '/cancel').then(function (x) { render(x, false); }, function (x) { el.disabled = false; $('#payErr').textContent = msgOf(x); });
    });
  }
  /* ================= receipt (printable; a PDF needs the PDF service, OI-45) ================= */
  function receipt(id, btn) {
    btn.disabled = true;
    api.get('/student/purchases/' + id + '/receipt').then(function (r) {
      var rows = [['Course price', money(r.listPricePaise)]];
      if (r.discountPaise) rows.push(['Discount (' + esc(r.promoCode) + ')', '−' + money(r.discountPaise)]);
      if (r.taxRateBp) rows.push([esc(r.taxLabel) + ' ' + r.taxRateBp / 100 + '%' + (r.taxInclusive ? ' (included)' : ''), money(r.taxPaise)]);
      rows.push(['<b>Total paid</b>', '<b>' + money(r.totalPaise) + '</b>']);
      $('#receipt').innerHTML = '<h2 style="margin:0 0 4px">' + esc(r.issuer.name) + '</h2>' + (r.issuer.address ? '<div>' + esc(r.issuer.address) + '</div>' : '') + (r.issuer.gstin ? '<div>GSTIN: ' + esc(r.issuer.gstin) + '</div>' : '') +
        '<h3 style="margin:16px 0 8px">Payment receipt ' + esc(r.receiptNumber) + '</h3>' + (r.testMode ? '<p><b>TEST PAYMENT: no real money was charged.</b></p>' : '') +
        '<p>Billed to: ' + esc(r.student.name) + ' (' + esc(r.student.email) + ', ' + esc(r.student.code) + ')<br>Order: ' + esc(r.order) + '<br>Paid on: ' + esc(when(r.paidAt)) + (r.payment ? '<br>Transaction reference: ' + esc(r.payment.reference) + (r.payment.method ? ' (' + esc(r.payment.method) + ')' : '') : '') + '</p>' +
        '<table><thead><tr><th>' + esc(r.course.title) + ' (' + esc(r.course.code) + ')</th><th>Amount (' + esc(r.currency) + ')</th></tr></thead><tbody>' + rows.map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + x[1] + '</td></tr>'; }).join('') + '</tbody></table>' +
        (r.refunds.length ? '<p>Refunds: ' + r.refunds.map(function (f) { return esc(f.code) + ' ' + money(f.amountPaise); }).join(', ') + '</p>' : '') +
        '<p style="margin-top:16px;font-size:11px">' + (r.kind === 'payment_receipt' ? 'This is a payment receipt, not a GST tax invoice.' : '') + ' Generated by Yojo Cyber Academy from the verified payment record.</p>';
      window.print();
    }, function (x) { alert(msgOf(x)); }).then(function () { btn.disabled = false; });
  }
})();
