# @loopedautomation/react-pdf

A drop-in replacement for [`@react-pdf/renderer`](https://github.com/diegomura/react-pdf)
4.9.2 that renders faster.

> **This is a machined fork.** All credit for react-pdf goes to
> [Diego Muracciole](https://github.com/diegomura) and the contributors of the
> original project, [diegomura/react-pdf](https://github.com/diegomura/react-pdf).
> They designed and wrote the library. The changes here, a port of its slowest
> parts to Blood, were written by AI. This package is not affiliated with the
> original project.

The components, the API, the types and the PDFs are those of 4.9.2. These parts
run in WebAssembly written in
[Blood](https://github.com/anomalyco/blood):

- flexbox layout
- shaping of Latin, Greek, Cyrillic, Arabic, Hebrew, Syriac, Chinese, Japanese
  and other text, with its accents and vowel marks
- line breaking, justification and bidirectional text
- writing text and SVG paths as PDF
- decoding PNG images with transparency
- parsing style values: units, colours, shorthands and transforms

The rest is JavaScript: the React components and reconciler, the steps of layout
around flexbox (inheritance, pagination, floats), font files, SVG, media queries,
border shorthands,
`shapeOutside`, and the shaping of Indic, Thai and other scripts with rules of
their own, of emoji, and of marks in fonts without a GPOS table. The structure of the PDF file is written by
pdfkit, as in the original.

## Use

Install it under the original's name and leave your code as it is:

```json
{
  "dependencies": {
    "@react-pdf/renderer": "npm:@loopedautomation/react-pdf@4.9.2"
  }
}
```

It works in Node, in browsers and in Cloudflare Workers (with
`nodejs_compat`). Nothing has to be set up for the WebAssembly.

## Differences from the original

- `@react-pdf/layout`, `@react-pdf/font` and the other internal packages are
  part of this one, so they cannot be imported or replaced on their own.
- `yoga-layout` is not used. An alias for `yoga-layout/load`, needed to run the
  original in Cloudflare Workers, can go.

## Licence

MIT, like react-pdf. `NOTICE.md` has the licences of the projects the
WebAssembly is ported from.
