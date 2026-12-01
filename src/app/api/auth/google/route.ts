import { NextResponse } from "next/server";
import { randomToken, sign } from "@/lib/crypto";
import { getConnectionPublic } from "@/lib/google/connection";
import { buildAuthUrl, oauthConfigured } from "@/lib/google/oauth";
import { adminAllowed, getOrigin, handle } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Step 1 of "Connect Gmail": send the browser to Google's consent screen. */
export const GET = handle(async (req: Request) => {
  const origin = getOrigin(req);
  const back = (code: string) => NextResponse.redirect(`${origin}/?gmail=${code}`);

  if (!oauthConfigured()) return back("not_configured");

  // Anyone may connect the FIRST sender. Replacing a working connection requires ADMIN_TOKEN when one is configured.
  const existing = await getConnectionPublic().catch(() => null);
  if (existing?.email && !existing.needsReconnect && !adminAllowed(req)) return back("admin_required");

  const nonce = randomToken(16);
  const ts = Date.now();
  const state = `${nonce}.${ts}.${sign(`${nonce}.${ts}`)}`;
  const res = NextResponse.redirect(buildAuthUrl(origin, state));
  res.cookies.set("gl_oauth", nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https"),
    path: "/api/auth/google",
    maxAge: 600,
  });
  return res;
});
