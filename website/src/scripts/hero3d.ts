import * as THREE from "three";
import {
  clamp,
  createSpring,
  ioEase,
  mix,
  prefersReducedMotion,
  seg,
  springEase,
} from "./motion-core";
import {
  createDewdropLogoGeometry,
  createDewdropLogoMaterial,
  createGalleryStudioEnv,
} from "./logo-material";
import { createDynamicTaskWidgetTexture } from "./ui-textures";

export type MobileProductView = "tasks" | "focus" | "note";

export interface Hero3DOptions {
  canvas: HTMLCanvasElement;
  stage: HTMLElement;
  poster: HTMLElement;
  baseUrl: string;
  onSettled?: () => void;
  onStateChange?: (state: { playing: boolean; settled: boolean; progress: number }) => void;
}

export interface Hero3DController {
  replay(): void;
  skip(): void;
  setMobileView(view: MobileProductView): void;
  dispose(): void;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const DURATION = 5.5;

function createRoundedSlabGeo(
  w: number,
  h: number,
  radius: number,
  depth = 0.045,
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + radius, y);
  s.lineTo(x + w - radius, y);
  s.absarc(x + w - radius, y + radius, radius, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - radius);
  s.absarc(x + w - radius, y + h - radius, radius, 0, Math.PI / 2, false);
  s.lineTo(x + radius, y + h);
  s.absarc(x + radius, y + h - radius, radius, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + radius);
  s.absarc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5, false);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/**
 * Computes the perspective camera Z distance so a world-space bounding box
 * (including max pointer parallax) fits cleanly inside the canvas with safe margins.
 */
function computeFittedCameraZ(
  halfW: number,
  halfH: number,
  frontZ: number,
  fovDeg: number,
  aspect: number,
  fillX = 0.9,
  fillY = 0.9,
): number {
  const tanHalfV = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  const tanHalfH = tanHalfV * Math.max(0.4, aspect);
  const zForWidth = halfW / (tanHalfH * fillX) + frontZ;
  const zForHeight = halfH / (tanHalfV * fillY) + frontZ;
  return Math.max(zForWidth, zForHeight, 4.2);
}

export async function mountHero3D(opts: Hero3DOptions): Promise<Hero3DController | null> {
  const { canvas, stage, poster, baseUrl, onSettled, onStateChange } = opts;
  if (prefersReducedMotion()) return null;

  const isMobileInit = window.innerWidth < 600;

  // Phase 1: Build smooth extruded geometry, then yield to main thread before WebGL context creation
  if (import.meta.env.DEV) performance.mark("h3d-geo-start");
  const dropletGeo = createDewdropLogoGeometry(0.052, isMobileInit ? "mobile" : "desktop");
  const dropletMat = createDewdropLogoMaterial("satin-enamel");
  if (import.meta.env.DEV) performance.measure("h3d-geo", "h3d-geo-start");
  await nextFrame();

  if (import.meta.env.DEV) performance.mark("h3d-renderer-start");
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch {
    dropletGeo.dispose();
    dropletMat.dispose();
    return null;
  }
  if (import.meta.env.DEV) performance.measure("h3d-renderer", "h3d-renderer-start");

  const getTier = (w: number): "mobile" | "tablet" | "desktop" =>
    w < 600 ? "mobile" : w < 1024 ? "tablet" : "desktop";

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, isMobileInit ? 1.25 : window.innerWidth < 768 ? 1.5 : 2),
  );
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  await nextFrame();

  const scene = new THREE.Scene();
  if (import.meta.env.DEV) performance.mark("h3d-pmrem-start");
  const envTex = isMobileInit ? null : createGalleryStudioEnv(renderer);
  if (import.meta.env.DEV) performance.measure("h3d-pmrem", "h3d-pmrem-start");
  if (envTex) scene.environment = envTex;
  await nextFrame();

  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 50);
  const rig = new THREE.Group();
  scene.add(rig);

  // Studio lighting for the Satin Sage Enamel mark (boosted slightly on mobile when PMREM is skipped)
  const ambient = new THREE.AmbientLight("#ffffff", isMobileInit ? 0.56 : 0.34);
  const keyLight = new THREE.DirectionalLight("#ffffff", isMobileInit ? 1.32 : 1.18);
  keyLight.position.set(-4.2, 5.6, 6.5);
  const rimLight = new THREE.DirectionalLight("#d5ebe3", isMobileInit ? 1.12 : 0.92);
  rimLight.position.set(4.5, 2.8, -3.5);
  const fillLight = new THREE.DirectionalLight("#eef4fa", isMobileInit ? 0.62 : 0.42);
  fillLight.position.set(3.5, -3, 4);
  scene.add(ambient, keyLight, rimLight, fillLight);

  const dropletMesh = new THREE.Mesh(dropletGeo, dropletMat);
  rig.add(dropletMesh);

  // 2. Crisp unlit color-managed UI textures (toneMapped: false preserves 100% original whites & colors)
  const texLoader = new THREE.TextureLoader();
  const loadTex = (file: string) =>
    new Promise<THREE.Texture>((resolve, reject) => {
      texLoader.load(
        `${baseUrl}screenshots/${file}`,
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.magFilter = THREE.LinearFilter;
          t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          resolve(t);
        },
        undefined,
        reject,
      );
    });

  let texNote: THREE.Texture, texFocus: THREE.Texture;
  try {
    [texNote, texFocus] = await Promise.all([
      loadTex("sticky-note.webp"),
      loadTex("focus-mode.webp"),
    ]);
  } catch {
    renderer.dispose();
    envTex?.dispose();
    dropletGeo.dispose();
    dropletMat.dispose();
    return null;
  }

  const dynamicMain = createDynamicTaskWidgetTexture();
  await nextFrame();

  const cardEdgeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#e8eaed"),
    roughness: 0.6,
    metalness: 0.0,
    envMapIntensity: 0.4,
  });

  const makeCard = (tex: THREE.Texture, w: number, h: number, radius: number) => {
    const group = new THREE.Group();
    const slabGeo = createRoundedSlabGeo(w, h, radius, 0.036);
    const slab = new THREE.Mesh(slabGeo, cardEdgeMat);
    const faceGeo = new THREE.PlaneGeometry(w - 0.015, h - 0.015);
    const faceMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      toneMapped: false,
    });
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.z = 0.032;
    group.add(slab, face);
    return { group, slabGeo, faceGeo, faceMat };
  };

  if (import.meta.env.DEV) performance.mark("h3d-cards-start");
  const mainCard = makeCard(dynamicMain.texture, 2.38, 3.04, 0.14);
  const focusCard = makeCard(texFocus, 2.08, 2.69, 0.14);
  const noteCard = makeCard(texNote, 2.08, 1.8, 0.13);
  rig.add(focusCard.group, noteCard.group, mainCard.group);
  if (import.meta.env.DEV) performance.measure("h3d-cards", "h3d-cards-start");

  const pxSpring = createSpring(0, "follow");
  const pySpring = createSpring(0, "follow");
  const mobileSwitchSpring = createSpring(0, "settle"); // 0=tasks, 1=focus, 2=note
  const finePointer = window.matchMedia?.("(pointer: fine)")?.matches ?? false;

  let activeMobileView: MobileProductView = "tasks";
  let currentTime = 0;
  let playing = true;
  let settled = false;
  let isVisible = true;
  let disposed = false;
  let rafId = 0;
  let lastPerf = performance.now();

  const updateSize = () => {
    if (disposed) return;
    const rect = stage.getBoundingClientRect();
    const w = Math.max(280, Math.round(rect.width));
    const h = Math.max(260, Math.round(rect.height));
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, w < 600 ? 1.25 : w < 768 ? 1.5 : 2),
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  updateSize();

  const drawFrame = (t: number) => {
    if (disposed) return;
    const ct = clamp(t, 0, DURATION);
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const aspect = w / Math.max(1, h);
    const tier = getTier(w);

    // 4-phase 5.5s choreography:
    // 0.0 - 1.2s: Three-quarter macro of Satin Sage Enamel Dewdrop + sweeping studio reflection
    // 1.2 - 2.6s: Camera pulls back; Task widget emerges; Focus & Note separate (on tablet/desktop)
    // 2.6 - 3.6s: Synchronized task completion (checkbox fills, check draws, strikethrough, count 4 -> 3)
    // 3.6 - 5.5s: Physical Dewdrop shrinks & glides into the Main Task Widget's "Inbox" header emblem!
    const s1Sweep = seg(ct, 0, 1.2);
    const reveal = ioEase(seg(ct, 1.15, 2.55));
    const pMain = springEase(seg(ct, 1.25, 2.35));
    const pFocus = springEase(seg(ct, 1.38, 2.48));
    const pNote = springEase(seg(ct, 1.48, 2.58));
    const interact = clamp(seg(ct, 2.6, 3.6));
    const transformToApp = ioEase(seg(ct, 3.6, 5.25));

    // Studio key light sweeps gently during Scene 1
    keyLight.position.set(mix(-4.8, -2.6, s1Sweep), mix(5.8, 5.1, s1Sweep), 6.5);

    // Target header-emblem slot inside mainCard: (-1.01, +1.33, +0.06) in mainCard local space
    const emblemX = -1.01;
    const emblemY = 1.33;
    const emblemZ = 0.065;

    if (tier === "mobile") {
      // Dedicated Mobile Sequential Composition (one complete widget at a time, zero clipped fragments)
      const targetMainZ = computeFittedCameraZ(1.22, 1.56, 0.15, 30, aspect, 0.88, 0.88);
      const macroPos = new THREE.Vector3(-0.55, -0.05, 4.1);
      const widePos = new THREE.Vector3(0, 0, targetMainZ);
      camera.position.lerpVectors(macroPos, widePos, reveal);
      camera.lookAt(0, 0, 0);

      // Mobile view switching (0=tasks, 1=focus, 2=note)
      const viewIdx = mobileSwitchSpring.value;
      const showTasks = activeMobileView === "tasks" || Math.abs(viewIdx - 0) < 0.95;
      const showFocus = ct > 1.5 && (activeMobileView === "focus" || Math.abs(viewIdx - 1) < 0.95);
      const showNote = ct > 1.5 && (activeMobileView === "note" || Math.abs(viewIdx - 2) < 0.95);

      mainCard.group.visible = showTasks && ct > 1.05;
      focusCard.group.visible = showFocus && Math.abs(viewIdx - 1) < 0.9;
      noteCard.group.visible = showNote && Math.abs(viewIdx - 2) < 0.9;

      const slideX = (idx: number) => (idx - viewIdx) * 3.4;

      mainCard.group.position.set(slideX(0), mix(-0.18, 0, pMain), mix(-0.8, 0, pMain));
      mainCard.group.scale.setScalar(0.96);
      mainCard.group.rotation.set(0, mix(0.14, 0, pMain), 0);

      focusCard.group.position.set(slideX(1), 0, 0);
      focusCard.group.scale.setScalar(1.02);
      focusCard.group.rotation.set(0, 0, 0);

      noteCard.group.position.set(slideX(2), 0, 0);
      noteCard.group.scale.setScalar(1.05);
      noteCard.group.rotation.set(0, 0, 0);

      // Droplet: macro intro -> supporting upper-left -> transforms into Inbox header emblem
      const startDropPos = new THREE.Vector3(0, 0.05, 0.65);
      const midDropPos = new THREE.Vector3(-0.6, 1.0, 0.5);
      const endDropPos = new THREE.Vector3(emblemX * 0.96 + slideX(0), emblemY * 0.96, emblemZ);

      const dPos = new THREE.Vector3().lerpVectors(startDropPos, midDropPos, reveal);
      dPos.lerp(endDropPos, transformToApp);
      dropletMesh.visible = activeMobileView === "tasks" || ct < 3.6;
      dropletMesh.position.copy(dPos);
      dropletMesh.scale.setScalar(
        mix(mix(0.88, 0.44, reveal), 0.058, transformToApp) *
          (1 + 0.05 * Math.sin(seg(ct, 2.75, 3.25) * Math.PI)),
      );
      dropletMesh.rotation.set(
        mix(-0.18, 0, reveal * 0.6 + transformToApp * 0.4),
        mix(0.48, 0, reveal * 0.55 + transformToApp * 0.45),
        mix(-0.04, 0, transformToApp),
      );
    } else {
      // Desktop (w >= 1024) vs Dedicated Tablet (600 <= w < 1024)
      const isTablet = tier === "tablet";
      const mainScale = isTablet ? 0.95 : 1.0;
      const secScale = isTablet ? 0.78 : 0.9;
      const sepX = isTablet ? 2.15 : 2.48;
      const rotY = isTablet ? 0.13 : 0.1;

      // World half-width/half-height of settled 3-widget composition (+ parallax safety)
      const totalHalfW = sepX + (2.08 * secScale) / 2 + 0.22;
      const totalHalfH = (3.04 * mainScale) / 2 + 0.16;
      const fittedZ = computeFittedCameraZ(
        totalHalfW,
        totalHalfH,
        0.18,
        30,
        aspect,
        isTablet ? 0.92 : 0.9,
        0.9,
      );

      const macroPos = new THREE.Vector3(-0.85, -0.08, 3.6);
      const widePos = new THREE.Vector3(0, 0, fittedZ);
      camera.position.lerpVectors(macroPos, widePos, reveal);
      camera.lookAt(0, 0, -0.1);

      mainCard.group.visible = ct > 1.05;
      focusCard.group.visible = ct > 1.15;
      noteCard.group.visible = ct > 1.25;

      mainCard.group.position.set(0, mix(-0.22, 0, pMain), mix(-1.1, 0, pMain));
      mainCard.group.scale.setScalar(mainScale);
      mainCard.group.rotation.set(0, mix(0.14, 0, pMain), 0);

      focusCard.group.position.set(
        mix(-0.25, -sepX, pFocus),
        mix(-0.3, -0.08, pFocus),
        mix(-1.5, -0.36, pFocus),
      );
      focusCard.group.scale.setScalar(secScale);
      focusCard.group.rotation.set(0, mix(-0.2, rotY, pFocus), 0);

      noteCard.group.position.set(
        mix(0.25, sepX, pNote),
        mix(-0.3, 0.06, pNote),
        mix(-1.5, -0.36, pNote),
      );
      noteCard.group.scale.setScalar(secScale);
      noteCard.group.rotation.set(0, mix(0.2, -rotY, pNote), 0);

      // Droplet: macro 3/4 -> emerges -> glides smoothly into Main Task Widget's Inbox header emblem
      const startDropPos = new THREE.Vector3(0, 0.08, 0.65);
      const midDropPos = new THREE.Vector3(-1.35, 1.05, 0.55);
      const endDropPos = new THREE.Vector3(emblemX * mainScale, emblemY * mainScale, emblemZ);

      const dPos = new THREE.Vector3().lerpVectors(startDropPos, midDropPos, reveal);
      dPos.lerp(endDropPos, transformToApp);
      dropletMesh.visible = true;
      dropletMesh.position.copy(dPos);

      const pulse = 1 + 0.06 * Math.sin(seg(ct, 2.75, 3.25) * Math.PI);
      dropletMesh.scale.setScalar(
        mix(mix(1.06, 0.48, reveal), 0.06 * mainScale, transformToApp) * pulse,
      );
      dropletMesh.rotation.set(
        mix(-0.18, 0, reveal * 0.5 + transformToApp * 0.5),
        mix(0.48, 0, reveal * 0.5 + transformToApp * 0.5),
        mix(-0.04, 0, transformToApp),
      );
    }

    // Synchronized task completion (4 left -> 3 left)
    dynamicMain.update(interact, interact >= 0.55 ? "3 left" : "4 left");

    // Restrained pointer parallax (<= 2.6 deg) on desktop/tablet
    const pScale = tier === "mobile" ? 0 : 1;
    rig.rotation.y = pxSpring.value * 0.044 * pScale;
    rig.rotation.x = -pySpring.value * 0.032 * pScale;

    renderer.render(scene, camera);
  };

  // Phase 4: Async shader pre-compilation before revealing the WebGL canvas
  if (import.meta.env.DEV) performance.mark("h3d-compile-start");
  if (typeof renderer.compileAsync === "function") {
    await renderer.compileAsync(scene, camera);
  }
  if (import.meta.env.DEV) performance.measure("h3d-compile", "h3d-compile-start");
  await nextFrame();
  if (import.meta.env.DEV) performance.mark("h3d-render0-start");
  drawFrame(0);
  if (import.meta.env.DEV) performance.measure("h3d-render0", "h3d-render0-start");
  canvas.style.opacity = "1";
  poster.classList.add("is-enhanced");

  const tick = (now: number) => {
    if (disposed) return;

    const dt = Math.min((now - lastPerf) / 1000, 0.05);
    lastPerf = now;

    let needsMore = false;
    if (playing) {
      currentTime = Math.min(DURATION, currentTime + dt);
      if (currentTime >= DURATION) {
        playing = false;
        settled = true;
        onSettled?.();
      } else {
        needsMore = true;
      }
      onStateChange?.({ playing, settled, progress: currentTime / DURATION });
    }

    if (!pxSpring.isSettled() || !pySpring.isSettled()) {
      pxSpring.step(dt);
      pySpring.step(dt);
      needsMore = true;
    }

    if (!mobileSwitchSpring.isSettled()) {
      mobileSwitchSpring.step(dt);
      needsMore = true;
    }

    if (isVisible && !document.hidden) {
      drawFrame(currentTime);
    }

    if (needsMore && isVisible && !document.hidden) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  };

  const ensureLoop = () => {
    if (!rafId && !disposed && isVisible && !document.hidden) {
      lastPerf = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };

  ensureLoop();

  const onPointerMove = (e: PointerEvent) => {
    if (!finePointer || disposed) return;
    const rect = stage.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pxSpring.setTarget(clamp(nx, -1, 1), "follow");
    pySpring.setTarget(clamp(ny, -1, 1), "follow");
    ensureLoop();
  };

  const onPointerLeave = () => {
    pxSpring.setTarget(0, "settle");
    pySpring.setTarget(0, "settle");
    ensureLoop();
  };

  if (finePointer) {
    stage.addEventListener("pointermove", onPointerMove, { passive: true });
    stage.addEventListener("pointerleave", onPointerLeave, { passive: true });
  }

  const ro = new ResizeObserver(() => {
    updateSize();
    drawFrame(currentTime);
  });
  ro.observe(stage);

  const io = new IntersectionObserver(
    (entries) => {
      isVisible = Boolean(entries[0]?.isIntersecting);
      if (isVisible) ensureLoop();
    },
    { threshold: 0.02 },
  );
  io.observe(stage);

  const onVisibility = () => {
    if (!document.hidden && isVisible) ensureLoop();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    playing = false;
    canvas.style.opacity = "0";
    poster.classList.remove("is-enhanced");
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  const controller: Hero3DController = {
    replay() {
      currentTime = 0;
      playing = true;
      settled = false;
      activeMobileView = "tasks";
      mobileSwitchSpring.snap(0);
      onStateChange?.({ playing: true, settled: false, progress: 0 });
      ensureLoop();
    },
    skip() {
      currentTime = DURATION;
      playing = false;
      settled = true;
      drawFrame(DURATION);
      onSettled?.();
      onStateChange?.({ playing: false, settled: true, progress: 1 });
    },
    setMobileView(view: MobileProductView) {
      activeMobileView = view;
      const idx = view === "tasks" ? 0 : view === "focus" ? 1 : 2;
      mobileSwitchSpring.setTarget(idx, "settle");
      if (!settled && currentTime < DURATION) {
        currentTime = DURATION;
        playing = false;
        settled = true;
        onStateChange?.({ playing: false, settled: true, progress: 1 });
      }
      ensureLoop();
    },
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("webglcontextlost", onContextLost);

      dropletGeo.dispose();
      dropletMat.dispose();
      cardEdgeMat.dispose();
      mainCard.slabGeo.dispose();
      mainCard.faceGeo.dispose();
      mainCard.faceMat.dispose();
      focusCard.slabGeo.dispose();
      focusCard.faceGeo.dispose();
      focusCard.faceMat.dispose();
      noteCard.slabGeo.dispose();
      noteCard.faceGeo.dispose();
      noteCard.faceMat.dispose();
      dynamicMain.dispose();
      texFocus.dispose();
      texNote.dispose();
      envTex?.dispose();
      renderer.dispose();
    },
  };

  if (import.meta.env.DEV || import.meta.env.PUBLIC_HERO3D_TEST === "1") {
    const projectObjectBounds = (obj: THREE.Object3D) => {
      if (!obj.visible) return null;
      const box = new THREE.Box3().setFromObject(obj);
      if (box.isEmpty()) return null;
      const pts = [
        new THREE.Vector3(box.min.x, box.min.y, box.min.z),
        new THREE.Vector3(box.min.x, box.min.y, box.max.z),
        new THREE.Vector3(box.min.x, box.max.y, box.min.z),
        new THREE.Vector3(box.min.x, box.max.y, box.max.z),
        new THREE.Vector3(box.max.x, box.min.y, box.min.z),
        new THREE.Vector3(box.max.x, box.min.y, box.max.z),
        new THREE.Vector3(box.max.x, box.max.y, box.min.z),
        new THREE.Vector3(box.max.x, box.max.y, box.max.z),
      ];
      let minX = 1;
      let maxX = 0;
      let minY = 1;
      let maxY = 0;
      for (const p of pts) {
        p.project(camera);
        const nx = (p.x + 1) * 0.5;
        const ny = (1 - p.y) * 0.5;
        minX = Math.min(minX, nx);
        maxX = Math.max(maxX, nx);
        minY = Math.min(minY, ny);
        maxY = Math.max(maxY, ny);
      }
      return { minX, maxX, minY, maxY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
    };

    (window as unknown as Record<string, unknown>).__hero3dTest = {
      skip: () => controller.skip(),
      setMobileView: (v: MobileProductView) => {
        controller.setMobileView(v);
        const idx = v === "tasks" ? 0 : v === "focus" ? 1 : 2;
        mobileSwitchSpring.snap(idx);
        drawFrame(DURATION);
      },
      getProjectedBounds() {
        scene.updateMatrixWorld(true);
        camera.updateMatrixWorld(true);
        return {
          tier: getTier(stage.clientWidth),
          width: stage.clientWidth,
          height: stage.clientHeight,
          settled,
          droplet: projectObjectBounds(dropletMesh),
          main: projectObjectBounds(mainCard.group),
          focus: projectObjectBounds(focusCard.group),
          note: projectObjectBounds(noteCard.group),
        };
      },
    };
  }

  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).d3Motion = {
      duration: DURATION,
      fps: 60,
      width: canvas.width,
      height: canvas.height,
      renderAt(t: number) {
        playing = false;
        currentTime = clamp(t, 0, DURATION);
        drawFrame(currentTime);
        return true;
      },
      setMobileView: (v: MobileProductView) => controller.setMobileView(v),
    };
  }

  return controller;
}
