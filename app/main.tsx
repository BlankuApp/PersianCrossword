import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { isWebApp } from "./appPromo";
import { upgradeLocalProgress } from "./cloudProgress";
import { authErrorMessage } from "./components/AuthButton";
import { installFlexGapFallback } from "./flexGapFallback";
import { finishGoogleRedirect } from "./googleRedirect";
import { startPuzzleSync } from "./puzzleSync";
import "./styles.css";

upgradeLocalProgress();
void startPuzzleSync();
finishGoogleRedirect().catch((error: unknown) => window.alert(authErrorMessage(error)));

// Opens the site without internet (scripts/serviceWorker.js). Only a build has the file.
if (import.meta.env.PROD && isWebApp() && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch((error: unknown) => console.warn("[offline] setup failed", error));
}

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element was not found.");
}

installFlexGapFallback();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
