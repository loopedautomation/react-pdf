import { getText } from '@react-pdf/blood-core';

import { Context } from '../types';

/**
 * Embeds an image opened by pdfkit. Decodes PNGs with transparency in the core,
 * where that is possible: pdfkit then only has to compress them.
 */
const embedImage = (ctx: Context, image: any) => {
  const core = '_ctm' in ctx && image.image?.imgData ? getText() : null;

  if (!core) {
    image.embed(ctx);
    return;
  }

  const decode = (method: string) => {
    const original = image[method];

    image[method] = function decodeInCore() {
      const decoded = core.image(this.image);

      if (!decoded) {
        original.call(this);
        return;
      }

      if (decoded.colors.length) {
        this.imgData = decoded.colors;
        this.obj.compress = true;
      }

      const mask = ctx.ref({
        Type: 'XObject',
        Subtype: 'Image',
        Height: this.height,
        Width: this.width,
        BitsPerComponent: 8,
        Filter: 'FlateDecode',
        ColorSpace: 'DeviceGray',
        Decode: [0, 1],
      });
      mask.compress = true;
      mask.end(decoded.alpha);
      this.obj.data.SMask = mask;
    };
  };

  decode('splitAlphaChannel');
  decode('loadIndexedAlphaChannel');

  image.embed(ctx);
};

export default embedImage;
