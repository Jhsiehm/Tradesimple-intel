// One smoke request per API route against the real server with outbound fetch stubbed to fail, so every
// route answers from cache-less error paths without network. Pins status, JSON-ness, and top-level keys.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MANIFEST } from "../server/routes/manifest.mjs";
import { compile } from "../server/router.mjs";
import { serverEnv } from "./fixtures/serverEnv.mjs";

const port = 20000 + Math.floor(Math.random() * 2000);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "intel-routes-"));
const cache = path.join(temp, "cache.sqlite");
const base = `http://127.0.0.1:${port}`;
let server;

before(async () => {
  server = spawn(process.execPath, ["--import", "./test/fixtures/offline.mjs", "server/index.mjs"], {
    cwd: new URL("..", import.meta.url),
    env: serverEnv({
      PORT: String(port),
      INTEL_CACHE: cache,
      TMPDIR: temp,
      TMP: temp,
      TEMP: temp,
      CONGRESS_API_KEY: "offline-placeholder",
      FEC_API_KEY: "offline-placeholder",
      LDA_API_KEY: "offline-placeholder",
      AISSTREAM_API_KEY: "offline-placeholder",
    }),
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("API did not start")), 10000);
    server.stdout.on("data", (chunk) => {
      if (String(chunk).includes("intel api")) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.on("exit", (code) => reject(new Error(`API exited with ${code}`)));
  });
});

after(async () => {
  if (server && server.exitCode == null && server.signalCode == null) {
    await new Promise((resolve) => {
      server.once("exit", resolve);
      server.kill();
    });
  }
  fs.rmSync(temp, { recursive: true, force: true });
});

/** [sample url, status, keys] — keys are the sorted top-level JSON keys, or a content type for non-JSON. */
export const SMOKE = [
  ["/api/startup?group=unknown", 200, "checks,error,ok"],
  ["/api/congress/bills/hr-119-1/text", 500, "error,ok"],
  ["/api/research/investigations", 200, "capabilities,items,ok"],
  ["/api/research/investigations/inv_0000", 404, "error,ok"],
  ["/api/research/investigations/inv_0000/run", 405, "error,ok"],
  ["/api/research/investigations/inv_0000/export", 404, "error,ok"],
  ["/api/research/investigations/inv_0000/archive", 404, "error,ok"],
  ["/api/research/policy", 200, "capabilities,items,ok"],
  ["/api/research/policy/policy_0000", 404, "error,ok"],
  ["/api/research/policy/policy_0000/collect", 405, "error,ok"],
  ["/api/research/policy/policy_0000/cancel", 405, "error,ok"],
  ["/api/research/policy/policy_0000/import", 405, "error,ok"],
  ["/api/research/policy/policy_0000/evaluate", 405, "error,ok"],
  ["/api/research/policy/policy_0000/replay", 405, "error,ok"],
  ["/api/research/policy/policy_0000/export", 404, "error,ok"],
  ["/api/research/policy/policy_0000/archive", 404, "error,ok"],
  ["/api/research/paper/paper_0000/archive", 400, "error,ok"],
  ["/api/research/paper", 200, "items,ok"],
  ["/api/research/paper/paper_0000", 400, "error,ok"],
  ["/api/research/paper/paper_0000/actions", 405, "error,ok"],
  ["/api/research/paper/paper_0000/export", 400, "error,ok"],
  ["/api/tasks/control", 200, "control,history,ok"],
  ["/api/tasks/attempts", 200, "items,note,ok"],
  ["/api/tasks/attempts/ta_deadbeef/stop", 405, "error,missing,ok"],
  ["/api/tasks/attempts/ta_deadbeef", 404, "error,missing,ok"],
  ["/api/research/event-studies", 200, "items,ok"],
  ["/api/research/event-studies/evt_deadbeef", 400, "error,ok"],
  ["/api/research/event-studies/evt_deadbeef/evaluate", 405, "error,ok"],
  ["/api/research/stress", 200, "items,ok"],
  ["/api/research/stress/stress_deadbeef", 400, "error,ok"],
  ["/api/research/stress/stress_deadbeef/evaluate", 405, "error,ok"],
  ["/api/research/observations", 200, "connectors,items,ok"],
  ["/api/research/observations/merge", 405, "error,ok"],
  ["/api/research/observations/preview", 405, "error,ok"],
  ["/api/research/observations/obs_deadbeef", 400, "error,ok"],
  ["/api/research/observations/obs_deadbeef/resolve", 405, "error,ok"],
  ["/api/research/observations/obs_deadbeef/derive", 405, "error,ok"],
  ["/api/research/pairs/pair_deadbeef/export", 400, "error,ok"],
  ["/api/research/pairs/pair_deadbeef/evaluations", 400, "error,ok"],
  ["/api/research/pairs/pair_deadbeef/run", 200, "execution,ok"],
  ["/api/research/pairs", 200, "items,ok"],
  ["/api/research/pairs/pair_deadbeef", 400, "error,ok"],
  ["/api/research/analyses", 200, "items,ok"],
  ["/api/research/analyses/analysis_deadbeef/export", 400, "error,ok"],
  ["/api/research/retrievals", 200, "items,ok"],
  ["/api/research/retrievals/retrieval_deadbeef", 400, "error,ok"],
  ["/api/research/retrievals/retrieval_deadbeef/resume", 405, "error,ok"],
  ["/api/research/analyses/analysis_deadbeef", 400, "error,ok"],
  ["/api/research/memory/approvals", 200, "items,ok"],
  ["/api/research/memory/snapshots", 200, "items,ok"],
  ["/api/research/memory/snapshots/mem_0000", 400, "error,ok"],
  ["/api/research/relationships", 200, "items,ok"],
  ["/api/research/relationships/rel_0000", 400, "error,ok"],
  ["/api/research/relationships/rel_0000/query", 405, "error,ok"],
  ["/api/universe", 200, "asOf,contractors,core,historicalInsiderScope,ok,onDemand,selection,sources,total"],
  ["/api/research/trials/trial_deadbeef", 400, "error,ok"],
  ["/api/research/context", 200, "asOf,coverage,datasets,experiments,latency,note,notebooks,ok,plans,source,tools"],
  ["/api/research/notebooks/nb_0000/export", 400, "error,ok"],
  ["/api/research/notebooks", 200, "items,ok"],
  ["/api/research/notebooks/nb_0000", 404, "error,ok"],
  ["/api/research/convergence", 200, "items,ok"],
  ["/api/research/convergence/cv_0000", 400, "error,ok"],
  ["/api/research/convergence/cv_0000/evaluate", 405, "error,ok"],
  ["/api/research/experiments", 200, "items,ok"],
  ["/api/research/experiments/exp_0000", 404, "error,ok"],
  ["/api/research/datasets", 200, "connectors,items,ok"],
  ["/api/research/contract-jobs", 200, "items,ok"],
  ["/api/research/contract-jobs/ev_0000", 400, "error,ok"],
  ["/api/research/contract-jobs/ev_0000/resume", 405, "error,ok"],
  ["/api/research/contract-jobs/ev_0000/pause", 405, "error,ok"],
  ["/api/research/contract-jobs/ev_0000/freeze", 405, "error,ok"],
  ["/api/research/contract-jobs/ev_0000/export", 400, "error,ok"],
  ["/api/research/datasets/ds_0000", 404, "error,ok"],
  ["/api/research/preview", 405, "error,ok"],
  ["/api/research/run", 405, "error,ok"],
  ["/api/research/runs/run_0000/replay", 405, "error,ok"],
  ["/api/research/runs/run_0000/export", 404, "error,ok"],
  ["/geo/states.geojson", 200, "application/geo+json"],
  ["/geo/nope.geojson", 404, "error,ok"],
  ["/api/health", 200, "ok"],
  ["/api/backtest", 200, "benchmarks,committees,defaults,limits,ok,sectors,sources"],
  [
    "/api/backtest?spec=%7B%22source%22%3A%22congress%22%7D",
    503,
    "building,description,error,missing,ok,runId,spec,trial",
  ],
  ["/api/backtest?spec=nope", 400, "error,missing,ok"],
  ["/api/backtest/replicate", 400, "error,missing,ok"],
  ["/api/backtest/search", 200, "defaults,ok,state"],
  ["/api/backtest/search?id=nope", 404, "error,missing,ok"],
  [
    "/api/ask",
    200,
    "configured,limits,missing,model,models,notice,ok,provider,small,sourcing,spend,strong,styles,tools,web",
  ],
  ["/api/tasks", 200, "asOf,budget,control,items,latency,ok,scheduler,source"],
  ["/api/tasks/runs/rn_none", 404, "error,missing,ok"],
  ["/api/tasks/tk_none/run", 405, "error,missing,ok"],
  ["/api/tasks/tk_none", 404, "error,missing,ok"],
  ["/api/tickers", 200, "items,ok"],
  ["/api/hq", 200, "asOf,items,latency,ok,source"],
  ["/api/hq/AAPL", 200, "asOf,item,latency,ok,source"],
  ["/api/sites", 200, "asOf,items,ok,source"],
  ["/api/congress/bills", 500, "error,ok"],
  ["/api/congress/bills/hr1-119/votes", 200, "error,items,ok"],
  ["/api/congress/bills/hr1-119/vote?chamber=senate", 200, "error,ok"],
  ["/api/congress/bills/hr1-119", 200, "error,ok"],
  ["/api/congress/calendar", 500, "error,ok"],
  ["/api/congress/votes?chamber=house", 500, "error,ok"],
  ["/api/congress/votes/house/119/1/1", 500, "error,ok"],
  ["/api/congress/members?q=pelosi", 500, "error,ok"],
  ["/api/congress/compare?a=P000197&b=S000148&chamber=house", 500, "error,ok"],
  ["/api/congress/roster", 500, "error,ok"],
  ["/api/congress/committees", 500, "error,ok"],
  ["/api/congress/committees/HSAS", 500, "error,ok"],
  ["/api/congress/member/P000197/trades", 200, "items,ok"],
  [
    "/api/congress/member/P000197/timeline",
    200,
    "asOf,building,committees,coverage,member,nearDays,ok,proximity,range,returns,sources,trades,votes",
  ],
  ["/api/congress/member/P000197?chamber=house", 500, "error,ok"],
  ["/api/congress/member/bogus", 404, "error,ok"],
  ["/api/lobby?client=Boeing", 200, "error,filings,ok,retryAt,source,unavailable"],
  ["/api/fec?name=Boeing", 500, "error,ok"],
  ["/api/contracts?symbol=LMT", 200, "asOf,error,items,latency,ok,scope,source"],
  ["/api/contracts/feed?sort=recent&days=30", 200, "asOf,error,items,latency,ok,scope,source"],
  ["/api/contracts/board", 200, "asOf,building,items,latency,ok,progress,source"],
  ["/api/contracts/dod", 200, "asOf,error,items,latency,ok,source"],
  ["/api/tickers/AAPL", 200, "contracts,fec,hq,lobby,ok,positions,quote,seats,ticker"],
  ["/api/tickers/ZZ-Q", 200, "error,ok"],
  [
    "/api/congress/leaders",
    200,
    "active,asOf,basis,benchmarkComparison,benchmarkComparisonReason,building,excessBottom,excessTop,late,latency,longest,minBuys,ok,progress,scoredMembers,source,tickers,tradesSource,window",
  ],
  ["/api/congress/feed", 200, "asOf,biggest,building,counts,late,latency,latest,ok,source,tickers,window"],
  ["/api/markets/politicians", 200, "asOf,building,coverage,dedupe,errors,from,items,latency,ok,progress,source"],
  ["/api/markets/insiders", 200, "asOf,errors,items,latency,ok,scanned,source"],
  ["/api/markets/whales", 200, "asOf,errors,items,latency,ok,source"],
  ["/api/markets/shorts", 200, "asOf,items,latency,ok,scanned,source"],
  ["/api/markets/shorts?symbol=AAPL", 500, "error,ok"],
  ["/api/markets/positions", 200, "asOf,feeds,items,latency,ok,source"],
  [
    "/api/markets/positions/AAPL",
    200,
    "asOf,congress,coverage,inJoin,insiders,name,ok,pacNote,pacs,shorts,symbol,whales",
  ],
  ["/api/news", 200, "asOf,errors,feeds,items,latency,ok,source"],
  ["/api/news/xpulse", 200, "accounts,asOf,latency,ok,posts,source,trends"],
  ["/api/markets/globals", 200, "adrs,arbNote,asOf,etfs,fx,indices,latency,ok,ratioNote,source"],
  ["/api/markets/supply", 200, "items,ok"],
  ["/api/markets/supply/AAPL", 200, "asOf,focus,indices,latency,name,nodes,ok,segments,series,source,symbol"],
  ["/api/weather/hazards", 200, "feeds,ok"],
  ["/api/weather/forecast?lat=29.76&lon=-95.37", 200, "error,forecast,ok,state"],
  ["/api/weather/forecast?lat=999&lon=0", 200, "error,ok"],
  ["/api/air?theater=hormuz", 200, "asOf,box,items,latency,milWorld,ok,source,theater"],
  ["/api/air/near?lat=40.75&lon=-73.99", 200, "asOf,error,items,lat,latency,lon,nm,ok,source"],
  ["/api/air/route/UAL1", 200, "callsign,error,ok,source"],
  ["/api/news/x", 200, "asOf,feeds,items,latency,mode,ok,source,tokenMissing,trends,trendsAsOf"],
  ["/api/markets/board", 200, "error,items,ok"],
  ["/api/markets/chart?symbol=AAPL&span=1d", 500, "error,ok"],
  ["/api/fx/board", 200, "asOf,items,latency,matrix,ok,source"],
  ["/api/crypto/board", 200, "asOf,global,items,latency,ok,source"],
  ["/api/macro/strip", 200, "asOf,items,latency,ok,source"],
  ["/api/macro/fomc", 500, "error,ok"],
  ["/api/calendar/macro?back=3&ahead=21", 200, "asOf,items,latency,ok,source"],
  ["/api/calendar/earnings", 200, "asOf,items,latency,ok,source"],
  ["/api/alerts?late=all", 200, "asOf,items,ok,sources"],
  ["/api/watchlist/activity", 200, "asOf,days,invalid,items,latency,max,ok"],
  ["/api/watchlist/activity?tickers=AAPL,ZZZZ&days=7", 200, "asOf,days,invalid,items,latency,max,ok"],
  ["/api/watchlist/activity/AAPL", 200, "asOf,badges,building,days,events,inJoin,name,ok,quote,sections,symbol"],
  ["/api/watchlist/activity/ZZZZ", 404, "error,missing,ok"],
  ["/api/notify", 200, "asOf,held,ok,recent,sentLastHour,settings"],
  ["/api/notify/test", 405, "error,missing,ok"],
  ["/api/live", 200, "asOf,checks,fresh,ok,poller,symbols"],
  ["/api/live/events", 200, "asOf,items,ok"],
  ["/api/live/seen", 405, "error,missing,ok"],
  ["/api/live/stream", 406, "error,missing,ok"],
  ["/api/live/simulate", 404, "error,missing,ok"],
  ["/api/intel/scope", 200, "arcs,asOf,days,events,from,kinds,len,ms,ok,partial,scope,to"],
  ["/api/intel/case/ticker/AAPL", 200, "asOf,headline,kind,latency,ok,signal,sources,stats,sub,subject"],
  ["/api/relations/node?id=ticker:NVDA", 200, "categories,node,ok"],
  [
    "/api/relations/expand?node=ticker:NVDA&category=supply",
    200,
    "asOf,category,edges,label,latency,limit,more,node,nodes,offset,ok,source,total",
  ],
  [
    "/api/relations/path?node=ticker:NVDA",
    200,
    "asOf,category,edges,label,latency,limit,more,node,nodes,note,offset,ok,source,total",
  ],
  ["/api/relations/expand?node=member:bogus&category=trade", 400, "error,ok"],
  ["/api/calendar/lobbying", 200, "asOf,items,latency,ok,source,totals"],
  ["/api/calendar/pacs", 500, "error,ok"],
  ["/api/markets/events?symbol=AAPL", 200, "asOf,failed,feeds,latency,marks,ok,source,symbol"],
  ["/api/corporate/lobbying/AAPL", 200, "asOf,byYear,filings,latency,ok,source,unavailable"],
  ["/api/corporate/pac/AAPL", 500, "error,ok"],
  ["/api/corporate/contracts/AAPL", 200, "asOf,awards,byYear,note,ok,parents,source"],
  ["/api/corporate/earnings/AAPL", 500, "error,ok"],
  ["/api/corporate/pac/ZZ-Q", 404, "error,ok"],
  ["/api/strait/news", 500, "error,ok"],
  ["/api/strait/ais", 200, "asOf,error,items,latency,ok,source"],
  ["/api/earth/imagery", 200, "asOf,layers,ok"],
  ["/api/earth/live", 500, "error,ok"],
  ["/api/earth/lanes", 500, "error,ok"],
  ["/api/strait/theaters", 200, "items,ok"],
  ["/api/search?q=AM", 200, "members,ok,sites,tickers"],
  ["/api/nope", 404, "error,ok"],
];

test("every manifest route has a smoke case", () => {
  const table = MANIFEST.map((r) => ({ id: r.id, match: compile(r.path) }));
  const hit = new Set();
  for (const [route] of SMOKE) {
    const found = table.find((r) => r.match(new URL(route, base).pathname));
    if (found) hit.add(found.id);
  }
  assert.deepEqual(
    MANIFEST.map((r) => r.id).filter((id) => !hit.has(id)),
    [],
  );
});

async function probe(route) {
  const res = await fetch(base + route, { signal: AbortSignal.timeout(90_000) });
  const type = res.headers.get("content-type") || "";
  const text = await res.text();
  if (!type.includes("application/json")) return { status: res.status, keys: type };
  return { status: res.status, keys: Object.keys(JSON.parse(text)).sort().join(",") };
}

for (const [route, status, keys] of SMOKE) {
  test(`smoke ${route}`, { timeout: 120_000 }, async () => {
    const got = await probe(route);
    if (process.env.ROUTES_RECORD) console.log(`RECORD ${JSON.stringify([route, got.status, got.keys])}`);
    assert.equal(got.status, status, `${route} status`);
    assert.equal(got.keys, keys, `${route} keys`);
  });
}
