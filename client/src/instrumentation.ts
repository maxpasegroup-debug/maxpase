// The standalone Next development server has no Express startup hook.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "development" && process.env.NICEJOBS_DEMO !== "1") {
    const { startJobMatching } = await import("@server/services/nicejobs/automatic-offers");
    const runtime = globalThis as typeof globalThis & { niceJobsMatchingTimer?: ReturnType<typeof startJobMatching> };
    runtime.niceJobsMatchingTimer ??= startJobMatching();
  }
}
