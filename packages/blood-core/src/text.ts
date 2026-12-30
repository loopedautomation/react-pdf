type TextExports = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  blood_alloc: (bytes: number, align: number) => number;
  blood_free: (pointer: number, bytes: number) => void;
  text_break: (...args: number[]) => number;
  text_justify: (...args: number[]) => void;
  text_levels: (...args: number[]) => void;
  text_show: (...args: number[]) => number;
  text_path: (...args: number[]) => number;
  text_image: (...args: number[]) => number;
  text_style: (...args: number[]) => number;
};

/** A PNG, as png-js reads it. */
export type PngImage = {
  width: number;
  height: number;
  bits: number;
  colors: number;
  hasAlphaChannel: boolean;
  interlaceMethod: number;
  imgData: Uint8Array;
  transparency: { indexed?: number[] };
};

export type LineNode = {
  type: 'box' | 'glue' | 'penalty';
  width: number;
  stretch?: number;
  shrink?: number;
  penalty?: number;
  flagged?: number;
};

export type JustifyRule = {
  before: number;
  after: number;
  priority?: number;
  unconstrained?: boolean;
};

export type ShownPosition = {
  xAdvance: number;
  xOffset?: number;
  yOffset?: number;
};

/** What the value of a style is to `style`. Keep in step with text/style.blood. */
export const StyleKind = {
  Unit: 0,
  Color: 1,
  Box: 2,
  BoxAuto: 3,
  Border: 4,
  Flex: 5,
  Gap: 6,
  Position: 7,
  Origin: 8,
  Transform: 9,
};

/** A part of a style. Operations start a transform, and come as its name. */
export type StylePart = number | string | undefined;

const STYLE_WORDS = ['auto', '0%', '50%', '100%', 'solid', 'dashed', 'dotted'];

const OPERATIONS: Record<number, string> = {
  0: 'scale',
  3: 'translate',
  6: 'rotate',
  7: 'skew',
  10: 'matrix',
};

const STYLE_PARTS = 64;

const LONGEST_STYLE = 512;

const NOTHING = 0xffffffff;

const KINDS = { box: 0, glue: 1, penalty: 2 };

/** What a glyph is to `justify`. */
export const GlyphKind = { Space: 1, Mark: 2, First: 4, Last: 8 };

// Keep in step with text/levels.blood.
const TYPES = [
  ...['L', 'R', 'AL', 'EN', 'AN', 'ES', 'ET', 'CS', 'NSM', 'BN', 'B', 'S'],
  ...['WS', 'ON', 'LRE', 'RLE', 'LRO', 'RLO', 'PDF', 'LRI', 'RLI', 'FSI'],
  'PDI',
];

const NEUTRAL = 0x783c00;

/** The part of bidi-js that says what a character is. */
export type BidiData = {
  getBidiCharTypeName: (char: string) => string;
  openingToClosingBracket: (char: string) => string | null;
  closingToOpeningBracket: (char: string) => string | null;
  getCanonicalBracket: (char: string) => string | null;
};

const VALUES = 4;
const LINKS = 6;

/** The core's memory never shrinks, so larger images are left to JavaScript. */
const LARGEST_IMAGE = 1 << 24;

/**
 * Breaks, justifies and orders lines of text, writes them as PDF, and decodes
 * images, and resolves the values of styles. Every method returns null when it leaves the work to JavaScript.
 */
export class TextCore {
  private exports: TextExports;

  private pointer = 0;

  private size = 0;

  private used = 0;

  private broken = false;

  private ints = new Uint32Array(0);

  private floats = new Float64Array(0);

  private bytes = new Uint8Array(0);

  /** Room for the line breaker's search, which grows to what texts need. */
  private searches = 256;

  /** What is known of each character: its type, and its bracket. */
  private charTypes = new Uint32Array(0x10000);

  private charBrackets = new Uint32Array(0x10000);

  constructor(module: WebAssembly.Module) {
    const env = {
      text_cube: (value: number) => value ** 3,
      text_sin: Math.sin,
      text_cos: Math.cos,
      text_atan2: Math.atan2,
    };
    const instance = new WebAssembly.Instance(module, { env });
    this.exports = instance.exports as unknown as TextExports;
    this.exports.__wasm_call_ctors?.();
    this.reserve(1 << 16);
  }

  /** Makes room for a call, whose arrays then start from the beginning. */
  private reserve(bytes: number) {
    this.used = 0;
    if (bytes <= this.size) {
      this.look();
      return;
    }
    const size = Math.max(bytes, this.size * 2);
    if (this.size) this.exports.blood_free(this.pointer, this.size);
    this.size = 0;
    this.pointer = this.exports.blood_alloc(size, 8) >>> 0;
    if (!this.pointer) throw new Error('Out of memory while laying out text');
    this.size = size;
    this.look();
  }

  /** Takes room for `length` values of `bytes` each; returns where it is. */
  private take(length: number, bytes: number) {
    const at = this.pointer + this.used;
    this.used += Math.ceil((length * bytes) / 8) * 8;
    return at;
  }

  /** Refreshes the views of the memory, which are lost when it grows. */
  private look() {
    const { buffer } = this.exports.memory;
    if (this.ints.buffer === buffer) return;
    this.ints = new Uint32Array(buffer);
    this.floats = new Float64Array(buffer);
    this.bytes = new Uint8Array(buffer);
  }

  /** A trap leaves the instance in an unknown state, so it is not used again. */
  private run<T>(work: () => T): T | null {
    if (this.broken) return null;
    try {
      return work();
    } catch {
      this.broken = true;
      return null;
    }
  }

  /** Finds the nodes to break a paragraph at, the first of them being 0. */
  break(
    nodes: LineNode[],
    widths: number[],
    tolerance: number,
  ): number[] | null {
    const count = nodes.length;
    if (!count || !widths.length) return null;

    return this.run(() => {
      for (;;) {
        const room = this.searches;
        this.reserve(
          (count + room) * (VALUES * 8 + LINKS * 4) + widths.length * 8 + 256,
        );
        const values = this.take(count * VALUES, 8);
        const kinds = this.take(count * 2, 4);
        const lengths = this.take(widths.length, 8);
        const found = this.take(room * VALUES, 8);
        const links = this.take(room * LINKS, 4);
        const best = this.take(4, 8);
        const from = this.take(4, 4);
        const out = this.take(count + 2, 4);

        const { floats, ints } = this;
        for (let i = 0; i < count; i += 1) {
          const node = nodes[i];
          const f = values / 8 + i * VALUES;
          floats[f] = node.width;
          floats[f + 1] = node.stretch ?? 0;
          floats[f + 2] = node.shrink ?? 0;
          floats[f + 3] = node.penalty ?? 0;
          ints[kinds / 4 + i * 2] = KINDS[node.type];
          ints[kinds / 4 + i * 2 + 1] = node.flagged ?? 0;
        }
        for (let i = 0; i < widths.length; i += 1) {
          floats[lengths / 8 + i] = widths[i];
        }

        const total =
          this.exports.text_break(
            values,
            count * VALUES,
            kinds,
            count * 2,
            lengths,
            widths.length,
            found,
            room * VALUES,
            links,
            room * LINKS,
            best,
            4,
            from,
            4,
            out,
            count + 2,
            tolerance,
          ) >>> 0;
        if (total !== NOTHING) {
          const breaks: number[] = [];
          for (let i = 0; i < total; i += 1) breaks.push(ints[out / 4 + i]);
          return breaks;
        }
        this.searches *= 2;
      }
    });
  }

  /**
   * Finds what to add to each glyph's advance to fill `gap`.
   *
   * @param glyphs - What each glyph is, from `GlyphKind`
   */
  justify(
    glyphs: number[],
    letters: JustifyRule,
    spaces: JustifyRule,
    gap: number,
  ): Float64Array | null {
    const count = glyphs.length;
    const known = (rule: JustifyRule) =>
      [0, 1, 2, 3].includes(rule.priority as number);
    if (!count || !known(letters) || !known(spaces)) return null;

    return this.run(() => {
      this.reserve(count * 48 + 256);
      const kinds = this.take(count, 4);
      const rules = this.take(8, 8);
      const factors = this.take(count * 4, 8);
      const sums = this.take(8, 8);
      const out = this.take(count, 8);

      const { floats, ints } = this;
      ints.set(glyphs, kinds / 4);
      [letters, spaces].forEach((rule, i) => {
        const at = rules / 8 + i * 4;
        floats[at] = rule.before;
        floats[at + 1] = rule.after;
        floats[at + 2] = rule.priority as number;
        floats[at + 3] = rule.unconstrained ? 1 : 0;
      });

      this.exports.text_justify(
        kinds,
        count,
        rules,
        8,
        factors,
        count * 4,
        sums,
        8,
        out,
        count,
        gap,
      );
      return floats.subarray(out / 8, out / 8 + count);
    });
  }

  /** Finds the bidi level of every UTF-16 unit of a text. */
  levels(
    text: string,
    direction: string | undefined,
    data: BidiData,
  ): Uint32Array | null {
    const count = text.length;
    if (!count) return null;

    return this.run(() => {
      this.reserve((count * 16 + 700) * 4 + 64);
      const types = this.take(count, 4);
      const original = this.take(count, 4);
      const brackets = this.take(count, 4);
      const out = this.take(count, 4);
      const room = this.take(count * 12 + 700, 4);

      const { charTypes, charBrackets, ints } = this;
      for (let i = 0; i < count; i += 1) {
        const code = text.charCodeAt(i);
        if (!charTypes[code]) this.learn(text[i], code, data);
        ints[types / 4 + i] = charTypes[code];
        ints[original / 4 + i] = charTypes[code];
        ints[brackets / 4 + i] = charBrackets[code];
      }

      this.exports.text_levels(
        types,
        count,
        original,
        count,
        brackets,
        count,
        out,
        count,
        room,
        count * 12 + 700,
        { ltr: 1, rtl: 2 }[direction as string] ?? 0,
      );
      return ints.subarray(out / 4, out / 4 + count);
    });
  }

  private learn(char: string, code: number, data: BidiData) {
    const type = 1 << TYPES.indexOf(data.getBidiCharTypeName(char));
    this.charTypes[code] = type;
    if (!(type & NEUTRAL)) return;

    // Brackets that pair up share a number: the closing one of the pair they
    // stand for.
    const canonical = data.getCanonicalBracket(char) ?? char;
    const close = data.openingToClosingBracket(canonical);
    if (close) {
      this.charBrackets[code] = close.charCodeAt(0) * 2 + 1;
    } else if (data.closingToOpeningBracket(canonical)) {
      this.charBrackets[code] = canonical.charCodeAt(0) * 2;
    }
  }

  /**
   * Writes the PDF operators that show glyphs, without a line end at the end.
   *
   * @param codes - What stands for each glyph in the font
   * @param digits - Hexadecimal digits in a code
   * @param widthScale - From font units to thousandths of the font size
   */
  show(
    codes: number[],
    digits: number,
    glyphs: { advanceWidth: number }[],
    positions: ShownPosition[],
    x: number,
    y: number,
    fontSize: number,
    widthScale: number,
  ): string | null {
    const count = positions.length;
    if (!count || codes.length !== count) return null;

    return this.run(() => {
      this.reserve(count * 240 + 256);
      const code = this.take(count, 4);
      const place = this.take(count * 4, 8);
      const out = this.take(count * 200 + 128, 1);

      const { floats, ints } = this;
      for (let i = 0; i < count; i += 1) {
        const position = positions[i];
        const p = place / 8 + i * 4;
        ints[code / 4 + i] = codes[i];
        floats[p] = position.xAdvance;
        // A missing offset next to a real one is not a number, as in JavaScript
        const { xOffset, yOffset } = position;
        const moved = xOffset || yOffset;
        floats[p + 1] = moved ? (xOffset as number) : 0;
        floats[p + 2] = moved ? (yOffset as number) : 0;
        floats[p + 3] = glyphs[i].advanceWidth;
      }

      const length = this.exports.text_show(
        code,
        count,
        place,
        count * 4,
        out,
        count * 200 + 128,
        digits,
        x,
        y,
        1000 / fontSize,
        widthScale,
        fontSize / 1000,
      );
      if (!length) return null;

      return this.read(out, length - 1);
    });
  }

  private read(from: number, length: number) {
    const { bytes } = this;
    let text = '';
    for (let i = from; i < from + length; i += 1) {
      text += String.fromCharCode(bytes[i]);
    }
    return text;
  }

  /**
   * Writes the PDF operators that draw an SVG path, without a line end at the
   * end. Leaves paths with smooth quadratics to JavaScript.
   */
  path(d: string): string | null {
    if (/[Tt]/.test(d)) return null;
    const { length } = d;

    return this.run(() => {
      // One number may ask for a line, and seven for an arc of five curves
      const room = length * 60 + 2048;
      this.reserve(length + room + 128);
      const source = this.take(length, 1);
      const numbers = this.take(7, 8);
      const out = this.take(room, 1);

      const { bytes } = this;
      for (let i = 0; i < length; i += 1) {
        bytes[source + i] = Math.min(d.charCodeAt(i), 0xff);
      }

      const written = this.exports.text_path(
        source,
        length,
        numbers,
        7,
        out,
        room,
      );
      if (!written) return null;
      return this.read(out, Math.max(written - 2, 0));
    });
  }

  /**
   * Decodes a PNG with transparency: the high byte of every colour channel, and
   * of every alpha. Images with a palette only get the alphas. Leaves other
   * PNGs, and those that are not as they should be, to JavaScript.
   */
  image(png: PngImage): { colors: Uint8Array; alpha: Uint8Array } | null {
    const { width, height, bits, imgData, hasAlphaChannel } = png;
    const table = hasAlphaChannel ? [] : png.transparency.indexed;
    if (!table || png.interlaceMethod || !imgData.length) return null;
    if (bits !== 8 && !(bits === 16 && hasAlphaChannel)) return null;

    const channels = hasAlphaChannel ? png.colors : 0;
    const pixels = width * height;
    const total = (width * (channels + 1) * (bits / 8) + 1) * height;
    if (!pixels || total > LARGEST_IMAGE) return null;

    return this.run(() => {
      const size = imgData.length + 256 + pixels * (channels + 1) + total;
      const input = this.exports.blood_alloc(size, 8) >>> 0;
      if (!input) return null;
      const lookup = input + imgData.length;
      const colors = lookup + 256;
      const alpha = colors + pixels * channels;
      const room = alpha + pixels;

      this.look();
      this.bytes.set(imgData, input);
      for (let i = 0; i < 256; i += 1) this.bytes[lookup + i] = table[i] ?? 0;

      const done = this.exports.text_image(
        input,
        imgData.length,
        lookup,
        256,
        room,
        total,
        colors,
        pixels * channels,
        alpha,
        pixels,
        width,
        height,
        channels,
        bits / 8,
      );
      this.look();
      const result = done
        ? {
            colors: this.bytes.slice(colors, alpha),
            alpha: this.bytes.slice(alpha, room),
          }
        : null;
      this.exports.blood_free(input, size);
      return result;
    });
  }

  /**
   * Resolves the value of a style to its parts, with lengths in points.
   *
   * @param kind - What the value is, from `StyleKind`
   * @param settings - The points in a px, in a rem, and in a hundredth of the
   *   width and of the height
   */
  style(kind: number, value: string, settings: number[]): StylePart[] | null {
    const { length } = value;
    if (!length || length > LONGEST_STYLE || !/^[ -~]+$/.test(value)) {
      return null;
    }

    return this.run(() => {
      this.reserve(length + 1024);
      const source = this.take(length, 1);
      const given = this.take(4, 8);
      const kinds = this.take(STYLE_PARTS, 4);
      const values = this.take(STYLE_PARTS, 8);

      const { bytes, floats, ints } = this;
      for (let i = 0; i < length; i += 1) {
        bytes[source + i] = value.charCodeAt(i);
      }
      for (let i = 0; i < 4; i += 1) floats[given / 8 + i] = settings[i];

      const count = this.exports.text_style(
        source,
        length,
        given,
        4,
        kinds,
        STYLE_PARTS,
        values,
        STYLE_PARTS,
        kind,
      );
      if (!count) return null;

      const parts: StylePart[] = [];
      for (let i = 0; i < count; i += 1) {
        const part = floats[values / 8 + i];
        switch (ints[kinds / 4 + i]) {
          case 0:
            parts.push(undefined);
            break;
          case 1:
            parts.push(part);
            break;
          case 2: {
            const start = Math.floor(part / 65536);
            parts.push(value.slice(start, start + (part % 65536)));
            break;
          }
          case 3:
            parts.push(`#${part.toString(16).toUpperCase().padStart(6, '0')}`);
            break;
          case 4:
            parts.push(`#${part.toString(16).toUpperCase().padStart(8, '0')}`);
            break;
          case 5:
            parts.push(STYLE_WORDS[part]);
            break;
          default:
            parts.push(OPERATIONS[part]);
        }
      }
      return parts;
    });
  }
}
