export async function register() {
  // The live pre-deploy job currently applies migrations only, so the temporary Admin login is upserted when the server starts.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.DATABASE_URL) {
    try {
      const { ensureTemporaryAdmin } = await import("./server/temporary-admin");
      await ensureTemporaryAdmin();
    } catch (error) {
      console.error("Temporary Admin login could not be prepared", error instanceof Error ? error.message : "unknown error");
    }
  }
  // Jobs stay on the health route. Importing them here pulls Node modules into this bundle.
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    enabled: true,
    tracesSampleRate: 0,
    sendDefaultPii: false,
  });
}

export async function onRequestError(...args: unknown[]) {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  const capture = Sentry.captureRequestError as (...input: unknown[]) => Promise<void> | void;
  await capture(...args);
}
