import { required } from "./required";
import { clamp } from "./motion-core";

// Each section keeps its natural document position for links and screen readers.
// The camera travels around that position, without intercepting wheel or touch input.
export function mountVoyage() {
  const root = required("#voyage");
  const sections = Array.from(root.querySelectorAll<HTMLElement>(".take"));
  const frames = sections.map((slot) => required("section", slot));
  const tabs = Array.from(root.querySelectorAll<HTMLAnchorElement>(".stops a"));
  const counter = required(".reel-index span", root);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = required("canvas", root) as HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  const colors = tabs.map((tab) => tab.style.getPropertyValue("--tone").trim());
  let queued = 0,
    previous = -1,
    lastPaint = Number.NEGATIVE_INFINITY;
  function trace(progress: number) {
    ctx ??= canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width,
      h = canvas.height;
    const t = reduced.matches ? 0 : progress;
    if (Math.abs(lastPaint - t) < 0.002) return;
    lastPaint = t;
    const phase = t * 1.75;
    const color = colors[Math.round(t)];
    ctx.clearRect(0, 0, w, h);
    // Two counter-rotating ribbons, drawn at display scale only on scroll.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate(Math.sin(phase * 0.65) * 0.21);
      ctx.scale(side * w, side * h);
      for (let j = 0; j < 44; j++) {
        const k = j / 44;
        ctx.beginPath();
        ctx.moveTo(-0.78, 0.05 + k * 0.42);
        ctx.bezierCurveTo(
          -0.12 + Math.sin(phase) * 0.21,
          0.96 - k * 0.44,
          0.12,
          0.36 + Math.cos(phase + k) * 0.28,
          0.64,
          -0.4 + 0.58 * k,
        );
        ctx.lineWidth = (j % 8 === 0 ? 1.4 : 0.75) / w;
        ctx.globalAlpha = 0.08 + 0.29 * Math.sin(k * Math.PI) ** 2;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      ctx.restore();
    }
    const orbit = clamp(1 - Math.abs(t - 2) * 1.8);
    if (orbit > 0) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((t - 2) * 0.38 - 0.1);
      ctx.strokeStyle = color;
      for (let i = 0; i < 5; i++) {
        const rx = w * (0.32 + i * 0.045),
          ry = h * (0.33 + i * 0.04);
        ctx.globalAlpha = orbit * (0.36 - i * 0.05);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        const a = phase * 2 + i * 2.4;
        ctx.fillStyle = color;
        ctx.globalAlpha = orbit;
        ctx.beginPath();
        ctx.arc(rx * Math.cos(a), ry * Math.sin(a), i === 2 ? 6 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (let i = 1; i < 99; i++) {
      const x = (i * 0.6180339 + 0.02 * Math.sin(i + phase)) % 1;
      const y = (i * i * 0.07387 + 0.04 * Math.cos(phase + i)) % 1;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.38 + 0.32 * Math.cos(i * 5 + phase);
      ctx.beginPath();
      ctx.arc(w * x, h * y, i % 9 === 0 ? 2.1 : 0.95, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Anchor jumps use the untransformed slot, including when reversing mid-turn.
  document.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (!link || link.pathname !== location.pathname || link.origin !== location.origin) return;
    const i = frames.findIndex((section) => "#" + section.id === link.hash);
    if (i < 0) return;
    event.preventDefault();
    const box = sections[i].getBoundingClientRect();
    const offset = Math.min(0, (innerHeight - 134 - box.height) / 2);
    const y = scrollY + box.top + box.height / 2 - (innerHeight + 134) / 2 + offset;
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
    scrollTo({ top: y, behavior: reduced.matches ? "instant" : "smooth" });
  });
  function draw() {
    queued = 0;
    const height = innerHeight;
    const area = root.getBoundingClientRect();
    if (area.bottom < -height || area.top > height * 2) return;
    if (!Number.isFinite(lastPaint)) {
      canvas.width = Math.min(innerWidth, 2200);
      canvas.height = Math.round((height * canvas.width) / innerWidth);
    }
    const center = (height + 134) / 2;
    const positions = sections.map((slot) => slot.getBoundingClientRect());
    const sizes = frames.map((el) => el.offsetHeight);
    let progress = 0;
    positions.forEach((box, i) => {
      if (i === 0) return;
      const a = positions[i - 1];
      const start = a.top + a.height / 2;
      progress += clamp((center - start) / (box.top + box.height / 2 - start));
    });
    const index = Math.round(progress);
    if (previous !== index) {
      previous = index;
      counter.textContent = String(index + 1).padStart(2, "0");
      root.style.setProperty("--aura", colors[index]);
      tabs.forEach((a, i) => {
        if (i === index) a.setAttribute("aria-current", "step");
        else a.removeAttribute("aria-current");
      });
    }
    tabs.forEach((tab, i) =>
      tab.style.setProperty(
        "--filled",
        String(i === tabs.length - 1 && index === i ? 1 : clamp(progress - i + 0.5)),
      ),
    );
    trace(progress);
    const desktop = innerWidth >= 960 && height >= 660;
    frames.forEach((frame, i) => {
      const box = positions[i];
      const delta = box.top + box.height / 2 - center;
      const d = delta / box.height;
      const travel = clamp((Math.abs(d) - 0.13) / 0.76);
      const eased = travel * travel * (3 - 2 * travel);
      const sign = Math.sign(d);
      const slot = sections[i];
      const tilt = desktop && sizes[i] < height - 144;
      const landing = Math.max(146, center - sizes[i] / 2);
      frame.style.scrollMarginTop = landing + "px";
      slot.style.zIndex = String(10 - Math.round(6 * travel));
      if (reduced.matches || Math.abs(d) > 1.05) {
        frame.style.transform = "";
        frame.style.opacity = "";
        return;
      }
      if (tilt) {
        const glide = 1 - clamp((Math.abs(d) - 0.72) / 0.33);
        const dx = sign * eased * innerWidth * 0.67;
        const yaw = -sign * eased * 49;
        frame.style.transform =
          "perspective(1600px) translate3d(" +
          dx +
          "px," +
          -delta * 0.91 * glide +
          "px," +
          -eased * 540 +
          "px) rotateY(" +
          yaw +
          "deg) rotateZ(" +
          -sign * eased * 5 +
          "deg)";
        frame.style.opacity = String(1 - clamp((travel - 0.58) / 0.36));
      } else {
        const edge = clamp((Math.abs(delta) - (height + sizes[i]) * 0.28) / (height * 0.27));
        frame.style.transform =
          "perspective(1200px) rotateX(" +
          sign * edge * 9 +
          "deg) scale(" +
          (1 - edge * 0.09) +
          ")";
        frame.style.opacity = "";
      }
    });
  }
  function queue() {
    if (!queued) queued = requestAnimationFrame(draw);
  }
  function resize() {
    lastPaint = Number.NEGATIVE_INFINITY;
    queue();
  }
  queue();
  addEventListener("resize", resize);
  addEventListener("scroll", queue, { passive: true });
  reduced.addEventListener("change", queue);
  new ResizeObserver(queue).observe(root);
  root.addEventListener("focusin", (e) => {
    if (!(e.target instanceof Element) || !e.target.matches(":focus-visible")) return;
    const slot = e.target.closest(".take");
    if (slot && slot.clientHeight < innerHeight - 100) {
      const box = slot.getBoundingClientRect();
      const offset = box.top + box.height / 2 - (innerHeight + 134) / 2;
      if (Math.abs(offset) > 100) scrollBy({ top: offset, behavior: "instant" });
    }
  });
}
