import { randomUUID } from "node:crypto";
import createId from "@bugsnag/cuid";
import { Schema } from "mongoose";

export const { Int32, Double } = Schema.Types;
export { createId, randomUUID };

export function collection(name, fields) {
  const timestamps = fields.updatedAt ? { createdAt: false, updatedAt: "updatedAt" } : false;
  const schema = new Schema(fields, {
    collection: name, strict: "throw", id: false, versionKey: false, timestamps,
    autoCreate: false, autoIndex: false
  });
  // Required strings in the existing data model may be empty (e.g. a scope key).
  schema.eachPath((_name, path) => {
    if (path.instance === "String") path.checkRequired = value => typeof value === "string";
  });
  return schema;
}

// An optional unique key applies only to documents with a value for each part.
export function index(schema, names, options = {}) {
  const key = Object.fromEntries(names.map(name => [name, 1]));
  const partial = { ...options.partialFilterExpression };
  if (options.unique) {
    for (const name of names) {
      const path = schema.path(name);
      if (!path.isRequired) partial[name] = { $type: path.toJSONSchema({ useBsonType: true }).bsonType.find(type => type !== "null") };
    }
  }
  schema.index(key, {
    name: names.join("_"), ...options,
    ...(Object.keys(partial).length ? { partialFilterExpression: partial } : {})
  });
}

// Each relationship is declared once on the owning collection. Both virtuals
// are registered after all schemas load, including compound-key relationships.
export function link(schema, field, target, local, inverse, options = {}) {
  const config = { ...options, field, target, local: [local].flat(), foreign: [options.foreign ?? "_id"].flat(), inverse };
  (schema.$links ??= []).push(config);
}

export function addPopulation(schema, name, target, local, foreign, justOne) {
  const options = { ref: target, localField: local[0], foreignField: foreign[0], justOne };
  if (local.length > 1) {
    options.match = document => Object.fromEntries(local.slice(1).map((key, i) => [foreign[i + 1], document.get(key)]));
  }
  schema.virtual(name, options);
}
