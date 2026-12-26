export interface Dewdrop3DLogoOptions {
  immediate?: boolean;
  onSettled?: () => void;
  onContextLost?: () => void;
}

export interface Dewdrop3DLogoController {
  replay: () => void;
  dispose: () => void;
}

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
 * Dynamically imports Three.js and mounts the satin-sage dimensional Dewdrop mark.
 * Stops rendering automatically once the 1450ms settle animation finishes and
 * cleans up all GPU resources on dispose or WebGL context loss.
 */
export async function mountDewdrop3DLogo(
  canvas: HTMLCanvasElement,
  options: Dewdrop3DLogoOptions = {},
): Promise<Dewdrop3DLogoController | null> {
  const THREE = await import("three");

  let renderer: InstanceType<typeof THREE.WebGLRenderer>;
  try {
    renderer = new THREE.WebGLRenderer({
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

  const size = 136;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0.08, 4.9);

  // Procedural studio environment for satin-sage enamel highlights
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  keyPanel.position.set(3.5, 4.5, 4);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 7),
    new THREE.MeshBasicMaterial({ color: 0xdbeae4, side: THREE.DoubleSide }),
  );
  rimPanel.position.set(-4, 2, -2);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();
  keyPanel.geometry.dispose();
  (keyPanel.material as InstanceType<typeof THREE.Material>).dispose();
  rimPanel.geometry.dispose();
  (rimPanel.material as InstanceType<typeof THREE.Material>).dispose();

  const ambientLight = new THREE.AmbientLight(0xf6faf8, 0.85);
  scene.add(ambientLight);
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
  dirLight.position.set(2.4, 3.8, 3.6);
  scene.add(dirLight);

  // Official Dewdrop silhouette (64x64 viewBox) normalized to centered 3D space
  const toWorld = (x: number, y: number): [number, number] => [(x - 32) / 28, (32 - y) / 28];
  const shape = new THREE.Shape();
  shape.moveTo(...toWorld(32, 4));
  shape.bezierCurveTo(...toWorld(32, 4), ...toWorld(54, 27), ...toWorld(54, 40.5));
  shape.bezierCurveTo(...toWorld(54, 51.8), ...toWorld(44.15, 60), ...toWorld(32, 60));
  shape.bezierCurveTo(...toWorld(19.85, 60), ...toWorld(10, 51.8), ...toWorld(10, 40.5));
  shape.bezierCurveTo(...toWorld(10, 27), ...toWorld(32, 4), ...toWorld(32, 4));

  // Negative-space checkmark cutout
  const hole = new THREE.Path();
  const checkPts: [number, number][] = [
    [19.4, 41.6],
    [28.8, 51.0],
    [45.1, 34.3],
    [40.9, 30.1],
    [28.8, 42.6],
    [23.6, 37.4],
  ];
  const [firstPt, ...restPts] = checkPts;
  if (firstPt) {
    hole.moveTo(...toWorld(firstPt[0], firstPt[1]));
    for (const pt of restPts) {
      hole.lineTo(...toWorld(pt[0], pt[1]));
    }
  }
  hole.closePath();
  shape.holes.push(hole);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.065,
    bevelThickness: 0.07,
    curveSegments: 36,
  });
  geometry.center();

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#467A6B"),
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.05,
  });

  const mesh = new THREE.Mesh(geometry, material);
  const group = new THREE.Group();
  group.add(mesh);
  scene.add(group);

  // Soft studio contact shadow
  const shadowGeo = new THREE.PlaneGeometry(1.75, 0.36);
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 128;
  shadowCanvas.height = 32;
  const sctx = shadowCanvas.getContext("2d");
  if (sctx) {
    const grad = sctx.createRadialGradient(64, 16, 4, 64, 16, 60);
    grad.addColorStop(0, "rgba(25, 45, 38, 0.24)");
    grad.addColorStop(1, "rgba(25, 45, 38, 0)");
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 128, 32);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, -1.16, -0.1);
  scene.add(shadowMesh);

  const DURATION_MS = 1450;
  let startTime = 0;

  const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

  const renderAt = (progress: number) => {
    const e = easeOutQuint(Math.min(1, Math.max(0, progress)));
    group.rotation.y = (1 - e) * 0.42;
    group.rotation.x = (1 - e) * -0.18;
    group.position.y = (1 - e) * 0.22;
    const scale = 0.84 + e * 0.16;
    group.scale.setScalar(scale);
    shadowMat.opacity = 0.4 + e * 0.6;
    renderer.render(scene, camera);
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now: number) => {
    if (disposed) return;
    if (!startTime) startTime = now;
    const elapsed = now - startTime;
    const progress = elapsed / DURATION_MS;
    renderAt(progress);
    if (progress < 1) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
      options.onSettled?.();
    }
  };

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    stopLoop();
    options.onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", handleContextLost);

  if (options.immediate) {
    renderAt(1);
    options.onSettled?.();
  } else {
    rafId = requestAnimationFrame(tick);
  }

  return {
    replay() {
      if (disposed) return;
      stopLoop();
      startTime = 0;
      rafId = requestAnimationFrame(tick);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      geometry.dispose();
      material.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
    },
  };
}
