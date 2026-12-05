// Small persistent preferences (localStorage, keys compatible with PocketScan v1).
const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, String(v)); } catch { } };

export const prefs = {
  get filter() { return get("ps_filter2", "auto"); }, set filter(v) { set("ps_filter2", v); },
  get pageSize() { return get("ps_size", "a4"); }, set pageSize(v) { set("ps_size", v); },
  get quality() { return get("ps_quality", "high"); }, set quality(v) { set("ps_quality", v); },
  get lowMem() { return get("ps_lowmem", "0") === "1"; }, set lowMem(v) { set("ps_lowmem", v ? "1" : null); },
  get lastError() { return get("ps_lasterr", ""); }, set lastError(v) { set("ps_lasterr", v); },
  get busy() { return get("ps_busy", "0") === "1"; }, set busy(v) { set("ps_busy", v ? "1" : null); },
  get lastDoc() { return get("ps_lastdoc", ""); }, set lastDoc(v) { set("ps_lastdoc", v); },
};

/** Long side of stored sources and finished scans (px). Memory-saver mode keeps iPhones from restarting the app. */
export const maxSide = () => (prefs.lowMem ? 2600 : 3264);
export const PREV = 1400;     // preview source size
export const PREVOUT = 1200;  // preview output size
export const VERSION = "3.2.0";
