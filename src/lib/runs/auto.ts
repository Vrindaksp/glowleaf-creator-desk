// Self-driving: any request that reaches the app can quietly move active runs forward (poll Gmail for replies, send due
// reminders, close silent invitations) AFTER the response is sent, so nobody has to click "Check replies".
// Throttled per server instance so a busy dashboard doesn't hammer Gmail.

import { after } from "next/server";
import { tickAllActive } from "./service";

const g = globalThis as unknown as { __glowLastAutoTick?: number };

export function autoTick(minGapMs = 20_000): void {
  try {
    after(async () => {
      const now = Date.now();
      if (now - (g.__glowLastAutoTick ?? 0) < minGapMs) return;
      g.__glowLastAutoTick = now;
      await tickAllActive().catch(() => undefined);
    });
  } catch {
    /* outside a request scope (e.g. tests): nothing to schedule */
  }
}
