// Emoji fonts draw some pictures (a fish, a turtle) low in their box and every platform differs,
// so the picture itself is measured. SVG text because its baseline doesn't depend on the page font.
const EM = 64;
const SIDE = EM * 2;
const BASELINE = EM * 1.5;
const FONT = "sans-serif"; // the same in both places, so the measured picture is the one shown
const USUAL = { x: 50, y: 85 };

const measured = new Map<string, { readonly x: number; readonly y: number }>();
let context: CanvasRenderingContext2D | null = null;

function measure(emoji: string): { readonly x: number; readonly y: number } {
  if (!context) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return USUAL;
  }
  context.font = `${EM}px ${FONT}`;
  context.textAlign = "center";
  context.clearRect(0, 0, SIDE, SIDE);
  context.fillText(emoji, EM, BASELINE);
  const { data } = context.getImageData(0, 0, SIDE, SIDE);
  let left = SIDE, top = SIDE, right = -1, bottom = -1;
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      if (data[(y * SIDE + x) * 4 + 3]! < 40) continue; // faint edges and shadows
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  // Nothing drawn, or a browser that hides canvas contents from pages.
  if (right < 0 || left === 0 || top === 0 || right === SIDE - 1 || bottom === SIDE - 1) return USUAL;
  return {
    x: 50 - (((left + right + 1) / 2 - EM) / EM) * 100,
    y: 50 - (((top + bottom + 1) / 2 - BASELINE) / EM) * 100,
  };
}

export function Emoji({ children }: { readonly children: string }) {
  let place = measured.get(children);
  if (!place) {
    try {
      place = measure(children);
    } catch {
      place = USUAL; // some browsers and extensions refuse canvas reads by throwing
    }
    measured.set(children, place);
  }
  return (
    <svg className="emoji" viewBox="0 0 100 100" width="1em" height="1em" aria-hidden="true">
      <text {...place} textAnchor="middle" fontSize="100" fontFamily={FONT}>{children}</text>
    </svg>
  );
}
