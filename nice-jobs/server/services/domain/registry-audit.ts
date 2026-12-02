import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

export const registryActions = { company: "nicejobs.registry.company.updated", brand: "nicejobs.registry.brand.updated" } as const;
type Field = "displayName" | "legalName" | "name" | "website" | "description";

// An initializer can preserve an administrator's exact edit while still rejecting unexpected identities.
export function registryFieldStamp(field: Field, value: string | null) {
  return createHash("sha256").update(JSON.stringify([field, value])).digest("hex");
}

export async function confirmsRegistryField(db: Prisma.TransactionClient, kind: keyof typeof registryActions, organizationId: string, entityId: string, field: Field, value: string | null) {
  const key = `${field}Stamp`;
  const event = await db.auditEvent.findFirst({ where: { organizationId, entityId, action: registryActions[kind], entityType: kind === "company" ? "CompanyProfile" : "Brand", result: "SUCCESS", actorUserId: { not: null }, metadata: { contains: `"${key}":` } }, select: { metadata: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  if (!event?.metadata) return false;
  try { return JSON.parse(event.metadata)?.[key] === registryFieldStamp(field, value); }
  catch { return false; }
}
