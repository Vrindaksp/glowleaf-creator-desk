// Google OAuth 2.0 (authorization-code flow, offline access) — plain fetch, no SDK.

import { GMAIL_SCOPES, config } from "../config";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export class OAuthError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "OAuthError";
  }
}

export function oauthConfigured(): boolean {
  return Boolean(config.googleClientId && config.googleClientSecret && config.appSecret);
}

/** The redirect URI must match one registered in Google Cloud exactly. APP_URL wins; otherwise use the request origin. */
export function redirectUri(requestOrigin: string): string {
  return `${config.appUrl || requestOrigin.replace(/\/+$/, "")}/api/auth/google/callback`;
}

export function buildAuthUrl(requestOrigin: string, state: string, loginHint?: string): string {
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: redirectUri(requestOrigin),
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline", // we need a refresh token so sending keeps working without the user present
    prompt: "consent", // force Google to return the refresh token every time
    include_granted_scopes: "true",
    state,
  });
  if (loginHint) params.set("login_hint", loginHint);
  return `${AUTH_URL}?${params.toString()}`;
}

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.googleClientId, client_secret: config.googleClientSecret, ...body }),
    signal: AbortSignal.timeout(15000),
  });
  const json = (await res.json().catch(() => ({}))) as TokenResponse & { error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    throw new OAuthError(json.error_description || json.error || `Google token endpoint responded ${res.status}`, json.error);
  }
  return json;
}

export function exchangeCode(requestOrigin: string, code: string): Promise<TokenResponse> {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(requestOrigin) });
}

export function refreshAccessToken(refreshToken: string): Promise<TokenResponse> {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
}

export async function fetchUserEmail(accessToken: string): Promise<string> {
  const res = await fetch(USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new OAuthError(`Could not read the Google account email (${res.status})`);
  const j = (await res.json()) as { email?: string };
  if (!j.email) throw new OAuthError("Google did not return an email address for this account");
  return j.email.toLowerCase();
}
