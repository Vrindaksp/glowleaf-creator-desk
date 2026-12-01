"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import type { StatusDTO } from "@/lib/types";
import { Button, Card, CardHeader, Chip, Icon } from "./ui";

export function ConnectCard({ status, notify, refresh }: { status: StatusDTO | null; notify: (m: string, tone?: "ok" | "warn" | "bad") => void; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const g = status?.gmail;

  async function disconnect() {
    let token = "";
    if (status?.adminProtected) {
      token = window.prompt("Admin token required to disconnect Gmail:") ?? "";
      if (!token) return;
    }
    setBusy(true);
    const r = await api<{ message?: string }>("/api/auth/google/disconnect", { method: "POST", headers: token ? { "x-admin-token": token } : {} });
    setBusy(false);
    if (r.ok) notify("Gmail disconnected.", "ok");
    else notify(r.data.message ?? "Couldn't disconnect.", "bad");
    refresh();
  }

  function connect() {
    let url = "/api/auth/google";
    if (g?.connected && status?.adminProtected) {
      const token = window.prompt("Admin token required to replace the connected Gmail account:") ?? "";
      if (!token) return;
      url += `?token=${encodeURIComponent(token)}`;
    }
    window.location.href = url;
  }

  return (
    <Card data-tour="connect" className="lift flex flex-col" id="connect" botanical={{ kind: "lavender", tone: "lavender" }}>
      <CardHeader eyebrow="Step 1" title="Connect Gmail" right={g?.connected ? <Chip tone="good"><Icon name="check" size={12} /> Connected</Chip> : <Chip>Not connected</Chip>} />
      <div className="flex flex-1 flex-col gap-4 px-6 pb-6 pt-3">
        <p className="text-[14.5px] leading-relaxed text-ink-2">
          Sign in with Google once and every offer, reminder and summary is sent <strong className="font-semibold text-ink">from your own Gmail</strong> to the real creator and brand-manager addresses in your roster. Replies are read back automatically.
        </p>

        {!status ? (
          <div className="h-16 animate-pulse rounded-2xl bg-linen" />
        ) : g?.connected ? (
          <div className="rounded-2xl border border-sage-100 bg-sage-50/70 p-4 text-sm" data-testid="gmail-connected">
            <p className="font-medium text-sage-900">Sending as {g.email}</p>
            <p className="mt-1 text-[13px] text-ink-2">{g.canReadReplies ? "Creator replies are checked automatically." : "Read access wasn't granted, so replies can't be picked up automatically. Use the reply harness or reconnect and tick both permissions."}</p>
          </div>
        ) : g?.needsReconnect ? (
          <div className="rounded-2xl border border-[#f1d4ae] bg-[#fbebd6]/60 p-4 text-sm text-amber">Google access expired or was revoked. Please reconnect.</div>
        ) : !g?.configured ? (
          <div className="rounded-2xl border border-line bg-linen/70 p-4 text-[13.5px] leading-relaxed text-ink-2">
            Google sign-in isn&apos;t configured on this deployment yet (<code className="font-mono text-[12px]">GOOGLE_CLIENT_ID</code>, <code className="font-mono text-[12px]">GOOGLE_CLIENT_SECRET</code>, <code className="font-mono text-[12px]">APP_SECRET</code>). You can still run everything in <strong>Sandbox</strong> mode.
          </div>
        ) : (
          <div className="rounded-2xl border border-line bg-linen/70 p-4 text-[13.5px] leading-relaxed text-ink-2">Nothing is sent until you connect an account and start a run. We ask for permission to send mail and read replies, nothing else.</div>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2.5">
          {g?.configured ? (
            <Button variant="primary" onClick={connect} disabled={busy} data-testid="connect-gmail">
              <Icon name="mail" /> {g.connected ? "Reconnect Google" : "Connect with Google"}
            </Button>
          ) : (
            <Button variant="secondary" disabled>
              <Icon name="mail" /> Connect with Google
            </Button>
          )}
          {g?.connected && (
            <Button variant="ghost" onClick={disconnect} disabled={busy}>
              Disconnect
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-line pt-4 text-xs">
          <Chip tone={status?.gemini.configured ? "good" : "warn"}>
            <Icon name="sparkle" size={12} /> {status ? (status.gemini.configured ? "Gemini reading replies" : "Gemini off: rule-based fallback") : "…"}
          </Chip>
          <Chip tone={status?.database === "neon" ? "good" : status?.database === "local" ? "info" : status ? "bad" : "neutral"}>
            {status ? (status.database === "neon" ? "Neon database" : status.database === "local" ? "Local dev database" : "Database not configured") : "…"}
          </Chip>
        </div>
      </div>
    </Card>
  );
}
