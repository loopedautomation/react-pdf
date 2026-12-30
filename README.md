<p align="center">
  <img src="https://user-images.githubusercontent.com/5600341/27505816-c8bc37aa-587f-11e7-9a86-08a2d081a8b9.png" height="280px">
  <p align="center">React renderer for creating PDF files on the browser and server<p>
  <p align="center">
    <a href="https://www.npmjs.com/package/@react-pdf/renderer">
      <img src="https://img.shields.io/npm/v/@react-pdf/renderer?style=flat&colorA=000000&colorB=000000" />
    </a>
     <a href="https://opencollective.com/react-pdf">
      <img src="https://img.shields.io/opencollective/all/react-pdf?style=flat&colorA=000000&colorB=000000" />
    </a>
    <a href="https://github.com/diegomura/react-pdf/blob/master/LICENSE">
      <img src="https://img.shields.io/github/license/diegomura/react-pdf?style=flat&colorA=000000&colorB=000000" />
    </a>
    <a href="https://blockchain.com/btc/address/bc1qj223udztpmt5dck46dw0yap08yum63ht56h90v">
      <img src="https://img.shields.io/badge/BTC-f5f5f5?style=flat&colorA=000000&colorB=000000" />
    </a>
     <a href="https://blockchain.com/eth/address/0x4e1DB76bA0858BbCAa4DD804418D0D9EcF77B1cC">
      <img src="https://img.shields.io/badge/ETH-f5f5f5?style=flat&colorA=000000&colorB=000000" />
    </a>
  </p>
</p>

## About this fork

This is a fork of [diegomura/react-pdf](https://github.com/diegomura/react-pdf),
based on its `@react-pdf/renderer` 4.9.2 release and published as
`@loopedautomation/react-pdf`. It is a drop-in replacement: the components, the
API and the types are the same, and the version number is that of the release it
matches. It is not affiliated with the original project. For the documentation
and ways to support the original's authors, go to
[react-pdf.org](https://react-pdf.org).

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

## Contributors

This project exists thanks to all the people who contribute. Looking to contribute? Please check our [[contribute]](https://github.com/diegomura/react-pdf/blob/master/.github/CONTRIBUTING.md) document for more details about how to setup a development environment and submitting code.

<a href="https://github.com/diegomura/react-pdf/blob/master/.github/CONTRIBUTING.md"><img src="https://opencollective.com/react-pdf/contributors.svg?width=890" /></a>

## Sponsors

Thank you to all our sponsors! [[Become a sponsors](https://opencollective.com/react-pdf#sponsors)]

<a href="https://opencollective.com/react-pdf#sponsors" target="_blank"><img src="https://opencollective.com/react-pdf/sponsors.svg?width=890"></a>

## Backers

Thank you to all our backers! [[Become a backer](https://opencollective.com/react-pdf#backer)]

<a href="https://opencollective.com/react-pdf#backers" target="_blank"><img src="https://opencollective.com/react-pdf/backers.svg?width=890"></a>

## License

MIT © [Diego Muracciole](http://github.com/diegomura)

---

[![](https://img.shields.io/npm/dt/@react-pdf/renderer.svg?style=flat)](https://www.npmjs.com/package/@react-pdf/renderer)
