import type { PrismaClient } from "@prisma/client";
import { createClient } from "@server/models/db";
import { localHost } from "@server/services/portals/sites";
import { createNiceJobsIntroMedia, niceJobsIntroMedia } from "./intro-media";
import type { PlaybackState } from "./intro-media-rules";

const shared = globalThis as typeof globalThis & {
  localIntroPostgresClient?: PrismaClient;
  localIntroSessions?: Map<string, PlaybackState>;
};
let localMedia: ReturnType<typeof createNiceJobsIntroMedia> | undefined;

export function publicIntroMedia(request: Request | string) {
  const host = typeof request === "string" ? request : new URL(request.url).host;
  if (process.env.NODE_ENV !== "development" || !localHost(host)) return niceJobsIntroMedia;
  if (!localMedia) {
    const connection = process.env.NICEJOBS_POSTGRES_URL ?? process.env.DATABASE_URL;
    if (!connection) return niceJobsIntroMedia;
    const url = new URL(connection);
    // Bound connection and pool waits for the public player independently of staff queries.
    for (const [key, limit] of [["connect_timeout", 2], ["pool_timeout", 2]] as const) {
      const existing = Number(url.searchParams.get(key));
      if (!(existing > 0 && existing <= limit)) url.searchParams.set(key, String(limit));
    }
    shared.localIntroPostgresClient ??= createClient(url.toString());
    shared.localIntroSessions ??= new Map();
    localMedia = createNiceJobsIntroMedia(shared.localIntroPostgresClient, shared.localIntroSessions);
  }
  return localMedia;
}
