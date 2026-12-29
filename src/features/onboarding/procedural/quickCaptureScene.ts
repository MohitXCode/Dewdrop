import {
  CanvasTexture,
  Color,
  CylinderGeometry,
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
  ioEase,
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
  stemMesh: Mesh;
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

  const scene = new Scene();
  let envTex = createStudioEnvironment(renderer, activeTheme);
  scene.environment = envTex;
  const lights = createStudioLights(scene, activeTheme);

  const camera = new PerspectiveCamera(27, width / Math.max(1, height), 0.1, 40);
  camera.position.set(0, 1.35, 5.5);
  camera.lookAt(0, 0.05, 0);

  const keyboardGroup = new Group();
  keyboardGroup.position.set(0, -0.45, 0.25);
  scene.add(keyboardGroup);

  const stemGeo = new CylinderGeometry(0.11, 0.13, 0.14, 16);
  const stemMat = createProceduralMat("#2f353d", {
    roughness: 0.55,
    metalness: 0.1,
    clearcoat: 0.15,
  });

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

      const capGeo = createKeycapGeometry(kw, 0.68, 0.34);
      const baseHex = activeTheme === "dark" ? "#262b33" : "#f1f4f6";
      const pressHex = activeTheme === "dark" ? "#364642" : "#dfece7";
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
      const stemMesh = new Mesh(stemGeo, stemMat);
      stemMesh.position.y = -0.05;
      group.add(stemMesh, capMesh);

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
      shadowMesh.position.set(0, -0.11, 0);
      group.add(shadowMesh);

      keyboardGroup.add(group);
      keyItems.push({
        label,
        group,
        capMesh,
        stemMesh,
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
  const panelGeo = createRoundedSlabGeometry(2.7, 1.05, 0.14, 0.08, 0.025, 0.028);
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
    opts.onTimelineUpdate?.(t);

    // 0.50-0.95s: Camera settles into 3/4 perspective
    const camP = ioEase(seg(t, 0.5, 0.95));
    camera.position.set(mix(-0.35, 0, camP), mix(1.55, 1.28, camP), mix(5.8, 5.35, camP));
    camera.lookAt(0, 0.06, 0);

    // Keycap stagger + sequential depression
    const count = keyItems.length;
    keyItems.forEach((k, idx) => {
      const riseP = springEase(seg(t, idx * 0.09, 0.42 + idx * 0.09));
      const baseY = mix(-0.48, 0, riseP);

      // Modifiers depress sequentially in 0.95-1.55s; final key in 1.55-1.85s
      let press = 0;
      if (isEnabled) {
        const isLast = idx === count - 1;
        const pressStart = isLast ? 1.55 : 0.95 + idx * 0.22;
        const holdEnd = 2.05;
        if (t >= pressStart && t <= holdEnd + 0.35) {
          const downP = softEase(seg(t, pressStart, pressStart + 0.14));
          const upP = softEase(seg(t, holdEnd, holdEnd + 0.28));
          press = downP * (1 - upP);
        }
      }

      const travel = press * 0.115;
      k.group.position.y = baseY;
      k.capMesh.position.y = -travel;
      k.capMat.color.copy(k.baseColor).lerp(k.pressColor, press);
      k.shadowMat.opacity = riseP * (0.68 + press * 0.25);
      k.shadowMesh.scale.setScalar(1 - press * 0.12);

      // Project crisp HTML key legend onto keycap top concave center
      const labelEl = opts.keyLabelRefs?.[idx];
      if (labelEl) {
        tmpVec.set(0, 0.34 - travel, 0);
        k.group.localToWorld(tmpVec);
        const pos = projectWorldToStage(tmpVec, camera, stageW, stageH);
        const dx = pos.x - stageW / 2;
        const dy = pos.y - stageH / 2;
        labelEl.style.opacity = riseP.toFixed(3);
        labelEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${mix(0.85, 1, riseP).toFixed(3)})`;
      }
    });

    // 1.85-2.50s: Panel rises above keyboard; 4.30-5.00s: retracts gracefully
    const panelIn = springEase(seg(t, 1.85, 2.45));
    const panelOut = softEase(seg(t, 4.3, 4.95));
    const panelVis = isEnabled ? panelIn * (1 - panelOut * 0.92) : 0;

    panelGroup.visible = panelVis > 0.01;
    panelGroup.position.y = mix(0.18, 0.62, panelIn) - panelOut * 0.14;
    panelGroup.scale.setScalar(mix(0.84, 1, panelIn) * mix(1, 0.92, panelOut));
    panelGroup.rotation.x = mix(0.22, 0.04, panelIn);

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
      activeTheme = nextTheme;
      applyStudioLightingTheme(lights, nextTheme);
      const nextEnv = createStudioEnvironment(renderer, nextTheme);
      scene.environment = nextEnv;
      envTex.dispose();
      envTex = nextEnv;
      const baseHex = nextTheme === "dark" ? "#262b33" : "#f1f4f6";
      const pressHex = nextTheme === "dark" ? "#364642" : "#dfece7";
      for (const k of keyItems) {
        k.baseColor.set(baseHex);
        k.pressColor.set(pressHex);
        k.capMat.envMapIntensity = nextTheme === "dark" ? 0.55 : 0.68;
      }
      updatePanelColors();
    },
    replay() {
      timeOffset = lastRawT;
    },
    setModeAndKeys(mode: CaptureDemoMode, keys: string[], enabled: boolean) {
      activeMode = mode;
      isEnabled = enabled;
      updatePanelColors();
      buildKeys(keys);
      timeOffset = lastRawT;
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
      clearKeys();
      stemGeo.dispose();
      stemMat.dispose();
      panelGeo.dispose();
      panelMat.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
