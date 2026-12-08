import { createHash } from "node:crypto";
import { bundledAsset, bundledVideoId, welcomeVideoFilename, bundledAudioId, bundledCoverId, bundledIntroductions, welcomeAudioFilename, welcomeCoverFilename } from "../services/nicejobs/bundled-introductions";
import { ContentObjectExists, r2WelcomeStorage } from "../services/nicejobs/r2-storage";

async function main() {
  const storage = r2WelcomeStorage();
  await storage.available();
  const assets = bundledIntroductions.map(intro => ({
    language: intro.languageCode,
    id: bundledAudioId(intro.languageCode, intro.revision),
    filename: welcomeAudioFilename(intro)
  }));
  assets.push({ language: "en", id: bundledVideoId, filename: welcomeVideoFilename });
  assets.push({ language: bundledIntroductions[0].languageCode, id: bundledCoverId, filename: welcomeCoverFilename });

  for (const { language, id, filename } of assets) {
    const source = bundledAsset(language, id, true);
    if (!source) throw new Error(`Unknown packaged welcome asset ${id}`);
    const { bytes } = await source.read();
    const digest = createHash("sha256").update(bytes).digest("hex");
    let action = "Uploaded";
    try {
      await storage.write(filename, bytes);
    } catch (error) {
      if (!(error instanceof ContentObjectExists)) throw error;
      action = "Already present";
    }
    await storage.verify({ id: filename, bytes: bytes.length, digest });
    if (!bytes.equals(await storage.read(filename))) throw new Error(`R2 file differs from the packaged ${filename}`);
    console.log(`${action} and verified welcome/${filename} (${bytes.length} bytes)`);
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Welcome upload failed");
  process.exitCode = 1;
});
