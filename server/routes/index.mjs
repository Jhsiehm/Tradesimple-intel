import { handlers as research } from "./research.mjs";
import { warmStartupGroup } from "./startup.mjs";
import { handlers as policy } from "./policy.mjs";
import { handlers as workflows } from "./workflows.mjs";
import { createRouter } from "../router.mjs";
import { MANIFEST } from "./manifest.mjs";
import { handlers as system } from "./system.mjs";
import { handlers as congress } from "./congress.mjs";
import { handlers as markets } from "./markets.mjs";
import { handlers as corporate } from "./corporate.mjs";
import { handlers as world } from "./world.mjs";
import { handlers as relations } from "./relations.mjs";
import { handlers as backtest } from "./backtest.mjs";
import { handlers as ask } from "./ask.mjs";
import { handlers as tasks } from "./tasks.mjs";
import { handlers as watchlist } from "./watchlist.mjs";
import { handlers as notify } from "./notify.mjs";
import { handlers as live } from "./live.mjs";

export { MANIFEST };

export const handlers = {
  startup: (ctx) => warmStartupGroup(ctx, handlers),
  ...research,
  ...policy,
  ...workflows,
  ...system,
  ...congress,
  ...markets,
  ...corporate,
  ...world,
  ...relations,
  ...backtest,
  ...ask,
  ...tasks,
  ...watchlist,
  ...notify,
  ...live,
};

export const router = () => createRouter(MANIFEST, handlers);
