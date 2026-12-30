import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vitest/config';
import renderer from '../renderer/vitest.browser.config.js';

// Runs the tests of @react-pdf/renderer against this package's build.
export default mergeConfig(renderer, {
  root: fileURLToPath(new URL('../renderer', import.meta.url)),
  resolve: {
    alias: [
      {
        find: /^@react-pdf\/renderer$/,
        replacement: fileURLToPath(
          new URL('./lib/react-pdf.browser.js', import.meta.url),
        ),
      },
    ],
  },
  test: { name: 'react-pdf-blood-browser' },
});
