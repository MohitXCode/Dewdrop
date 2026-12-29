import {
  CanvasTexture,
  ExtrudeGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Shape,
  SRGBColorSpace,
} from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Creates a sculpted physical 3D keycap with beveled sidewalls and rounded corners.
 */
export function createSculptedKeycapGeometry(w: number, h: number, depth = 0.22): ExtrudeGeometry {
  const s = new Shape();
  const r = Math.min(0.09, w * 0.22, h * 0.22);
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
    bevelSize: 0.045,
    bevelThickness: 0.055,
    bevelSegments: 5,
    curveSegments: 10,
  });
  raw.translate(0, 0, -depth / 2);
  const smooth = mergeVertices(raw, 1e-4) as ExtrudeGeometry;
  smooth.computeVertexNormals();
  raw.dispose();
  return smooth;
}

/**
 * Renders a crisp high-DPI keycap legend texture for the sculpted top face.
 */
export function createKeycapLabelTexture(
  label: string,
  isDark: boolean,
  isAccent = false,
  accentHex = "#467a6b",
): CanvasTexture {
  const w = label.length > 4 ? 280 : 192;
  const h = 192;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = isAccent ? accentHex : isDark ? "#2d323b" : "#f7f8fa";
    ctx.beginPath();
    ctx.roundRect(12, 12, w - 24, h - 24, 24);
    ctx.fill();

    ctx.strokeStyle = isAccent
      ? "rgba(255,255,255,0.22)"
      : isDark
        ? "rgba(255,255,255,0.12)"
        : "rgba(0,0,0,0.08)";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = isAccent ? "#ffffff" : isDark ? "#f0f2f5" : "#202124";
    const fontSize = label.length > 5 ? 42 : label.length > 2 ? 50 : 68;
    ctx.font = `600 ${fontSize}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2 + 2);
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}
