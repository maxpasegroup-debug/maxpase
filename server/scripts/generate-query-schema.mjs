import { writeFile } from "node:fs/promises";
import { URL } from "node:url";
import { schemas } from "../models/mongodb/models.mjs";
import { enums } from "../models/mongodb/enums.mjs";
import { createId, randomUUID } from "../models/mongodb/schema.mjs";

const enumNames = new Map(Object.entries(enums).map(([name, values]) => [values, name]));
const scalarTypes = { String: "String", Int32: "Int", Double: "Float", Date: "DateTime", Boolean: "Boolean", BigInt: "BigInt" };
const relations = new Map(Object.keys(schemas).map(name => [name, []]));
const fieldName = (schema, key) => schema.path(key).options.alias ?? key;
const list = keys => "[" + keys.join(", ") + "]";

for (const [name, schema] of Object.entries(schemas)) {
  for (const { field, target, local, foreign, inverse, one, onDelete = "Restrict" } of schema.$links ?? []) {
    const relation = JSON.stringify(name + "_" + field);
    const optional = local.some(key => !schema.path(key).isRequired);
    const fields = list(local.map(key => fieldName(schema, key)));
    const references = list(foreign.map(key => fieldName(schemas[target], key)));
    relations.get(name).push(`  ${field} ${target}${optional ? "?" : ""} @relation(${relation}, fields: ${fields}, references: ${references}, onDelete: ${onDelete}, onUpdate: NoAction)`);
    relations.get(target).push(`  ${inverse} ${name}${one ? "?" : "[]"} @relation(${relation})`);
  }
}

function defaultValue(path, field) {
  if (field.enum) return field.default;
  if (field.default === Date.now) return "now()";
  if (field.default === createId) return "cuid()";
  if (field.default === randomUUID) return "uuid()";
  if (typeof field.default === "function") throw new Error("Unsupported default on " + path);
  return JSON.stringify(field.default);
}

function clientModel(name, schema) {
  const unique = new Set();
  const indexes = [];
  for (const [keys, options] of schema.indexes()) {
    const names = Object.keys(keys);
    // Conditional financial uniqueness is enforced by MongoDB. Only predicates
    // covering indexed fields are eligible for a unique query selector.
    const uniqueKey = options.unique && Object.keys(options.partialFilterExpression ?? {}).every(key => names.includes(key));
    if (uniqueKey && names.length === 1) unique.add(names[0]);
    else indexes.push(`  @@${uniqueKey ? "unique" : "index"}(${list(names.map(key => fieldName(schema, key)))})`);
  }
  const lines = [`model ${name} {`];
  for (const [key, field] of Object.entries(schema.obj)) {
    const path = schema.path(key);
    const type = field.enum ? enumNames.get(field.enum) : scalarTypes[path.instance];
    if (!type) throw new Error("Unsupported type on " + name + "." + key);
    const parts = [fieldName(schema, key), type + (path.isRequired ? "" : "?")];
    if (key === "_id") parts.push('@id @map("_id")');
    if (unique.has(key)) parts.push("@unique");
    if (schema.options.timestamps?.updatedAt === key) parts.push("@updatedAt");
    else if (field.default !== undefined) parts.push(`@default(${defaultValue(key, field)})`);
    lines.push("  " + parts.join(" "));
  }
  return [...lines, ...relations.get(name), ...indexes, "}"].join("\n");
}

const blocks = [
  "// Archived MongoDB schema for inspecting legacy data only.",
  'generator client {\n  provider = "prisma-client-js"\n}',
  'datasource db {\n  provider = "mongodb"\n  url = env("DATABASE_URL")\n}',
  ...Object.entries(enums).map(([name, values]) => `enum ${name} {\n  ${values.join("\n  ")}\n}`),
  ...Object.entries(schemas).map(([name, schema]) => clientModel(name, schema))
];
await writeFile(new URL("../models/mongodb/legacy-schema.prisma", import.meta.url), blocks.join("\n\n") + "\n");
