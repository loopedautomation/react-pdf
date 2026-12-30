import { getText } from '@react-pdf/blood-core';
import bidiFactory from 'bidi-js';
import { AttributedString, Run } from '../../types';

const bidi = bidiFactory();

// Scripts written from left to right, up to the first ones that are not
const LEFT_TO_RIGHT = /^[\0-\u058f]*$/;

/**
 * Get the embedding level of each character
 *
 * @param string
 * @param direction - Paragraph direction
 * @returns Levels
 */
const getLevels = (string: string, direction?: 'rtl' | 'ltr') =>
  getText()?.levels(string, direction, bidi) ??
  bidi.getEmbeddingLevels(string, direction).levels;

const bidiEngine = () => {
  /**
   * @param attributedString - Attributed string
   * @returns Attributed string
   */
  return (attributedString: AttributedString) => {
    const { string } = attributedString;
    const direction = attributedString.runs[0]?.attributes.direction;

    if (string && direction !== 'rtl' && LEFT_TO_RIGHT.test(string)) {
      const attributes = { bidiLevel: 0 };
      return { string, runs: [{ start: 0, end: string.length, attributes }] };
    }

    const levels = getLevels(string, direction);

    let lastLevel = null;
    let lastIndex = 0;
    let index = 0;
    const runs: Run[] = [];

    for (let i = 0; i < levels.length; i += 1) {
      const level = levels[i];

      if (level !== lastLevel) {
        if (lastLevel !== null) {
          runs.push({
            start: lastIndex,
            end: index,
            attributes: { bidiLevel: lastLevel },
          });
        }

        lastIndex = index;
        lastLevel = level;
      }

      index += 1;
    }

    if (lastIndex < string.length) {
      runs.push({
        start: lastIndex,
        end: string.length,
        attributes: { bidiLevel: lastLevel },
      });
    }

    const result: AttributedString = { string, runs };

    return result;
  };
};

export default bidiEngine;
