import {
  ACESFilmicToneMapping,
  AmbientLight,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Path,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Shape,
  SRGBColorSpace,
  WebGLRenderer,
  type Material,
  type PerspectiveCamera,
  type Texture,
  type Vector3,
} from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type StudioTheme = "light" | "dark";

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const mix = (a: number, b: number, p: number): number => a + (b - a) * p;
export const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));

export const softEase = (p: number): number => {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const f = (q: number) => 1 - Math.exp(-7 * q) * (1 + 7 * q);
  return f(p) / f(1);
};

const sprRaw = (p: number): number =>
  1 - Math.exp(-6.5 * p) * (Math.cos(9.86 * p) + (6.5 / 9.86) * Math.sin(9.86 * p));

export const springEase = (p: number): number => (p <= 0 ? 0 : p >= 1 ? 1 : sprRaw(p) / sprRaw(1));

export const ioEase = (p: number): number => {
  const q = clamp01(p);
  return q < 0.5 ? 16 * q ** 5 : 1 - Math.pow(-2 * q + 2, 5) / 2;
};

export const expoEase = (p: number): number =>
  p <= 0 ? 0 : p >= 1 ? 1 : (1 - Math.pow(2, -10 * p)) / (1 - Math.pow(2, -10));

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

export function createStudioRenderer(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): WebGLRenderer {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  return renderer;
}

export function createStudioEnvironment(renderer: WebGLRenderer, theme: StudioTheme): Texture {
  const envScene = new Scene();
  envScene.background = new Color(theme === "dark" ? "#3c4347" : "#868e8b");

  const addPanel = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    color: string,
    intensity: number,
  ) => {
    const mat = new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(intensity),
      side: DoubleSide,
    });
    const mesh = new Mesh(new PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  addPanel(-5.5, 7, 5, 8, 3.5, "#ffffff", theme === "dark" ? 2.4 : 2.9);
  addPanel(7, 2.5, 4.5, 2.2, 8, "#eef6f3", theme === "dark" ? 2.0 : 2.2);
  addPanel(-6.5, -2, 3, 2, 7, "#e8eef4", 1.5);
  addPanel(0, -6.5, 5, 8, 1.6, "#ffffff", 1.2);
  addPanel(2.5, 3.5, 8.5, 1.4, 4.5, "#ffffff", 2.3);
  addPanel(0, 5.5, -5, 9, 2.2, "#d8ebe4", theme === "dark" ? 2.4 : 1.9);

  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.028);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry.dispose();
      (obj.material as Material).dispose();
    }
  });
  return rt.texture;
}

export interface StudioLights {
  ambient: AmbientLight;
  key: DirectionalLight;
  rim: DirectionalLight;
  fill: DirectionalLight;
}

export function createStudioLights(scene: Scene, theme: StudioTheme): StudioLights {
  const ambient = new AmbientLight("#ffffff", theme === "dark" ? 0.45 : 0.38);
  const key = new DirectionalLight("#ffffff", theme === "dark" ? 1.28 : 1.18);
  key.position.set(-3.8, 5.2, 6.2);
  const rim = new DirectionalLight(
    theme === "dark" ? "#c3e7da" : "#d5ebe3",
    theme === "dark" ? 1.2 : 0.92,
  );
  rim.position.set(4.5, 2.8, -3.5);
  const fill = new DirectionalLight("#eef4fa", 0.46);
  fill.position.set(3.5, -3, 4);
  scene.add(ambient, key, rim, fill);
  return { ambient, key, rim, fill };
}

export function applyStudioLightingTheme(lights: StudioLights, theme: StudioTheme): void {
  if (theme === "dark") {
    lights.ambient.intensity = 0.45;
    lights.key.intensity = 1.28;
    lights.rim.color.set("#c3e7da");
    lights.rim.intensity = 1.2;
    lights.fill.intensity = 0.48;
  } else {
    lights.ambient.intensity = 0.38;
    lights.key.intensity = 1.18;
    lights.rim.color.set("#d5ebe3");
    lights.rim.intensity = 0.92;
    lights.fill.intensity = 0.45;
  }
}

/**
 * Creates a smooth, beveled 3D rounded rectangular slab centered at (0,0,0).
 */
export function createRoundedSlabGeometry(
  w: number,
  h: number,
  radius: number,
  depth = 0.14,
  bevelSize = 0.032,
  bevelThickness = 0.036,
): ExtrudeGeometry {
  const s = new Shape();
  const r = Math.min(radius, w / 2 - 0.01, h / 2 - 0.01);
  const x = -w / 2;
  const y = -h / 2;

  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);

  const raw = new ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize,
    bevelThickness,
    bevelSegments: 5,
    curveSegments: 16,
  });
  raw.translate(0, 0, -depth / 2);
  const smooth = mergeVertices(raw, 1e-4) as ExtrudeGeometry;
  smooth.computeVertexNormals();
  raw.dispose();
  return smooth;
}

/**
 * Creates a parametric mechanical keycap with tapered sidewalls, rounded corners,
 * a sculpted concave top dish, and a lower bevel, oriented with Y up (+Y = top face).
 */
export function createKeycapGeometry(width: number, depth: number, height = 0.34): BufferGeometry {
  const nx = 18;
  const nz = 14;
  const ny = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  const halfW = width / 2;
  const halfD = depth / 2;
  const topScaleX = 0.84;
  const topScaleZ = 0.82;
  const cornerR = Math.min(halfW, halfD) * 0.24;

  // Rounded-rectangle radial clamp helper
  const roundXY = (u: number, v: number, hw: number, hd: number, r: number): [number, number] => {
    const ix = Math.max(0, hw - r);
    const iz = Math.max(0, hd - r);
    const px = u * hw;
    const pz = v * hd;
    const cx = Math.max(-ix, Math.min(ix, px));
    const cz = Math.max(-iz, Math.min(iz, pz));
    const dx = px - cx;
    const dz = pz - cz;
    const len = Math.hypot(dx, dz);
    if (len > r && len > 1e-5) {
      return [cx + (dx / len) * r, cz + (dz / len) * r];
    }
    return [px, pz];
  };

  // Build ring layers from base (y=0) to top lip (y=height)
  const rings: number[][] = [];
  const ringCount = ny + 1;
  const perimCount = (nx + nz) * 2;

  for (let iy = 0; iy < ringCount; iy++) {
    const ty = iy / ny;
    // Lower bevel flare + smooth sidewall taper
    const bevelIn = ty < 0.14 ? (1 - ty / 0.14) * 0.03 : 0;
    const scaleX = mix(1, topScaleX, Math.pow(ty, 0.9)) - bevelIn;
    const scaleZ = mix(1, topScaleZ, Math.pow(ty, 0.9)) - bevelIn;
    const hw = halfW * scaleX;
    const hd = halfD * scaleZ;
    const yBase = ty * height;
    const ring: number[] = [];

    for (let ip = 0; ip < perimCount; ip++) {
      let u: number;
      let v: number;
      if (ip < nx) {
        u = -1 + (2 * ip) / nx;
        v = -1;
      } else if (ip < nx + nz) {
        u = 1;
        v = -1 + (2 * (ip - nx)) / nz;
      } else if (ip < 2 * nx + nz) {
        u = 1 - (2 * (ip - (nx + nz))) / nx;
        v = 1;
      } else {
        u = -1;
        v = 1 - (2 * (ip - (2 * nx + nz))) / nz;
      }
      const [rx, rz] = roundXY(u, v, hw, hd, cornerR * scaleX);
      // Subtle top edge rounding
      const edgeDrop = ty > 0.88 ? ((ty - 0.88) / 0.12) * 0.012 : 0;
      ring.push(positions.length / 3);
      positions.push(rx, yBase - edgeDrop, rz);
    }
    rings.push(ring);
  }

  // Sidewall quads
  for (let iy = 0; iy < ny; iy++) {
    const r0 = rings[iy];
    const r1 = rings[iy + 1];
    if (!r0 || !r1) continue;
    for (let ip = 0; ip < perimCount; ip++) {
      const next = (ip + 1) % perimCount;
      const a = r0[ip];
      const b = r0[next];
      const c = r1[next];
      const d = r1[ip];
      if (a !== undefined && b !== undefined && c !== undefined && d !== undefined) {
        // The perimeter runs clockwise when viewed from above. Face the walls outward.
        indices.push(a, d, c, a, c, b);
      }
    }
  }

  // Sculpted concave top dish grid
  const topHw = halfW * topScaleX;
  const topHd = halfD * topScaleZ;
  const topGrid: number[][] = [];
  for (let iz = 0; iz <= nz; iz++) {
    const row: number[] = [];
    const v = -1 + (2 * iz) / nz;
    for (let ix = 0; ix <= nx; ix++) {
      const u = -1 + (2 * ix) / nx;
      const [rx, rz] = roundXY(u, v, topHw, topHd, cornerR * topScaleX);
      // Cylindrical/ergonomic concave scoop across X and gentle dip in Z
      const dish = (1 - u * u) * 0.036 * (1 - v * v);
      const y = height - 0.012 - dish;
      row.push(positions.length / 3);
      positions.push(rx, y, rz);
    }
    topGrid.push(row);
  }

  for (let iz = 0; iz < nz; iz++) {
    const row0 = topGrid[iz];
    const row1 = topGrid[iz + 1];
    if (!row0 || !row1) continue;
    for (let ix = 0; ix < nx; ix++) {
      const a = row0[ix];
      const b = row0[ix + 1];
      const c = row1[ix + 1];
      const d = row1[ix];
      if (a !== undefined && b !== undefined && c !== undefined && d !== undefined) {
        indices.push(a, d, c, a, c, b);
      }
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const smooth = mergeVertices(geo, 1e-4);
  smooth.computeVertexNormals();
  geo.dispose();
  return smooth;
}

/**
 * Generates an extruded 3D checkmark from the official Dewdrop checkmark vector path
 * (M21.5 39.5 L28.8 46.8 L43 32.2, rounded caps).
 */
export function createCheckmarkGeometry(scale = 0.04): ExtrudeGeometry {
  const r = 2.6;
  const ax = 21.5,
    ay = 39.5;
  const bx = 28.8,
    by = 46.8;
  const cx = 43.0,
    cy = 32.2;
  const p = (x: number, y: number): [number, number] => [(x - 31.5) * scale, (39.5 - y) * scale];

  const abLen = Math.hypot(bx - ax, by - ay);
  const abUx = (bx - ax) / abLen,
    abUy = (by - ay) / abLen;
  const bcLen = Math.hypot(cx - bx, cy - by);
  const bcUx = (cx - bx) / bcLen,
    bcUy = (cy - by) / bcLen;

  const abInX = abUy,
    abInY = -abUx;
  const abOutX = -abUy,
    abOutY = abUx;
  const bcInX = bcUy,
    bcInY = -bcUx;
  const bcOutX = -bcUy,
    bcOutY = bcUx;

  const innerBx = bx + (abInX + bcInX) * r * 0.72;
  const innerBy = by + (abInY + bcInY) * r * 0.72;
  const outerBx = bx + (abOutX + bcOutX) * r * 0.72;
  const outerBy = by + (abOutY + bcOutY) * r * 0.72;

  const shape = new Shape();
  const arcSteps = 8;

  const angAIn = Math.atan2(abInY, abInX);
  const angAOut = Math.atan2(abOutY, abOutX);
  let deltaA = angAOut - angAIn;
  if (deltaA > 0) deltaA -= Math.PI * 2;

  shape.moveTo(...p(ax + Math.cos(angAIn) * r, ay + Math.sin(angAIn) * r));
  for (let i = 1; i <= arcSteps; i++) {
    const ang = angAIn + (deltaA * i) / arcSteps;
    shape.lineTo(...p(ax + Math.cos(ang) * r, ay + Math.sin(ang) * r));
  }
  shape.lineTo(...p(outerBx, outerBy));

  const angCOut = Math.atan2(bcOutY, bcOutX);
  const angCIn = Math.atan2(bcInY, bcInX);
  let deltaC = angCIn - angCOut;
  if (deltaC > 0) deltaC -= Math.PI * 2;
  for (let i = 0; i <= arcSteps; i++) {
    const ang = angCOut + (deltaC * i) / arcSteps;
    shape.lineTo(...p(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r));
  }
  shape.lineTo(...p(innerBx, innerBy));
  shape.closePath();

  const raw = new ExtrudeGeometry(shape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelSize: 0.02,
    bevelThickness: 0.02,
    bevelSegments: 4,
    curveSegments: 16,
  });
  raw.translate(0, 0, -0.045);
  const smooth = mergeVertices(raw, 1e-4) as ExtrudeGeometry;
  smooth.computeVertexNormals();
  raw.dispose();
  return smooth;
}

/**
 * Creates a miniature version of the official Dewdrop droplet + checkmark geometry
 * for Screen 5 (reusing the exact Polish #01 silhouette & cutout).
 */
export function createMiniDewdropGeometry(scale = 0.022): ExtrudeGeometry {
  const s = new Shape();
  const p = (x: number, y: number): [number, number] => [(x - 32) * scale, (32 - y) * scale];

  const [x0, y0] = p(32, 4);
  s.moveTo(x0, y0);
  s.bezierCurveTo(...p(32, 4), ...p(54, 27), ...p(54, 40.5));
  s.bezierCurveTo(...p(54, 51.8), ...p(44.15, 60), ...p(32, 60));
  s.bezierCurveTo(...p(19.85, 60), ...p(10, 51.8), ...p(10, 40.5));
  s.bezierCurveTo(...p(10, 27), ...p(32, 4), ...p(32, 4));

  const r = 2.85;
  const ax = 21.5,
    ay = 39.5;
  const bx = 28.8,
    by = 46.8;
  const cx = 43.0,
    cy = 32.2;
  const abLen = Math.hypot(bx - ax, by - ay);
  const abUx = (bx - ax) / abLen,
    abUy = (by - ay) / abLen;
  const bcLen = Math.hypot(cx - bx, cy - by);
  const bcUx = (cx - bx) / bcLen,
    bcUy = (cy - by) / bcLen;
  const abInX = abUy,
    abInY = -abUx;
  const abOutX = -abUy,
    abOutY = abUx;
  const bcInX = bcUy,
    bcInY = -bcUx;
  const bcOutX = -bcUy,
    bcOutY = bcUx;
  const innerBx = bx + (abInX + bcInX) * r * 0.72;
  const innerBy = by + (abInY + bcInY) * r * 0.72;
  const outerBx = bx + (abOutX + bcOutX) * r * 0.72;
  const outerBy = by + (abOutY + bcOutY) * r * 0.72;

  const hole = new Path();
  const arcSteps = 8;
  const angAIn = Math.atan2(abInY, abInX);
  const angAOut = Math.atan2(abOutY, abOutX);
  let deltaA = angAOut - angAIn;
  if (deltaA > 0) deltaA -= Math.PI * 2;
  hole.moveTo(...p(ax + Math.cos(angAIn) * r, ay + Math.sin(angAIn) * r));
  for (let i = 1; i <= arcSteps; i++) {
    const ang = angAIn + (deltaA * i) / arcSteps;
    hole.lineTo(...p(ax + Math.cos(ang) * r, ay + Math.sin(ang) * r));
  }
  hole.lineTo(...p(outerBx, outerBy));
  const angCOut = Math.atan2(bcOutY, bcOutX);
  const angCIn = Math.atan2(bcInY, bcInX);
  let deltaC = angCIn - angCOut;
  if (deltaC > 0) deltaC -= Math.PI * 2;
  for (let i = 0; i <= arcSteps; i++) {
    const ang = angCOut + (deltaC * i) / arcSteps;
    hole.lineTo(...p(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r));
  }
  hole.lineTo(...p(innerBx, innerBy));
  hole.closePath();
  s.holes.push(hole);

  const raw = new ExtrudeGeometry(s, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 4,
    curveSegments: 22,
  });
  raw.translate(0, 0, -0.07);
  const smooth = mergeVertices(raw, 1e-4) as ExtrudeGeometry;
  smooth.computeVertexNormals();
  raw.dispose();
  return smooth;
}

export function createProceduralMat(
  color: string,
  opts: {
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    sheen?: number;
    sheenColor?: string;
    envMapIntensity?: number;
  } = {},
): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: new Color(color),
    roughness: opts.roughness ?? 0.28,
    metalness: opts.metalness ?? 0.04,
    clearcoat: opts.clearcoat ?? 0.65,
    clearcoatRoughness: opts.clearcoatRoughness ?? 0.18,
    ior: 1.48,
    reflectivity: 0.72,
    sheen: opts.sheen ?? 0.2,
    sheenRoughness: 0.45,
    sheenColor: new Color(opts.sheenColor ?? "#d7e6e0"),
    envMapIntensity: opts.envMapIntensity ?? 0.65,
  });
}

/**
 * Projects a 3D world-space coordinate to CSS pixel coordinates within a stage container.
 */
export function projectWorldToStage(
  worldPos: Vector3,
  camera: PerspectiveCamera,
  stageWidth: number,
  stageHeight: number,
): { x: number; y: number } {
  const projected = worldPos.clone().project(camera);
  return {
    x: (projected.x * 0.5 + 0.5) * stageWidth,
    y: (-projected.y * 0.5 + 0.5) * stageHeight,
  };
}
