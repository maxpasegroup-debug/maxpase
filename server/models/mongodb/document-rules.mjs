const documentRules = {
  NiceJobsPayoutIntent: { status: "PROVIDER_NOT_CONFIGURED", providerReference: null, amountMinor: { $gt: 0 } },
  NiceJobsIncentiveEarning: { $or: [{ snapshotId: { $type: "string" }, admissionId: null }, { snapshotId: null, admissionId: { $type: "string" } }] },
  NiceJobsWalletLedger: {
    status: "POSTED", amountMinor: { $gte: -9000000000000, $lte: 9000000000000, $ne: 0 },
    $or: [{ type: "CREDIT", earningId: { $type: "string" }, amountMinor: { $gt: 0 } },
      { type: "SETTLEMENT", statementId: { $type: "string" }, amountMinor: { $lt: 0 } },
      { type: "ADJUSTMENT", adjustmentId: { $type: "string" } },
      { type: "REVERSAL", adjustmentId: { $type: "string" }, reversesId: { $type: "string" } }]
  }
};

export function collectionValidator(model) {
  const shape = model.schema.toJSONSchema({ useBsonType: true });
  // Prisma's Mongo connector writes an Int as BSON long and the ODM writes
  // Int32. Both represent the same signed 32-bit application field.
  model.schema.eachPath((name, path) => {
    if (path.instance !== "Int32") return;
    const field = shape.properties[name];
    field.bsonType = path.isRequired ? ["int", "long"] : ["int", "long", "null"];
    field.minimum = -2147483648;
    field.maximum = 2147483647;
  });
  const rule = documentRules[model.collection.collectionName];
  return rule ? { $and: [{ $jsonSchema: shape }, rule] } : { $jsonSchema: shape };
}
