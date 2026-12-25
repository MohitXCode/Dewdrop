import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from "three";

export interface DynamicTaskWidgetHandle {
  texture: CanvasTexture;
  update(completedProgress: number, countText: string): void;
  dispose(): void;
}

/**
 * Renders a crisp 2x-resolution dynamic Dewdrop Task Widget texture.
 * Used with MeshBasicMaterial({ toneMapped: false }) so whites, borders,
 * typography, and sage accents match the native Windows app 1:1 with zero washout.
 */
export function createDynamicTaskWidgetTexture(): DynamicTaskWidgetHandle {
  const W = 720;
  const H = 920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;

  let lastKey = "";

  const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };

  const update = (completedProgress: number, countText: string) => {
    const p = Math.max(0, Math.min(1, completedProgress));
    const bucket = Math.round(p * 30);
    const key = `${bucket}|${countText}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.clearRect(0, 0, W, H);

    // Outer card (#ffffff, subtle #d6d6d6 border)
    ctx.fillStyle = "#ffffff";
    drawRoundRect(4, 4, W - 8, H - 8, 36);
    ctx.fill();
    ctx.strokeStyle = "#d6d6d6";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Header row — subtle placeholder ring at (52, 56) where the 3D Dewdrop mark lands at t=5.5s
    ctx.strokeStyle = "#e2eae6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(52, 56, 15, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#1d1d1f";
    ctx.font = '600 28px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("Inbox", 80, 57);

    // Count pill (synchronized 4 -> 3)
    const isDone = p >= 0.55;
    ctx.fillStyle = isDone ? "#e7f3ee" : "#f5f5f7";
    drawRoundRect(W - 144, 34, 108, 44, 22);
    ctx.fill();
    ctx.strokeStyle = isDone ? "#467a6b" : "#e0e0e4";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = isDone ? "#29473f" : "#424245";
    ctx.font = '600 22px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(countText, W - 90, 57);

    // Composer bar
    ctx.fillStyle = "#f5f5f7";
    drawRoundRect(32, 104, W - 64, 72, 18);
    ctx.fill();
    ctx.fillStyle = "#707070";
    ctx.font = '400 24px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("+  Add a task…", 58, 141);

    // Task 1 (animated completion target!)
    const row1Y = 204;
    ctx.fillStyle = p > 0.05 && p < 0.95 ? "#f1f8f5" : "#ffffff";
    drawRoundRect(32, row1Y, W - 64, 128, 20);
    ctx.fill();
    ctx.strokeStyle = isDone ? "#b7d3c9" : "#e6e6e8";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Checkbox circle
    const chkX = 68;
    const chkY = row1Y + 46;
    ctx.beginPath();
    ctx.arc(chkX, chkY, 17, 0, Math.PI * 2);
    if (p > 0.05) {
      ctx.fillStyle = `rgba(70, 122, 107, ${Math.min(1, p * 1.4)})`;
      ctx.fill();
    }
    ctx.strokeStyle = "#467a6b";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Animated checkmark inside circle
    if (p > 0.25) {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.globalAlpha = Math.min(1, (p - 0.25) * 2);
      ctx.beginPath();
      ctx.moveTo(chkX - 7, chkY + 1);
      ctx.lineTo(chkX - 1.5, chkY + 6.5);
      ctx.lineTo(chkX + 8, chkY - 5);
      ctx.stroke();
      ctx.restore();
    }

    // Task 1 title + strikethrough
    const titleAlpha = 1 - p * 0.48;
    ctx.save();
    ctx.globalAlpha = titleAlpha;
    ctx.fillStyle = "#1d1d1f";
    ctx.font = '500 26px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "left";
    const t1 = "Review design proposal";
    ctx.fillText(t1, 106, row1Y + 47);
    if (p > 0.35) {
      const w = ctx.measureText(t1).width * Math.min(1, (p - 0.35) / 0.5);
      ctx.strokeStyle = "#1d1d1f";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(106, row1Y + 47);
      ctx.lineTo(106 + w, row1Y + 47);
      ctx.stroke();
    }
    ctx.restore();

    // Task 1 metadata chips
    ctx.fillStyle = "#b64400";
    ctx.font = '600 19px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillText("● High", 106, row1Y + 90);
    ctx.fillStyle = "#707070";
    ctx.font = '400 19px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillText("Tomorrow  ·  2 files  ·  #design", 190, row1Y + 90);

    // Static clean rows 2, 3, 4, 5
    const rows = [
      {
        title: "Prepare project roadmap",
        meta: "● Med  ·  Sun  ·  2h 55m  ·  #roadmap",
        done: false,
      },
      { title: "Morning planning", meta: "Inbox  ·  09:00 AM", done: false },
      { title: "Read 20 pages", meta: "● Low  ·  #reading", done: false },
      { title: "Finalize release checklist", meta: "Completed", done: true },
    ];

    rows.forEach((row, idx) => {
      const ry = 352 + idx * 124;
      ctx.fillStyle = "#ffffff";
      drawRoundRect(32, ry, W - 64, 106, 20);
      ctx.fill();
      ctx.strokeStyle = "#ececef";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(68, ry + 40, 16, 0, Math.PI * 2);
      if (row.done) {
        ctx.fillStyle = "#467a6b";
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(61, ry + 41);
        ctx.lineTo(66, ry + 46);
        ctx.lineTo(76, ry + 35);
        ctx.stroke();
      } else {
        ctx.strokeStyle = "#86868b";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      ctx.save();
      if (row.done) ctx.globalAlpha = 0.52;
      ctx.fillStyle = "#1d1d1f";
      ctx.font = '500 25px "Inter", "Segoe UI", system-ui, sans-serif';
      ctx.fillText(row.title, 106, ry + 40);
      ctx.fillStyle = "#707070";
      ctx.font = '400 19px "Inter", "Segoe UI", system-ui, sans-serif';
      ctx.fillText(row.meta, 106, ry + 78);
      ctx.restore();
    });

    // Footer status
    ctx.fillStyle = "#707070";
    ctx.font = '500 19px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = "right";
    ctx.fillText(isDone ? "Clear completed (2)" : "Clear completed (1)", W - 40, H - 36);

    texture.needsUpdate = true;
  };

  update(0, "4 left");

  return {
    texture,
    update,
    dispose() {
      texture.dispose();
    },
  };
}
