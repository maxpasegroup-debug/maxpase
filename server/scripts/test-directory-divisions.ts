import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { hashJobsPin } from "@server/services/auth/jobs-pin";
import { securityKey } from "@server/services/security/rate-limit";
import { createRegistryDetails } from "@server/services/nicejobs/registry-details";
import { createNiceJobsService } from "@server/services/nicejobs/service";

export async function checkDirectoryDivisions(db: PrismaClient, actor: string, roleId: string, companyId: string, careerId: string, brandId: string) {
  const registry = createRegistryDetails(db);
  const directory = () => registry.companyRegistry(actor, { companyId });
  const write = (command: Record<string, unknown>) => registry.updateRegistry(actor, { companyId, ...command });
  const create = (name: string) => write({ kind: "create-division", name });
  assert.equal((await directory()).canCreateDivision, false);
  await assert.rejects(create("Outreach"));
  const person = await db.user.findUniqueOrThrow({ where: { id: actor } });
  const parentRole = await db.role.create({ data: { organizationId: companyId, key: "directory-posting", name: "Posting",
    permissions: { create: { permission: { connect: { key: "nicejobs.job.create" } } } } } });
  await db.membership.create({ data: { personId: person.personId!, organizationId: companyId, roles: { create: { roleId: parentRole.id } } } });
  for (const key of ["nicejobs.job.create", "company.manage", "nicejobs.staff.access.manage", "brand.read", "brand.manage"]) {
    await db.rolePermission.create({ data: { role: { connect: { id: roleId } }, permission: { connect: { key } } } });
  }
  assert.equal((await directory()).canCreateDivision, true);
  await assert.rejects(write({ kind: "create-division", divisionId: careerId, name: "Outside filter" }));
  await assert.rejects(write({ kind: "create-division", companyId: "unrelated", name: "Foreign" }));
  const jobs = createNiceJobsService(db);
  await create("Field  Operations");
  const division = (await directory()).divisions.find(row => row.name === "Field Operations")!;
  assert.ok(division.canDelete);
  const original = await db.organization.findUniqueOrThrow({ where: { id: division.id } });
  assert.equal(original.parentId, companyId);
  assert.equal(original.type, "DIVISION");
  await assert.rejects(create("FIELD OPERATIONS"), /name is unavailable/);
  assert.equal((await jobs.addBusinessArea(actor, "field operations")).id, division.id);
  assert.equal((await jobs.options(actor)).createIds.includes(division.id), true);
  const concurrent = await Promise.allSettled([create("Field Services"), create("Field Services")]);
  assert.equal(concurrent.filter(item => item.status === "fulfilled").length, 1);
  await write({ kind: "create-brand", name: "Outreach services" });
  const brand = (await directory()).brands.find(row => row.name === "Outreach services")!;
  assert.ok(brand.canDelete);
  assert.equal((await directory()).divisions.find(row => row.id === careerId)?.canDelete, false);
  assert.equal((await directory()).brands.find(row => row.id === brandId)?.canDelete, false);

  process.env.NICEJOBS_PIN_PEPPER = randomBytes(48).toString("hex");
  const currentPin = String(randomInt(1000000)).padStart(6, "0");
  const wrongPin = currentPin === "000000" ? "000001" : "000000";
  await db.user.update({ where: { id: actor }, data: { jobsPinHash: await hashJobsPin(currentPin) } });
  const deleteDivision = { kind: "delete-division", recordId: division.id, expected: division.expected, currentPin };
  const deleteBrand = { kind: "delete-brand", recordId: brand.id, expected: brand.expected, currentPin };
  const key = securityKey("nicejobs:directory-delete:pin", actor);
  const resetBudget = () => db.securityRateBucket.deleteMany({ where: { key } });
  await assert.rejects(write({ ...deleteBrand, currentPin: undefined }));
  for (let i = 0; i < 5; i++) await assert.rejects(write({ ...deleteDivision, currentPin: wrongPin }), /login PIN/);
  await assert.rejects(write(deleteDivision), /too many requests/i);
  assert.equal((await db.organization.findUniqueOrThrow({ where: { id: division.id } })).status, "ACTIVE");
  await resetBudget();
  await assert.rejects(write({ ...deleteDivision, recordId: careerId }), /unavailable/);
  await assert.rejects(write({ ...deleteBrand, recordId: brandId }), /unavailable/);
  await assert.rejects(write({ ...deleteBrand, currentPin: wrongPin }), /login PIN/);
  await assert.rejects(write({ ...deleteDivision, expected: "stale" }), /changed/);
  const audience = await db.niceJobsRecipientGroup.create({ data: { companyId, organizationId: division.id, name: "Outreach team", kind: "DIVISION", divisionIds: [division.id] } });
  await assert.rejects(write(deleteDivision), /linked work/);
  await db.niceJobsRecipientGroup.update({ where: { id: audience.id }, data: { archivedAt: new Date() } });
  await resetBudget();
  const child = await db.brand.create({ data: { name: "Child", slug: "child", parentBrandId: brand.id, organizationId: companyId } });
  await assert.rejects(write(deleteBrand), /linked work/);
  await db.brand.update({ where: { id: child.id }, data: { parentBrandId: null } });
  await write(deleteDivision);
  await write(deleteBrand);
  const after = await directory();
  assert.ok(!after.divisions.some(row => row.id === division.id));
  assert.equal(after.brands.find(row => row.id === brand.id)?.status, "ARCHIVED");
  assert.equal((await db.organization.findUniqueOrThrow({ where: { id: division.id } })).status, "ARCHIVED");
  assert.equal(await db.auditEvent.count({ where: { entityId: { in: [division.id, brand.id] }, action: { in: ["nicejobs.registry.division.archived", "nicejobs.registry.brand.archived"] } } }), 2);
  console.log("Verified division creation, scope, duplicate handling, PIN checks, rate limiting, protected and linked records, archival and audit history.");
}
