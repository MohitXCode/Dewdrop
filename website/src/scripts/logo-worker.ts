import type { mountLogo } from "./hero3d";

let render: Awaited<ReturnType<typeof mountLogo>>;

self.onmessage = async ({ data }: MessageEvent<OffscreenCanvas | number>) => {
  try {
    if (typeof data === "number") {
      render?.(data);
      self.postMessage("drawn");
      return;
    }
    const context = data.getContext("webgl2", { alpha: true, antialias: true });
    if (!context) {
      self.postMessage("unsupported");
      return;
    }
    data.addEventListener("webglcontextlost", () => self.postMessage("unsupported"));
    const { mountLogo } = await import("./hero3d");
    render = await mountLogo(data, context);
    if (!render) throw new Error("WebGL context lost");
    render(0);
    self.postMessage("ready");
  } catch {
    self.postMessage("unsupported");
  }
};
