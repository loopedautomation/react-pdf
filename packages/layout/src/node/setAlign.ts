import * as Yoga from '@react-pdf/blood-core';
import { upperFirst } from '@react-pdf/fns';
import { SafeNode } from '../types';

const ALIGN = {
  'flex-start': Yoga.Align.FlexStart,
  center: Yoga.Align.Center,
  'flex-end': Yoga.Align.FlexEnd,
  stretch: Yoga.Align.Stretch,
  baseline: Yoga.Align.Baseline,
  'space-between': Yoga.Align.SpaceBetween,
  'space-around': Yoga.Align.SpaceAround,
  'space-evenly': Yoga.Align.SpaceEvenly,
};

/**
 * Set generic align attribute to node's Yoga instance
 *
 * @param attr - Specific align property
 * @param value - Specific align value
 * @param node - Node
 * @returns Node
 */
const setAlign = (attr: string) => {
  const method = `setAlign${upperFirst(attr)}`;
  const defaultValue = attr === 'items' ? Yoga.Align.Stretch : Yoga.Align.Auto;

  return (value: any) => (node: SafeNode) => {
    const { yogaNode } = node;

    if (yogaNode) yogaNode[method](ALIGN[value] || defaultValue);

    return node;
  };
};

export default setAlign;
