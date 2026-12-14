// Read-only route health audit. A successful HTTP response alone is not evidence of source coverage.
import fs from "node:fs/promises";
import { warmSamples } from "../server/routes/manifest.mjs";
const base = process.env.INTEL_API || "http://127.0.0.1:8787";
const paths = [
  ...new Set([
    ...warmSamples("discover"),
    ...warmSamples("board"),
    "/api/congress/bills/hr-119-1",
    "/api/congress/bills/hr-119-1/text",
  ]),
];
const results = [];
const redact = (value) => String(value || "").replace(/([?&](?:api_?key|key|token)=)[^&\s]+/gi, "$1[redacted]");
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (paths.length) {
      const path = paths.shift();
      try {
        const response = await fetch(base + path, { signal: AbortSignal.timeout(45000) });
        const body = await response.json();
        const row = {
          path,
          status: response.status,
          ok: response.ok && body.ok !== false,
          building: body.building || false,
          source: body.source,
          asOf: body.asOf,
          count: body.items?.length,
          error: redact(body.error || body.missing),
          errors: (body.errors || []).map(redact),
          progress: body.progress,
        };
        results.push(row);
        console.log(JSON.stringify(row));
      } catch (error) {
        const row = { path, ok: false, error: error.message };
        results.push(row);
        console.log(JSON.stringify(row));
      }
    }
  }),
);
await fs.mkdir("artifacts/source-audit", { recursive: true });
await fs.writeFile(
  "artifacts/source-audit/latest.json",
  JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2),
);
console.log(
  `${results.length} routes checked; ${results.filter((r) => !r.ok).length} unavailable; ${results.filter((r) => r.building).length} building.`,
);
