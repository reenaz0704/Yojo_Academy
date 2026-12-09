import type { ProviderPayment } from './provider.port';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const inr = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * The hosted page of the local test gateway: stands in for the real payment provider's window (owner, 13 Nov:
 * a checkout layout with UPI, Cards and Net Banking; the card form follows the owner's reference design).
 *
 * Nothing typed here is a real payment detail and nothing typed is sent anywhere: the card, UPI and bank fields
 * only drive the demo. The page posts just the chosen method and the simulated outcome, exactly as before.
 * Test card 4242 4242 4242 4242 succeeds, 4000 0000 0000 0002 is declined; UPI ID "fail@yojo" is declined.
 * A real gateway hosts its own card form in production; this page is refused outside local development.
 */
export function testGatewayPage(o: {
  providerOrderId: string;
  token: string;
  reference: string;
  amountPaise: number;
  currency: string;
  payments: ProviderPayment[];
  notes?: Record<string, string>;
}): string {
  const n = o.notes ?? {};
  const num = (k: string) => (/^\d+$/.test(n[k] ?? '') ? Number(n[k]) : 0);
  const list = num('listPaise') || o.amountPaise;
  const discount = num('discountPaise');
  const tax = num('taxPaise');
  const taxRate = /^\d+$/.test(n.taxRateBp ?? '') ? Number(n.taxRateBp) / 100 : null;
  const inclusive = n.taxInclusive === '1';
  const title = n.title || 'Yojo Cyber Academy course';
  const total = inr(o.amountPaise);
  const captured = o.payments.some((p) => p.status === 'captured' || p.status === 'refunded');
  const authorised = o.payments.some((p) => p.status === 'authorized');

  const summary = `
  <aside class="sum">
    <h2>Order summary</h2>
    <div class="line"><span>Original price</span><span>${inr(list)}</span></div>
    ${discount ? `<div class="line"><span>Discount${list ? ` (${Math.round((100 * discount) / list)}% off)` : ''}</span><span class="neg">−${inr(discount)}</span></div>` : ''}
    <div class="rule"></div>
    <div class="line strong"><span>Subtotal</span><span>${inr(list - discount)}</span></div>
    ${tax ? `<div class="line"><span>${inclusive ? 'Includes ' : ''}GST${taxRate != null ? ` (${taxRate}%)` : ''}</span><span>${inclusive ? '' : '+'}${inr(tax)}</span></div>` : ''}
    <div class="rule"></div>
    <div class="line total"><span>Total <small>(1 course)</small></span><span>${total}</span></div>
    <div class="item"><div class="thumb" aria-hidden="true">🛡️</div><div><b>${esc(title)}</b><small>Order ${esc(o.reference)}</small></div></div>
    <p class="terms">By completing your purchase you agree to the Yojo Cyber Academy Terms of Use and Refund Policy.</p>
    <ul class="trust"><li>🔒 Secure, encrypted payment</li><li>🧾 GST invoice by email after payment</li><li>🎓 Course access after verification</li></ul>
  </aside>`;

  const body = captured
    ? `<section class="done"><h1>This order is already paid</h1><p>Go back to the checkout page to see your receipt.</p></section>`
    : `
  <section class="pay">
    <h1>Checkout</h1>
    ${authorised ? '<p class="note warnbox">A payment on this order is authorised but not captured yet. Choose a method to finish it.</p>' : ''}
    <div class="sechead"><h2>Payment method</h2><span class="lock">🔒 Secure and encrypted</span></div>

    <div class="methods" role="radiogroup" aria-label="Payment method">

      <!-- UPI -->
      <div class="m open" data-m="upi">
        <button type="button" class="mh" role="radio" aria-checked="true"><i class="dot"></i><span class="logo upi">UPI</span><b>UPI</b><small>Google Pay, PhonePe, Paytm, BHIM</small></button>
        <div class="mb">
          <div class="upiwrap">
            <div class="qrbox">
              <div class="qr" id="qr" aria-label="Demo UPI QR code"></div>
              <p class="mu">Scan with any UPI app</p>
              <p class="timer">Expires in <b id="qrt">05:00</b></p>
            </div>
            <div class="or"><span>or</span></div>
            <div class="upiid">
              <label for="vpa">Pay with your UPI ID</label>
              <div class="in"><span>@</span><input id="vpa" placeholder="yourname@okbank" autocomplete="off" spellcheck="false"></div>
              <p class="mu">A payment request goes to your UPI app. Approve it there with your UPI PIN.</p>
              <div class="apps"><span>GPay</span><span>PhonePe</span><span>Paytm</span><span>BHIM</span></div>
            </div>
          </div>
          <button type="button" class="btn go" data-pay="upi">Verify and pay ${total} →</button>
          <p class="hint">Demo: any UPI ID works · <code>fail@yojo</code> is declined</p>
        </div>
      </div>

      <!-- Cards (owner's reference design) -->
      <div class="m" data-m="card">
        <button type="button" class="mh" role="radio" aria-checked="false"><i class="dot"></i><span class="logo cardi">▭</span><b>Cards</b><span class="brands"><em>VISA</em><em>MC</em><em>RuPay</em><em>AMEX</em></span></button>
        <div class="mb">
          <div class="cardpay">
            <div class="cardstage">
              <div class="slot"><div class="glow" id="glow"></div>
                <div class="ccard" id="ccard">
                  <div class="face front">
                    <div class="chip"></div><div class="brand" id="cBrand">VISA</div>
                    <div class="cnum" id="cNum">•••• •••• •••• ••••</div>
                    <div class="crow"><div><small>Card holder</small><span id="cName">YOUR NAME</span></div><div><small>Expires</small><span id="cExp">MM/YY</span></div></div>
                  </div>
                  <div class="face back">
                    <div class="stripe"></div>
                    <div class="sig"><div class="lines"></div><div class="cvcv" id="cCvc">•••</div></div>
                    <p class="fine">This card is issued for test purposes only. Not valid for real transactions.</p>
                    <div class="brand b2" id="cBrand2">VISA</div>
                  </div>
                </div>
              </div>
              <div class="ordercard">
                <small>YOUR ORDER</small>
                <div class="ol"><span>${esc(title)}</span><span>${inr(list - discount)}</span></div>
                <div class="ol"><span>Course access</span><span class="g">Included</span></div>
                ${tax ? `<div class="ol"><span>GST</span><span>${inr(tax)}</span></div>` : ''}
                <div class="ol tot"><span>Total due today</span><span>${total}</span></div>
              </div>
            </div>
            <div class="cardform">
              <h3>Payment details</h3><p class="mu">Enter your card to complete the transaction.</p>
              <label for="chn">Cardholder name</label>
              <div class="in"><span>👤</span><input id="chn" autocomplete="off" placeholder="Name on card"></div>
              <label for="ccn">Card number</label>
              <div class="in"><span>▭</span><input id="ccn" inputmode="numeric" autocomplete="off" placeholder="1234 1234 1234 1234" maxlength="19"><em id="ccb">VISA</em></div>
              <div class="two">
                <div><label for="cex">Expiry date</label><div class="in"><span>📅</span><input id="cex" inputmode="numeric" autocomplete="off" placeholder="MM / YY" maxlength="7"></div></div>
                <div><label for="ccv">CVC <small>back of card</small></label><div class="in"><span>🔒</span><input id="ccv" inputmode="numeric" autocomplete="off" placeholder="123" maxlength="4"></div></div>
              </div>
              <label class="save"><input type="checkbox" id="csv"><span><b>Save this card for next time</b><small>Stored by the payment provider, never by Yojo</small></span></label>
              <button type="button" class="btn go blue" data-pay="card">🔒 Pay ${total} →</button>
              <p class="badges"><span>🛡 PCI-DSS Level 1</span><span>🔒 256-bit TLS</span></p>
              <p class="mu c">Yojo never stores your card number or CVC.</p>
              <div class="tests"><button type="button" data-fill="4242424242424242">4242 4242 4242 4242 approves</button><button type="button" data-fill="4000000000000002">4000 0000 0000 0002 declines</button></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Net banking -->
      <div class="m" data-m="netbanking">
        <button type="button" class="mh" role="radio" aria-checked="false"><i class="dot"></i><span class="logo nb">🏛</span><b>Net Banking</b><small>All major Indian banks</small></button>
        <div class="mb">
          <p class="mu">Popular banks</p>
          <div class="banks" role="radiogroup" aria-label="Bank">
            ${[
              ['SBI', 'State Bank of India', '#1a4f9c'],
              ['HDFC', 'HDFC Bank', '#004c8f'],
              ['ICICI', 'ICICI Bank', '#ae282e'],
              ['AXIS', 'Axis Bank', '#97144d'],
              ['KOTAK', 'Kotak Mahindra', '#ed1c24'],
              ['BOB', 'Bank of Baroda', '#f26522'],
            ]
              .map(
                ([k, name, col]) =>
                  `<button type="button" class="bank" data-bank="${k}" aria-pressed="false"><span style="background:${col}">${k}</span>${name}</button>`,
              )
              .join('')}
          </div>
          <label for="obank">Other banks</label>
          <select id="obank"><option value="">Select your bank</option>${[
            'Canara Bank',
            'Punjab National Bank',
            'Union Bank of India',
            'IndusInd Bank',
            'Yes Bank',
            'IDFC FIRST Bank',
            'Federal Bank',
            'Indian Bank',
          ]
            .map((b) => `<option>${b}</option>`)
            .join('')}</select>
          <p class="mu">You will be taken to your bank's secure login page to approve the payment.</p>
          <button type="button" class="btn go" data-pay="netbanking">Continue to bank →</button>
        </div>
      </div>
    </div>

    <p class="err" id="e" role="alert"></p>
    <div class="foot"><button type="button" class="link" data-o="cancel">✕ Cancel and go back</button></div>

    <details class="dev"><summary>Developer test outcomes</summary>
      <div class="grid">
        <button data-o="success">Pay successfully<small>Captured; signed webhook sent now</small></button>
        <button data-o="success_late">Pay, webhook arrives 15 s late<small>Checkout shows "verifying" until the webhook lands</small></button>
        <button data-o="success_no_webhook">Pay, webhook is lost<small>Only the server-side status check (reconciliation) can verify it</small></button>
        <button data-o="pending">Leave pending<small>Authorised by the bank, not captured yet</small></button>
        <button data-o="fail">Fail the payment<small>The test bank declines it</small></button>
      </div>
    </details>
  </section>`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Secure checkout · Yojo Cyber Academy</title><style>
:root{color-scheme:light;--ink:#14213d;--mu:#5b6478;--line:#e3e7ef;--soft:#f6f8fb;--acc:#1f9d63;--blue:#2f6bd8;--blue2:#1e4fb8}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 "Segoe UI",system-ui,Roboto,sans-serif;background:#fff;color:var(--ink)}
.top{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.9rem 2rem;border-bottom:1px solid var(--line);flex-wrap:wrap}
.brandm{display:flex;align-items:center;gap:.6rem;font-weight:800;letter-spacing:.04em}.brandm i{display:grid;place-items:center;width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,#39d98a,#2f6bd8);color:#fff;font-style:normal}
.brandm span{color:var(--mu);font-weight:600}.testpill{background:#fee2e2;color:#b91c1c;font-size:.72rem;font-weight:700;padding:.2rem .6rem;border-radius:999px;letter-spacing:.05em}
.steps{display:flex;align-items:center;gap:.5rem;font-size:.85rem;color:var(--mu)}.steps b{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--acc);color:#fff;font-size:.7rem;margin-right:.3rem}
.steps .cur{color:var(--ink);font-weight:600}.steps .cur b{background:var(--blue)}.steps hr{width:22px;border:0;border-top:2px solid var(--acc);margin:0}
.wrap{display:grid;grid-template-columns:minmax(0,1fr) 380px;min-height:calc(100vh - 66px)}
.pay{padding:2rem 2.5rem 3rem;max-width:1000px;width:100%;justify-self:end}.sum{background:var(--soft);padding:2.4rem 2.6rem;border-left:1px solid var(--line)}
h1{font-size:1.7rem;margin:0 0 1.2rem}h2{font-size:1.15rem;margin:0}.sechead{display:flex;justify-content:space-between;align-items:center;margin:0 0 .7rem}.lock{color:var(--mu);font-size:.85rem}
.mu{color:var(--mu);font-size:.85rem;margin:.3rem 0}.c{text-align:center}
.methods{border:1px solid var(--line);border-radius:12px;overflow:hidden}
.m+.m{border-top:1px solid var(--line)}.mh{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:.8rem;width:100%;padding:1rem 1.2rem;cursor:pointer;background:var(--soft)}
.mh:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}.mh small{color:var(--mu);font-size:.8rem}.m.open .mh{background:#fff}
.dot{width:18px;height:18px;border-radius:50%;border:2px solid #9aa4b8;flex:none;position:relative}.m.open .dot{border-color:var(--ink)}.m.open .dot:after{content:"";position:absolute;inset:3px;border-radius:50%;background:var(--ink)}
.logo{display:grid;place-items:center;min-width:46px;height:30px;border:1px solid var(--line);border-radius:6px;background:#fff;font-weight:800;font-size:.8rem}
.logo.upi{color:#097939;font-style:italic}.logo.nb{background:#2f6bd8;color:#fff;border:0}
.brands{margin-left:auto;display:flex;gap:.3rem}.brands em{font-style:normal;font-size:.68rem;font-weight:800;border:1px solid var(--line);border-radius:4px;padding:.15rem .35rem;background:#fff;color:#1a1f71}
.mb{display:none;padding:1.2rem 1.4rem 1.4rem;border-top:1px solid var(--line);background:#fff}.m.open .mb{display:block}
label{display:block;font-size:.72rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--mu);margin:.9rem 0 .35rem}label small{text-transform:none;letter-spacing:0;font-weight:500}
.in{display:flex;align-items:center;gap:.6rem;border:1.5px solid var(--line);border-radius:10px;padding:0 .8rem;background:#fff;transition:border-color .15s,box-shadow .15s}
.in:focus-within{border-color:var(--blue);box-shadow:0 0 0 4px rgba(47,107,216,.12)}.in span{color:#8a93a6}.in input{border:0;outline:0;font:inherit;padding:.75rem 0;flex:1;min-width:0;background:transparent;font-variant-numeric:tabular-nums}
.in em{font-style:italic;font-weight:800;color:#1a1f71;font-size:.85rem}
select{width:100%;padding:.7rem;border:1.5px solid var(--line);border-radius:10px;font:inherit;background:#fff}
.btn{all:unset;box-sizing:border-box;display:block;width:100%;text-align:center;margin-top:1.1rem;padding:.9rem 1rem;border-radius:10px;font-weight:700;cursor:pointer;color:#fff;background:linear-gradient(180deg,#24b06f,#178a55);box-shadow:0 8px 20px rgba(31,157,99,.25)}
.btn.blue{background:linear-gradient(180deg,#3b78e7,#1e4fb8);box-shadow:0 10px 24px rgba(47,107,216,.3)}.btn:focus-visible{outline:3px solid #9cc0ff}.btn[disabled]{opacity:.55;cursor:wait}
.hint{font-size:.78rem;color:var(--mu);text-align:center;margin:.6rem 0 0}code{background:var(--soft);padding:.05rem .3rem;border-radius:4px}
/* UPI */
.upiwrap{display:grid;grid-template-columns:200px auto 1fr;gap:1.2rem;align-items:center}
.qrbox{text-align:center;border:1px dashed #b8c2d6;border-radius:14px;padding:1rem}.qr{width:150px;height:150px;margin:0 auto;display:grid;grid-template-columns:repeat(25,1fr);background:#fff;padding:6px;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
.qr i{background:#111827}.qr i.w{background:transparent}.timer{font-size:.8rem;margin:.2rem 0 0}.timer b{color:#b45309}
.or{display:flex;flex-direction:column;align-items:center;color:var(--mu);font-size:.8rem;height:100%}.or:before,.or:after{content:"";flex:1;border-left:1px solid var(--line)}.or span{padding:.4rem 0}
.apps{display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.6rem}.apps span{font-size:.75rem;font-weight:600;border:1px solid var(--line);border-radius:999px;padding:.2rem .6rem;color:var(--mu)}
/* Cards: reference layout */
.cardpay{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.cardstage{background:linear-gradient(160deg,#e6ebf3,#cfd8e6);padding:1.6rem 1.2rem;display:flex;flex-direction:column;gap:1.2rem;align-items:center;justify-content:center;perspective:1200px}
.slot{position:relative;width:100%;max-width:320px;aspect-ratio:1.586;flex:none}
.glow{position:absolute;inset:8%;border-radius:18px;transition:box-shadow .4s}.glow.ok{box-shadow:0 0 26px 4px #1fb57399,0 0 62px 18px #1fb57355}.glow.bad{box-shadow:0 0 26px 4px #e5484d99,0 0 62px 18px #e5484d44}
.ccard{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .7s cubic-bezier(.2,.8,.2,1)}.ccard.flip{transform:rotateY(180deg)}
.face{position:absolute;inset:0;border-radius:16px;backface-visibility:hidden;padding:1rem 1.1rem;color:#1d2433;overflow:hidden;
 background:linear-gradient(120deg,#ffffff 0%,#f1f4fa 35%,#e7ecf7 55%,#d9f3ff 75%,#f5e9ff 100%);box-shadow:0 18px 40px rgba(20,33,61,.25),inset 0 1px 0 #fff}
.face:after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.65) 45%,transparent 60%);pointer-events:none}
.chip{width:40px;height:30px;border-radius:6px;background:linear-gradient(135deg,#e6c66b,#b8913a)}.brand{position:absolute;top:1rem;right:1.1rem;font-style:italic;font-weight:900;color:#1a1f71;letter-spacing:.02em}
.cnum{font:600 1.15rem/1 ui-monospace,Consolas,monospace;letter-spacing:.12em;margin:1.4rem 0 1rem;text-shadow:0 1px 0 rgba(255,255,255,.95);white-space:nowrap}
.crow{display:flex;justify-content:space-between}.crow small{display:block;font-size:.6rem;text-transform:uppercase;letter-spacing:.1em;color:#6b7590}.crow span{font-weight:600;font-size:.85rem;text-transform:uppercase}
.back{transform:rotateY(180deg);padding:0}.stripe{height:22%;background:#1b1f2a;margin-top:12%}.sig{display:flex;align-items:center;gap:.5rem;margin:.8rem 1rem}
.lines{flex:1;height:30px;background:repeating-linear-gradient(135deg,#dfe4ee 0 4px,#eef1f7 4px 8px);border-radius:3px}.cvcv{background:#fff;border-radius:4px;padding:.2rem .6rem;font:600 .9rem ui-monospace,Consolas,monospace;box-shadow:inset 0 0 0 1px #d5dbe7}
.fine{font-size:.55rem;color:#8b93a7;margin:.3rem 1rem}.b2{top:auto;bottom:.8rem;font-size:.8rem}
.ordercard{width:100%;max-width:320px;background:rgba(255,255,255,.85);border-radius:14px;padding:.9rem 1rem;box-shadow:0 8px 24px rgba(20,33,61,.08)}
.ordercard small{font-size:.65rem;letter-spacing:.12em;color:var(--mu);font-weight:700}.ol{display:flex;justify-content:space-between;gap:.8rem;font-size:.82rem;margin-top:.45rem}.ol .g{color:var(--acc);font-weight:600}
.ol.tot{border-top:1px solid var(--line);padding-top:.6rem;margin-top:.7rem;font-weight:700;font-size:.95rem}
.cardform{padding:1.4rem 1.5rem}.cardform h3{margin:0;font-size:1.25rem}.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.8rem}
.save{display:flex;gap:.6rem;align-items:flex-start;text-transform:none;letter-spacing:0;font-size:.85rem;color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:.7rem .8rem;margin-top:1rem;background:var(--soft)}
.save small{display:block;color:var(--mu);font-weight:400}.save input{margin-top:.2rem;width:16px;height:16px;accent-color:var(--blue)}
.badges{display:flex;gap:1rem;font-size:.75rem;color:var(--mu);margin:.7rem 0 0}.tests{display:flex;gap:.4rem;flex-wrap:wrap;justify-content:center;margin-top:.5rem}
.tests button{font:inherit;font-size:.72rem;border:1px solid var(--line);background:var(--soft);border-radius:999px;padding:.2rem .6rem;cursor:pointer;color:var(--mu)}
/* Net banking */
.banks{display:grid;grid-template-columns:repeat(3,1fr);gap:.6rem}.bank{display:flex;flex-direction:column;align-items:center;gap:.4rem;font:inherit;font-size:.8rem;padding:.8rem .5rem;border:1.5px solid var(--line);border-radius:12px;background:#fff;cursor:pointer;color:var(--ink)}
.bank span{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;color:#fff;font-weight:800;font-size:.7rem}.bank[aria-pressed=true]{border-color:var(--blue);box-shadow:0 0 0 4px rgba(47,107,216,.12)}
/* summary */
.sum h2{font-size:1.5rem;margin-bottom:1rem}.line{display:flex;justify-content:space-between;margin:.45rem 0;color:#3b4560}.line.strong{font-weight:700;color:var(--ink)}.line.total{font-size:1.15rem;font-weight:800;color:var(--ink)}
.line small{font-weight:400;color:var(--mu)}.neg{color:var(--acc)}.rule{border-top:1px solid #d7dde8;margin:.8rem 0}
.item{display:flex;gap:.8rem;align-items:center;margin:1.4rem 0 1rem;background:#fff;border:1px solid var(--line);border-radius:12px;padding:.8rem}.item b{display:block;font-size:.9rem}.item small{color:var(--mu);font-size:.78rem}
.thumb{display:grid;place-items:center;width:52px;height:52px;border-radius:10px;background:linear-gradient(135deg,#0b3b66,#1f9d63);font-size:1.4rem;flex:none}
.terms{font-size:.78rem;color:var(--mu)}.trust{list-style:none;padding:0;margin:1.2rem 0 0;display:grid;gap:.5rem;font-size:.85rem;color:#3b4560}
.err{color:#b91c1c;min-height:1.3em;margin:.8rem 0 0;font-weight:600}.warnbox{background:#fff7e6;border:1px solid #f5d38a;border-radius:10px;padding:.6rem .8rem;color:#7a5200}
.foot{margin-top:.8rem}.link{all:unset;cursor:pointer;color:var(--mu);font-size:.85rem}.link:hover{color:var(--ink)}
.dev{margin-top:1.6rem;border:1px dashed #cfd6e3;border-radius:10px;padding:.6rem .9rem;color:var(--mu);font-size:.85rem}.dev summary{cursor:pointer}
.dev .grid{display:grid;gap:.5rem;margin-top:.7rem}.dev button{font:inherit;text-align:left;padding:.6rem .8rem;border:1px solid var(--line);border-radius:8px;background:#fff;cursor:pointer}.dev button small{display:block;color:var(--mu);font-size:.75rem}
.overlay{position:fixed;inset:0;background:rgba(20,33,61,.55);display:grid;place-items:center;z-index:10}.overlay div{background:#fff;border-radius:16px;padding:1.6rem 2rem;text-align:center;max-width:360px;box-shadow:0 30px 70px rgba(0,0,0,.3)}
.spin{width:38px;height:38px;border-radius:50%;border:4px solid #dfe6f3;border-top-color:var(--blue);margin:0 auto 1rem;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}
.done{padding:3rem}
@media (max-width:1180px){.cardpay{grid-template-columns:1fr}}@media (max-width:1000px){.wrap{grid-template-columns:1fr}.sum{border-left:0;border-top:1px solid var(--line)}.pay{padding:1.4rem 1rem;justify-self:stretch}.cardpay{grid-template-columns:1fr}.upiwrap{grid-template-columns:1fr}.or{flex-direction:row;height:auto}.or:before,.or:after{border-left:0;border-top:1px solid var(--line)}.banks{grid-template-columns:repeat(2,1fr)}}
@media (prefers-reduced-motion:reduce){.ccard,.glow{transition:none}.spin{animation:none}}
</style></head><body>
<header class="top"><div class="brandm"><i>🛡</i>YOJO <span>SECURE CHECKOUT</span> <em class="testpill">TEST MODE · NO REAL MONEY</em></div>
<nav class="steps" aria-label="Checkout steps"><span><b>✓</b>Course</span><hr><span><b>✓</b>Account</span><hr><span class="cur"><b>3</b>Payment</span></nav></header>
<main class="wrap">${body}${summary}</main>
<script>
(function(){
var $=function(s){return document.querySelector(s)},$$=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
var e=$('#e'),method='upi',bank='';
/* method accordion */
$$('.m').forEach(function(m){m.querySelector('.mh').addEventListener('click',function(){$$('.m').forEach(function(x){x.classList.toggle('open',x===m);x.querySelector('.mh').setAttribute('aria-checked',String(x===m))});method=m.dataset.m;e.textContent='';});});
/* demo QR: a deterministic pattern with finder squares (decorative, not a payable code) */
var qr=$('#qr');if(qr){var N=25,seed=${JSON.stringify(o.providerOrderId)}.split('').reduce(function(a,c){return(a*31+c.charCodeAt(0))>>>0},7);
 var rnd=function(){seed=(seed*1103515245+12345)>>>0;return seed/4294967296};
 var finder=function(r,c){var f=[[0,0],[0,N-7],[N-7,0]];for(var i=0;i<3;i++){var y=r-f[i][0],x=c-f[i][1];if(y>=0&&y<7&&x>=0&&x<7)return(y==0||y==6||x==0||x==6||(y>1&&y<5&&x>1&&x<5))?1:0}return -1};
 var h='';for(var r=0;r<N;r++)for(var c=0;c<N;c++){var f=finder(r,c);h+='<i class="'+((f===-1?rnd()>.52:f)?'':'w')+'"></i>'}qr.innerHTML=h;
 var left=300,t=$('#qrt');setInterval(function(){if(left>0)left--;t.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0')},1000);}
/* card: live preview, brand, flip on CVC (nothing typed is sent anywhere) */
var ccn=$('#ccn'),cex=$('#cex'),ccv=$('#ccv'),chn=$('#chn'),card=$('#ccard'),glow=$('#glow');
function brand(d){return /^4/.test(d)?'VISA':/^(5[1-5]|2[2-7])/.test(d)?'MASTERCARD':/^3[47]/.test(d)?'AMEX':/^(60|65|81|82|508)/.test(d)?'RuPay':'CARD'}
function luhn(d){var s=0,a=false;for(var i=d.length-1;i>=0;i--){var x=+d[i];if(a){x*=2;if(x>9)x-=9}s+=x;a=!a}return d.length>=12&&s%10===0}
if(ccn){
 ccn.addEventListener('input',function(){var d=ccn.value.replace(/\\D/g,'').slice(0,16);ccn.value=d.replace(/(\\d{4})(?=\\d)/g,'$1 ');
  var p=(d+'################').slice(0,16).replace(/#/g,'•');$('#cNum').textContent=p.replace(/(.{4})/g,'$1 ').trim();
  var b=brand(d);$('#cBrand').textContent=$('#cBrand2').textContent=$('#ccb').textContent=b;
  glow.className='glow'+(d.length===16?(luhn(d)&&d!=='4000000000000002'?' ok':' bad'):'');});
 cex.addEventListener('input',function(){var d=cex.value.replace(/\\D/g,'').slice(0,4);cex.value=d.length>2?d.slice(0,2)+' / '+d.slice(2):d;$('#cExp').textContent=d.length?(d.slice(0,2)+(d.length>2?'/'+d.slice(2):'')):'MM/YY';});
 chn.addEventListener('input',function(){$('#cName').textContent=chn.value.trim()||'YOUR NAME'});
 ccv.addEventListener('input',function(){ccv.value=ccv.value.replace(/\\D/g,'').slice(0,4);$('#cCvc').textContent=ccv.value||'•••'});
 ccv.addEventListener('focus',function(){card.classList.add('flip')});ccv.addEventListener('blur',function(){card.classList.remove('flip')});
 $$('[data-fill]').forEach(function(b){b.addEventListener('click',function(){ccn.value=b.dataset.fill;ccn.dispatchEvent(new Event('input'));if(!chn.value){chn.value='Test Student';chn.dispatchEvent(new Event('input'))}if(!cex.value){cex.value='1229';cex.dispatchEvent(new Event('input'))}if(!ccv.value){ccv.value='123';ccv.dispatchEvent(new Event('input'))}})});
}
/* net banking */
$$('.bank').forEach(function(b){b.addEventListener('click',function(){bank=b.dataset.bank;$('#obank').value='';$$('.bank').forEach(function(x){x.setAttribute('aria-pressed',String(x===b))})})});
var ob=$('#obank');if(ob)ob.addEventListener('change',function(){bank=ob.value;$$('.bank').forEach(function(x){x.setAttribute('aria-pressed','false')})});
/* submit: only the method and the simulated outcome leave this page */
function lockAll(on){$$('button').forEach(function(y){y.disabled=on})}
function overlay(t,s){var o=document.createElement('div');o.className='overlay';o.innerHTML='<div><div class="spin"></div><b>'+t+'</b><p class="mu">'+s+'</p></div>';document.body.appendChild(o);return o}
function send(outcome,m,label){lockAll(true);e.textContent='';var ov=overlay(label||'Processing your payment…','Please do not close or refresh this page.');
 setTimeout(function(){fetch(location.pathname+'/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({t:${JSON.stringify(o.token)},outcome:outcome,method:m||method})})
 .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.message||'Failed');return j})})
 .then(function(j){location.replace(j.redirect)},function(err){ov.remove();e.textContent=err.message;lockAll(false)});},outcome==='cancel'?0:1400);}
$$('[data-pay]').forEach(function(b){b.addEventListener('click',function(){var m=b.dataset.pay;
 if(m==='upi'){var v=$('#vpa').value.trim();if(v&&!/^[\\w.-]{2,}@[a-z]{2,}$/i.test(v)){e.textContent='Enter a valid UPI ID, for example name@okbank.';return}
  return send(v.toLowerCase()==='fail@yojo'?'fail':'success','upi','Waiting for approval in your UPI app…');}
 if(m==='card'){var d=ccn.value.replace(/\\D/g,''),x=cex.value.replace(/\\D/g,'');
  if(!chn.value.trim()){e.textContent='Enter the cardholder name.';chn.focus();return}
  if(!luhn(d)){e.textContent='Enter a valid card number (try 4242 4242 4242 4242).';ccn.focus();return}
  var mm=+x.slice(0,2),yy=+x.slice(2);if(x.length!==4||mm<1||mm>12||(2000+yy)<new Date().getFullYear()){e.textContent='Enter a valid expiry date.';cex.focus();return}
  if(!/^\\d{3,4}$/.test(ccv.value)){e.textContent='Enter the CVC from the back of the card.';ccv.focus();return}
  return send(d==='4000000000000002'?'fail':'success','card','Authorising your card…');}
 if(m==='netbanking'){if(!bank){e.textContent='Choose your bank.';return}return send('success','netbanking','Redirecting to '+bank+' secure login…');}
});});
$$('button[data-o]').forEach(function(x){x.addEventListener('click',function(){send(x.dataset.o,method,x.dataset.o==='cancel'?'Cancelling…':undefined)})});
})();
</script></body></html>`;
}
