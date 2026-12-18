"use client";
import { Anchor } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";
import { useState } from "react";
import styles from "./resource-library.module.css";
import { Copy, Download, Mail, MessageCircle, Share2 } from "lucide-react";

export function ResourceShare({ material, label = "Approved customer material", referral = false }: {
  material: { title: string; text: string; url: string | null }; label?:string; referral?: boolean;
}) {
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const body=[material.text,material.url].filter(Boolean).join("\n\n");
  async function run(action:"copy"|"link"|"share") {
    if(pending)return;
    setPending(true); setStatus("");
    try {
      if(action==="share" && navigator.share) {
        await navigator.share({title:material.title,text:material.text,...(material.url?{url:material.url}:{})});
        setStatus("Share dialog closed.");
      } else if(action==="share") setStatus("Use Copy or Email to share from this browser.");
      else {
        const value=action==="link"?material.url:referral?body:material.text;
        if(value) { await navigator.clipboard.writeText(value);setStatus(action==="link"?"Link copied.":"Message copied."); }
      }
    } catch(e) {setStatus(e instanceof Error && e.name==="AbortError"?"Sharing cancelled.":"Could not share. Try email.");}
    finally {setPending(false);}
  }
  function download() {
    const url=URL.createObjectURL(new Blob([material.title+"\n\n"+body+"\n"],{type:"text/plain;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download=(material.title.replace(/[^\p{L}\p{N} -]/gu,"").trim()||"resource")+".txt";
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  return <section className={styles.shareBox} aria-label={label}>
    <h3><Share2 size={17} aria-hidden="true"/>{label}</h3>
    <div className={styles.shareActions}>
      {material.url && <Button type="button" className={styles.copy} isDisabled={pending} onPress={()=>run("link")}><Copy size={16}/>Copy link</Button>}
      {material.text && <Button type="button" className={material.url ? undefined : styles.copy} isDisabled={pending} onPress={()=>run("copy")}><Copy size={16}/>Copy message</Button>}
      <Button type="button" isDisabled={pending} onPress={()=>run("share")}><Share2 size={16}/>Share</Button>
      {referral && material.url && <Anchor href={"https://wa.me/?text=" + encodeURIComponent(body)} target="_blank" rel="noopener noreferrer">
        <MessageCircle size={16} aria-hidden/>WhatsApp</Anchor>}
      <Anchor href={`mailto:?subject=${encodeURIComponent(material.title)}&body=${encodeURIComponent(body)}`}><Mail size={16}/>Email</Anchor>
      {material.text && <Button type="button" onPress={download}><Download size={16}/>Download text</Button>}
    </div>
    {status && <Feedback toast>{status}</Feedback>}
  </section>;
}
