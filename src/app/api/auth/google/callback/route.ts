import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySignature } from "@/lib/crypto";
import { saveConnection } from "@/lib/google/connection";
import { exchangeCode, fetchUserEmail, oauthConfigured } from "@/lib/google/oauth";
import { getOrigin } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Step 2: Google sends the browser back here with ?code=…; we exchange it and store the (encrypted) refresh token. */
export async function GET(req: NextRequest) {
  const origin = getOrigin(req);
  const done = (code: string, extra = "") => {
    const res = NextResponse.redirect(`${origin}/?gmail=${code}${extra}`);
    res.cookies.set("gl_oauth", "", { path: "/api/auth/google", maxAge: 0 });
    return res;
  };

  try {
    if (!oauthConfigured()) return done("not_configured");
    const url = new URL(req.url);
    if (url.searchParams.get("error")) return done("denied");

    const code = url.searchParams.get("code") ?? "";
    const [nonce, ts, sig] = (url.searchParams.get("state") ?? "").split(".");
    const cookieNonce = req.cookies.get("gl_oauth")?.value;
    const fresh = Number(ts) > Date.now() - 10 * 60 * 1000;
    if (!code || !nonce || !ts || !sig || !cookieNonce || cookieNonce !== nonce || !fresh || !verifySignature(`${nonce}.${ts}`, sig)) {
      return done("bad_state");
    }

    const tokens = await exchangeCode(origin, code);
    const scope = tokens.scope ?? "";
    if (!scope.includes("gmail.send")) return done("missing_scope");
    const email = await fetchUserEmail(tokens.access_token);
    await saveConnection({ email, refreshToken: tokens.refresh_token, accessToken: tokens.access_token, expiresInSeconds: tokens.expires_in, scope });
    return done("connected", scope.includes("gmail.readonly") ? "" : "&readonly=missing");
  } catch (e) {
    const msg = (e instanceof Error ? e.message : "unknown error").replace(/[^\w .,:()-]/g, "").slice(0, 120);
    return done("error", `&msg=${encodeURIComponent(msg)}`);
  }
}
