/* eslint-disable @typescript-eslint/no-explicit-any, no-underscore-dangle */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as fontkit from 'fontkit';
import { describe, expect, test } from 'vitest';

import { loadShaper } from '../src';

// The core has to shape exactly like fontkit. SHAPE_FONTS names more folders
// of fonts to compare with, separated by colons; SHAPE_RUNS is the number of
// random runs for each font.
const RUNS = Number(process.env.SHAPE_RUNS ?? 150);
const SEED = Number(process.env.SHAPE_SEED ?? 1);
const EXTRA = process.env.SHAPE_FONTS?.split(':') ?? [];

const local = (path: string) =>
  fileURLToPath(new URL(`../../../${path}`, import.meta.url));

const FOLDERS = [
  local('apps/examples/public'),
  local('packages/textkit/tests/assets'),
  local('packages/layout/tests/assets'),
  ...EXTRA,
];

const files = FOLDERS.flatMap((folder) =>
  readdirSync(folder, { recursive: true })
    .map(String)
    .filter((name) => /\.(ttf|otf|woff2?)$/.test(name))
    .map((name) => `${folder}/${name}`),
);

const shaper = await loadShaper();

const random = (seed: number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const WORDS = [
  ...['Invoice', 'office', 'affluent', 'fjord', 'AVATAR', 'To.', 'Wäsche'],
  ...['R 1,234.50', '2026-12-30', '#1 (x2)', '10:30', '->', '=>', '!=', '...'],
  ...['naïve', 'Ångström', 'Łódź', 'ſt', 'Ĳssel', 'Đà', '“quoted”', 'it’s'],
  ...['Привет', 'Її', 'Ελλάδα', 'ώρα', '€ 5', '•', '–', '—', '×', 'ﬁ', '½'],
  ...['1/2', '1⁄2', 'e\u0301', 'e\u0323\u0301', 'co\u00adop', 'שלום', 'سلام'],
  ...[
    'مرحبا',
    'مُحَمَّد',
    'السلام',
    '(١٢٣)',
    'می\u200cخواهم',
    'لا',
    'ئۇيغۇر',
    'رقم',
  ],
  ...[
    'שָׁלוֹם',
    'בִּרְכָּה',
    'יְרוּשָׁלִַם',
    'ܫܠܡܐ',
    'ߒߞߏ',
    'ᠮᠣᠩᠭᠣᠯ',
    'Հայերեն',
  ],
  ...[
    'ქართული',
    '日本語',
    'ひらがな',
    'カタカナ',
    '한국어',
    'हिन्दी',
    'ไทย',
    'ấ',
    '😀',
  ],
  ...[
    '12⁄345',
    '⁄',
    '\u0301a',
    'x\u0302\u0323',
    '\ufeffa',
    'a\u034fb',
    'q\u0307\u0323',
  ],
];

const FEATURES = [
  ...[undefined, undefined, undefined, [], ['smcp'], ['tnum', 'ss01']],
  ...[
    { liga: false },
    { kern: false },
    { salt: 2, zero: true },
    { frac: true },
  ],
  ...[{ aalt: 3 }, { onum: true, dlig: true, swsh: 1 }],
];

const RANGES = [
  ...[
    [0x20, 0x7e],
    [0x20, 0x7e],
    [0xa0, 0x24f],
  ],
  ...[
    [0x250, 0x3ff],
    [0x400, 0x52f],
    [0x1e00, 0x24ff],
  ],
  ...[
    [0x590, 0x5f4],
    [0x600, 0x6ff],
    [0x600, 0x6ff],
    [0x621, 0x65f],
  ],
  ...[
    [0x700, 0x7ff],
    [0x840, 0x8ff],
    [0x1800, 0x18af],
    [0x2000, 0x206f],
  ],
  ...[
    [0x300, 0x36f],
    [0x3000, 0x30ff],
    [0xa840, 0xa877],
    [0xfb1d, 0xfefc],
  ],
];

const createText = (next: () => number, own: number[]) => {
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
  if (next() < 0.25) {
    // Neighbours among the characters of the font, which tend to share a script.
    const from = Math.floor(next() * own.length);
    const near = own.slice(from, from + 60);
    return Array.from({ length: 1 + Math.floor(next() * 10) }, () =>
      String.fromCodePoint(pick(near)),
    ).join('');
  }
  if (next() < 0.5) {
    // Now and then a paragraph, which outgrows the room the core starts with.
    const most = next() < 0.05 ? 200 : 5;
    return Array.from({ length: 1 + Math.floor(next() * most) }, () =>
      pick(WORDS),
    ).join(next() < 0.8 ? ' ' : '');
  }
  const [low, high] = pick(RANGES);
  return Array.from({ length: 1 + Math.floor(next() * 12) }, () =>
    String.fromCharCode(low + Math.floor(next() * (high - low + 1))),
  ).join('');
};

const describeRun = (font: any, text: string, features: unknown) => {
  try {
    const run = font.layout(text, features, undefined, undefined, 'ltr');
    return {
      glyphs: run.glyphs.map((glyph: any) => [glyph.id, ...glyph.codePoints]),
      positions: run.positions.map((position: any) => ({ ...position })),
      ...{ script: run.script, language: run.language },
      ...{ direction: run.direction, features: { ...run.features } },
      width: run.advanceWidth,
    };
  } catch (error) {
    return { error: String(error) };
  }
};

/** Hides tables of a font by giving them other names. */
const hideTables = (file: Buffer, tags: string[]) => {
  const count = file.readUInt16BE(4);
  for (let at = 12; at < 12 + count * 16; at += 16) {
    if (tags.includes(file.toString('latin1', at, at + 4))) {
      file.write('XXXX', at, 'latin1');
    }
  }
  return file;
};

/** Opens a font twice and has one of them shape in the core. */
const openPair = (path: string, hidden: string[] = []) => {
  const open = (): any =>
    fontkit.create(hideTables(readFileSync(path), hidden) as any);
  let pair = [open(), open()];
  if (pair[0].fonts || !pair[0].directory.tables.cmap) return null;
  const { variationAxes } = pair[0];
  const [axis] = Object.keys(variationAxes);
  if (axis) {
    const { min, max } = variationAxes[axis];
    const at = { [axis]: min + (max - min) * 0.7 };
    pair = pair.map((font) => font.getVariation(at));
  }
  let fallbacks = 0;
  const [plain, fast] = pair;
  const { layout } = fast;
  fast.layout = (...args: unknown[]) => {
    fallbacks += 1;
    return layout.apply(fast, args);
  };
  shaper(fast);
  return { plain, fast, countFallbacks: () => fallbacks };
};

describe('shaping', () => {
  const skipped: string[] = [];
  const left: string[] = [];

  // Goes first, while the core still has only the room it starts with.
  test('shapes runs that outgrow the room of the ones before', () => {
    const { plain, fast } = openPair(
      local('apps/examples/public/Roboto-Regular.ttf'),
    )!;
    for (let length = 100; length < 2000; length += 7) {
      const text = 'AVATAR To. '.repeat(200).slice(0, length);
      expect(describeRun(fast, text, undefined)).toEqual(
        describeRun(plain, text, undefined),
      );
    }
  });

  /** Shapes random text both ways, up to the first run that comes out different. */
  const compare = (pair: any, seed: number, runs: number) => {
    const next = random(seed);
    const own = pair.plain.characterSet.filter((code: number) => code > 31);
    if (!own.length) own.push(97);
    for (let i = 0; i < runs; i += 1) {
      const text = createText(next, own);
      const features = FEATURES[Math.floor(next() * FEATURES.length)];
      const expected = describeRun(pair.plain, text, features);
      const actual = describeRun(pair.fast, text, features);
      const asked = { text, features };
      if (!isDeepStrictEqual(actual, expected)) {
        return {
          actual: { asked, ...actual },
          expected: { asked, ...expected },
        };
      }
    }
    return { actual: null, expected: null };
  };

  test.each(files.filter((path) => !/\.woff2?$/.test(path)))(
    'shapes like fontkit without some tables of %s',
    (path) => {
      for (const hidden of [['GPOS'], ['GSUB'], ['GPOS', 'GSUB'], ['GDEF']]) {
        let pair;
        try {
          pair = openPair(path, hidden);
        } catch {
          // fontkit cannot open it either.
        }
        if (pair) {
          const runs = Math.ceil(RUNS / 3);
          const { actual, expected } = compare(pair, SEED + path.length, runs);
          expect(actual).toEqual(expected);
        }
      }
    },
  );

  test.each(files)('shapes like fontkit with %s', (path) => {
    let pair;
    try {
      pair = openPair(path);
    } catch {
      // fontkit cannot open it either.
    }
    if (!pair) return;
    const { actual, expected } = compare(pair, SEED + path.length, RUNS);
    expect(actual).toEqual(expected);
    // The first run of a script has fontkit plan it, so count from the second.
    describeRun(pair.fast, 'Total', undefined);
    const before = pair.countFallbacks();
    describeRun(pair.fast, 'Total', undefined);
    if (pair.countFallbacks() > before) skipped.push(path);
    for (const text of [
      'السلام عليكم',
      'مُحَمَّد',
      'שָׁלוֹם',
      'e\u0323\u0301x',
    ]) {
      describeRun(pair.fast, text, undefined);
      const start = pair.countFallbacks();
      describeRun(pair.fast, text, undefined);
      if (pair.countFallbacks() > start) left.push(`${text} in ${path}`);
    }
  });

  test('shapes plain Latin in the core', () => {
    if (process.env.SHAPE_VERBOSE) {
      // eslint-disable-next-line no-console
      console.log(
        `${skipped.length} of ${files.length} left to fontkit`,
        skipped,
      );
      // eslint-disable-next-line no-console
      console.log(left);
    }
    expect(skipped.filter((path) => path.includes('Roboto'))).toEqual([]);
    expect(left.filter((name) => /Cairo|NotoSansArabic/.test(name))).toEqual(
      [],
    );
  });

  test('leaves other calls to fontkit', () => {
    const { plain, fast } = openPair(
      local('packages/layout/tests/assets/font.ttf'),
    )!;
    for (const args of [
      ['abc'],
      [''],
      ['abc', ['liga'], 'latn', undefined, 'ltr'],
      ['abc', undefined, undefined, undefined, 'rtl'],
      [plain.glyphsForString('abc')],
    ]) {
      const ids = (font: any) =>
        font.layout(...args).glyphs.map((g: any) => g.id);
      expect(ids(fast)).toEqual(ids(plain));
    }
  });
});
