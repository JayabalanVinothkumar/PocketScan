// Full-screen in-app camera: live page outline, batch shots, torch, and a hand-off to the iPhone camera or Photos.
import { h, icon } from "./dom.js";
import { spring, SPRINGS, pressable } from "../core/spring.js";
import { mkCanvas, toBlob, free, clamp } from "../core/imaging.js";
import { detectLive, loadPageFinder } from "../core/pagefind.js";
import { confirmSheet } from "./confirm.js";

let cam = null;
export const cameraOpen = () => !!cam;
/** Close the camera and hand back the shots taken so far (used when the iPhone camera/Photos returns files). */
export function takeShots() { if (!cam) return []; const s = cam.shots; cam.shots = []; cam.close(true); return s; }

export function openCamera({ onDone, onNative, onPhotos, onCancel, hint = "" }) {
  if (cam) return;
  const video = h("video", { playsinline: "", muted: "", autoplay: "" });
  video.muted = true;
  const ov = h("canvas", { class: "ov" }), flash = h("div", { class: "flash" });
  const err = h("div", { class: "err hidden" }, "Live camera isn't available here.",
    h("button", { class: "btn primary", onclick: () => onNative() }, icon("camera"), "Use iPhone Camera"),
    h("button", { class: "btn", onclick: () => onPhotos() }, icon("photo"), "Pick from Photos"));
  const view = h("div", { class: "view" }, video, ov, flash, err);
  const res = h("span", { class: "res num" });
  const hintEl = hint ? h("div", { class: "hint pill" }, hint) : null;
  const torch = h("button", { class: "pill hidden", "aria-label": "Torch" }, icon("bolt"));
  const native = h("button", { class: "pill", onclick: () => onNative() }, icon("camera"), "iPhone Camera");
  const cancel = h("button", { class: "pill", onclick: () => close() }, "Cancel");
  const stackImg = h("img", { alt: "" }), stackN = h("span", { class: "n num hidden" });
  const stack = h("button", { class: "stack", "aria-label": "Pick from Photos", onclick: () => onPhotos() }, icon("photo"));
  const shutter = h("button", { class: "shutter", "aria-label": "Take photo" });
  const done = h("button", { class: "done", disabled: true, onclick: () => finish() }, "Done");
  const el = h("div", { class: "cam", role: "dialog", "aria-label": "Camera" },
    h("div", { class: "ctop" }, cancel, res, h("div", { class: "sp" }), torch, native), view,
    hintEl ? h("div", { class: "chint" }, hintEl) : null,
    h("div", { class: "cbar" }, stack, shutter, done));
  document.body.append(el);
  [cancel, native, torch, shutter, done, stack].forEach((b) => pressable(b, { scale: 0.92 }));

  cam = { shots: [], close }; loadPageFinder();
  let stream = null, track = null, timer = 0, quad = null, torchOn = false, small = null;
  spring({ from: { s: 0.92, o: 0 }, to: { s: 1, o: 1 }, config: SPRINGS.default, onUpdate: ({ s, o }) => { el.style.transform = `scale(${s})`; el.style.opacity = Math.min(1, o); } });

  (async () => {
    if (!navigator.mediaDevices?.getUserMedia) return err.classList.remove("hidden");
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 4032 }, height: { ideal: 3024 } } }); }
    catch { return err.classList.remove("hidden"); }
    if (!cam) return stream.getTracks().forEach((t) => t.stop());
    track = stream.getVideoTracks()[0];
    let caps = {}; try { caps = track.getCapabilities ? track.getCapabilities() : {}; } catch { }
    try { if (caps.width && caps.height) await track.applyConstraints({ width: { ideal: caps.width.max }, height: { ideal: caps.height.max } }); } catch { }
    torch.classList.toggle("hidden", !caps.torch);
    video.srcObject = stream; try { await video.play(); } catch { }
    const showRes = () => (res.textContent = video.videoWidth ? `${(video.videoWidth * video.videoHeight / 1e6).toFixed(1)} MP` : "");
    video.onloadedmetadata = video.onresize = showRes; showRes();
    detect();
  })();

  // Looks for the page a few times a second and rests at least twice as long as each look took.
  let misses = 0;
  async function detect() {
    const t0 = performance.now(); try { await look(); } catch { }
    if (timer !== -1) timer = setTimeout(detect, clamp(2 * (performance.now() - t0), 160, 900));
  }
  async function look() {
    if (!video.videoWidth || document.hidden) return;
    const s = 640 / Math.max(video.videoWidth, video.videoHeight); small = small || mkCanvas(1, 1);
    small.width = Math.round(video.videoWidth * s); small.height = Math.round(video.videoHeight * s);
    small.getContext("2d").drawImage(video, 0, 0, small.width, small.height);
    const q = await detectLive(small); if (timer === -1) return;
    if (!q) { if (++misses > 2) quad = null; }
    else { misses = 0; const still = quad && q.every((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1]) < 0.03);   // calm outline while the phone is steady
      quad = still ? q.map((p, i) => [(p[0] + quad[i][0]) / 2, (p[1] + quad[i][1]) / 2]) : q; }
    draw();
  }
  function draw() {
    const box = view.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    if (ov.width !== Math.round(box.width * dpr)) { ov.width = Math.round(box.width * dpr); ov.height = Math.round(box.height * dpr); }
    const x = ov.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, box.width, box.height);
    if (!quad || !video.videoWidth) return;
    const s = Math.min(box.width / video.videoWidth, box.height / video.videoHeight), dw = video.videoWidth * s, dh = video.videoHeight * s, ox = (box.width - dw) / 2, oy = (box.height - dh) / 2;
    x.beginPath(); quad.forEach((p, i) => { const px = ox + p[0] * dw, py = oy + p[1] * dh; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.closePath();
    x.fillStyle = "rgba(63,178,127,.16)"; x.fill(); x.strokeStyle = "#3FB27F"; x.lineWidth = 3; x.lineJoin = "round"; x.stroke();
  }
  shutter.addEventListener("click", async () => {
    if (!video.videoWidth) return;
    const c = mkCanvas(video.videoWidth, video.videoHeight); c.getContext("2d").drawImage(video, 0, 0);
    flash.style.transition = "none"; flash.style.opacity = ".85"; requestAnimationFrame(() => { flash.style.transition = "opacity .35s"; flash.style.opacity = "0"; });
    try {
      const b = await toBlob(c, "image/jpeg", 0.95); cam.shots.push(b);
      stackImg.src = URL.createObjectURL(b); if (!stackImg.isConnected) stack.replaceChildren(stackImg, stackN);
      stackN.textContent = cam.shots.length; stackN.classList.remove("hidden");
      spring({ from: { s: 0.6 }, to: { s: 1 }, config: SPRINGS.bouncy, onUpdate: ({ s }) => (stack.style.transform = `scale(${s})`) });
      done.disabled = false; done.textContent = `Done (${cam.shots.length})`;
    } finally { free(c); }
  });
  torch.addEventListener("click", async () => { torchOn = !torchOn; try { await track.applyConstraints({ advanced: [{ torch: torchOn }] }); torch.classList.toggle("on", torchOn); } catch { torchOn = false; } });

  function stop() { clearTimeout(timer); timer = -1; stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }
  function finish() { const s = cam.shots; cam.shots = []; close(true); onDone(s); }
  async function close(silent = false) {
    if (!cam) return;
    if (!silent && cam.shots.length && !(await confirmSheet({ title: `Discard ${cam.shots.length === 1 ? "this photo" : cam.shots.length + " photos"}?`, action: "Discard" }))) return;
    cam = null; stop();
    spring({ from: { s: 1, o: 1 }, to: { s: 0.94, o: 0 }, config: SPRINGS.snappy, onUpdate: ({ s, o }) => { el.style.transform = `scale(${s})`; el.style.opacity = Math.max(0, o); } }).promise.then(() => el.remove());
    if (!silent) onCancel?.();
  }
}
