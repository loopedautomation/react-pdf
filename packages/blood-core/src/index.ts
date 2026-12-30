import { createFlex, type Flex, type FlexExports } from './flex';
import { loadFlexModule, loadShapeModule, loadTextModule } from './load';
import { createShaper, type Shaper } from './shape';
import { TextCore } from './text';

export * from './enums';
export { Config } from './flex';
export type { Shaper } from './shape';
export { GlyphKind, StyleKind, TextCore } from './text';
export type { BidiData, LineNode, PngImage, StylePart } from './text';
export type {
  Flex,
  FlexNode,
  FlexNode as YogaNode,
  Length,
  MeasureFunction,
  Size,
  Value,
} from './flex';

let loading: Promise<Flex> | undefined;

/** Loads the core once and shares it between documents. */
export const loadFlex = (): Promise<Flex> => {
  loading ??= loadFlexModule().then((module) =>
    createFlex(async (imports) => {
      const instance = await WebAssembly.instantiate(module, imports);
      return instance.exports as unknown as FlexExports;
    }),
  );
  return loading;
};

let loadingShaper: Promise<Shaper> | undefined;

/**
 * Loads the text shaper. Given a fontkit font, it makes the font's `layout`
 * shape common runs in the core, with the same results.
 */
export const loadShaper = (): Promise<Shaper> => {
  loadingShaper ??= loadShapeModule().then(createShaper);
  return loadingShaper;
};

let text: TextCore | null = null;

let loadingText: Promise<void> | undefined;

/** Loads the text core. Where that fails, texts are laid out in JavaScript. */
export const loadText = (): Promise<void> => {
  loadingText ??= loadTextModule().then(
    (module) => {
      text = new TextCore(module);
    },
    () => {},
  );
  return loadingText;
};

/** The text core, once it is loaded. */
export const getText = () => text;
