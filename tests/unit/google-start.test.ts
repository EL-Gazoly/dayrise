import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asBrowserRedirect, googleStartHtml, neonSocialSignInUrl, safeCallbackURL } from "@/lib/auth/google-start";

const NEON = "https://ep-test.neonauth.us-east-1.aws.neon.tech/neondb/auth";
const APP = "https://dayrise.test";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("neonSocialSignInUrl", () => {
  it("joins sign-in/social even when the base has no trailing slash", () => {
    expect(neonSocialSignInUrl(NEON)).toBe(`${NEON}/sign-in/social`);
    expect(neonSocialSignInUrl(NEON + "/")).toBe(`${NEON}/sign-in/social`);
  });
});

describe("safeCallbackURL", () => {
  it("keeps same-origin URLs and replaces anything else with the app origin", () => {
    expect(safeCallbackURL(null, APP)).toBe(APP);
    expect(safeCallbackURL(`${APP}/`, APP)).toBe(`${APP}/`);
    expect(safeCallbackURL("https://evil.test/", APP)).toBe(APP);
    expect(safeCallbackURL("/relative", APP)).toBe(APP);
  });
});

describe("googleStartHtml", () => {
  it("POSTs provider and callbacks to Neon Auth", () => {
    const html = googleStartHtml(`${NEON}/sign-in/social`, `${APP}/`, `${APP}/`);
    expect(html).toContain('method="post"');
    expect(html).toContain(`action="${NEON}/sign-in/social"`);
    expect(html).toContain('name="provider" value="google"');
    expect(html).toContain(`name="callbackURL" value="${APP}/"`);
    expect(html).toContain("document.getElementById(\"google-start\").submit()");
  });
  it("escapes quotes in callback URLs", () => {
    expect(googleStartHtml("https://n.test/a", 'https://a.test/"onclick')).toContain("&quot;");
    expect(googleStartHtml("https://n.test/a", 'https://a.test/"onclick')).not.toContain('value="https://a.test/"onclick');
  });
});

describe("asBrowserRedirect", () => {
  const json = (body: unknown, extra: HeadersInit = {}) =>
    new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", ...extra } });
  const htmlReq = () => new Request("https://dayrise.test/api/auth/sign-in/social", { method: "POST", headers: { accept: "text/html" } });

  it("turns Better Auth JSON redirects into 302 for document requests", async () => {
    const r = await asBrowserRedirect(htmlReq(), json({ url: "https://accounts.google.com/o", redirect: true }, { "set-cookie": "state=abc; Path=/; Secure" }));
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("https://accounts.google.com/o");
    expect(r.headers.get("set-cookie")).toMatch(/state=abc/);
  });
  it("leaves JSON fetch responses and already-redirected responses alone", async () => {
    const fetchReq = new Request("https://dayrise.test/api/auth/sign-in/social", { method: "POST", headers: { accept: "application/json" } });
    const same = json({ url: "https://accounts.google.com/o", redirect: true });
    expect(await asBrowserRedirect(fetchReq, same)).toBe(same);
    const redirected = new Response(null, { status: 302, headers: { location: "https://accounts.google.com/o", accept: "text/html" } });
    expect(await asBrowserRedirect(htmlReq(), redirected)).toBe(redirected);
  });
});

describe("GET /api/auth/google", () => {
  it("returns the Neon Auth bounce page when Auth is configured", async () => {
    vi.stubEnv("NEON_AUTH_BASE_URL", NEON);
    vi.stubEnv("NEON_AUTH_COOKIE_SECRET", "s".repeat(32));
    const { GET } = await import("@/app/api/auth/google/route");
    const r = await GET(new Request(`${APP}/api/auth/google`));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/text\/html/);
    const html = await r.text();
    expect(html).toContain(`${NEON}/sign-in/social`);
    expect(html).toContain(`value="${APP}"`);
  });
  it("is closed when Auth is not configured", async () => {
    vi.stubEnv("NEON_AUTH_BASE_URL", "");
    vi.stubEnv("NEON_AUTH_COOKIE_SECRET", "");
    const { GET } = await import("@/app/api/auth/google/route");
    expect((await GET(new Request(`${APP}/api/auth/google`))).status).toBe(503);
  });
});

describe("service worker", () => {
  it("does not cache-fallback OAuth return navigations", () => {
    const src = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
    expect(src).toMatch(/neon_auth_session_verifier/);
    expect(src).toMatch(/\/api\/auth/);
  });
});
