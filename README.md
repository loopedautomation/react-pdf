# @loopedautomation/react-pdf

React renderer for creating PDF files on the browser and server. A faster,
drop-in replacement for `@react-pdf/renderer`.

> **This is a machined fork.** All credit for react-pdf goes to
> [Diego Muracciole](https://github.com/diegomura) and the contributors of the
> original project, [diegomura/react-pdf](https://github.com/diegomura/react-pdf).
> They designed and wrote the library. The changes here, a port of its slowest
> parts to Blood, were written by AI.

## About this fork

It is based on the original's `@react-pdf/renderer` 4.9.2 release and published
as `@loopedautomation/react-pdf`. It is a drop-in replacement: the components,
the API and the types are the same, and the version number is that of the release
it matches. It is not affiliated with the original project, whose documentation
at [react-pdf.org](https://react-pdf.org) applies here too.

What differs is speed. Flexbox layout, most text shaping, line breaking and PNG
decoding run in WebAssembly written in
[Blood](https://github.com/anomalyco/blood). The rest is the original's
JavaScript, which also takes over for text the WebAssembly does not handle. See
[the package's README](./packages/react-pdf-blood/README.md) for the details.

| Folder | What it holds |
| --- | --- |
| `packages/blood-core` | The Blood sources, the compiled WebAssembly and its TypeScript wrappers |
| `packages/react-pdf-blood` | The published package, which bundles everything |
| other `packages/*` | The original's packages, some changed to call `blood-core` |

### Keeping up with the original

`main` holds this fork; `master` is the original's branch as it was forked. To
move to a new release of the original:

1. Fetch its tags and merge the release into a branch off `main`:

   ```sh
   git remote add upstream https://github.com/diegomura/react-pdf.git
   git fetch upstream --tags
   git merge "@react-pdf/renderer@<version>"
   ```

2. Where the release changed something that also exists in Blood, port the
   change, then rebuild the WebAssembly with
   `node packages/blood-core/scripts/buildWasm.mjs`. This needs Blood 0.0.28,
   Clang 16 or later and `wasm-ld`. The output is checked in, so nothing else
   needs them.
3. Run `yarn build`, `yarn test`, `yarn typecheck` and `yarn lint`.
4. Render the same documents with this package and with the official release, and
   compare the PDFs. Apart from dates and IDs they should be identical.
5. Set the version in `packages/react-pdf-blood/package.json`, and the version
   named in both READMEs, to that of the release.

## Lost?

This package is used to _create_ PDFs using React. If you wish to _display_ existing PDFs, you may be looking for [react-pdf](https://github.com/wojtekmaj/react-pdf).

## How to install

Install it under the original's name, so your imports stay as they are:

```sh
yarn add @react-pdf/renderer@npm:@loopedautomation/react-pdf
```

## How it works

```jsx
import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';

// Create styles
const styles = StyleSheet.create({
  page: {
    flexDirection: 'row',
    backgroundColor: '#E4E4E4',
  },
  section: {
    margin: 10,
    padding: 10,
    flexGrow: 1,
  },
});

// Create Document Component
const MyDocument = () => (
  <Document>
    <Page size="A4" style={styles.page}>
      <View style={styles.section}>
        <Text>Section #1</Text>
      </View>
      <View style={styles.section}>
        <Text>Section #2</Text>
      </View>
    </Page>
  </Document>
);
```

### `Web.` Render in DOM

```jsx
import React from 'react';
import ReactDOM from 'react-dom';
import { PDFViewer } from '@react-pdf/renderer';

const App = () => (
  <PDFViewer>
    <MyDocument />
  </PDFViewer>
);

ReactDOM.render(<App />, document.getElementById('root'));
```

### `Node.` Save in a file

```jsx
import React from 'react';
import ReactPDF from '@react-pdf/renderer';

ReactPDF.render(<MyDocument />, `${__dirname}/example.pdf`);
```

## Credits

All credit goes to the original project,
[diegomura/react-pdf](https://github.com/diegomura/react-pdf), created by
[Diego Muracciole](https://github.com/diegomura) and built by
[its contributors](https://github.com/diegomura/react-pdf/graphs/contributors).
If this package is useful to you, please support them.

## License

MIT © [Diego Muracciole](https://github.com/diegomura). See [LICENSE](./LICENSE),
and [NOTICE.md](./packages/blood-core/NOTICE.md) for the projects the
WebAssembly is ported from.
