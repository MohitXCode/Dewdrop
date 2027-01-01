import { required as get } from "./required";
import { clamp } from "./motion-core";

export function journey() {
  const dock = get(".journey"),
    fold = get(".unfold", dock),
    ear = get("#ear");
  const compact = matchMedia("(max-width: 820px)");
  const placeDock = () => {
    if (compact.matches) get(".utility-actions").prepend(dock);
    else get("#main-content").append(dock);
  };
  placeDock();
  compact.addEventListener("change", placeDock);
  const links = Array.from(dock.querySelectorAll("a"));
  const chapters = links.map((a) => get(a.hash));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const setOpen = (open: boolean) => fold.setAttribute("aria-expanded", String(open));
  fold.onclick = () => setOpen(fold.getAttribute("aria-expanded") !== "true");
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && fold.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      fold.focus();
    }
  });
  document.addEventListener("focusin", (e) => {
    if (!dock.contains(e.target as Node)) setOpen(false);
  });
  let sound: AudioContext | undefined;
  let enabled = false;
  function drop(freq: number) {
    if (!sound || !enabled || document.hidden) return;
    const start = sound.currentTime,
      osc = sound.createOscillator(),
      amp = sound.createGain();
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.64, start + 0.07);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(0.036, start + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.21);
    osc.connect(amp).connect(sound.destination);
    osc.start();
    osc.stop(start + 0.22);
  }
  ear.onclick = () => {
    sound ??= new AudioContext();
    enabled = !enabled;
    if (enabled) void sound.resume();
    ear.setAttribute("aria-pressed", String(enabled));
    get("div", ear).textContent = enabled ? "Sound on" : "Sound off";
    drop(520);
  };
  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    if (!dock.contains(e.target) || e.target.closest("a")) setOpen(false);
    if (e.isTrusted && e.target.closest("button,a") && !e.target.closest("#ear"))
      drop(e.target.closest("a") ? 430 : 680);
  });
  const panels = Array.from(
    document.querySelectorAll<HTMLElement>(
      "#features .stage, #workspace .desk, #fs-ring-card .dial, #themes .gallery",
    ),
  );
  let active = -1,
    frame = 0;
  function camera() {
    frame = 0;
    let next = 0;
    const height = innerHeight;
    chapters.forEach((section, i) => {
      if (section.getBoundingClientRect().top < height * 0.49) next = i;
    });
    if (next !== active) {
      links[active]?.removeAttribute("aria-current");
      if (active >= 0) drop(330);
      active = next;
      links[next].setAttribute("aria-current", "location");
    }
    for (const panel of panels) {
      const box = panel.getBoundingClientRect();
      if (box.bottom < 0 || box.top > height) continue;
      const t = reduced.matches ? 0 : clamp((box.top - height * 0.52) / (height * 0.5));
      panel.style.setProperty("--zoom", String(1 - 0.13 * t));
      panel.style.setProperty("--tilt", t * 11 + "deg");
    }
  }
  const queue = () => {
    if (!frame) frame = requestAnimationFrame(camera);
  };
  addEventListener("resize", queue);
  addEventListener("scroll", queue, { passive: true });
  reduced.addEventListener("change", queue);
  camera();
  const mouse = matchMedia("(hover:hover) and (pointer:fine)");
  for (const button of document.querySelectorAll<HTMLElement>(
    ".hero-actions .btn,.dl-actions .btn,#open-desk,#enter-desk",
  )) {
    button.onpointermove = (e) => {
      if (!mouse.matches || reduced.matches) return;
      const b = button.getBoundingClientRect();
      const x = (e.clientX - b.left - b.width / 2) * 0.075,
        y = (e.clientY - b.top - b.height / 2) * 0.18;
      button.style.translate = x + "px " + y + "px";
    };
    button.onpointerleave = () => (button.style.translate = "");
    button.onblur = () => (button.style.translate = "");
  }
}
