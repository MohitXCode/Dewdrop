import {
  CanvasTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import type { AccentColor, ThemePreset } from "@/types/preferences";
import {
  createMiniDewdropLogoGeometry,
  createRoundedSlabGeometry,
} from "../geometry/widgetGeometry";
import {
  createCeramicSlabMaterial,
  createSatinSageMaterial,
  resolveOnboardingPalette,
} from "../materialLibrary";
import { ioEase, mix, seg, softEase, springEase } from "../motionTokens";
import type { OnboardingSceneFactory, OnboardingSceneHandle } from "../sceneController";
import type { StudioTheme } from "../studioLighting";

function drawMiniTaskWidget(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StudioTheme,
  accent: AccentColor,
  preset: ThemePreset,
) {
  const pal = resolveOnboardingPalette(theme, accent, preset);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = pal.surfaceHex;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 28);
  ctx.fill();
  ctx.strokeStyle = pal.borderHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = pal.textHex;
  ctx.font = '600 22px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Inbox", 26, 36);

  ctx.fillStyle = pal.accentSoftHex;
  ctx.beginPath();
  ctx.roundRect(w - 86, 22, 62, 28, 14);
  ctx.fill();
  ctx.fillStyle = pal.accentHex;
  ctx.font = '600 15px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("Ready", w - 55, 36);

  const items = ["Plan your day", "Review proposal"];
  items.forEach((label, idx) => {
    const ry = 72 + idx * 82;
    ctx.fillStyle = pal.rowHex;
    ctx.beginPath();
    ctx.roundRect(20, ry, w - 40, 68, 14);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(44, ry + 34, 10, 0, Math.PI * 2);
    ctx.strokeStyle = pal.accentHex;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.fillStyle = pal.textHex;
    ctx.font = '500 18px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(label, 66, ry + 34);
  });
}

function drawStickyNoteFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StudioTheme,
) {
  const isDark = theme === "dark";
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = isDark ? "#2e291c" : "#fef9e7";
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(180, 150, 70, 0.35)";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = isDark ? "#f2e5bd" : "#3a321d";
  ctx.font = '600 19px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Quick Note", 22, 34);

  ctx.font = '400 16px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.fillText("• Call supplier", 22, 78);
  ctx.fillText("• Review Q2 notes", 22, 110);
}

function drawFocusTimerFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StudioTheme,
  accent: AccentColor,
  preset: ThemePreset,
) {
  const pal = resolveOnboardingPalette(theme, accent, preset);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = pal.surfaceHex;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 24);
  ctx.fill();
  ctx.strokeStyle = pal.borderHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  const cx = w / 2;
  const cy = h / 2 + 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.strokeStyle = pal.borderHex;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 46, -Math.PI / 2, Math.PI * 0.9);
  ctx.strokeStyle = pal.accentHex;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.stroke();

  ctx.fillStyle = pal.textHex;
  ctx.font = '600 22px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("25:00", cx, cy);

  ctx.fillStyle = pal.mutedHex;
  ctx.font = '600 13px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.fillText("FOCUS", cx, 24);
}

export function createCompletionSceneFactory(
  accent: AccentColor,
  preset: ThemePreset,
): OnboardingSceneFactory {
  return ({ scene, camera, theme }) => {
    camera.position.set(0, 0.25, 6.4);
    camera.lookAt(0, 0, 0);

    let activeTheme: StudioTheme = theme;
    const pal = resolveOnboardingPalette(activeTheme, accent, preset);

    const makeCard = (
      w: number,
      h: number,
      slabColor: string,
      isDark: boolean,
      texW: number,
      texH: number,
      drawFn: (ctx: CanvasRenderingContext2D) => void,
    ) => {
      const group = new Group();
      const slabGeo = createRoundedSlabGeometry(w, h, 0.14, 0.075, 0.02);
      const slabMat = createCeramicSlabMaterial(slabColor, isDark);
      slabMat.transparent = true;
      const slab = new Mesh(slabGeo, slabMat);

      const canvas = document.createElement("canvas");
      canvas.width = texW;
      canvas.height = texH;
      const ctx = canvas.getContext("2d");
      if (ctx) drawFn(ctx);
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.minFilter = LinearMipmapLinearFilter;
      tex.magFilter = LinearFilter;

      const faceGeo = new PlaneGeometry(w - 0.04, h - 0.04);
      const faceMat = new MeshBasicMaterial({
        map: tex,
        transparent: true,
        toneMapped: false,
      });
      const face = new Mesh(faceGeo, faceMat);
      face.position.z = 0.06;

      group.add(slab, face);
      return {
        group,
        slabGeo,
        slabMat,
        faceGeo,
        faceMat,
        tex,
        ctx,
        drawFn,
      };
    };

    const mainWidget = makeCard(2.05, 1.85, pal.surfaceHex, pal.isDarkSurface, 340, 306, (ctx) =>
      drawMiniTaskWidget(ctx, 340, 306, activeTheme, accent, preset),
    );
    const stickyNote = makeCard(
      1.35,
      1.18,
      activeTheme === "dark" ? "#2e291c" : "#fef9e7",
      activeTheme === "dark",
      240,
      210,
      (ctx) => drawStickyNoteFace(ctx, 240, 210, activeTheme),
    );
    const focusTimer = makeCard(1.22, 1.32, pal.surfaceHex, pal.isDarkSurface, 220, 238, (ctx) =>
      drawFocusTimerFace(ctx, 220, 238, activeTheme, accent, preset),
    );

    // Miniature 3D Dewdrop Logo
    const logoGeo = createMiniDewdropLogoGeometry(0.015);
    const logoMat = createSatinSageMaterial(activeTheme);
    logoMat.transparent = true;
    const logoMesh = new Mesh(logoGeo, logoMat);
    const logoGroup = new Group();
    logoGroup.add(logoMesh);

    scene.add(stickyNote.group, focusTimer.group, mainWidget.group, logoGroup);

    const handle: OnboardingSceneHandle = {
      scene,
      camera,
      setTheme(nextTheme: StudioTheme) {
        activeTheme = nextTheme;
        const nextPal = resolveOnboardingPalette(activeTheme, accent, preset);
        mainWidget.slabMat.color.set(nextPal.surfaceHex);
        focusTimer.slabMat.color.set(nextPal.surfaceHex);
        stickyNote.slabMat.color.set(activeTheme === "dark" ? "#2e291c" : "#fef9e7");
        logoMat.color.set(activeTheme === "dark" ? "#447C6B" : "#366758");
        if (mainWidget.ctx) {
          mainWidget.drawFn(mainWidget.ctx);
          mainWidget.tex.needsUpdate = true;
        }
        if (stickyNote.ctx) {
          stickyNote.drawFn(stickyNote.ctx);
          stickyNote.tex.needsUpdate = true;
        }
        if (focusTimer.ctx) {
          focusTimer.drawFn(focusTimer.ctx);
          focusTimer.tex.needsUpdate = true;
        }
      },
      isIdle(tSeconds: number) {
        return tSeconds > 2.8;
      },
      renderAt(t: number) {
        // 0.00-0.45s camera settles; 0.45-0.95s main widget; 0.75-1.30s sticky note;
        // 1.10-1.65s focus timer; 1.50-2.10s Dewdrop mark; 2.10-2.60s composed float
        const pCam = ioEase(seg(t, 0, 0.55));
        camera.position.set(0, mix(0.65, 0.22, pCam), mix(8.6, 7.5, pCam));
        camera.lookAt(0, 0.05, 0);

        const pMain = springEase(seg(t, 0.45, 0.95));
        const pNote = springEase(seg(t, 0.75, 1.3));
        const pFocus = springEase(seg(t, 1.1, 1.65));
        const pLogo = springEase(seg(t, 1.5, 2.1));

        const floatA = t > 2.1 ? Math.sin((2 * Math.PI * (t - 2.1)) / 5.4) * 0.032 : 0;
        const floatB = t > 2.1 ? Math.sin((2 * Math.PI * (t - 2.1)) / 6.2 + 1.2) * 0.028 : 0;
        const floatC = t > 2.1 ? Math.cos((2 * Math.PI * (t - 2.1)) / 5.8 + 0.6) * 0.03 : 0;

        mainWidget.group.position.set(0, mix(-0.35, -0.04, pMain) + floatA, 0.15);
        mainWidget.group.rotation.set(0.03, mix(0.18, 0.04, pMain), 0);
        mainWidget.group.scale.setScalar(mix(0.84, 1.0, pMain));
        mainWidget.slabMat.opacity = pMain;
        mainWidget.faceMat.opacity = pMain;

        stickyNote.group.position.set(
          mix(-2.3, -1.55, pNote),
          mix(-0.2, 0.14, pNote) + floatB,
          -0.15,
        );
        stickyNote.group.rotation.set(0.04, 0.2, mix(-0.18, -0.06, pNote));
        stickyNote.group.scale.setScalar(mix(0.8, 1.0, pNote));
        stickyNote.slabMat.opacity = pNote;
        stickyNote.faceMat.opacity = pNote;

        focusTimer.group.position.set(
          mix(2.25, 1.52, pFocus),
          mix(-0.22, -0.06, pFocus) + floatC,
          -0.08,
        );
        focusTimer.group.rotation.set(0.04, -0.22, 0.04);
        focusTimer.group.scale.setScalar(mix(0.8, 1.0, pFocus));
        focusTimer.slabMat.opacity = pFocus;
        focusTimer.faceMat.opacity = pFocus;

        logoGroup.position.set(0.88, mix(1.2, 0.7, pLogo) + floatB * 1.1, 0.45);
        logoGroup.rotation.y = (2 * Math.PI * t) / 14;
        logoGroup.rotation.x = 0.08;
        logoGroup.scale.setScalar(Math.max(0.001, pLogo));
        logoMat.opacity = softEase(seg(t, 1.5, 1.85));
      },
      dispose() {
        [mainWidget, stickyNote, focusTimer].forEach((c) => {
          c.slabGeo.dispose();
          c.slabMat.dispose();
          c.faceGeo.dispose();
          c.faceMat.dispose();
          c.tex.dispose();
        });
        logoGeo.dispose();
        logoMat.dispose();
      },
    };

    return handle;
  };
}
