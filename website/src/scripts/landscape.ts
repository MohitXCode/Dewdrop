// Keep pointer offsets independent of the widget's entrance and color animations.
export function landscapeControls(scene: HTMLElement, widget: HTMLElement, grip: HTMLElement) {
  const palette = scene.querySelector<HTMLElement>(".theme-picker-grid")!;
  const transport = scene.querySelector<HTMLElement>(".transport")!;
  const vista = scene.querySelector<HTMLElement>(".vista")!;
  const wave = scene.querySelector<HTMLElement>(".wave")!;
  let x = 0,
    y = 0;
  let drag: { id: number; dx: number; dy: number } | undefined;
  let ripple: Animation | undefined;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
  function move(left: number, top: number) {
    const stacked = matchMedia("(max-width:720px)").matches;
    const minX = stacked
      ? 10
      : transport.getBoundingClientRect().right - scene.getBoundingClientRect().left + 14;
    const minY = stacked
      ? transport.getBoundingClientRect().bottom - scene.getBoundingClientRect().top + 8
      : 12;
    x = clamp(
      left,
      minX - widget.offsetLeft,
      scene.clientWidth - widget.offsetWidth - widget.offsetLeft - 10,
    );
    y = clamp(
      top,
      minY - widget.offsetTop,
      palette.offsetTop - widget.offsetHeight - widget.offsetTop - 12,
    );
    widget.style.translate = x + "px " + y + "px";
  }
  function center() {
    vista.style.setProperty("--pan", "0px");
    widget.style.setProperty("--lean", "0deg");
    widget.style.setProperty("--glint", "32%");
  }
  function dragEnd() {
    drag = undefined;
    widget.classList.remove("dragging");
  }
  grip.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = { id: e.pointerId, dx: e.clientX - x, dy: e.clientY - y };
    grip.setPointerCapture(e.pointerId);
    widget.classList.add("dragging");
    center();
  };
  grip.onlostpointercapture = dragEnd;
  grip.onpointermove = (e) => {
    if (drag?.id === e.pointerId) move(e.clientX - drag.dx, e.clientY - drag.dy);
  };
  grip.onclick = (e) => {
    if (e.detail === 0) move(0, 0);
  };
  grip.ondblclick = () => move(0, 0);
  grip.onkeydown = (e) => {
    const steps: Record<string, [number, number]> = {
      ArrowDown: [0, 12],
      ArrowUp: [0, -12],
      ArrowLeft: [-12, 0],
      ArrowRight: [12, 0],
    };
    const step = steps[e.key];
    if (step) {
      e.preventDefault();
      move(x + step[0], y + step[1]);
    }
  };
  const boundsObserver = new ResizeObserver(() => move(x, y));
  boundsObserver.observe(scene);
  boundsObserver.observe(transport);
  boundsObserver.observe(widget);
  scene.addEventListener("pointermove", (e) => {
    if (drag || e.pointerType !== "mouse" || scene.classList.contains("still")) return;
    const rect = scene.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    vista.style.setProperty("--pan", (u - 0.5) * 10 + "px");
    widget.style.setProperty("--lean", (u - 0.5) * -8 + "deg");
    widget.style.setProperty("--glint", u * 100 + "%");
  });
  scene.addEventListener("pointerleave", center);
  return {
    stop() {
      center();
      ripple?.cancel();
    },
    sweep(card: HTMLElement, tone: string) {
      const bounds = scene.getBoundingClientRect(),
        from = card.getBoundingClientRect();
      wave.style.left = from.left + from.width / 2 - bounds.left + "px";
      wave.style.top = from.top + from.height / 2 - bounds.top + "px";
      wave.style.setProperty("--wash", tone);
      ripple?.cancel();
      ripple = wave.animate(
        [
          {
            transform: "translate(-50%,-50%) perspective(1800px) rotateX(50deg) scale(.01)",
            opacity: 0,
          },
          { opacity: 0.72, offset: 0.15 },
          {
            transform: "translate(-50%,-50%) perspective(1800px) rotateX(0deg) scale(2.2)",
            opacity: 0,
          },
        ],
        { duration: 1050, easing: "cubic-bezier(.22,.58,.34,1)" },
      );
    },
  };
}
