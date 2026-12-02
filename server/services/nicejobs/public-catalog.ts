import "server-only";
import { unstable_cache } from "next/cache";
import { publicIntroMedia } from "./local-intro-media";

export const introCatalogTag = "nicejobs-public-introductions";

// Only published recording metadata is shared. Playback state and media bytes are request-specific.
export const readPublicIntroCatalog = unstable_cache(
  (local: boolean) => publicIntroMedia(new Request(local ? "http://localhost" : "https://nicejobs.online")).publicCatalog(),
  ["nicejobs-introduction-catalog-v1"], { tags: [introCatalogTag], revalidate: 30 }
);
