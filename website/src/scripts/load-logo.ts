import LogoWorker from "./logo-worker?worker";

function offscreenLogo(host: HTMLElement, canvas: HTMLCanvasElement) {
  const worker = new LogoWorker();
  return new Promise<((phase: number) => void) | undefined>((resolve, reject) => {
    let pending = false;
    let latest: number | undefined;
    const stop = () => {
      worker.terminate();
      canvas.remove();
    };
    const draw = (phase: number) => {
      if (!canvas.isConnected) return;
      // Keep only the latest pose when a software renderer falls behind.
      if (pending) {
        latest = phase;
        return;
      }
      pending = true;
      worker.postMessage(phase);
    };
    worker.onerror = () => {
      stop();
      reject(new Error("Logo worker could not start"));
    };
    worker.onmessage = ({ data }) => {
      if (data === "ready") {
        host.append(canvas);
        resolve(draw);
      } else if (data === "drawn") {
        pending = false;
        const next = latest;
        latest = undefined;
        if (next !== undefined) draw(next);
      } else {
        stop();
        resolve(undefined);
      }
    };
    try {
      const surface = canvas.transferControlToOffscreen();
      worker.postMessage(surface, [surface]);
    } catch (error) {
      stop();
      reject(error);
    }
  });
}

export async function loadLogo(host: HTMLElement) {
  if (
    typeof Worker !== "undefined" &&
    typeof HTMLCanvasElement.prototype.transferControlToOffscreen === "function"
  ) {
    try {
      return await offscreenLogo(host, document.createElement("canvas"));
    } catch {
      // Fall back if the browser blocks module workers.
    }
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const { mountLogo } = await import("./hero3d");
  const render = await mountLogo(canvas, context);
  if (!render) return;
  host.append(canvas);
  canvas.addEventListener("webglcontextlost", () => canvas.remove());
  return (phase: number) => {
    if (canvas.isConnected) render(phase);
  };
}
