import { loadLogo } from "./load-logo";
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

  // Fold the three windows into the mark once when the download stage comes into view.
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const animations: Animation[] = [];
  const stopEntrance = () => animations.splice(0).forEach((a) => a.cancel());
  const entrance = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.34) return;
      entrance.disconnect();
      if (reduced.matches || new URLSearchParams(location.search).has("d3review")) return;
      const duration = 2550;
      models.forEach((model, i) => {
        const angle = (i - 1) * 14;
        animations.push(
          model.animate(
            [
              { opacity: 1, scale: "1", rotate: "0deg" },
              { opacity: 1, scale: ".85", rotate: angle + "deg", offset: 0.17 },
              { opacity: 1, scale: ".34", rotate: angle * 2 + "deg", offset: 0.34 },
              { opacity: 0, scale: ".04", rotate: angle * 3 + "deg", offset: 0.4 + i * 0.025 },
              { opacity: 0, scale: ".04", offset: 0.69 },
              { opacity: 1, scale: ".32", offset: 0.76 },
              { opacity: 1, scale: "1", rotate: "0deg" },
            ],
            { duration, easing: "ease-in-out" },
          ),
        );
      });
      const center = "translate(210%, 209%) scale(2.55)";
      animations.push(
        gem.animate(
          [
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: "scale(.45)", offset: 0.2 },
            { opacity: 0, transform: "translate(210%,209%) scale(.2)", offset: 0.35 },
            { opacity: 1, transform: center, offset: 0.49 },
            { opacity: 1, transform: center, offset: 0.69 },
            { opacity: 1, transform: "none" },
          ],
          { duration, easing: "ease-in-out" },
        ),
      );
      lastPhase = 0;
    },
    { threshold: 0.34 },
  );
  entrance.observe(el);
  controls.addEventListener("click", () => {
    entrance.disconnect();
    stopEntrance();
  });
  reduced.addEventListener("change", stopEntrance);
  // Reuse the hero's beveled geometry and light rig only near the download panel.
  if (
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !new URLSearchParams(location.search).has("nowebgl")
  ) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      loadLogo(gem)
        .then((render) => {
          renderMark = render;
          renderMark?.(lastPhase);
        })
        .catch(() => gem.querySelector("canvas")?.remove());
    });
    observer.observe(el);
  }
  return { draw, buttons };
}
