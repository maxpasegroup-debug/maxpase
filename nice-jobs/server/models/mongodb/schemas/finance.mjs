import { collection, link, index, Int32, createId } from "../schema.mjs";

export const NiceJobsIncentivePolicy = collection("NiceJobsIncentivePolicy", {
  writeSequence: { type: Int32, required: true, default: 0 },
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  divisionId: { type: String, required: true },
  jobVersionId: { type: String, required: true },
  name: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsIncentivePolicy, "company", "Organization", "companyId", "incentivePolicies");
link(NiceJobsIncentivePolicy, "division", "Organization", "divisionId", "divisionIncentivePolicies");
link(NiceJobsIncentivePolicy, "jobVersion", "NiceJobsVersion", "jobVersionId", "incentivePolicies");
index(NiceJobsIncentivePolicy, ["companyId", "divisionId", "jobVersionId", "_id"]);

export const NiceJobsIncentiveVersion = collection("NiceJobsIncentiveVersion", {
  _id: { type: String, alias: "id", required: true, default: createId },
  policyId: { type: String, required: true },
  number: { type: Int32, required: true },
  revision: { type: Int32, required: true, default: 0 },
  status: { type: String, required: true, default: "DRAFT" },
  ownerUserId: { type: String, required: true },
  reviewerUserId: { type: String },
  reviewedAt: { type: Date },
  currency: { type: String, required: true },
  effectiveAt: { type: Date, required: true },
  expiresAt: { type: Date },
  definition: { type: String, required: true },
  publishedAt: { type: Date },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsIncentiveVersion, "policy", "NiceJobsIncentivePolicy", "policyId", "versions");
link(NiceJobsIncentiveVersion, "owner", "User", "ownerUserId", "incentiveVersions");
link(NiceJobsIncentiveVersion, "reviewer", "User", "reviewerUserId", "reviewedIncentiveVersions");
index(NiceJobsIncentiveVersion, ["policyId", "number"], { unique: true });
index(NiceJobsIncentiveVersion, ["policyId", "status", "effectiveAt", "_id"]);

export const NiceJobsIncentiveEarning = collection("NiceJobsIncentiveEarning", {
  _id: { type: String, alias: "id", required: true, default: createId },
  assignmentId: { type: String, required: true },
  policyId: { type: String, required: true },
  policyVersionId: { type: String, required: true },
  snapshotId: { type: String },
  admissionId: { type: String },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
  currency: { type: String, required: true },
  amountMinor: { type: BigInt },
  eligibility: { type: String, required: true },
  calculation: { type: String, required: true },
  status: { type: String, required: true, default: "CALCULATED" },
  revision: { type: Int32, required: true, default: 0 },
  requestId: { type: String },
  creatorUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsIncentiveEarning, "assignment", "NiceJobsAssignment", "assignmentId", "incentiveEarnings");
link(NiceJobsIncentiveEarning, "policy", "NiceJobsIncentivePolicy", "policyId", "earnings");
link(NiceJobsIncentiveEarning, "policyVersion", "NiceJobsIncentiveVersion", "policyVersionId", "earnings");
link(NiceJobsIncentiveEarning, "snapshot", "NiceJobsPerformanceSnapshot", "snapshotId", "incentiveEarnings");
link(NiceJobsIncentiveEarning, "admission", "NiceJobsAdmission", "admissionId", "incentiveEarning", { one: true });
link(NiceJobsIncentiveEarning, "request", "OperationalRequest", "requestId", "incentiveEarning", { one: true });
link(NiceJobsIncentiveEarning, "creator", "User", "creatorUserId", "incentiveEarnings");
index(NiceJobsIncentiveEarning, ["admissionId"], { unique: true });
index(NiceJobsIncentiveEarning, ["requestId"], { unique: true });
index(NiceJobsIncentiveEarning, ["assignmentId", "policyId", "periodStart", "periodEnd"], { unique: true, partialFilterExpression: { snapshotId: { $type: "string" } } });
index(NiceJobsIncentiveEarning, ["assignmentId", "status", "currency", "_id"]);
index(NiceJobsIncentiveEarning, ["policyVersionId", "status", "_id"]);

export const NiceJobsWallet = collection("NiceJobsWallet", {
  _id: { type: String, alias: "id", required: true, default: createId },
  assignmentId: { type: String, required: true },
  currency: { type: String, required: true },
  status: { type: String, required: true, default: "OPEN" },
  revision: { type: Int32, required: true, default: 0 },
  creatorUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsWallet, "assignment", "NiceJobsAssignment", "assignmentId", "wallets");
link(NiceJobsWallet, "creator", "User", "creatorUserId", "wallets");
index(NiceJobsWallet, ["assignmentId", "currency"], { unique: true });

export const NiceJobsWalletAdjustment = collection("NiceJobsWalletAdjustment", {
  _id: { type: String, alias: "id", required: true, default: createId },
  walletId: { type: String, required: true },
  policyVersionId: { type: String, required: true },
  direction: { type: String, required: true },
  amountMinor: { type: BigInt, required: true },
  reason: { type: String, required: true },
  description: { type: String, required: true },
  privateNote: { type: String },
  status: { type: String, required: true, default: "DRAFT" },
  revision: { type: Int32, required: true, default: 0 },
  requestId: { type: String },
  creatorUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsWalletAdjustment, "wallet", "NiceJobsWallet", "walletId", "adjustments");
link(NiceJobsWalletAdjustment, "policyVersion", "NiceJobsIncentiveVersion", "policyVersionId", "adjustments");
link(NiceJobsWalletAdjustment, "request", "OperationalRequest", "requestId", "walletAdjustment", { one: true });
link(NiceJobsWalletAdjustment, "creator", "User", "creatorUserId", "walletAdjustments");
index(NiceJobsWalletAdjustment, ["requestId"], { unique: true });
index(NiceJobsWalletAdjustment, ["walletId", "status", "_id"]);

export const NiceJobsWalletReversalProposal = collection("NiceJobsWalletReversalProposal", {
  _id: { type: String, alias: "id", required: true, default: createId },
  adjustmentId: { type: String, required: true },
  ledgerId: { type: String, required: true },
});
link(NiceJobsWalletReversalProposal, "adjustment", "NiceJobsWalletAdjustment", "adjustmentId", "reversalProposal", { one: true });
link(NiceJobsWalletReversalProposal, "ledger", "NiceJobsWalletLedger", "ledgerId", "reversalProposals");
index(NiceJobsWalletReversalProposal, ["adjustmentId"], { unique: true });
index(NiceJobsWalletReversalProposal, ["ledgerId"]);

export const NiceJobsWalletLedger = collection("NiceJobsWalletLedger", {
  _id: { type: String, alias: "id", required: true, default: createId },
  walletId: { type: String, required: true },
  type: { type: String, required: true },
  amountMinor: { type: BigInt, required: true },
  currency: { type: String, required: true },
  status: { type: String, required: true, default: "POSTED" },
  earningId: { type: String },
  adjustmentId: { type: String },
  statementId: { type: String },
  reversesId: { type: String },
  reference: { type: String, required: true },
  description: { type: String, required: true },
  actorUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsWalletLedger, "wallet", "NiceJobsWallet", "walletId", "ledger");
link(NiceJobsWalletLedger, "earning", "NiceJobsIncentiveEarning", "earningId", "ledger", { one: true });
link(NiceJobsWalletLedger, "adjustment", "NiceJobsWalletAdjustment", "adjustmentId", "ledger", { one: true });
link(NiceJobsWalletLedger, "statement", "NiceJobsSettlementStatement", "statementId", "debit", { one: true });
link(NiceJobsWalletLedger, "reverses", "NiceJobsWalletLedger", "reversesId", "reversal", { one: true });
link(NiceJobsWalletLedger, "actor", "User", "actorUserId", "walletLedger");
index(NiceJobsWalletLedger, ["earningId"], { unique: true });
index(NiceJobsWalletLedger, ["adjustmentId"], { unique: true });
index(NiceJobsWalletLedger, ["statementId"], { unique: true });
index(NiceJobsWalletLedger, ["reversesId"], { unique: true });
index(NiceJobsWalletLedger, ["reference"], { unique: true });
index(NiceJobsWalletLedger, ["walletId", "type", "createdAt", "_id"]);

export const NiceJobsSettlementPeriod = collection("NiceJobsSettlementPeriod", {
  _id: { type: String, alias: "id", required: true, default: createId },
  policyId: { type: String, required: true },
  policyVersionId: { type: String, required: true },
  from: { type: Date, required: true },
  until: { type: Date, required: true },
  currency: { type: String, required: true },
  status: { type: String, required: true, default: "OPEN" },
  revision: { type: Int32, required: true, default: 0 },
  requestId: { type: String },
  creatorUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  approvedAt: { type: Date },
  closedAt: { type: Date },
});
link(NiceJobsSettlementPeriod, "policy", "NiceJobsIncentivePolicy", "policyId", "periods");
link(NiceJobsSettlementPeriod, "policyVersion", "NiceJobsIncentiveVersion", "policyVersionId", "periods");
link(NiceJobsSettlementPeriod, "request", "OperationalRequest", "requestId", "settlementPeriod", { one: true });
link(NiceJobsSettlementPeriod, "creator", "User", "creatorUserId", "settlementPeriods");
index(NiceJobsSettlementPeriod, ["requestId"], { unique: true });
index(NiceJobsSettlementPeriod, ["policyId", "from", "until"], { unique: true });
index(NiceJobsSettlementPeriod, ["policyVersionId", "status", "from", "_id"]);

export const NiceJobsSettlementStatement = collection("NiceJobsSettlementStatement", {
  _id: { type: String, alias: "id", required: true, default: createId },
  periodId: { type: String, required: true },
  walletId: { type: String, required: true },
  currency: { type: String, required: true },
  amountMinor: { type: BigInt, required: true },
  snapshot: { type: String, required: true },
  status: { type: String, required: true, default: "REVIEW" },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsSettlementStatement, "period", "NiceJobsSettlementPeriod", "periodId", "statements");
link(NiceJobsSettlementStatement, "wallet", "NiceJobsWallet", "walletId", "statements");
index(NiceJobsSettlementStatement, ["periodId", "walletId"], { unique: true });
index(NiceJobsSettlementStatement, ["walletId", "status", "_id"]);

export const NiceJobsSettlementLine = collection("NiceJobsSettlementLine", {
  _id: { type: String, alias: "id", required: true, default: createId },
  statementId: { type: String, required: true },
  ledgerId: { type: String, required: true },
  activeLedgerId: { type: String },
  amountMinor: { type: BigInt, required: true },
});
link(NiceJobsSettlementLine, "statement", "NiceJobsSettlementStatement", "statementId", "lines");
link(NiceJobsSettlementLine, "ledger", "NiceJobsWalletLedger", "ledgerId", "lines");
index(NiceJobsSettlementLine, ["activeLedgerId"], { unique: true });
index(NiceJobsSettlementLine, ["statementId", "ledgerId"], { unique: true });
index(NiceJobsSettlementLine, ["ledgerId"]);

export const NiceJobsPayoutIntent = collection("NiceJobsPayoutIntent", {
  _id: { type: String, alias: "id", required: true, default: createId },
  statementId: { type: String, required: true },
  amountMinor: { type: BigInt, required: true },
  currency: { type: String, required: true },
  status: { type: String, required: true, default: "PROVIDER_NOT_CONFIGURED" },
  reference: { type: String, required: true },
  providerReference: { type: String },
  creatorUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPayoutIntent, "statement", "NiceJobsSettlementStatement", "statementId", "payout", { one: true });
link(NiceJobsPayoutIntent, "creator", "User", "creatorUserId", "payoutIntents");
index(NiceJobsPayoutIntent, ["statementId"], { unique: true });
index(NiceJobsPayoutIntent, ["reference"], { unique: true });
index(NiceJobsPayoutIntent, ["providerReference"], { unique: true });
index(NiceJobsPayoutIntent, ["status", "createdAt", "_id"]);

export const NiceJobsFinanceException = collection("NiceJobsFinanceException", {
  _id: { type: String, alias: "id", required: true, default: createId },
  companyId: { type: String, required: true },
  divisionId: { type: String, required: true },
  walletId: { type: String },
  code: { type: String, required: true },
  summary: { type: String, required: true },
  reference: { type: String, required: true },
  actorUserId: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsFinanceException, "company", "Organization", "companyId", "financeExceptions");
link(NiceJobsFinanceException, "division", "Organization", "divisionId", "divisionFinanceExceptions");
link(NiceJobsFinanceException, "wallet", "NiceJobsWallet", "walletId", "exceptions");
link(NiceJobsFinanceException, "actor", "User", "actorUserId", "financeExceptions");
index(NiceJobsFinanceException, ["reference"], { unique: true });
index(NiceJobsFinanceException, ["companyId", "divisionId", "createdAt", "_id"]);

// A payout intent is immutable. Independent evidence of a completed transfer is a separate record.
export const NiceJobsPaymentReceipt = collection("NiceJobsPaymentReceipt", {
  _id: { type: String, alias: "id", required: true, default: createId },
  intentId: { type: String, required: true },
  transferReference: { type: String, required: true },
  evidence: { type: String, required: true },
  verifiedByUserId: { type: String, required: true },
  verifiedAt: { type: Date, required: true, default: Date.now },
});
link(NiceJobsPaymentReceipt, "intent", "NiceJobsPayoutIntent", "intentId", "receipt", { one: true });
link(NiceJobsPaymentReceipt, "verifiedBy", "User", "verifiedByUserId", "verifiedPayoutReceipts");
index(NiceJobsPaymentReceipt, ["intentId"], { unique: true });
index(NiceJobsPaymentReceipt, ["transferReference"], { unique: true });
