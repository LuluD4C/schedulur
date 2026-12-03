// Appearance: main colour, background colour and background pattern.
// Turned into a small stylesheet so it works in light and dark mode, and cached so the
// page opens in your colours before it has even signed in (see the script in index.html).

export const ACCENTS = [
  { id: "leaf", name: "Leaf green", l: "#2f5e3c", d: "#a9d394" },
  { id: "teal", name: "Teal", l: "#1f6f68", d: "#7fd1c4" },
  { id: "navy", name: "Navy", l: "#2f4a8a", d: "#a3b4ec" },
  { id: "cornflower", name: "Cornflower", l: "#2b6cb0", d: "#8cc4f2" },
  { id: "violet", name: "Violet", l: "#6a4fb3", d: "#c3b0f2" },
  { id: "plum", name: "Plum", l: "#85407f", d: "#d39cc9" },
  { id: "berry", name: "Berry", l: "#a83f66", d: "#f28fb3" },
  { id: "rust", name: "Rust", l: "#b5532e", d: "#f0a07a" },
  { id: "mustard", name: "Mustard", l: "#9a6f0d", d: "#e2b35a" },
  { id: "charcoal", name: "Charcoal", l: "#36363c", d: "#d0d0d6" },
  // pastels: dark text on them, and a deeper shade wherever the colour is used for text
  { id: "mint", name: "Mint", l: "#a8dcc0", pastel: true },
  { id: "sage", name: "Sage", l: "#bcd2b0", pastel: true },
  { id: "babyblue", name: "Baby blue", l: "#b5d4f4", pastel: true },
  { id: "lilac", name: "Lilac", l: "#cdb8ee", pastel: true },
  { id: "babypink", name: "Baby pink", l: "#f7bfd3", pastel: true },
  { id: "peach", name: "Peach", l: "#f9c3a3", pastel: true },
  { id: "butter", name: "Butter", l: "#f6e08f", pastel: true },
];

export const BACKGROUNDS = [
  { id: "", name: "Oat (original)", c: "#f6f3ee" },
  { id: "#ffffff", name: "White", c: "#ffffff" },
  { id: "#fbf7ec", name: "Cream", c: "#fbf7ec" },
  { id: "#fbeef2", name: "Blush", c: "#fbeef2" },
  { id: "#fdf0e6", name: "Apricot", c: "#fdf0e6" },
  { id: "#fbf5df", name: "Butter", c: "#fbf5df" },
  { id: "#edf6ef", name: "Mint", c: "#edf6ef" },
  { id: "#edf3fb", name: "Sky", c: "#edf3fb" },
  { id: "#f3eefa", name: "Lilac", c: "#f3eefa" },
  { id: "#eeeeec", name: "Stone", c: "#eeeeec" },
];

const svg = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'>${body}</svg>`)}")`;
const HEART = "M12 21s-7-4.4-9.3-8.6C1 9 3 5.5 6.5 5.5c2 0 3.5 1.2 5.5 3.5 2-2.3 3.5-3.5 5.5-3.5C21 5.5 23 9 21.3 12.4 19 16.6 12 21 12 21z";
const SPARK = "M12 2c.6 4.8 2.2 6.4 7 7-4.8.6-6.4 2.2-7 7-.6-4.8-2.2-6.4-7-7 4.8-.6 6.4-2.2 7-7z";
const DAISY = [[12, 7], [16.8, 10.5], [14.9, 16], [9.1, 16], [7.2, 10.5]].map(([x, y]) => `<circle cx='${x}' cy='${y}' r='3.3'/>`).join("");
const twice = (shape, s = 0.62) => `<g transform='translate(3 3) scale(${s})'>${shape}</g><g transform='translate(27 27) scale(${s})'>${shape}</g>`;
const masked = (img, size = 48) => `background-color:var(--pat2);-webkit-mask:${img} 0 0/${size}px ${size}px repeat;mask:${img} 0 0/${size}px ${size}px repeat;`;

export const PATTERNS = [
  { id: "none", name: "None", css: "" },
  { id: "gingham", name: "Gingham", css: "background-image:linear-gradient(90deg,var(--pat) 50%,transparent 0),linear-gradient(var(--pat) 50%,transparent 0);background-size:30px 30px;" },
  { id: "dots", name: "Polka dots", css: "background-image:radial-gradient(circle,var(--pat2) 2.6px,transparent 3.2px),radial-gradient(circle,var(--pat2) 2.6px,transparent 3.2px);background-size:26px 26px;background-position:0 0,13px 13px;" },
  { id: "stripes", name: "Stripes", css: "background-image:repeating-linear-gradient(-45deg,var(--pat) 0 9px,transparent 9px 22px);" },
  { id: "grid", name: "Grid paper", css: "background-image:linear-gradient(var(--pat2) 1px,transparent 1px),linear-gradient(90deg,var(--pat2) 1px,transparent 1px);background-size:24px 24px;" },
  { id: "checks", name: "Checks", css: "background-image:conic-gradient(var(--pat) 25%,transparent 0 50%,var(--pat) 0 75%,transparent 0);background-size:36px 36px;" },
  { id: "hearts", name: "Hearts", css: masked(svg(twice(`<path d='${HEART}'/>`))) },
  { id: "sparkles", name: "Sparkles", css: masked(svg(twice(`<path d='${SPARK}'/>`, 0.7))) },
  { id: "daisies", name: "Daisies", css: masked(svg(twice(DAISY, 0.6))) },
];

export const STRENGTHS = [{ id: 1, name: "Subtle" }, { id: 2, name: "Medium" }, { id: 3, name: "Bold" }];
// Background shade: follow the theme, or stay light (or dark) whatever the theme. Cards keep the theme either way.
export const BG_MODES = [{ id: "auto", name: "Match theme" }, { id: "light", name: "Always light" }, { id: "dark", name: "Always dark" }];
export const DEFAULT_LOOK = { accent: "leaf", bg: "", pattern: "none", strength: 2, bgMode: "auto" };

export function cleanLook(l) {
  l = l && typeof l === "object" ? l : {};
  return {
    accent: ACCENTS.some((a) => a.id === l.accent) ? l.accent : "leaf",
    bg: typeof l.bg === "string" && /^#[0-9a-f]{6}$/i.test(l.bg) ? l.bg.toLowerCase() : "",
    pattern: PATTERNS.some((p) => p.id === l.pattern) ? l.pattern : "none",
    strength: [1, 2, 3].includes(l.strength) ? l.strength : 2,
    bgMode: BG_MODES.some((m) => m.id === l.bgMode) ? l.bgMode : "auto",
  };
}
export const sameLook = (a, b) => JSON.stringify(cleanLook(a)) === JSON.stringify(cleanLook(b));

// Variables that colour a pattern; also used by the little previews in Edit profile.
export const patVars = (pct, c = "var(--accent)") => `--pat:color-mix(in srgb,${c} ${pct}%,transparent);--pat2:color-mix(in srgb,${c} ${Math.min(pct * 2, 60)}%,transparent);`;

// Text colours for something sitting on a light or a dark background.
const INK = {
  light: "--ink:#1d181b;--ink-2:#4a4146;--muted:#7a7075;--plum:#85407f;--line:#e6dfd6;--line-2:#efe9e1;",
  dark: "--ink:#f2edeb;--ink-2:#cdc4c8;--muted:#978c92;--plum:#d39cc9;--line:#3b363a;--line-2:#322e32;",
};
// Rules that only apply in one theme. Wrapped in :where() where it matters so they never outrank the stylesheet.
const THEME = {
  light: ['@media (prefers-color-scheme: light){html:root:not([data-theme="dark"])', 'html:root[data-theme="light"]'],
  dark: ['@media (prefers-color-scheme: dark){html:root:not([data-theme="light"])', 'html:root[data-theme="dark"]'],
};
const inTheme = (t, decl) => `${THEME[t][0]}{${decl}}}${THEME[t][1]}{${decl}}`;
const inThemeBelow = (t, sub, decl) => {
  const [m, attr] = THEME[t], media = m.slice(0, m.indexOf("{") + 1), root = m.slice(m.indexOf("{") + 1);
  return `${media}:where(${root}) ${sub}{${decl}}}:where(${attr}) ${sub}{${decl}}`;
};
// Everything drawn on a card-like surface: these keep the theme's text colours when the page background is flipped.
// See-through variants (ghost buttons and the like) take their text colour from whatever they sit on.
let surfaceList = null, clearList = null;
function surfaces() {
  if (surfaceList) return surfaceList;
  const out = new Set(["dialog"]), clear = new Set();
  const split = (sel) => { const parts = []; let depth = 0, cur = ""; for (const ch of sel) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && !depth) { parts.push(cur.trim()); cur = ""; } else cur += ch; } parts.push(cur.trim()); return parts; };
  const walk = (rules) => { for (const r of rules) {
    if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
    if (!r.selectorText || !r.style) continue;
    const bg = r.style.getPropertyValue("background") + " " + r.style.getPropertyValue("background-color");
    const sels = split(r.selectorText).filter((s) => s && !s.includes("::") && !/^(html|body|:root)\b/.test(s));
    if (/var\(--(surface|surface-2|hover|[a-z]+-soft)\)/.test(bg)) sels.forEach((s) => out.add(s));
    else if (/^\s*(none|transparent)\b/.test(bg)) sels.forEach((s) => clear.add(s));
  } };
  for (const sh of document.styleSheets) { if (sh.ownerNode?.id === "lookCss") continue; try { walk(sh.cssRules); } catch {} }
  clearList = [...clear].join(",");
  return (surfaceList = [...out].join(","));
}

export function lookCss(look) {
  const l = cleanLook(look), a = ACCENTS.find((x) => x.id === l.accent), p = PATTERNS.find((x) => x.id === l.pattern);
  const acc = { light: a.l, dark: a.pastel ? a.l : a.d };
  const accText = { light: a.pastel ? `color-mix(in oklab,${a.l} 42%,#1d181b)` : a.l, dark: acc.dark };
  const PCT = { light: [0, 7, 11, 16], dark: [0, 6, 9, 13] };
  const tone = (t) => (l.bgMode === "auto" ? t : l.bgMode);
  const bgOf = (tn) => (tn === "light" ? l.bg || "#f6f3ee" : l.bg ? `color-mix(in oklab,${l.bg} 9%,#1c1a1c)` : "#1c1a1c");
  let css = "";
  for (const t of ["light", "dark"]) {
    let root = "";
    if (a.id !== "leaf") {
      if (t === "light") root += a.pastel
        ? `--accent:${a.l};--accent-hover:color-mix(in oklab,${a.l} 85%,#000);--accent-soft:color-mix(in oklab,${a.l} 32%,#fff);--accent-ink:#1d181b;`
          + `--accent-text:${accText.light};--brand-2:color-mix(in oklab,${a.l} 60%,#1d181b);--brand-1:color-mix(in oklab,${a.l} 30%,#0d0b0c);`
        : `--accent:${a.l};--accent-hover:color-mix(in oklab,${a.l} 82%,#000);--accent-soft:color-mix(in oklab,${a.l} 13%,#fff);--accent-ink:#fff;`
          + `--accent-text:${a.l};--brand-2:${a.l};--brand-1:color-mix(in oklab,${a.l} 48%,#000);`;
      // Dark theme: the colour exactly as picked on buttons, tabs and today; a lighter shade only where it's used as text.
      else root += a.pastel
        ? `--accent:${a.l};--accent-hover:color-mix(in oklab,${a.l} 85%,#fff);--accent-soft:color-mix(in oklab,${a.l} 16%,#272427);--accent-ink:#141214;--accent-text:${a.l};`
        : `--accent:${a.l};--accent-hover:color-mix(in oklab,${a.l} 85%,#fff);--accent-soft:color-mix(in oklab,${a.l} 24%,#272427);--accent-ink:#fff;--accent-text:${a.d};`
          + `--brand-2:${a.l};--brand-1:color-mix(in oklab,${a.l} 48%,#000);`;
    }
    const tn = tone(t), flipped = tn !== t;
    if (l.bg || flipped) root += `--bg:${bgOf(tn)};`;
    if (l.bg && t === "light" && !flipped) root += `--surface-2:color-mix(in oklab,${l.bg} 45%,#fff);--hover:color-mix(in oklab,${l.bg} 93%,#000);`;
    if (p.css) root += patVars(PCT[tn][l.strength], acc[tn]);
    if (root) css += inTheme(t, root);
    if (flipped) {
      css += inThemeBelow(t, "body", INK[tn] + `--accent-text:${accText[tn]};color:var(--ink);`);
      css += inThemeBelow(t, `:where(${surfaces()})`, INK[t] + `--accent-text:${accText[t]};color:var(--ink);`);
      // The top bar stays in the theme too (it's see-through, so give it the theme's own background).
      css += inThemeBelow(t, ".topbar", INK[t] + `--bg:${t === "light" ? "#f6f3ee" : "#1c1a1c"};--accent-text:${accText[t]};color:var(--ink);`);
      if (clearList) css += inThemeBelow(t, `:where(${clearList})`, "--ink:inherit;--ink-2:inherit;--muted:inherit;--plum:inherit;--line:inherit;--line-2:inherit;--accent-text:inherit;color:inherit;");
    }
  }
  if (p.css) css += `html:root body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;${p.css}}`;
  return css;
}

const CSS_KEY = "schedulur-look-css", LOOK_KEY = "schedulur-look";
// Remembered per account (and, for the sign-in page, whoever used this browser last).
export function cachedLook(uid) {
  try { return cleanLook(JSON.parse(localStorage.getItem(uid ? `${LOOK_KEY}:${uid}` : LOOK_KEY) || "null")); } catch { return { ...DEFAULT_LOOK }; }
}
export function applyLook(look, { remember = false, uid = "" } = {}) {
  const css = lookCss(look);
  let el = document.getElementById("lookCss");
  if (!el) { el = document.createElement("style"); el.id = "lookCss"; document.head.append(el); }
  if (el.textContent !== css) el.textContent = css;
  if (remember) try {
    const j = JSON.stringify(cleanLook(look));
    localStorage.setItem(LOOK_KEY, j); localStorage.setItem(CSS_KEY, css);
    if (uid) localStorage.setItem(`${LOOK_KEY}:${uid}`, j);
  } catch {}
}
