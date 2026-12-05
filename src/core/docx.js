// "To Word": a real .docx (Office Open XML) with the recognised text of every page as editable paragraphs,
// optionally followed by the page image. One page per scanned page.
import { zip } from "./zip.js";
import { parse, plain } from "./md.js";
import * as store from "./store.js";
import { loadCanvas, toBlob, free } from "./imaging.js";

const x = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const para = (t) => `<w:p><w:r><w:t xml:space="preserve">${x(t)}</w:t></w:r></w:p>`;
const pageBreak = `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
function imagePara(rid, n, cx, cy) {
  return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Page ${n}"/>`
    + `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">`
    + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="page${n}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
    + `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

export async function makeDocx(d, { images = false } = {}) {
  const list = d.pages.filter((p) => !p.pending);
  const body = [], rels = [], media = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (i) body.push(pageBreak);
    const text = p.ocr?.text || "";
    if (text) text.split(/\n/).forEach((line) => body.push(para(line)));
    else if (!images) body.push(para("(No text was found on this page.)"));
    if (images) {
      const c = await loadCanvas(await store.getBlob("out_" + p.id), 1800);
      const jpg = new Uint8Array(await (await toBlob(c, "image/jpeg", 0.85)).arrayBuffer());
      const maxW = 6 * 914400, maxH = 8.6 * 914400, k = Math.min(maxW / c.width, maxH / c.height);   // fit A4 text area (EMU)
      const rid = "rIdImg" + (i + 1); media.push({ name: `word/media/page${i + 1}.jpeg`, data: jpg });
      rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page${i + 1}.jpeg"/>`);
      body.push(imagePara(rid, i + 1, Math.round(c.width * k), Math.round(c.height * k))); free(c);
    }
  }
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const files = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: "word/document.xml", data: document },
    { name: "word/_rels/document.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>` },
    ...media,
  ];
  return zip(files, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}

/* ---------- translated document as Word: summary, actions, then the translation with real tables ---------- */
const run = (t, bold) => `<w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
const runs = (t) => String(t).split("\n").map((line) => line.split(/(\*\*.+?\*\*)/).filter(Boolean).map((s) => (s.startsWith("**") ? run(s.slice(2, -2), true) : run(plain(s)))).join("")).join("<w:r><w:br/></w:r>");
const P = (inner, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}${inner}</w:p>`;
const table = (rows) => `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/>`).join("")}</w:tblBorders></w:tblPr>`
  + rows.map((r, i) => `<w:tr>${r.map((c) => `<w:tc><w:p>${i ? runs(c) : run(plain(c), true)}</w:p></w:tc>`).join("")}</w:tr>`).join("") + `</w:tbl><w:p/>`;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:spacing w:before="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:spacing w:before="200"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Muted"><w:name w:val="Muted"/><w:rPr><w:color w:val="777777"/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;

export function makeTranslatedDocx(d, tr) {
  const b = [P(run(tr.title || d.name), "Title"), P(run([tr.docType, tr.sender, tr.docDate].filter(Boolean).join(" · ") + `  —  ${tr.sourceLanguage || tr.source} → ${tr.target}`), "Muted"),
    P(run("Summary"), "Heading1"), P(run(tr.summary))];
  if (tr.actions.length) {
    b.push(P(run("To do"), "Heading1"));
    for (const a of tr.actions) {
      const due = a.due ? new Date(a.due + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : (a.dueText || "no deadline");
      b.push(P(run("☐ " + a.task, true) + run(`  — due ${due}${a.amount ? " · " + a.amount : ""}${a.reference ? " · Ref. " + a.reference : ""}`)));
    }
  }
  if (tr.keyPoints.length) { b.push(P(run("Key points"), "Heading1")); tr.keyPoints.forEach((k) => b.push(P(run("• " + k)))); }
  tr.pages.forEach((md, i) => {
    b.push(pageBreak, P(run(`Translation — page ${i + 1} of ${tr.pages.length}`), "Muted"));
    for (const k of parse(md)) {
      if (k.t === "h") b.push(P(runs(k.text), k.level <= 1 ? "Heading1" : "Heading2"));
      else if (k.t === "p") b.push(P(runs(k.text)));
      else if (k.t === "li") b.push(P(run((k.ordered ? k.mark : "•") + " ") + runs(k.text)));
      else if (k.t === "table") b.push(table(k.rows));
    }
  });
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${b.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zip([
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: "word/document.xml", data: document },
    { name: "word/styles.xml", data: STYLES },
    { name: "word/_rels/document.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
  ], "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}
