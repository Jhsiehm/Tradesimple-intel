import crypto from "node:crypto";
export const X_SCOPES = "tweet.read users.read offline.access";
export const X_CALLBACK = "https://tradesimple-intel.vercel.app/api/connections/x/callback";
export const X_COOKIE = "__Host-tradesimple_x_oauth";
function key(env) {
  const bytes = Buffer.from(env.X_TOKEN_ENCRYPTION_KEY || "", "base64");
  if (bytes.length !== 32) throw Error("X connection storage is not configured.");
  return bytes;
}
export function seal(value, purpose, env = process.env) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(env), iv);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), body.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(
    ".",
  );
}
export function unseal(value, purpose, env = process.env) {
  const [version, iv, body, tag, extra] = String(value || "").split(".");
  if (version !== "v1" || !iv || !body || !tag || extra) throw Error("Invalid X connection data.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(env), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(
    Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8"),
  );
}
export function pkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  return {
    verifier,
    challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    state: crypto.randomBytes(24).toString("base64url"),
  };
}
export function verifyState(value, expected) {
  const a = Buffer.from(String(value || ""));
  const b = Buffer.from(String(expected || ""));
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function validateOAuthCookie(cookie, state, now = Date.now()) {
  if (
    !cookie ||
    !verifyState(state, cookie.state) ||
    typeof cookie.exp !== "number" ||
    cookie.exp <= now ||
    !cookie.verifier ||
    !cookie.userToken ||
    !cookie.userId
  )
    throw Error("The X connection request expired. Start again from account settings.");
  return cookie;
}
export function authorizationUrl(clientId, proof) {
  const url = new URL("https://x.com/i/oauth2/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: X_CALLBACK,
    scope: X_SCOPES,
    state: proof.state,
    code_challenge: proof.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.href;
}
export function oauthCookie(value, maxAge = 600) {
  return `${X_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
