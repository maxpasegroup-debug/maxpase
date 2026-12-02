"use client";

import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";

export default function GatewayError({ reset }: { reset: () => void }) {
  return <section className="public-page"><div>
    <Feedback tone="danger"><h1>Gateway temporarily unavailable</h1></Feedback>
    <Button color="primary" type="button" onPress={reset}>Try again</Button>
  </div></section>;
}
