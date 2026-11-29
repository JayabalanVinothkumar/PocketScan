// Display names for the enhancement modes (shared by cards, editor and settings).
export const MODES_LIST = [["auto", "Auto ✨"], ["original", "Original"], ["magic", "Magic Color"], ["noshadow", "No Shadow"], ["gray", "Grayscale"], ["bw", "B&W"], ["lighten", "Lighten"]];
export const MODES_LABEL = Object.fromEntries(MODES_LIST.map(([k, v]) => [k, v.replace(" ✨", "")]));
