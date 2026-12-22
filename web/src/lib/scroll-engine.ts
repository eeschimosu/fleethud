/**
 * One requestAnimationFrame loop shared by every animated instrument. Subscribers write straight to
 * the DOM, so scrolling never triggers a React re-render.
 */

export const clamp = (v: number, min = 0, max = 1): number => Math.min(max, Math.max(min, v));
export const range = (v: number, a: number, b: number): number => clamp((v - a) / (b - a));

export function pinProgress(el: HTMLElement): { p: number; rect: DOMRect; vh: number } {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || 1;
  const p = clamp(-rect.top / Math.max(1, rect.height - vh));
  return { p, rect, vh };
}

type FrameSubscriber = (time: number) => void;
const subscribers = new Set<FrameSubscriber>();
let rafId = 0;

function tick(time: number) {
  subscribers.forEach((fn) => fn(time));
  if (subscribers.size > 0) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = 0;
  }
}

export function onFrame(fn: FrameSubscriber): () => void {
  subscribers.add(fn);
  if (!rafId && typeof requestAnimationFrame !== "undefined") {
    rafId = requestAnimationFrame(tick);
  }
  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
}

export function watchReveals(root: ParentNode = document): () => void {
  const targets = () => Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-in)"));
  const reduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reduced || typeof IntersectionObserver === "undefined") {
    targets().forEach((el) => el.classList.add("is-in"));
    return () => {};
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );

  const observeAll = () => targets().forEach((el) => io.observe(el));
  observeAll();

  // Safety fallback: never leave visible sections hidden if IO delays on tall jumps
  const fallbackTimer = window.setTimeout(() => {
    targets().forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 1.15) {
        el.classList.add("is-in");
        io.unobserve(el);
      }
    });
  }, 1500);

  return () => {
    window.clearTimeout(fallbackTimer);
    io.disconnect();
  };
}

export function fitText(el: HTMLElement): () => void {
  const parent = el.parentElement;
  if (!parent) return () => {};
  const PROBE = 100;
  const fit = () => {
    el.style.fontSize = `${PROBE}px`;
    const cs = getComputedStyle(parent);
    const available =
      parent.clientWidth - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0");
    const natural = el.offsetWidth;
    if (natural > 0 && available > 0) {
      el.style.fontSize = `${(PROBE * available) / natural}px`;
    }
  };
  fit();
  document.fonts?.ready.then(fit);
  const ro = new ResizeObserver(fit);
  ro.observe(parent);
  return () => ro.disconnect();
}
