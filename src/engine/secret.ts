/**
 * Where a secret lives (unit 8-2 「トークンはどこに置く？」). Mirrors facility-point-gateway:
 *
 * - src/gateway/config/models.py: the token and the OPC UA password are named by an
 *   environment variable (`token_env`, `password_env`), never written; the models forbid
 *   unknown keys (StrictModel, extra="forbid"), so a `token:` key makes the config
 *   load fail and the gateway does not start; a `base_url` with `user:password@` fails the
 *   same way.
 * - src/gateway/redact.py: every configured secret is replaced by ***REDACTED*** in log
 *   text, longest first so a secret that is a prefix of another leaves no tail.
 */

export const REDACTED = "***REDACTED***";

/** Keys whose value would be the secret itself. */
const SECRET_KEYS = new Set(["token", "password", "api_key", "secret"]);

/**
 * Whether one line of a settings file shows a secret to whoever opens the file: a secret
 * key with a value, or a URL with a password in it. `*_env` keys hold only a name.
 */
export function exposesSecret(key: string, value: string): boolean {
  const k = key.trim();
  const v = value.trim();
  if (k.endsWith("_env")) return false;
  if (SECRET_KEYS.has(k)) return v !== "";
  return /^[a-z][a-z0-9+.-]*:\/\/[^/@\s]*:[^/@\s]*@/i.test(v);
}

/** Replace every secret in `message` with ***REDACTED***, longest first (redact.py). */
export function redact(message: string, secrets: readonly string[]): string {
  const list = [...new Set(secrets.filter((s) => s !== ""))].sort((a, b) => b.length - a.length);
  let out = message;
  for (const s of list) out = out.split(s).join(REDACTED);
  return out;
}
