import { SITE } from "../data/site";

type Command = (...args: unknown[]) => void;
type Clarity = Command & { q?: unknown[][] };
declare global {
  interface Window {
    clarity?: Clarity;
  }
}

const key = "dewdrop:clarity:v1";
const downloads = new Map<string, string>([
  [SITE.storeUrl, "store_click"],
  [SITE.releaseExeUrl, "download_exe"],
  [SITE.releaseMsiUrl, "download_msi"],
]);

export function setupClarity() {
  const settings = document.getElementById("analytics-settings");
  const choice = document.getElementById("analytics-choice");
  const decline = document.getElementById("analytics-no");
  const allow = document.getElementById("analytics-yes");
  if (!settings || !choice || !decline || !allow) return;
  let active = false;

  function preference() {
    try {
      return localStorage.getItem(key);
    } catch {
      return "no";
    }
  }

  function sync() {
    const allowed = preference() === "yes";
    if (allowed === active) return;
    active = allowed;
    if (!allowed) {
      window.clarity?.("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
      // Unload the recorder as well as withdrawing cookie consent.
      location.reload();
      return;
    }
    const queue: Clarity = (...args) => {
      (queue.q ??= []).push(args);
    };
    window.clarity = queue;
    queue("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
    const tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.clarity.ms/tag/102qls7470h";
    document.head.append(tag);
  }

  function choose(value: "yes" | "no") {
    if (!choice) return;
    choice.hidden = true;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage restrictions must never cause implicit consent.
      if (active) location.reload();
      return;
    }
    sync();
  }

  settings.hidden = false;
  settings.onclick = () => {
    const warning = document.getElementById("analytics-warning");
    if (warning) warning.hidden = !active;
    choice.hidden = false;
    if (!choice.hidden) decline.focus({ preventScroll: true });
  };
  allow.onclick = () => choose("yes");
  decline.onclick = () => choose("no");
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) {
      choice.hidden = true;
      sync();
    }
  });
  window.addEventListener("pageshow", sync);
  document.addEventListener(
    "click",
    (event) => {
      if (!active || !(event.target instanceof Element)) return;
      const link = event.target.closest("a");
      if (!(link instanceof HTMLAnchorElement)) return;
      const name = downloads.get(link.href);
      if (name) window.clarity?.("event", name);
    },
    true,
  );
  choice.hidden = preference() !== null;
  sync();
}
