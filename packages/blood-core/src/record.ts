// Where each field of a node lives. Keep in step with blood/record.blood.

/** Slots per node, in both the float and the integer array. */
export const STRIDE = 112;

// Style lengths: value in the float array, unit in the integer array.
export const MARGIN = 0;
export const POSITION = 9;
export const PADDING = 18;
export const BORDER = 27;
export const GAP = 36;
export const WIDTH = 39;
export const HEIGHT = 40;
export const MIN_WIDTH = 41;
export const MIN_HEIGHT = 42;
export const MAX_WIDTH = 43;
export const MAX_HEIGHT = 44;
export const BASIS = 45;
export const LENGTHS = 46;

// Float array.
export const FLEX = 48;
export const GROW = 49;
export const SHRINK = 50;
export const ASPECT = 51;
export const OUT_BASIS = 52;
export const OUT_WIDTH = 53;
export const OUT_HEIGHT = 54;
export const MEASURED_WIDTH = 55;
export const MEASURED_HEIGHT = 56;
export const OUT_POSITION = 57;
export const OUT_MARGIN = 61;
export const OUT_BORDER = 65;
export const OUT_PADDING = 69;
export const CACHE = 73;

// Integer array.
export const DIRECTION = 48;
export const FLEX_DIRECTION = 49;
export const JUSTIFY = 50;
export const ALIGN_CONTENT = 51;
export const ALIGN_ITEMS = 52;
export const ALIGN_SELF = 53;
export const POSITION_TYPE = 54;
export const WRAP = 55;
export const OVERFLOW = 56;
export const DISPLAY = 57;
export const BOX_SIZING = 58;
export const FLAGS = 59;
export const FIRST_CHILD = 60;
export const NEXT = 61;
export const CHILD_COUNT = 62;
export const OUT_DIRECTION = 68;
export const DIRTY = 70;
export const NEW_LAYOUT = 71;
export const CACHE_MODE = 73;

export const FLAG_MEASURE = 1;
export const FLAG_HAS_OWNER = 2;
export const FLAG_REFERENCE_BASELINE = 4;
export const FLAG_CONTAINING_BLOCK = 8;
