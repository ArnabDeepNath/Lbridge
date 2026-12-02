import { test } from "node:test";
import assert from "node:assert/strict";
import { pickAppKind, tokenClaims } from "../app/lib/core/app-routing.ts";

const PRIVATE = "private-client-id";
const PUBLIC = "public-client-id";
const LB = "lbeauty.myshopify.com";
const isLb = (s: string | null) => s === LB;
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

test("no private app configured: always the public app", () => {
  assert.equal(pickAppKind(req(`https://x/app?shop=${LB}`), "", isLb), "brand");
});

test("session token in the URL decides (document loads)", () => {
  assert.equal(pickAppKind(req(`https://x/app?shop=${LB}&id_token=${jwt({ aud: PRIVATE })}`), PRIVATE, isLb), "marketplace");
  // L-Beauty's store opening the PUBLIC app stays public, even though the shop is L-Beauty.
  assert.equal(pickAppKind(req(`https://x/app?shop=${LB}&id_token=${jwt({ aud: PUBLIC })}`), PRIVATE, isLb), "brand");
});

test("session token in the Authorization header decides (data requests)", () => {
  assert.equal(pickAppKind(req("https://x/app", { authorization: `Bearer ${jwt({ aud: PRIVATE })}` }), PRIVATE, isLb), "marketplace");
  assert.equal(pickAppKind(req("https://x/app", { authorization: `Bearer ${jwt({ aud: PUBLIC })}` }), PRIVATE, isLb), "brand");
});

test("no token: the shop decides (install and auth bounce pages)", () => {
  assert.equal(pickAppKind(req(`https://x/auth/session-token?shop=${LB}`), PRIVATE, isLb), "marketplace");
  assert.equal(pickAppKind(req("https://x/auth/session-token?shop=brand.myshopify.com"), PRIVATE, isLb), "brand");
  assert.equal(pickAppKind(req("https://x/app"), PRIVATE, isLb), "brand");
});

test("Basic auth (standalone dashboard) and junk tokens are not session tokens", () => {
  assert.equal(tokenClaims(req("https://x/app", { authorization: "Basic YWRtaW46cHc=" })), null);
  assert.equal(tokenClaims(req("https://x/app?id_token=not-a-jwt")), null);
  assert.equal(pickAppKind(req("https://x/app?id_token=a.b.c"), PRIVATE, isLb), "brand");
});
