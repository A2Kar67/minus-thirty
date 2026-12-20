import type { Target } from "@/lib/types";

export interface Rect { x: number; y: number; w: number; h: number }
export type LabelRefs = Map<Target, HTMLElement>;
export interface Anchor { t: Target; x: number; y: number }

const sizes = new WeakMap<HTMLElement, { w: number; h: number }>();
const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((entries) => {
  for (const e of entries) {
    const el = e.target as HTMLElement;
    sizes.set(el, { w: el.offsetWidth, h: el.offsetHeight });
  }
});

/** Puts each label above its place, then separates labels that would overlap. */
export function placeLabels(refs: LabelRefs, anchors: Anchor[], free: Rect) {
  const items = anchors.flatMap(({ t, x, y }) => {
    const el = refs.get(t);
    if (!el) return [];
    let size = sizes.get(el);
    if (!size) {
      size = { w: el.offsetWidth, h: el.offsetHeight };
      sizes.set(el, size);
      observer?.observe(el);
    }
    return [{ el, w: size.w, h: size.h, x: x - size.w / 2, y: y - size.h }];
  });
  const keepInside = () => {
    for (const i of items) {
      i.x = Math.max(free.x + 4, Math.min(free.x + free.w - i.w - 4, i.x));
      i.y = Math.max(free.y + 4, Math.min(free.y + free.h - i.h - 4, i.y));
    }
  };
  for (let pass = 0; pass < 12; pass++) {
    keepInside();
    for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
      const p = items[a]!, q = items[b]!;
      const ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) + 4;
      const oy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) + 3;
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) {
        const s = p.x + p.w / 2 < q.x + q.w / 2 ? -1 : 1;
        p.x += (s * ox) / 2; q.x -= (s * ox) / 2;
      } else {
        const s = p.y + p.h / 2 < q.y + q.h / 2 ? -1 : 1;
        p.y += (s * oy) / 2; q.y -= (s * oy) / 2;
      }
    }
  }
  keepInside();
  for (const i of items) i.el.style.transform = `translate3d(${i.x.toFixed(1)}px,${i.y.toFixed(1)}px,0)`;
}
