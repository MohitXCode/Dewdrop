import { WebGLRenderer, Scene, PerspectiveCamera, Mesh, DirectionalLight } from "three";
import {
  createGalleryStudioEnv,
  createDewdropLogoGeometry,
  createDewdropLogoMaterial,
} from "./logo-material";

// Keep the SVG visible while expensive GPU setup yields to input and paint.
function yieldToBrowser() {
  const scheduler = (window as Window & { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return scheduler?.yield?.() ?? new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export async function mountLogo(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
) {
  await yieldToBrowser();
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  renderer.setSize(320, 320, false);
  const scene = new Scene(),
    camera = new PerspectiveCamera(38, 1, 0.1, 30);
  camera.position.z = 5.7;
  await yieldToBrowser();
  scene.environment = createGalleryStudioEnv(renderer);
  await yieldToBrowser();
  const mark = new Mesh(createDewdropLogoGeometry(), createDewdropLogoMaterial("satin-enamel"));
  const key = new DirectionalLight(0xffffff, 2.25);
  key.position.set(-4, 6, 5);
  scene.add(mark, key);
  await yieldToBrowser();
  await renderer.compileAsync(scene, camera);
  if (context.isContextLost()) return;
  host.append(canvas);
  canvas.addEventListener("webglcontextlost", () => canvas.remove());
  return (phase: number) => {
    if (!canvas.isConnected) return;
    mark.rotation.set(
      0.14 * Math.cos(phase),
      -0.33 + 0.48 * Math.sin(phase),
      -0.22 + 0.12 * Math.sin(phase),
    );
    renderer.render(scene, camera);
  };
}
