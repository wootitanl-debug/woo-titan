/**
 * Keep the WinGo engine running independently of player page requests while
 * the Render web process is awake. Render restarts naturally re-enter this
 * startup hook and resume idempotent processing from database state.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const globalState = globalThis as typeof globalThis & { __wooTitanWingoLoopStarted?: boolean };
  if (globalState.__wooTitanWingoLoopStarted) return;
  globalState.__wooTitanWingoLoopStarted = true;

  const [{ getPool }, { runWingoCycle }] = await Promise.all([
    import("./lib/auth"),
    import("./lib/wingo-engine")
  ]);
  const pool = getPool();
  const intervalMs = Math.max(500, Math.min(5000, Number(process.env.WINGO_ENGINE_INTERVAL_MS || 1000)));
  let stopping = false;
  process.once("SIGTERM", () => { stopping = true; });
  process.once("SIGINT", () => { stopping = true; });

  const run = async () => {
    while (!stopping) {
      const startedAt = Date.now();
      try {
        await runWingoCycle(pool);
      } catch (error) {
        console.error("[wingo-engine] background cycle failed:", error instanceof Error ? error.message : String(error));
      }
      const elapsed = Date.now() - startedAt;
      await new Promise(resolve => setTimeout(resolve, Math.max(100, intervalMs - elapsed)));
    }
  };
  void run();
  console.info(`[wingo-engine] background loop started interval=${intervalMs}ms timezone=Asia/Kolkata`);
}
