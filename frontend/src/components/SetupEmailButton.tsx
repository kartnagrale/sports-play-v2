"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";

export function setupEmailMessage(status?: string) {
  if (status === "ACCEPTED") return "Setup email sent. Ask the recipient to check their inbox and spam folder.";
  if (status === "FAILED") return "Account created, but the setup email could not be confirmed. Resend it or share the setup link securely.";
  if (status === "DISABLED") return "Account created, but email delivery is not configured. Share the setup link securely.";
  return "Setup email has not been sent.";
}

export function SetupEmailButton({ championshipId, userId, initialStatus, onInvitation }: {
  championshipId: string; userId: string;
  initialStatus?: string;
  onInvitation: (invitation: { setupPath: string; expiresAt: string }, emailStatus: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(setupEmailMessage(initialStatus));
  async function send() {
    setBusy(true);
    setStatus("");
    try {
      const { data } = await api.post<{ status: string; invitation: { setupPath: string; expiresAt: string } }>(
        `/championships/${championshipId}/accounts/${userId}/setup-email`, undefined, { timeout: 30000 });
      onInvitation(data.invitation, data.status);
      const message = setupEmailMessage(data.status);
      setStatus(message);
      if (data.status === "ACCEPTED") toast.success("Setup email sent");
      else toast.error("Email delivery was not confirmed");
    } catch (error: unknown) {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
        || "Unable to confirm email. A retry creates a new link and invalidates the previous one.";
      setStatus(message);
      toast.error(message);
    } finally { setBusy(false); }
  }
  return <div className="mt-4 space-y-2">
    <button type="button" className="btn btn-ghost" disabled={busy} onClick={send}>
      {busy ? "Sending invitation…" : "Resend setup email"}
    </button>
    <p className="text-xs text-muted">Only resend if needed. This sends a new setup link and invalidates the previous link.</p>
    {status && <p role="status" className="text-sm text-muted">{status}</p>}
  </div>;
}
