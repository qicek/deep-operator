export type Vec = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };

export const vlen = (v: Vec) => Math.hypot(v.x, v.y);
export const vnorm = (v: Vec): Vec => {
  const l = vlen(v);
  return l === 0 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l };
};
export const vsub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const vdist = (a: Vec, b: Vec) => vlen(vsub(a, b));
export const inRect = (r: Rect, x: number, y: number) =>
  x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
