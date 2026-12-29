import { ExtrudeGeometry, Path, Shape } from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Creates a rounded, beveled extruded physical slab centered at (0, 0, 0).
 */
export function createRoundedSlabGeometry(
  w: number,
  h: number,
  radius: number,
  depth = 0.08,
  bevelSize = 0.022,
): ExtrudeGeometry {
  const s = new Shape();
  const r = Math.min(radius, w * 0.45, h * 0.45);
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
    bevelThickness: bevelSize,
    bevelSegments: 4,
    curveSegments: 12,
  });
  raw.translate(0, 0, -depth / 2);
  const smooth = mergeVertices(raw, 1e-4) as ExtrudeGeometry;
  smooth.computeVertexNormals();
  raw.dispose();
  return smooth;
}

/**
 * Creates a miniature extruded 3D Dewdrop mark matching assets/brand/logo.svg
 * for the Completion workspace composition.
 */
export function createMiniDewdropLogoGeometry(scale = 0.018): ExtrudeGeometry {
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
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.026,
    bevelSize: 0.022,
    bevelSegments: 4,
    curveSegments: 22,
  });
  raw.translate(0, 0, -0.06);
  const smooth = mergeVertices(raw, 1e-4) as ExtrudeGeometry;
  smooth.computeVertexNormals();
  raw.dispose();
  return smooth;
}
