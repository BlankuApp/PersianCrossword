import { lazy, Suspense, useEffect, useMemo } from "react";
import type { CrosswordJson } from "../src/index";
import { gridKey } from "./admin/gridKey";
import { getPuzzleById, usePuzzleLibrary } from "./puzzleLibrary";
import { refreshPuzzleCatalog } from "./puzzleSync";
import { useHashRoute, useHardwareBackButton, navigate, goHome } from "./router";
import { GardenPage } from "./pages/GardenPage";
import { HomePage } from "./pages/HomePage";
import { SolverPage, type PuzzleEditor } from "./pages/SolverPage";
import { AuthProvider, useAuth } from "./AuthContext";
import { ContactPage } from "./support/ContactPage";
import { SupportPage } from "./support/SupportPage";

// Admin screens (and their Firebase Storage code) load only when an admin opens them.
const AdminPage = lazy(() => import("./admin/AdminPage"));
const DraftPage = lazy(() => import("./admin/DraftPage"));
const adminApi = () => import("./admin/adminApi");

// An admin's fixes to a published puzzle go straight to players.
function publishedEditor(id: string): PuzzleEditor {
  const save = async (json: CrosswordJson) => {
    await (await adminApi()).savePublishedPuzzle(id, json);
    await refreshPuzzleCatalog();
  };
  return {
    kind: "published",
    save,
    // A published puzzle's id is locked, so the new id is ignored.
    saveMeta: (json: CrosswordJson) => save(json),
    unpublish: async () => {
      await (await adminApi()).unpublishPuzzle(id);
      navigate(`#/admin/draft/${encodeURIComponent(id)}`);
      await refreshPuzzleCatalog();
    },
  };
}

function AppRoutes() {
  const route = useHashRoute();
  useHardwareBackButton(route);
  const { isAdmin } = useAuth();
  // Re-render when downloaded puzzles arrive or change.
  const { ready } = usePuzzleLibrary();
  const puzzleId = route.name === "puzzle" ? route.id : undefined;
  const editor = useMemo(() => (isAdmin && puzzleId ? publishedEditor(puzzleId) : undefined), [isAdmin, puzzleId]);

  // Redirect unknown puzzle ids back to home, once the first check for new puzzles is done
  useEffect(() => {
    if (ready && route.name === "puzzle" && !getPuzzleById(route.id)) {
      navigate("#/");
    }
  }, [route, ready]);

  if (route.name === "garden") return <GardenPage />;
  if (route.name === "contact") return <ContactPage />;
  if (route.name === "support") return <SupportPage />;
  if (route.name === "supportThread") return <SupportPage threadId={route.id} />;

  if (route.name === "admin" || route.name === "draft") {
    return (
      <Suspense fallback={null}>
        {route.name === "admin" ? <AdminPage /> : <DraftPage id={route.id} />}
      </Suspense>
    );
  }

  if (route.name === "puzzle") {
    const puzzle = getPuzzleById(route.id);
    if (puzzle) {
      return (
        <SolverPage
          // Grid changes start fresh; sign-in and clue-only updates keep open dialogs.
          // SolverPage reloads persisted letters when updated puzzle JSON arrives.
          key={`${puzzle.id}:${gridKey(puzzle.json)}`}
          id={puzzle.id}
          slotId={route.slotId}
          json={puzzle.json}
          solutionImageUrl={puzzle.solutionImageUrl}
          sourceImageUrl={puzzle.sourceImageUrl}
          editor={editor}
          onBack={route.from === "admin-support" ? () => navigate("#/admin?tab=support") : goHome}
          backLabel={route.from === "admin-support" ? "بازگشت به گزارش‌ها و پیام‌ها" : undefined}
        />
      );
    }
    return null; // will redirect via effect above
  }

  return <HomePage />;
}

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
