import { deleteConnection } from "@/lib/google/connection";
import { adminAllowed, apiError, handle, json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Remove the stored Gmail connection. Protected by ADMIN_TOKEN when one is configured. */
export const POST = handle(async (req: Request) => {
  if (!adminAllowed(req)) return apiError(401, "UNAUTHORIZED", "Disconnecting needs the admin token (ADMIN_TOKEN) configured for this deployment.");
  await deleteConnection();
  return json({ ok: true });
});
