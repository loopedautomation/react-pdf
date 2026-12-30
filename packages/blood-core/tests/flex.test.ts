import { beforeAll, describe, expect, test } from 'vitest';
import { loadYoga } from 'yoga-layout/load';

import { loadFlex, MeasureMode } from '../src/index';

// Lays random trees out with Yoga and with the core, and compares every number
// bit for bit, along with each call made to a measure function.

const TREES = Number(process.env.FLEX_TREES ?? 3000);
const SEED = Number(process.env.FLEX_SEED ?? 1);

const random = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

type Call = [string, ...any[]];

type Spec = { calls: Call[]; measure: number[] | null; children: Spec[] };

const describeTree = (
  next: () => number,
  depth: number,
  rich: boolean,
  contents = rich,
) => {
  const chance = (p: number) => next() < p;
  const int = (n: number) => Math.floor(next() * n);
  const size = () => (chance(0.5) ? int(200) : next() * 200);

  const calls: Call[] = [];
  const length = (
    name: string,
    p: number,
    options: { edge?: number; auto?: boolean; negative?: boolean } = {},
  ) => {
    if (!chance(p)) return;
    const edge = options.edge === undefined ? [] : [options.edge];
    const kind = next();
    if (options.auto && kind < 0.2) calls.push([`${name}Auto`, ...edge]);
    else if (kind < 0.45) {
      calls.push([`${name}Percent`, ...edge, Math.round(next() * 120)]);
    } else {
      const sign = options.negative && chance(0.3) ? -1 : 1;
      calls.push([name, ...edge, (sign * size()) / (edge.length ? 6 : 1)]);
    }
  };

  const edges = rich ? 9 : 4;
  calls.push(['setFlexDirection', int(4)]);
  if (chance(0.4)) calls.push(['setJustifyContent', int(6)]);
  if (chance(0.3)) calls.push(['setAlignContent', int(9)]);
  if (chance(0.4)) calls.push(['setAlignItems', 1 + int(5)]);
  if (chance(0.3)) calls.push(['setAlignSelf', int(6)]);
  if (chance(0.3)) calls.push(['setFlexWrap', int(3)]);
  if (chance(0.25)) calls.push(['setPositionType', int(3)]);
  if (chance(0.15)) calls.push(['setOverflow', int(3)]);
  if (chance(0.05)) calls.push(['setDisplay', contents ? 1 + int(2) : 1]);
  if (chance(0.3)) calls.push(['setFlexGrow', chance(0.5) ? 1 : next() * 3]);
  if (chance(0.4)) calls.push(['setFlexShrink', chance(0.5) ? 1 : next() * 3]);
  if (chance(0.1)) calls.push(['setAspectRatio', next() * 3]);
  if (rich && chance(0.1)) calls.push(['setFlex', next() * 4 - 1]);
  if (rich && chance(0.1)) calls.push(['setDirection', int(3)]);
  if (rich && chance(0.1)) calls.push(['setBoxSizing', 1]);
  if (rich && chance(0.05)) calls.push(['setIsReferenceBaseline', true]);
  length('setFlexBasis', 0.2, { auto: true });
  length('setWidth', 0.35, { auto: true });
  length('setHeight', 0.35, { auto: true });
  length('setMinWidth', 0.12);
  length('setMinHeight', 0.12);
  length('setMaxWidth', 0.12);
  length('setMaxHeight', 0.12);
  for (let edge = 0; edge < edges; edge += 1) {
    const p = rich ? 0.08 : 0.15;
    length('setMargin', p, { edge, auto: true, negative: true });
    length('setPadding', p, { edge });
    length('setPosition', p, { edge, auto: rich, negative: true });
    if (chance(p)) calls.push(['setBorder', edge, next() * 8]);
  }
  for (let gutter = 0; gutter < (rich ? 3 : 2); gutter += 1) {
    length('setGap', 0.12, { edge: gutter });
  }

  const leaf = depth === 0 || chance(0.25);
  const spec: Spec = { calls, measure: null, children: [] };
  if (leaf && chance(0.6)) spec.measure = [next() * 300, 8 + next() * 10];
  if (!leaf) {
    const count = int(6);
    for (let i = 0; i < count; i += 1) {
      spec.children.push(describeTree(next, depth - 1, rich, contents));
    }
  }
  return spec;
};

const build = (spec: Spec, create: () => any, log: any[]) => {
  const node = create();
  for (const [name, ...args] of spec.calls) node[name](...args);
  if (spec.measure) {
    const [ideal, line] = spec.measure;
    node.setMeasureFunc((w: number, wm: number, h: number, hm: number) => {
      // react-pdf's image and canvas nodes read their margins from here.
      const margins = [0, 1, 2, 3].map((edge) => node.getComputedMargin(edge));
      log.push([w, wm, h, hm, ...margins]);
      const width =
        wm === MeasureMode.Undefined
          ? ideal
          : wm === MeasureMode.Exactly
            ? w
            : Math.min(w, ideal);
      const lines = Math.max(1, Math.ceil(ideal / Math.max(width, 1)));
      const height = lines * line;
      return { width, height: hm === MeasureMode.Exactly ? h : height };
    });
  }
  spec.children.forEach((child, i) =>
    node.insertChild(build(child, create, log), i),
  );
  return node;
};

const read = (node: any, out: number[]) => {
  const { left, top, right, bottom, width, height } = node.getComputedLayout();
  out.push(left, top, right, bottom, width, height);
  for (let edge = 0; edge < 4; edge += 1) {
    out.push(
      node.getComputedMargin(edge),
      node.getComputedPadding(edge),
      node.getComputedBorder(edge),
    );
  }
  for (let i = 0; i < node.getChildCount(); i += 1) read(node.getChild(i), out);
  return out;
};

describe('flex', () => {
  let yoga: any;
  let flex: any;

  beforeAll(async () => {
    yoga = await loadYoga();
    flex = await loadFlex();
  });

  const compare = (rich: boolean, scale: number) => {
    const configs = [yoga, flex].map((engine) => {
      const config = engine.Config.create();
      config.setPointScaleFactor(scale);
      return config;
    });

    for (let i = 0; i < TREES; i += 1) {
      const next = random(SEED * 1_000_003 + i);
      // Yoga gives a `display: contents` node a NaN size when rounding under an
      // ancestor at a non-finite offset; the core leaves it at zero.
      const spec = describeTree(next, 1 + (i % 4), rich, rich && scale === 0);
      const bounded = next() < 0.6;
      const args = bounded
        ? [100 + next() * 500, next() < 0.5 ? 100 + next() * 500 : undefined]
        : [undefined, undefined];
      const direction = rich && next() < 0.3 ? 2 : 1;
      const restyle = next();

      const results = [yoga, flex].map((engine, e) => {
        const log: any[] = [];
        const root = build(
          spec,
          () => engine.Node.createWithConfig(configs[e]),
          log,
        );
        root.calculateLayout(args[0], args[1], direction);
        const first = read(root, []);
        // A second pass, with one change, exercises the caches.
        root.setPadding(0, restyle * 20);
        root.calculateLayout(args[0], args[1], direction);
        const second = read(root, []);
        root.freeRecursive();
        return { first, second, log };
      });

      const [expected, actual] = results;
      const same =
        expected.first.every((v, k) => Object.is(v, actual.first[k])) &&
        expected.second.every((v, k) => Object.is(v, actual.second[k]));
      if (!same || expected.log.length !== actual.log.length) {
        expect({ i, spec, ...actual }).toEqual({ i, spec, ...expected });
      }
      expect(actual.log).toEqual(expected.log);
    }
    return TREES;
  };

  test('matches Yoga on styles react-pdf uses', () => {
    expect(compare(false, 0)).toBe(TREES);
  });

  test('matches Yoga on every style', () => {
    expect(compare(true, 0)).toBe(TREES);
  });

  test('matches Yoga with pixel rounding', () => {
    expect(compare(true, 2)).toBe(TREES);
  });

  test('rethrows measure errors and stays usable', () => {
    const node = flex.Node.create();
    node.setMeasureFunc(() => {
      throw new Error('no font');
    });
    expect(() => node.calculateLayout()).toThrow('no font');
    node.setMeasureFunc(() => ({ width: 12, height: 7 }));
    node.setWidth(undefined);
    node.markDirty();
    node.calculateLayout();
    expect(node.getComputedHeight()).toBe(7);
    node.free();
  });

  test('keeps styles when its memory grows', () => {
    const root = flex.Node.create();
    for (let i = 0; i < 3000; i += 1) {
      const child = flex.Node.create();
      child.setHeight(2);
      root.insertChild(child, i);
    }
    root.calculateLayout();
    expect(root.getComputedHeight()).toBe(6000);
    root.freeRecursive();
  });
});
