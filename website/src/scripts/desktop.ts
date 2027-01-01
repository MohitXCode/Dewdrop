import { required as get } from "./required";
import { clamp } from "./motion-core";

export function desktop() {
  const root = get("#demo"),
    grid = get(".demo-grid", root),
    home = get(".cinema", root);
  const stage = get(".demo-stage", grid),
    notes = get("#desk-notes", grid);
  const dialog = get("#playground") as HTMLDialogElement;
  const open = get("#open-desk"),
    reset = get("#demo-reset-btn");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 960px) and (min-height: 720px)");
  const names = ["Morning · 08:00", "Afternoon · 14:00", "Sunset · 18:00", "Midnight · 00:00"];
  const modes = ["tasks", "note", "focus", "tasks"];
  const palettes = ["dewdrop", "ocean", "sand", "midnight"];
  const hours = Array.from(root.querySelectorAll<HTMLElement>("[data-hour]"));
  const control = get("#tour-control");
  let hour = -1,
    auto = true,
    driving = false,
    top = 3,
    frame = 0;
  const move = (el: HTMLElement, x: number, y: number) => {
    const box = el.getBoundingClientRect(),
      area = grid.getBoundingClientRect();
    const dx = Number(el.dataset.x ?? 0),
      dy = Number(el.dataset.y ?? 0);
    const nx = clamp(x, area.left - box.left + dx + 9, area.right - box.right + dx - 9);
    const ny = clamp(y, area.top - box.top + dy + 9, area.bottom - box.bottom + dy - 9);
    el.dataset.x = String(nx);
    el.dataset.y = String(ny);
    el.style.translate = nx + "px " + ny + "px";
  };
  function center(el: HTMLElement) {
    el.style.translate = "";
    delete el.dataset.x;
    delete el.dataset.y;
  }
  function movable(el: HTMLElement, grip: HTMLElement) {
    let pointer: number | undefined,
      sx = 0,
      sy = 0;
    el.addEventListener("pointerdown", () => (el.style.zIndex = String(++top)));
    grip.onpointerdown = (e) => {
      if (e.button !== 0) return;
      pointer = e.pointerId;
      grip.setPointerCapture(pointer);
      sx = e.clientX - Number(el.dataset.x ?? 0);
      sy = e.clientY - Number(el.dataset.y ?? 0);
    };
    grip.onpointermove = (e) => {
      if (pointer === e.pointerId) move(el, e.clientX - sx, e.clientY - sy);
    };
    grip.onlostpointercapture = () => {
      pointer = undefined;
    };
    grip.onkeydown = (e) => {
      if (e.key === "Enter") {
        center(el);
        return;
      }
      const delta: Record<string, number[]> = {
        ArrowLeft: [-20, 0],
        ArrowRight: [20, 0],
        ArrowUp: [0, -20],
        ArrowDown: [0, 20],
      };
      const d = delta[e.key];
      if (!d) return;
      e.preventDefault();
      move(el, Number(el.dataset.x ?? 0) + d[0], Number(el.dataset.y ?? 0) + d[1]);
    };
  }
  movable(stage, get(".desk-grip", grid));
  const pins = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-pin]"));
  function arrange() {
    center(stage);
    notes.querySelectorAll<HTMLElement>(".memo").forEach((note, i) => {
      center(note);
      move(note, 18 * i, 28 * i);
    });
  }
  function pin() {
    const template = get("#sticky-template") as HTMLTemplateElement;
    const el = get(".memo", template.content.cloneNode(true) as DocumentFragment);
    const index = notes.childElementCount;
    el.style.setProperty("--paper", ["#fff2b9", "#e5dcff", "#ffcfc1", "#cff3e2"][index % 4]);
    el.style.zIndex = String(++top);
    notes.append(el);
    movable(el, get(".memo-grip", el));
    get("button:last-child", el).onclick = () => {
      el.remove();
      pins.forEach((b) => (b.disabled = false));
      pins[dialog.open ? 1 : 0].focus();
    };
    move(el, index * 18, index * 28);
    get("textarea", el).focus({ preventScroll: true });
    if (innerWidth <= 810) el.scrollIntoView({ block: "nearest", behavior: "instant" });
    pins.forEach((b) => (b.disabled = notes.childElementCount >= 4));
    if (!motion.matches)
      el.animate(
        [
          { opacity: 0, transform: "translateY(24px) rotate(-6deg) scale(.86)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 420, easing: "cubic-bezier(.2,1.4,.4,1)" },
      );
  }
  pins.forEach((btn) => (btn.onclick = pin));
  get("#tidy").onclick = arrange;
  const clock = get(".desk-clock");
  let clockTick: number | undefined;
  function localTime() {
    const now = new Date();
    get("time", clock).textContent = now.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
    get("div", clock).textContent = now.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }
  let opener = open;
  const enter = (trigger: HTMLElement) => {
    opener = trigger;
    pause();
    home.style.minHeight = home.clientHeight + "px";
    dialog.append(grid);
    dialog.showModal();
    localTime();
    clockTick = window.setInterval(localTime, 10000);
    arrange();
    get("#leave").focus();
  };
  open.onclick = () => enter(open);
  const shortcut = get("#enter-desk");
  shortcut.onclick = () => enter(shortcut);
  get("#leave").onclick = () => dialog.close();
  dialog.onclose = () => {
    clearInterval(clockTick);
    home.prepend(grid);
    home.style.minHeight = "";
    arrange();
    opener.focus({ preventScroll: true });
  };
  reset.addEventListener("click", () => {
    notes.replaceChildren();
    pins.forEach((b) => (b.disabled = false));
    arrange();
    scene(0);
  });
  function scene(i: number) {
    if (hour === i) return;
    hour = i;
    grid.dataset.hour = String(i);
    const title = get("#demo-title");
    const [lead, ending] = [
      ["Try", "Dewdrop."],
      ["Catch", "an idea."],
      ["Find", "your flow."],
      ["Make it", "yours."],
    ][i];
    get("span", title).textContent = lead;
    get("em", title).textContent = ending;
    if (!motion.matches)
      title.animate(
        [
          { opacity: 0.3, transform: "translateY(14px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 510, easing: "cubic-bezier(.2,.9,.22,1)" },
      );

    get("#day-label").textContent = names[i];
    hours.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
    driving = true;
    get('[data-demo-mode="' + modes[i] + '"]', grid).click();
    get('[data-demo-theme="' + palettes[i] + '"]', grid).click();
    driving = false;
    if (!motion.matches && i !== 0) {
      get("#demo-widget").animate(
        [
          { transform: "translateZ(0)" },
          { transform: "translateZ(-74px) rotateY(-13deg) rotateX(5deg)", offset: 0.38 },
          { transform: "translateZ(0)" },
        ],
        { duration: 720, easing: "cubic-bezier(.24,.76,.24,1)" },
      );
    }
  }
  function pause() {
    if (driving || !auto) return;
    auto = false;
    // Leave the pinned tour at the current screen position when the visitor takes over.
    const before = home.getBoundingClientRect().top;
    root.classList.add("manual");
    if (wide.matches && !motion.matches && before < innerHeight && before >= 0) {
      const delta = home.getBoundingClientRect().top - before;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
    }
    control.textContent = "Resume tour";
    stage.style.transform = "";
    grid.style.removeProperty("--cam");
  }
  grid.addEventListener("pointerdown", pause, true);
  grid.addEventListener("focusin", pause);
  grid.addEventListener("click", pause, true);
  hours.forEach(
    (button, i) =>
      (button.onclick = () => {
        pause();
        scene(i);
      }),
  );
  control.onclick = () => {
    if (auto) pause();
    else {
      auto = true;
      root.classList.remove("manual");
      hour = -1;
      control.textContent = "Pause tour";
      update();
    }
  };
  function update() {
    frame = 0;
    if (!auto || dialog.open || motion.matches || !wide.matches) return;
    const box = root.getBoundingClientRect();
    const p = clamp((80 - box.top) / (box.height - innerHeight + 80));
    const i = Math.min(3, Math.floor(p * 4));
    scene(i);
    grid.style.setProperty("--cam", (p - 0.5) * 48 + "px");
    const depth = Math.sin(p * Math.PI);
    stage.style.transform =
      "perspective(1350px) translateZ(" +
      depth * 64 +
      "px) rotateY(" +
      -5 * Math.sin(p * 2 * Math.PI) +
      "deg)";
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  function layout() {
    arrange();
    stage.style.transform = "";
    schedule();
  }
  scene(0);
  schedule();
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", layout);
  motion.addEventListener("change", layout);
}
