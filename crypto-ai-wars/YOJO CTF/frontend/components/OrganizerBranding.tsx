// Reusable organizer branding: the two official logos with their names and the
// collaboration "×" between them. Logos are rendered at natural proportions and
// never recolored, distorted or merged. Drop real assets in /public/brand/
// using the same filenames to replace the placeholders.
export const YOJO_LOGO = "/brand/yojo.png";
export const VIGNAN_LOGO = "/brand/vignan.png";

export default function OrganizerBranding({ animated = false }: { animated?: boolean }) {
  return (
    <div className="intro-logos">
      <div className={`intro-org${animated ? " intro-left" : ""}`}>
        <img className="intro-logo" src={YOJO_LOGO} alt="Yojo Solutions" />
        <span className="intro-org-name">YOJO SOLUTIONS</span>
      </div>
      <span className="intro-x" aria-hidden="true">×</span>
      <div className={`intro-org${animated ? " intro-right" : ""}`}>
        <img className="intro-logo" src={VIGNAN_LOGO} alt="Vignan Institute of Engineering" />
        <span className="intro-org-name">VIGNAN</span>
      </div>
    </div>
  );
}
