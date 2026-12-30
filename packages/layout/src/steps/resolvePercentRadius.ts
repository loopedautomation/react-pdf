import { matchPercent } from '@react-pdf/fns';
import { Box, SafeNode } from '../types';

const resolveRadius = (box: Box) => (value: number | `${string}%`) => {
  if (!value) return undefined;

  const match = matchPercent(value);

  return match ? match.percent * Math.min(box.width, box.height) : value;
};

const RADIUS_KEYS = [
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
];

/**
 * Transforms percent border radius into fixed values
 *
 * @param node
 * @returns Node
 */
const resolvePercentRadius = (node: SafeNode): SafeNode => {
  const style = { ...node.style };

  for (const key of RADIUS_KEYS) {
    if (key in style) style[key] = resolveRadius(node.box)(style[key]);
  }

  const newNode = Object.assign({}, node, { style }) as SafeNode;

  if (node.children) {
    // @ts-expect-error children keep their types
    newNode.children = node.children.map(resolvePercentRadius);
  }

  return newNode;
};

export default resolvePercentRadius;
