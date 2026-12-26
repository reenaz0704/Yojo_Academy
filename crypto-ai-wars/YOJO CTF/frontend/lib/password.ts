/** Password rule for every CTF account. The server checks the same rule (password_problem in backend/app/routers/auth.py). */
export const PASSWORD_RULES: [string, (pw: string) => boolean][] = [
  ["10 characters or more", (pw) => pw.length >= 10],
  ["a capital letter", (pw) => /[A-Z]/.test(pw)],
  ["a small letter", (pw) => /[a-z]/.test(pw)],
  ["a number", (pw) => /[0-9]/.test(pw)],
  ["a symbol like ! @ #", (pw) => /[^A-Za-z0-9\s]/.test(pw)],
];

export function passwordProblem(pw: string): string {
  const missing = PASSWORD_RULES.filter(([, ok]) => !ok(pw)).map(([label]) => label);
  return missing.length ? `Password still needs: ${missing.join(", ")}.` : "";
}
