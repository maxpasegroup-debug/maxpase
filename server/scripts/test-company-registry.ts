import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { createNiceJobsControlPanel } from "@server/services/nicejobs/control-panel";
import { seedAiraCompany, seedAiraStructure } from "@server/services/domain/aira-seed";
import { initializeGroupStructure } from "@server/services/group/structure";

export async function checkCompanyRegistryEdits(db: PrismaClient, directorId: string, companyId: string, divisionId: string, otherDivisionId: string, brandId: string) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(url.protocol === "postgresql:" && ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/nicejobs_test_[0-9a-f]{32}$/.test(url.pathname));

  const registry = createNiceJobsControlPanel(db);
  const scope = { companyId, divisionId };
  const read = () => registry.companyRegistry(directorId, scope);
  const write = (command: Record<string, unknown>) => registry.updateRegistry(directorId, { ...scope, ...command });
  const createBrand = { kind: "create-brand", name: "Registry Test Studio", website: "https://studio.example.invalid", description: "Career Hub studio." };
  const actor = await db.user.findUniqueOrThrow({ where: { id: directorId } });
  const company = await db.organization.findUniqueOrThrow({ where: { id: companyId }, include: { company: true } });
  assert.ok(company.company);
  const originalBrand = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
  const before = await read();
  assert.equal(before.profile, null);
  assert.equal(before.brands.find(b => b.id === brandId)?.canEdit, false);
  assert.equal(before.canCreateBrand, false);

  const role = await db.role.create({ data: { name: "Company profile editor fixture", key: "registry-profile-test", organizationId: companyId } });
  const membership = await db.membership.upsert({
    where: { personId_organizationId_scopeKey: { personId: actor.personId!, organizationId: companyId, scopeKey: "organization" } },
    create: { personId: actor.personId!, organizationId: companyId, scope: "ORGANIZATION" }, update: {}
  });
  await db.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id } });
  async function grant(key: string) {
    await db.rolePermission.create({ data: { role: { connect: { id: role.id } }, permission: { connect: { key } } } });
  }
  async function revoke(key: string) {
    await db.rolePermission.deleteMany({ where: { roleId: role.id, permission: { key } } });
  }
  await grant("company.read");
  await grant("brand.read");
  const reader = await read();
  assert.ok(reader.profile);
  assert.equal(reader.profile.canEdit, false);
  const card = reader.brands.find(b => b.id === brandId);
  assert.ok(card);
  assert.equal(card.canEdit, false);
  assert.equal(reader.canCreateBrand, false);
  await assert.rejects(write(createBrand));

  const expectedDetails = { displayName: "Career Hub Operations", legalName: "Career Hub Company Limited", shortName: "Career Hub",
    companyType: "Private limited", country: "India", region: "Kerala", description: "Manages the Career Hub participant programmes." };
  const companyDetails = { kind: "company", ...expectedDetails };
  const brandDetails = { kind: "brand", brandId, name: "Career Programmes", description: "Participant career programmes.", website: "https://programmes.example.invalid/path" };

  await grant("company.manage");
  const editor = await read();
  assert.ok(editor.profile?.canEdit);
  assert.equal(editor.brands.find(b => b.id === brandId)?.canEdit, false);
  await revoke("company.manage");
  await assert.rejects(write({ ...companyDetails, expected: editor.profile.expected }), /editing is unavailable/i);
  await grant("company.manage");
  await write({ ...companyDetails, expected: editor.profile.expected });
  await assert.rejects(write({ ...companyDetails, expected: editor.profile.expected, displayName: "Stale edit" }), /changed/i);
  const savedCompany = await db.organization.findUniqueOrThrow({ where: { id: companyId }, include: { company: true } });
  assert.ok(savedCompany.company);
  assert.equal(savedCompany.name, expectedDetails.displayName);
  assert.equal(savedCompany.description, expectedDetails.description);
  for (const [key, value] of Object.entries(expectedDetails)) assert.equal(savedCompany.company[key as keyof typeof expectedDetails], value);
  assert.deepEqual([savedCompany.id, savedCompany.slug, savedCompany.type, savedCompany.status, savedCompany.parentId],
    [company.id, company.slug, company.type, company.status, company.parentId]);
  const profile = savedCompany.company;
  assert.deepEqual([profile.id, profile.organizationId, profile.groupId, profile.identifiers, profile.metadata, profile.status],
    [company.company.id, company.company.organizationId, company.company.groupId, company.company.identifiers, company.company.metadata, company.company.status]);

  await grant("brand.manage");
  const full = await read();
  assert.ok(full.profile?.canEdit);
  assert.ok(full.canCreateBrand);
  const brand = full.brands.find(row => row.id === brandId);
  assert.ok(brand?.canEdit);
  await revoke("brand.manage");
  await assert.rejects(write({ ...brandDetails, expected: brand.expected }), /editing is unavailable/i);
  await assert.rejects(write(createBrand));
  await grant("brand.manage");
  const hiddenBrand = await db.brand.create({ data: { organizationId: companyId, name: "Other division", slug: "registry-hidden" } });
  await db.product.create({ data: { organizationId: companyId, divisionId: otherDivisionId, name: "Other division product", slug: "registry-hidden-product", brandId: hiddenBrand.id } });
  const foreign = await db.organization.create({ data: { type: "COMPANY", parentId: company.parentId, name: "Other company", slug: "registry-other-company",
    company: { create: { groupId: profile.groupId, displayName: "Other company" } } } });
  const foreignBrand = await db.brand.create({ data: { organizationId: foreign.id, slug: "nice-jobs", name: "Other company's brand" } });
  assert(!(await read()).brands.some(b => b.id === hiddenBrand.id || b.id === foreignBrand.id));
  const otherRole = await db.role.findFirstOrThrow({ where: { key: "registry-test-reader", organizationId: otherDivisionId } });
  const commandPermission = await db.permission.findUniqueOrThrow({ where: { key: "nicejobs.command.read" } });
  const grantInOtherDivision = { roleId: otherRole.id, permissionId: commandPermission.id };
  await db.rolePermission.upsert({ where: { roleId_permissionId: grantInOtherDivision }, create: grantInOtherDivision, update: {} });
  const otherScope = await registry.companyRegistry(directorId, { companyId, divisionId: otherDivisionId });
  assert.equal(otherScope.canCreateBrand, false);
  await assert.rejects(write({ ...createBrand, divisionId: otherDivisionId }));
  await assert.rejects(write({ ...createBrand, companyId: foreign.id }));
  await assert.rejects(write({ ...createBrand, name: "   " }));
  await assert.rejects(write({ ...createBrand, website: "ftp://files.example.invalid" }));
  await assert.rejects(write({ ...createBrand, parentBrandId: foreignBrand.id }));
  assert.equal(await db.brand.count({ where: { name: createBrand.name } }), 0);
  const attempts = await Promise.allSettled([write(createBrand), write(createBrand)]);
  assert.equal(attempts.filter(attempt => attempt.status === "fulfilled").length, 1);
  await assert.rejects(write({ ...createBrand, name: createBrand.name.toUpperCase() }), /name is unavailable/i);
  const created = await db.brand.findFirstOrThrow({ where: { organizationId: companyId, name: createBrand.name } });
  assert.ok(created.slug);
  assert.equal(created.website, createBrand.website);
  assert.equal(created.description, createBrand.description);
  assert.equal(created.status, "ACTIVE");
  assert.ok((await read()).brands.find(b => b.id === created.id)?.canEdit);
  assert(!(await registry.companyRegistry(directorId, { companyId, divisionId: otherDivisionId })).brands.some(b => b.id === created.id));
  assert.equal(await db.auditEvent.count({ where: { organizationId: companyId, actorUserId: directorId, entityId: created.id, action: "nicejobs.registry.brand.created", result: "SUCCESS" } }), 1);
  const otherBrand = otherScope.brands.find(b => b.id === hiddenBrand.id);
  assert.ok(otherBrand?.canEdit);
  await assert.rejects(write({ ...brandDetails, expected: otherBrand.expected, brandId: hiddenBrand.id }), /Brand unavailable/i);
  await db.brand.update({ where: { id: hiddenBrand.id }, data: { status: "ARCHIVED" } });
  const archived = (await registry.companyRegistry(directorId, { companyId, divisionId: otherDivisionId })).brands.find(b => b.id === hiddenBrand.id);
  assert.ok(archived && !archived.canEdit);
  await assert.rejects(write({ ...brandDetails, divisionId: otherDivisionId, brandId: hiddenBrand.id, expected: archived.expected }), /Brand unavailable/i);
  await assert.rejects(write({ ...brandDetails, expected: foreignBrand.updatedAt.toISOString(), companyId: foreign.id, brandId: foreignBrand.id }), /Company unavailable/i);
  await assert.rejects(write({ ...companyDetails, companyId: foreign.id, expected: full.profile.expected }), /Company unavailable/i);
  await assert.rejects(write({ ...brandDetails, expected: brand.expected, website: "ftp://files.example.invalid" }));
  await assert.rejects(write({ ...brandDetails, expected: brand.expected, slug: "replace-hr-brand" }));
  await write({ ...brandDetails, expected: brand.expected });
  await assert.rejects(write({ ...brandDetails, expected: brand.expected, name: "Stale brand" }), /changed/i);

  const savedBrand = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
  assert.deepEqual([savedBrand.name, savedBrand.description, savedBrand.website], [brandDetails.name, brandDetails.description, brandDetails.website]);
  assert.deepEqual([savedBrand.id, savedBrand.slug, savedBrand.organizationId, savedBrand.parentBrandId, savedBrand.metadata, savedBrand.status],
    [originalBrand.id, originalBrand.slug, originalBrand.organizationId, originalBrand.parentBrandId, originalBrand.metadata, originalBrand.status]);
  const updated = await read();
  assert.equal(updated.profile?.displayName, expectedDetails.displayName);
  assert.equal(updated.brands.find(b => b.id === brandId)?.name, brandDetails.name);
  const currentBrand = updated.brands.find(b => b.id === brandId)!;
  await write({ ...companyDetails, expected: updated.profile!.expected });
  await write({ ...brandDetails, expected: currentBrand.expected });
  const unchanged = await read();
  assert.equal(unchanged.profile?.expected, updated.profile!.expected);
  assert.equal(unchanged.brands.find(b => b.id === brandId)?.expected, currentBrand.expected);
  assert.equal((await db.brand.findUniqueOrThrow({ where: { id: hiddenBrand.id } })).name, hiddenBrand.name);
  assert.equal((await db.brand.findUniqueOrThrow({ where: { id: foreignBrand.id } })).name, foreignBrand.name);
  assert.equal((await db.companyProfile.findUniqueOrThrow({ where: { organizationId: foreign.id } })).displayName, "Other company");

  const actions = ["nicejobs.registry.company.updated", "nicejobs.registry.brand.updated"];
  const audit = await db.auditEvent.findMany({ where: { actorUserId: directorId, organizationId: companyId, result: "SUCCESS", action: { in: actions } } });
  assert.deepEqual(audit.map(a => a.action).sort(), [...actions].sort());
  assert.ok(audit.every(a => a.actorPersonId === actor.personId && JSON.parse(a.metadata!).divisionId === divisionId));
  assert.equal(audit.find(a => a.action === actions[0])?.entityId, profile.id);
  assert.equal(audit.find(a => a.action === actions[1])?.entityId, brandId);

  await write({ ...companyDetails, expected: updated.profile!.expected, description: "" });
  await db.$transaction(async tx => { await seedAiraCompany(tx); await seedAiraStructure(tx, companyId); });
  const reseeded = await read();
  assert.equal(reseeded.profile?.displayName, expectedDetails.displayName);
  assert.equal(reseeded.profile?.description, null);
  // Initialization also reparents brands. Roll it back to preserve the HR hierarchy for the appointment tests.
  const rollback = new Error("Initialized registry verified");
  await assert.rejects(db.$transaction(async tx => {
    await initializeGroupStructure(tx);
    const initialized = await tx.organization.findUniqueOrThrow({ where: { id: companyId }, include: { company: true } });
    const initializedBrand = await tx.brand.findUniqueOrThrow({ where: { id: brandId } });
    assert.equal(initialized.name, expectedDetails.displayName);
    assert.equal(initialized.company?.displayName, expectedDetails.displayName);
    assert.equal(initialized.company?.legalName, expectedDetails.legalName);
    assert.equal(initialized.company?.description, null);
    assert.equal(initializedBrand.name, brandDetails.name);
    assert.equal(initializedBrand.website, brandDetails.website);
    throw rollback;
  }, { timeout: 30_000 }), error => error === rollback);
  await assert.rejects(db.$transaction(async tx => {
    await tx.brand.update({ where: { id: brandId }, data: { name: "Unrecognized fixture name" } });
    await initializeGroupStructure(tx);
  }, { timeout: 30_000 }), /brand identity conflicts/i);
  console.log("Verified scoped company and brand updates, field preservation, stale saves, audit history, and reseeding.");
}
