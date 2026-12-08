import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { r2WelcomeStorage } from "./r2-storage";

export const bundledIntroductions = [
  { languageCode: "en", languageName: "English", title: "Welcome to Nice Jobs", durationSeconds: 127, revision: 2 },
  { languageCode: "ml", languageName: "Malayalam", title: "നൈസ് ജോബ്സിലേക്ക് സ്വാഗതം", durationSeconds: 110, revision: 2 },
  { languageCode: "ta", languageName: "Tamil", title: "நைஸ் ஜாப்ஸுக்கு வரவேற்கிறோம்", durationSeconds: 121, revision: 2 },
  { languageCode: "hi", languageName: "Hindi", title: "नाइस जॉब्स में आपका स्वागत है", durationSeconds: 140, revision: 2 },
  { languageCode: "kn", languageName: "Kannada", title: "ನೈಸ್ ಜಾಬ್ಸ್‌ಗೆ ಸ್ವಾಗತ", durationSeconds: 19, revision: 1 }
] as const;

export const bundledVideoId = "nicejobs:introduction:en:video:v1";
export const welcomeVideoFilename = "en-v1.mp4";
export const bundledCoverId = "nicejobs:introduction:cover:v1";
export const bundledAudioId = (code: string, revision: number) => `nicejobs:introduction:${code}:v${revision}`;
export const welcomeCoverFilename = "cover-v1.webp";
export const welcomeAudioFilename = (intro: (typeof bundledIntroductions)[number]) => `${intro.languageCode}-v${intro.revision}.mp3`;

export function bundledPublication(intro: (typeof bundledIntroductions)[number]) {
  return {
    languageCode: intro.languageCode, languageName: intro.languageName, title: intro.title,
    publishedMediaType: intro.languageCode === "en" ? "VIDEO" as const : "AUDIO" as const,
    publishedMediaFileId: intro.languageCode === "en" ? bundledVideoId : bundledAudioId(intro.languageCode, intro.revision),
    publishedThumbnailFileId: bundledCoverId, publishedDurationSeconds: intro.durationSeconds
  };
}

export function bundledAsset(languageCode: string, fileId: string, offline = false) {
  const intro = bundledIntroductions.find(item => item.languageCode === languageCode);
  if (!intro) return null;
  const audio = fileId === bundledAudioId(intro.languageCode, intro.revision);
  const video = languageCode === "en" && fileId === bundledVideoId;
  if (!video && !audio && fileId !== bundledCoverId) return null;
  const mediaType = video ? "VIDEO" : audio ? "AUDIO" : "IMAGE";
  const file = { mime: video ? "video/mp4" : audio ? "audio/mpeg" : "image/webp" };
  if (!offline && process.env.NICEJOBS_WELCOME_STORAGE === "r2") {
    const name = video ? welcomeVideoFilename : audio ? welcomeAudioFilename(intro) : welcomeCoverFilename;
    const storage = r2WelcomeStorage();
    return {
      mediaType,
      available: async () => (await storage.size(name)) > 0,
      read: async () => ({ file, bytes: await storage.read(name) })
    };
  }
  const path = video ? resolve("assets/introductions/en.mp4") : audio ? resolve("assets/introductions", intro.languageCode + ".mp3") : resolve("../client/public/images/nice-jobs-hero-v2.webp");
  return {
    mediaType,
    available: async () => { const info = await stat(path); return info.isFile() && info.size > 0; },
    read: async () => ({ file, bytes: await readFile(path) })
  };
}
