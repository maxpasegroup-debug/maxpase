"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert, Trash2 } from "lucide-react";
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@client/components/ui/primitives";
import { Form } from "@client/components/ui/form";
import { SixDigitField } from "@client/components/ui/form-fields";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";
import { updateRegistryDetails } from "@server/view-actions/ssr-function";
import styles from "./registry-card.module.css";

export function DirectoryDelete({ type, id, name, expected, scope }: {
  type: "brand" | "division"; id: string; name: string; expected: string;
  scope: { companyId: string; divisionId?: string; realm: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [pending, transition] = useTransition();
  return <>
    <Button type="button" variant="light" size="sm" className={styles.deleteAction} aria-haspopup="dialog"
      aria-label={`Delete ${type} ${name}`} isDisabled={pending}
      onPress={() => { setError(""); setStale(false); setOpen(true); }}>
      <Trash2 size={15} aria-hidden="true"/> Delete
    </Button>
    <Modal isOpen={open} onOpenChange={next => { if (!pending) setOpen(next); }} placement="center" hideCloseButton>
      <ModalContent>
        <ModalHeader>Delete {type}?</ModalHeader>
        <Form method="post" aria-label={`Confirm deletion of ${name}`} aria-busy={pending} onSubmit={event => {
          event.preventDefault();
          if (pending || stale) return;
          const form = new FormData(event.currentTarget);
          event.currentTarget.reset();
          form.set("kind", "delete-" + type);
          form.set("recordId", id);
          form.set("expected", expected);
          form.set("realm", scope.realm);
          form.set("companyId", scope.companyId);
          if (scope.divisionId) form.set("divisionId", scope.divisionId);
          transition(async () => {
            try {
              const result = await updateRegistryDetails({}, form);
              if (result.message) { setOpen(false); router.refresh(); }
              else { setError(result.error ?? "Deletion could not be confirmed."); setStale(Boolean(result.stale)); }
            } catch { setError("Deletion could not be confirmed. Reload the directory to check its status."); setStale(true); }
          });
        }}>
          <ModalBody>
            <div className={styles.deleteWarning}><TriangleAlert size={18} aria-hidden="true"/>
              <p><strong>{name}</strong> will be archived and removed from the active {type === "division" ? "divisions" : "brands"} list. Its history will be preserved.</p>
            </div>
            <SixDigitField name="currentPin" type="password" label="Your six-digit login PIN" autoComplete="current-password"
              isRequired autoFocus isDisabled={pending || stale}/>
            {error && <Feedback tone="danger">{error}</Feedback>}
          </ModalBody>
          <ModalFooter>
            <Button type="button" variant="light" isDisabled={pending} onPress={() => setOpen(false)}>Cancel</Button>
            {stale ? <Button type="button" onPress={() => { setOpen(false); router.refresh(); }}>Reload directory</Button> :
              <SubmitButton color="danger" pending={pending} pendingLabel="Deleting…">Delete {type}</SubmitButton>}
          </ModalFooter>
        </Form>
      </ModalContent>
    </Modal>
  </>;
}
