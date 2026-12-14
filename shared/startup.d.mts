export type StartupStatus = "waiting" | "loading" | "ready" | "pending" | "error";
export type StartupCheck = { id: string; name: string; status: StartupStatus; message?: string };
export const STARTUP_GROUPS: { id: string; name: string; routes: [string, string][] }[];
export function startupReceipt(body: unknown): { status: StartupStatus; message: string };
