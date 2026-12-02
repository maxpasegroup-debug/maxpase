#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
root=$(pwd)
server=${MONGOD_BINARY:-"$root/.local/bin/mongod"}
if [ ! -x "$server" ]; then server=mongod; fi
mkdir -p "$root/.local/data"
"$server" --bind_ip 127.0.0.1 --port 27017 --replSet rs0 --dbpath "$root/.local/data" --logpath "$root/.local/mongod.log" --logappend --fork
node --input-type=module <<'JS'
import mongoose from "mongoose";
const source = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017/admin?directConnection=true");
await source.connect();
const db = source.db("admin");
try {
  const hello = await db.command({ hello: 1 });
  if (!hello.setName && hello.isreplicaset) await db.command({ replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] } });
  for (let i = 0; i < 60; i++) {
    if ((await db.command({ hello: 1 })).isWritablePrimary) break;
    if (i === 59) throw new Error("MongoDB did not elect a primary");
    await new Promise(resolve => setTimeout(resolve, 500));
  }
} finally { await source.close(); }
JS
