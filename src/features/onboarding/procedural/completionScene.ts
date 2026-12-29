import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  TorusGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
  type WebGLRenderer,
} from "three";
import type { AccentColor, ThemePreset } from "@/types/preferences";
import {
  applyStudioLightingTheme,
  createMiniDewdropGeometry,
  createProceduralMat,
  createRoundedSlabGeometry,
  createStudioEnvironment,
  createStudioLights,
  createStudioRenderer,
  mix,
  projectWorldToStage,
  seg,
  softEase,
  springEase,
  type StudioTheme,
} from "@/features/onboarding/procedural/studioCore";
import type { ProceduralSceneController } from "@/features/onboarding/procedural/useProceduralStage";

export interface CompletionSceneOptions {
  theme: StudioTheme;
  accent: AccentColor;
  preset: ThemePreset;
  widgetOverlayEl?: HTMLElement | null;
  noteOverlayEl?: HTMLElement | null;
  timerOverlayEl?: HTMLElement | null;
}

const ACCENT_HEX: Record<AccentColor, string> = {
  sage: "#467a6b",
  sky: "#4b7f9e",
  sand: "#8c704b",
  slate: "#596370",
};

const PRESET_SLAB_HEX: Record<ThemePreset, { light: string; dark: string }> = {
  dewdrop: { light: "#f7faf9", dark: "#22272d" },
  midnight: { light: "#eef2fa", dark: "#192030" },
  lavender: { light: "#f5f2fc", dark: "#262038" },
  ocean: { light: "#edf6f9", dark: "#182b33" },
  forest: { light: "#edf5ef", dark: "#1c2c22" },
  rose: { light: "#fcf1f4", dark: "#311c23" },
  sand: { light: "#faf5eb", dark: "#2c241b" },
  graphite: { light: "#f1f3f5", dark: "#22252a" },
};

export function mountCompletionScene(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  opts: CompletionSceneOptions,
): ProceduralSceneController {
  const renderer: WebGLRenderer = createStudioRenderer(canvas, width, height);
  let stageW = width;
  let stageH = height;
  let activeTheme: StudioTheme = opts.theme;

  const scene = new Scene();
  let envTex = createStudioEnvironment(renderer, activeTheme);
  scene.environment = envTex;
  const lights = createStudioLights(scene, activeTheme);

  const camera = new PerspectiveCamera(27, width / Math.max(1, height), 0.1, 40);
  camera.position.set(0, 0.25, 6.9);
  camera.lookAt(0, 0, 0);

  // Element A: 3D Task Widget
  const widgetGeo = createRoundedSlabGeometry(3.02, 1.55, 0.14, 0.12, 0.03, 0.032);
  const widgetMat = createProceduralMat(PRESET_SLAB_HEX[opts.preset][activeTheme], {
    roughness: 0.34,
    clearcoat: 0.45,
    sheen: 0.18,
    sheenColor: ACCENT_HEX[opts.accent],
  });
  widgetMat.transparent = true;
  const widgetGroup = new Group();
  widgetGroup.position.set(-0.98, 0.02, 0.08);
  widgetGroup.add(new Mesh(widgetGeo, widgetMat));
  scene.add(widgetGroup);

  // Element B: 3D Sticky Note
  const noteGeo = createRoundedSlabGeometry(1.95, 1.12, 0.12, 0.06, 0.022, 0.024);
  const noteMat = createProceduralMat(activeTheme === "dark" ? "#3b3420" : "#faf0cf", {
    roughness: 0.52,
    clearcoat: 0.18,
    sheen: 0.12,
  });
  const noteGroup = new Group();
  noteGroup.position.set(1.84, -0.26, 0.22);
  noteGroup.add(new Mesh(noteGeo, noteMat));
  scene.add(noteGroup);

  // Element C: 3D Focus Timer Torus + Progress Arc
  const timerGroup = new Group();
  timerGroup.position.set(1.84, 0.68, 0.15);
  const baseRingGeo = new TorusGeometry(0.46, 0.042, 16, 48);
  const baseRingMat = createProceduralMat(activeTheme === "dark" ? "#2d333b" : "#dfe5e8", {
    roughness: 0.38,
    clearcoat: 0.3,
  });
  timerGroup.add(new Mesh(baseRingGeo, baseRingMat));

  // Progress arc (rotated so 0 starts at 12 o'clock)
  // Tube indices follow the path, so revealing a prefix sweeps clockwise without rebuilding geometry.
  const segments = 144;
  const sides = 12;
  const path = new CatmullRomCurve3(
    Array.from({ length: 65 }, (_, i) => {
      const angle = (i / 64) * Math.PI * 1.45;
      return new Vector3(Math.sin(angle), Math.cos(angle), 0).multiplyScalar(0.46);
    }),
  );
  const arcGeo = new TubeGeometry(path, segments, 0.049, sides, false);
  const arcMat = createProceduralMat(ACCENT_HEX[opts.accent], {
    roughness: 0.24,
    clearcoat: 0.78,
    sheen: 0.25,
    sheenColor: "#ffffff",
  });
  const arcMesh = new Mesh(arcGeo, arcMat);
  arcMesh.position.z = 0.008;
  timerGroup.add(arcMesh);
  scene.add(timerGroup);

  // Element D: Miniature 3D Dewdrop Logo (reusing Polish #01 geometry)
  const miniLogoGeo = createMiniDewdropGeometry(0.017);
  const miniLogoMat = createProceduralMat(activeTheme === "dark" ? "#447C6B" : "#366758", {
    roughness: 0.24,
    metalness: 0.05,
    clearcoat: 0.82,
    clearcoatRoughness: 0.14,
    sheen: 0.28,
    sheenColor: "#96c4b5",
  });
  const miniLogoGroup = new Group();
  miniLogoGroup.position.set(-3.02, 0.82, 0.32);
  miniLogoGroup.add(new Mesh(miniLogoGeo, miniLogoMat));
  scene.add(miniLogoGroup);

  // Soft studio ground shadow
  const sc = document.createElement("canvas");
  sc.width = 128;
  sc.height = 64;
  const sctx = sc.getContext("2d");
  if (sctx) {
    const g = sctx.createRadialGradient(64, 32, 8, 64, 32, 58);
    g.addColorStop(0, "rgba(15, 25, 22, 0.22)");
    g.addColorStop(1, "rgba(15, 25, 22, 0)");
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 128, 64);
  }
  const shTex = new CanvasTexture(sc);
  const shMat = new MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false });
  const shMesh = new Mesh(new PlaneGeometry(4.8, 1.0), shMat);
  shMesh.rotation.x = -Math.PI / 2;
  shMesh.position.set(0.1, -1.06, 0);
  scene.add(shMesh);

  const tmpVec = new Vector3();

  const renderAt = (t: number) => {
    // Camera introduces studio environment
    const camP = softEase(seg(t, 0, 1.25));
    camera.position.set(mix(-0.6, 0, camP), mix(0.45, 0.22, camP), mix(7.4, 6.75, camP));
    camera.lookAt(-0.24, 0.04, 0);
    camera.updateMatrixWorld();

    const idleFloat = t > 2.2 ? Math.sin(((t - 2.2) * Math.PI * 2) / 7.0) * 0.016 : 0;

    // Element A — Task Widget
    const wP = softEase(seg(t, 0.06, 0.86));
    widgetGroup.position.x = mix(-1.65, -0.98, wP);
    widgetGroup.position.y = mix(-0.35, 0.02, wP) + idleFloat;
    widgetGroup.rotation.y = mix(0.6, 0.05, wP);
    widgetGroup.rotation.x = mix(0.12, 0.02, wP);
    widgetGroup.scale.setScalar(mix(0.72, 1, wP));
    widgetGroup.visible = wP > 0;
    widgetMat.opacity = Math.min(1, wP * 2);

    // Element B — Sticky Note
    const nP = springEase(seg(t, 0.42, 1.32));
    noteGroup.position.y = mix(-0.85, -0.53, nP) + idleFloat * 1.15;
    noteGroup.position.x = mix(2.82, 1.84, nP);
    noteGroup.rotation.set(mix(0.28, 0.04, nP), mix(-0.48, -0.06, nP), mix(-0.36, -0.07, nP));
    noteGroup.scale.setScalar(mix(0, 1, nP));

    // Element C — Focus Timer Ring
    const tP = softEase(seg(t, 0.77, 1.38));
    timerGroup.position.y = mix(0.84, 0.76, tP) - idleFloat * 0.8;
    timerGroup.scale.setScalar(mix(0, 1, tP));
    const sweep = seg(t, 1.02, 1.98);
    const progress = sweep * sweep * (3 - 2 * sweep);
    arcGeo.setDrawRange(0, Math.round(segments * progress) * sides * 6);

    // Element D — Miniature 3D Dewdrop Logo
    const lP = springEase(seg(t, 1.28, 2.25));
    miniLogoGroup.position.y = mix(0.88, 0.56, lP) + idleFloat * 1.3;
    miniLogoGroup.rotation.y =
      mix(-Math.PI * 1.45, 0.22, softEase(seg(t, 1.28, 2.48))) +
      Math.sin((t * Math.PI * 2) / 14) * 0.08;
    miniLogoGroup.scale.setScalar(mix(0, 0.68, lP));

    shMat.opacity = wP * (activeTheme === "dark" ? 0.45 : 0.68);

    widgetMat.emissive.copy(widgetMat.color).multiplyScalar(activeTheme === "light" ? 0.32 : 0);
    noteMat.emissive.copy(noteMat.color).multiplyScalar(activeTheme === "light" ? 0.25 : 0);
    // Sync crisp live DOM overlays
    if (opts.widgetOverlayEl) {
      tmpVec.set(0, 0, 0.09);
      widgetGroup.localToWorld(tmpVec);
      const p = projectWorldToStage(tmpVec, camera, stageW, stageH);
      opts.widgetOverlayEl.style.opacity = wP.toFixed(3);
      opts.widgetOverlayEl.style.transform = `translate3d(${(p.x - stageW / 2).toFixed(1)}px, ${(p.y - stageH / 2).toFixed(1)}px, 0) scale(${widgetGroup.scale.x.toFixed(3)})`;
    }

    if (opts.noteOverlayEl) {
      tmpVec.set(0, 0, 0.06);
      noteGroup.localToWorld(tmpVec);
      const p = projectWorldToStage(tmpVec, camera, stageW, stageH);
      const rotZDeg = (noteGroup.rotation.z * 180) / Math.PI;
      opts.noteOverlayEl.style.opacity = nP.toFixed(3);
      opts.noteOverlayEl.style.transform = `translate3d(${(p.x - stageW / 2).toFixed(1)}px, ${(p.y - stageH / 2).toFixed(1)}px, 0) rotate(${rotZDeg.toFixed(2)}deg) scale(${noteGroup.scale.x.toFixed(3)})`;
    }

    if (opts.timerOverlayEl) {
      tmpVec.set(0, 0, 0.06);
      timerGroup.localToWorld(tmpVec);
      const p = projectWorldToStage(tmpVec, camera, stageW, stageH);
      opts.timerOverlayEl.style.opacity = tP.toFixed(3);
      opts.timerOverlayEl.style.transform = `translate3d(${(p.x - stageW / 2).toFixed(1)}px, ${(p.y - stageH / 2).toFixed(1)}px, 0) scale(${timerGroup.scale.x.toFixed(3)})`;
    }

    renderer.render(scene, camera);
  };

  return {
    setTheme(nextTheme: StudioTheme) {
      if (nextTheme === activeTheme) return;
      activeTheme = nextTheme;
      widgetMat.color.set(PRESET_SLAB_HEX[opts.preset][nextTheme]);
      noteMat.color.set(nextTheme === "dark" ? "#3b3420" : "#faf0cf");
      baseRingMat.color.set(nextTheme === "dark" ? "#2d333b" : "#dfe5e8");
      miniLogoMat.color.set(nextTheme === "dark" ? "#447C6B" : "#366758");
      applyStudioLightingTheme(lights, nextTheme);
      const nextEnv = createStudioEnvironment(renderer, nextTheme);
      scene.environment = nextEnv;
      envTex.dispose();
      envTex = nextEnv;
    },
    renderAt,
    resize(w: number, h: number) {
      stageW = w;
      stageH = h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    },
    dispose() {
      widgetGeo.dispose();
      widgetMat.dispose();
      noteGeo.dispose();
      noteMat.dispose();
      baseRingGeo.dispose();
      baseRingMat.dispose();
      arcGeo.dispose();
      arcMat.dispose();
      miniLogoGeo.dispose();
      miniLogoMat.dispose();
      shMesh.geometry.dispose();
      shTex.dispose();
      shMat.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
