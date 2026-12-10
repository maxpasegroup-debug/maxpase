"use client";
import { Form, type FormProps } from "@client/components/ui/form";
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@client/components/ui/primitives";

import { useCallback, useRef, useState } from "react";

export function ConfirmationForm({ prompt, confirmLabel = "Confirm", children, onSubmit, ...props }: FormProps & {
  prompt?: string;
  confirmLabel?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const submitter = useRef<HTMLButtonElement | HTMLInputElement | null>(null);
  const approved = useRef(false);
  const [open, setOpen] = useState(false);

  const cancelButtonRef = useCallback((button: HTMLButtonElement | null) => {
    if (button) return;
    // A form submission opens this dialog without a HeroUI dialog trigger.
    // Restore focus after the closing animation releases the focus trap.
    const trigger = submitter.current;
    requestAnimationFrame(() => {
      if (trigger?.isConnected && !trigger.disabled && document.activeElement === document.body) {
        trigger.focus({ preventScroll: true });
      }
    });
  }, []);

  function confirmSubmission() {
    setOpen(false);
    if (!form.current) return;
    const button = submitter.current;
    submitter.current = null;
    approved.current = true;
    try {
      form.current.requestSubmit(button ?? undefined);
    } finally {
      approved.current = false;
    }
  }

  return <>
    <Form method="post" {...props} ref={form} onSubmit={event => {
      if (!prompt || approved.current) return onSubmit?.(event);
      event.preventDefault();
      const button = (event.nativeEvent as SubmitEvent).submitter;
      submitter.current = button instanceof HTMLButtonElement || button instanceof HTMLInputElement ? button : null;
      setOpen(true);
    }}>{children}</Form>
    {prompt && <Modal isOpen={open} onOpenChange={setOpen} hideCloseButton>
      <ModalContent>
        <ModalHeader>Confirm action</ModalHeader>
        <ModalBody>{prompt}</ModalBody>
        <ModalFooter>
          <Button ref={cancelButtonRef} type="button" autoFocus variant="light" onPress={() => setOpen(false)}>Cancel</Button>
          <Button type="button" color="primary" onPress={confirmSubmission}>{confirmLabel}</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>}
  </>;
}
