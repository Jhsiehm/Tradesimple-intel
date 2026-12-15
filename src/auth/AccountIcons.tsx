export type AccountIconName =
  | "compass"
  | "globe"
  | "signal"
  | "profile"
  | "workspace"
  | "accessibility"
  | "security"
  | "close"
  | "exit";
const paths: Record<AccountIconName, string[]> = {
  compass: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z", "M12 1v2m0 18v2M1 12h2m18 0h2"],
  globe: [
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    "M3 12h18M5 6.5c4 2 10 2 14 0M5 17.5c4-2 10-2 14 0",
    "M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z",
  ],
  signal: ["M3 18V6m6 12v-8m6 8V4m6 14v-5", "M2 21h20"],
  profile: ["M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z", "M4 21v-2a8 8 0 0 1 16 0v2"],
  workspace: ["M3 4h18v16H3Z", "M3 9h18M9 9v11", "M6 6.5h.01M9 6.5h.01"],
  accessibility: ["M14.5 4a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z", "M3 9l9 2 9-2M12 11v5m0 0-5 6m5-6 5 6"],
  security: ["m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z", "m8 12 3 3 5-6"],
  close: ["m6 6 12 12M18 6 6 18"],
  exit: ["M10 3H4v18h6", "M9 12h12m-5-5 5 5-5 5"],
};
export function AccountIcon({ name, size = 20 }: { name: AccountIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
