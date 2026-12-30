import { expect, test, vi } from 'vitest';
import * as core from '@react-pdf/blood-core';
import PDFDocument from 'pdfkit';

import renderPath from '../../src/primitives/renderPath';

// Compares the text core with pdfkit, which it stands in for.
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

const COUNTS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

const createPath = (next: () => number) => {
  const pick = <T>(values: T[]) => values[Math.floor(next() * values.length)];

  const number = () => {
    const value = (next() - 0.4) * pick([1, 20, 500]);
    return pick([
      String(Math.round(value)),
      value.toFixed(2),
      value.toFixed(2).replace('0.', '.'),
      String(value),
      value.toExponential(pick([1, 5, 16])),
      `+${Math.abs(value)}`,
      ...(next() < 0.05
        ? ['1.', '-.5', '1e', '2e-', '.', '-', 'x', '1e30']
        : []),
      ...(next() < 0.05 ? ['0.1234567890123456789012', '1e-320'] : []),
    ]);
  };

  let path = '';
  const length = Math.floor(next() * 12);
  for (let i = 0; i <= length; i += 1) {
    const rare = next() < 0.03 ? 't' : 'z';
    const letter = i ? pick([...'mlhvcsqa', rare]) : pick([...'mmmmmmmml']);
    path += next() < 0.5 ? letter : letter.toUpperCase();
    const repeats = next() < 0.8 ? 1 : Math.floor(next() * 4);
    for (let k = 0; k < COUNTS[letter as 'm'] * repeats; k += 1) {
      const place = letter === 'a' ? k % 7 : -1;
      let value = number();
      if (place === 3 || place === 4) value = pick(['0', '1']);
      else if (place === 0 || place === 1) value = value.replace(/^[-+]/, '');
      path += value + pick([' ', ',', ' , ', '\n', next() < 0.02 ? '' : ' ']);
    }
    // What comes before a command may not be a comma
    if (next() < 0.98) path = path.replace(/[\s,]+$/, pick(['', ' ']));
  }
  return path;
};

let content = '';

const doc: any = new PDFDocument({ compress: false });

doc.addContent = (text: string) => {
  content += `${text}\n`;
  return doc;
};

const write = (d: string) => {
  content = '';
  let error = null;
  try {
    renderPath(doc, { props: { d } } as any);
  } catch (e) {
    error = String(e);
  }
  return { content, error };
};

test('writes paths like pdfkit', async () => {
  await core.loadText();
  const text = core.getText()!;
  const spy = vi.spyOn(text, 'path');

  for (let i = 0; i < RUNS; i += 1) {
    const d = createPath(random(SEED * 1_000_003 + i));
    vi.mocked(core.getText).mockReturnValue(null);
    const expected = write(d);
    vi.mocked(core.getText).mockReturnValue(text);
    expect({ d, ...write(d) }).toEqual({ d, ...expected });
  }

  // Only numbers too large to print as plain decimals are left to pdfkit
  const left = spy.mock.calls.filter(
    ([d], i) => spy.mock.results[i].value === null && !/t/i.test(d),
  );
  expect(left.length).toBeLessThan(RUNS / 10);
});
