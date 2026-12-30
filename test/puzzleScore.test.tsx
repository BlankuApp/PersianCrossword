// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PuzzleScore, type WordBurst } from "../app/components/PuzzleScore";

// jsdom has no Element.animate, so a finished word shows its points at once.
it("waits for a finished word before counting up, but drops at once", () => {
  const boardRef = { current: null };
  const show = (points: number, burst: WordBurst | null, waitForWord = true) => (
    <PuzzleScore points={points} burst={burst} waitForWord={waitForWord} boardRef={boardRef} />
  );
  const { rerender } = render(show(10, null));
  const score = () => screen.getByTitle("امتیاز این جدول").textContent;
  expect(score()).toBe("۱۰");

  rerender(show(12, null)); // letters that don't finish a word
  expect(score()).toBe("۱۰");

  rerender(show(13, { key: 1, cellKeys: [] }));
  expect(score()).toBe("۱۳");

  rerender(show(11, { key: 1, cellKeys: [] })); // letters removed
  expect(score()).toBe("۱۱");

  rerender(show(40, { key: 1, cellKeys: [] }, false)); // a cloud update, or the last letter
  expect(score()).toBe("۴۰");
});
