import type { GraphicTheme, GraphicTone } from "./graphic";

const channel = (hex: string, at: number) => {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

/** WCAG contrast between two colors, from 1 to 21. */
export const contrast = (first: string, second: string) => {
  const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b) as [number, number];
  return (high + 0.05) / (low + 0.05);
};

const HEX = /^#[0-9a-f]{6}$/i;
const LIGHT_INK = "#FFFFFF";
const DARK_INK = "#111318";

const FONTS: Record<string, { display: string; body: string }> = {
  minimal: { display: "Poppins", body: "Lexend" },
  editorial: { display: "Playfair Display", body: "Lexend" },
};

const DEFAULT_COLORS = { from: "#0C1222", to: "#1a2744", accent: "#F5B942" };

/** Colors and type for a look. A look with unusable colors gets the default ones. */
export const themeForPreset = (preset: { id: string; poster: { from: string; to: string; accent: string } } | null): GraphicTheme => {
  const poster = preset?.poster;
  const colors = poster && [poster.from, poster.to, poster.accent].every((color) => HEX.test(color)) ? poster : DEFAULT_COLORS;
  const fonts = FONTS[preset?.id ?? ""] ?? { display: "Montserrat", body: "Lexend" };
  return {
    background: colors.from,
    background2: colors.to,
    ink: contrast(LIGHT_INK, colors.from) >= contrast(DARK_INK, colors.from) ? LIGHT_INK : DARK_INK,
    accent: colors.accent,
    ...fonts,
  };
};

/** Colors the person asked for in their directions. Empty strings leave the look's own. */
export interface AskedColors {
  background?: string;
  accent?: string;
}

const shade = (hex: string, toward: number, share: number) =>
  `#${[1, 3, 5].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - share) + toward * share).toString(16).padStart(2, "0")).join("")}`;

/** The look with the person's own colors in it. The ink follows, so text stays readable. */
export const withColors = (theme: GraphicTheme, colors: AskedColors | null | undefined): GraphicTheme => {
  const background = colors?.background && HEX.test(colors.background) ? colors.background : null;
  const accent = colors?.accent && HEX.test(colors.accent) ? colors.accent : null;
  if (!background) return accent ? { ...theme, accent } : theme;
  const ink = contrast(LIGHT_INK, background) >= contrast(DARK_INK, background) ? LIGHT_INK : DARK_INK;
  // The second color of the gradient moves away from the ink, so it never costs contrast.
  return { ...theme, background, background2: shade(background, ink === LIGHT_INK ? 0 : 255, 0.18), ink, accent: accent ?? theme.accent };
};

export interface GraphicPalette {
  background: string;
  background2: string;
  ink: string;
  /** For figures and shapes. Always readable on the background. */
  accent: string;
  /** Text on an accent shape. */
  onAccent: string;
  /** False when the accent can't be told apart from the plain text, so stressed words need a box. */
  accentStandsOut: boolean;
}

const READABLE = 3;

/** The colors one scene draws with, so that nothing is ever unreadable on its background. */
export const paletteFor = (theme: GraphicTheme, tone: GraphicTone): GraphicPalette => {
  const readableOn = (background: string) =>
    contrast(theme.ink, background) >= contrast(theme.background, background) ? theme.ink : theme.background;
  const background = tone === "accent" ? theme.accent : tone === "invert" ? theme.ink : theme.background;
  const ink = tone === "base" ? theme.ink : readableOn(background);
  const usable = tone !== "accent" && contrast(theme.accent, background) >= READABLE;
  const accent = usable ? theme.accent : ink;
  return {
    background,
    background2: tone === "base" ? theme.background2 : background,
    ink,
    accent,
    onAccent: contrast(theme.ink, accent) >= contrast(theme.background, accent) ? theme.ink : theme.background,
    accentStandsOut: usable && accent.toLowerCase() !== ink.toLowerCase() && contrast(accent, ink) >= 1.3,
  };
};
