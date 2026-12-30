import { SafeNode } from '../types';
import getWrap from './getWrap';
import isFixed from './isFixed';

const getBreak = (node: SafeNode) =>
  'break' in node.props ? node.props.break : false;

const getMinPresenceAhead = (node: SafeNode) =>
  'minPresenceAhead' in node.props ? node.props.minPresenceAhead : 0;

const getFurthestEnd = (elements: SafeNode[]) => {
  if (elements.length === 0) return null;
  return Math.max(...elements.map((node) => node.box.top + node.box.height));
};

const getEndOfMinPresenceAhead = (child: SafeNode) => {
  return (
    child.box.top +
    child.box.height +
    child.box.marginBottom +
    getMinPresenceAhead(child)
  );
};

const getEndOfPresence = (child: SafeNode, futureElements: SafeNode[]) => {
  const afterMinPresenceAhead = getEndOfMinPresenceAhead(child);
  const nonFixedFuture = futureElements.filter((node) => !isFixed(node));
  const endOfFurthestFutureElement = getFurthestEnd(nonFixedFuture);

  // When there are no future non-fixed siblings, use only minPresenceAhead
  if (endOfFurthestFutureElement === null) return afterMinPresenceAhead;

  return Math.min(afterMinPresenceAhead, endOfFurthestFutureElement);
};

const shouldBreak = (
  child: SafeNode,
  futureElements: SafeNode[],
  height: number,
  previousElements: SafeNode[],
) => {
  if (isFixed(child)) return false;

  if (getBreak(child)) return true;

  const shouldSplit = height < child.box.top + child.box.height;

  if (shouldSplit) return !getWrap(child);

  // Looking at every future sibling is only needed when the child itself asks
  // for presence beyond the page
  if (!(getEndOfMinPresenceAhead(child) > height)) return false;

  // Calculate the y coordinate where the desired presence of the child ends
  const endOfPresence = getEndOfPresence(child, futureElements);

  // If the child is already at the top of the page, breaking won't improve its presence
  // (as long as react-pdf does not support breaking into differently sized containers)
  const breakingImprovesPresence = previousElements.some(
    (node: SafeNode) => !isFixed(node),
  );

  return endOfPresence > height && breakingImprovesPresence;
};

export default shouldBreak;
