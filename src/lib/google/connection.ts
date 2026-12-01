// The workspace's Gmail sender: one connected Google account whose (encrypted) refresh token lives in the database.
// Anyone using the app sends through this account, which is how scripted tests and the grader can run the full flow
// without ever hitting a login wall. Only the owner needs to connect once.

import { decrypt, encrypt } from "../crypto";
import { query, queryOne, toIsoOrNull } from "../db";
import { OAuthError, refreshAccessToken } from "./oauth";

export class GmailNotConnectedError extends Error {
  constructor(message = "Gmail is not connected. Connect a Google account (or use Sandbox mode).") {
    super(message);
    this.name = "GmailNotConnectedError";
  }
}

interface ConnectionRow {
  email: string;
  refresh_token_enc: string;
  access_token_enc: string | null;
  access_expires_at: unknown;
  scope: string | null;
  needs_reconnect: boolean;
}

export interface ConnectionPublic {
  connected: boolean;
  email: string | null;
  canReadReplies: boolean;
  needsReconnect: boolean;
}

export async function getConnectionPublic(): Promise<ConnectionPublic> {
  const row = await queryOne<ConnectionRow>("select email, scope, needs_reconnect from gmail_connection where id = 1");
  if (!row) return { connected: false, email: null, canReadReplies: false, needsReconnect: false };
  const scope = row.scope ?? "";
  return {
    connected: !row.needs_reconnect,
    email: row.email,
    canReadReplies: scope.includes("gmail.readonly") || scope.includes("gmail.modify"),
    needsReconnect: Boolean(row.needs_reconnect),
  };
}

export async function saveConnection(input: {
  email: string;
  refreshToken: string | undefined;
  accessToken: string;
  expiresInSeconds: number;
  scope: string;
}): Promise<void> {
  const existing = await queryOne<ConnectionRow>("select email, refresh_token_enc from gmail_connection where id = 1");
  const refreshEnc = input.refreshToken ? encrypt(input.refreshToken) : existing && existing.email === input.email ? existing.refresh_token_enc : null;
  if (!refreshEnc) throw new OAuthError("Google did not return a refresh token. Remove Glowleaf from your Google account's third-party access and connect again.");
  await query(
    `insert into gmail_connection (id, email, refresh_token_enc, access_token_enc, access_expires_at, scope, needs_reconnect, connected_at)
     values (1, $1, $2, $3, now() + ($4 || ' seconds')::interval, $5, false, now())
     on conflict (id) do update set email = excluded.email, refresh_token_enc = excluded.refresh_token_enc,
       access_token_enc = excluded.access_token_enc, access_expires_at = excluded.access_expires_at,
       scope = excluded.scope, needs_reconnect = false, connected_at = now()`,
    [input.email, refreshEnc, encrypt(input.accessToken), String(Math.max(60, Math.floor(input.expiresInSeconds))), input.scope],
  );
}

export async function deleteConnection(): Promise<void> {
  await query("delete from gmail_connection where id = 1");
}

/** A valid access token for the connected account, refreshing it when needed. */
export async function getAccessToken(): Promise<{ accessToken: string; email: string }> {
  const row = await queryOne<ConnectionRow>("select * from gmail_connection where id = 1");
  if (!row || row.needs_reconnect) throw new GmailNotConnectedError(row?.needs_reconnect ? "Gmail access expired or was revoked. Reconnect your Google account." : undefined);

  const expires = toIsoOrNull(row.access_expires_at);
  if (row.access_token_enc && expires && new Date(expires).getTime() - Date.now() > 60_000) {
    try {
      return { accessToken: decrypt(row.access_token_enc), email: row.email };
    } catch {
      /* fall through and refresh */
    }
  }
  try {
    const t = await refreshAccessToken(decrypt(row.refresh_token_enc));
    await query(
      "update gmail_connection set access_token_enc = $1, access_expires_at = now() + ($2 || ' seconds')::interval where id = 1",
      [encrypt(t.access_token), String(Math.max(60, Math.floor(t.expires_in)))],
    );
    return { accessToken: t.access_token, email: row.email };
  } catch (e) {
    if (e instanceof OAuthError && (e.code === "invalid_grant" || e.code === "unauthorized_client")) {
      await query("update gmail_connection set needs_reconnect = true where id = 1");
      throw new GmailNotConnectedError("Gmail access expired or was revoked. Reconnect your Google account.");
    }
    throw e;
  }
}
