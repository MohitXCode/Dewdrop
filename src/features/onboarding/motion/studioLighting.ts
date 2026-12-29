import {
  AmbientLight,
  Color,
  DirectionalLight,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  type Material,
  type Texture,
  type WebGLRenderer,
} from "three";

export type StudioTheme = "light" | "dark";

export interface StudioLightRig {
  ambient: AmbientLight;
  key: DirectionalLight;
  rim: DirectionalLight;
  fill: DirectionalLight;
  applyTheme: (theme: StudioTheme) => void;
  updateDrift: (t: number) => void;
  dispose: () => void;
}

/**
 * Generates a balanced 6-panel studio environment map for realistic bevel
 * reflections on Satin Sage Enamel, soft-touch ceramic, and keycap surfaces.
 */
export function createOnboardingStudioEnv(renderer: WebGLRenderer): Texture {
  const envScene = new Scene();
  envScene.background = new Color("#848c89");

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

  addPanel(-5.5, 7, 5, 8, 3.5, "#ffffff", 2.9);
  addPanel(7, 2.5, 4.5, 2.2, 8, "#eef6f3", 2.2);
  addPanel(-6.5, -2, 3, 2, 7, "#e8eef4", 1.6);
  addPanel(0, -6.5, 5, 8, 1.6, "#ffffff", 1.3);
  addPanel(2.5, 3.5, 8.5, 1.4, 4.5, "#ffffff", 2.5);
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

export function createStudioLightRig(scene: Scene, initialTheme: StudioTheme): StudioLightRig {
  const ambient = new AmbientLight("#ffffff", 0.48);
  const key = new DirectionalLight("#ffffff", 1.18);
  key.position.set(-4.0, 5.2, 6.4);
  const rim = new DirectionalLight("#d8eee6", 0.92);
  rim.position.set(4.4, 2.8, -3.5);
  const fill = new DirectionalLight("#eef4fa", 0.46);
  fill.position.set(3.4, -2.8, 4.2);

  scene.add(ambient, key, rim, fill);

  const applyTheme = (theme: StudioTheme) => {
    if (theme === "dark") {
      ambient.intensity = 0.54;
      key.intensity = 1.24;
      rim.color.set("#c5e8db");
      rim.intensity = 1.18;
      fill.intensity = 0.52;
    } else {
      ambient.intensity = 0.44;
      key.intensity = 1.15;
      rim.color.set("#d8eee6");
      rim.intensity = 0.88;
      fill.intensity = 0.44;
    }
  };

  applyTheme(initialTheme);

  return {
    ambient,
    key,
    rim,
    fill,
    applyTheme,
    updateDrift(t: number) {
      key.position.x = -4.0 + Math.sin((2 * Math.PI * t) / 11) * 0.9;
      key.position.y = 5.2 + Math.cos((2 * Math.PI * t) / 15) * 0.4;
    },
    dispose() {
      scene.remove(ambient, key, rim, fill);
    },
  };
}
