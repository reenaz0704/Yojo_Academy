import { PASSWORD_RULES } from "@/lib/password";

/** The password rules, ticked off while the person types. */
export default function PasswordRules({ id, pw }: { id: string; pw: string }) {
  return (
    <ul id={id} className="hint" style={{ listStyle: "none", margin: "6px 0 0", padding: 0, display: "flex", flexWrap: "wrap", gap: "2px 14px" }}>
      {PASSWORD_RULES.map(([label, ok]) => {
        const met = ok(pw);
        return <li key={label} style={{ color: met ? "var(--success)" : undefined }}><span aria-hidden="true">{met ? "✓" : "○"}</span> {label}<span className="sr-only">{met ? " (done)" : " (needed)"}</span></li>;
      })}
    </ul>
  );
}
