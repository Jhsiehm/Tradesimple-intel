import type { StartupCheck } from "./startup.mjs";
export const ORBITAL_SERVICES: [string, string, string, string][];
export const ORBITAL_TARGETS: Record<string, string[]>;
export function orbitalStartupStates(checks: StartupCheck[]): { id: string; state: string }[];
export function terminalStartupReady(enabled: boolean, checks: StartupCheck[]): boolean;
