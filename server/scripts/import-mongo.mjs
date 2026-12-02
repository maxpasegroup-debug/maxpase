// Copy a consistent Mongo snapshot into an empty, migrated PostgreSQL database.
// A repeat invocation against an already populated target only verifies its contents.
import process from "node:process";
import console from "node:console";
import { URL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@prisma/client";
import mongoose from "mongoose";
import pg from "pg";

const models = Prisma.dmmf.datamodel.models;
const quote = name => '"' + name.replaceAll('"', '""') + '"';
const sourceUrl = process.env.MONGODB_SOURCE_URL ?? process.env.DATABASE_URL;
const targetUrl = process.env.NICEJOBS_POSTGRES_URL ?? process.env.DATABASE_URL;
if (!/^mongodb(?:\+srv)?:\/\//.test(sourceUrl ?? "") || !/^postgres(?:ql)?:\/\//.test(targetUrl ?? "")) {
  throw new Error("Set MONGODB_SOURCE_URL and a distinct PostgreSQL destination");
}
if (!new URL(sourceUrl).pathname.slice(1)) throw new Error("Select the MongoDB database explicitly");
const source = new mongoose.mongo.MongoClient(sourceUrl, { useBigInt64: true, serverSelectionTimeoutMS: 10000 });
const target = new pg.Client({ connectionString: targetUrl });
const session = source.startSession({ snapshot: true });
const verifyOnly = process.argv.includes("--verify-only");
function normalized(field, value) {
  if (value === undefined) {
    if (!field.isRequired) return null;
    if (field.hasDefaultValue && typeof field.default !== "object") value = field.default;
    else throw new Error("Missing required field " + field.name);
  }
  if (value == null) return null;
  if (field.type === "DateTime") return new Date(value).toISOString();
  if (field.type === "BigInt") return BigInt(value).toString();
  if (field.type === "Int") return Number(value);
  return value;
}
try {
  await source.connect();
  await target.connect();
  const db = source.db();
  const sourceNames = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name);
  const unknown = sourceNames.filter(n => !n.startsWith("system.") && !models.some(m => m.name === n));
  if (unknown.length) throw new Error("Unmapped source collections: " + unknown.join(", "));
  if (!sourceNames.some(n => models.some(m => m.name === n))) throw new Error("No NiceJobs collections found at source");
  await target.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  await target.query("SET LOCAL TIME ZONE 'UTC'");
  await target.query("SET CONSTRAINTS ALL DEFERRED");
  await target.query("LOCK TABLE " + models.map(m => quote(m.name)).join(", ") + " IN SHARE ROW EXCLUSIVE MODE");
  const existing = await target.query("SELECT " + models.map(m => "EXISTS(SELECT 1 FROM " + quote(m.name) + ")").join(" OR ") + " AS populated");
  const verify = verifyOnly || existing.rows[0].populated;
  let total = 0;
  for (const model of models) {
    const table = quote(model.name);
    const fields = model.fields.filter(f => f.kind !== "object");
    const key = fields.find(f => f.isId);
    const primary = fields.indexOf(key);
    const columns = fields.map(f => quote(f.name)).join(", ");
    const batch = [];
    let count = 0;
    async function flush() {
      if (!batch.length) return;
      if (!verify) {
        const parameters = batch.map((_, r) => "(" + fields.map((_, c) => "$" + (r * fields.length + c + 1)).join(",") + ")").join(",");
        await target.query("INSERT INTO " + table + " (" + columns + ") VALUES " + parameters, batch.flat());
      }
      const stored = await target.query({ text: "SELECT " + columns + " FROM " + table + " WHERE " + quote(key.name) + " = ANY($1)", values: [batch.map(row => row[primary])] });
      const byId = new Map(stored.rows.map(row => [String(row[key.name]), row]));
      for (const expected of batch) {
        const row = byId.get(String(expected[primary]));
        if (!row || !isDeepStrictEqual(fields.map(f => normalized(f, row[f.name])), expected)) throw new Error("Row mismatch in " + model.name);
      }
      batch.length = 0;
    }
    if (sourceNames.includes(model.name)) {
      for await (const doc of db.collection(model.name).find({}, { session, batchSize: 250 })) {
        const unknownField = Object.keys(doc).find(k => k !== "_id" && k !== "__v" && !fields.some(f => f.name === k));
        if (unknownField) throw new Error("Unmapped field in " + model.name + ": " + unknownField);
        batch.push(fields.map(f => normalized(f, doc[f.isId ? "_id" : f.name])));
        count++;
        if (batch.length === 250) await flush();
      }
    }
    await flush();
    const check = await target.query("SELECT count(*) FROM " + table);
    if (BigInt(check.rows[0].count) !== BigInt(count)) throw new Error("Row count mismatch in " + model.name);
    total += count;
  }
  await target.query("SET CONSTRAINTS ALL IMMEDIATE");
  await target.query("COMMIT");
  console.log(`${verify ? "Verified" : "Imported and verified"} ${total} rows across ${models.length} models.`);
} catch (error) {
  await target.query("ROLLBACK").catch(() => {});
  // Database details may include source row contents or connection strings.
  console.error("Migration stopped:", error.code ?? error.name, String(error.message).split("\n")[0].replace(/(?:postgres(?:ql)?|mongodb(?:\+srv)?):\/\/[^\s]+/g, "[database]"));
  process.exitCode = 1;
} finally {
  await session.endSession();
  await source.close();
  await target.end().catch(() => {});
}
