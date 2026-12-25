import {
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Path,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Shape,
  type Material,
  type Texture,
  type WebGLRenderer,
} from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Generates the exact Dewdrop silhouette and V-checkmark hole from logo.svg.
 * Centered at (0,0) with Y-up coordinates.
 */
export function createDewdropLogoGeometry(
  scale = 0.055,
  detail: "mobile" | "desktop" = "desktop",
): ExtrudeGeometry {
  const s = new Shape();
  const p = (x: number, y: number): [number, number] => [(x - 32) * scale, (32 - y) * scale];

  const [x0, y0] = p(32, 4);
  s.moveTo(x0, y0);
  s.bezierCurveTo(...p(32, 4), ...p(54, 27), ...p(54, 40.5));
  s.bezierCurveTo(...p(54, 51.8), ...p(44.15, 60), ...p(32, 60));
  s.bezierCurveTo(...p(19.85, 60), ...p(10, 51.8), ...p(10, 40.5));
  s.bezierCurveTo(...p(10, 27), ...p(32, 4), ...p(32, 4));

  // Inner check cutout: M21.5 39.5 L28.8 46.8 L43 32.2 (stroke-width 5.8, round caps)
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
  const arcSteps = 10;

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

  const geo = new ExtrudeGeometry(s, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.065,
    bevelSize: 0.055,
    bevelSegments: detail === "mobile" ? 4 : 5,
    curveSegments: detail === "mobile" ? 20 : 24,
  });
  geo.translate(0, 0, -0.14);
  const smoothGeo = mergeVertices(geo, 1e-4) as ExtrudeGeometry;
  smoothGeo.computeVertexNormals();
  geo.dispose();
  return smoothGeo;
}

export type LogoMaterialStudy = "satin-enamel" | "polished-ceramic" | "sea-glass";

export function createDewdropLogoMaterial(study: LogoMaterialStudy): MeshPhysicalMaterial {
  if (import.meta.env.DEV && study === "polished-ceramic") {
    return new MeshPhysicalMaterial({
      color: new Color("#3b6d5e"),
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      ior: 1.54,
      reflectivity: 0.85,
      envMapIntensity: 0.65,
    });
  }
  if (import.meta.env.DEV && study === "sea-glass") {
    return new MeshPhysicalMaterial({
      color: new Color("#4f8776"),
      roughness: 0.32,
      metalness: 0.0,
      transmission: 0.42,
      thickness: 0.65,
      attenuationColor: new Color("#29473f"),
      attenuationDistance: 0.9,
      clearcoat: 0.45,
      clearcoatRoughness: 0.24,
      ior: 1.51,
      envMapIntensity: 0.72,
    });
  }
  // Default / Study A: Satin sage enamel — rich authentic Dewdrop sage with soft satin sheen & crisp bevel highlights
  return new MeshPhysicalMaterial({
    color: new Color("#366758"),
    roughness: 0.25,
    metalness: 0.05,
    clearcoat: 0.8,
    clearcoatRoughness: 0.14,
    ior: 1.5,
    reflectivity: 0.78,
    sheen: 0.28,
    sheenRoughness: 0.4,
    sheenColor: new Color("#96c4b5"),
    envMapIntensity: 0.7,
  });
}

export function createGalleryStudioEnv(renderer: WebGLRenderer): Texture {
  const envScene = new Scene();
  // Balanced neutral studio room so sage enamel keeps rich saturation and bevel contrast against pure white
  envScene.background = new Color("#7f8784");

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

  // Controlled studio softboxes + crisp rim strips for bevel highlights
  addPanel(-5.5, 7, 5, 8, 3.5, "#ffffff", 3.1);
  addPanel(7, 2.5, 4.5, 2.2, 8, "#eef6f3", 2.3);
  addPanel(-6.5, -2, 3, 2, 7, "#e8eef4", 1.7);
  addPanel(0, -6.5, 5, 8, 1.6, "#ffffff", 1.3);
  addPanel(2.5, 3.5, 8.5, 1.4, 4.5, "#ffffff", 2.7);
  addPanel(0, 5.5, -5, 9, 2.2, "#d8ebe4", 2.0);

  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.025);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry.dispose();
      (obj.material as Material).dispose();
    }
  });
  return rt.texture;
}
