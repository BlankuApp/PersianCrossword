// Persian motifs for the crossword's block cells. Cells are ~30px, so each motif is one bold
// silhouette (plus at most an accent) on a flat tile color — no fine line work.

interface Palette {
  readonly bg: string;
  readonly fg: string;
  readonly accent: string;
}

// Tile-work colors: lapis, turquoise, terracotta and deep green, each with gold/cream.
const PALETTES: readonly Palette[] = [
  { bg: "#1f3a6b", fg: "#e2bc5c", accent: "#46b3c0" },
  { bg: "#17727a", fg: "#f2e3bd", accent: "#1f3a6b" },
  { bg: "#963828", fg: "#f0d9a8", accent: "#1c5f6e" },
  { bg: "#20503f", fg: "#e2bc5c", accent: "#b8473a" },
];

// Star polygon with `points` tips around the tile center.
function star(points: number, outer: number, inner: number): string {
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    coords.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`);
  }
  return coords.join(" ");
}

const MOTIFS: readonly ((p: Palette) => string)[] = [
  // Khatam: eight-pointed star of two squares.
  ({ fg, accent }) =>
    `<polygon fill="${fg}" points="${star(8, 42, 30)}"/><circle cx="50" cy="50" r="13" fill="${accent}"/>`,
  // Shamseh: sun medallion.
  ({ fg, accent }) =>
    `<polygon fill="${fg}" points="${star(16, 44, 28)}"/><circle cx="50" cy="50" r="22" fill="${accent}"/><circle cx="50" cy="50" r="9" fill="${fg}"/>`,
  // Boteh jegheh (paisley).
  ({ fg, accent }) =>
    `<path fill="${fg}" d="M44 88C22 86 16 62 28 46C38 33 56 32 60 12C76 26 84 48 80 64C76 80 62 90 44 88Z"/><circle cx="50" cy="66" r="11" fill="${accent}"/>`,
  // Sarv (cypress).
  ({ fg, accent }) =>
    `<path fill="${fg}" d="M50 8C66 32 72 58 58 80H42C28 58 34 32 50 8Z"/><rect x="46" y="78" width="8" height="14" fill="${accent}"/>`,
  // Laleh (tulip).
  ({ fg, accent }) =>
    `<rect x="47" y="56" width="6" height="34" fill="${accent}"/><path fill="${accent}" d="M50 86C40 84 30 76 26 64C38 66 46 74 50 86ZM50 86C60 84 70 76 74 64C62 66 54 74 50 86Z"/><path fill="${fg}" d="M28 22L40 36L50 16L60 36L72 22L70 48C68 62 32 62 30 48Z"/>`,
  // Toranj and lachak: lobed carpet medallion with corner pieces.
  ({ bg, fg, accent }) =>
    `<circle cx="0" cy="0" r="22" fill="${accent}"/><circle cx="100" cy="0" r="22" fill="${accent}"/><circle cx="0" cy="100" r="22" fill="${accent}"/><circle cx="100" cy="100" r="22" fill="${accent}"/><path fill="${fg}" d="M50 14C62 14 68 26 68 32C74 32 86 38 86 50C86 62 74 68 68 68C68 74 62 86 50 86C38 86 32 74 32 68C26 68 14 62 14 50C14 38 26 32 32 32C32 26 38 14 50 14Z"/><circle cx="50" cy="50" r="10" fill="${bg}"/>`,
  // Anar (pomegranate).
  ({ fg, accent }) =>
    `<path fill="${fg}" d="M38 30L40 16L46 24L50 14L54 24L60 16L62 30Z"/><circle cx="50" cy="58" r="30" fill="${fg}"/><circle cx="50" cy="58" r="12" fill="${accent}"/>`,
  // Persepolis rosette: twelve-petal Achaemenid lotus.
  ({ fg, accent }) =>
    Array.from({ length: 12 }, (_, i) => `<ellipse cx="50" cy="22" rx="7" ry="14" fill="${fg}" transform="rotate(${i * 30} 50 50)"/>`).join("") +
    `<circle cx="50" cy="50" r="14" fill="${accent}"/><circle cx="50" cy="50" r="6" fill="${fg}"/>`,
  // Derakht-e zendegi: Gabbeh-rug tree of life.
  ({ fg, accent }) =>
    `<rect x="47" y="24" width="6" height="64" fill="${fg}"/>` +
    [40, 58, 74]
      .map((y) => `<ellipse cx="37" cy="${y}" rx="6" ry="13" fill="${fg}" transform="rotate(-50 37 ${y})"/><ellipse cx="63" cy="${y}" rx="6" ry="13" fill="${fg}" transform="rotate(50 63 ${y})"/>`)
      .join("") +
    `<ellipse cx="50" cy="20" rx="8" ry="13" fill="${fg}"/><rect x="34" y="86" width="32" height="8" fill="${accent}"/>`,
  // Tavoos: peacock.
  ({ fg, accent }) =>
    `<path fill="${accent}" d="M48 86C62 60 80 52 94 62C92 78 76 88 48 86Z"/><path fill="${fg}" d="M30 88C24 70 32 54 44 48C42 38 40 28 48 22C54 18 60 22 58 28L54 32C54 42 58 50 60 60C62 74 54 86 30 88Z"/><circle cx="46" cy="12" r="3.5" fill="${fg}"/><circle cx="53" cy="10" r="3.5" fill="${fg}"/><circle cx="60" cy="13" r="3.5" fill="${fg}"/>`,
  // Aftabeh: ewer.
  ({ fg, accent }) =>
    `<path d="M32 42C18 44 18 66 32 68" stroke="${fg}" stroke-width="6" fill="none"/><path fill="${fg}" d="M66 58L84 28L90 32L72 68Z"/><rect x="42" y="22" width="16" height="22" fill="${fg}"/><ellipse cx="50" cy="22" rx="12" ry="5" fill="${fg}"/><circle cx="50" cy="62" r="24" fill="${fg}"/><circle cx="50" cy="62" r="9" fill="${accent}"/>`,
  // Shaneh: rug comb symbol.
  ({ fg, accent }) =>
    `<rect x="16" y="18" width="68" height="24" rx="4" fill="${fg}"/><circle cx="50" cy="30" r="6" fill="${accent}"/>` +
    [20, 30, 40, 50, 60, 70, 80].map((x) => `<rect x="${x - 3}" y="40" width="6" height="42" rx="3" fill="${fg}"/>`).join(""),
  // Cheshm-zakhm: triangular amulet with tassels, woven into rugs against the evil eye.
  ({ fg, accent }) =>
    `<polygon fill="${fg}" points="50,10 84,60 16,60"/><circle cx="50" cy="44" r="8" fill="${accent}"/>` +
    [28, 50, 72].map((x) => `<rect x="${x - 2.5}" y="58" width="5" height="22" fill="${fg}"/><circle cx="${x}" cy="84" r="6" fill="${accent}"/>`).join(""),
  // Kilim gol: octagon with a four-point star.
  ({ bg, fg, accent }) =>
    // inner radius = outer·cos(π/8), so the star collapses to a plain octagon
    `<polygon fill="${fg}" points="${star(8, 44, 40.65)}"/><polygon fill="${bg}" points="${star(4, 32, 11)}"/><circle cx="50" cy="50" r="7" fill="${accent}"/>`,
  // Gol: six-petal rosette.
  ({ fg, accent }) =>
    [0, 60, 120]
      .map((deg) => `<ellipse cx="50" cy="50" rx="13" ry="40" fill="${fg}" transform="rotate(${deg} 50 50)"/>`)
      .join("") + `<circle cx="50" cy="50" r="12" fill="${accent}"/>`,
  // Kilim lozenge: stepped diamond.
  ({ bg, fg, accent }) =>
    `<polygon fill="${fg}" points="50,8 92,50 50,92 8,50"/><polygon fill="${bg}" points="50,26 74,50 50,74 26,50"/><polygon fill="${accent}" points="50,38 62,50 50,62 38,50"/>`,
  // Taq: pointed Persian arch.
  ({ fg, accent }) =>
    `<path fill="${fg}" d="M20 92V52C20 30 42 22 50 8C58 22 80 30 80 52V92Z"/><path fill="${accent}" d="M34 92V56C34 44 46 38 50 28C54 38 66 44 66 56V92Z"/>`,
];

function toDataUri(body: string, bg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/>${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// One palette per board (picked at random, so each visit looks different); one icon per motif.
export function blockIconSet(): readonly string[] {
  const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)]!;
  return MOTIFS.map((motif) => toDataUri(motif(palette), palette.bg));
}
