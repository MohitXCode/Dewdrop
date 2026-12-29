import {
  CanvasTexture,
  Color,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type ExtrudeGeometry,
  type MeshPhysicalMaterial,
} from "three";
import { createDimensionalCheckmarkGeometry } from "../geometry/checkmarkGeometry";
import { createKeycapLabelTexture, createSculptedKeycapGeometry } from "../geometry/keycapGeometry";
import { createRoundedSlabGeometry } from "../geometry/widgetGeometry";
import {
  createCeramicSlabMaterial,
  createKeycapMaterial,
  createSatinSageMaterial,
} from "../materialLibrary";
import { clamp, ioEase, mix, seg, softEase, springEase } from "../motionTokens";
import type { OnboardingSceneFactory, OnboardingSceneHandle } from "../sceneController";
import type { StudioTheme } from "../studioLighting";

export interface QuickCaptureSceneConfig {
  shortcut: string;
  enabled: boolean;
  mode: "task" | "note";
}

function parseShortcutKeys(shortcut: string): string[] {
  const parts = shortcut
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.slice(0, 5) : ["Ctrl", "Shift", "A"];
}

function keycapWidthForLabel(label: string): number {
  if (label.length >= 5) return 1.18;
  if (label.length >= 3) return 0.96;
  return 0.78;
}

function drawCapturePanelFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StudioTheme,
  mode: "task" | "note",
  typedText: string,
  capturedProgress: number,
) {
  const isDark = theme === "dark";
  const isNote = mode === "note";
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = isNote ? (isDark ? "#2d281a" : "#fef9e7") : isDark ? "#1e2229" : "#ffffff";
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 24);
  ctx.fill();
  ctx.strokeStyle = isNote
    ? "rgba(180,150,70,0.35)"
    : isDark
      ? "rgba(255,255,255,0.14)"
      : "rgba(32,33,36,0.12)";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Header pill
  ctx.fillStyle = isDark ? "#92c5b4" : "#3a685b";
  ctx.font = '600 18px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(isNote ? "Quick Note" : "Quick Capture", 26, 36);

  // Input box
  ctx.fillStyle = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)";
  ctx.beginPath();
  ctx.roundRect(22, 62, w - 44, 62, 14);
  ctx.fill();

  ctx.save();
  ctx.globalAlpha = 1 - capturedProgress * 0.4;
  ctx.fillStyle = isDark ? "#f4f5f6" : "#202124";
  ctx.font = '500 22px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.fillText(typedText || "+ Add a task from anywhere…", 38, 93);
  ctx.restore();
}

export function createQuickCaptureSceneFactory(
  initialConfig: QuickCaptureSceneConfig,
): OnboardingSceneFactory {
  return ({ scene, camera, theme }) => {
    let activeTheme: StudioTheme = theme;
    const keys = parseShortcutKeys(initialConfig.shortcut);
    const enabled = initialConfig.enabled;
    const mode = initialConfig.mode;

    camera.position.set(0, 1.85, 5.5);
    camera.lookAt(0, 0.25, 0);

    const keyboardGroup = new Group();
    keyboardGroup.rotation.x = -0.72;
    keyboardGroup.position.set(0, -0.52, 0.25);
    scene.add(keyboardGroup);

    // Base tray beneath keycaps
    const widths = keys.map(keycapWidthForLabel);
    const gap = 0.14;
    const totalWidth = widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1);
    const trayScale = totalWidth > 4.4 ? 4.4 / totalWidth : 1;

    const trayGeo = createRoundedSlabGeometry(
      totalWidth * trayScale + 0.42,
      1.06,
      0.14,
      0.12,
      0.025,
    );
    const trayMat = createCeramicSlabMaterial(
      activeTheme === "dark" ? "#16191f" : "#e5e8ec",
      activeTheme === "dark",
    );
    trayMat.transparent = true;
    const trayMesh = new Mesh(trayGeo, trayMat);
    trayMesh.position.z = -0.14;
    keyboardGroup.add(trayMesh);

    // Sculpted 3D Keycaps
    interface KeycapEntry {
      group: Group;
      geo: ExtrudeGeometry;
      mat: MeshPhysicalMaterial;
      labelGeo: PlaneGeometry;
      labelMat: MeshBasicMaterial;
      labelTex: CanvasTexture;
      isLast: boolean;
      label: string;
    }

    const keycapEntries: KeycapEntry[] = [];
    let cursorX = (-totalWidth / 2) * trayScale;

    keys.forEach((label, idx) => {
      const w = (widths[idx] ?? 0.78) * trayScale;
      const h = 0.78 * trayScale;
      const isLast = idx === keys.length - 1;
      const accentHex = activeTheme === "dark" ? "#447c6b" : "#3a685b";

      const keyGroup = new Group();
      keyGroup.position.set(cursorX + w / 2, 0, 0.06);
      cursorX += w + gap * trayScale;

      const geo = createSculptedKeycapGeometry(w, h, 0.2);
      const mat = createKeycapMaterial(activeTheme === "dark", isLast && enabled, accentHex);
      mat.transparent = true;
      const mesh = new Mesh(geo, mat);
      keyGroup.add(mesh);

      const labelTex = createKeycapLabelTexture(
        label,
        activeTheme === "dark",
        isLast && enabled,
        accentHex,
      );
      const labelGeo = new PlaneGeometry(w * 0.86, h * 0.82);
      const labelMat = new MeshBasicMaterial({
        map: labelTex,
        transparent: true,
        toneMapped: false,
      });
      const labelMesh = new Mesh(labelGeo, labelMat);
      labelMesh.position.z = 0.16;
      keyGroup.add(labelMesh);

      keyboardGroup.add(keyGroup);
      keycapEntries.push({
        group: keyGroup,
        geo,
        mat,
        labelGeo,
        labelMat,
        labelTex,
        isLast,
        label,
      });
    });

    // Floating Quick Capture Panel above keyboard
    const panelGroup = new Group();
    panelGroup.position.set(0, 0.82, 0.15);
    scene.add(panelGroup);

    const panelSlabGeo = createRoundedSlabGeometry(3.4, 1.05, 0.14, 0.07, 0.02);
    const panelSlabMat = createCeramicSlabMaterial(
      activeTheme === "dark" ? "#1e2229" : "#ffffff",
      activeTheme === "dark",
    );
    panelSlabMat.transparent = true;
    const panelSlab = new Mesh(panelSlabGeo, panelSlabMat);
    panelGroup.add(panelSlab);

    const panelCanvas = document.createElement("canvas");
    panelCanvas.width = 560;
    panelCanvas.height = 172;
    const panelCtx = panelCanvas.getContext("2d");
    const panelTex = new CanvasTexture(panelCanvas);
    panelTex.colorSpace = SRGBColorSpace;
    panelTex.minFilter = LinearMipmapLinearFilter;
    panelTex.magFilter = LinearFilter;

    const panelFaceGeo = new PlaneGeometry(3.34, 1.0);
    const panelFaceMat = new MeshBasicMaterial({
      map: panelTex,
      transparent: true,
      toneMapped: false,
    });
    const panelFace = new Mesh(panelFaceGeo, panelFaceMat);
    panelFace.position.z = 0.056;
    panelGroup.add(panelFace);

    // Dimensional checkmark for capture confirmation
    const checkGeo = createDimensionalCheckmarkGeometry(0.016);
    const checkMat = createSatinSageMaterial(activeTheme);
    checkMat.transparent = true;
    const checkMesh = new Mesh(checkGeo, checkMat);
    checkMesh.position.set(1.28, -0.08, 0.1);
    panelGroup.add(checkMesh);

    let lastPanelKey = "";
    const targetTrayColor = new Color(activeTheme === "dark" ? "#16191f" : "#e5e8ec");
    const targetPanelColor = new Color(activeTheme === "dark" ? "#1e2229" : "#ffffff");

    const sampleText = mode === "note" ? "Call supplier before 3pm" : "Send weekly summary";

    const handle: OnboardingSceneHandle = {
      scene,
      camera,
      setTheme(nextTheme: StudioTheme) {
        activeTheme = nextTheme;
        targetTrayColor.set(nextTheme === "dark" ? "#16191f" : "#e5e8ec");
        targetPanelColor.set(nextTheme === "dark" ? "#1e2229" : "#ffffff");
        lastPanelKey = "";
      },
      isIdle(tSeconds: number) {
        return tSeconds > 5.2;
      },
      renderAt(t: number, dt: number) {
        // 0.00-0.45s keycaps rise; 0.45-0.90s camera 3/4; 0.90-1.80s key presses;
        // 1.80-2.40s panel unfolds; 2.40-3.50s typing; 3.50-4.20s check; 4.20-5.00s retract
        const pCam = ioEase(seg(t, 0.45, 0.9));
        camera.position.set(mix(0, -0.45, pCam), mix(2.15, 2.35, pCam), mix(7.0, 6.7, pCam));
        camera.lookAt(0, 0.32, 0);

        trayMat.opacity = softEase(seg(t, 0, 0.35));
        trayMat.color.lerp(targetTrayColor, Math.min(1, dt * 8));
        panelSlabMat.color.lerp(targetPanelColor, Math.min(1, dt * 8));

        const modCount = Math.max(1, keycapEntries.length - 1);
        keycapEntries.forEach((entry, idx) => {
          const pRise = springEase(seg(t, idx * 0.07, 0.3 + idx * 0.07));
          let press = 0;
          if (enabled) {
            if (!entry.isLast) {
              const pressStart = 0.9 + (idx / modCount) * 0.45;
              const down = springEase(seg(t, pressStart, pressStart + 0.16));
              const up = softEase(seg(t, 4.2, 4.75));
              press = down * (1 - up);
            } else {
              const down = springEase(seg(t, 1.5, 1.78));
              const up = softEase(seg(t, 4.25, 4.8));
              press = down * (1 - up);
            }
          }

          entry.mat.opacity = pRise;
          entry.labelMat.opacity = pRise;
          entry.group.position.z = mix(-0.35, 0.06, pRise) - press * 0.11;
          entry.group.scale.setScalar(mix(0.84, 1.0, pRise));
        });

        // Panel unfold (1.80-2.40) and retract (4.20-5.00)
        const pUnfold = springEase(seg(t, 1.8, 2.35));
        const pRetract = softEase(seg(t, 4.2, 4.9));
        const panelVis = enabled ? pUnfold * (1 - pRetract) : 0;

        panelGroup.visible = panelVis > 0.01;
        panelGroup.scale.set(mix(0.9, 1.0, panelVis), Math.max(0.01, panelVis), 1);
        panelGroup.position.y =
          mix(0.45, 0.88, panelVis) + (t > 5.0 ? Math.sin(t * 1.2) * 0.02 : 0);
        panelSlabMat.opacity = panelVis;
        panelFaceMat.opacity = panelVis;

        // Typing (2.40-3.50) & Checkmark (3.50-4.20)
        const typeP = clamp(seg(t, 2.4, 3.45));
        const typedText = sampleText.slice(0, Math.round(typeP * sampleText.length));
        const checkP = springEase(seg(t, 3.5, 4.0));

        checkMesh.scale.setScalar(Math.max(0.001, checkP * panelVis));
        checkMat.opacity = checkP * panelVis;

        const panelKey = `${activeTheme}|${typedText}|${Math.round(checkP * 20)}`;
        if (panelCtx && panelKey !== lastPanelKey) {
          lastPanelKey = panelKey;
          drawCapturePanelFace(panelCtx, 560, 172, activeTheme, mode, typedText, checkP);
          panelTex.needsUpdate = true;
        }
      },
      dispose() {
        trayGeo.dispose();
        trayMat.dispose();
        keycapEntries.forEach((e) => {
          e.geo.dispose();
          e.mat.dispose();
          e.labelGeo.dispose();
          e.labelMat.dispose();
          e.labelTex.dispose();
        });
        panelSlabGeo.dispose();
        panelSlabMat.dispose();
        panelFaceGeo.dispose();
        panelFaceMat.dispose();
        panelTex.dispose();
        checkGeo.dispose();
        checkMat.dispose();
      },
    };

    return handle;
  };
}
