"use client";
import { Anchor } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";
import { PendingLabel } from "@client/components/ui/pending-label";
import { useState } from "react";
import { Download, Mail, Share2 } from "lucide-react";

export function OfferShare({ reference, downloadHref, title }: { reference: string; downloadHref: string; title: string }) {
  const [pending, setPending] = useState(false), [message, setMessage] = useState("");
  async function share() {
    setPending(true); setMessage("");
    try {
      const response = await fetch(downloadHref + "?format=pdf", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("Offer download unavailable. Sign in again or retry.");
      const file = new File([await response.blob()], `offer-${reference}.pdf`, { type: "application/pdf" });
      if (!navigator.canShare?.({ files: [file] })) { setMessage("File sharing is unavailable in this browser. The download and email draft remain available."); return; }
      await navigator.share({ files: [file], title });
      setMessage("Offer handed to the selected sharing application. Delivery is not verified.");
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setMessage(error instanceof Error ? error.message : "Sharing unavailable"); }
    finally { setPending(false); }
  }
  return <div className="nj-actions"><Anchor className="button button-secondary" href={`${downloadHref}?format=eml`} download><Mail size={16} />Email draft with attachment</Anchor><Anchor className="button button-secondary" href={downloadHref + "?format=pdf"} download><Download size={16} />Download offer PDF</Anchor><Anchor className="button button-secondary" href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`My offer reference: ${reference}\n${title}\nI will attach my downloaded offer document.`)}`}><Mail size={16} />Compose email</Anchor><Button className="button button-secondary" type="button" isDisabled={pending} onClick={share}><Share2 size={16} />{pending ? <PendingLabel>Preparing</PendingLabel> : "Share offer file"}</Button>{message && <Feedback toast>{message}</Feedback>}</div>;
}
