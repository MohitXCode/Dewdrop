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
  TorusGeometry,
} from "three";
import { createDimensionalCheckmarkGeometry } from "../geometry/checkmarkGeometry";
import { createRoundedSlabGeometry } from "../geometry/widgetGeometry";
import { createCeramicSlabMaterial, createSatinSageMaterial } from "../materialLibrary";
import {
  clamp,
  mix,
  seg,
  softEase,
  springEase,
  stepSpring,
  type SpringState,
} from "../motionTokens";
import type { OnboardingSceneFactory, OnboardingSceneHandle } from "../sceneController";
import type { StudioTheme } from "../studioLighting";

export interface FirstTaskVisualState {
  title: string;
  dueLabel: string | null;
  priorityLabel: string | null;
  tags: string[];
  done: boolean;
  userInteracted: boolean;
}

export interface FirstTaskSceneHandle extends OnboardingSceneHandle {
  setTaskState: (state: FirstTaskVisualState) => void;
}

const DEMO_FULL_TEXT = "Review proposal tomorrow !high #work";

function drawTaskCardFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StudioTheme,
  text: string,
  dueLabel: string | null,
  priorityLabel: string | null,
  tags: string[],
  doneProgress: number,
  chipReveal: { due: number; priority: number; tag: number },
) {
  const isDark = theme === "dark";
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = isDark ? "#1e2229" : "#ffffff";
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 28);
  ctx.fill();
  ctx.strokeStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(32,33,36,0.1)";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Task title
  const textX = 112;
  const textY = 68;
  ctx.save();
  ctx.globalAlpha = 1 - doneProgress * 0.45;
  ctx.fillStyle = isDark ? "#f4f5f6" : "#202124";
  ctx.font = '500 28px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const displayTitle = text.length > 36 ? `${text.slice(0, 35)}…` : text;
  ctx.fillText(displayTitle || "Type a task…", textX, textY);

  // Smooth strikethrough on completion
  if (doneProgress > 0.15 && displayTitle) {
    const sw = ctx.measureText(displayTitle).width * clamp((doneProgress - 0.15) / 0.65);
    ctx.strokeStyle = isDark ? "#b4b9c2" : "#52575e";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(textX, textY + 1);
    ctx.lineTo(textX + sw, textY + 1);
    ctx.stroke();
  }
  ctx.restore();

  // Recognized attribute chips row
  let chipX = textX;
  const chipY = 122;

  const drawChip = (label: string, bg: string, fg: string, alpha: number) => {
    if (alpha <= 0.02 || !label) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '600 18px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    const cw = tw + 24;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(chipX, chipY - 16, cw, 32, 16);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, chipX + 12, chipY);
    chipX += cw + 10;
    ctx.restore();
  };

  if (dueLabel) {
    drawChip(
      dueLabel,
      isDark ? "rgba(255,255,255,0.1)" : "#eef1f4",
      isDark ? "#e5e7eb" : "#202124",
      chipReveal.due,
    );
  }
  if (priorityLabel) {
    drawChip(
      priorityLabel,
      isDark ? "rgba(232,138,128,0.18)" : "rgba(178,67,54,0.12)",
      isDark ? "#e88a80" : "#b24336",
      chipReveal.priority,
    );
  }
  for (const tag of tags.slice(0, 2)) {
    drawChip(
      `#${tag}`,
      isDark ? "rgba(146,197,180,0.18)" : "rgba(58,104,91,0.12)",
      isDark ? "#92c5b4" : "#3a685b",
      chipReveal.tag,
    );
  }
}

export function createFirstTaskSceneFactory(
  initialState: FirstTaskVisualState,
): OnboardingSceneFactory {
  return ({ scene, camera, theme }) => {
    camera.position.set(0, 0.08, 6.2);
    camera.lookAt(0, 0, 0);

    let activeTheme: StudioTheme = theme;
    let taskState: FirstTaskVisualState = { ...initialState };

    const cardGroup = new Group();
    scene.add(cardGroup);

    const slabGeo = createRoundedSlabGeometry(4.4, 1.32, 0.16, 0.08, 0.024);
    const slabMat = createCeramicSlabMaterial(
      activeTheme === "dark" ? "#1e2229" : "#ffffff",
      activeTheme === "dark",
    );
    slabMat.transparent = true;
    const slabMesh = new Mesh(slabGeo, slabMat);
    cardGroup.add(slabMesh);

    const faceCanvas = document.createElement("canvas");
    faceCanvas.width = 720;
    faceCanvas.height = 216;
    const faceCtx = faceCanvas.getContext("2d");
    const faceTex = new CanvasTexture(faceCanvas);
    faceTex.colorSpace = SRGBColorSpace;
    faceTex.minFilter = LinearMipmapLinearFilter;
    faceTex.magFilter = LinearFilter;

    const faceGeo = new PlaneGeometry(4.32, 1.26);
    const faceMat = new MeshBasicMaterial({
      map: faceTex,
      transparent: true,
      toneMapped: false,
    });
    const faceMesh = new Mesh(faceGeo, faceMat);
    faceMesh.position.z = 0.065;
    cardGroup.add(faceMesh);

    // 3D circular checkbox ring + dimensional sage checkmark
    const checkGroup = new Group();
    checkGroup.position.set(-1.72, 0.19, 0.075);
    cardGroup.add(checkGroup);

    const ringGeo = new TorusGeometry(0.14, 0.024, 16, 36);
    const ringMat = createSatinSageMaterial(activeTheme);
    ringMat.transparent = true;
    const ringMesh = new Mesh(ringGeo, ringMat);
    checkGroup.add(ringMesh);

    const checkGeo = createDimensionalCheckmarkGeometry(0.015);
    const checkMat = createSatinSageMaterial(activeTheme);
    checkMat.transparent = true;
    const checkMesh = new Mesh(checkGeo, checkMat);
    checkMesh.position.set(0, 0, 0.02);
    checkGroup.add(checkMesh);

    const doneSpring: SpringState = { x: taskState.done ? 1 : 0, v: 0 };
    const cardBounceSpring: SpringState = { x: 0, v: 0 };
    const targetSlabColor = new Color(activeTheme === "dark" ? "#1e2229" : "#ffffff");
    let lastDrawKey = "";
    let lastInteractionTime = 0;

    const handle: FirstTaskSceneHandle = {
      scene,
      camera,
      setTheme(nextTheme: StudioTheme) {
        activeTheme = nextTheme;
        targetSlabColor.set(nextTheme === "dark" ? "#1e2229" : "#ffffff");
        ringMat.color.set(nextTheme === "dark" ? "#92c5b4" : "#366758");
        checkMat.color.set(nextTheme === "dark" ? "#92c5b4" : "#366758");
        lastDrawKey = "";
      },
      setTaskState(nextState: FirstTaskVisualState) {
        const wasDone = taskState.done;
        taskState = { ...nextState };
        if (nextState.done !== wasDone) {
          cardBounceSpring.v += nextState.done ? -0.9 : 0.6;
        }
        lastDrawKey = "";
        lastInteractionTime = performance.now();
      },
      isIdle(tSeconds: number) {
        return (
          tSeconds > 2.2 &&
          Math.abs(doneSpring.x - (taskState.done ? 1 : 0)) < 0.005 &&
          performance.now() - lastInteractionTime > 800
        );
      },
      renderAt(t: number, dt: number) {
        // 0.00-0.35s slide in; 0.35-0.80s checkbox reveal; 0.80-1.80s auto-demo typing
        const pSlide = springEase(seg(t, 0, 0.38));
        const pCheckReveal = softEase(seg(t, 0.35, 0.78));
        const floatWave = Math.sin((2 * Math.PI * t) / 5.8);

        const doneVal = stepSpring(doneSpring, taskState.done ? 1 : 0, 340, 22, dt);
        const bounceVal = stepSpring(cardBounceSpring, 0, 280, 20, dt);

        cardGroup.position.x = mix(0.55, 0, pSlide);
        cardGroup.position.y = (t > 0.8 ? floatWave * 0.032 : 0) + bounceVal * 0.04;
        cardGroup.rotation.y = mix(-0.24, -0.04, pSlide);
        cardGroup.rotation.x = mix(0.08, 0.03, pSlide);
        cardGroup.scale.setScalar(mix(0.92, 1.0, pSlide));

        slabMat.opacity = softEase(seg(t, 0, 0.32));
        faceMat.opacity = softEase(seg(t, 0.1, 0.42));
        slabMat.color.lerp(targetSlabColor, Math.min(1, dt * 10));

        // Checkbox compression + dimensional checkmark emergence
        const compress = 1 - Math.sin(clamp(doneVal) * Math.PI) * 0.14;
        ringMesh.scale.setScalar(Math.max(0.001, pCheckReveal * compress));
        ringMat.opacity = pCheckReveal;

        checkMesh.scale.setScalar(Math.max(0.001, doneVal));
        checkMesh.position.z = mix(0.22, 0.03, doneVal);
        checkMat.opacity = clamp(doneVal * 1.4);

        // Determine displayed text & token chip reveal
        let displayTitle = taskState.title;
        let dueLabel = taskState.dueLabel;
        let priorityLabel = taskState.priorityLabel;
        let tags = taskState.tags;
        let chipReveal = { due: 1, priority: 1, tag: 1 };

        if (!taskState.userInteracted && t < 2.0) {
          const typeP = clamp(seg(t, 0.65, 1.45));
          const charCount = Math.round(typeP * DEMO_FULL_TEXT.length);
          const typed = DEMO_FULL_TEXT.slice(0, charCount);
          const showDue = t >= 1.15;
          const showPrio = t >= 1.4;
          const showTag = t >= 1.62;
          displayTitle = showDue ? "Review proposal" : typed;
          dueLabel = showDue ? "Tomorrow" : null;
          priorityLabel = showPrio ? "High" : null;
          tags = showTag ? ["work"] : [];
          chipReveal = {
            due: softEase(seg(t, 1.15, 1.42)),
            priority: softEase(seg(t, 1.4, 1.65)),
            tag: softEase(seg(t, 1.62, 1.88)),
          };
        }

        const bucket = Math.round(doneVal * 24);
        const key = `${activeTheme}|${displayTitle}|${dueLabel ?? ""}|${priorityLabel ?? ""}|${tags.join(",")}|${bucket}|${Math.round(chipReveal.due * 10)}|${Math.round(chipReveal.priority * 10)}|${Math.round(chipReveal.tag * 10)}`;
        if (faceCtx && key !== lastDrawKey) {
          lastDrawKey = key;
          drawTaskCardFace(
            faceCtx,
            720,
            216,
            activeTheme,
            displayTitle,
            dueLabel,
            priorityLabel,
            tags,
            doneVal,
            chipReveal,
          );
          faceTex.needsUpdate = true;
        }
      },
      dispose() {
        slabGeo.dispose();
        slabMat.dispose();
        faceGeo.dispose();
        faceMat.dispose();
        faceTex.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        checkGeo.dispose();
        checkMat.dispose();
      },
    };

    return handle;
  };
}
