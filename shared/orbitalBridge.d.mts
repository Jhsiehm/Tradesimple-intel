export type GlobeState = "acquiring" | "synced" | "partial" | "stale" | "gap" | "failed" | "absent" | "denied";

export interface Subsystem {
  id: string;
  path: string;
  essential?: boolean;
  health?: boolean;
  refresh?: number;
  timeoutMs?: number;
}

export const SUBSYSTEMS: Subsystem[];

export function classify(status: number, body: unknown): { state: GlobeState; note?: string };

export interface GlobeTarget {
  postMessage(message: Record<string, unknown>, targetOrigin?: string): void;
}

export interface GlobeConnection {
  ready: Promise<void>;
  states: Map<string, GlobeState>;
  handoff(): Promise<void>;
  stop(): void;
}

export function connectGlobe(
  target: GlobeTarget,
  options?: { base?: string; fetchImpl?: typeof fetch; EventSourceImpl?: typeof EventSource },
): GlobeConnection;
