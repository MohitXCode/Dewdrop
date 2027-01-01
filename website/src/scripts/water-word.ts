import { clamp } from "./motion-core";
import { required } from "./required";

import { pool, type Impact } from "./pool";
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
  const water = pool(width, height, line);
  if (!water) return;
  const render = water;
  const rings: Impact[] = [];
  const offsets = new Float32Array(width);
  let mask: Uint8ClampedArray;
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
    // Cache the lettering at design resolution, avoiding GPU readback during animation.
    const template = document.createElement("canvas");
    template.width = width;
    template.height = height;
    const stamp = template.getContext("2d");
    if (!stamp) return;
    stamp.font = font;
    stamp.filter = "blur(3px)";
    letters.forEach((letter, i) => stamp.fillText(word[i], letter.x, line));
    mask = stamp.getImageData(0, 0, width, height).data;
    render.resize(ratio);
    base = ink.createLinearGradient(0, 44, 0, line + 40);
    base.addColorStop(0, "#f3fff4");
    base.addColorStop(0.53, "#beffdd");
    base.addColorStop(1, "#64bda7");
    paint(0);
    canvas.parentElement?.classList.add("ready");
  }
  function hit(x: number, strength: number, z = 42) {
    rings.push({ x, z, start: time, strength });
    if (rings.length > 6) rings.shift();
    letters.forEach((letter, i) => {
      const distance = Math.abs((letter.x + (letters[i + 1]?.x ?? 1390)) / 2 - x);
      letter.speed = Math.min(370, letter.speed + strength * 94 * Math.exp(-distance / 172));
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
      const buoyancy = still ? 0 : 1.8 * Math.sin(t * 1.25 - i * 0.85) - letter.lift;
      offsets.fill(
        rise * 270 + buoyancy,
        Math.round(letter.x),
        Math.round(letters[i + 1]?.x ?? width),
      );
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
    render.draw(c, t, rings, mask, offsets);
    if (still) return;
    for (const ring of rings) {
      if (ring.strength < 0.6) continue;
      const age = t - ring.start;
      const y = line + ring.z / 4.9;
      const force = ring.strength;
      // A short returning column breaks into droplets with individual flight times.
      if (age < 0.38) {
        const pulse = Math.sin((Math.PI * age) / 0.38) ** 2;
        const h = force * 32 * pulse;
        const lip = c.createLinearGradient(ring.x - 18, y, ring.x + 18, y);
        lip.addColorStop(0, "#5ac4b700");
        lip.addColorStop(0.4, "#a8ffecbe");
        lip.addColorStop(0.58, "#18645ebe");
        lip.addColorStop(1, "#88e7d500");
        c.beginPath();
        c.moveTo(ring.x - 27, y);
        c.bezierCurveTo(ring.x - 2, y, ring.x - 8, y - h, ring.x, y - h);
        c.bezierCurveTo(ring.x + 7, y - h, ring.x + 3, y, ring.x + 27, y);
        c.fillStyle = lip;
        c.fill();
      }
      for (let i = 0; i < 12; i++) {
        const seed = i * 17.34 + ring.x * 0.071;
        const flight = age - 0.045 * (1 + Math.sin(seed));
        const vy = force * (145 + Math.cos(seed * 4) * 94 + (i === 0 ? 165 : 0));
        const lift = flight * (vy - 580 * flight);
        if (flight < 0 || lift <= 0) continue;
        const vx = i === 0 ? 9 : Math.sin(seed) * 211;
        orb(
          ring.x + vx * flight,
          y - lift,
          force * (i === 0 ? 4.6 : 1.9 + Math.sin(seed * 6)),
          1 + Math.abs(vy - 1160 * flight) * 0.001,
        );
      }
    }
    const x = targets[dropIndex] * width;
    const fall = clamp(1 - (pending - t) / 0.82);
    if (fall > 0) orb(x, -16 + (line + 24) * fall * fall, 8.8, 1 + 0.27 * fall);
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
      pending = time + 3.6 + 0.85 * Math.sin(dropIndex * 4.13);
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
    if (event.type === "pointermove" && (time - lastHit < 0.14 || Math.abs(x - lastX) < 38)) return;
    lastHit = time;
    lastX = x;
    const y = clamp(((event.clientY - box.top) * height) / box.height - line, 9, 120);
    hit(x, event.type === "pointerdown" ? 1.08 : 0.32, y * (4.9 - 0.009 * y));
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
