import { SafeNode } from '../types';
import setYogaValue from './setYogaValue';

const setValue = setYogaValue('flexShrink');

/**
 * Set flex shrink attribute to node's Yoga instance
 *
 * @param value - Flex shrink value
 * @returns Node instance wrapper
 */
const setFlexShrink = (value?: string | number | null) => (node: SafeNode) => {
  return setValue(value ?? 1)(node);
};

export default setFlexShrink;
