"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { SixDigitField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Button } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import type { ParticipantPayoutSummary } from "@server/services/nicejobs/participant-payout-details";
import { saveParticipantPayoutDetails } from "@server/view-actions/ssr-function";
import styles from "./overview-account.module.css";

type BankSummary = Pick<ParticipantPayoutSummary, "accountHolderName" | "bankName" | "accountLast4" | "ifsc" | "revision">;
type SaveResult = { message?: string; error?: string; stale?: boolean };

function PayoutForm({ details, onCancel, onSaved, onReload }: {
  details: BankSummary | null;
  onCancel: () => void;
  onSaved: (message: string) => void;
  onReload: () => void;
}) {
  const [revision] = useState(details?.revision ?? 0);
  const [holder, setHolder] = useState(details?.accountHolderName ?? "");
  const [bank, setBank] = useState(details?.bankName ?? "");
  const [ifsc, setIfsc] = useState(details?.ifsc ?? "");
  const [result, save, pending] = useActionState(async (previous: SaveResult, form: FormData): Promise<SaveResult> => {
    try {
      const next = await saveParticipantPayoutDetails(previous, form);
      if (next.message) onSaved(next.message);
      return next;
    } catch {
      return { error: "We couldn’t confirm the save. Check your connection and reload your bank details before trying again.", stale: true };
    }
  }, {});

  return <Form className={styles.bankForm} action={save} autoComplete="off" aria-label="Payout bank details">
    <HiddenField name="expectedRevision" value={revision} />
    <fieldset disabled={pending || result.stale} className={styles.bankFields}>
      <legend>{details ? "Edit bank account" : "Add bank account"}</legend>
      <TextField label="Account holder name" name="accountHolderName" isRequired autoFocus minLength={2} maxLength={100}
        value={holder} onValueChange={setHolder} autoComplete="off" />
      <TextField label="Bank name" name="bankName" isRequired minLength={2} maxLength={100} value={bank} onValueChange={setBank} />
      <TextField label="Account number" name="accountNumber" type="password" inputMode="numeric" pattern="[0-9]{6,20}"
        minLength={6} maxLength={20} isRequired autoComplete="off"
        description={details ? "Re-enter the full number or enter a replacement account." : "Enter all 6–20 digits, including any leading zeros."} />
      <TextField label="Confirm account number" name="confirmAccountNumber" type="password" inputMode="numeric" pattern="[0-9]{6,20}"
        minLength={6} maxLength={20} isRequired autoComplete="off" />
      <TextField label="IFSC" name="ifsc" isRequired minLength={11} maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}"
        value={ifsc} onValueChange={value => setIfsc(value.toUpperCase())} autoCapitalize="characters" spellCheck="false"
        description="The 11-character code for your bank branch." />
      <SixDigitField type="password" name="currentPin" label="Current Nice Jobs PIN" autoComplete="current-password" isRequired
        description="Use the six-digit PIN you sign in with." />
    </fieldset>
    {result.error && <Feedback tone="danger">{result.error}</Feedback>}
    <div className={styles.bankActions}>
      {result.stale
        ? <Button type="button" color="primary" onPress={onReload}>Reload saved details</Button>
        : <SubmitButton color="primary" pending={pending} pendingLabel="Saving…">Save bank details</SubmitButton>}
      {!result.stale && <Button type="button" variant="bordered" isDisabled={pending} onPress={onCancel}>Cancel</Button>}
    </div>
  </Form>;
}

export function ParticipantPayoutEditor({ details }: { details: BankSummary | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [refreshing, startRefresh] = useTransition();
  const returnFocus = useRef(false);
  function close(refresh = false) {
    returnFocus.current = true;
    setEditing(false);
    if (refresh) startRefresh(() => router.refresh());
  }

  if (editing) return <PayoutForm details={details} onCancel={() => close()} onReload={() => close(true)}
    onSaved={success => { setMessage(success); close(true); }} />;

  return <div className={styles.bankOverview} aria-busy={refreshing}>
    <div className={styles.bankIdentity}>
      <strong>{details ? details.bankName : "No bank account saved"}</strong>
      <p>{details ? "Account ending in " + details.accountLast4 : "Add an Indian bank account for your INR payout details."}</p>
    </div>
    {details && <dl className={styles.bankFacts}>
      <div><dt>Account holder</dt><dd>{details.accountHolderName}</dd></div>
      <div><dt>IFSC</dt><dd>{details.ifsc}</dd></div>
    </dl>}
    {message && <Feedback tone="success">{message}</Feedback>}
    <div className={styles.bankActions}>
      <Button type="button" color="primary" isDisabled={refreshing} ref={(button: HTMLButtonElement | null) => {
        if (button && returnFocus.current && !refreshing) { button.focus(); returnFocus.current = false; }
      }} onPress={() => { setMessage(""); setEditing(true); }}>
        {details ? "Edit bank account" : "Add bank account"}
      </Button>
    </div>
  </div>;
}
