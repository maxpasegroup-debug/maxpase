import { expect, it, vi } from "vitest";
import { selectParticipantAnswer } from "@server/services/sia/participant-answer";
import type { SiaResponse } from "@server/services/sia/registry";
const recorded:SiaResponse = {facts:[{label:"Current task",value:"Read the brief",source:"task"}],actions:["Review your follow-ups"],context:{},limitations:[],signals:[],recommendations:[],approvals:[],provider:"deterministic",calculatedAt:"2026-11-01T00:00:00Z"};
it("selects only a preauthorized fact or action, including for invalid or unavailable model output", async () => {
  const transport = vi.fn().mockResolvedValue(new Response(JSON.stringify({message:{content:'{"index":80}'}})));
  const result = await selectParticipantAnswer(recorded,"follow-ups","local",transport);
  expect(result.context.participantAnswer).toBe("Review your follow-ups");
  expect(transport.mock.calls[0][0]).toBe("http://127.0.0.1:11434/api/chat");
  transport.mockResolvedValue(new Response(JSON.stringify({message:{content:'{"index":0}'}})));
  expect((await selectParticipantAnswer(recorded,"what next","local",transport)).context.participantAnswer).toBe("Current task · Read the brief");
});
