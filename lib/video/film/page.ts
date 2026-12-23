import type { TimedWord } from "../captions";
import { FILM_KIT } from "./kit";

export interface FilmProps {
  /** The film: JavaScript defining `film({ canvas, width, height, seconds, words, kit })`, which returns `draw(time)`. */
  code: string;
  words: TimedWord[];
  seconds: number;
  width: number;
  height: number;
}

const inScript = (value: string) => value.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

/**
 * The sealed page a film draws in. The code was written by a model, so the page is loaded in a
 * sandboxed frame of its own origin, and its policy lets it reach nothing: no network, no files,
 * no storage, no parent page. It hears one thing, which moment to draw, and answers when it has.
 */
export const filmPage = ({ code, words, seconds, width, height }: FilmProps) => `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:">
<style>html,body{margin:0;background:#000;overflow:hidden}canvas{display:block;width:${width}px;height:${height}px}</style>
<canvas id="film" width="${width}" height="${height}"></canvas>
<script>
const say = (message) => parent.postMessage(message, "*");
const failed = (error) => say({ film: "failed", error: String((error && error.message) || error).slice(0, 2000) });
addEventListener("error", (event) => failed(event.message));
// A frame must depend only on its time: several browsers draw different parts of the film at once.
Math.random = () => { throw new Error("Use kit.random(seed) instead of Math.random()."); };
</script>
<script>${inScript(FILM_KIT)}</script>
<script>${inScript(code)}</script>
<script>
try {
  const canvas = document.getElementById("film");
  const draw = film({ canvas, width: ${width}, height: ${height}, seconds: ${seconds}, words: ${inScript(JSON.stringify(words))}, kit });
  addEventListener("message", async (event) => {
    if (typeof event.data?.draw !== "number") return;
    try { await draw(event.data.draw); say({ film: "drawn", at: event.data.draw }); } catch (error) { failed(error); }
  });
  say({ film: "ready" });
} catch (error) { failed(error); }
</script>`;
