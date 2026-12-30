import borderHandlers from './borders';
import colorHandlers from './colors';
import dimensionHandlers from './dimensions';
import flexHandlers from './flex';
import gapHandlers from './gap';
import layoutHandlers from './layout';
import marginHandlers from './margins';
import paddingHandlers from './paddings';
import positioningHandlers from './positioning';
import shapeOutsideHandlers from './shapeOutside';
import textHandlers from './text';
import transformHandlers from './transform';
import svgHandlers from './svg';
import resolveInCore from './core';
import { processColorValue, processNoopValue, processUnitValue } from './utils';
import { Container, SafeStyle, Style, StyleKey } from '../types';

type Handler = (
  key: StyleKey,
  value: any,
  container: Container,
  style: Style,
) => SafeStyle;

const shorthands: Partial<Record<StyleKey, Handler>> = {
  ...borderHandlers,
  ...colorHandlers,
  ...dimensionHandlers,
  ...flexHandlers,
  ...gapHandlers,
  ...layoutHandlers,
  ...marginHandlers,
  ...paddingHandlers,
  ...positioningHandlers,
  ...shapeOutsideHandlers,
  ...textHandlers,
  ...transformHandlers,
  ...svgHandlers,
};

// Properties a number resolves to itself for
const NUMERIC_KEYS = new Set<string>([
  ...Object.keys(dimensionHandlers),
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderRightWidth',
  'borderTopWidth',
  'aspectRatio',
  'bottom',
  'columnGap',
  'flexBasis',
  'flexGrow',
  'flexShrink',
  'fontSize',
  'left',
  'maxLines',
  'opacity',
  'right',
  'rowGap',
  'top',
  'zIndex',
]);

// Margins and paddings go through their text form, which changes numbers
// written with an exponent, so only the plain ones resolve to themselves
const BOX_KEYS = new Set<string>([
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginTop',
  'paddingBottom',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
]);

const TYPES = new Map<unknown, 'plain' | 'unit' | 'color'>([
  [processNoopValue, 'plain'],
  [processUnitValue, 'unit'],
  [processColorValue, 'color'],
]);

// Properties that are a single value of a type
const SINGLES = new Map(
  Object.entries(shorthands).map(([key, handler]) => [key, TYPES.get(handler)]),
);

// Hexadecimal colors are kept as they are, without spaces around them
const isHex = (value: string) => {
  const last = value.charCodeAt(value.length - 1);
  return value.charCodeAt(0) === 35 && last > 32 && last < 127;
};

const isPlainNumber = (value: number) => {
  const size = Math.abs(value);
  return size >= 1e-6 && size < 1e21;
};

/**
 * Expand shorthand properties and resolve units/values.
 *
 * @param container - Container dimensions for unit resolution
 * @returns Function that resolves a style object
 */
const resolve =
  (container: Container) =>
  (style: Style): SafeStyle => {
    const propsArray = Object.keys(style) as StyleKey[];
    const resolvedStyle: SafeStyle = {};

    for (let i = 0; i < propsArray.length; i += 1) {
      const key = propsArray[i];
      const value = style[key];

      const type = SINGLES.get(key);

      if (type === 'plain' || !shorthands[key]) {
        resolvedStyle[key] = value;
        continue;
      }

      if (typeof value === 'number') {
        if (NUMERIC_KEYS.has(key)) {
          resolvedStyle[key] = value as any;
          continue;
        }

        if (BOX_KEYS.has(key) && (value === 0 || isPlainNumber(value))) {
          // Written as text, a negative zero is a zero
          resolvedStyle[key] = (value + 0) as any;
          continue;
        }
      }

      if (typeof value === 'string') {
        if (type === 'color' && isHex(value)) {
          resolvedStyle[key] = value as any;
          continue;
        }

        const known = resolveInCore(key, value, type, container);

        if (known) {
          Object.assign(resolvedStyle, known);
          continue;
        }
      }

      const resolved = shorthands[key](key, value, container, style);

      Object.assign(resolvedStyle, resolved);
    }

    return resolvedStyle;
  };

export default resolve;
