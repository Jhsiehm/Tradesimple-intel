import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { seal, unseal, pkce, validateOAuthCookie, authorizationUrl, oauthCookie } from "../server/cloud/xOAuth.mjs";

test("X tokens reject tampering, wrong keys, and cookie/token substitution", () => {
  const env = { X_TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64") };
  const secret = { refresh_token: "private-test-token" };
  const encrypted = seal(secret, "x-tokens", env);
  assert.ok(!encrypted.includes(secret.refresh_token));
  assert.deepEqual(unseal(encrypted, "x-tokens", env), secret);
  assert.throws(() => unseal(encrypted, "oauth-state", env));
  assert.throws(() =>
    unseal(encrypted, "x-tokens", { X_TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64") }),
  );
  const parts = encrypted.split(".");
  const body = Buffer.from(parts[2], "base64url");
  body[0] ^= 1;
  parts[2] = body.toString("base64url");
  assert.throws(() => unseal(parts.join("."), "x-tokens", env));
});

test("OAuth rejects missing, mismatched, and expired state", () => {
  const cookie = { state: "nonce", exp: 1001, verifier: "proof", userToken: "token", userId: "user" };
  assert.equal(validateOAuthCookie(cookie, "nonce", 1000), cookie);
  assert.throws(() => validateOAuthCookie(cookie, "", 1000));
  assert.throws(() => validateOAuthCookie(cookie, "other", 1000));
  assert.throws(() => validateOAuthCookie(cookie, "nonce", 1001));
});

test("authorization uses independent PKCE proofs and read scopes", () => {
  const proof = pkce();
  assert.notEqual(proof.verifier, pkce().verifier);
  assert.equal(proof.challenge, crypto.createHash("sha256").update(proof.verifier).digest("base64url"));
  const url = new URL(authorizationUrl("test-client", proof));
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("scope"), "tweet.read users.read offline.access");
  assert.ok(oauthCookie("encrypted").includes("HttpOnly; Secure; SameSite=Lax; Path=/"));
});
