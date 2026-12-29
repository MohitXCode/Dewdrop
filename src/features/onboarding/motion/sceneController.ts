import {
  ACESFilmicToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  type Texture,
  WebGLRenderer,
} from "three";
import {
  createOnboardingStudioEnv,
  createStudioLightRig,
  type StudioLightRig,
  type StudioTheme,
} from "./studioLighting";

export interface OnboardingSceneHandle {
  scene: Scene;
  camera: PerspectiveCamera;
  renderAt: (tSeconds: number, dtSeconds: number) => void;
  setTheme?: (theme: StudioTheme) => void;
  isIdle?: (tSeconds: number) => boolean;
  dispose: () => void;
}

export type OnboardingSceneFactory = (ctx: {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  lightRig: StudioLightRig;
  theme: StudioTheme;
}) => OnboardingSceneHandle;

interface SharedRuntime {
  renderer: WebGLRenderer;
  envTexture: Texture;
  disposed: boolean;
}

let sharedRuntime: SharedRuntime | null = null;

function getOrCreateRuntime(onContextLost: () => void): SharedRuntime | null {
  if (sharedRuntime && !sharedRuntime.disposed) {
    return sharedRuntime;
  }

  const canvas = document.createElement("canvas");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    return null;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const envTexture = createOnboardingStudioEnv(renderer);

  const runtime: SharedRuntime = {
    renderer,
    envTexture,
    disposed: false,
  };

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    disposeSharedOnboardingRenderer();
    onContextLost();
  });

  sharedRuntime = runtime;
  return runtime;
}

export function disposeSharedOnboardingRenderer(): void {
  if (!sharedRuntime || sharedRuntime.disposed) return;
  sharedRuntime.disposed = true;
  sharedRuntime.envTexture.dispose();
  sharedRuntime.renderer.dispose();
  sharedRuntime.renderer.domElement.remove();
  sharedRuntime = null;
}

export interface MountedSceneSession {
  setTheme: (theme: StudioTheme) => void;
  restart: () => void;
  renderAt: (tSeconds: number) => void;
  getSceneHandle: <T extends OnboardingSceneHandle>() => T;
  dispose: () => void;
}

export function mountOnboardingScene(
  container: HTMLElement,
  width: number,
  height: number,
  initialTheme: StudioTheme,
  factory: OnboardingSceneFactory,
  onContextLost: () => void,
): MountedSceneSession | null {
  const runtime = getOrCreateRuntime(onContextLost);
  if (!runtime) return null;

  const { renderer, envTexture } = runtime;
  const canvas = renderer.domElement;
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.background = "transparent";
  container.replaceChildren(canvas);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);

  const scene = new Scene();
  scene.environment = envTexture;
  const camera = new PerspectiveCamera(28, width / Math.max(1, height), 0.1, 60);
  const lightRig = createStudioLightRig(scene, initialTheme);

  const handle = factory({
    renderer,
    scene,
    camera,
    lightRig,
    theme: initialTheme,
  });

  let disposed = false;
  let rafId = 0;
  let startPerf = 0;
  let lastPerf = 0;
  let pausedAtPerf = 0;
  let totalPausedMs = 0;
  let lastIdleDrawPerf = 0;

  const renderFrame = (tSeconds: number, dtSeconds: number) => {
    if (disposed || runtime.disposed) return;
    lightRig.updateDrift(tSeconds);
    handle.renderAt(tSeconds, dtSeconds);
    renderer.render(scene, camera);
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now: number) => {
    if (disposed || runtime.disposed || document.hidden) {
      rafId = 0;
      return;
    }
    if (!startPerf) {
      startPerf = now;
      lastPerf = now;
    }
    const elapsedSeconds = Math.max(0, (now - startPerf - totalPausedMs) / 1000);
    const dtSeconds = Math.min(0.05, Math.max(0.001, (now - lastPerf) / 1000));

    // Lower rendering frequency (~30 fps) during subtle idle motion to save CPU/GPU
    const idle = handle.isIdle?.(elapsedSeconds) ?? false;
    if (!idle || now - lastIdleDrawPerf >= 32) {
      lastIdleDrawPerf = now;
      lastPerf = now;
      renderFrame(elapsedSeconds, dtSeconds);
    }

    rafId = requestAnimationFrame(tick);
  };

  const startLoop = () => {
    if (disposed || runtime.disposed || document.hidden || rafId) return;
    if (pausedAtPerf && startPerf) {
      totalPausedMs += performance.now() - pausedAtPerf;
      pausedAtPerf = 0;
    }
    rafId = requestAnimationFrame(tick);
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      if (!pausedAtPerf && startPerf) {
        pausedAtPerf = performance.now();
      }
      stopLoop();
    } else {
      startLoop();
    }
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  renderFrame(0, 1 / 60);
  startLoop();

  return {
    setTheme(theme: StudioTheme) {
      if (disposed) return;
      lightRig.applyTheme(theme);
      handle.setTheme?.(theme);
      if (document.hidden) {
        const t = startPerf
          ? Math.max(0, ((pausedAtPerf || performance.now()) - startPerf - totalPausedMs) / 1000)
          : 0;
        renderFrame(t, 1 / 60);
      }
    },
    restart() {
      if (disposed) return;
      startPerf = performance.now();
      lastPerf = startPerf;
      pausedAtPerf = 0;
      totalPausedMs = 0;
      lastIdleDrawPerf = 0;
      renderFrame(0, 1 / 60);
      startLoop();
    },
    renderAt(tSeconds: number) {
      renderFrame(tSeconds, 1 / 60);
    },
    getSceneHandle<T extends OnboardingSceneHandle>() {
      return handle as T;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      handle.dispose();
      lightRig.dispose();
      if (canvas.parentElement === container) {
        container.replaceChildren();
      }
    },
  };
}
