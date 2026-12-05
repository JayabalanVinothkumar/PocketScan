// On-device German → English translation with Mozilla's Firefox Translations engine (Bergamot, WebAssembly)
// and its German→English model, both bundled in vendor/bergamot. Free, offline, no usage limits.
const base = new URL("../../vendor/bergamot/", import.meta.url).href;
const MODEL = ["model.deen.intgemm.alphas.bin.1", "model.deen.intgemm.alphas.bin.2", "model.deen.intgemm.alphas.bin.3", "model.deen.intgemm.alphas.bin.4"];
let translator = null;

async function getTranslator() {
  if (translator) return translator;
  const m = await import(base + "translator.js");
  class LocalBacking extends m.TranslatorBacking {
    loadModelRegistery() {
      return Promise.resolve([{ from: "de", to: "en", files: {
        model: { name: base + "deen/model.deen.intgemm.alphas.bin" },
        lex: { name: base + "deen/lex.50.50.deen.s2t.bin" },
        vocab: { name: base + "deen/vocab.deen.spm" },
        config: { "gemm-precision": "int8shiftAlphaAll" } } }]);
    }
    async fetch(url) {
      if (url.endsWith("model.deen.intgemm.alphas.bin")) {   // the model ships in four parts (each < 9 MB)
        const parts = await Promise.all(MODEL.map((p) => fetch(base + "deen/" + p).then((r) => { if (!r.ok) throw new Error("Translation model missing (" + r.status + ")"); return r.arrayBuffer(); })));
        const out = new Uint8Array(parts.reduce((a, b) => a + b.byteLength, 0)); let o = 0;
        for (const p of parts) { out.set(new Uint8Array(p), o); o += p.byteLength; }
        return out.buffer;
      }
      const r = await fetch(url); if (!r.ok) throw new Error("Translation file missing (" + r.status + ")");
      return r.arrayBuffer();
    }
  }
  const backing = new LocalBacking({ downloadTimeout: 0 });   // options are posted to the worker, so no functions here
  backing.onerror = (e) => console.warn("translator", e);
  translator = new m.BatchTranslator({ workers: 1 }, backing);
  return translator;
}

/** Translate a list of German strings to English (order kept). onProgress(done, total). */
export async function translateDeEn(texts, onProgress) {
  const t = await getTranslator();
  const out = new Array(texts.length); let done = 0;
  await Promise.all(texts.map(async (text, i) => {
    if (!text.trim()) { out[i] = text; done++; return; }
    const r = await t.translate({ from: "de", to: "en", text, html: false, priority: i });
    out[i] = r.target.text; onProgress?.(++done, texts.length);
  }));
  return out;
}
