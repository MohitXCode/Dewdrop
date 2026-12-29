/**
 * Dewdrop Onboarding Motion Tokens
 * Combines D3 Motion Pro spring physics & deterministic time helpers,
 * Atlas Stripe Motion segmented choreography, and Press Play Motion easing.
 */

export const clamp = (v: number, min = 0, max = 1): number => Math.min(max, Math.max(min, v));

export const mix = (a: number, b: number, p: number): number => a + (b - a) * p;

export const seg = (t: number, start: number, end: number): number =>
  end <= start ? (t >= end ? 1 : 0) : clamp((t - start) / (end - start));

/** Critically damped ease (zero overshoot, zero start velocity) — ideal for fades & color transitions. */
export const softEase = (p: number): number => {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const f = (q: number) => 1 - Math.exp(-7 * q) * (1 + 7 * q);
  return f(p) / f(1);
};

/** From-rest damped spring (zeta ~0.62, subtle physical settle, normalized to 1 at p=1). */
const sprRaw = (p: number): number =>
  1 - Math.exp(-7.2 * p) * (Math.cos(8.4 * p) + (7.2 / 8.4) * Math.sin(8.4 * p));

export const springEase = (p: number): number => (p <= 0 ? 0 : p >= 1 ? 1 : sprRaw(p) / sprRaw(1));

/** Quintic in-out for camera pans and spatial handoffs. */
export const ioEase = (p: number): number => {
  const q = clamp(p);
  return q < 0.5 ? 16 * q ** 5 : 1 - Math.pow(-2 * q + 2, 5) / 2;
};

/** Ease-out expo for crisp reveals. */
export const expoEase = (p: number): number =>
  p <= 0 ? 0 : p >= 1 ? 1 : (1 - Math.pow(2, -10 * p)) / (1 - Math.pow(2, -10));

export interface SpringState {
  x: number;
  v: number;
}

export function stepSpring(
  state: SpringState,
  target: number,
  stiffness = 280,
  damping = 24,
  dt = 1 / 60,
): number {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const subSteps = Math.max(1, Math.ceil(clampedDt / (1 / 120)));
  const h = clampedDt / subSteps;
  for (let i = 0; i < subSteps; i++) {
    const force = -stiffness * (state.x - target) - damping * state.v;
    state.v += force * h;
    state.x += state.v * h;
  }
  return state.x;
}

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

export function prefersOsReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}
