export function countAxis(peak: number) {
  const step = Math.max(1, Math.ceil(peak / 4));
  const top = step * Math.max(1, Math.ceil(peak / step));
  const ticks = Array.from({ length: 1 + top / step }, (_, index) => top - index * step);
  return { top, ticks };
}
