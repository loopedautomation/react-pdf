import * as P from '@react-pdf/primitives';
import { isNil, compose } from '@react-pdf/fns';
import FontStore from '@react-pdf/font';
import { SafeStyle } from '@react-pdf/stylesheet';

import getMargin from '../node/getMargin';
import getPadding from '../node/getPadding';
import getPosition from '../node/getPosition';
import getDimension from '../node/getDimension';
import getBorderWidth from '../node/getBorderWidth';
import setDisplay from '../node/setDisplay';
import setOverflow from '../node/setOverflow';
import setFlexWrap from '../node/setFlexWrap';
import setFlexGrow from '../node/setFlexGrow';
import setFlexBasis from '../node/setFlexBasis';
import setAlignSelf from '../node/setAlignSelf';
import setAlignItems from '../node/setAlignItems';
import setFlexShrink from '../node/setFlexShrink';
import setAspectRatio from '../node/setAspectRatio';
import setAlignContent from '../node/setAlignContent';
import setPositionType from '../node/setPositionType';
import setFlexDirection from '../node/setFlexDirection';
import setJustifyContent from '../node/setJustifyContent';
import {
  setMarginTop,
  setMarginRight,
  setMarginBottom,
  setMarginLeft,
} from '../node/setMargin';
import {
  setPaddingTop,
  setPaddingRight,
  setPaddingBottom,
  setPaddingLeft,
} from '../node/setPadding';
import {
  setBorderTop,
  setBorderRight,
  setBorderBottom,
  setBorderLeft,
} from '../node/setBorderWidth';
import {
  setPositionTop,
  setPositionRight,
  setPositionBottom,
  setPositionLeft,
} from '../node/setPosition';
import {
  setWidth,
  setHeight,
  setMinWidth,
  setMaxWidth,
  setMinHeight,
  setMaxHeight,
} from '../node/setDimension';
import { setRowGap, setColumnGap } from '../node/setGap';
import measureSvg from '../svg/measureSvg';
import measureText from '../text/measureText';
import measureImage from '../image/measureImage';
import measureCanvas from '../canvas/measureCanvas';
import {
  Box,
  SafeDocumentNode,
  SafeNode,
  SafePageNode,
  YogaInstance,
} from '../types';

const isType = (type) => (node) => node.type === type;

const isSvg = isType(P.Svg);
const isText = isType(P.Text);
const isNote = isType(P.Note);
const isPage = isType(P.Page);
const isImage = isType(P.Image);
const isCanvas = isType(P.Canvas);
const isTextInstance = isType(P.TextInstance);

const setNodeHeight = (node: SafeNode) => {
  const value = isPage(node) ? node.box?.height : node.style?.height;
  return setHeight(value);
};

// Styles that are left alone in the yoga node when they have no value
const SETTERS: [
  keyof SafeStyle,
  (value: any) => (node: SafeNode) => SafeNode,
][] = [
  ['columnGap', setColumnGap],
  ['rowGap', setRowGap],
  ['flexBasis', setFlexBasis],
  ['aspectRatio', setAspectRatio],
  ['overflow', setOverflow],
  ['justifyContent', setJustifyContent],
  ['borderLeftWidth', setBorderLeft],
  ['borderBottomWidth', setBorderBottom],
  ['borderRightWidth', setBorderRight],
  ['borderTopWidth', setBorderTop],
  ['left', setPositionLeft],
  ['bottom', setPositionBottom],
  ['right', setPositionRight],
  ['top', setPositionTop],
  ['position', setPositionType],
  ['paddingLeft', setPaddingLeft],
  ['paddingBottom', setPaddingBottom],
  ['paddingRight', setPaddingRight],
  ['paddingTop', setPaddingTop],
  ['marginLeft', setMarginLeft],
  ['marginBottom', setMarginBottom],
  ['marginRight', setMarginRight],
  ['marginTop', setMarginTop],
  ['maxHeight', setMaxHeight],
  ['minHeight', setMinHeight],
  ['maxWidth', setMaxWidth],
  ['minWidth', setMinWidth],
  ['width', setWidth],
];

/**
 * Set styles valeus into yoga node before layout calculation
 *
 * @param node
 */
const setYogaValues = (node: SafeNode) => {
  const { style } = node;

  // These have a default
  setFlexShrink(style.flexShrink)(node);
  setFlexGrow(style.flexGrow)(node);
  setFlexWrap(style.flexWrap)(node);
  setAlignItems(style.alignItems)(node);
  setAlignContent(style.alignContent)(node);
  setAlignSelf(style.alignSelf)(node);
  setFlexDirection(style.flexDirection)(node);
  setDisplay(style.display)(node);

  for (let i = 0; i < SETTERS.length; i += 1) {
    const [key, set] = SETTERS[i];
    const value = style[key];
    if (!isNil(value)) set(value)(node);
  }

  setNodeHeight(node)(node);
};

/**
 * Inserts child into parent' yoga node
 *
 * @param parent parent
 * @returns Insert yoga nodes
 */
const insertYogaNodes = (parent) => (child) => {
  parent.insertChild(child.yogaNode, parent.getChildCount());
  return child;
};

const setMeasureFunc = (node, page, fontStore) => {
  const { yogaNode } = node;

  if (isText(node)) {
    yogaNode.setMeasureFunc(measureText(page, node, fontStore));
  }

  if (isImage(node)) {
    yogaNode.setMeasureFunc(measureImage(page, node));
  }

  if (isCanvas(node)) {
    yogaNode.setMeasureFunc(measureCanvas(page, node));
  }

  if (isSvg(node)) {
    yogaNode.setMeasureFunc(measureSvg(page, node));
  }

  return node;
};

const isLayoutElement = (node) =>
  !isText(node) && !isNote(node) && !isSvg(node);

/**
 * @typedef {Function} CreateYogaNodes
 * @param {Object} node
 * @returns {Object} node with appended yoga node
 */

/**
 * Creates and add yoga node to document tree
 * Handles measure function for text and image nodes
 *
 * @returns Create yoga nodes
 */
const createYogaNodes =
  (page: SafePageNode, fontStore: FontStore, yoga: YogaInstance) =>
  (node: SafeNode) => {
    const yogaNode = yoga.node.create();

    const result = Object.assign({}, node, { yogaNode });

    setYogaValues(result);

    if (isLayoutElement(node) && node.children) {
      const resolveChild = compose(
        insertYogaNodes(yogaNode),
        createYogaNodes(page, fontStore, yoga),
      );

      result.children = node.children.map(resolveChild);
    }

    setMeasureFunc(result, page, fontStore);

    return result;
  };

/**
 * Performs yoga calculation
 *
 * @param page - Page node
 * @returns Page node
 */
const calculateLayout = (page: SafePageNode) => {
  page.yogaNode.calculateLayout();
  return page;
};

/**
 * Copies a node leaving its yoga node behind. Deleting the key from a copy
 * instead would turn it into a slow dictionary object.
 *
 * @param node
 * @returns Node without yoga node
 */
const omitYogaNode = (node: SafeNode): SafeNode => {
  const result = {} as SafeNode;

  for (const key of Object.keys(node)) {
    if (key !== 'yogaNode') result[key] = node[key];
  }

  return result;
};

const computed: number[] = new Array(18).fill(0);

/**
 * Get Yoga computed layout. Paddings and margins that are zero come from the
 * previous box or the style, where these have them.
 *
 * @param node
 * @returns Box
 */
const getBox = (node: SafeNode): Box => {
  const { yogaNode } = node;

  if (!yogaNode) {
    return Object.assign(
      getPadding(node),
      getMargin(node),
      getBorderWidth(node),
      getPosition(node),
      getDimension(node),
    ) as Box;
  }

  yogaNode.readComputed(computed);

  const c = computed;
  const box: any = node.box || {};
  const style: any = node.style || {};

  return {
    paddingTop: c[13] || box.paddingTop || style.paddingTop || 0,
    paddingRight: c[14] || box.paddingRight || style.paddingRight || 0,
    paddingBottom: c[15] || box.paddingBottom || style.paddingBottom || 0,
    paddingLeft: c[12] || box.paddingLeft || style.paddingLeft || 0,
    marginTop: c[5] || box.marginTop || style.marginTop || 0,
    marginRight: c[6] || box.marginRight || style.marginRight || 0,
    marginBottom: c[7] || box.marginBottom || style.marginBottom || 0,
    marginLeft: c[4] || box.marginLeft || style.marginLeft || 0,
    borderTopWidth: c[9],
    borderRightWidth: c[10],
    borderBottomWidth: c[11],
    borderLeftWidth: c[8],
    top: c[1] || 0,
    right: c[2] || 0,
    bottom: c[3] || 0,
    left: c[0] || 0,
    width: c[16],
    height: c[17],
  } as Box;
};

/**
 * Saves Yoga layout result into 'box' attribute of node, and drops its yoga node
 *
 * @param node
 * @returns Node with box data
 */
const persistDimensions = (node: SafeNode): SafeNode => {
  const newNode = omitYogaNode(node);

  if (isTextInstance(node)) return newNode;

  newNode.box = getBox(node);

  if (node.children) {
    // @ts-expect-error children keep their types
    newNode.children = node.children.map(persistDimensions);
  }

  return newNode;
};

/**
 * Calculates page object layout using Yoga.
 * Takes node values from 'box' and 'style' attributes, and persist them back into 'box'
 * Destroy yoga values at the end.
 *
 * @param page - Object
 * @returns Page object with correct 'box' layout attributes
 */
export const resolvePageDimensions = (
  page: SafePageNode,
  fontStore: FontStore,
  yoga: YogaInstance,
) => {
  if (isNil(page)) return null;

  const layoutPage = createYogaNodes(page, fontStore, yoga)(page);

  calculateLayout(layoutPage as SafePageNode);

  const result = persistDimensions(layoutPage);

  layoutPage.yogaNode?.freeRecursive();

  return result as SafePageNode;
};

/**
 * Calculates root object layout using Yoga.
 *
 * @param node - Root object
 * @param fontStore - Font store
 * @returns Root object with correct 'box' layout attributes
 */
const resolveDimensions = (node: SafeDocumentNode, fontStore: FontStore) => {
  if (!node.children) return node;

  const resolveChild = (child: SafePageNode) =>
    resolvePageDimensions(child, fontStore, node.yoga);

  const children = node.children.map(resolveChild);

  return Object.assign({}, node, { children });
};

export default resolveDimensions;
