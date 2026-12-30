import { beforeAll, describe, expect, test } from 'vitest';
import bidiFactory from 'bidi-js';
import { getText, loadText, type TextCore } from '@react-pdf/blood-core';

import { findBreaks } from '../../src/engines/linebreaker';
import knuthPlass from '../../src/engines/linebreaker/knuthPlass';
import getDistances from '../../src/engines/justification/getDistances';
import getFactors, {
  describeGlyphs,
  getRules,
} from '../../src/engines/justification/getFactors';

// Compares the text core with the JavaScript it stands in for.
const RUNS = Number(process.env.CORE_RUNS) || 3000;
const SEED = Number(process.env.CORE_SEED) || 1;

const random = (seed: number) => {
  let state = (seed * 48271) % 2147483647 || 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
};

const pick = <T>(next: () => number, values: T[]) =>
  values[Math.floor(next() * values.length)];

describe('text core', () => {
  let core: TextCore;

  beforeAll(async () => {
    await loadText();
    core = getText() as TextCore;
  });

  const createNodes = (next: () => number, length: number) => {
    const nodes: any[] = [];
    const round = next() < 0.5;
    const size = (max: number) =>
      round ? Math.floor(next() * max) : next() * max;
    for (let i = 0; i < length; i += 1) {
      const kind = next();
      if (kind < 0.5) nodes.push(knuthPlass.box(size(60), i, i + 1));
      else if (kind < 0.8) {
        const width = next() < 0.05 ? 0 : size(8);
        nodes.push(knuthPlass.glue(width, i, i + 1, width / 2, width / 3));
      } else {
        const cost = pick(next, [0, 100, 600, -50, 10000, -10000]);
        const flagged = pick(next, [0, 1]);
        nodes.push(knuthPlass.penalty(pick(next, [0, 5]), cost, flagged));
      }
    }
    nodes.push(knuthPlass.glue(0, length, length, knuthPlass.infinity, 0));
    nodes.push(knuthPlass.penalty(0, -knuthPlass.infinity, 1));
    return nodes;
  };

  test('breaks lines like Knuth & Plass and best fit in JavaScript', () => {
    let fitted = 0;
    for (let i = 0; i < RUNS; i += 1) {
      const next = random(SEED * 1_000_003 + i);
      const nodes = createNodes(next, Math.floor(next() ** 2 * 120));
      const widths = Array.from({ length: 1 + Math.floor(next() * 4) }, () =>
        pick(next, [0, 20, 60, 100, 200.5, 400]),
      );
      const tolerance = pick(next, [1, 3, 4, 10]);
      const expected = findBreaks(nodes, widths, tolerance);
      if (!knuthPlass(nodes, widths, 54).length) fitted += 1;
      const actual = core.break(nodes, widths, tolerance);
      expect({ i, breaks: actual }).toEqual({ i, breaks: expected });
    }
    expect(fitted).toBeGreaterThan(RUNS / 100);
  });

  test('breaks long paragraphs, whose search needs more room', () => {
    const next = random(SEED);
    const nodes = createNodes(next, 6000);
    const widths = [150, 200];
    const expected = findBreaks(nodes, widths, 4);
    expect(core.break(nodes, widths, 4)).toEqual(expected);
  });

  test('justifies like JavaScript', () => {
    for (let i = 0; i < RUNS; i += 1) {
      const next = random(SEED * 1_000_003 + i);
      const runs = Array.from({ length: 1 + Math.floor(next() * 3) }, () => ({
        glyphs: Array.from({ length: Math.floor(next() * 12) }, () =>
          pick(next, [
            { id: 1, codePoints: [97] },
            { id: 1, codePoints: [97] },
            { id: 2, codePoints: [32] },
            { id: 3, codePoints: [0x301], isMark: true },
          ]),
        ),
      }));
      const line: any = { runs };
      if (runs.every(({ glyphs }) => !glyphs.length)) continue;

      const rule = () => ({
        before: next(),
        after: next(),
        priority: Math.floor(next() * 4),
        unconstrained: next() < 0.4,
      });
      const options: any =
        next() < 0.4
          ? {}
          : { expandCharFactor: rule(), expandWhitespaceFactor: rule() };
      const gap = (next() - 0.3) * pick(next, [0.1, 3, 40, 500]);
      const { letters, spaces } = getRules(gap, options);
      const expected = getDistances(gap, getFactors(gap, line, options));
      const actual = core.justify(describeGlyphs(line), letters, spaces, gap);
      expect({ i, distances: Array.from(actual!) }).toEqual({
        i,
        distances: expected,
      });
    }
  });

  test('finds the bidi levels bidi-js finds', () => {
    const bidi = bidiFactory();
    const chars = [
      ...['a', 'b', ' ', '1', '2', '+', ',', '.', '$', '%', '\t', '\n', '-'],
      ...['\u05d0', '\u05d1', '\u0627', '\u0628', '\u0661', '\u0662'],
      ...['\u0301', '\u064b', '\u200b', '\u00ad', '\u200e', '\u200f'],
      ...['(', ')', '[', ']', '\u2329', '\u232a', '\u3008', '\u3009'],
      ...['\u202a', '\u202b', '\u202c', '\u202d', '\u202e'],
      ...['\u2066', '\u2067', '\u2068', '\u2069', '\u2029', '\ud83d\ude00'],
    ];
    for (let i = 0; i < RUNS * 4; i += 1) {
      const next = random(SEED * 1_000_003 + i);
      const plain = next() < 0.4 ? 31 : chars.length;
      const length = 1 + Math.floor(next() ** 2 * 60);
      const text = Array.from(
        { length },
        () => chars[Math.floor(next() * plain)],
      ).join('');
      const direction = pick(next, ['ltr', 'rtl', undefined]) as any;
      const expected = Array.from(
        bidi.getEmbeddingLevels(text, direction).levels,
      );
      const actual = Array.from(core.levels(text, direction, bidi)!);
      expect({ text, direction, actual }).toEqual({
        ...{ text, direction },
        actual: expected,
      });
    }
  });

  test('nests embeddings as deep as they may go, and deeper', () => {
    const bidi = bidiFactory();
    for (const open of ['\u202b', '\u202a', '\u2067', '\u2066', '\u202e']) {
      const text = `${open.repeat(140)}a\u05d01${'\u2069\u202c'.repeat(150)}b`;
      const expected = bidi.getEmbeddingLevels(text, undefined).levels;
      const actual = core.levels(text, undefined, bidi)!;
      expect(Array.from(actual)).toEqual(Array.from(expected));
    }
  });
});
