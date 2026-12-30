import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import commonjs from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';
import copy from 'rollup-plugin-copy';
import { dts } from 'rollup-plugin-dts';

import pkg from './package.json' with { type: 'json' };

// Puts @react-pdf/renderer and the packages of this repository it is made of
// into one package, with the files of the original under the same names.
const resolve = (path) => fileURLToPath(new URL(path, import.meta.url));

const packages = [
  ...Object.keys(pkg.dependencies),
  ...Object.keys(pkg.peerDependencies),
];

const external = (id) =>
  id === '#load' ||
  id.startsWith('node:') ||
  ['fs', 'path', 'url'].includes(id) ||
  packages.some((name) => id === name || id.startsWith(`${name}/`));

const bundle = ({ name, browser = false, minify = false }) => ({
  input: { [name]: resolve(`../renderer/lib/${name}.js`) },
  output: {
    dir: 'lib',
    format: 'es',
    entryFileNames: '[name].js',
    chunkFileNames: `${name}.[name].js`,
    // Workers get a pdfkit of their own, see `imports` in package.json.
    paths: { pdfkit: '#pdfkit' },
  },
  external,
  plugins: [
    nodeResolve({ browser, preferBuiltins: !browser }),
    commonjs(),
    ...(minify ? [terser()] : []),
  ],
});

const NAMES = [
  'react-pdf',
  'react-pdf.min',
  'react-pdf.browser',
  'react-pdf.browser.min',
];

// The renderer's types are written by hand and import @react-pdf/types.
const typings = readFileSync(resolve('../renderer/index.d.ts'), 'utf8');

const writeTypings = {
  name: 'write-typings',
  generateBundle() {
    for (const name of NAMES) {
      for (const [extension, types] of [
        ['d.ts', './types.js'],
        ['d.cts', './types.cjs'],
      ]) {
        this.emitFile({
          type: 'asset',
          fileName: `${name}.${extension}`,
          source: typings.replaceAll('@react-pdf/types', types),
        });
      }
    }
  },
};

// TypeScript exports every declaration of a `.d.ts` file that has no export
// list. Rollup does not, and would lose types such as PageLayout.
const exportAllTypes = {
  name: 'export-all-types',
  transform: (code, id) =>
    id.startsWith(resolve('../types/'))
      ? code.replace(/^(?=(type|interface) \w)/gm, 'export ')
      : null,
};

const core = '../blood-core/lib';

export default [
  ...NAMES.map((name) =>
    bundle({
      name,
      browser: name.includes('browser'),
      minify: name.endsWith('min'),
    }),
  ),
  {
    input: resolve('./src/pdfkit.workerd.js'),
    output: { file: 'lib/pdfkit.workerd.js', format: 'es' },
    external: (id) => id !== 'pdfkit' && external(id),
    plugins: [
      {
        name: 'pdfkit-browser',
        resolveId: (id) =>
          id === 'pdfkit-browser'
            ? resolve('../../node_modules/pdfkit/js/pdfkit.browser.mjs')
            : null,
        // pdfkit keeps its colour profile in memory under an address made from
        // this, which a built Worker does not have.
        resolveImportMeta: (property) =>
          property === 'url' ? "'file:///pdfkit.js'" : null,
      },
      nodeResolve({ browser: true, preferBuiltins: true }),
      commonjs(),
    ],
  },
  {
    input: resolve('../types/index.d.ts'),
    output: [
      { file: 'lib/types.d.ts', format: 'es' },
      { file: 'lib/types.d.cts', format: 'es' },
    ],
    external,
    plugins: [
      exportAllTypes,
      dts({ respectExternal: true }),
      writeTypings,
      copy({
        targets: [
          {
            src: [
              `${core}/load.js`,
              `${core}/load.workerd.js`,
              `${core}/core.wasm`,
              `${core}/shape.wasm`,
              `${core}/text.wasm`,
            ],
            dest: 'lib',
          },
          { src: '../../LICENSE', dest: '.' },
          { src: '../blood-core/NOTICE.md', dest: '.' },
        ],
      }),
    ],
  },
];
