import { STARTUP_GROUPS, startupReceipt } from "../../shared/startup.mjs";
import { queryOf } from "../router.mjs";
export async function warmStartupGroup(ctx, handlers) {
  const group = STARTUP_GROUPS.find((group) => group.id === ctx.query.str("group"));
  if (!group) return { ok: false, error: "Unknown startup group.", checks: [] };
  const checks = await Promise.all(
    group.routes.map(async ([id, path]) => {
      const handler = handlers[id];
      if (!handler) return { id, path, status: "error", message: "Startup route is not registered." };
      let timer;
      try {
        const url = new URL(path, "http://localhost");
        const body = await Promise.race([
          handler({ ...ctx, url, params: {}, query: queryOf(url.searchParams) }),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const error = Error("Still preparing source data. The next batch will retry automatically.");
              error.name = "StartupPending";
              reject(error);
            }, 45000);
          }),
        ]);
        return { id, path, ...startupReceipt(body), source: body?.source || "", asOf: body?.asOf || "" };
      } catch (error) {
        return {
          id,
          path,
          status: error.name === "StartupPending" ? "pending" : "error",
          message: error.message || "Feed could not load.",
        };
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  return { ok: true, group: group.id, ready: checks.every((check) => check.status === "ready"), checks };
}
