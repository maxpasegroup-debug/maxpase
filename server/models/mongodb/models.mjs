import { addPopulation } from "./schema.mjs";
import * as communications from "./schemas/communications.mjs";
import * as finance from "./schemas/finance.mjs";
import * as identity from "./schemas/identity.mjs";
import * as knowledge from "./schemas/knowledge.mjs";
import * as operations from "./schemas/operations.mjs";
import * as organization from "./schemas/organization.mjs";
import * as performance from "./schemas/performance.mjs";
import * as recruitment from "./schemas/recruitment.mjs";
import * as workforce from "./schemas/workforce.mjs";

export const schemas = { ...communications, ...finance, ...identity, ...knowledge, ...operations, ...organization, ...performance, ...recruitment, ...workforce };

for (const [name, schema] of Object.entries(schemas)) {
  for (const relation of schema.$links ?? []) {
    const { field, target, local, foreign, inverse, one } = relation;
    addPopulation(schema, field, target, local, foreign, true);
    addPopulation(schemas[target], inverse, name, foreign, local, Boolean(one));
  }
}

export function registerModels(connection) {
  for (const [name, schema] of Object.entries(schemas)) {
    if (!connection.models[name]) connection.model(name, schema);
  }
  return connection.models;
}
