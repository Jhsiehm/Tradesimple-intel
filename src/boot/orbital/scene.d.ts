export interface OrbitalSceneProps {
  assets: { land: string; network: string; districts: string };
  /** Measured startup states from TerminalGate. */
  source: "live";
  overrides?: Record<string, { code?: string; name?: string; rows?: [string, string][]; local?: boolean }>;
  density?: "fine" | "medium" | "coarse";
  activity?: "low" | "medium" | "high";
  onHost?: (event: { event: string }) => void;
  onState?: (state: { ready: boolean; line: string; glFail: boolean }) => void;
}

export class OrbitalScene {
  constructor(props: OrbitalSceneProps);
  mount(container: HTMLElement): this;
  onBridge(message: Record<string, unknown>): void;
  dispose(): void;
}
