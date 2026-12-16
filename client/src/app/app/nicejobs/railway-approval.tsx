"use client";

import { useState } from "react";
import { useCsrf } from "@client/components/ui/csrf";
import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";

const failureMessages = new Map<string, string>([
  ["session", "This approval expired or was replaced. Start again here and finish in the same browser."],
  ["exchange", "Railway could not exchange the sign-in code. If a fresh attempt gives the same message, check the OAuth client configuration."],
  ["workspace_lookup", "NICEJOBS could not read the workspace membership from Railway. If this persists, report this message."],
  ["account", "The signed-in Railway account differs from the designated approver. Use Switch account on the Railway consent screen."],
  ["workspace", "The NICEJOBS workspace was missing from the workspaces shared with the app. Select it on the Railway consent screen."],
  ["role", "Railway did not confirm an Admin role for this account in the NICEJOBS workspace. Check the membership in Railway."],
  ["failed", "NICEJOBS could not verify this sign-in. Start a fresh approval from this page."],
]);

export function RailwayApproval({ verified, notice }: { verified: boolean; notice?: string }) {
  const csrf = useCsrf();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const failure = failureMessages.get(notice ?? "");
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const action = verified ? "confirm" : "start";
      const response = await fetch("/api/jobs/admin/railway-approval/" + action, { method: "POST",
        headers: { "x-csrf-token": csrf, ...(verified ? { "x-nicejobs-approval": "confirm-including-finance" } : {}) } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Reload Admin permissions and try again.");
      if (verified && result.granted) window.location.assign("/admin/workspaces/admin-permissions");
      else if (!verified && new URL(result.url).origin === "https://backboard.railway.com") window.location.assign(result.url);
      else throw new Error("Could not continue. Reload Admin permissions and try again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect. Try again.");
      setBusy(false);
    }
  }
  return <section aria-label="One-time Railway approval">
    <h3>{verified ? "Railway administrator verified" : "One-time Railway approval"}</h3>
    <p>{verified ? "Confirm within five minutes to grant this account all company-wide NICEJOBS permissions, including Finance."
      : "Verify the administrator of the Railway workspace that hosts NICEJOBS. You’ll review the grant here before it takes effect."}</p>
    {!verified && failure && <Feedback tone="danger">{failure}</Feedback>}
    {!verified && notice === "cancelled" && <p>Railway sign-in was cancelled.</p>}
    <Button color="primary" type="button" isDisabled={busy} aria-busy={busy} onClick={submit}>
      {busy ? "Please wait…" : verified ? "Grant all permissions, including Finance" : "Verify with Railway"}
    </Button>
    {error && <Feedback tone="danger">{error}</Feedback>}
  </section>;
}
