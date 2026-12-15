export type StartupStatus = "waiting" | "loading" | "ready" | "pending" | "error";
export type StartupFeed = {
  id: string;
  path?: string;
  status: StartupStatus;
  message: string;
  source?: string;
  asOf?: string;
};
export type StartupCheck = { id: string; name: string; status: StartupStatus; message?: string; feeds?: StartupFeed[] };
export const STARTUP_GROUPS: { id: string; name: string; routes: [string, string][] }[];
export function startupReceipt(body: unknown): { status: StartupStatus; message: string };
