import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { createAdminHistory } from "@server/services/nicejobs/admin-history";

export async function checkAdminHistory(db: PrismaClient, userId: string, companyId: string, divisionId: string, otherDivision: string) {
  const history = createAdminHistory(db);
  const scope = { companyId, divisionId, limit: 1 };
  const first = await history.admissions(userId, scope);
  assert.equal(first.records.length, 1);
  assert.ok(first.nextCursor);
  const second = await history.admissions(userId, { ...scope, cursor: first.nextCursor });
  assert.equal(second.records.length, 1);
  assert.notEqual(first.records[0].id, second.records[0].id);
  const filtered = await history.admissions(userId, { ...scope, search: first.records[0].externalAdmissionId, status: first.records[0].status });
  assert.equal(filtered.records[0]?.id, first.records[0].id);
  const linked = await history.admissions(userId, { ...scope, enquiry: "LINKED" });
  assert.ok(linked.records[0]?.enquiryId);
  const withEvidence = await history.admissions(userId, { ...scope, evidence: "VERIFIED" });
  assert.ok(withEvidence.records[0]?.sourceEvents.length);
  const withoutEvidence = await history.admissions(userId, { ...scope, evidence: "MISSING" });
  assert.equal(withoutEvidence.records[0]?.sourceEvents.length, 0);
  const financeOnly = await history.admissions(userId, { divisionId: otherDivision });
  assert.deepEqual(financeOnly.records, []);
  assert.equal(financeOnly.canFilterEnquiries, false);
  await assert.rejects(history.admissions(userId, { divisionId: otherDivision, enquiry: "LINKED" }), /unavailable/i);
  await assert.rejects(history.admissions(userId, { divisionId: otherDivision, admissionQueue: "pending" }), /unavailable/i);

  const audit = await history.audit(userId, { ...scope, result: "SUCCESS", search: "nicejobs.admission" });
  assert.ok(audit.records[0]?.action.startsWith("nicejobs.admission"));
  assert.equal(audit.records[0].result, "SUCCESS");
  assert.ok(audit.nextCursor);
  const older = await history.audit(userId, { ...scope, search: "nicejobs.admission", result: "SUCCESS", cursor: audit.nextCursor });
  assert.ok(older.records.length && older.records[0].id !== audit.records[0].id);
  assert.ok(!("metadata" in audit.records[0]) && !("ipAddress" in audit.records[0]));
  await assert.rejects(history.audit(userId, { divisionId: otherDivision }), /unavailable/i);
  await assert.rejects(history.audit(userId, { ...scope, cursor: "malformed" }));
  console.log("Verified scoped admissions, evidence and audit history, search and cursor pagination.");
}
