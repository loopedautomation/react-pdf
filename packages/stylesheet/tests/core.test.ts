import * as core from '@react-pdf/blood-core';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import resolveStyles from '../src/index';

// Compares styles resolved in the core with those resolved in JavaScript.
const RUNS = Number(process.env.CORE_RUNS) || 5000;

let seed = Number(process.env.CORE_SEED) || 1;

vi.mock('@react-pdf/blood-core', async (original) => {
  const module = await original<typeof core>();
  return { ...module, getText: vi.fn(module.getText) };
});

const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const int = (from: number, to: number) =>
  from + Math.floor(random() * (to - from + 1));
const pick = <T>(list: T[]) => list[int(0, list.length - 1)];
const list = (from: number, to: number, make: () => string, by = ' ') =>
  Array.from({ length: int(from, to) }, make).join(by);

const number = () =>
  pick([
    () => `${int(0, 400)}`,
    () => `${int(-50, 50)}`,
    () => (random() * 400).toFixed(int(0, 9)),
    () => `.${int(0, 999)}`,
    () => `-.${int(0, 99)}`,
    () => `${random() * 1000}`,
    () => pick(['0', '-0', '00', '0.5', '-0.4', '1e3', '5.', '+3', '1.2.3']),
  ])();

const length = () =>
  number() +
  pick(['', '', 'pt', 'px', 'mm', 'cm', 'in', 'vw', 'vh', 'rem', '%', 'em']);

const comma = () => pick([',', ', ', ' , ', ' ', '/', '  ']);

const color = () =>
  pick([
    () => pick(['red', 'RED', ' blue ', 'transparent', '#fff', '#12ab9F80']),
    () => {
      const c = random() < 0.8 ? ', ' : comma();
      const alpha = random() < 0.5 ? c + number() + pick(['', '%']) : '';
      return `${pick(['rgb', 'rgba', 'RGB'])}(${list(3, 3, number, c)}${alpha})`;
    },
    () => {
      const c = random() < 0.8 ? ', ' : comma();
      const alpha = random() < 0.5 ? `${c}${random().toFixed(int(0, 4))}` : '';
      const hue = `${int(0, 420)}${pick(['', '', 'deg', '.5'])}`;
      const part = () => `${pick([int(0, 100), number()])}%`;
      return `${pick(['hsl', 'hsla'])}(${hue}${c}${part()}${c}${part()}${alpha})`;
    },
  ])();

const lineStyle = () =>
  pick(['solid', 'dashed', 'DOTTED', 'double', 'inset', 'none', 'hidden']);

const border = () =>
  [length(), lineStyle(), color()]
    .filter(() => random() < 0.85)
    .sort(() => random() - 0.5)
    .join(' ');

const side = () =>
  pick([length, () => pick(['left', 'right', 'top', 'bottom', 'center'])])();

const transform = () => {
  const by = pick([',', ', ', ' ']);
  const name = pick([
    ...['scale', 'scaleX', 'scaleY', 'translate', 'translateX', 'translateY'],
    ...['rotate', 'skew', 'skewX', 'skewY', 'matrix', 'other'],
  ]);
  const argument = () => number() + pick(['', '', 'deg', 'rad', 'px', '%']);
  return `${name}(${list(1, name === 'matrix' ? 7 : 3, argument, by)})`;
};

const sides = ['Top', 'Right', 'Bottom', 'Left'];
const boxes = ['', 'Vertical', 'Horizontal', ...sides];

const VALUES: [string[], () => string][] = [
  [['width', 'minHeight', 'top', 'fontSize', 'borderTopWidth'], length],
  [['objectPositionX', 'transformOriginY', 'flexBasis', 'rowGap'], side],
  [['lineHeight', 'letterSpacing', 'opacity', 'flexGrow'], length],
  [['color', 'backgroundColor', 'fill', 'borderLeftColor'], color],
  [
    boxes.flatMap((name) => [`margin${name}`, `padding${name}`]),
    () => list(1, 5, () => (random() < 0.1 ? 'auto' : length())),
  ],
  [['border', ...sides.map((name) => `border${name}`)], border],
  [['borderColor'], () => pick([color, border])()],
  [['borderWidth', 'borderRadius'], () => pick([length, border])()],
  [['borderStyle'], () => pick([lineStyle, border])()],
  [
    ['flex'],
    () =>
      pick([
        () => pick(['auto', 'none', 'initial']),
        () => list(1, 4, length),
      ])(),
  ],
  [['gap'], () => list(1, 3, length)],
  [['objectPosition', 'transformOrigin'], () => list(1, 3, side)],
  [
    ['transform', 'gradientTransform'],
    () => list(1, 3, transform, pick([' ', ', ', ',', '', '  '])),
  ],
];

/** Changes a value in a place or two, so that it may not be valid. */
const damage = (value: string) => {
  let text = value;
  for (let i = int(1, 2); i > 0; i -= 1) {
    const at = int(0, text.length);
    const more = pick(['', '', ' ', ...'(),.-+%/#e0aZ"\'é\n\t:']);
    text = text.slice(0, at) + more + text.slice(at + int(0, 1));
  }
  return text;
};

/** Everything to know of a style: results in order, or errors, and logs. */
const describeStyle = (container: any, style: any) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  let result;
  try {
    result = resolveStyles(container, style);
  } catch (error) {
    result = `${error}`;
  }
  const logs = log.mock.calls;
  log.mockRestore();
  const show = (key: string, value: unknown) =>
    typeof value === 'number'
      ? `n${Object.is(value, -0) ? '-0' : value}`
      : value;
  return JSON.stringify([Object.entries(result), logs], (key, value) =>
    value === undefined ? 'undefined' : show(key, value),
  );
};

beforeAll(core.loadText);

afterEach(() => {
  vi.mocked(core.getText).mockClear();
});

test('resolves styles as in JavaScript', () => {
  const text = core.getText()!;
  const resolve = vi.spyOn(text, 'style');
  let container: any;

  for (let i = 0; i < RUNS; i += 1) {
    if (i % 50 === 0) {
      container = {
        width: random() * 900,
        height: int(100, 900),
        dpi: pick([undefined, 72, 96, 300]),
        remBase: pick([undefined, 10, 16.5]),
      };
    }
    const style: Record<string, string> = {};
    for (let n = int(1, 3); n > 0; n -= 1) {
      const [keys, make] = pick(VALUES);
      const value = make();
      style[pick(keys)] = random() < 0.25 ? damage(value) : value;
    }

    const get = vi.mocked(core.getText);
    get.mockReturnValue(text);
    const actual = describeStyle(container, style);
    // From what is remembered
    const again = describeStyle(container, style);
    get.mockReturnValue(null);
    const expected = describeStyle(container, style);

    const about = JSON.stringify([style, container]);
    expect([about, actual]).toEqual([about, expected]);
    expect([about, again]).toEqual([about, expected]);
  }

  const { results } = resolve.mock;
  const solved = results.filter(({ value }) => value).length;
  expect(solved / results.length).toBeGreaterThan(0.5);
  resolve.mockRestore();
});
