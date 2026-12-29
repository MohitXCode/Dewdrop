import {
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  type MeshPhysicalMaterial,
  type WebGLRenderer,
} from "three";
import type { AccentColor, ThemePreset } from "@/types/preferences";
import {
  applyStudioLightingTheme,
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

export interface PersonalizationSceneOptions {
  theme: StudioTheme;
  accent: AccentColor;
  preset: ThemePreset;
  onSelectAccent?: (accent: AccentColor) => void;
  overlayEl?: HTMLElement | null;
}

export interface PersonalizationSceneController extends ProceduralSceneController {
  setAccent: (accent: AccentColor) => void;
  setPreset: (preset: ThemePreset) => void;
  handlePointerClick: (clientX: number, clientY: number) => void;
}

const ACCENT_ORDER: AccentColor[] = ["sage", "sky", "sand", "slate"];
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

function createShadowPlane(w: number, h: number): { mesh: Mesh; mat: MeshBasicMaterial } {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 32, 4, 64, 32, 58);
    g.addColorStop(0, "rgba(15, 25, 22, 0.24)");
    g.addColorStop(0.55, "rgba(15, 25, 22, 0.08)");
    g.addColorStop(1, "rgba(15, 25, 22, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 64);
  }
  const mat = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  // Store alpha mask via alphaMap-like canvas texture
  const geo = new PlaneGeometry(w, h);
  const mesh = new Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  // Use vertex alpha or CanvasTexture
  import("three").then(({ CanvasTexture }) => {
    const tex = new CanvasTexture(c);
    mat.map = tex;
    mat.needsUpdate = true;
  });
  return { mesh, mat };
}

export function mountPersonalizationScene(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  opts: PersonalizationSceneOptions,
): PersonalizationSceneController {
  const renderer: WebGLRenderer = createStudioRenderer(canvas, width, height);
  let stageW = width;
  let stageH = height;
  let activeTheme: StudioTheme = opts.theme;
  let activeAccent: AccentColor = opts.accent;
  let activePreset: ThemePreset = opts.preset;

  const scene = new Scene();
  let envTex = createStudioEnvironment(renderer, activeTheme);
  scene.environment = envTex;
  const lights = createStudioLights(scene, activeTheme);

  const camera = new PerspectiveCamera(28, width / Math.max(1, height), 0.1, 40);
  camera.position.set(0, 0.35, 6.9);
  camera.lookAt(0, -0.08, 0);

  // 1. 3D Widget Body
  const widgetGeo = createRoundedSlabGeometry(2.65, 2.02, 0.16, 0.14, 0.036, 0.038);
  const targetSlabColor = new Color(PRESET_SLAB_HEX[activePreset][activeTheme]);
  const widgetMat: MeshPhysicalMaterial = createProceduralMat(
    PRESET_SLAB_HEX[activePreset][activeTheme],
    {
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
      sheen: 0.18,
      sheenColor: ACCENT_HEX[activeAccent],
      envMapIntensity: activeTheme === "dark" ? 0.55 : 0.65,
    },
  );
  const widgetMesh = new Mesh(widgetGeo, widgetMat);
  const widgetGroup = new Group();
  widgetGroup.position.set(0, 0.22, 0);
  widgetGroup.add(widgetMesh);
  scene.add(widgetGroup);

  const widgetShadow = createShadowPlane(2.7, 0.9);
  widgetShadow.mesh.position.set(0, -0.96, -0.05);
  scene.add(widgetShadow.mesh);

  // 2. 4 Ceramic Color Swatch Tokens
  const tokenGeo = createRoundedSlabGeometry(0.42, 0.42, 0.2, 0.1, 0.035, 0.035);
  const tokenMeshes: Record<AccentColor, Mesh> = {} as Record<AccentColor, Mesh>;
  const tokenShadows: Record<AccentColor, { mesh: Mesh; mat: MeshBasicMaterial }> = {} as Record<
    AccentColor,
    { mesh: Mesh; mat: MeshBasicMaterial }
  >;
  const tokenLift: Record<AccentColor, number> = {
    sage: activeAccent === "sage" ? 1 : 0,
    sky: activeAccent === "sky" ? 1 : 0,
    sand: activeAccent === "sand" ? 1 : 0,
    slate: activeAccent === "slate" ? 1 : 0,
  };

  ACCENT_ORDER.forEach((acc, idx) => {
    const mat = createProceduralMat(ACCENT_HEX[acc], {
      roughness: 0.24,
      metalness: 0.03,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      sheen: 0.24,
      sheenColor: "#ffffff",
      envMapIntensity: 0.72,
    });
    const mesh = new Mesh(tokenGeo, mat);
    mesh.userData.accent = acc;
    const xPos = (idx - 1.5) * 0.64;
    const zPos = 0.42 - Math.abs(idx - 1.5) * 0.05;
    mesh.position.set(xPos, -1.26, zPos);
    mesh.rotation.x = -0.35;
    scene.add(mesh);
    tokenMeshes[acc] = mesh;

    const sh = createShadowPlane(0.55, 0.32);
    sh.mesh.position.set(xPos, -1.48, zPos);
    scene.add(sh.mesh);
    tokenShadows[acc] = sh;
  });

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const centerWorld = new Vector3();

  const updateTargetColors = () => {
    targetSlabColor.set(PRESET_SLAB_HEX[activePreset][activeTheme]);
    widgetMat.sheenColor.set(ACCENT_HEX[activeAccent]);
    widgetMat.envMapIntensity = activeTheme === "dark" ? 0.55 : 0.65;
  };

  let lastT = 0;
  let selectionTime = -1;

  const renderAt = (t: number) => {
    const dt = Math.min(0.05, Math.max(0.001, t - lastT));
    lastT = t;

    // Smoothly interpolate slab material color on theme/preset change
    widgetMat.color.lerp(targetSlabColor, Math.min(1, dt * 8));

    // The swatch lifts first, then its tint travels onto the ceramic surface.
    const pulse = Math.sin(Math.PI * seg(t - selectionTime, 0, 0.56));
    const direction = (ACCENT_ORDER.indexOf(activeAccent) - 1.5) / 1.5;
    widgetMat.emissive.copy(widgetMat.color).multiplyScalar(activeTheme === "light" ? 0.24 : 0);
    widgetMat.emissive.lerp(widgetMat.sheenColor, pulse * 0.2);

    const enterP = softEase(seg(t, 0, 0.64));
    const floatY = t > 0.35 ? Math.sin(((t - 0.35) * Math.PI * 2) / 6.0) * 0.032 : 0;

    widgetGroup.position.y = mix(-0.12, 0.22, enterP) + floatY;
    widgetGroup.rotation.y =
      mix(-0.42, -0.06, enterP) +
      direction * pulse * 0.12 +
      Math.sin((t * Math.PI * 2) / 14) * 0.018;
    widgetGroup.rotation.x = mix(0.14, 0.03, enterP);
    widgetGroup.scale.setScalar(mix(0.78, 1.0, enterP) + pulse * 0.015);

    widgetShadow.mat.opacity = enterP * (activeTheme === "dark" ? 0.55 : 0.72) * (1 - floatY * 2.5);
    widgetShadow.mesh.scale.setScalar(1 - floatY * 1.4);

    // Ceramic tokens rise and settle
    ACCENT_ORDER.forEach((acc, idx) => {
      const token = tokenMeshes[acc];
      const sh = tokenShadows[acc];
      const targetLift = acc === activeAccent ? 1 : 0;
      tokenLift[acc] = mix(tokenLift[acc], targetLift, 1 - Math.exp(-dt * 14));
      const lift = tokenLift[acc];

      const tokenP = springEase(seg(t, 0.36 + idx * 0.09, 1.05 + idx * 0.09));
      const baseY = mix(-1.42, -1.26, tokenP);
      token.position.y = baseY + lift * 0.13;
      token.rotation.x = mix(-1.45, -0.32 + lift * 0.14, tokenP);
      token.rotation.y = (1 - tokenP) * 0.55 + (targetLift ? pulse * 0.38 : 0);
      token.scale.setScalar(tokenP * (1 + lift * 0.12));

      sh.mat.opacity = tokenP * (0.75 - lift * 0.24);
      sh.mesh.scale.setScalar(mix(0.6, 1 - lift * 0.15, tokenP));
    });

    // Synchronize crisp DOM overlay to the 3D widget front face
    if (opts.overlayEl) {
      centerWorld.set(0, 0, 0.11);
      widgetGroup.localToWorld(centerWorld);
      const projected = projectWorldToStage(centerWorld, camera, stageW, stageH);
      const dx = projected.x - stageW / 2;
      const dy = projected.y - stageH / 2;
      const rotYDeg = (widgetGroup.rotation.y * 180) / Math.PI;
      const rotXDeg = (-widgetGroup.rotation.x * 180) / Math.PI;
      const s = widgetGroup.scale.x;
      opts.overlayEl.style.opacity = enterP.toFixed(3);
      opts.overlayEl.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) perspective(900px) rotateY(${rotYDeg.toFixed(2)}deg) rotateX(${rotXDeg.toFixed(2)}deg) scale(${s.toFixed(4)})`;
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
      updateTargetColors();
    },
    setAccent(nextAccent: AccentColor) {
      if (activeAccent !== nextAccent) selectionTime = lastT;
      activeAccent = nextAccent;
      updateTargetColors();
    },
    setPreset(nextPreset: ThemePreset) {
      activePreset = nextPreset;
      updateTargetColors();
    },
    handlePointerClick(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(Object.values(tokenMeshes), false);
      const hitAccent = hits[0]?.object?.userData?.accent as AccentColor | undefined;
      if (hitAccent) {
        opts.onSelectAccent?.(hitAccent);
      }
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
      widgetShadow.mesh.geometry.dispose();
      widgetShadow.mat.map?.dispose();
      widgetShadow.mat.dispose();
      tokenGeo.dispose();
      ACCENT_ORDER.forEach((acc) => {
        (tokenMeshes[acc].material as MeshPhysicalMaterial).dispose();
        tokenShadows[acc].mesh.geometry.dispose();
        tokenShadows[acc].mat.map?.dispose();
        tokenShadows[acc].mat.dispose();
      });
      envTex.dispose();
      renderer.dispose();
    },
  };
}
