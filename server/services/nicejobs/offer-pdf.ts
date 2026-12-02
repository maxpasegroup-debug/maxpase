import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const print = promisify(execFile);

// Only pass HTML generated from the escaped, immutable issued-offer snapshot.
export async function printOfferPdf(html: string) {
  const root = resolve(process.env.NICEJOBS_CONTENT_DIR || ".private", "offer-print");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const directory = await mkdtemp(join(root, "letter-"));
  try {
    const source = join(directory, "letter.html");
    const output = join(directory, "letter.pdf");
    await writeFile(source, html, { mode: 0o600 });
    await print(process.env.NICEJOBS_CHROME_BIN || "google-chrome", [
      "--headless", "--disable-gpu", "--mute-audio", "--disable-background-networking",
      "--no-first-run", "--no-pdf-header-footer", "--user-data-dir=" + join(directory, "profile"),
      "--print-to-pdf=" + output, pathToFileURL(source).href
    ], { timeout: 20000, maxBuffer: 256000 });
    const pdf = await readFile(output);
    if (!pdf.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new Error("PDF generation failed");
    return pdf;
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}
