import { expect, test, vi } from 'vitest';
import * as core from '@react-pdf/blood-core';

import renderGlyphs from '../../src/primitives/renderGlyphs';

// Compares the text core with the JavaScript it stands in for.
const RUNS = Number(process.env.CORE_RUNS) || 3000;
const SEED = Number(process.env.CORE_SEED) || 1;

vi.mock('@react-pdf/blood-core', async (original) => {
  const module = await original<typeof core>();
  return { ...module, getText: vi.fn(module.getText) };
});

const random = (seed: number) => {
  let state = (seed * 48271) % 2147483647 || 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
};

const write = (glyphs: any[], positions: any[], font: any, size: number) => {
  let content = '';
  const ctx: any = {
    _fontSize: size,
    _font: { ref: () => 'ref', id: 'F1', widths: [], unicode: [], ...font },
    page: { height: 841.89, fonts: {} },
    save: () => ctx.addContent('q'),
    restore: () => ctx.addContent('Q'),
    transform: (...values: number[]) => ctx.addContent(`${values} cm`),
    addContent: (text: string) => {
      content += `${text}\n`;
    },
  };
  let error = null;
  try {
    renderGlyphs(ctx, glyphs, positions, 0, 0);
  } catch (e) {
    error = String(e);
  }
  return { content, error };
};

test('writes text like JavaScript', async () => {
  await core.loadText();
  const text = core.getText()!;
  const show = vi.spyOn(text, 'show');

  for (let i = 0; i < RUNS; i += 1) {
    const next = random(SEED * 1_000_003 + i);
    const count = Math.floor(next() ** 2 * 80);
    const scale = 10 ** Math.floor(next() * 9 - 4);
    const shift = () => (next() < 0.9 ? 0 : (next() - 0.5) * 20 * scale);
    const unitsPerEm = next() < 0.5 ? 1000 : 2048;
    const size = [12, 9.5, 7.123456789, 0.01, 300][Math.floor(next() * 5)];
    const glyphs = Array.from({ length: count }, () => ({
      id: Math.floor(next() * 256),
      advanceWidth: Math.floor(next() * unitsPerEm),
      codePoints: [97],
    }));
    const positions = glyphs.map(({ advanceWidth }) => ({
      xAdvance:
        (advanceWidth * size) / unitsPerEm +
        (next() < 0.8 ? 0 : (next() - 0.5) * scale),
      yAdvance: 0,
      xOffset: shift(),
      yOffset: next() < 0.02 ? undefined : shift(),
    }));
    if (count && next() < 0.02) positions[0].xAdvance = NaN;
    if (count && next() < 0.02) positions[0].xAdvance = 1e18;
    const font = {
      font: { unitsPerEm },
      scale: 1,
      subset:
        next() < 0.5 ? { includeGlyph: (id: number) => id * 270 } : undefined,
    };

    vi.mocked(core.getText).mockReturnValue(null);
    const expected = write(glyphs, positions, font, size);
    vi.mocked(core.getText).mockReturnValue(text);
    expect({ i, ...write(glyphs, positions, font, size) }).toEqual({
      i,
      ...expected,
    });
  }

  // Only numbers that do not print as plain decimals are left to JavaScript
  const left = show.mock.results.filter(
    ({ value }, i) => value === null && show.mock.calls[i][0].length > 0,
  );
  expect(left.length).toBeLessThan(RUNS / 10);
});
