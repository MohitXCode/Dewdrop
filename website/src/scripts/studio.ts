import { downloadStage, sceneLength } from "./download-stage";
import { springEase, seg, ioEase } from "./motion-core";

function required(selector: string, parent: ParentNode = document) {
  const element = parent.querySelector<HTMLElement>(selector);
  if (!element) throw new Error("Missing studio element " + selector);
  return element;
}
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const poster = required("#hero-poster");
const flat = new URLSearchParams(location.search).has("nowebgl");
let renderLogo: ((phase: number) => void) | undefined;
function makeFilm(el: HTMLElement) {
  const models = Array.from(el.querySelectorAll<HTMLElement>(".model"));
  const find = (s: string) => el.querySelector<HTMLElement>(s);
  const deck = el.hasAttribute("data-download") ? downloadStage(el, models) : null;
  const duration = deck ? sceneLength * models.length : 8;
  const hero = el.contains(poster);
  const stop = required("[data-stop]", el),
    play = required("[data-play]", el);
  const pointer = find("[data-pointer]");
  const task = find("[data-check]"),
    count = find("[data-count]"),
    cleared = find("[data-cleared]");
  const note = find("[data-type]"),
    line = note?.textContent ?? "",
    tick = find("[data-tick]");
  const time = find("[data-time]"),
    ring = find("[data-ring]"),
    playing = find("[data-playing]");
  const swatches = el.querySelectorAll<HTMLElement>(".swatches span");
  const sample = find(".sample");
  let seconds = 0,
    frame = 0,
    last = 0,
    visible = false,
    paused = reduced.matches;
  function draw(position: number) {
    deck?.draw(position, paused);
    const t = deck ? position % sceneLength : position;
    const phase = (t * Math.PI) / (deck ? sceneLength / 2 : 4);
    const checked = t >= 2.1 && t < 6.8;
    const pulse = springEase(seg(t, 2, 2.7)) - ioEase(seg(t, 6.7, 7.5));
    models.forEach((m, i) => {
      const angle = phase + i * 2;
      m.style.setProperty("--yaw", Math.sin(angle) * 5 + (i ? 2 : -2) + "deg");
      m.style.setProperty("--pitch", Math.cos(angle) * 3 + "deg");
      m.style.setProperty("--lift", Math.sin(angle) * 1.5 + "%");
    });
    if (pointer) {
      const travel = 1 - ioEase(seg(t, 0.5, 2)) + ioEase(seg(t, 2.35, 3.6));
      pointer.style.opacity = String(1 - seg(travel, 0.6, 1));
      pointer.style.transform =
        "translate(" +
        travel * 6 +
        "em," +
        travel * 3 +
        "em) scale(" +
        (1 - 0.23 * Math.sin(Math.PI * seg(t, 1.93, 2.29))) +
        ")";
    }
    if (task && count && cleared && task.classList.contains("done") !== checked) {
      task.classList.toggle("done", checked);
      count.textContent = checked ? "3" : "4";
      cleared.textContent = checked ? "2" : "1";
    }
    if (task) {
      task.style.transform = "translateX(" + 0.35 * pulse + "em)";
      required("i", task).style.transform = "scale(" + (1 + 0.35 * Math.sin(Math.PI * pulse)) + ")";
    }
    if (note) {
      const text = line.slice(
        0,
        Math.round(line.length * (1 - ioEase(seg(t, 0.35, 1.1)) + seg(t, 1.35, 4.45))),
      );
      if (note.textContent !== text) note.textContent = text;
    }
    if (tick) {
      const state = t > 4.5 && t < 7.5 ? "☑" : "☐";
      if (tick.textContent !== state) tick.textContent = state;
    }
    if (time && ring && playing) {
      const elapsed = Math.min(6, Math.floor(t));
      const label = "18:" + String(12 - elapsed).padStart(2, "0");
      if (label !== time.textContent) time.textContent = label;
      ring.setAttribute("stroke-dasharray", String((1092 - Math.min(6, t)) / 15) + " 100");
      const action = t < 6 ? "Ⅱ　Pause" : "▶　Resume";
      if (playing.textContent !== action) playing.textContent = action;
    }
    if (sample) {
      const choice = Math.floor(t / 2) % 4;
      const color = ["#e2efe9", "#ddecfc", "#eae3ff", "#ffdee6"][choice];
      sample.style.background = color;
      sample.style.transform = "rotateY(" + (1 - springEase(seg(t % 2, 0, 0.6))) * 18 + "deg)";
      swatches.forEach((node, i) => (node.style.background = i === choice ? color : ""));
    }
    if (hero) renderLogo?.(phase);
  }
  function loop(now: number) {
    if (now - last >= 1000 / 40) {
      seconds = (seconds + (last ? (now - last) / 1000 : 0)) % duration;
      last = now;
      draw(seconds);
    }
    frame = requestAnimationFrame(loop);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (deck && paused)
      models.forEach((model) => model.getAnimations().forEach((animation) => animation.cancel()));
    stop.hidden = paused;
    play.hidden = !paused;
    if (
      visible &&
      !paused &&
      !document.hidden &&
      !(hero && document.querySelector("#hero-trailer:not([hidden])")) &&
      !document.querySelector("#trailer-dialog[open]")
    ) {
      frame = requestAnimationFrame(loop);
    }
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  observer.observe(el);
  document.addEventListener("visibilitychange", sync);
  document.addEventListener("dewdrop:trailer", sync);
  if (hero) document.addEventListener("dewdrop:preview", sync);
  reduced.addEventListener("change", () => {
    paused = reduced.matches;
    sync();
  });
  stop.onclick = () => {
    paused = true;
    sync();
    play.focus({ preventScroll: true });
  };
  play.onclick = () => {
    paused = false;
    if (!deck) seconds = 0;
    sync();
    stop.focus({ preventScroll: true });
  };
  if (deck) {
    deck.buttons.forEach((button, i) => {
      button.onclick = () => {
        const from = models.map((model) => getComputedStyle(model).transform);
        seconds = sceneLength * i;
        last = 0;
        draw(seconds);
        if (!paused && !reduced.matches) {
          models.forEach((model, index) => {
            model.getAnimations().forEach((animation) => animation.cancel());
            model.animate([{ transform: from[index] }, { transform: model.style.transform }], {
              duration: 520,
              easing: "cubic-bezier(.2,.86,.26,1.08)",
            });
          });
        }
      };
    });
    deck.draw(0, paused);
  }
  return {
    el,
    restart() {
      seconds = 0;
      draw(0);
    },
    seek(t: number) {
      paused = true;
      sync();
      draw(t % duration);
    },
  };
}
const films = Array.from(document.querySelectorAll<HTMLElement>("[data-film]"), makeFilm);
if (!flat && !reduced.matches) {
  poster.classList.add("is-enhanced");
  import("./hero3d")
    .then(({ mountLogo }) => {
      renderLogo = mountLogo(required("#sculpture"));
      renderLogo?.(0);
    })
    .catch(() => poster.classList.remove("is-enhanced"));
}
if (import.meta.env.DEV || new URLSearchParams(location.search).has("d3review"))
  Object.assign(window, { d3Motion: { renderAt: (t: number) => films.forEach((f) => f.seek(t)) } });
const viewport = required("#highlights-viewport");
function switcher(selector: string, apply: (index: number) => void) {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>(selector));
  let current = 0;
  function select(i: number) {
    current = (i + tabs.length) % tabs.length;
    tabs.forEach((tab, index) => tab.setAttribute("aria-selected", String(current === index)));
    apply(current);
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    select(current + (e.key === "ArrowRight" ? 1 : -1));
    if (e.target !== viewport) tabs[current].focus();
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => select(i);
    tab.onkeydown = keys;
  });
  return { keys, next: () => select(current + 1) };
}
switcher("[data-mobile-view]", (i) => (poster.dataset.view = ["tasks", "note", "focus"][i]));
const reels = films.filter((f) => viewport.contains(f.el));
const gallery = switcher("[data-hc-dot]", (index) =>
  reels.forEach((film, i) => {
    film.el.hidden = index !== i;
    if (i === index && !reduced.matches) film.restart();
  }),
);
viewport.onkeydown = gallery.keys;
required("#hc-next").onclick = gallery.next;
