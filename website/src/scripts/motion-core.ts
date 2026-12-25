/**
 * Dewdrop Motion Core — Adapted from D3 Motion Pro & Press Play Motion
 * Deterministic timeline helpers, semi-implicit Euler spring physics, and
 * reduced-motion guards for the 3D hero and interactive UI.
 */

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, p: number): number => a + (b - a) * p;
export const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));

// From-rest damped spring (zeta ~0.55, normalized to 1 at p=1)
const sprRaw = (p: number): number =>
  1 - Math.exp(-6.5 * p) * (Math.cos(9.86 * p) + (6.5 / 9.86) * Math.sin(9.86 * p));

export const springEase = (p: number): number => (p <= 0 ? 0 : p >= 1 ? 1 : sprRaw(p) / sprRaw(1));

// Critically damped (zero overshoot, zero initial velocity — ideal for crossfades)
export const softEase = (p: number): number => {
  const f = (q: number) => 1 - Math.exp(-7 * q) * (1 + 7 * q);
  return p <= 0 ? 0 : p >= 1 ? 1 : f(p) / f(1);
};

// Ease-out expo for small opacity reveals
export const expoEase = (p: number): number =>
  p <= 0 ? 0 : p >= 1 ? 1 : (1 - Math.pow(2, -10 * p)) / (1 - Math.pow(2, -10));

// Quintic in-out for camera pans
export const ioEase = (p: number): number => {
  const q = clamp(p);
  return q < 0.5 ? 16 * q ** 5 : 1 - Math.pow(-2 * q + 2, 5) / 2;
};

export interface SpringPreset {
  stiffness: number;
  damping: number;
}

export const SPRING_PRESETS: Record<string, SpringPreset> = {
  follow: { stiffness: 900, damping: 50 },
  settle: { stiffness: 280, damping: 22 },
  soft: { stiffness: 260, damping: 24 },
  lead: { stiffness: 620, damping: 36 },
  trail: { stiffness: 190, damping: 19 },
  pop: { stiffness: 520, damping: 16 },
  fade: { stiffness: 420, damping: 32 },
};

export interface SpringController {
  readonly value: number;
  readonly velocity: number;
  setTarget(next: number, overridePreset?: string | SpringPreset): void;
  snap(next: number): void;
  step(dt?: number): number;
  isSettled(eps?: number): boolean;
}

export function createSpring(
  initial = 0,
  preset: string | SpringPreset = "settle",
): SpringController {
  const resolved =
    typeof preset === "string"
      ? (SPRING_PRESETS[preset] ?? { stiffness: 280, damping: 22 })
      : preset;
  let stiffness = resolved.stiffness;
  let damping = resolved.damping;
  let x = initial;
  let v = 0;
  let target = initial;

  return {
    get value() {
      return x;
    },
    get velocity() {
      return v;
    },
    setTarget(next: number, overridePreset?: string | SpringPreset) {
      target = next;
      if (overridePreset) {
        const c =
          typeof overridePreset === "string" ? SPRING_PRESETS[overridePreset] : overridePreset;
        if (c) {
          stiffness = c.stiffness;
          damping = c.damping;
        }
      }
    },
    snap(next: number) {
      x = next;
      target = next;
      v = 0;
    },
    step(dt = 1 / 60) {
      const clampedDt = Math.min(Math.max(dt, 0), 0.1);
      const steps = Math.max(1, Math.ceil(clampedDt / (1 / 120)));
      const h = clampedDt / steps;
      for (let i = 0; i < steps; i++) {
        const force = -stiffness * (x - target) - damping * v;
        v += force * h;
        x += v * h;
      }
      return x;
    },
    isSettled(eps = 0.0008) {
      return Math.abs(x - target) < eps && Math.abs(v) < eps;
    },
  };
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
}
