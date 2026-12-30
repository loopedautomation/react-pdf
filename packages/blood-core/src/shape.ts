/* eslint-disable no-underscore-dangle */
import { getCategory, getScript, isDigit, isMark } from 'unicode-properties';

// Keep in step with shape/table.blood.
const STRIDE = 10;
const TEXT = 7;
const LENGTH = 8;
const FEATURES = 9;

/** What the core wants to know about a character. */
const DIGIT = 65536;
const TRANSPARENT = 131072;

// Features that fontkit gives to some glyphs of a run only, and the bit of each.
const LOCAL: Record<string, number> = {
  ...{ isol: 2, fina: 4, fin2: 8, fin3: 16, medi: 32, med2: 64, init: 128 },
  ...{ frac: 256, numr: 512, dnom: 1024 },
};

/** Runs with other characters than one code unit long go to fontkit. */
const CODES = 0x10000;

/** Stands for a table the font does not have. */
const MISSING = 0xffffffff;

// 0 is a code unit not looked at yet.
const UNSUPPORTED = 1;
const COMMON = 2;

// Scripts that fontkit shapes with its default shaper, or with that for cursive
// scripts or Hebrew, and their tags. The numbers continue the ones above.
const SCRIPTS: Record<string, string> = {
  ...{ Arabic: 'arab', Armenian: 'armn', Bopomofo: 'bopo', Braille: 'brai' },
  ...{ Canadian_Aboriginal: 'cans', Cherokee: 'cher', Coptic: 'copt' },
  ...{ Cyrillic: 'cyrl', Ethiopic: 'ethi', Georgian: 'geor' },
  ...{ Glagolitic: 'glag', Greek: 'grek', Han: 'hani', Hangul: 'hang' },
  ...{ Hebrew: 'hebr', Hiragana: 'hira', Katakana: 'kana', Latin: 'latn' },
  ...{ Lisu: 'lisu', Mandaic: 'mand', Mongolian: 'mong', Nko: 'nko ' },
  ...{ Ogham: 'ogam', Phags_Pa: 'phag', Runic: 'runr', Samaritan: 'samr' },
  ...{ Syriac: 'syrc', Thaana: 'thaa', Tifinagh: 'tfng', Vai: 'vai ' },
  ...{ Yi: 'yi  ' },
};
const NAMES = Object.keys(SCRIPTS);
const TAGS = ['zzzz', ...Object.values(SCRIPTS)];
const HEBREW = COMMON + 1 + NAMES.indexOf('Hebrew');

type ShapeExports = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  blood_alloc: (bytes: number, align: number) => number;
  blood_free: (pointer: number, bytes: number) => void;
  shape_substitute: (
    ...args: [
      ...[tables: number, tableBytes: number],
      ...[run: number, runSlots: number],
      ...[positions: number, positionSlots: number],
      ...[lookups: number, lookupSlots: number],
      ...[regions: number, regionCount: number],
      ...[table: number, gdef: number, count: number, capacity: number],
      ...[length: number, joining: number],
    ]
  ) => number;
  shape_position: (
    ...args: [
      ...[tables: number, tableBytes: number],
      ...[run: number, runSlots: number],
      ...[positions: number, positionSlots: number],
      ...[lookups: number, lookupSlots: number],
      ...[regions: number, regionCount: number],
      ...[table: number, gdef: number, count: number],
    ]
  ) => void;
  shape_kern: (
    ...args: [
      ...[tables: number, tableBytes: number],
      ...[run: number, runSlots: number],
      ...[positions: number, positionSlots: number],
      ...[table: number, count: number],
    ]
  ) => void;
};

// The parts of fontkit used here are not in its types.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Font = any;
type Glyph = any;
type Processor = any;
/* eslint-enable @typescript-eslint/no-explicit-any */

type Layout = (
  string: unknown,
  features?: unknown,
  script?: unknown,
  language?: unknown,
  direction?: unknown,
) => unknown;

/** A list in the core's memory. */
type Slice = { pointer: number; length: number };

/** What fontkit does to every run of one script with one set of features. */
type Plan = {
  substitutions: Slice;
  positions: Slice;
  features: Record<string, unknown>;
  joining: boolean;
  /** Whether the `kern` table applies. */
  kern: boolean;
};

/** A glyph to shape. */
type Input = { id: number; codePoints: number[] };

/** A font's tables in the core's memory. */
type Tables = {
  bytes: Slice;
  gsub: number;
  gpos: number;
  gdef: number;
  kern: number;
  regions: Slice;
};

/** Teaches a font to shape in the core. */
export type Shaper = (font: Font) => void;

// Invisible characters, which get a space without a width after shaping.
const isIgnorable = (code: number) =>
  code === 0xad ||
  code === 0x34f ||
  code === 0x61c ||
  code === 0x17b4 ||
  code === 0x17b5 ||
  (code >= 0x180b && code <= 0x180e) ||
  (code >= 0x200b && code <= 0x200f) ||
  (code >= 0x202a && code <= 0x202e) ||
  (code >= 0x2060 && code <= 0x206f) ||
  code === 0xfeff ||
  (code >= 0xfff0 && code <= 0xfff8);

const kinds = new Uint8Array(CODES);

// What is said about each code unit: the bits above, and whether it is a mark
// or invisible.
const facts = new Uint32Array(CODES);
const COMBINING = 1;
const INVISIBLE = 2;

const factsOf = (code: number) => {
  const category = getCategory(code);
  let fact = isDigit(code) ? DIGIT : 0;
  if (['Mn', 'Me', 'Cf'].includes(category)) fact += TRANSPARENT;
  if (isMark(code)) fact += COMBINING;
  if (isIgnorable(code)) fact += INVISIBLE;
  return fact;
};

const classify = (code: number) => {
  const script = getScript(code);
  const index = NAMES.indexOf(script);
  let kind = UNSUPPORTED;
  if (['Common', 'Inherited', 'Unknown'].includes(script)) kind = COMMON;
  else if (index >= 0) kind = COMMON + 1 + index;
  // Halves of surrogate pairs and selectors, which go with the one before
  if (
    (code >= 0xd800 && code <= 0xdfff) ||
    (code >= 0xfe00 && code <= 0xfe0f)
  ) {
    kind = UNSUPPORTED;
  }
  facts[code] = factsOf(code);
  kinds[code] = kind;
  return kind;
};

/** An instance of the core and the room its runs share. */
class Core {
  exports: ShapeExports;

  run = 0;

  capacity = 0;

  runSlots = 0;

  positions = 0;

  /** Views of the two, kept until the memory or the room changes. */
  ints: Uint32Array | null = null;

  floats: Float64Array | null = null;

  constructor(module: WebAssembly.Module) {
    const instance = new WebAssembly.Instance(module, { env: {} });
    this.exports = instance.exports as unknown as ShapeExports;
    this.exports.__wasm_call_ctors?.();
    this.reserve(256);
  }

  allocate(bytes: number) {
    const pointer = this.exports.blood_alloc(Math.max(bytes, 8), 8) >>> 0;
    if (!pointer) throw new Error('Out of memory while shaping');
    return pointer;
  }

  free({ pointer }: Slice, bytes: number) {
    this.exports.blood_free(pointer, Math.max(bytes, 8));
  }

  /** Makes room for runs that have up to `capacity` glyphs at any point. */
  reserve(capacity: number) {
    if (capacity > this.capacity) {
      if (this.capacity) {
        this.free({ pointer: this.run, length: 0 }, this.runSlots * 4);
        this.free({ pointer: this.positions, length: 0 }, this.capacity * 32);
      }
      this.capacity = capacity;
      // Records, then code points with those of every ligature made on the way.
      this.runSlots = capacity * (STRIDE + 8);
      this.run = this.allocate(this.runSlots * 4);
      this.positions = this.allocate(capacity * 32);
      this.ints = null;
    }
    const { buffer } = this.exports.memory;
    if (!this.ints || !this.floats || this.ints.buffer !== buffer) {
      this.ints = new Uint32Array(buffer, this.run, this.runSlots);
      this.floats = new Float64Array(buffer, this.positions, this.capacity * 4);
    }
    return { ints: this.ints, floats: this.floats };
  }

  store(values: Uint8Array | Uint32Array | Float64Array): Slice {
    const pointer = this.allocate(values.byteLength);
    new Uint8Array(this.exports.memory.buffer).set(
      new Uint8Array(values.buffer, values.byteOffset, values.byteLength),
      pointer,
    );
    return { pointer, length: values.length };
  }
}

const readTable = (font: Font, tag: string): Uint8Array => {
  if (!font[tag]) return new Uint8Array(0);
  const { buffer, pos } = font._getTableStream(tag);
  const { length } = font.directory.tables[tag];
  return new Uint8Array(buffer.buffer, buffer.byteOffset + pos, length);
};

/**
 * How much each region of a variable font applies at its coordinates, or null
 * if the font stores its deltas in a way the core does not read.
 */
const readRegions = (font: Font): Float64Array | null => {
  const store = font.GDEF?.itemVariationStore;
  const variation = font._variationProcessor;
  if (!store || !variation) return new Float64Array(0);
  // One more than needed, so that it is never empty: empty means no variation.
  const count = store.variationRegionList.regionCount;
  const regions = new Float64Array(count + 1);
  for (let outer = 0; outer < store.itemVariationData.length; outer += 1) {
    const data = store.itemVariationData[outer];
    if (!data || data.shortDeltaCount > data.regionIndexCount) return null;
    const blend = variation.getBlendVector(store, outer);
    data.regionIndexes.forEach((region: number, i: number) => {
      regions[region] = blend[i];
    });
  }
  return regions;
};

const storeTables = (core: Core, font: Font): Tables | null => {
  const regions = readRegions(font);
  if (!regions) return null;
  const parts = ['GSUB', 'GPOS', 'GDEF', 'kern'].map((tag) =>
    readTable(font, tag),
  );
  // Starts at 1, because 0 is no table to the core.
  let size = 1;
  const [gsub, gpos, gdef, kern] = parts.map(({ length }) => {
    const start = size;
    size += length;
    return length ? start : MISSING;
  });
  const bytes = new Uint8Array(size);
  parts.forEach((part, i) => {
    if (part.length) bytes.set(part, [gsub, gpos, gdef, kern][i]);
  });
  return {
    bytes: core.store(bytes),
    gsub,
    gpos,
    gdef: gdef === MISSING ? 0 : gdef,
    kern,
    regions: core.store(regions),
  };
};

/** Whether the core can read a font's `kern` table. */
const canKern = ({ version, tables }: Font) =>
  version === 0 &&
  tables.every(
    ({ format, length, subtable }: Font) =>
      format === 0 &&
      (tables.length === 1 || length >= 14 + subtable.nPairs * 6),
  );

const DEFAULT_SCRIPTS = ['DFLT', 'dflt', 'latn'];

/**
 * Lists the lookups fontkit would run, with the alternate each asks for and the
 * bits of the glyphs it is for.
 */
const listLookups = (
  processor: Processor | null,
  stages: string[][],
  active: Record<string, unknown>,
  userFeatures: Record<string, unknown> | null,
) => {
  const list: number[] = [];
  if (!processor) return new Uint32Array(0);
  for (const stage of stages) {
    if (stage.length > 0) {
      for (const { feature, index } of processor.lookupsForFeatures(stage)) {
        const bits = feature in active ? 1 : LOCAL[feature];
        if (bits) {
          const choice = userFeatures?.[feature] as number;
          const chosen = Number.isInteger(choice) && choice > 0;
          list.push(index, chosen ? choice - 1 : 0, bits);
        }
      }
    }
  }
  return new Uint32Array(list);
};

/** Builds the shaper over the compiled core. */
export const createShaper = (module: WebAssembly.Module): Shaper => {
  let core = new Core(module);

  // Gives back a font's memory once the font is gone.
  const registry =
    typeof FinalizationRegistry === 'undefined'
      ? null
      : new FinalizationRegistry<() => void>((release) => release());

  return (font) => {
    if (typeof font.layout !== 'function') return;

    // fontkit's own implementation, for everything the core does not cover.
    const original: Layout = font.layout.bind(font);
    const glyphIds = new Uint32Array(CODES);
    const glyphs = new Map<number, Glyph>();
    const composed = new Map<string, Input[]>();
    let plans = new Map<string, Plan | null>();
    let tables: Tables | null = null;
    let owner: Core | null = null;
    let supported = true;
    // The script fontkit used last, for fonts where that matters.
    let lastScript = '';
    let scripted: boolean | undefined;
    /* eslint-disable @typescript-eslint/no-explicit-any */
    let GlyphRun: any;
    let GlyphPosition: any;
    /* eslint-enable @typescript-eslint/no-explicit-any */

    /** Has fontkit plan a run, and keeps what it decides. */
    const plan = (script: string, features: unknown): Plan | null => {
      const engine = font._layoutEngine?.engine;
      const position = engine?.GPOSProcessor;
      const substitute = engine?.GSUBProcessor;
      // Apple's way of shaping
      if (engine && !position && !substitute) return null;
      for (const processor of [position, substitute]) {
        // Without either script fontkit goes by the run before.
        if (processor && !processor.findScript([script, ...DEFAULT_SCRIPTS])) {
          return null;
        }
      }

      const sample = original('a', undefined, undefined, undefined, 'ltr') as {
        constructor: unknown;
        positions: { constructor: unknown }[];
      };
      GlyphRun = sample.constructor;
      GlyphPosition = sample.positions[0].constructor;

      const run = new GlyphRun(
        [font.glyphForCodePoint(97)],
        features,
        script,
        undefined,
        'ltr',
      );
      engine?.setup(run);
      const kern =
        !position?.features.kern && run.features.kern !== false && !!font.kern;
      if (kern) {
        if (!canKern(font.kern)) return null;
        run.features = { ...run.features, kern: true };
      }
      if (!engine) {
        const none = () => core.store(new Uint32Array(0));
        return {
          ...{ substitutions: none(), positions: none() },
          ...{ features: run.features, joining: false, kern },
        };
      }
      const { shaper, plan: steps, glyphInfos } = engine;
      const usable =
        ['latn', 'arab', 'hebr'].some((tag) => shaper.scripts.includes(tag)) &&
        shaper.zeroMarkWidths === 'AFTER_GPOS' &&
        steps.stages.every(Array.isArray);
      const active = glyphInfos[0].features;
      const list = (processor: Processor | null) =>
        core.store(
          listLookups(processor, steps.stages, active, steps.userFeatures),
        );
      const result = usable
        ? {
            substitutions: list(substitute),
            positions: list(position),
            features: run.features,
            joining: shaper.scripts.includes('arab'),
            kern,
          }
        : null;
      engine.cleanup();
      return result;
    };

    const prepare = () => {
      owner = core;
      plans = new Map();
      tables = storeTables(core, font);
      if (!tables) {
        supported = false;
        return;
      }
      const { bytes, regions } = tables;
      const held = plans;
      const home = core;
      registry?.register(font, () => {
        if (home !== core) return;
        home.free(bytes, bytes.length);
        home.free(regions, regions.length * 8);
        for (const each of held.values()) {
          if (each) {
            home.free(each.substitutions, each.substitutions.length * 4);
            home.free(each.positions, each.positions.length * 4);
          }
        }
      });
    };

    const glyphFor = (ints: Uint32Array, at: number): Glyph => {
      const id = ints[at];
      const text = ints[at + TEXT];
      const length = ints[at + LENGTH];
      if (length !== 1 || ints[text] >= CODES) {
        return font.getGlyph(
          id,
          Array.from(ints.subarray(text, text + length)),
        );
      }
      const code = ints[text];
      const key = id * CODES + code;
      let glyph = glyphs.get(key);
      if (!glyph) {
        glyph = font.getGlyph(id, [code]);
        glyphs.set(key, glyph);
      }
      return glyph;
    };

    /** The id of a character's glyph, plus one. */
    const idOf = (code: number) => {
      const id = (font.glyphForCodePoint(code)?.id ?? 0) + 1;
      if (code < CODES) glyphIds[code] = id;
      return id;
    };

    /**
     * Has fontkit write a letter with its marks, or one the font lacks, with
     * the characters that the font has.
     */
    const compose = (cluster: string, script: string) => {
      const key = script + cluster;
      let result = composed.get(key);
      if (!result) {
        const { engine } = font._layoutEngine;
        engine.setup(
          new GlyphRun(
            font.glyphsForString(cluster),
            undefined,
            script,
            undefined,
            'ltr',
          ),
        );
        result = engine.glyphInfos.map(({ id, codePoints }: Input) => ({
          id,
          codePoints,
        })) as Input[];
        engine.cleanup();
        if (composed.size >= 5000) composed.clear();
        composed.set(key, result);
      }
      return result;
    };

    /** Lists the glyphs to shape, or returns null for what fontkit has to do. */
    const tabled = !!(font.GSUB || font.GPOS);
    const processors = () =>
      ['GSUBProcessor', 'GPOSProcessor']
        .map((name) => font._layoutEngine.engine?.[name])
        .filter(Boolean);

    const read = (string: string, script: string, hebrew: boolean) => {
      const count = string.length;
      const list: (Input | number)[] = [];
      let reordered = 0;
      let i = 0;
      while (i < count) {
        const code = string.charCodeAt(i);
        const start = i;
        const id = glyphIds[code] || idOf(code);
        const alone = facts[code] & COMBINING;
        i += 1;
        if (!alone) {
          while (i < count && facts[string.charCodeAt(i)] & COMBINING) i += 1;
        }
        // Only the first three marks of a Hebrew run change places.
        if (hebrew && alone) return null;
        if (hebrew && i - start > 3) reordered += 1;
        if (alone || (i === start + 1 && (id > 1 || !tabled))) list.push(code);
        else if (!tabled) return null;
        else list.push(...compose(string.slice(start, i), script));
      }
      return reordered > 1 ? null : list;
    };

    const shape = (string: string, features: unknown): unknown => {
      let kind = COMMON;
      let seen = 0;
      for (let i = 0; i < string.length; i += 1) {
        const code = string.charCodeAt(i);
        const own = kinds[code] || classify(code);
        if (own === UNSUPPORTED) return null;
        if (kind === COMMON) kind = own;
        seen |= facts[code];
      }

      if (owner !== core) prepare();
      if (!tables) return null;

      const script = TAGS[kind - COMMON];
      const key = features ? script + JSON.stringify(features) : script;
      let steps = plans.get(key);
      if (steps === undefined) {
        steps = plan(script, features);
        plans.set(key, steps);
      }
      if (!steps) return null;

      const list = read(string, script, kind === HEBREW);
      if (!list) return null;
      const count = list.length;

      const capacity = count * 4 + 32;
      const { ints, floats } = core.reserve(capacity);
      const { exports } = core;
      const text = capacity * STRIDE;
      let length = 0;
      for (let i = 0; i < count; i += 1) {
        const item = list[i];
        const at = i * STRIDE;
        ints[at + TEXT] = text + length;
        if (typeof item === 'number') {
          ints[at] = glyphIds[item] - 1;
          ints[at + LENGTH] = 1;
          ints[at + FEATURES] = facts[item] & (DIGIT | TRANSPARENT);
          ints[text + length] = item;
          length += 1;
        } else {
          const { id, codePoints } = item;
          const [first] = codePoints;
          const fact = factsOf(first);
          ints[at] = id;
          ints[at + LENGTH] = codePoints.length;
          ints[at + FEATURES] = fact & (DIGIT | TRANSPARENT);
          for (const code of codePoints) {
            ints[text + length] = code;
            length += 1;
          }
          seen |= fact;
        }
      }
      // Without classes in the font, fontkit goes by the characters of a glyph.
      if (seen & COMBINING && !font.GDEF?.glyphClassDef) return null;
      if (scripted === undefined) {
        scripted = processors().some(
          (processor) => !processor.findScript(DEFAULT_SCRIPTS),
        );
      }
      if (scripted && lastScript !== script) {
        for (const processor of processors()) {
          processor.selectScript(script, undefined, 'ltr');
        }
        lastScript = script;
      }

      const { bytes, regions } = tables;
      const { substitutions, positions } = steps;
      // Nothing goes by the classes in fonts without the other tables.
      const classes = tabled ? tables.gdef : 0;
      const total = exports.shape_substitute(
        ...([bytes.pointer, bytes.length, core.run, core.runSlots] as const),
        ...([core.positions, 0] as const),
        ...([substitutions.pointer, substitutions.length] as const),
        ...([regions.pointer, 0] as const),
        tables.gsub,
        ...([classes, count, capacity] as const),
        ...([length, steps.joining ? 1 : 0] as const),
      );

      const outGlyphs: Glyph[] = [];
      floats.fill(0, 0, total * 4);
      for (let i = 0; i < total; i += 1) {
        const glyph = glyphFor(ints, i * STRIDE);
        outGlyphs.push(glyph);
        floats[i * 4] = glyph.advanceWidth;
        // Without GPOS, fontkit places marks by the shapes of the glyphs.
        if (glyph.isMark && !font.GPOS) return null;
      }

      exports.shape_position(
        ...([bytes.pointer, bytes.length, core.run, core.runSlots] as const),
        ...([core.positions, total * 4] as const),
        ...([positions.pointer, positions.length] as const),
        ...([regions.pointer, regions.length] as const),
        ...([tables.gpos, classes, total] as const),
      );
      if (steps.kern) {
        exports.shape_kern(
          ...([bytes.pointer, bytes.length, core.run, core.runSlots] as const),
          ...([core.positions, total * 4, tables.kern, total] as const),
        );
      }

      const run = new GlyphRun(outGlyphs, undefined, script, undefined, 'ltr');
      run.features = { ...steps.features };
      if (seen & INVISIBLE) {
        for (let i = 0; i < total; i += 1) {
          const [code] = outGlyphs[i].codePoints;
          if (
            code !== undefined &&
            isIgnorable(code) &&
            outGlyphs[i].id === idOf(code) - 1
          ) {
            outGlyphs[i] = font.glyphForCodePoint(32);
            floats[i * 4] = 0;
            floats[i * 4 + 1] = 0;
          }
        }
      }
      run.positions = outGlyphs.map((_, i) => {
        const at = i * 4;
        return new GlyphPosition(
          floats[at],
          floats[at + 1],
          floats[at + 2],
          floats[at + 3],
        );
      });
      return run;
    };

    font.layout = ((string, features, script, language, direction) => {
      if (
        supported &&
        typeof string === 'string' &&
        string.length > 0 &&
        script == null &&
        language == null &&
        direction === 'ltr' &&
        (features === undefined ||
          (features !== null && typeof features === 'object'))
      ) {
        try {
          const run = shape(string, features);
          if (run) return run;
        } catch (error) {
          // The core stops on a font it cannot make sense of, and cannot be
          // used again after that. Leave this font to fontkit, which reports
          // what is wrong or copes.
          supported = false;
          if (error instanceof WebAssembly.RuntimeError)
            core = new Core(module);
        }
      }
      lastScript = '';
      return original(string, features, script, language, direction);
    }) satisfies Layout;
  };
};
