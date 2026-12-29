import {
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  type WebGLRenderer,
} from "three";
import {
  applyStudioLightingTheme,
  createCheckmarkGeometry,
  createProceduralMat,
  createRoundedSlabGeometry,
  createStudioEnvironment,
  createStudioLights,
  createStudioRenderer,
  mix,
  seg,
  softEase,
  springEase,
  type StudioTheme,
} from "@/features/onboarding/procedural/studioCore";
import type { ProceduralSceneController } from "@/features/onboarding/procedural/useProceduralStage";

export interface FirstTaskSceneOptions {
  theme: StudioTheme;
  completed: boolean;
}

export interface FirstTaskSceneController extends ProceduralSceneController {
  setCompleted: (done: boolean) => void;
}

export function mountFirstTaskScene(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  opts: FirstTaskSceneOptions,
): FirstTaskSceneController {
  const renderer: WebGLRenderer = createStudioRenderer(canvas, width, height);
  let activeTheme: StudioTheme = opts.theme;
  let isCompleted = opts.completed;

  let pulseTime = -1;

  const scene = new Scene();
  let envTex = createStudioEnvironment(renderer, activeTheme);
  scene.environment = envTex;
  const lights = createStudioLights(scene, activeTheme);

  const camera = new PerspectiveCamera(26, width / Math.max(1, height), 0.1, 40);
  camera.position.set(0, 0.22, 6.4);
  camera.lookAt(0, 0, 0);

  // 1. 3D Rounded Task Card Foundation
  const cardGeo = createRoundedSlabGeometry(4.55, 1.9, 0.16, 0.1, 0.028, 0.032);
  const cardMat = createProceduralMat(activeTheme === "dark" ? "#1e2228" : "#f7f9fa", {
    roughness: 0.36,
    metalness: 0.02,
    clearcoat: 0.38,
    clearcoatRoughness: 0.24,
    sheen: 0.15,
    sheenColor: "#92c5b4",
    envMapIntensity: activeTheme === "dark" ? 0.5 : 0.62,
  });
  const cardMesh = new Mesh(cardGeo, cardMat);
  const cardGroup = new Group();
  cardGroup.add(cardMesh);
  scene.add(cardGroup);

  // A short completion accent above the form. The inline checkbox holds the final state.
  const checkGeo = createCheckmarkGeometry(0.032);
  const checkMat = createProceduralMat("#467a6b", {
    roughness: 0.22,
    metalness: 0.05,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    sheen: 0.25,
    sheenColor: "#b8d8cc",
    envMapIntensity: 0.8,
  });
  const checkMesh = new Mesh(checkGeo, checkMat);

  checkMesh.visible = false;
  cardGroup.add(checkMesh);

  // Fit the beveled backing to the live form as chips wrap and the task appears.
  const fitCard = (w: number, h: number) => {
    const unit = (2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360)) / h;
    cardMesh.scale.set(((w - 30) * unit) / 4.55, ((h - 21) * unit) / 1.9, 1);
    checkMesh.position.x = 0;
    checkMesh.position.y = (h / 2 - 9) * unit;
  };
  fitCard(width, height);
  // Soft contact shadow
  const shCanvas = document.createElement("canvas");
  shCanvas.width = 128;
  shCanvas.height = 64;
  const sctx = shCanvas.getContext("2d");
  if (sctx) {
    const g = sctx.createRadialGradient(64, 32, 6, 64, 32, 58);
    g.addColorStop(0, "rgba(15, 25, 22, 0.22)");
    g.addColorStop(1, "rgba(15, 25, 22, 0)");
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 128, 64);
  }
  const shTex = new CanvasTexture(shCanvas);
  const shMat = new MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false });
  const shMesh = new Mesh(new PlaneGeometry(4.6, 0.85), shMat);
  shMesh.rotation.x = -Math.PI / 2;
  shMesh.position.set(0, -1.08, -0.05);
  scene.add(shMesh);

  const targetColor = new Color(activeTheme === "dark" ? "#1e2228" : "#f7f9fa");
  let lastT = 0;

  const renderAt = (t: number) => {
    const dt = Math.min(0.05, Math.max(0.001, t - lastT));
    lastT = t;

    cardMat.emissive.copy(targetColor).multiplyScalar(activeTheme === "light" ? 0.28 : 0);
    cardMat.color.lerp(targetColor, Math.min(1, dt * 8));

    // 0.00-0.35s: Card emerges from shallow angle
    const enterP = softEase(seg(t, 0, 0.35));
    const idleFloat = t > 0.35 ? Math.sin(((t - 0.35) * Math.PI * 2) / 6.5) * 0.018 : 0;

    let impulse = 0;
    if (pulseTime >= 0) {
      const elapsedPulse = t - pulseTime;
      if (elapsedPulse < 0.45) {
        impulse = Math.sin((elapsedPulse / 0.45) * Math.PI) * 0.04;
      } else {
        pulseTime = -1;
      }
    }

    cardGroup.position.y = mix(-0.04, 0, enterP) + idleFloat - impulse * 0.5;
    cardGroup.rotation.x = mix(0.06, 0.02, enterP) + impulse * 0.6;
    cardGroup.rotation.y = mix(-0.02, 0, enterP);
    cardGroup.scale.setScalar(mix(0.94, 1, enterP) - impulse * 0.35);

    shMat.opacity = enterP * (activeTheme === "dark" ? 0.5 : 0.72);

    // Animate 3D extruded checkmark when demo task is completed
    if (isCompleted && pulseTime >= 0) {
      checkMesh.visible = true;
      const p = springEase((t - pulseTime) / 0.45);
      checkMesh.scale.setScalar(impulse * 4.5);
      checkMesh.position.z = mix(0.32, 0.11, p);
      checkMesh.rotation.y = mix(-0.4, 0, p);
    } else {
      checkMesh.visible = false;
    }

    renderer.render(scene, camera);
  };

  return {
    setTheme(nextTheme: StudioTheme) {
      if (nextTheme === activeTheme) return;
      activeTheme = nextTheme;
      targetColor.set(nextTheme === "dark" ? "#1e2228" : "#f7f9fa");
      cardMat.envMapIntensity = nextTheme === "dark" ? 0.5 : 0.62;
      applyStudioLightingTheme(lights, nextTheme);
      const nextEnv = createStudioEnvironment(renderer, nextTheme);
      scene.environment = nextEnv;
      envTex.dispose();
      envTex = nextEnv;
    },
    setCompleted(done: boolean) {
      if (done && !isCompleted) {
        pulseTime = lastT;
      }
      isCompleted = done;
    },
    renderAt,
    resize(w: number, h: number) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      fitCard(w, h);
    },
    dispose() {
      cardGeo.dispose();
      cardMat.dispose();
      checkGeo.dispose();
      checkMat.dispose();
      shMesh.geometry.dispose();
      shTex.dispose();
      shMat.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}
