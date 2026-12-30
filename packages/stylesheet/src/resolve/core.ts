import { getText, StyleKind, type StylePart } from '@react-pdf/blood-core';

import { Container, SafeStyle } from '../types';

type Build = (parts: StylePart[], key: string) => object | null;

type Rule = { kind: number; build: Build };

const single: Build = ([value], key) => ({ [key]: value });

const box = (kind: number, keys: string[]): Rule => ({
  kind,
  build: (parts, key) => {
    if (parts.length > Math.max(keys.length, 1)) return null;
    const [first, second = first, third = first, fourth = second] = parts;
    if (!keys.length) return { [key]: first };
    const values = [first, second, third, fourth];
    return Object.fromEntries(keys.map((name, i) => [name, values[i]]));
  },
});

const boxes = (kind: number, name: string): Record<string, Rule> => ({
  [name]: box(kind, [
    `${name}Top`,
    `${name}Right`,
    `${name}Bottom`,
    `${name}Left`,
  ]),
  [`${name}Vertical`]: box(kind, [`${name}Top`, `${name}Bottom`]),
  [`${name}Horizontal`]: box(kind, [`${name}Right`, `${name}Left`]),
  [`${name}Top`]: box(kind, []),
  [`${name}Right`]: box(kind, []),
  [`${name}Bottom`]: box(kind, []),
  [`${name}Left`]: box(kind, []),
});

// One value for all sides, unless it is a full border or not valid
const all = (kind: number, keys: string[]): Rule => ({
  kind,
  build: ([value]) => {
    const known =
      kind === StyleKind.Unit
        ? typeof value === 'number'
        : !`${value}`.includes(' ');
    return known ? Object.fromEntries(keys.map((key) => [key, value])) : null;
  },
});

const pair = (kind: number, first: string, second: string): Rule => ({
  kind,
  build: ([a, b]) => ({ [first]: a, [second]: b }),
});

const transform: Rule = {
  kind: StyleKind.Transform,
  build: (parts, key) => {
    const operations: { operation: string; value: number[] }[] = [];
    for (const part of parts) {
      if (typeof part === 'string') {
        operations.push({ operation: part, value: [] });
      } else {
        operations[operations.length - 1].value.push(part as number);
      }
    }
    return { [key]: operations };
  },
};

const SIDES = ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'];

const RULES: Record<string, Rule> = {
  ...boxes(StyleKind.BoxAuto, 'margin'),
  ...boxes(StyleKind.Box, 'padding'),
  borderColor: all(
    StyleKind.Color,
    SIDES.map((side) => `${side}Color`),
  ),
  borderWidth: all(
    StyleKind.Unit,
    SIDES.map((side) => `${side}Width`),
  ),
  borderRadius: all(StyleKind.Unit, [
    'borderTopLeftRadius',
    'borderTopRightRadius',
    'borderBottomRightRadius',
    'borderBottomLeftRadius',
  ]),
  flex: {
    kind: StyleKind.Flex,
    build: ([flexGrow, flexShrink, flexBasis]) => ({
      flexGrow,
      flexShrink,
      flexBasis,
    }),
  },
  gap: pair(StyleKind.Gap, 'rowGap', 'columnGap'),
  objectPosition: pair(
    StyleKind.Position,
    'objectPositionX',
    'objectPositionY',
  ),
  transformOrigin: pair(
    StyleKind.Origin,
    'transformOriginX',
    'transformOriginY',
  ),
  transform,
  gradientTransform: transform,
};

const UNIT: Rule = { kind: StyleKind.Unit, build: single };

const COLOR: Rule = { kind: StyleKind.Color, build: single };

const LARGEST_CACHE = 2000;

let settings = [NaN, NaN, NaN, NaN];

const resolved = new Map<string, Map<string, SafeStyle | null>>();

let size = 0;

const useSettings = (container: Container) => {
  const px = 72 / (container.dpi || 72);
  const rem = container.remBase || 18;
  const width = container.width / 100;
  const height = container.height / 100;

  if (
    size < LARGEST_CACHE &&
    settings[0] === px &&
    settings[1] === rem &&
    settings[2] === width &&
    settings[3] === height
  ) {
    return;
  }

  settings = [px, rem, width, height];
  resolved.clear();
  size = 0;
};

/**
 * Resolves the text of a style in the core, once for each value.
 *
 * @returns Styles, or null to resolve it in JavaScript
 */
const resolveInCore = (
  key: string,
  value: string,
  type: 'unit' | 'color' | undefined,
  container: Container,
): SafeStyle | null => {
  let rule: Rule | undefined;
  if (type === 'unit') rule = UNIT;
  else if (type === 'color') rule = COLOR;
  else rule = RULES[key];

  const core = getText();
  if (!rule || !core) return null;

  useSettings(container);

  let values = resolved.get(key);
  if (!values) {
    values = new Map();
    resolved.set(key, values);
  }

  const known = values.get(value);
  if (known !== undefined) return known;

  const parts = core.style(rule.kind, value, settings);
  const result = (parts && rule.build(parts, key)) as SafeStyle | null;

  // Transforms are lists, which their users may change
  if (rule !== transform || !result) {
    values.set(value, result);
    size += 1;
  }

  return result;
};

export default resolveInCore;
