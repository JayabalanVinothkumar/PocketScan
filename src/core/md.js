// Tiny Markdown reader for translated pages: headings, paragraphs, bullet/numbered lists, tables, **bold**.
// parse() → blocks used by the on-screen preview (toHTML), the English PDF and the English Word file.
export function parse(md) {
  const lines = String(md || "").replace(/\r/g, "").split("\n"), blocks = [];
  let para = [];   // [text, hardBreakAfter]
  const flush = () => { if (para.length) { blocks.push({ t: "p", text: para.map(([t, br], i) => t + (i < para.length - 1 ? (br ? "\n" : " ") : "")).join("") }); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], s = l.trim();
    if (!s) { flush(); continue; }
    let m;
    if ((m = s.match(/^(#{1,4})\s+(.*)$/))) { flush(); blocks.push({ t: "h", level: m[1].length, text: m[2] }); continue; }
    if (/^\|.*\|$/.test(s)) {
      flush(); const rows = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { const r = lines[i].trim(); if (!/^\|[\s:|-]+\|$/.test(r)) rows.push(r.slice(1, -1).split("|").map((c) => c.trim())); i++; }
      i--; if (rows.length) blocks.push({ t: "table", rows }); continue;
    }
    if ((m = s.match(/^([-*•]|\d+[.)])\s+(.*)$/))) { flush(); blocks.push({ t: "li", ordered: /\d/.test(m[1]), mark: /\d/.test(m[1]) ? m[1] : "•", text: m[2] }); continue; }
    if (/^(-{3,}|\*{3,})$/.test(s)) { flush(); blocks.push({ t: "hr" }); continue; }
    para.push([s, / {2,}$/.test(l)]);
  }
  flush();
  return blocks;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const inline = (s) => esc(s).replace(/\n/g, "<br>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<i>$2</i>");
export const plain = (s) => String(s).replace(/\*\*(.+?)\*\*/g, "$1").replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1$2");
export function toHTML(blocks) {
  let out = "", inList = null;
  for (const b of blocks) {
    if (b.t !== "li" && inList) { out += `</${inList}>`; inList = null; }
    if (b.t === "h") out += `<h${Math.min(4, b.level + 1)}>${inline(b.text)}</h${Math.min(4, b.level + 1)}>`;
    else if (b.t === "p") out += `<p>${inline(b.text)}</p>`;
    else if (b.t === "hr") out += "<hr>";
    else if (b.t === "li") { const tag = b.ordered ? "ol" : "ul"; if (inList !== tag) { if (inList) out += `</${inList}>`; out += `<${tag}>`; inList = tag; } out += `<li>${inline(b.text)}</li>`; }
    else if (b.t === "table") out += `<div class="mdtable"><table>${b.rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join("")}</tr>`).join("")}</table></div>`;
  }
  if (inList) out += `</${inList}>`;
  return out;
}
