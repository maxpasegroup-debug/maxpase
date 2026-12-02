type Fields = Record<string, unknown>;
const immutableFields: Record<string, string[]> = {
  NiceJobsWallet: ["assignmentId", "currency", "assignment"],
  NiceJobsWalletAdjustment: ["walletId", "wallet", "policyVersionId", "policyVersion", "direction", "amountMinor", "reason", "description", "privateNote", "creatorUserId", "creator"],
  NiceJobsIncentiveEarning: ["assignmentId", "assignment", "policyId", "policy", "policyVersionId", "policyVersion", "snapshotId", "snapshot", "admissionId", "admission", "periodStart", "periodEnd", "currency", "amountMinor", "eligibility", "calculation", "creatorUserId", "creator"],
  NiceJobsSettlementStatement: ["periodId", "period", "walletId", "wallet", "currency", "amountMinor", "snapshot"]
};
const publishedMaterial: Record<string, string[]> = {
  NiceJobsIncentiveVersion: ["definition", "currency", "policyId", "policy", "number", "effectiveAt", "expiresAt", "ownerUserId", "owner", "reviewerUserId", "reviewer", "reviewedAt", "publishedAt"],
  NiceJobsAutomationVersion: ["definition", "ruleId", "rule", "number", "reviewedByUserId", "reviewedByPersonId", "reviewedAt", "publishedAt"]
};
export function guardWrite(model: string, operation: string, args: Fields) {
  if (!["update", "updateMany", "upsert", "delete", "deleteMany"].includes(operation)) return args;
  if (model === "NiceJobsPaymentReceipt" || model === "NiceJobsWalletLedger" || (model === "NiceJobsPayoutIntent" && !operation.startsWith("delete"))) throw new Error("Financial entry is immutable");
  const data = (args.data ?? args.update ?? {}) as Fields;
  if (immutableFields[model]?.some(field => field in data)) throw new Error("Financial source is immutable");
  const filters: Fields[] = [];
  if (model === "NiceJobsSettlementStatement" && "status" in data) filters.push({ status: { notIn: ["APPROVED", "VOIDED"] } });
  if (publishedMaterial[model]?.some(field => field in data && data[field] !== undefined) || (model === "NiceJobsAutomationVersion" && operation.startsWith("delete"))) filters.push({ publishedAt: null });
  if (!filters.length) return args;
  const where = (args.where ?? {}) as Fields;
  return { ...args, where: { ...where, AND: [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), ...filters] } };
}
