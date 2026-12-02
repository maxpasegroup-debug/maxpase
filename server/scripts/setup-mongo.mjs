import mongoose from "mongoose";
import console from "node:console";
import process from "node:process";
import { registerModels } from "../models/mongodb/models.mjs";
import { collectionValidator } from "../models/mongodb/document-rules.mjs";

const connection = await mongoose.createConnection(process.env.DATABASE_URL, { autoIndex: false, autoCreate: false }).asPromise();
try {
  const db = connection.db;
  const hello = await db.command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid") throw new Error("MongoDB transactions require a replica set.");
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
  const plans = [];
  for (const model of Object.values(registerModels(connection))) {
    const name = model.collection.collectionName;
    const validator = collectionValidator(model);
    if (existing.has(name) && await db.collection(name).findOne({ $nor: [validator] }, { projection: { _id: 1 } })) {
      throw new Error("Existing documents in " + name + " do not match the schema. No schema changes were applied.");
    }
    plans.push({ model, name, validator });
  }
  for (const { model, name, validator } of plans) {
    const validation = { validator, validationLevel: "strict", validationAction: "error" };
    if (existing.has(name)) await db.command({ collMod: name, ...validation });
    else await db.createCollection(name, validation);
    // createIndexes retains existing indexes and never drops user data.
    await model.createIndexes();
  }
  console.log("Installed Mongoose collection validators and indexes for " + plans.length + " models.");
} finally {
  await connection.close();
}
