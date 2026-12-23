/**
 * Drawing helpers handed to a film as `kit`. Plain browser JavaScript kept as text, because it runs
 * inside the film's sealed page and never in the app.
 */
export const FILM_KIT = String.raw`
const kit = (() => {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ramp = (t, a, b) => clamp((t - a) / Math.max(1e-6, b - a));
  const smooth = (t, a, b) => { const x = ramp(t, a, b); return x * x * x * (x * (x * 6 - 15) + 10); };
  /** Smooth path through keys [[time, [values]], ...]. */
  const path = (keys, t) => {
    if (t <= keys[0][0]) return keys[0][1].slice();
    const n = keys.length;
    if (t >= keys[n - 1][0]) return keys[n - 1][1].slice();
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const slope = (k, j) => {
      if (k === 0 || k === n - 1) return 0;
      return (keys[k + 1][1][j] - keys[k - 1][1][j]) / (keys[k + 1][0] - keys[k - 1][0]);
    };
    const [t0, a] = keys[i], [t1, b] = keys[i + 1], d = t1 - t0, u = (t - t0) / d, u2 = u * u, u3 = u2 * u;
    return a.map((v, j) => (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * d * slope(i, j) + (3 * u2 - 2 * u3) * b[j] + (u3 - u2) * d * slope(i + 1, j));
  };
  const random = (seed) => { let x = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

  // A single-stroke hand. y runs from -4 (descender) through 0 (baseline) and 5 (x-height) to 10. "!" marks straight strokes.
  const HAND = {
    a: [6.5, "5,4 3.5,5 1.2,4 .8,1.8 2.5,0 4.5,1.5 5,4|!5,5 5,0"], b: [6.2, "!1,10 1,0|1,3.5 3,5 5,3.8 5,1.2 3,0 1,1.2"],
    c: [5.8, "5,4.2 3,5 1,3.5 1,1.4 3,0 5,.8"], d: [6.5, "5,4 3.5,5 1.2,4 .8,1.8 2.5,0 4.5,1.5 5,3|!5,10 5,0"],
    e: [6, "1,2.7 5,2.9 4.6,4.4 3,5 1.2,4 .9,1.6 2.6,0 5,.9"], f: [4.2, "4.4,9.3 3,10 2,8.5 2,5 2,0|!.5,5 3.8,5"],
    g: [6.5, "5,4 3.5,5 1.2,4 .8,1.8 2.5,.3 4.5,1.5 5,4|5,5 5,0 4.6,-3 2.6,-3.8 .9,-2.8"], h: [6, "!1,10 1,0|1,3 2.8,5 4.7,4 4.8,0"],
    i: [2.4, "!1,5 1,0|!1,7.2 1.1,7.6"], j: [3.2, "2,5 2,-1.5 1,-3.6 -.5,-3|!2,7.2 2.1,7.6"], k: [5.4, "!1,10 1,0|!4.4,5 1,2.2|!2.2,3.2 4.8,0"],
    l: [2.4, "!1,10 1,0"], m: [8.2, "!1,5 1,0|1,3 2.6,5 3.9,4 4,0|4,3 5.6,5 6.9,4 7,0"], n: [6, "!1,5 1,0|1,3 2.8,5 4.7,4 4.8,0"],
    o: [6, "3,5 1.2,4 .9,1.8 2.8,0 4.8,1.4 4.8,3.7 3,5"], p: [6.2, "!1,5 1,-4|1,3.5 3,5 5,3.8 5,1.2 3,0 1,1.2"],
    q: [6.6, "5,4 3.5,5 1.2,4 .8,1.8 2.5,0 4.5,1.5 5,3|!5,5 5,-4 6,-3"], r: [4.4, "!1,5 1,0|1,3 2.2,4.8 4,4.8"],
    s: [5.4, "4.4,4.3 2.8,5 1.2,4 2.6,2.7 4.4,1.4 3,0 1,.7"], t: [4.6, "2,8.5 2,1.2 3,0 4.2,.6|!.5,5 4,5"],
    u: [6, "1,5 1,1.5 2.6,0 4.4,1.5 4.8,5|!4.8,5 4.8,0"], v: [5.2, "!.6,5 2.7,0 4.8,5"], w: [7.4, "!.6,5 2.1,0 3.7,4 5.2,0 6.8,5"],
    x: [5.4, "!.7,5 4.7,0|!4.7,5 .7,0"], y: [5.4, "!.6,5 2.8,0|!5,5 1.5,-4"], z: [5.4, "!.8,5 4.6,5 .8,0 4.8,0"],
    A: [7, "!.5,0 3.5,10 6.5,0|!1.7,3.8 5.3,3.8"], B: [6.8, "!1,10 1,0|1,10 4.5,9.5 4.6,6 1,5.3|1,5.3 5.4,4.8 5.6,.8 1,0"],
    C: [7.2, "6.5,8.5 4,10 1.2,7.5 1.2,2.5 4,0 6.5,1.5"], D: [7.4, "!1,10 1,0|1,10 5,9 6.6,5 5,1 1,0"], E: [6.6, "!6,10 1,10 1,0 6,0|!1,5.3 5,5.3"],
    F: [6.2, "!6,10 1,10 1,0|!1,5.3 5,5.3"], G: [7.6, "6.5,8.5 4,10 1.2,7.5 1.2,2.5 4,0 6.5,1.5 6.6,4.5|!6.8,4.5 4.2,4.5"], H: [7.4, "!1,10 1,0|!6.4,10 6.4,0|!1,5.2 6.4,5.2"],
    I: [2.6, "!1.2,10 1.2,0"], J: [5.4, "4.4,10 4.4,2 2.6,0 .8,1.6"], K: [6.6, "!1,10 1,0|!6,10 1,4.2|!2.8,6 6.2,0"], L: [6, "!1,10 1,0 5.6,0"],
    M: [8.6, "!1,0 1.4,10 4.4,3.2 7.4,10 7.8,0"], N: [7.6, "!1,0 1,10 6.6,0 6.6,10"], O: [7.8, "4,10 1.3,7.8 1.2,2.4 4,0 6.8,2.4 6.8,7.8 4,10"],
    P: [6.6, "!1,10 1,0|1,10 5,9.6 5.8,7.2 4.6,5 1,4.6"], Q: [7.8, "4,10 1.3,7.8 1.2,2.4 4,0 6.8,2.4 6.8,7.8 4,10|!4.6,2.6 7,-.8"],
    R: [6.8, "!1,10 1,0|1,10 5,9.6 5.8,7.2 4.6,5.2 1,4.9|!3.2,5 6.2,0"], S: [6.4, "5.6,8.6 3.4,10 1.2,8.2 2.2,5.8 4.6,4.6 5.6,2 3.4,0 .9,1.4"],
    T: [7, "!.5,10 6.5,10|!3.5,10 3.5,0"], U: [7.4, "1,10 1,3 3.6,0 6.4,3 6.4,10"], V: [7, "!.6,10 3.5,0 6.4,10"], W: [9.4, "!.6,10 2.6,0 4.7,7.6 6.8,0 8.8,10"],
    X: [6.8, "!.8,10 6,0|!6,10 .8,0"], Y: [6.8, "!.6,10 3.4,5.2 6.2,10|!3.4,5.2 3.4,0"], Z: [6.8, "!.8,10 6,10 .8,0 6.2,0"],
    0: [6.6, "3.3,10 1,7.6 1,2.4 3.3,0 5.6,2.4 5.6,7.6 3.3,10"], 1: [4.2, "!1,7.8 2.8,10 2.8,0"], 2: [6.4, "1,7.8 3,10 5.2,8.2 4.4,5 1,0|!1,0 5.6,0"],
    3: [6.2, "1,8.8 3.2,10 5,8 3.8,5.6 2.4,5.4|2.4,5.4 5.2,4.4 5.2,1.4 3,0 .9,1.2"], 4: [6.6, "!4.4,0 4.4,10 .8,3.2 5.8,3.2"], 5: [6.4, "!5.2,10 1.6,10 1.2,5.6|1.2,5.6 3.4,6.4 5.4,4.4 5,1.2 2.8,0 .9,1.1"],
    6: [6.4, "4.8,9.6 2.4,7.4 1,3.4 2.2,.4 4.4,.3 5.4,2.8 4,5 1.4,4"], 7: [6, "!.8,10 5.4,10 2.2,0"], 8: [6.4, "3.2,5.4 1.2,7.6 3.2,10 5.2,7.6 3.2,5.4 .9,2.4 3.2,0 5.5,2.4 3.2,5.4"], 9: [6.4, "5.2,6.6 3,5 1,7 2.6,9.8 5,8.8 5.2,6 4.2,0"],
    ".": [2.6, "!1,.1 1.3,.4"], ",": [2.6, "!1.4,.6 .7,-1.6"], "?": [5.8, "1,7.8 3,10 5,8 3,5 2.9,2.8|!2.9,.1 3.1,.4"], "!": [2.6, "!1.3,10 1.2,3|!1.1,.1 1.3,.4"],
    "'": [2, "!1,10 .8,8"], "-": [5, "!.8,3.4 4,3.4"], ":": [2.6, "!1,4 1.2,4.3|!1,.4 1.2,.7"], "%": [8.4, "2.4,10 .9,8 2.4,6 3.9,8 2.4,10|!7,10 1.6,0|6.2,4 4.7,2 6.2,0 7.7,2 6.2,4"],
    "$": [6.4, "5.4,7.8 3.2,8.8 1.3,7.2 3,5 5.2,3.4 3.2,1 .9,2.2|!3.2,10.4 3.2,-.6"], "&": [7.6, "7,0 2,7 3.2,10 4.6,8 1.4,4 1.2,1 3.6,0 6.4,4"],
  };
  const strokes = {};
  const glyph = (ch) => {
    if (strokes[ch]) return strokes[ch];
    const [wide, code] = HAND[ch] || HAND[ch.toLowerCase()] || [4, ""];
    const lines = code.split("|").filter(Boolean).map((part) => {
      const straight = part[0] === "!";
      const p = part.replace("!", "").split(" ").map((pair) => pair.split(",").map(Number));
      if (straight) {
        const out = [p[0]];
        for (let i = 1; i < p.length; i++) for (let s = 1; s <= 8; s++) out.push([mix(p[i - 1][0], p[i][0], s / 8), mix(p[i - 1][1], p[i][1], s / 8)]);
        return out;
      }
      const out = [];
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
        for (let s = 0; s < 8; s++) {
          const u = s / 8, u2 = u * u, u3 = u2 * u;
          out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u3)));
        }
      }
      out.push(p[p.length - 1]);
      return out;
    });
    return (strokes[ch] = { wide, lines });
  };
  const handWidth = (text, size) => [...text].reduce((sum, ch) => sum + (ch === " " ? 4 : glyph(ch).wide), 0) * size / 10;
  /** Writes text by hand up to progress 0..1 on a 2D canvas. y is the baseline, size the height of a capital. Returns the pen's place, and whether it touches. */
  const write = (ctx, text, { x, y, size, progress = 1, weight = 0.09, color = "#fff", slant = 0.12, wobble = 0.25, seed = 1 }) => {
    const k = size / 10, all = [];
    let at = x;
    [...text].forEach((ch, index) => {
      if (ch === " ") { at += 4 * k; return; }
      const g = glyph(ch), dy = (random(seed * 91 + index) - 0.5) * wobble, big = 1 + (random(seed * 37 + index) - 0.5) * wobble * 0.2;
      for (const line of g.lines) all.push(line.map(([px, py]) => [at + (px * big + py * slant) * k, y - (py * big + dy) * k]));
      at += g.wide * k;
    });
    const lengths = all.map((line) => line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0) + size * 0.12);
    let left = clamp(progress) * lengths.reduce((a, b) => a + b, 0), pen = all[0] ? all[0][0] : [x, y], down = false;
    ctx.strokeStyle = color; ctx.lineWidth = size * weight; ctx.lineCap = ctx.lineJoin = "round";
    for (let i = 0; i < all.length && left > 0; i++) {
      const line = all[i];
      ctx.beginPath(); ctx.moveTo(line[0][0], line[0][1]); down = true; pen = line[0];
      let j = 1;
      for (; j < line.length && left > 0; j++) {
        const [ax, ay] = line[j - 1], [bx, by] = line[j], d = Math.hypot(bx - ax, by - ay), u = Math.min(1, left / Math.max(1e-6, d));
        pen = [mix(ax, bx, u), mix(ay, by, u)]; ctx.lineTo(pen[0], pen[1]); left -= d;
      }
      ctx.stroke();
      if (left > 0) { left -= size * 0.12; down = left <= 0; }
    }
    return { x: pen[0], y: pen[1], down: down && progress > 0 && progress < 1 };
  };

  /** A full-frame fragment shader in GLSL ES 3.00. It gets uRes, uTime and vUv, and writes to outColor. */
  const shader = (canvas, body) => {
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false, alpha: false });
    if (!gl) throw new Error("WebGL2 is not available.");
    const make = (type, source) => {
      const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("Shader: " + gl.getShaderInfoLog(s));
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, make(gl.VERTEX_SHADER, "#version 300 es\nout vec2 vUv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}"));
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, "#version 300 es\nprecision highp float;precision highp int;in vec2 vUv;out vec4 outColor;uniform vec2 uRes;uniform float uTime;\n" + body));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Shader: " + gl.getProgramInfoLog(program));
    gl.useProgram(program); gl.bindVertexArray(gl.createVertexArray());
    const places = {}, textures = {};
    const at = (name) => (name in places ? places[name] : (places[name] = gl.getUniformLocation(program, name)));
    return {
      /** Uploads a 2D canvas as a texture uniform. */
      texture(name, source) {
        const entry = textures[name] || (textures[name] = { unit: Object.keys(textures).length, texture: gl.createTexture() });
        gl.activeTexture(gl.TEXTURE0 + entry.unit); gl.bindTexture(gl.TEXTURE_2D, entry.texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(at(name), entry.unit);
      },
      /** Draws one frame. Uniforms are numbers or arrays of 2 to 4 numbers. */
      draw(time, uniforms = {}) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(at("uRes"), canvas.width, canvas.height); gl.uniform1f(at("uTime"), time);
        for (const [name, value] of Object.entries(uniforms)) {
          const v = Array.isArray(value) ? value : [value];
          gl["uniform" + v.length + "fv"](at(name), v);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish();
      },
    };
  };
  const layer = (width, height) => { const c = document.createElement("canvas"); c.width = width; c.height = height; return c; };
  return { clamp, mix, ramp, smooth, path, random, write, handWidth, shader, layer };
})();
`;
