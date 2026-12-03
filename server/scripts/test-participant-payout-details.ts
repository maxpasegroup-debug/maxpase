import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createParticipantPayoutDetails, PayoutDetailsError } from "@server/services/nicejobs/participant-payout-details";
import { RateLimitError } from "@server/services/security/rate-limit";

type SubmitForm = (fields: Record<string, string>, signedIn: boolean) => Promise<Response>;

export async function checkParticipantPayoutDetails(
  db: PrismaClient, userId: string, otherUserId: string, directorId: string, currentPin: string, submitForm: SubmitForm,
) {
  const service = createParticipantPayoutDetails(db);
  const input = {
    accountHolderName: "  Fixture Holder  ", bankName: "  Fixture Bank  ", accountNumber: "000018742913",
    confirmAccountNumber: "000018742913", ifsc: "abcd0123456", currentPin, expectedRevision: "0",
  };
  const events = () => db.auditEvent.findMany({
    where: { actorUserId: userId, action: "nicejobs.participant.payout_details_saved", result: "SUCCESS" },
  });
  const unavailable = (error: unknown) => error instanceof PayoutDetailsError && error.code === "UNAVAILABLE";
  const key = process.env.NICEJOBS_PAYOUT_DETAILS_KEY!;
  try {
    delete process.env.NICEJOBS_PAYOUT_DETAILS_KEY;
    await assert.rejects(service.read(userId), unavailable);
    await assert.rejects(service.save(userId, input), unavailable);
  } finally {
    process.env.NICEJOBS_PAYOUT_DETAILS_KEY = key;
  }

  assert.equal(await service.read(userId), null);
  assert.equal(await service.read(otherUserId), null);
  await assert.rejects(service.read(directorId));
  await assert.rejects(service.read("no-such-participant"));
  await assert.rejects(service.save(directorId, input), /Participant account unavailable/);
  const anonymous = await submitForm(input, false);
  assert.ok((await anonymous.json()).state.error);
  for (const invalid of [
    { accountHolderName: " " }, { bankName: "" }, { ifsc: "ABCD1123456" },
    { accountNumber: "12345", confirmAccountNumber: "12345" },
    { accountNumber: "12345A789", confirmAccountNumber: "12345A789" },
    { confirmAccountNumber: "000018742912" }, { expectedRevision: "-1" }, { currentPin: "abc123" },
  ]) {
    await assert.rejects(service.save(userId, { ...input, ...invalid }), PayoutDetailsError);
  }
  await assert.rejects(service.save(userId, { ...input, currentPin: "182645" }), /PIN/i);
  assert.equal(await service.read(userId), null);
  assert.equal((await events()).length, 0);

  // The server derives the owner from the signed-in session even if a form also sends a user ID.
  const saved = await submitForm({ ...input, userId: otherUserId }, true);
  assert.equal(saved.status, 200);
  assert.match(saved.headers.get("cache-control") ?? "", /no-store/);
  const result = await saved.json();
  assert.deepEqual(Object.keys(result.state), ["message"]);
  assert.deepEqual(result.revalidate.sort(), ["/gateway", "/sites/jobs/gateway"]);
  const created = await service.read(userId);
  assert.ok(created?.updatedAt instanceof Date);
  assert.deepEqual(created, {
    accountHolderName: "Fixture Holder", bankName: "Fixture Bank", ifsc: "ABCD0123456",
    accountLast4: "2913", updatedAt: created.updatedAt, revision: 1,
  });
  assert.equal(await service.read(otherUserId), null);
  const stored = await db.niceJobsPayoutDetail.findUniqueOrThrow({ where: { userId } });
  const ciphertext = Buffer.from(stored.encryptedDetails);
  assert.ok(ciphertext.length);
  for (const privateValue of [created.accountHolderName, created.bankName, created.ifsc, input.accountNumber, currentPin]) {
    assert.ok(!ciphertext.includes(privateValue), "Payout record contains plaintext");
    assert.ok(!JSON.stringify(result).includes(privateValue), "Form response contains bank details or PIN");
  }

  const replacement = { ...input, expectedRevision: "1", accountNumber: "002001898541", confirmAccountNumber: "002001898541" };
  const competing = ["Fixture North", "Fixture South"].map(bankName => ({ ...replacement, bankName }));
  const writes = await Promise.allSettled(competing.map(details => service.save(userId, details)));
  const winner = writes.findIndex(write => write.status === "fulfilled");
  assert.notEqual(winner, -1);
  const loser = writes[1 - winner];
  assert.ok(loser.status === "rejected" && loser.reason instanceof PayoutDetailsError && loser.reason.code === "CONFLICT");
  const stale = await submitForm(replacement, true);
  assert.equal((await stale.json()).state.stale, true);
  const updated = await service.read(userId);
  assert.equal(updated?.revision, 2);
  assert.equal(updated.bankName, competing[winner].bankName);
  assert.equal(updated.accountLast4, "8541");
  const audit = await events();
  assert.equal(audit.length, 2);
  assert.ok(audit.every(event => event.metadata === null));
  for (const value of [created.accountHolderName, created.bankName, updated.bankName, created.ifsc, input.accountNumber, replacement.accountNumber]) {
    assert.ok(!JSON.stringify(audit).includes(value), "Payout audit contains bank details");
  }
  await assert.rejects(service.save(userId, { ...replacement, expectedRevision: "2" }), RateLimitError);
  assert.deepEqual(await service.read(userId), updated);

  // A different participant can still save an independent account while the first participant is rate limited.
  await service.save(otherUserId, { ...input, accountNumber: "080045561726", confirmAccountNumber: "080045561726" });
  const other = await service.read(otherUserId);
  assert.equal(other?.revision, 1);
  assert.equal(other.accountLast4, "1726");
  assert.deepEqual(await service.read(userId), updated);

  try {
    process.env.NICEJOBS_PAYOUT_DETAILS_KEY = randomBytes(32).toString("base64");
    await assert.rejects(service.read(userId), unavailable);
    await assert.rejects(service.save(otherUserId, replacement), unavailable);
  } finally {
    process.env.NICEJOBS_PAYOUT_DETAILS_KEY = key;
  }
  assert.deepEqual(await service.read(userId), updated);
  assert.deepEqual(await service.read(otherUserId), other);

  // Authenticating the owner alongside the encrypted payload stops another user's revision-one record from being substituted.
  const otherRecord = await db.niceJobsPayoutDetail.findUniqueOrThrow({ where: { userId: otherUserId } });
  await db.niceJobsPayoutDetail.update({ where: { userId: otherUserId }, data: { encryptedDetails: stored.encryptedDetails } });
  try {
    await assert.rejects(service.read(otherUserId), unavailable);
  } finally {
    await db.niceJobsPayoutDetail.update({ where: { userId: otherUserId }, data: { encryptedDetails: otherRecord.encryptedDetails } });
  }
  console.log("Verified signed-in bank details, PIN and validation errors, masked summaries, encrypted storage, private audit, concurrent edits and participant isolation.");
}
