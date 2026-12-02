"use client";

import { Button } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";

export default function PageError() {
  return <main className="public-page">
    <div>
      <Feedback tone="danger">Something went wrong. Refresh the page to see the latest information.</Feedback>
      <Button color="primary" onPress={() => window.location.reload()}>Refresh page</Button>
    </div>
  </main>;
}
