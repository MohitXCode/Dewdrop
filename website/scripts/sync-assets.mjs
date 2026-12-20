import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "../..");
const outDir = resolve(__dirname, "../public/brand");

mkdirSync(outDir, { recursive: true });

const files = [
  ["assets/brand/logo.svg", "logo.svg"],
  ["assets/brand/logo-flat.svg", "logo-flat.svg"],
  ["assets/brand/logo-dark.svg", "logo-dark.svg"],
  ["assets/brand/social-preview.png", "social-preview.png"],
  ["assets/brand/apple-touch-icon.png", "apple-touch-icon.png"],
  ["src-tauri/icons/32x32.png", "favicon-32.png"],
  ["public/favicon.svg", "favicon.svg"],
  ["docs/assets/preview-light.png", "preview-light.png"],
  ["docs/assets/preview-dark.png", "preview-dark.png"],
];

for (const [srcRel, destName] of files) {
  copyFileSync(resolve(rootDir, srcRel), resolve(outDir, destName));
}
