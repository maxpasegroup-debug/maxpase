"use client";
import { TextAreaField } from "@client/components/ui/form-fields";
import { Button, Card, CardBody } from "@client/components/ui/primitives";

import { useState } from "react";

type Props = { instruction: string; outcome: string | null; evidence: string | null; feedback?: string | null };

export function RoleplayRehearsal({ instruction, outcome, evidence, feedback }: Props) {
  const [response, setResponse] = useState("");
  const [reviewing, setReviewing] = useState(false);
  return <Card as="section" shadow="none" aria-label="Private roleplay rehearsal"><CardBody className="gap-3">
    <h3>Rehearse this conversation</h3><p>{instruction}</p>
    <TextAreaField label="Your practice response" value={response} maxLength={2400} onValueChange={value => { setResponse(value); setReviewing(false); }}
      description="This draft stays on this screen. Submit your evidence in the activity when you are ready." />
    <Button type="button" variant="bordered" isDisabled={response.trim().length === 0 || reviewing} onPress={() => setReviewing(true)}>Check against the lesson</Button>
    {reviewing && <div role="status"><h4>Review your response</h4>
      {outcome && <p><strong>Expected outcome</strong> · {outcome}</p>}
      {feedback && <p><strong>Your reviewer’s feedback</strong> · {feedback}</p>}
      <p>Which sentence in your response demonstrates the expected skill? Revise any claim you cannot support with the lesson material.</p>
      {evidence && <p><strong>Evidence for your reviewer</strong> · {evidence}</p>}
    </div>}
  </CardBody></Card>;
}
