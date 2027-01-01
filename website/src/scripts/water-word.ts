import { clamp } from "./motion-core";
import { required } from "./required";

type Ring = { x: number; start: number; strength: number };
const width = 1500,
  height = 435,
  line = 299;
const word = "Dewdrop";

export function waterWord(canvas: HTMLCanvasElement) {
  const surfaceContext = canvas.getContext("2d");
  const type = document.createElement("canvas");
  const textContext = type.getContext("2d");
  if (!surfaceContext || !textContext) return;
  const c = surfaceContext,
    ink = textContext;
  const toggle = required("#water-play");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const family = getComputedStyle(canvas).fontFamily;
  let active = false,
    paused = false,
    frame = 0,
    last = 0,
    time = 0,
    ratio = 1;
  let lastHit = -1,
    lastX = -100,
    dropIndex = 0;
  let pending = 3.2;
  const rings: Ring[] = [];
  const letters = Array.from(word, () => ({ x: 0, lift: 0, speed: 0 }));
  let font = "",
    base: CanvasGradient;
  const targets = [0.42, 0.81, 0.17, 0.61, 0.91, 0.28];

  function resize() {
    ratio = Math.min(2, Math.max(0.6, (canvas.clientWidth * devicePixelRatio) / width));
    for (const layer of [type, canvas]) {
      layer.width = Math.round(width * ratio);
      layer.height = Math.round(height * ratio);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    const measure = (size: number) => {
      font = "650 " + size + "px " + family;
      ink.font = font;
      return letters.map((_, i) => ink.measureText(word[i]).width - size * 0.072);
    };
    const size = (300 * 1260) / measure(300).reduce((a, b) => a + b, 0);
    const advances = measure(size);
    let x = (width - 1260 - size * 0.072) / 2;
    letters.forEach((letter, i) => {
      letter.x = x;
      x += advances[i];
    });
    base = ink.createLinearGradient(0, 44, 0, line + 40);
    base.addColorStop(0, "#f3fff4");
    base.addColorStop(0.53, "#beffdd");
    base.addColorStop(1, "#64bda7");
    paint(0);
    canvas.parentElement?.classList.add("ready");
  }
  function hit(x: number, strength: number) {
    rings.push({ x, start: time, strength });
    if (rings.length > 10) rings.shift();
    letters.forEach((letter, i) => {
      const distance = Math.abs((letter.x + (letters[i + 1]?.x ?? 1390)) / 2 - x);
      letter.speed = Math.min(370, letter.speed + strength * 255 * Math.exp(-distance / 172));
    });
  }
  function orb(x: number, y: number, r: number, stretch = 1) {
    c.save();
    c.translate(x, y);
    c.scale(1, stretch);
    const fill = c.createRadialGradient(-r * 0.3, -r * 0.48, 0, 0, 0, r);
    fill.addColorStop(0, "#fff");
    fill.addColorStop(0.23, "#bcffe9bc");
    fill.addColorStop(0.66, "#398e8155");
    fill.addColorStop(0.87, "#286a63a6");
    fill.addColorStop(1, "#b6ffe7");
    c.fillStyle = fill;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#eafff8";
    c.lineWidth = r * 0.12;
    c.beginPath();
    c.arc(0, 0, r * 0.69, 3.7, 4.47);
    c.stroke();
    c.restore();
  }
  function paint(dt: number) {
    const still = reduced.matches;
    const t = still ? 0 : time;
    c.clearRect(0, 0, width, height);
    ink.clearRect(0, 0, width, height);
    ink.font = font;
    ink.fillStyle = base;
    letters.forEach((letter, i) => {
      const p = still ? 1 : clamp((t - i * 0.104) / 1.1);
      const rise = p === 1 ? 0 : Math.exp(-6 * p) * Math.cos(8 * p);
      letter.speed += (-144 * letter.lift - 10 * letter.speed) * dt;
      letter.lift += letter.speed * dt;
      const buoyancy = still ? 0 : 4 * Math.sin(t * 1.65 - i * 0.85) - letter.lift;
      ink.fillText(word[i], letter.x, line + rise * 270 + buoyancy);
    });
    ink.globalCompositeOperation = "source-atop";
    const shine = (t % 7) * 450 - 430;
    const beam = ink.createLinearGradient(shine - 160, 0, shine + 160, 120);
    beam.addColorStop(0, "#ffffff00");
    beam.addColorStop(0.48, "#ffffffb3");
    beam.addColorStop(1, "#ffffff00");
    ink.fillStyle = beam;
    ink.fillRect(0, 0, width, height);
    ink.globalCompositeOperation = "source-over";
    c.drawImage(type, 0, 0, width, height);
    // Clip the letter bases and sample the same moving glyphs upside down below the crest.
    const surface = (x: number) => {
      let y = line - 5 + 12 * Math.sin(x * 0.0045 + t * 0.98) + 6 * Math.sin(x * 0.009 - t * 0.73);
      for (const ring of rings) {
        const age = t - ring.start;
        const offset = Math.abs(x - ring.x) - age * 385;
        y +=
          ring.strength *
          19 *
          Math.exp(-age * 1.85 - (offset * offset) / 17500) *
          Math.sin(offset * 0.044);
      }
      return y;
    };
    c.save();
    c.beginPath();
    c.moveTo(0, height);
    for (let x = 0; x <= width; x += 5) c.lineTo(x, surface(x));
    c.lineTo(width, height);
    c.closePath();
    c.clip();
    const sea = c.createLinearGradient(0, line - 26, 0, height);
    sea.addColorStop(0, "#4da68f");
    sea.addColorStop(0.24, "#21665d");
    sea.addColorStop(1, "#082528");
    c.fillStyle = sea;
    c.fillRect(0, 0, width, height);
    for (let y = line - 48; y < height; y += 2) {
      const depth = clamp((y - line) / 140);
      const glide =
        Math.sin(y * 0.41 + t * 2.6) * (0.22 + depth) * 25 + Math.cos(y * 0.98 - t * 2) * 7;
      const source = line - Math.abs(y - line) * 1.34 + Math.sin(y * 0.36 + t * 1.8) * 7;
      c.globalAlpha = 0.42 * (1 - depth) ** 1.7;
      c.drawImage(type, 0, source * ratio, type.width, ratio * 3, glide, y, width, 2.25);
    }
    c.globalAlpha = 1;
    for (let j = 0; j < 16; j++) {
      c.beginPath();
      for (let x = 0; x <= width; x += 5) {
        const y = surface(x) + j * 9.5 + Math.sin(j * 0.6 + x * 0.01 + t) * j * 0.7;
        c.lineTo(x, y);
      }
      c.strokeStyle = j === 0 ? "#defff2" : "rgba(170,255,219," + (0.34 - j * 0.018) + ")";
      c.lineWidth = j === 0 ? 2 : 1;
      c.stroke();
    }
    c.restore();
    for (const ring of rings) {
      const age = t - ring.start;
      for (let i = 0; i < 3; i++) {
        const p = clamp((age - i * 0.135) / 1.42);
        if (!p || p >= 1) continue;
        c.globalAlpha = (1 - p) ** 2;
        c.beginPath();
        c.ellipse(ring.x, line + 9, 260 * p, 65 * p, 0, 0, Math.PI * 2);
        c.lineWidth = 2.5;
        c.strokeStyle = "#d2ffeb";
        c.stroke();
      }
      c.globalAlpha = 1;
      if (age < 0.82)
        for (let i = 0; i < 9; i++) {
          const d = age / (0.46 + (i % 4) * 0.1);
          if (d < 1)
            orb(
              ring.x + (i - 4) * d * 40,
              line - d * (1 - d) * (190 + (i % 3) * 113),
              ring.strength * (1 - d) * ((i % 4) + 4),
            );
        }
    }
    if (still) return;
    const x = targets[dropIndex] * width;
    const fall = clamp(1 - (pending - t) / 1.08);
    if (fall > 0) orb(x, -22 + (line + 20) * fall * fall, 14, 1 + 0.46 * fall);
  }
  function tick(now: number) {
    frame = 0;
    if (reduced.matches) {
      sync();
      return;
    }
    if (last && now - last < 1000 / 45) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = last ? Math.min(0.04, (now - last) / 1000) : 0;
    time += dt;
    last = now;
    if (time >= pending) {
      hit(targets[dropIndex] * width, 1);
      dropIndex = (dropIndex + 1) % targets.length;
      pending = time + 4.4;
    }
    while (rings.length && time - rings[0].start > 1.9) rings.shift();
    paint(dt);
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    toggle.hidden = reduced.matches;
    if (reduced.matches) {
      rings.length = 0;
      letters.forEach((letter) => {
        letter.lift = 0;
        letter.speed = 0;
      });
      paint(0);
    } else if (active && !paused && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function splash(event: PointerEvent) {
    if (paused || reduced.matches) return;
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) * width) / box.width;
    if (event.type === "pointermove" && (time - lastHit < 0.105 || Math.abs(x - lastX) < 38))
      return;
    lastHit = time;
    lastX = x;
    hit(x, event.type === "pointerdown" ? 1.24 : 0.52);
  }
  canvas.addEventListener("pointermove", splash);
  canvas.addEventListener("pointerdown", splash);
  toggle.onclick = () => {
    paused = !paused;
    toggle.setAttribute("aria-label", (paused ? "Play" : "Pause") + " water animation");
    required("path", toggle).setAttribute(
      "d",
      paused ? "M4 2l10 6-10 6z" : "M4 2h3v12H4zM9 2h3v12H9z",
    );
    sync();
  };
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(
    ([entry]) => {
      active = entry.isIntersecting && entry.intersectionRatio >= 0.18;
      sync();
    },
    { threshold: 0.18 },
  ).observe(canvas);
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  resize();
  void document.fonts.ready.then(resize);
}
