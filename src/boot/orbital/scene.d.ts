export interface OrbitalSceneProps {
  assets: { land: string; network: string; districts: string };
  /** "live": states come from the bridge. "replay": the canvas's recorded snapshot sequence (demo builds). */
  source: "live" | "replay";
  overrides?: Record<string, { code?: string; name?: string; rows?: [string, string][]; local?: boolean }>;
  enterLabel?: string;
  density?: "fine" | "medium" | "coarse";
  activity?: "low" | "medium" | "high";
  onEnter?: () => void;
  onHost?: (event: { event: string }) => void;
  onState?: (state: { ready: boolean; line: string; glFail: boolean }) => void;
}

export class OrbitalScene {
  constructor(props: OrbitalSceneProps);
  mount(container: HTMLElement): this;
  onBridge(message: Record<string, unknown>): void;
  allowEnter(): void;
  dispose(): void;
}
