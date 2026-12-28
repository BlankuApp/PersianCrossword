import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { upgradeLocalProgress } from "./cloudProgress";
import { authErrorMessage } from "./components/AuthButton";
import { installFlexGapFallback } from "./flexGapFallback";
import { finishGoogleRedirect } from "./googleRedirect";
import { startPuzzleSync } from "./puzzleSync";
import "./styles.css";

upgradeLocalProgress();
void startPuzzleSync();
finishGoogleRedirect().catch((error: unknown) => window.alert(authErrorMessage(error)));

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
