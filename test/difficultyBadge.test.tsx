// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DifficultyBadge } from "../app/pages/HomePage";

vi.mock("../app/firebase", () => ({ db: {}, storage: {}, auth: {}, functions: {}, storageFileUrl: (path: string) => path }));

it("shows a level that was imported as a number", () => {
  render(<DifficultyBadge difficulty={3 as unknown as string} />);
  expect(screen.getByText("3")).toBeInTheDocument();
});
