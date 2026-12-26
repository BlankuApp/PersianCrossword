// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

// A 128px canvas with the text's centre at x 64 and its baseline at y 96, one em being 64px.
function drawInk(left: number, top: number, right: number, bottom: number) {
  const data = new Uint8ClampedArray(128 * 128 * 4);
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) data[(y * 128 + x) * 4 + 3] = 255;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    { clearRect() {}, fillText() {}, getImageData: () => ({ data }) } as unknown as RenderingContext,
  );
}

const place = async (emoji: string) => {
  vi.resetModules(); // it keeps one canvas and remembers each picture
  const { Emoji } = await import("../app/components/Emoji");
  const text = render(<Emoji>{emoji}</Emoji>).container.querySelector("text")!;
  expect(text).toHaveTextContent(emoji);
  return [Number(text.getAttribute("x")), Number(text.getAttribute("y"))];
};

afterEach(() => vi.restoreAllMocks());

it("puts the middle of the drawn picture in the middle of the box", async () => {
  drawInk(48, 72, 95, 87); // middle: 8px right of the text's centre, 16px above the baseline
  expect(await place("🐠")).toEqual([37.5, 75]);
});

it("uses a usual position when the picture can't be measured", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  expect(await place("🐢")).toEqual([50, 85]);
});

it("ignores a picture that fills the whole canvas, as privacy browsers report", async () => {
  drawInk(0, 0, 127, 127);
  expect(await place("🐧")).toEqual([50, 85]);
});

it("still shows the emoji when the browser refuses to read the canvas", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect() {}, fillText() {}, getImageData() { throw new DOMException("blocked", "SecurityError"); },
  } as unknown as RenderingContext);
  expect(await place("🐝")).toEqual([50, 85]);
});
