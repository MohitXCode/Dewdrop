import {
  AmbientLight,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Shape,
  SRGBColorSpace,
  ACESFilmicToneMapping,
  WebGLRenderer,
  type Material,
  type Texture,
} from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type OnboardingTheme = "light" | "dark";

export interface Dewdrop3DLogoOptions {
  theme?: OnboardingTheme;
  shadowEl?: HTMLElement | null;
  immediate?: boolean;
  onReady?: () => void;
  onContextLost?: () => void;
}

export interface Dewdrop3DLogoController {
  setTheme: (theme: OnboardingTheme) => void;
  setPaused: (paused: boolean) => void;
  renderAt: (timeSeconds: number) => void;
  dispose: () => void;
}

const CANVAS_SIZE = 176;
const ROTATION_PERIOD_S = 18;
const FLOAT_PERIOD_S = 6;
const FLOAT_AMPLITUDE_WORLD = 0.095; // ~3.8px at 125px logo height

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
const mix = (a: number, b: number, p: number): number => a + (b - a) * p;
const softEase = (p: number): number => {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const f = (q: number) => 1 - Math.exp(-7 * q) * (1 + 7 * q);
  return f(p) / f(1);
};

export function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

/**
 * Generates the official Dewdrop droplet silhouette and rounded-cap negative-space
 * checkmark from assets/brand/logo.svg with merged vertices and smooth normals.
 */
function createDewdropLogoGeometry(scale = 0.055): ExtrudeGeometry {
  const s = new Shape();
  const p = (x: number, y: number): [number, number] => [(x - 32) * scale, (32 - y) * scale];

  const [x0, y0] = p(32, 4);
  s.moveTo(x0, y0);
  s.bezierCurveTo(...p(32, 4), ...p(54, 27), ...p(54, 40.5));
  s.bezierCurveTo(...p(54, 51.8), ...p(44.15, 60), ...p(32, 60));
  s.bezierCurveTo(...p(19.85, 60), ...p(10, 51.8), ...p(10, 40.5));
  s.bezierCurveTo(...p(10, 27), ...p(32, 4), ...p(32, 4));

  // Official checkmark cutout: M21.5 39.5 L28.8 46.8 L43 32.2 (stroke-width 5.8, round caps)
  const r = 2.85;
  const ax = 21.5,
    ay = 39.5;
  const bx = 28.8,
    by = 46.8;
  const cx = 43.0,
    cy = 32.2;

  const abLen = Math.hypot(bx - ax, by - ay);
  const abUx = (bx - ax) / abLen,
    abUy = (by - ay) / abLen;
  const bcLen = Math.hypot(cx - bx, cy - by);
  const bcUx = (cx - bx) / bcLen,
    bcUy = (cy - by) / bcLen;

  const abInX = abUy,
    abInY = -abUx;
  const abOutX = -abUy,
    abOutY = abUx;
  const bcInX = bcUy,
    bcInY = -bcUx;
  const bcOutX = -bcUy,
    bcOutY = bcUx;

  const innerBx = bx + (abInX + bcInX) * r * 0.72;
  const innerBy = by + (abInY + bcInY) * r * 0.72;
  const outerBx = bx + (abOutX + bcOutX) * r * 0.72;
  const outerBy = by + (abOutY + bcOutY) * r * 0.72;

  const hole = new Path();
  const arcSteps = 10;

  const angAIn = Math.atan2(abInY, abInX);
  const angAOut = Math.atan2(abOutY, abOutX);
  let deltaA = angAOut - angAIn;
  if (deltaA > 0) deltaA -= Math.PI * 2;

  hole.moveTo(...p(ax + Math.cos(angAIn) * r, ay + Math.sin(angAIn) * r));
  for (let i = 1; i <= arcSteps; i++) {
    const ang = angAIn + (deltaA * i) / arcSteps;
    hole.lineTo(...p(ax + Math.cos(ang) * r, ay + Math.sin(ang) * r));
  }

  hole.lineTo(...p(outerBx, outerBy));

  const angCOut = Math.atan2(bcOutY, bcOutX);
  const angCIn = Math.atan2(bcInY, bcInX);
  let deltaC = angCIn - angCOut;
  if (deltaC > 0) deltaC -= Math.PI * 2;

  for (let i = 0; i <= arcSteps; i++) {
    const ang = angCOut + (deltaC * i) / arcSteps;
    hole.lineTo(...p(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r));
  }

  hole.lineTo(...p(innerBx, innerBy));
  hole.closePath();
  s.holes.push(hole);

  const rawGeo = new ExtrudeGeometry(s, {
    depth: 0.3,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.058,
    bevelSegments: 5,
    curveSegments: 28,
  });
  rawGeo.translate(0, 0, -0.15);
  const smoothGeo = mergeVertices(rawGeo, 1e-4) as ExtrudeGeometry;
  smoothGeo.computeVertexNormals();
  rawGeo.dispose();
  return smoothGeo;
}

function createStudioEnvironment(renderer: WebGLRenderer): Texture {
  const envScene = new Scene();
  envScene.background = new Color("#7f8784");

  const addPanel = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    color: string,
    intensity: number,
  ) => {
    const mat = new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(intensity),
      side: DoubleSide,
    });
    const mesh = new Mesh(new PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // Controlled studio softboxes + crisp rim strips for satin-enamel bevel highlights
  addPanel(-5.5, 7, 5, 8, 3.5, "#ffffff", 3.0);
  addPanel(7, 2.5, 4.5, 2.2, 8, "#eef6f3", 2.3);
  addPanel(-6.5, -2, 3, 2, 7, "#e8eef4", 1.7);
  addPanel(0, -6.5, 5, 8, 1.6, "#ffffff", 1.3);
  addPanel(2.5, 3.5, 8.5, 1.4, 4.5, "#ffffff", 2.6);
  addPanel(0, 5.5, -5, 9, 2.2, "#d8ebe4", 2.1);

  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.025);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry.dispose();
      (obj.material as Material).dispose();
    }
  });
  return rt.texture;
}

/**
 * Mounts the continuously rotating, studio-lit Satin Sage Enamel 3D Dewdrop logo.
 * Pauses automatically when the document is hidden and disposes all GPU resources on cleanup.
 */
export async function mountDewdrop3DLogo(
  canvas: HTMLCanvasElement,
  options: Dewdrop3DLogoOptions = {},
): Promise<Dewdrop3DLogoController | null> {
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

  let disposed = false;
  let rafId = 0;
  let paused = false;
  let activeTheme: OnboardingTheme = options.theme ?? "light";

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(CANVAS_SIZE, CANVAS_SIZE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const scene = new Scene();
  const envTexture = createStudioEnvironment(renderer);
  scene.environment = envTexture;

  // Slight natural camera elevation calibrated for ~125px visible logo height in 176px canvas
  const camera = new PerspectiveCamera(26, 1, 0.1, 50);
  camera.position.set(0, 0.24, 9.7);
  camera.lookAt(0, 0, 0);

  const ambientLight = new AmbientLight("#ffffff", 0.38);
  const keyLight = new DirectionalLight("#ffffff", 1.24);
  keyLight.position.set(-4.2, 5.4, 6.4);
  const rimLight = new DirectionalLight("#d5ebe3", 0.96);
  rimLight.position.set(4.5, 2.8, -3.5);
  const fillLight = new DirectionalLight("#eef4fa", 0.45);
  fillLight.position.set(3.5, -3, 4);
  scene.add(ambientLight, keyLight, rimLight, fillLight);

  const geometry = createDewdropLogoGeometry(0.055);
  const material = new MeshPhysicalMaterial({
    color: new Color("#366758"),
    roughness: 0.24,
    metalness: 0.05,
    clearcoat: 0.82,
    clearcoatRoughness: 0.14,
    ior: 1.5,
    reflectivity: 0.78,
    sheen: 0.28,
    sheenRoughness: 0.4,
    sheenColor: new Color("#96c4b5"),
    envMapIntensity: 0.72,
  });

  const applyTheme = (theme: OnboardingTheme) => {
    activeTheme = theme;
    if (theme === "dark") {
      material.color.set("#447C6B");
      material.sheenColor.set("#A8D5C6");
      material.envMapIntensity = 0.62;
      ambientLight.intensity = 0.44;
      keyLight.intensity = 1.28;
      rimLight.color.set("#C3E7DA");
      rimLight.intensity = 1.22;
      fillLight.intensity = 0.48;
    } else {
      material.color.set("#366758");
      material.sheenColor.set("#96c4b5");
      material.envMapIntensity = 0.72;
      ambientLight.intensity = 0.36;
      keyLight.intensity = 1.22;
      rimLight.color.set("#d5ebe3");
      rimLight.intensity = 0.94;
      fillLight.intensity = 0.44;
    }
  };
  applyTheme(activeTheme);

  const mesh = new Mesh(geometry, material);
  const group = new Group();
  group.add(mesh);
  scene.add(group);

  let startPerf = 0;
  let pausedAtPerf = 0;
  let totalPausedMs = 0;

  const renderAt = (t: number) => {
    if (disposed) return;

    // Intro: 0.0-0.4s gentle fade-in, 0.2-0.9s smooth 90%->100% scale
    const introOpacity = options.immediate ? 1 : softEase(seg(t, 0, 0.4));
    const introScale = options.immediate ? 1 : mix(0.9, 1.0, softEase(seg(t, 0.2, 0.9)));

    // Continuous: 18s Y-axis rotation (front-facing at t=0), 6s gentle vertical float
    const rotY = (2 * Math.PI * t) / ROTATION_PERIOD_S;
    const floatWave = Math.sin((2 * Math.PI * t) / FLOAT_PERIOD_S);
    const tiltX = 0.075 + Math.sin((2 * Math.PI * t) / 9) * 0.024;
    const tiltZ = Math.cos((2 * Math.PI * t) / 12) * 0.018;

    group.rotation.set(tiltX, rotY, tiltZ);
    group.position.y = floatWave * FLOAT_AMPLITUDE_WORLD;
    group.scale.setScalar(introScale);

    // Subtle studio light drift across bevels
    keyLight.position.x = -4.2 + Math.sin((2 * Math.PI * t) / 10) * 1.1;
    keyLight.position.y = 5.4 + Math.cos((2 * Math.PI * t) / 14) * 0.5;

    canvas.style.opacity = introOpacity.toFixed(3);

    if (options.shadowEl) {
      const shadowScaleX = 1 - floatWave * 0.06;
      const shadowScaleY = 1 - floatWave * 0.04;
      const shadowOpacity = introOpacity * (0.86 - floatWave * 0.14);
      options.shadowEl.style.transform = `scale(${shadowScaleX.toFixed(4)}, ${shadowScaleY.toFixed(4)})`;
      options.shadowEl.style.opacity = shadowOpacity.toFixed(3);
    }

    renderer.render(scene, camera);
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now: number) => {
    if (disposed || paused || document.hidden) {
      rafId = 0;
      return;
    }
    if (!startPerf) startPerf = now;
    const elapsedSeconds = (now - startPerf - totalPausedMs) / 1000;
    renderAt(Math.max(0, elapsedSeconds));
    rafId = requestAnimationFrame(tick);
  };

  const startLoop = () => {
    if (disposed || paused || document.hidden || rafId) return;
    if (pausedAtPerf && startPerf) {
      totalPausedMs += performance.now() - pausedAtPerf;
      pausedAtPerf = 0;
    }
    rafId = requestAnimationFrame(tick);
  };

  const pauseLoop = () => {
    if (!pausedAtPerf && startPerf) {
      pausedAtPerf = performance.now();
    }
    stopLoop();
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      pauseLoop();
    } else {
      startLoop();
    }
  };

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    stopLoop();
    options.onContextLost?.();
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  canvas.addEventListener("webglcontextlost", handleContextLost);

  // Render frame 0 immediately so canvas is crisp on reveal
  renderAt(0);
  options.onReady?.();
  if (!options.immediate) {
    startLoop();
  }

  return {
    setTheme(theme: OnboardingTheme) {
      if (disposed || theme === activeTheme) return;
      applyTheme(theme);
      if (paused || document.hidden) {
        const currentSeconds = startPerf
          ? Math.max(0, ((pausedAtPerf || performance.now()) - startPerf - totalPausedMs) / 1000)
          : 0;
        renderAt(currentSeconds);
      }
    },
    setPaused(nextPaused: boolean) {
      if (disposed || paused === nextPaused) return;
      paused = nextPaused;
      if (paused) {
        pauseLoop();
      } else {
        startLoop();
      }
    },
    renderAt,
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      geometry.dispose();
      material.dispose();
      envTexture.dispose();
      renderer.dispose();
    },
  };
}
