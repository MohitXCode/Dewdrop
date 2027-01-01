import { clamp } from "./motion-core";

export type Impact = { x: number; z: number; start: number; strength: number };

// Sample a shallow, foreshortened patch of water. The same heights drive the
// silhouette, reflection distortion and specular glints.
export function pool(width: number, height: number, line: number) {
  const surface = document.createElement("canvas");
  const context = surface.getContext("2d");
  if (!context) return;
  const top = line - 32;
  let cols = 0,
    rows = 0,
    stride = 0,
    dx = 0,
    dy = 0;
  let image: ImageData, field: Float32Array;
  const shore = (x: number, t: number) =>
    line -
    4 +
    5.4 * Math.sin(x * 0.005 + t * 0.74) +
    2.6 * Math.sin(x * 0.011 - t * 0.86) +
    1.3 * Math.cos(x * 0.022 + t * 0.69);
  // Non-harmonic wavelengths and opposing winds keep the reflection from looping.
  const waves = Array.from({ length: 13 }, (_, i) => {
    const wavelength = 326 * 0.781 ** i;
    const k = (Math.PI * 2) / wavelength;
    const angle = 1.2 * Math.sin(3.73 * i + 1);
    return {
      kx: k * Math.sin(angle),
      kz: k * Math.cos(angle),
      omega: Math.sqrt(880 * k) * (i % 3 === 1 ? -1 : 1),
      amp: 0.88 * 0.825 ** i,
      phase: i * 32.7,
    };
  });
  function resize(ratio: number) {
    surface.width = cols = Math.round(width * clamp(ratio, 0.38, 0.8));
    surface.height = rows = Math.round((height - top) * clamp(ratio, 0.65, 1));
    dx = width / cols;
    dy = (height - top) / rows;
    stride = cols + 2;
    field = new Float32Array(stride * (rows + 2));
    image = new ImageData(cols, rows);
  }
  function draw(
    c: CanvasRenderingContext2D,
    t: number,
    hits: Impact[],
    mask: Uint8ClampedArray,
    offsets: Float32Array,
  ) {
    field.fill(0);
    for (const wave of waves) {
      const step = wave.kx * dx;
      const factor = 2 * Math.cos(step);
      for (let j = 0; j < rows + 2; j++) {
        const y = (j - 1) * dy + top - line;
        const z = y * (4.9 - 0.009 * y);
        const phase = wave.phase + wave.kz * z - wave.omega * t;
        // Oscillator recurrence avoids a trigonometric call per pixel.
        let a = wave.amp * Math.sin(phase - step * 2),
          b = wave.amp * Math.sin(phase - step);
        const end = (j + 1) * stride;
        for (let k = j * stride; k < end; k++) {
          const next = factor * b - a;
          field[k] += b;
          a = b;
          b = next;
        }
      }
    }
    for (const hit of hits) {
      const age = t - hit.start;
      const radius = age * 278;
      const amplitude = hit.strength * 7.3 * Math.exp(-age * 1.64);
      const spread = 34 + age * 41;
      const range = radius + spread * 2;
      const start = Math.max(0, Math.floor((hit.x - range) / dx));
      const end = Math.min(stride, Math.ceil((hit.x + range) / dx) + 2);
      for (let j = 0; j < rows + 2; j++) {
        const y = (j - 1) * dy + top - line;
        const z = y * (4.9 - 0.009 * y) - hit.z;
        if (Math.abs(z) > range) continue;
        for (let i = start; i < end; i++) {
          const dist = Math.sqrt(((i - 1) * dx - hit.x) ** 2 + z * z);
          const d = dist - radius;
          if (Math.abs(d) > spread * 2) continue;
          const v = d / spread;
          field[j * stride + i] +=
            amplitude * Math.exp(-v * v) * Math.cos(d * (0.112 - 0.027 * v) - age * 5.6);
        }
      }
    }
    const pixels = image.data;
    for (let i = 0; i < cols; i++) {
      const x = i * dx;
      const crest = shore(x, t);
      const rim = crest + field[Math.round((crest - top) / dy + 1) * stride + i + 1] * 0.72;
      for (let j = 0; j < rows; j++) {
        const k = (j + 1) * stride + i + 1;
        const idx = (j * cols + i) * 4;
        const y = top + j * dy - rim;
        if (y < 0) {
          pixels[idx + 3] = 0;
          continue;
        }
        const sx = (field[k + 1] - field[k - 1]) / (2 * dx);
        const sy = (field[k + stride] - field[k - stride]) / (2 * dy);
        const depth = clamp(y / 155);
        const view = 0.24 + depth;
        const u = Math.round(x + sx * view * 127);
        const v = Math.round(rim - y * 1.25 + sy * view * 46 + field[k] * 1.8 - offsets[u]);
        const reflected =
          u >= 0 && u < width && v >= 0 && v < height ? mask[(v * width + u) * 4 + 3] / 255 : 0;
        const sky = clamp(0.43 - sy * 0.61 + sx * 0.27);
        const fade = (1 - depth) * Math.sqrt(1 - depth);
        const light = fade * (0.15 + sky * 0.21 + reflected * (0.38 + sky * 0.25));
        const sheen = clamp(1 - 5.5 * (sy + 0.47) ** 2 - 17 * (sx - 0.055) ** 2);
        const flash =
          108 * sheen * sheen * sheen * sheen * sheen * (1 - depth) + Math.max(0, 1 - y / 1.8) * 77;
        pixels[idx] = 6 + light * 107 + flash;
        pixels[idx + 1] = 35 + light * 179 + flash;
        pixels[idx + 2] = 37 + light * 145 + flash;
        pixels[idx + 3] = 255 * clamp(y / dy + 0.5);
      }
    }
    context?.putImageData(image, 0, 0);
    c.drawImage(surface, 0, top, width, height - top);
  }
  return { resize, draw };
}
