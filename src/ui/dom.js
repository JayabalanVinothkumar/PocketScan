// Tiny DOM helpers, the line icon set (1.7px strokes, rounded), toast and the live glass sheen.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const I = (d, extra = "") => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const ICON = {
  grid: I('<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>'),
  thread: I('<path d="M5 6.5h14M5 12h10M5 17.5h7"/>'),
  camera: I('<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.7l1.2-1.6c.3-.4.8-.6 1.3-.6h2.6c.5 0 1 .2 1.3.6L15.8 6h1.7A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.4" r="3.4"/>'),
  barcode: I('<path d="M4 7V5.5A1.5 1.5 0 0 1 5.5 4H7M17 4h1.5A1.5 1.5 0 0 1 20 5.5V7M20 17v1.5a1.5 1.5 0 0 1-1.5 1.5H17M7 20H5.5A1.5 1.5 0 0 1 4 18.5V17M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7"/>'),
  up: I('<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>', 'stroke-width="2.2"'),
  stop: I('<rect x="7.5" y="7.5" width="9" height="9" rx="2" fill="currentColor"/>'),
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  close: I('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  back: I('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  sparkle: I('<path d="M12 3.5l1.6 4.9 4.9 1.6-4.9 1.6L12 16.5l-1.6-4.9L5.5 10l4.9-1.6zM18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>'),
  trash: I('<path d="M5 7h14M10 7V5.5A1.5 1.5 0 0 1 11.5 4h1A1.5 1.5 0 0 1 14 5.5V7M7 7l.8 11.2A2 2 0 0 0 9.8 20h4.4a2 2 0 0 0 2-1.8L17 7"/>'),
  plus: I('<path d="M12 5.5v13M5.5 12h13"/>', 'stroke-width="2"'),
  download: I('<path d="M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>'),
  copy: I('<rect x="8" y="8" width="11" height="11" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>'),
  edit: I('<path d="M5 19h4L19 9l-4-4L5 15z"/>'),
  photo: I('<rect x="4" y="5" width="16" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m5 17 4.5-4.5 3 3L15 13l4 4"/>'),
  doc: I('<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5z"/><path d="M14 3.5V8h4M9 12h6M9 15.5h4"/>'),
  share: I('<path d="M12 15V4.5M8 8.5l4-4 4 4M5.5 12.5v5A2.5 2.5 0 0 0 8 20h8a2.5 2.5 0 0 0 2.5-2.5v-5"/>'),
  more: I('<circle cx="6" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18" cy="12" r="1.2" fill="currentColor"/>'),
  rotl: I('<path d="M4.5 4.5v5h5"/><path d="M5 9.5a7.5 7.5 0 1 1 1.6 7.9"/>'),
  rotr: I('<path d="M19.5 4.5v5h-5"/><path d="M19 9.5a7.5 7.5 0 1 0-1.6 7.9"/>'),
  crop: I('<path d="M7 3.5V17h13.5M3.5 7H17v13.5"/>'),
  wand: I('<path d="M5 19 15.5 8.5M14 4.5v2M19.5 10h-2M17.6 6.4l1.4-1.4M15.5 8.5l-1.6-1.6"/>'),
  full: I('<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>'),
  bolt: I('<path d="M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z"/>'),
  check: I('<path d="m5.5 12.5 4 4 9-9"/>', 'stroke-width="2.2"'),
  sliders: I('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'),
  layers: I('<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5"/>'),
  search: I('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>'),
  home: I('<path d="M4 11 12 4.5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19z"/>'),
  folder: I('<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4.5l2 2H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>'),
  person: I('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5"/>'),
  word: I('<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5z"/><path d="m8.5 11 1.3 5 1.7-4 1.7 4 1.3-5"/>'),
  level: I('<path d="M3.5 12h17M6 8h12M6 16h12"/>'),
  left: I('<path d="M14.5 6 8.5 12l6 6"/>'), right: I('<path d="m9.5 6 6 6-6 6"/>'),

};
export const icon = (name) => { const s = document.createElement("span"); s.style.display = "contents"; s.innerHTML = ICON[name]; return s.firstChild; };

let toastT;
export function toast(text, ms = 2200) {
  document.querySelector(".toast")?.remove();
  const t = h("div", { class: "toast glass" }, text);
  document.body.append(t);
  const sb = document.querySelector(".status");   // sit below any processing pills
  if (sb && sb.children.length) t.style.top = sb.getBoundingClientRect().bottom + 8 + "px";
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.style.transition = "opacity .3s, transform .3s"; t.style.opacity = 0; t.style.transform = "translate(-50%,-8px)"; setTimeout(() => t.remove(), 320); }, ms);
}

/** Let glass sheen follow the pointer (and device tilt when available). */
export function liveGlass() {
  const set = (x, y) => document.documentElement.style.setProperty("--mx", x + "%") || document.documentElement.style.setProperty("--my", y + "%");
  addEventListener("pointermove", (e) => set((e.clientX / innerWidth) * 100, (e.clientY / innerHeight) * 60), { passive: true });
  addEventListener("deviceorientation", (e) => { if (e.gamma != null) set(50 + e.gamma * 1.6, 20 + (e.beta - 45) * 0.8); }, { passive: true });
}
