"use client";
import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";
export default function ErrorView({ reset }: { reset: () => void }) { return <section><h1>Nice Jobs is temporarily unavailable</h1><Feedback tone="danger">No successful change is confirmed. Refresh before retrying.</Feedback><Button color="primary" onPress={reset}>Retry</Button></section>; }
