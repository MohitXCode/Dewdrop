import { ExtrudeGeometry, Shape } from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Generates a genuine dimensional 3D rounded-cap checkmark matching Dewdrop's
 * signature mark proportions.
 */
export function createDimensionalCheckmarkGeometry(scale = 0.022): ExtrudeGeometry {
  const s = new Shape();
  const p = (x: number, y: number): [number, number] => [(x - 31) * scale, (39 - y) * scale];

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

  const arcSteps = 8;
  const angAIn = Math.atan2(abInY, abInX);
  const angAOut = Math.atan2(abOutY, abOutX);
  let deltaA = angAOut - angAIn;
  if (deltaA > 0) deltaA -= Math.PI * 2;

  s.moveTo(...p(ax + Math.cos(angAIn) * r, ay + Math.sin(angAIn) * r));
  for (let i = 1; i <= arcSteps; i++) {
    const ang = angAIn + (deltaA * i) / arcSteps;
    s.lineTo(...p(ax + Math.cos(ang) * r, ay + Math.sin(ang) * r));
  }
  s.lineTo(...p(outerBx, outerBy));

  const angCOut = Math.atan2(bcOutY, bcOutX);
  const angCIn = Math.atan2(bcInY, bcInX);
  let deltaC = angCIn - angCOut;
  if (deltaC > 0) deltaC -= Math.PI * 2;

  for (let i = 0; i <= arcSteps; i++) {
    const ang = angCOut + (deltaC * i) / arcSteps;
    s.lineTo(...p(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r));
  }
  s.lineTo(...p(innerBx, innerBy));
  s.closePath();

  const raw = new ExtrudeGeometry(s, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 4,
    curveSegments: 16,
  });
  raw.translate(0, 0, -0.0275);
  const smooth = mergeVertices(raw, 1e-4) as ExtrudeGeometry;
  smooth.computeVertexNormals();
  raw.dispose();
  return smooth;
}
