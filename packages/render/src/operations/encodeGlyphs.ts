import { Glyph } from '@react-pdf/textkit';

/**
 * Get what stands for each glyph in a font, adding glyphs to embedded fonts
 *
 * @param font - PDF font
 * @param glyphs
 * @returns Codes, and how many hexadecimal digits they are written with
 */
export const getGlyphCodes = (font: any, glyphs: Glyph[]) => {
  // Standard font path
  if (!font.subset) return { codes: glyphs.map(({ id }) => id), digits: 2 };

  // Embedded font path (has font subset)
  const codes: number[] = [];

  for (let i = 0; i < glyphs.length; i++) {
    const glyph = glyphs[i];
    const gid = font.subset.includeGlyph(glyph.id);
    codes.push(gid);

    if (font.widths[gid] == null) {
      font.widths[gid] = glyph.advanceWidth * font.scale;
    }

    if (font.unicode[gid] == null) {
      font.unicode[gid] = glyph.codePoints;
    }
  }

  return { codes, digits: 4 };
};
