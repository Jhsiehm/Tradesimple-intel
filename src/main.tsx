import { Fragment, StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { LoadingScreen } from "./auth/LoadingScreen";
const App = lazy(() => import("./App").then((m) => ({ default: m.App })));
const CloudApp = lazy(() => import("./auth/TerminalGate").then((m) => ({ default: m.TerminalGate })));
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import "./theme/chroma.css";
import "./design/tokens.css";
import "./design/terminalTheme.css";

if (import.meta.env.VITE_TERMINAL_COLORS !== "0") document.documentElement.classList.add("tsi-theme", "tsi-terminal");

/** Dev-only icon review sheet at `#icons`. */
const IconSheet = import.meta.env.DEV
  ? lazy(() => import("./ui/icons/IconSheet").then((m) => ({ default: m.IconSheet })))
  : null;
const PalettePreview = import.meta.env.DEV
  ? lazy(() => import("./theme/PalettePreview").then((m) => ({ default: m.PalettePreview })))
  : null;
if (PalettePreview)
  window.addEventListener("hashchange", (e) => {
    if (e.newURL.endsWith("#palette") || e.oldURL.endsWith("#palette")) location.reload();
  });
const MaterialSheet = import.meta.env.DEV
  ? lazy(() => import("./design/MaterialSheet").then((m) => ({ default: m.MaterialSheet })))
  : null;
if (MaterialSheet)
  window.addEventListener("hashchange", (e) => {
    if (e.newURL.endsWith("#materials") || e.oldURL.endsWith("#materials")) location.reload();
  });
if (IconSheet)
  window.addEventListener("hashchange", (e) => {
    if (e.newURL.endsWith("#icons") || e.oldURL.endsWith("#icons")) location.reload();
  });

const Root = import.meta.env.VITE_CLOUD === "1" || location.pathname === "/sign-in" ? Fragment : StrictMode;
createRoot(document.getElementById("root")!).render(
  <Root>
    {import.meta.env.VITE_CLOUD === "1" || location.pathname === "/sign-in" ? (
      <Suspense fallback={<LoadingScreen phase="Loading your secure terminal" />}>
        <CloudApp />
      </Suspense>
    ) : PalettePreview && location.hash === "#palette" ? (
      <Suspense fallback={null}>
        <PalettePreview />
      </Suspense>
    ) : MaterialSheet && location.hash === "#materials" ? (
      <Suspense fallback={null}>
        <MaterialSheet />
      </Suspense>
    ) : IconSheet && location.hash === "#icons" ? (
      <Suspense fallback={null}>
        <IconSheet />
      </Suspense>
    ) : (
      <Suspense fallback={null}>
        <App />
      </Suspense>
    )}
  </Root>,
);
