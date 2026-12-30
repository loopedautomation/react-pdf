/* eslint-disable max-classes-per-file */

import {
  Align,
  BoxSizing,
  Direction,
  Display,
  Edge,
  FlexDirection,
  Gutter,
  Justify,
  MeasureMode,
  Overflow,
  PositionType,
  Unit,
  Wrap,
} from './enums';
import * as R from './record';

export type Size = { width: number; height: number };

export type Value = { unit: Unit; value: number };

export type MeasureFunction = (
  width: number,
  widthMode: MeasureMode,
  height: number,
  heightMode: MeasureMode,
) => Partial<Size>;

/** A style length: points, a percentage, `auto`, or undefined to unset it. */
export type Length = number | string | Value | undefined;

export type FlexExports = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  blood_alloc: (bytes: number, align: number) => number;
  blood_free: (pointer: number, bytes: number) => void;
  flex_layout: (
    floats: number,
    floatCount: number,
    ints: number,
    intCount: number,
    root: number,
    width: number,
    height: number,
    direction: number,
    generation: number,
    errata: number,
    webDefaults: number,
    webBasis: number,
    scale: number,
  ) => void;
};

const INITIAL_NODES = 512;

const parse = (value: string, name: string): number => {
  const number = parseFloat(value);
  if (Number.isNaN(number)) {
    throw new Error(`Invalid value ${value} for ${name}`);
  }
  return number;
};

/** Settings shared by the nodes created with them. */
export class Config {
  scale = 1;

  errata = 0;

  webDefaults = false;

  webBasis = false;

  setPointScaleFactor(factor: number) {
    if (factor < 0) {
      throw new Error('Scale factor should not be less than zero');
    }
    this.scale = factor;
  }

  getErrata() {
    return this.errata;
  }

  setErrata(errata: number) {
    this.errata = errata;
  }

  useWebDefaults() {
    return this.webDefaults;
  }

  setUseWebDefaults(enabled: boolean) {
    this.webDefaults = enabled;
  }

  isExperimentalFeatureEnabled(feature: number) {
    return feature === 0 && this.webBasis;
  }

  setExperimentalFeatureEnabled(feature: number, enabled: boolean) {
    if (feature === 0) this.webBasis = enabled;
  }

  // eslint-disable-next-line class-methods-use-this
  free() {}
}

/**
 * Builds the node class over an instance of the core. Styles go straight into
 * the core's memory, so only `calculateLayout` crosses into WebAssembly.
 */
export const createFlex = async (
  instantiate: (imports: {
    env: {
      flex_measure: (
        node: number,
        width: number,
        widthMode: number,
        height: number,
        heightMode: number,
      ) => number;
      flex_measured_height: () => number;
    };
  }) => Promise<FlexExports>,
) => {
  let floats: Float32Array;
  let ints: Uint32Array;
  let floatPointer = 0;
  let intPointer = 0;
  let capacity = 0;

  // Node 0 is never handed out: handle 0 means "no node".
  let used = 1;
  let generation = 0;
  let running = false;
  let measuredHeight = 0;
  let failure: { error: unknown } | null = null;

  const released: number[] = [];
  // eslint-disable-next-line no-use-before-define
  const nodes: (Node | undefined)[] = [];

  const core = await instantiate({
    env: {
      flex_measure: (handle, width, widthMode, height, heightMode) => {
        measuredHeight = 0;
        // An exception must not unwind through the core, which could not be
        // used again. Hold it until the layout returns.
        if (failure) return 0;
        try {
          const size = nodes[handle / R.STRIDE]!.measure!(
            width,
            widthMode,
            height,
            heightMode,
          );
          measuredHeight = size.height ?? NaN;
          return size.width ?? NaN;
        } catch (error) {
          failure = { error };
          return 0;
        }
      },
      flex_measured_height: () => measuredHeight,
    },
  });

  core.__wasm_call_ctors?.();

  /** Reattaches the views after the core's memory grew, which empties them. */
  const refresh = () => {
    if (floats.length) return;
    const { buffer } = core.memory;
    floats = new Float32Array(buffer, floatPointer, capacity * R.STRIDE);
    ints = new Uint32Array(buffer, intPointer, capacity * R.STRIDE);
  };

  const allocate = (bytes: number) => {
    const pointer = core.blood_alloc(bytes, 16) >>> 0;
    if (!pointer) throw new Error('Out of memory while laying out');
    return pointer;
  };

  const grow = () => {
    if (running) {
      throw new Error('Nodes cannot be created while measuring');
    }
    const before = capacity * R.STRIDE * 4;
    const next = capacity ? capacity * 2 : INITIAL_NODES;
    const bytes = next * R.STRIDE * 4;
    const newFloats = allocate(bytes);
    const newInts = allocate(bytes);
    const memory = new Uint8Array(core.memory.buffer);
    if (capacity) {
      memory.copyWithin(newFloats, floatPointer, floatPointer + before);
      memory.copyWithin(newInts, intPointer, intPointer + before);
      core.blood_free(floatPointer, before);
      core.blood_free(intPointer, before);
    }
    floatPointer = newFloats;
    intPointer = newInts;
    capacity = next;
    floats = new Float32Array(
      core.memory.buffer,
      floatPointer,
      next * R.STRIDE,
    );
    ints = new Uint32Array(core.memory.buffer, intPointer, next * R.STRIDE);
  };

  grow();

  const resetLayout = (at: number) => {
    floats.fill(0, at + R.OUT_BASIS, at + R.CACHE);
    floats.fill(NaN, at + R.OUT_BASIS, at + R.OUT_POSITION);
    floats.fill(-1, at + R.CACHE, at + R.CACHE + 4);
    ints.fill(0, at + R.CHILD_COUNT + 1, at + R.DIRTY);
    ints[at + R.CACHE_MODE] = 1;
    ints[at + R.CACHE_MODE + 1] = 1;
  };

  // The record every new node starts from.
  const resetRecord = (at: number) => {
    floats.fill(NaN, at, at + R.STRIDE);
    ints.fill(0, at, at + R.STRIDE);
    ints[at + R.WIDTH] = Unit.Auto;
    ints[at + R.HEIGHT] = Unit.Auto;
    ints[at + R.BASIS] = Unit.Auto;
    ints[at + R.ALIGN_CONTENT] = Align.FlexStart;
    ints[at + R.ALIGN_ITEMS] = Align.Stretch;
    ints[at + R.POSITION_TYPE] = PositionType.Relative;
    ints[at + R.DIRTY] = 1;
    ints[at + R.NEW_LAYOUT] = 1;
    resetLayout(at);
  };

  resetRecord(0);

  class Node {
    at: number;

    config: Config;

    measure: MeasureFunction | null = null;

    dirtied: ((node: Node) => void) | null = null;

    children: Node[] = [];

    parent: Node | null = null;

    constructor(config: Config) {
      this.config = config;
      let slot = released.pop();
      if (slot === undefined) {
        if (used === capacity) grow();
        slot = used++;
      }
      refresh();
      this.at = slot * R.STRIDE;
      nodes[slot] = this;
      this.initialise();
    }

    static create(config?: Config) {
      return new Node(config ?? new Config());
    }

    static createDefault() {
      return new Node(new Config());
    }

    static createWithConfig(config: Config) {
      return new Node(config);
    }

    static destroy(node: Node) {
      node.free();
    }

    initialise() {
      const { at } = this;
      floats.copyWithin(at, 0, R.STRIDE);
      ints.copyWithin(at, 0, R.STRIDE);
      if (this.config.webDefaults) {
        ints[at + R.FLEX_DIRECTION] = FlexDirection.Row;
        ints[at + R.ALIGN_CONTENT] = Align.Stretch;
      }
    }

    free() {
      const slot = this.at / R.STRIDE;
      if (nodes[slot] !== this) return;
      if (this.parent) {
        const siblings = this.parent.children;
        const index = siblings.indexOf(this);
        if (index >= 0) siblings.splice(index, 1);
        this.parent = null;
      }
      for (const child of this.children) child.disown();
      this.children = [];
      this.measure = null;
      nodes[slot] = undefined;
      released.push(slot);
    }

    /** Releases a whole tree, without unlinking each node from its parent. */
    freeRecursive() {
      const { children } = this;
      this.children = [];
      for (const child of children) {
        child.parent = null;
        child.freeRecursive();
      }
      this.free();
    }

    reset() {
      if (this.children.length) {
        throw new Error(
          'Cannot reset a node which still has children attached',
        );
      }
      if (this.parent) {
        throw new Error('Cannot reset a node still attached to a owner');
      }
      this.measure = null;
      this.dirtied = null;
      refresh();
      this.initialise();
    }

    disown() {
      refresh();
      this.parent = null;
      ints[this.at + R.FLAGS] &= ~R.FLAG_HAS_OWNER;
    }

    touch() {
      if (ints[this.at + R.DIRTY]) return;
      ints[this.at + R.DIRTY] = 1;
      this.dirtied?.(this);
      floats[this.at + R.OUT_BASIS] = NaN;
      this.parent?.touch();
    }

    setInt(field: number, value: number) {
      refresh();
      const slot = this.at + field;
      if (ints[slot] === value >>> 0) return;
      ints[slot] = value;
      this.touch();
    }

    setFlag(flag: number, on: boolean) {
      refresh();
      const flags = ints[this.at + R.FLAGS];
      this.setInt(R.FLAGS, on ? flags | flag : flags & ~flag);
    }

    setNumber(field: number, value: number | undefined) {
      refresh();
      const slot = this.at + field;
      // Adding zero drops the sign of negative zero, as Yoga's storage does.
      const next = Math.fround(value as number) + 0;
      if (Object.is(floats[slot], next)) return;
      floats[slot] = next;
      this.touch();
    }

    setLength(field: number, unit: Unit, value: number) {
      refresh();
      const slot = this.at + field;
      let number = Math.fround(value) + 0;
      let kind = unit;
      if (unit !== Unit.Auto && !Number.isFinite(number)) {
        kind = Unit.Undefined;
        number = NaN;
      }
      if (ints[slot] === kind && Object.is(floats[slot], number)) return;
      ints[slot] = kind;
      floats[slot] = number;
      this.touch();
    }

    /** Accepts what Yoga does: points, `"50%"`, `"auto"`, or a value object. */
    setAny(field: number, value: Length, name: string, auto: boolean) {
      if (typeof value === 'number') {
        this.setLength(field, Unit.Point, value);
      } else if (value === undefined) {
        this.setLength(field, Unit.Point, NaN);
      } else if (value === 'auto') {
        if (!auto) {
          throw new Error(
            `Failed to execute "${name}": Unsupported unit '${value}'`,
          );
        }
        this.setLength(field, Unit.Auto, NaN);
      } else if (typeof value === 'string') {
        const unit = value.endsWith('%') ? Unit.Percent : Unit.Point;
        this.setLength(field, unit, parse(value, name));
      } else {
        this.setLength(field, value.unit, value.value);
      }
    }

    getLength(field: number): Value {
      refresh();
      const slot = this.at + field;
      return { unit: ints[slot], value: floats[slot] };
    }

    getInt(field: number) {
      refresh();
      return ints[this.at + field];
    }

    getNumber(field: number, fallback = NaN) {
      refresh();
      const value = floats[this.at + field];
      return Number.isNaN(value) ? fallback : value;
    }

    getEdge(field: number, edge: Edge) {
      if (edge > Edge.End) {
        throw new Error(
          'Cannot get layout properties of multi-edge shorthands',
        );
      }
      refresh();
      let physical = edge;
      if (edge >= Edge.Start) {
        const rtl = ints[this.at + R.OUT_DIRECTION] === Direction.RTL;
        physical = (edge === Edge.Start) === rtl ? Edge.Right : Edge.Left;
      }
      return floats[this.at + field + physical];
    }

    copyStyle(other: Node) {
      refresh();
      const from = other.at;
      const to = this.at;
      floats.copyWithin(to, from, from + R.LENGTHS);
      floats.copyWithin(to + R.FLEX, from + R.FLEX, from + R.OUT_BASIS);
      ints.copyWithin(to, from, from + R.LENGTHS);
      ints.copyWithin(to + R.DIRECTION, from + R.DIRECTION, from + R.FLAGS);
      this.touch();
    }

    setDirection(value: Direction) {
      this.setInt(R.DIRECTION, value);
    }

    setFlexDirection(value: FlexDirection) {
      this.setInt(R.FLEX_DIRECTION, value);
    }

    setJustifyContent(value: Justify) {
      this.setInt(R.JUSTIFY, value);
    }

    setAlignContent(value: Align) {
      this.setInt(R.ALIGN_CONTENT, value);
    }

    setAlignItems(value: Align) {
      this.setInt(R.ALIGN_ITEMS, value);
    }

    setAlignSelf(value: Align) {
      this.setInt(R.ALIGN_SELF, value);
    }

    setPositionType(value: PositionType) {
      this.setInt(R.POSITION_TYPE, value);
    }

    setFlexWrap(value: Wrap) {
      this.setInt(R.WRAP, value);
    }

    setOverflow(value: Overflow) {
      this.setInt(R.OVERFLOW, value);
    }

    setDisplay(value: Display) {
      this.setInt(R.DISPLAY, value);
    }

    setBoxSizing(value: BoxSizing) {
      this.setInt(R.BOX_SIZING, value);
    }

    setFlex(value: number | undefined) {
      this.setNumber(R.FLEX, value);
    }

    setFlexGrow(value: number | undefined) {
      this.setNumber(R.GROW, value);
    }

    setFlexShrink(value: number | undefined) {
      this.setNumber(R.SHRINK, value);
    }

    setAspectRatio(value: number | undefined) {
      const ratio = Math.fround(value as number);
      const valid = ratio !== 0 && Number.isFinite(ratio);
      this.setNumber(R.ASPECT, valid ? ratio : NaN);
    }

    setFlexBasis(value: Length) {
      this.setAny(R.BASIS, value, 'setFlexBasis', true);
    }

    setFlexBasisPercent(value: number | undefined) {
      this.setLength(R.BASIS, Unit.Percent, value as number);
    }

    setFlexBasisAuto() {
      this.setLength(R.BASIS, Unit.Auto, NaN);
    }

    setWidth(value: Length) {
      this.setAny(R.WIDTH, value, 'setWidth', true);
    }

    setWidthPercent(value: number | undefined) {
      this.setLength(R.WIDTH, Unit.Percent, value as number);
    }

    setWidthAuto() {
      this.setLength(R.WIDTH, Unit.Auto, NaN);
    }

    setHeight(value: Length) {
      this.setAny(R.HEIGHT, value, 'setHeight', true);
    }

    setHeightPercent(value: number | undefined) {
      this.setLength(R.HEIGHT, Unit.Percent, value as number);
    }

    setHeightAuto() {
      this.setLength(R.HEIGHT, Unit.Auto, NaN);
    }

    setMinWidth(value: Length) {
      this.setAny(R.MIN_WIDTH, value, 'setMinWidth', false);
    }

    setMinWidthPercent(value: number | undefined) {
      this.setLength(R.MIN_WIDTH, Unit.Percent, value as number);
    }

    setMinHeight(value: Length) {
      this.setAny(R.MIN_HEIGHT, value, 'setMinHeight', false);
    }

    setMinHeightPercent(value: number | undefined) {
      this.setLength(R.MIN_HEIGHT, Unit.Percent, value as number);
    }

    setMaxWidth(value: Length) {
      this.setAny(R.MAX_WIDTH, value, 'setMaxWidth', false);
    }

    setMaxWidthPercent(value: number | undefined) {
      this.setLength(R.MAX_WIDTH, Unit.Percent, value as number);
    }

    setMaxHeight(value: Length) {
      this.setAny(R.MAX_HEIGHT, value, 'setMaxHeight', false);
    }

    setMaxHeightPercent(value: number | undefined) {
      this.setLength(R.MAX_HEIGHT, Unit.Percent, value as number);
    }

    setMargin(edge: Edge, value: Length) {
      this.setAny(R.MARGIN + edge, value, 'setMargin', true);
    }

    setMarginPercent(edge: Edge, value: number | undefined) {
      this.setLength(R.MARGIN + edge, Unit.Percent, value as number);
    }

    setMarginAuto(edge: Edge) {
      this.setLength(R.MARGIN + edge, Unit.Auto, NaN);
    }

    setPosition(edge: Edge, value: Length) {
      this.setAny(R.POSITION + edge, value, 'setPosition', true);
    }

    setPositionPercent(edge: Edge, value: number | undefined) {
      this.setLength(R.POSITION + edge, Unit.Percent, value as number);
    }

    setPositionAuto(edge: Edge) {
      this.setLength(R.POSITION + edge, Unit.Auto, NaN);
    }

    setPadding(edge: Edge, value: Length) {
      this.setAny(R.PADDING + edge, value, 'setPadding', false);
    }

    setPaddingPercent(edge: Edge, value: number | undefined) {
      this.setLength(R.PADDING + edge, Unit.Percent, value as number);
    }

    setBorder(edge: Edge, value: number | undefined) {
      this.setLength(R.BORDER + edge, Unit.Point, value as number);
    }

    setGap(gutter: Gutter, value: Length) {
      this.setAny(R.GAP + gutter, value, 'setGap', false);
    }

    setGapPercent(gutter: Gutter, value: number | undefined) {
      this.setLength(R.GAP + gutter, Unit.Percent, value as number);
    }

    getDirection(): Direction {
      return this.getInt(R.DIRECTION);
    }

    getFlexDirection(): FlexDirection {
      return this.getInt(R.FLEX_DIRECTION);
    }

    getJustifyContent(): Justify {
      return this.getInt(R.JUSTIFY);
    }

    getAlignContent(): Align {
      return this.getInt(R.ALIGN_CONTENT);
    }

    getAlignItems(): Align {
      return this.getInt(R.ALIGN_ITEMS);
    }

    getAlignSelf(): Align {
      return this.getInt(R.ALIGN_SELF);
    }

    getPositionType(): PositionType {
      return this.getInt(R.POSITION_TYPE);
    }

    getFlexWrap(): Wrap {
      return this.getInt(R.WRAP);
    }

    getOverflow(): Overflow {
      return this.getInt(R.OVERFLOW);
    }

    getDisplay(): Display {
      return this.getInt(R.DISPLAY);
    }

    getBoxSizing(): BoxSizing {
      return this.getInt(R.BOX_SIZING);
    }

    getFlexGrow() {
      return this.getNumber(R.GROW, 0);
    }

    getFlexShrink() {
      return this.getNumber(R.SHRINK, this.config.webDefaults ? 1 : 0);
    }

    getAspectRatio() {
      return this.getNumber(R.ASPECT);
    }

    getFlexBasis() {
      return this.getLength(R.BASIS);
    }

    getWidth() {
      return this.getLength(R.WIDTH);
    }

    getHeight() {
      return this.getLength(R.HEIGHT);
    }

    getMinWidth() {
      return this.getLength(R.MIN_WIDTH);
    }

    getMinHeight() {
      return this.getLength(R.MIN_HEIGHT);
    }

    getMaxWidth() {
      return this.getLength(R.MAX_WIDTH);
    }

    getMaxHeight() {
      return this.getLength(R.MAX_HEIGHT);
    }

    getMargin(edge: Edge) {
      return this.getLength(R.MARGIN + edge);
    }

    getPosition(edge: Edge) {
      return this.getLength(R.POSITION + edge);
    }

    getPadding(edge: Edge) {
      return this.getLength(R.PADDING + edge);
    }

    getBorder(edge: Edge) {
      return this.getNumber(R.BORDER + edge);
    }

    getGap(gutter: Gutter) {
      return this.getLength(R.GAP + gutter);
    }

    insertChild(child: Node, index: number) {
      if (child.parent) {
        throw new Error('Child already has a owner, it must be removed first.');
      }
      if (this.measure) {
        throw new Error(
          'Cannot add child: Nodes with measure functions cannot have children.',
        );
      }
      refresh();
      if (index === this.children.length) this.children.push(child);
      else this.children.splice(index, 0, child);
      child.parent = this;
      ints[child.at + R.FLAGS] |= R.FLAG_HAS_OWNER;
      this.touch();
    }

    removeChild(child: Node) {
      const index = this.children.indexOf(child);
      if (index < 0) return;
      this.children.splice(index, 1);
      child.disown();
      resetLayout(child.at);
      this.touch();
    }

    getChildCount() {
      return this.children.length;
    }

    getChild(index: number) {
      return this.children[index] ?? null;
    }

    getParent() {
      return this.parent;
    }

    setMeasureFunc(measure: MeasureFunction | null) {
      if (measure && this.children.length) {
        throw new Error(
          'Cannot set measure function: Nodes with measure functions cannot have children.',
        );
      }
      refresh();
      this.measure = measure;
      if (measure) ints[this.at + R.FLAGS] |= R.FLAG_MEASURE;
      else ints[this.at + R.FLAGS] &= ~R.FLAG_MEASURE;
    }

    unsetMeasureFunc() {
      this.setMeasureFunc(null);
    }

    setDirtiedFunc(dirtied: ((node: Node) => void) | null) {
      this.dirtied = dirtied;
    }

    unsetDirtiedFunc() {
      this.dirtied = null;
    }

    setIsReferenceBaseline(on: boolean) {
      this.setFlag(R.FLAG_REFERENCE_BASELINE, on);
    }

    isReferenceBaseline() {
      return (this.getInt(R.FLAGS) & R.FLAG_REFERENCE_BASELINE) !== 0;
    }

    setAlwaysFormsContainingBlock(on: boolean) {
      refresh();
      if (on) ints[this.at + R.FLAGS] |= R.FLAG_CONTAINING_BLOCK;
      else ints[this.at + R.FLAGS] &= ~R.FLAG_CONTAINING_BLOCK;
    }

    markDirty() {
      if (!this.measure) {
        throw new Error(
          'Only leaf nodes with custom measure functions should manually mark themselves as dirty',
        );
      }
      refresh();
      this.touch();
    }

    isDirty() {
      return this.getInt(R.DIRTY) !== 0;
    }

    hasNewLayout() {
      return this.getInt(R.NEW_LAYOUT) !== 0;
    }

    markLayoutSeen() {
      refresh();
      ints[this.at + R.NEW_LAYOUT] = 0;
    }

    /** Writes the links the core walks. `display: contents` nodes are skipped. */
    link() {
      const { at } = this;
      let count = 0;
      let last = 0;

      const add = (parent: Node) => {
        for (const child of parent.children) {
          if (ints[child.at + R.DISPLAY] === Display.Contents) {
            resetLayout(child.at);
            floats[child.at + R.OUT_WIDTH] = 0;
            floats[child.at + R.OUT_HEIGHT] = 0;
            ints[child.at + R.NEW_LAYOUT] = 1;
            ints[child.at + R.DIRTY] = 0;
            add(child);
          } else {
            if (last) ints[last + R.NEXT] = child.at;
            else ints[at + R.FIRST_CHILD] = child.at;
            last = child.at;
            count += 1;
            child.link();
          }
        }
      };

      ints[at + R.FIRST_CHILD] = 0;
      add(this);
      if (last) ints[last + R.NEXT] = 0;
      ints[at + R.CHILD_COUNT] = count;
    }

    calculateLayout(
      width: number | 'auto' | undefined = NaN,
      height: number | 'auto' | undefined = NaN,
      direction: Direction = Direction.LTR,
    ) {
      if (running) throw new Error('Cannot calculate a layout while measuring');
      refresh();
      this.link();
      const { config } = this;
      const length = capacity * R.STRIDE;
      generation = (generation + 1) >>> 0;
      failure = null;
      running = true;
      try {
        core.flex_layout(
          floatPointer,
          length,
          intPointer,
          length,
          this.at,
          width as number,
          height as number,
          direction,
          generation,
          config.errata,
          config.webDefaults ? 1 : 0,
          config.webBasis ? 1 : 0,
          config.scale,
        );
      } finally {
        running = false;
      }
      refresh();
      const failed = failure as { error: unknown } | null;
      failure = null;
      if (failed) throw failed.error;
    }

    getComputedLeft() {
      refresh();
      return floats[this.at + R.OUT_POSITION];
    }

    getComputedTop() {
      refresh();
      return floats[this.at + R.OUT_POSITION + 1];
    }

    getComputedRight() {
      refresh();
      return floats[this.at + R.OUT_POSITION + 2];
    }

    getComputedBottom() {
      refresh();
      return floats[this.at + R.OUT_POSITION + 3];
    }

    getComputedWidth() {
      refresh();
      return floats[this.at + R.OUT_WIDTH];
    }

    getComputedHeight() {
      refresh();
      return floats[this.at + R.OUT_HEIGHT];
    }

    getComputedLayout() {
      return {
        left: this.getComputedLeft(),
        right: this.getComputedRight(),
        top: this.getComputedTop(),
        bottom: this.getComputedBottom(),
        width: this.getComputedWidth(),
        height: this.getComputedHeight(),
      };
    }

    /**
     * Reads the whole layout at once: left, top, right and bottom of the
     * position, the margins, the borders and the paddings, then the width and
     * the height.
     */
    readComputed(out: number[]) {
      refresh();
      const from = this.at + R.OUT_POSITION;
      for (let i = 0; i < 16; i += 1) out[i] = floats[from + i];
      out[16] = floats[this.at + R.OUT_WIDTH];
      out[17] = floats[this.at + R.OUT_HEIGHT];
    }

    getComputedMargin(edge: Edge) {
      return this.getEdge(R.OUT_MARGIN, edge);
    }

    getComputedBorder(edge: Edge) {
      return this.getEdge(R.OUT_BORDER, edge);
    }

    getComputedPadding(edge: Edge) {
      return this.getEdge(R.OUT_PADDING, edge);
    }
  }

  return {
    Node,
    Config: { create: () => new Config(), destroy: () => {} },
  };
};

export type Flex = Awaited<ReturnType<typeof createFlex>>;

export type FlexNode = InstanceType<Flex['Node']>;
