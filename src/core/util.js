// Formatting helpers shared by the views.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const plural = (n, one, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const fmtDay = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const fmtShort = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
export const fmtTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
export const monthKey = (t) => { const d = new Date(t); return d.getFullYear() * 100 + d.getMonth(); };
export const monthTitle = (t) => new Date(t).toLocaleDateString(undefined, { month: "long", year: "numeric" });
export function bytes(n) {
  if (n < 1024 * 1024) return { v: Math.max(1, Math.round(n / 1024)).toLocaleString(), u: "KB" };
  return { v: (n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0), u: "MB" };
}
export const safeName = (n) => (n || "Scan").replace(/[\\/:*?"<>|]+/g, "-").trim() || "Scan";
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
