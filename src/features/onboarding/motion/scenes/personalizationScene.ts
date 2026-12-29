import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import type { AccentColor, ThemePreset } from "@/types/preferences";
import { createRoundedSlabGeometry } from "../geometry/widgetGeometry";
import { createCeramicSlabMaterial, resolveOnboardingPalette } from "../materialLibrary";
import { mix, seg, softEase, springEase, stepSpring, type SpringState } from "../motionTokens";
import type { OnboardingSceneFactory, OnboardingSceneHandle } from "../sceneController";
import type { StudioTheme } from "../studioLighting";

export interface PersonalizationSceneHandle extends OnboardingSceneHandle {
  setSelection: (accent: AccentColor, preset: ThemePreset, theme: StudioTheme) => void;
}

const SWATCH_DEFS: { id: AccentColor; hex: string }[] = [
  { id: "sage", hex: "#467a6b" },
  { id: "sky", hex: "#4b7f9e" },
  { id: "sand", hex: "#8c704b" },
  { id: "slate", hex: "#596370" },
];

function createShadowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 48;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 24, 6, 64, 24, 60);
    g.addColorStop(0, "rgba(18, 28, 24, 0.28)");
    g.addColorStop(0.55, "rgba(18, 28, 24, 0.1)");
    g.addColorStop(1, "rgba(18, 28, 24, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 48);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function drawWidgetFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StudioTheme,
  accent: AccentColor,
  preset: ThemePreset,
) {
  const pal = resolveOnboardingPalette(theme, accent, preset);
  ctx.clearRect(0, 0, w, h);

  // Card surface
  ctx.fillStyle = pal.surfaceHex;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 30);
  ctx.fill();
  ctx.strokeStyle = pal.borderHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Header
  ctx.fillStyle = pal.textHex;
  ctx.font = '600 24px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Inbox", 28, 40);

  // Count pill
  ctx.fillStyle = pal.accentSoftHex;
  ctx.beginPath();
  ctx.roundRect(w - 72, 24, 44, 30, 15);
  ctx.fill();
  ctx.fillStyle = pal.accentHex;
  ctx.font = '600 17px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("2", w - 50, 40);

  // Rows
  const rows = [
    { title: "Prepare weekly notes", meta: "Today · #work", priority: pal.accentHex, done: false },
    { title: "Review design draft", meta: "High · 2:00 PM", priority: "#d96b5c", done: false },
    { title: "Morning check-in", meta: "Completed", priority: pal.accentHex, done: true },
  ];

  rows.forEach((row, i) => {
    const ry = 76 + i * 98;
    ctx.fillStyle = pal.rowHex;
    ctx.beginPath();
    ctx.roundRect(22, ry, w - 44, 84, 16);
    ctx.fill();

    // Circular checkbox
    ctx.beginPath();
    ctx.arc(48, ry + 30, 11, 0, Math.PI * 2);
    if (row.done) {
      ctx.fillStyle = pal.accentHex;
      ctx.fill();
      ctx.strokeStyle = pal.accentContrastHex;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(43, ry + 30);
      ctx.lineTo(47, ry + 34);
      ctx.lineTo(54, ry + 26);
      ctx.stroke();
    } else {
      ctx.strokeStyle = pal.accentHex;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    ctx.save();
    if (row.done) ctx.globalAlpha = 0.55;
    ctx.fillStyle = pal.textHex;
    ctx.font = '500 19px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(row.title, 72, ry + 30);

    // Small priority dot + meta
    ctx.fillStyle = row.priority;
    ctx.beginPath();
    ctx.arc(76, ry + 58, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.mutedHex;
    ctx.font = '400 15px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
    ctx.fillText(row.meta, 88, ry + 59);
    ctx.restore();
  });
}

export function createPersonalizationSceneFactory(
  initialAccent: AccentColor,
  initialPreset: ThemePreset,
): OnboardingSceneFactory {
  return ({ scene, camera, theme }) => {
    camera.position.set(0, 0.05, 8.2);
    camera.lookAt(0, -0.25, 0);

    let activeAccent: AccentColor = initialAccent;
    let activePreset: ThemePreset = initialPreset;
    let activeTheme: StudioTheme = theme;

    const root = new Group();
    scene.add(root);

    // Miniature 3D Widget
    const widgetGroup = new Group();
    widgetGroup.position.set(0, 0.22, 0);
    root.add(widgetGroup);

    const pal = resolveOnboardingPalette(activeTheme, activeAccent, activePreset);
    const slabGeo = createRoundedSlabGeometry(2.15, 2.58, 0.16, 0.08, 0.022);
    const slabMat = createCeramicSlabMaterial(pal.surfaceHex, pal.isDarkSurface);
    slabMat.transparent = true;
    const slabMesh = new Mesh(slabGeo, slabMat);
    widgetGroup.add(slabMesh);

    const faceCanvas = document.createElement("canvas");
    faceCanvas.width = 360;
    faceCanvas.height = 432;
    const faceCtx = faceCanvas.getContext("2d");
    if (faceCtx) drawWidgetFace(faceCtx, 360, 432, activeTheme, activeAccent, activePreset);
    const faceTex = new CanvasTexture(faceCanvas);
    faceTex.colorSpace = SRGBColorSpace;
    faceTex.minFilter = LinearMipmapLinearFilter;
    faceTex.magFilter = LinearFilter;

    const faceGeo = new PlaneGeometry(2.11, 2.54);
    const faceMat = new MeshBasicMaterial({
      map: faceTex,
      transparent: true,
      toneMapped: false,
    });
    const faceMesh = new Mesh(faceGeo, faceMat);
    faceMesh.position.z = 0.064;
    widgetGroup.add(faceMesh);

    // Soft elliptical shadow
    const shadowGeo = new PlaneGeometry(2.1, 0.48);
    const shadowTex = createShadowTexture();
    const shadowMat = new MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new Mesh(shadowGeo, shadowMat);
    shadowMesh.position.set(0, -1.25, -0.15);
    root.add(shadowMesh);

    // 4 Physical color swatches
    const swatchGeo = new CylinderGeometry(0.14, 0.14, 0.06, 28);
    swatchGeo.rotateX(Math.PI / 2);
    const swatchGroup = new Group();
    swatchGroup.position.set(0, -1.38, 0.25);
    root.add(swatchGroup);

    const swatchEntries = SWATCH_DEFS.map((def, idx) => {
      const mat = new MeshPhysicalMaterial({
        color: new Color(def.hex),
        roughness: 0.26,
        metalness: 0.04,
        clearcoat: 0.72,
        clearcoatRoughness: 0.16,
        transparent: true,
      });
      const mesh = new Mesh(swatchGeo, mat);
      const x = (idx - 1.5) * 0.42;
      mesh.position.set(x, 0, 0);
      swatchGroup.add(mesh);
      const liftSpring: SpringState = { x: def.id === activeAccent ? 1 : 0, v: 0 };
      return { id: def.id, mesh, mat, liftSpring };
    });

    const targetSlabColor = new Color(pal.surfaceHex);
    let lastInteractionTime = 0;

    const refreshPalette = (
      nextAccent: AccentColor,
      nextPreset: ThemePreset,
      nextTheme: StudioTheme,
    ) => {
      activeAccent = nextAccent;
      activePreset = nextPreset;
      activeTheme = nextTheme;
      const nextPal = resolveOnboardingPalette(activeTheme, activeAccent, activePreset);
      targetSlabColor.set(nextPal.surfaceHex);
      if (faceCtx) {
        drawWidgetFace(faceCtx, 360, 432, activeTheme, activeAccent, activePreset);
        faceTex.needsUpdate = true;
      }
      lastInteractionTime = performance.now();
    };

    const handle: PersonalizationSceneHandle = {
      scene,
      camera,
      setTheme(nextTheme: StudioTheme) {
        refreshPalette(activeAccent, activePreset, nextTheme);
      },
      setSelection(nextAccent: AccentColor, nextPreset: ThemePreset, nextTheme: StudioTheme) {
        refreshPalette(nextAccent, nextPreset, nextTheme);
      },
      isIdle(tSeconds: number) {
        return tSeconds > 1.8 && performance.now() - lastInteractionTime > 800;
      },
      renderAt(t: number, dt: number) {
        // 0.00-0.35s emerge; 0.35-0.85s rotate toward viewer; 0.85-1.30s swatches stagger
        const pEmerge = softEase(seg(t, 0, 0.35));
        const pRotate = springEase(seg(t, 0.35, 0.85));
        const floatWave = Math.sin((2 * Math.PI * t) / 5.6);

        const scale = mix(0.86, 1.0, pEmerge);
        widgetGroup.scale.setScalar(scale);
        widgetGroup.position.y = 0.22 + (t > 1.0 ? floatWave * 0.042 : mix(-0.1, 0, pEmerge));
        widgetGroup.rotation.y =
          mix(-0.46, -0.14, pRotate) + (t > 1.3 ? Math.sin((2 * Math.PI * t) / 14) * 0.05 : 0);
        widgetGroup.rotation.x = mix(0.14, 0.04, pRotate);

        slabMat.opacity = pEmerge;
        faceMat.opacity = softEase(seg(t, 0.12, 0.48));
        slabMat.color.lerp(targetSlabColor, Math.min(1, dt * 8));

        shadowMat.opacity = pEmerge * (0.85 - floatWave * 0.12);
        shadowMesh.scale.setScalar(1 - floatWave * 0.04);

        swatchEntries.forEach((sw, idx) => {
          const pSwatch = springEase(seg(t, 0.85 + idx * 0.09, 1.15 + idx * 0.09));
          const lift = stepSpring(sw.liftSpring, sw.id === activeAccent ? 1 : 0, 320, 22, dt);
          sw.mat.opacity = pSwatch;
          sw.mesh.scale.setScalar(Math.max(0.001, pSwatch * (1 + lift * 0.14)));
          sw.mesh.position.y = mix(-0.12, 0, pSwatch) + lift * 0.075;
          sw.mesh.position.z = lift * 0.08;
        });
      },
      dispose() {
        slabGeo.dispose();
        slabMat.dispose();
        faceGeo.dispose();
        faceMat.dispose();
        faceTex.dispose();
        shadowGeo.dispose();
        shadowMat.dispose();
        shadowTex.dispose();
        swatchGeo.dispose();
        swatchEntries.forEach((sw) => sw.mat.dispose());
      },
    };

    return handle;
  };
}
