export default function Footer() {
  return (
    <footer className="footer">
      <div className="container row-wrap">
        <div className="foot-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="foot-logo" src="/brand/yojo.png" alt="Yojo Solutions" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="foot-logo" src="/brand/vignan.png" alt="Vignan Institute of Engineering" />
          <div>
            <strong>Yojo Solutions</strong> × <strong>Vignan Institute of Engineering</strong>
            <div className="hint">Crypto AI Wars — Intelligent Threat Detection &amp; Cryptography Challenge</div>
          </div>
        </div>
        <div className="spacer" />
        <div className="hint">All challenge data is synthetic. Flags are server-validated. © {new Date().getFullYear()}</div>
      </div>
    </footer>
  );
}
