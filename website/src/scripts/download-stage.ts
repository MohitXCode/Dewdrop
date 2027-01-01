import { required } from "./required";
import { ioEase, seg, springEase } from "./motion-core";

export const sceneLength = 6;
export function downloadStage(el: HTMLElement, models: HTMLElement[]) {
  const gem = required("[data-gem]", el);
  const buttons = [...el.querySelectorAll<HTMLButtonElement>("[data-scene]")];
  const controls = required(".controls", el);
  let renderMark: ((phase: number) => void) | undefined;
  let lastPhase = 0;
  let selected = -1;
  controls.hidden = false;

  function draw(seconds: number, still: boolean) {
    const beat = Math.floor(seconds / sceneLength);
    const local = seconds % sceneLength;
    const turn = ioEase(seg(local, sceneLength - 1.3, sceneLength));
    const phase = (2 * Math.PI * seconds) / sceneLength;
    const active = (beat + Math.round(turn)) % models.length;
    if (active !== selected) {
      selected = active;
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === active)));
    }
    controls.style.setProperty(
      "--progress",
      String(still ? 0 : (local / sceneLength) * (1 - turn)),
    );
    models.forEach((model, i) => {
      const angle = ((i - beat - turn) * 2 * Math.PI) / models.length;
      const side = Math.sin(angle);
      const depth = (1 - Math.cos(angle)) / 2;
      const bank = side * 9;
      const lift = -side * 5 - Math.sin(phase) * 1.2;
      model.style.zIndex = String(10 - Math.round(9 * depth));
      model.style.transform =
        "translate3d(" +
        side * 41 +
        "%," +
        lift +
        "%," +
        -depth * 115 +
        "px) rotateY(" +
        -side * 19 +
        "deg) rotateZ(" +
        bank +
        "deg) scale(" +
        (1 - 0.29 * depth) +
        ")";
      model.style.filter = "brightness(" + (1 - 0.18 * depth) + ")";
    });
    const pop = beat === 0 ? springEase(seg(local, 2, 2.7)) - ioEase(seg(local, 2.7, 3.6)) : 0;
    gem.style.transform =
      "translateY(" +
      (Math.sin(phase) * 6 - pop * 9 - 16 * Math.sin(turn * Math.PI)) +
      "%) scale(" +
      (1 + pop * 0.09 - 0.26 * Math.sin(turn * Math.PI)) +
      ")";
    lastPhase = phase + turn * Math.PI * 2;
    renderMark?.(lastPhase);
  }

  // Reuse the hero's beveled geometry and light rig only near the download panel.
  if (
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !new URLSearchParams(location.search).has("nowebgl")
  ) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      import("./hero3d")
        .then(({ mountLogo }) => {
          renderMark = mountLogo(gem);
          renderMark?.(lastPhase);
        })
        .catch(() => gem.querySelector("canvas")?.remove());
    });
    observer.observe(el);
  }
  return { draw, buttons };
}
