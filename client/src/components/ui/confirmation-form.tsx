"use client";
import { Form, type FormProps } from "@client/components/ui/form";
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@client/components/ui/primitives";

import { useRef, useState } from "react";

export function ConfirmationForm({ prompt, children, ...props }: FormProps & { prompt?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const submitter = useRef<HTMLButtonElement | HTMLInputElement | null>(null);
  const approved = useRef(false);
  const [open, setOpen] = useState(false);

  function confirmSubmission() {
    setOpen(false);
    if (!form.current) return;
    approved.current = true;
    try {
      form.current.requestSubmit(submitter.current ?? undefined);
    } finally {
      approved.current = false;
    }
  }

  return <>
    <Form method="post" {...props} ref={form} onSubmit={event => {
      if (!prompt || approved.current) return;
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
          <Button type="button" autoFocus variant="light" onPress={() => setOpen(false)}>Cancel</Button>
          <Button type="button" color="primary" onPress={confirmSubmission}>Confirm</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>}
  </>;
}
