import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { validateContentFile } from "../services/nicejobs/content-validation";
import { practicePreview } from "../services/nicejobs/practice-preview";

async function check() {
  for (const name of ["reflection.doc", "reflection.docx", "leads.xls", "leads.xlsx", "introduction.ppt", "introduction.pptx", "review.pdf"]) {
    const data = await readFile("tests/fixtures/practice-documents/" + name);
    const validated = await validateContentFile(name, "", data, "practice");
    const file = { ...validated, id: randomUUID(), digest: createHash("sha256").update(data).digest("hex") };
    let reads = 0, checks = 0;
    const storage = {
      async serve() { reads++; return new Response(data); },
      async verify() { checks++; },
    };
    const signal = new AbortController().signal;
    async function preview(page: number) {
      const response = await practicePreview(file, storage, page, signal);
      assert.equal(response.headers.get("content-type"), "image/png");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(response.headers.get("x-preview-pages"), name === "review.pdf" ? "2" : "1");
      const png = Buffer.from(await response.arrayBuffer());
      assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      assert.equal(Math.max(png.readUInt32BE(16), png.readUInt32BE(20)), 1920);
      return png;
    }
    const first = await preview(1);
    if (name === "review.pdf") {
      assert.notDeepEqual(first, await preview(2));
      assert.equal(reads, 1);
      assert.equal(checks, 1);
      await assert.rejects(practicePreview(file, storage, 3, signal));
      await assert.rejects(practicePreview({ ...file, digest: "incorrect" }, storage, 1, signal), /digest/);
    }
    console.log("Verified private preview of " + name);
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
