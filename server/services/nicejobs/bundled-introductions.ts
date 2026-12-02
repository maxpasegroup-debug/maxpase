import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

export const bundledIntroductions = [
  { languageCode: "en", languageName: "English", title: "Welcome to Nice Jobs", durationSeconds: 127, revision: 2 },
  { languageCode: "ml", languageName: "Malayalam", title: "നൈസ് ജോബ്സിലേക്ക് സ്വാഗതം", durationSeconds: 110, revision: 2 },
  { languageCode: "ta", languageName: "Tamil", title: "நைஸ் ஜாப்ஸுக்கு வரவேற்கிறோம்", durationSeconds: 121, revision: 2 },
  { languageCode: "hi", languageName: "Hindi", title: "नाइस जॉब्स में आपका स्वागत है", durationSeconds: 140, revision: 2 },
  { languageCode: "kn", languageName: "Kannada", title: "ನೈಸ್ ಜಾಬ್ಸ್‌ಗೆ ಸ್ವಾಗತ", durationSeconds: 19, revision: 1 }
] as const;

export const bundledCoverId = "nicejobs:introduction:cover:v1";
export const bundledAudioId = (code: string, revision: number) => `nicejobs:introduction:${code}:v${revision}`;

export function bundledPublication(intro: (typeof bundledIntroductions)[number]) {
  return {
    languageCode: intro.languageCode, languageName: intro.languageName, title: intro.title,
    publishedMediaType: "AUDIO" as const, publishedMediaFileId: bundledAudioId(intro.languageCode, intro.revision),
    publishedThumbnailFileId: bundledCoverId, publishedDurationSeconds: intro.durationSeconds
  };
}

export function bundledAsset(languageCode: string, fileId: string) {
  const intro = bundledIntroductions.find(item => item.languageCode === languageCode);
  if (!intro) return null;
  const audio = fileId === bundledAudioId(intro.languageCode, intro.revision);
  if (!audio && fileId !== bundledCoverId) return null;
  const path = audio ? resolve("assets/introductions", intro.languageCode + ".mp3") : resolve("../client/public/images/nice-jobs-hero-v2.webp");
  return {
    mediaType: audio ? "AUDIO" : "IMAGE",
    available: async () => { const file = await stat(path); return file.isFile() && file.size > 0; },
    read: async () => ({ file: { mime: audio ? "audio/mpeg" : "image/webp" }, bytes: await readFile(path) })
  };
}
