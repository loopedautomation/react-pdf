import typescript from '@rollup/plugin-typescript';
import { dts } from 'rollup-plugin-dts';
import copy from 'rollup-plugin-copy';
import del from 'rollup-plugin-delete';

const config = [
  {
    // The entry finds its loader through `imports` in package.json, which
    // gives Cloudflare Workers one of their own.
    input: ['src/index.ts', 'src/load.ts', 'src/load.workerd.ts'],
    output: { format: 'es', dir: 'lib', paths: { './load': '#load' } },
    external: ['./load', 'unicode-properties', /\.wasm$/],
    makeAbsoluteExternalsRelative: false,
    plugins: [
      typescript(),
      copy({
        targets: [
          {
            src: ['src/core.wasm', 'src/shape.wasm', 'src/text.wasm'],
            dest: 'lib',
          },
        ],
      }),
    ],
  },
  {
    input: './lib/types/index.d.ts',
    output: [{ file: 'lib/index.d.ts', format: 'es' }],
    plugins: [dts(), del({ targets: 'lib/types', hook: 'buildEnd' })],
  },
];

export default config;
