import zlib from 'node:zlib';
import { getText, loadText } from '@react-pdf/blood-core';
import PDFDocument from 'pdfkit';
import { beforeAll, describe, expect, test, vi } from 'vitest';

import embedImage from '../../src/operations/embedImage';

const RUNS = Number(process.env.CORE_RUNS ?? 400);

let seed = Number(process.env.CORE_SEED ?? 1);

const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const int = (from: number, to: number) =>
  from + Math.floor(random() * (to - from + 1));
const pick = <T>(list: T[]) => list[int(0, list.length - 1)];

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

const STRATEGIES = [
  zlib.constants.Z_DEFAULT_STRATEGY,
  zlib.constants.Z_FILTERED,
  zlib.constants.Z_HUFFMAN_ONLY,
  zlib.constants.Z_RLE,
  zlib.constants.Z_FIXED,
];

const chunk = (type: string, data: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, Buffer.from(type), data, Buffer.alloc(4)]);
};

type Shape = {
  width: number;
  height: number;
  type: number;
  bits: number;
  interlaced?: boolean;
};

const createPng = (shape: Shape, content: Buffer, raw = false) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(shape.width, 0);
  header.writeUInt32BE(shape.height, 4);
  header[8] = shape.bits;
  header[9] = shape.type;
  header[12] = shape.interlaced ? 1 : 0;

  const palette = Buffer.from(Array.from({ length: 48 }, () => int(0, 255)));
  const alphas = Buffer.from(
    Array.from({ length: int(1, 16) }, () => int(0, 255)),
  );
  const data = raw
    ? content
    : zlib.deflateSync(content, {
        level: int(0, 9),
        memLevel: int(1, 9),
        windowBits: int(9, 15),
        strategy: pick(STRATEGIES),
      });
  const cut = int(0, data.length);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    ...(shape.type === 3
      ? [chunk('PLTE', palette), chunk('tRNS', alphas)]
      : []),
    chunk('IDAT', data.subarray(0, cut)),
    chunk('IDAT', data.subarray(cut)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

/** Filtered rows. As any bytes can be, these are not made from pixels. */
const createRows = ({ width, height, type, bits }: Shape) => {
  const row = Math.ceil((width * CHANNELS[type] * bits) / 8);
  const rows = Buffer.alloc((row + 1) * height);
  const range = pick([0, 1, 15, 255]);
  const period = pick([1, 2, 3, 4, 5, 7, 8, 9, 100, Infinity]);
  const filter = pick([0, 1, 2, 3, 4, -1, -1, -1]);
  for (let i = 0; i < rows.length; i += 1) {
    rows[i] = i < period || random() < 0.01 ? int(0, range) : rows[i - period];
  }
  for (let y = 0; y < height; y += 1) {
    rows[y * (row + 1)] = filter < 0 ? int(0, 4) : filter;
  }
  return rows;
};

/** The PDF, or the error, with an image embedded by `embed`. */
const write = (
  png: Buffer,
  embed: (ctx: any, image: any) => void,
  options = {},
) => {
  const date = new Date(0);
  const ctx: any = new PDFDocument({
    info: { CreationDate: date, ModDate: date },
    ...options,
  });
  const chunks: Buffer[] = [];
  ctx._write = (data: any) => {
    chunks.push(Buffer.from(data));
    ctx._offset += data.length;
  };
  try {
    const image = ctx.openImage(png);
    embed(ctx, image);
    ctx.image(image, 0, 0);
    ctx.end();
  } catch (error) {
    return `${error}`;
  }
  return Buffer.concat(chunks).toString('latin1');
};

const byPdfkit = (ctx: any, image: any) => image.embed(ctx);

describe('embedImage', () => {
  beforeAll(loadText);

  const compare = (png: Buffer, options = {}) => {
    const decode = vi.spyOn(getText()!, 'image');
    const actual = write(png, embedImage, options);
    const inCore = decode.mock.results.some(({ value }) => value);
    decode.mockRestore();
    // Comparing first keeps a failure from printing megabytes
    expect(actual === write(png, byPdfkit, options)).toBe(true);
    if (inCore) expect(actual).toMatch(/\/SMask[^]*%%EOF/);
    return inCore;
  };

  const createShape = (): Shape => {
    const type = pick([3, 4, 6, 6]);
    return {
      type,
      bits: type === 3 ? 8 : pick([8, 8, 16]),
      width: int(1, pick([3, 40, 300])),
      height: int(1, pick([3, 40])),
    };
  };

  test('writes the same PDF as pdfkit', () => {
    for (let i = 0; i < RUNS; i += 1) {
      const shape = createShape();
      expect(compare(createPng(shape, createRows(shape)))).toBe(true);
    }
  });

  test('does as pdfkit does with damaged images', () => {
    let refused = 0;

    for (let i = 0; i < RUNS; i += 1) {
      const shape = createShape();
      const rows = createRows(shape);
      const kind = int(0, 4);
      let content = rows;
      if (kind === 0) content = rows.subarray(0, int(0, rows.length - 1));
      if (kind === 1) content = Buffer.concat([rows, Buffer.alloc(int(1, 9))]);
      if (kind === 2) rows[0] = int(5, 255);
      let data = zlib.deflateSync(content);
      if (kind === 3) data[int(0, data.length - 1)] ^= 1 << int(0, 7);
      if (kind === 4) data = data.subarray(0, int(0, data.length - 1));
      if (!compare(createPng(shape, data, true))) refused += 1;
    }

    expect(refused).toBeGreaterThan(RUNS / 2);

    // None of it broke the core
    const shape = { type: 6, bits: 8, width: 9, height: 9 };
    expect(compare(createPng(shape, createRows(shape)))).toBe(true);
  });

  test('leaves other images to pdfkit', () => {
    [
      { type: 0, bits: 8 },
      { type: 2, bits: 8 },
      { type: 3, bits: 4 },
      { type: 6, bits: 8, interlaced: true },
      { type: 6, bits: 8, width: 2100, height: 2100 },
    ].forEach((options) => {
      const shape = { width: 16, height: 16, ...options };
      expect(compare(createPng(shape, createRows(shape)))).toBe(false);
    });
  });

  test('keeps to the options of the document', () => {
    const shape = { type: 6, bits: 8, width: 60, height: 40 };
    const png = createPng(shape, createRows(shape));
    expect(compare(png, { compress: false })).toBe(true);
    expect(compare(png, { pdfVersion: '1.7' })).toBe(true);
  });
});
