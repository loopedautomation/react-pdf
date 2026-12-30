import matchMedia from 'media-engine';

import { Container, Style } from '../types';

/**
 * Resolves media queries in styles object
 *
 * @param container - Container for which styles are resolved
 * @param style - Style description
 * @returns Resolved style object
 */
const resolveMediaQueries = (container: Container, style: Style): Style => {
  const keys = Object.keys(style);

  if (!keys.some((key) => key.startsWith('@media'))) return style;

  const result: Style = {};

  for (const key of keys) {
    if (key.startsWith('@media')) {
      Object.assign(result, matchMedia({ [key]: style[key] }, container));
    } else {
      result[key] = style[key];
    }
  }

  return result;
};

export default resolveMediaQueries;
