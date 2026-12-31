/**
 * Keep the WinGo engine running independently of player page requests while
 * the Render web process is awake. A Render restart re-enters this hook and
 * resumes idempotent processing from database state.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const globalState = globalThis as typeof globalThis & {
    __wooTitanWingoLoopStarted?: boolean;
    __wooTitanWingoStartupPromise?: Promise<void>;
  };
  if (globalState.__wooTitanWingoLoopStarted) return;
  if (globalState.__wooTitanWingoStartupPromise) return globalState.__wooTitanWingoStartupPromise;

  globalState.__wooTitanWingoStartupPromise = (async () => {
    let stopping = false;
    process.once("SIGTERM", () => { stopping = true; });
    process.once("SIGINT", () => { stopping = true; });

    const intervalMs = Math.max(500, Math.min(5000, Number(process.env.WINGO_ENGINE_INTERVAL_MS || 1000)));
    while (!stopping && !globalState.__wooTitanWingoLoopStarted) {
      try {
        const [{ getPool }, { runWingoCycle }] = await Promise.all([
          import("./lib/auth"),
          import("./lib/wingo-engine")
        ]);
        const pool = getPool();
        globalState.__wooTitanWingoLoopStarted = true;

        const run = async () => {
          // Keep startup recovery enabled until a complete cycle succeeds.
          // If the database is temporarily unavailable, the next attempt must
          // still treat rounds missed during downtime as expired.
          let startupRecovery = true;
          while (!stopping) {
            const startedAt = Date.now();
            try {
              await runWingoCycle(pool, { startupRecovery });
              startupRecovery = false;
            } catch (error) {
              console.error("[wingo-engine] background cycle failed:", error instanceof Error ? error.message : String(error));
            }
            const elapsed = Date.now() - startedAt;
            await new Promise(resolve => setTimeout(resolve, Math.max(100, intervalMs - elapsed)));
          }
        };
        void run();
        console.info(`[wingo-engine] background loop started interval=${intervalMs}ms timezone=Asia/Kolkata`);
        return;
      } catch (error) {
        console.error("[wingo-engine] startup failed; retrying in 5 seconds:", error instanceof Error ? error.message : String(error));
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
  })();

  try {
    await globalState.__wooTitanWingoStartupPromise;
  } finally {
    globalState.__wooTitanWingoStartupPromise = undefined;
  }
}
