// Reuse the actual context so unsupported devices never fetch the Three.js bundle.
export async function loadLogo(host: HTMLElement) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const { mountLogo } = await import("./hero3d");
  return mountLogo(host, canvas, context);
}
