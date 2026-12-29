import {
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  type MeshPhysicalMaterial,
  type WebGLRenderer,
} from "three";
import {
  applyStudioLightingTheme,
  createKeycapGeometry,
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

export type CaptureDemoMode = "task" | "note";

export interface QuickCaptureSceneOptions {
  theme: StudioTheme;
  keys: string[];
  mode: CaptureDemoMode;
  enabled: boolean;
  keyLabelRefs?: (HTMLElement | null)[];
  panelEl?: HTMLElement | null;
  onTimelineUpdate?: (t: number) => void;
}

export interface QuickCaptureSceneController extends ProceduralSceneController {
  replay: () => void;
  setModeAndKeys: (mode: CaptureDemoMode, keys: string[], enabled: boolean) => void;
}

interface KeyItem {
  label: string;
  group: Group;
  capMesh: Mesh;

  capMat: MeshPhysicalMaterial;
  shadowMesh: Mesh;
  shadowMat: MeshBasicMaterial;
  shadowTex: CanvasTexture;
  baseColor: Color;
  pressColor: Color;
  width: number;
}

function getKeyWidth(label: string): number {
  const len = label.length;
  if (len <= 1) return 0.68;
  if (len <= 3) return 0.88;
  if (len <= 5) return 1.06;
  return 1.24;
}

export function mountQuickCaptureScene(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  opts: QuickCaptureSceneOptions,
): QuickCaptureSceneController {
  const renderer: WebGLRenderer = createStudioRenderer(canvas, width, height);
  let stageW = width;
  let stageH = height;
  let activeTheme: StudioTheme = opts.theme;
  let activeMode: CaptureDemoMode = opts.mode;
  let isEnabled = opts.enabled;
  let timeOffset = 0;
  let lastRawT = 0;
  let settled = false;

  const scene = new Scene();
  let envTex = createStudioEnvironment(renderer, activeTheme);
  scene.environment = envTex;
  const lights = createStudioLights(scene, activeTheme);

  const camera = new PerspectiveCamera(27, width / Math.max(1, height), 0.1, 40);
  camera.position.set(0, 1.35, 5.5);
  camera.lookAt(0, 0.05, 0);

  const keyboardGroup = new Group();
  keyboardGroup.position.set(0, -0.57, 0.25);
  scene.add(keyboardGroup);

  let keyItems: KeyItem[] = [];

  const clearKeys = () => {
    for (const k of keyItems) {
      keyboardGroup.remove(k.group);
      k.capMesh.geometry.dispose();
      k.capMat.dispose();
      k.shadowMesh.geometry.dispose();
      k.shadowTex.dispose();
      k.shadowMat.dispose();
    }
    keyItems = [];
  };

  const buildKeys = (labels: string[]) => {
    clearKeys();
    const safeLabels = labels.length > 0 ? labels.slice(0, 4) : ["Ctrl", "Shift", "A"];
    const gap = 0.14;
    const widths = safeLabels.map(getKeyWidth);
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, safeLabels.length - 1);
    let cursorX = -totalW / 2;

    safeLabels.forEach((label, idx) => {
      const kw = widths[idx] ?? 0.88;
      const xCenter = cursorX + kw / 2;
      cursorX += kw + gap;

      const group = new Group();
      group.position.set(xCenter, 0, 0);

      const capGeo = createKeycapGeometry(kw, 0.78, 0.28);
      const baseHex = activeTheme === "dark" ? "#262b33" : "#f1f4f6";
      const pressHex = activeTheme === "dark" ? "#275e54" : "#7fc2ac";
      const capMat = createProceduralMat(baseHex, {
        roughness: 0.34,
        metalness: 0.02,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
        sheen: 0.2,
        sheenColor: "#92c5b4",
        envMapIntensity: activeTheme === "dark" ? 0.55 : 0.68,
      });

      const capMesh = new Mesh(capGeo, capMat);
      group.add(capMesh);
      // Contact shadow beneath each keycap
      const sc = document.createElement("canvas");
      sc.width = 64;
      sc.height = 64;
      const sctx = sc.getContext("2d");
      if (sctx) {
        const g = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
        g.addColorStop(0, "rgba(10, 18, 16, 0.34)");
        g.addColorStop(1, "rgba(10, 18, 16, 0)");
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, 64, 64);
      }
      const shadowTex = new CanvasTexture(sc);
      const shadowMat = new MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      });
      const shadowMesh = new Mesh(new PlaneGeometry(kw * 1.18, 0.86), shadowMat);
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.set(0, -0.09, 0);
      group.add(shadowMesh);

      keyboardGroup.add(group);
      keyItems.push({
        label,
        group,
        capMesh,

        capMat,
        shadowMesh,
        shadowMat,
        shadowTex,
        baseColor: new Color(baseHex),
        pressColor: new Color(pressHex),
        width: kw,
      });
    });
  };

  buildKeys(opts.keys);

  // Floating 3D Miniature Capture Panel above keyboard
  const panelGeo = createRoundedSlabGeometry(3.48, 1.22, 0.14, 0.08, 0.025, 0.028);
  const panelMat = createProceduralMat(
    activeMode === "note" ? "#f8eed0" : activeTheme === "dark" ? "#20252c" : "#f7fafb",
    {
      roughness: 0.32,
      metalness: 0.02,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.62,
    },
  );
  panelMat.transparent = true;
  const panelMesh = new Mesh(panelGeo, panelMat);
  const panelGroup = new Group();
  panelGroup.position.set(0, 0.58, -0.2);
  panelGroup.add(panelMesh);
  scene.add(panelGroup);

  const tmpVec = new Vector3();

  const updatePanelColors = () => {
    if (activeMode === "note") {
      panelMat.color.set(activeTheme === "dark" ? "#3b3420" : "#faf0cf");
    } else {
      panelMat.color.set(activeTheme === "dark" ? "#20252c" : "#f7fafb");
    }
  };

  const renderAt = (rawT: number) => {
    lastRawT = rawT;
    const t = Math.max(0, rawT - timeOffset);
    if (settled) return;
    settled = t >= (isEnabled ? 4.35 : 1.1);
    opts.onTimelineUpdate?.(t);

    // Camera settles into 3/4 perspective
    const camP = softEase(seg(t, 0, 1.1));
    camera.position.set(mix(-0.74, 0, camP), mix(3.65, 3.0, camP), mix(5.6, 5.1, camP));
    camera.lookAt(0, 0.06, 0);
    camera.updateMatrixWorld();

    // Keycap stagger + sequential depression
    const count = keyItems.length;
    keyItems.forEach((k, idx) => {
      const riseP = springEase(seg(t, idx * 0.095, 0.68 + idx * 0.095));
      const baseY = mix(-0.15, 0, riseP);
      k.group.scale.setScalar(riseP);
      k.group.rotation.x = (1 - riseP) * 0.48;

      // Modifiers depress sequentially in 0.95-1.55s; final key in 1.55-1.85s
      let press = 0;
      if (isEnabled) {
        const isLast = idx === count - 1;
        const pressStart = isLast ? 1.55 : 0.95 + idx * 0.22;
        const holdEnd = 1.88 + (count - idx - 1) * 0.065;
        if (t >= pressStart && t <= holdEnd + 0.42) {
          const downP = softEase(seg(t, pressStart, pressStart + 0.14));
          const upP = springEase(seg(t, holdEnd, holdEnd + 0.42));
          press = downP * (1 - upP);
        }
      }

      const travel = press * 0.125;
      k.group.position.y = baseY;
      k.capMesh.position.y = -travel;
      k.capMat.color.copy(k.baseColor).lerp(k.pressColor, Math.max(0, press));
      k.capMat.emissive.copy(k.capMat.sheenColor).multiplyScalar(Math.max(0, press) * 0.18);
      k.shadowMat.opacity = riseP * (0.68 + press * 0.25);
      k.shadowMesh.scale.setScalar(1 - press * 0.12);

      // Project crisp HTML key legend onto keycap top concave center
      const labelEl = opts.keyLabelRefs?.[idx];
      if (labelEl) {
        tmpVec.set(0, 0.26 - travel, 0);
        k.group.localToWorld(tmpVec);
        const pos = projectWorldToStage(tmpVec, camera, stageW, stageH);
        const dx = pos.x - stageW / 2;
        const dy = pos.y - stageH / 2;
        labelEl.style.opacity = riseP.toFixed(3);
        labelEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${Math.min(1, riseP).toFixed(3)})`;
      }
    });

    // Leave the completed example readable until replay or a mode change.
    const panelIn = softEase(seg(t, 1.64, 2.38));
    const panelVis = isEnabled ? panelIn : 0;
    panelGroup.visible = panelVis > 0;
    panelGroup.position.y = mix(0.24, 0.6, panelIn);
    const confirmPulse = Math.sin(Math.PI * seg(t, 3.7, 4.2));
    panelGroup.scale.setScalar(mix(0.62, 1, springEase(seg(t, 1.64, 2.42))) + confirmPulse * 0.018);
    panelMat.opacity = panelVis;
    panelMat.emissive.copy(panelMat.color).multiplyScalar(activeTheme === "light" ? 0.32 : 0);
    panelGroup.rotation.x = -Math.atan2(
      camera.position.y - panelGroup.position.y,
      camera.position.z - panelGroup.position.z,
    );

    if (opts.panelEl) {
      tmpVec.set(0, 0, 0.08);
      panelGroup.localToWorld(tmpVec);
      const pPos = projectWorldToStage(tmpVec, camera, stageW, stageH);
      const dx = pPos.x - stageW / 2;
      const dy = pPos.y - stageH / 2;
      opts.panelEl.style.opacity = panelVis.toFixed(3);
      opts.panelEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${panelGroup.scale.x.toFixed(3)})`;
    }

    renderer.render(scene, camera);
  };

  return {
    setTheme(nextTheme: StudioTheme) {
      if (nextTheme === activeTheme) return;
      settled = false;
      activeTheme = nextTheme;
      applyStudioLightingTheme(lights, nextTheme);
      const nextEnv = createStudioEnvironment(renderer, nextTheme);
      scene.environment = nextEnv;
      envTex.dispose();
      envTex = nextEnv;
      const baseHex = nextTheme === "dark" ? "#262b33" : "#f1f4f6";
      const pressHex = nextTheme === "dark" ? "#275e54" : "#7fc2ac";
      for (const k of keyItems) {
        k.baseColor.set(baseHex);
        k.pressColor.set(pressHex);
        k.capMat.envMapIntensity = nextTheme === "dark" ? 0.55 : 0.68;
      }
      updatePanelColors();
    },
    replay() {
      settled = false;
      timeOffset = lastRawT;
    },
    setModeAndKeys(mode: CaptureDemoMode, keys: string[], enabled: boolean) {
      activeMode = mode;
      isEnabled = enabled;
      updatePanelColors();
      buildKeys(keys);
      settled = false;
      timeOffset = lastRawT;
    },
    renderAt,
    resize(w: number, h: number) {
      settled = false;
      stageW = w;
      stageH = h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    },
    dispose() {
      clearKeys();

      panelGeo.dispose();
      panelMat.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
