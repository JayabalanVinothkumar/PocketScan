// Bottom tab bar: Home · Files · [camera] · Tools · Me, with a raised scan button in the middle.
// In selection mode it turns into a batch bar (Merge · Share · Delete · Done).
import { h, icon } from "./dom.js";
import { pressable, spring, SPRINGS } from "../core/spring.js";

export function createTabBar(root, { onTab, onScan, onBatch }) {
  const tab = (id, ic, label) => { const b = h("button", { class: "tab", "data-tab": id, onclick: () => onTab(id) }, icon(ic), h("span", {}, label)); pressable(b, { scale: 0.9 }); return b; };
  const fab = h("button", { class: "fab", "aria-label": "Scan", onclick: () => onScan() }, icon("camera"), h("span", { class: "fplus" }, "+"));
  pressable(fab, { scale: 0.9 });
  const tabs = h("div", { class: "tabs glass" }, tab("home", "home", "Home"), tab("files", "folder", "Files"), h("div", { class: "fabslot" }), tab("tools", "grid", "Tools"), tab("me", "person", "Me"));
  const count = h("span", { class: "bcount num" });
  const bb = (id, label, danger) => { const b = h("button", { class: "bbtn" + (danger ? " danger" : ""), onclick: () => onBatch(id) }, label); pressable(b, { scale: 0.94 }); return b; };
  const batch = h("div", { class: "batch glass hidden" }, count, bb("merge", "Merge"), bb("share", "Share"), bb("delete", "Delete", true), bb("done", "Done"));
  const wrap = h("div", { class: "tabbar" }, tabs, fab, batch);
  root.append(wrap);
  let shown = true;
  return {
    el: wrap,
    active(id) { tabs.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === id)); },
    show(on) {
      if (on === shown) return; shown = on;
      if (on) wrap.style.visibility = "";
      spring({ from: { y: on ? 1 : 0 }, to: { y: on ? 0 : 1 }, config: SPRINGS.snappy, onUpdate: ({ y }) => (wrap.style.transform = `translateY(${y * 130}px)`) })
        .promise.then(() => { if (!shown) wrap.style.visibility = "hidden"; });
    },
    selection(n) {
      const on = n > 0;
      batch.classList.toggle("hidden", !on); tabs.classList.toggle("hidden", on); fab.classList.toggle("hidden", on);
      count.textContent = `${n} selected`;
      batch.querySelector(".bbtn").disabled = n < 2;
    },
  };
}
