import { dataProperty, replaceMethod } from './hooks';
import type { NativeAdapter } from './native-adapter';
import type { NativeNode } from './syntax';
import type { SourcePoint } from './positions';

interface Receipt {
  apply(node: NativeNode, parent?: NativeNode): NativeNode;
  reset(node: NativeNode, parent?: NativeNode): NativeNode;
  test(): unknown;
}
interface Frame {
  constructor: new (parser: Parser, source: string, line: number, column: number) => Frame;
  now: () => SourcePoint;
  eat(source: string): Receipt;
}
interface Descriptor {
  fn: (parser: Parser, frame: Frame, source: string, silent?: boolean) => unknown;
  block?: (first: number, significant: number) => boolean;
  notInLink?: boolean;
}
interface Parser {
  options: Record<string, unknown>;
  offset: Record<number, number>;
  eof?: SourcePoint;
  inLink: boolean;
  blockMethods: Descriptor[];
  inlineMethods: Descriptor[][];
  toOffset(line: number, column: number): number;
  tokenizeBlock: (source: string, point: SourcePoint) => NativeNode[];
  tokenizeInline: (source: string, point: SourcePoint) => NativeNode[];
}
const nativeFrame = Symbol('native tokenizer frame');
type Add = ((node: NativeNode, parent?: NativeNode) => NativeNode) & {
  reset: ((node: NativeNode, parent?: NativeNode) => NativeNode) & { test?: () => unknown };
  test: () => unknown;
};
type Eat = ((source: string) => Add) & { now: () => SourcePoint; [nativeFrame]: Frame };
type Tokenizer = ((this: Bridge, eat: Eat, source: string, silent?: boolean) => unknown) & {
  locator?: (source: string, from: number) => number;
  interruptsListParagraph?(line: string): boolean;
  notInLink?: boolean;
};

function oldEat(frame: Frame): Eat {
  return Object.assign(
    (source: string) => {
      const receipt = frame.eat(source);
      const add = (node: NativeNode, parent?: NativeNode) => receipt.apply(node, parent);
      const reset = Object.assign(
        (node: NativeNode, parent?: NativeNode) => receipt.reset(node, parent),
        { test: () => receipt.test() },
      );
      return Object.assign(add, { reset, test: () => receipt.test() });
    },
    { now: () => frame.now(), [nativeFrame]: frame },
  );
}
function modernFrame(eat: Eat): Frame {
  const frame = Object.create(eat[nativeFrame]) as Frame;
  frame.now = eat.now;
  frame.eat = (source) => {
    const add = eat(source);
    return { apply: add, reset: add.reset, test: add.test };
  };
  return frame;
}
interface Registration {
  blocks: Descriptor[];
  buckets: Descriptor[][];
  inlines: Descriptor[];
  blockNames: Map<Descriptor, string>;
  inlineNames: Map<Descriptor, string>;
  Frame?: Frame['constructor'];
  block: Parser['tokenizeBlock'];
  inline: Parser['tokenizeInline'];
}
/** Infer roles from native behavior, preserving every descriptor's existing order. */
function registration(parser: Parser): Registration {
  const blocks = parser.blockMethods,
    buckets = parser.inlineMethods;
  if (
    !Array.isArray(blocks) ||
    !Array.isArray(buckets) ||
    buckets.length !== 129 ||
    !blocks.every((item) => typeof item.fn === 'function') ||
    !buckets.every(
      (bucket) => Array.isArray(bucket) && bucket.every((item) => typeof item.fn === 'function'),
    )
  )
    throw Error('Native descriptor tokenizer registration is unavailable');
  const point = { line: 1, column: 1, offset: 0 },
    probe = { now: () => ({ ...point }) } as Frame,
    names = new Map<Descriptor, string>();
  for (const [name, source] of [
    ['paragraph', 'Plain prose.'],
    ['list', '1. Item'],
    ['blockquote', '> Quote'],
    ['fencedCode', '```js\ncode\n```'],
    ['thematicBreak', '***'],
    ['heading', '# Heading'],
    ['comment', '%%\nComment\n%%'],
    ['math', '$$\nx\n$$'],
    ['html', '<div>text</div>'],
  ]) {
    const descriptor = blocks.find(
      (item) =>
        (!item.block || item.block(source.charCodeAt(0), source.trimStart().charCodeAt(0))) &&
        item.fn(parser, probe, source, true),
    );
    if (!descriptor || names.has(descriptor))
      throw Error(`Native tokenizer role is ambiguous: ${name}`);
    names.set(descriptor, name);
  }
  // Buckets are ordered subsequences. Their union is not itself a valid priority order.
  const remaining = new Set(buckets.flat()),
    inlines: Descriptor[] = [];
  while (remaining.size) {
    const next = [...remaining].find((candidate) =>
      buckets.every((bucket) => {
        const at = bucket.indexOf(candidate);
        return at < 0 || bucket.slice(0, at).every((item) => !remaining.has(item));
      }),
    );
    if (!next) throw Error('Native inline tokenizer order is inconsistent');
    inlines.push(next);
    remaining.delete(next);
  }
  const reference = buckets['['.charCodeAt(0)].find((item) =>
    item.fn(parser, probe, '[sample]', true),
  );
  if (!reference) throw Error('Native reference tokenizer is unavailable');
  return {
    blocks,
    buckets,
    inlines,
    block: parser.tokenizeBlock,
    inline: parser.tokenizeInline,
    blockNames: new Map(blocks.map((item, index) => [item, names.get(item) ?? `block${index}`])),
    inlineNames: new Map(
      inlines.map((item, index) => [item, item === reference ? 'reference' : `inline${index}`]),
    ),
  };
}

class Bridge {
  private listDepth = 0;
  blockMethods: string[];
  inlineMethods: string[];
  blockTokenizers: Record<string, Tokenizer>;
  inlineTokenizers: Record<string, Tokenizer>;
  interruptParagraph: string[][];
  offset!: Parser['offset'];
  constructor(
    public actual: Parser,
    private readonly registry: Registration,
  ) {
    const { blocks, inlines, blockNames, inlineNames } = registry;
    this.use(actual);
    this.blockMethods = blocks.map((item) => blockNames.get(item)!);
    this.inlineMethods = inlines.map((item) => inlineNames.get(item)!);
    this.blockTokenizers = Object.fromEntries(
      blocks.map((item) => [
        blockNames.get(item)!,
        this.native(item, blockNames.get(item) === 'list'),
      ]),
    );
    this.inlineTokenizers = Object.fromEntries(
      inlines.map((item) => [inlineNames.get(item)!, this.native(item)]),
    );
    this.interruptParagraph = [
      'thematicBreak',
      'list',
      'heading',
      'fencedCode',
      'comment',
      'math',
      'blockquote',
      'html',
    ].map((name) => [name]);
  }
  /** The setup costs more than parsing a heading, and Obsidian parses each one in the Outline. */
  use(actual: Parser): this {
    this.actual = actual;
    this.offset = actual.offset;
    this.listDepth = 0;
    return this;
  }
  private native(descriptor: Descriptor, list = false): Tokenizer {
    if (!list)
      return (eat, source, silent) => descriptor.fn(this.actual, modernFrame(eat), source, silent);
    return (eat, source, silent) => {
      this.listDepth++;
      try {
        return descriptor.fn(this.actual, modernFrame(eat), source, silent);
      } finally {
        this.listDepth--;
      }
    };
  }
  get inList() {
    return this.listDepth > 0;
  }
  get options() {
    return this.actual.options;
  }
  get inLink() {
    return this.actual.inLink;
  }
  set inLink(value: boolean) {
    this.actual.inLink = value;
  }
  toOffset(point: SourcePoint) {
    return this.actual.toOffset(point.line, point.column);
  }
  tokenizeBlock(source: string, point: SourcePoint): NativeNode[] {
    return this.configure(() => Reflect.apply(this.registry.block, this.actual, [source, point]));
  }
  tokenizeInline(source: string, point: SourcePoint): NativeNode[] {
    return this.configure(() => Reflect.apply(this.registry.inline, this.actual, [source, point]));
  }
  private readonly configurations: {
    key: unknown[];
    blocks: Descriptor[];
    inlines: Descriptor[][];
  }[] = [];
  private configure<T>(run: () => T): T {
    const actual = this.actual,
      previous = {
        blocks: actual.blockMethods,
        inlines: actual.inlineMethods,
        offset: actual.offset,
      },
      key = [
        this.blockMethods,
        this.blockTokenizers,
        this.interruptParagraph,
        this.inlineMethods,
        this.inlineTokenizers,
      ];
    let configuration = this.configurations.find((known) =>
      key.every((item, index) => item === known.key[index]),
    );
    if (!configuration) {
      const { blocks, buckets, inlines, blockNames, inlineNames } = this.registry,
        nativeInlines = new Map(inlines.map((item) => [inlineNames.get(item)!, item])),
        added = this.inlineMethods.filter((name) => !nativeInlines.has(name));
      const native = new Set(blockNames.values()),
        additional = this.interruptParagraph
          .map(([name]) => name)
          .filter((name) => !native.has(name));
      const blankLine = /[ \t\r]*(?:\n|$)/y;
      const wrap = (name: string, descriptor?: Descriptor, inline = false): Descriptor => {
        const token = (inline ? this.inlineTokenizers : this.blockTokenizers)[name];
        let fn: Descriptor['fn'] = (_parser, frame, source, silent) => {
          this.registry.Frame ??= frame.constructor;
          const eat = oldEat(frame);
          if (!inline && name === 'paragraph') {
            for (let at = source.indexOf('\n'); at >= 0; at = source.indexOf('\n', at + 1)) {
              // Only lines in this paragraph can interrupt it.
              blankLine.lastIndex = at + 1;
              if (blankLine.test(source)) break;
              const remainder = source.slice(at + 1);
              if (
                (this.inList &&
                  this.blockTokenizers.list?.interruptsListParagraph?.(
                    remainder.split('\n', 1)[0],
                  )) ||
                additional.some((name) =>
                  this.blockTokenizers[name]?.call(this, eat, remainder, true),
                )
              ) {
                source = source.slice(0, at);
                break;
              }
            }
          }
          return token.call(this, eat, source, silent);
        };
        if (inline && descriptor === buckets.at(-1)!.at(-1)) {
          const original = fn;
          fn = (parser, frame, source, silent) => {
            let end = source.length;
            for (const name of added) {
              const locator = this.inlineTokenizers[name]?.locator;
              if (locator) {
                const at = locator(source, 1);
                if (at >= 0) end = Math.min(end, at);
              }
            }
            return original(parser, frame, source.slice(0, end), silent);
          };
        }
        return {
          ...descriptor,
          ...(name === 'list' ? { block: undefined } : {}),
          notInLink: token.notInLink ?? descriptor?.notInLink,
          fn,
        };
      };
      const configuredBlocks = this.blockMethods.map((name) =>
        wrap(
          name,
          blocks.find((item) => blockNames.get(item) === name),
        ),
      );
      const configuredInlines = buckets.map((bucket) =>
        this.inlineMethods
          .filter((name) => !nativeInlines.has(name) || bucket.includes(nativeInlines.get(name)!))
          .map((name) => wrap(name, nativeInlines.get(name), true)),
      );
      configuration = { key, blocks: configuredBlocks, inlines: configuredInlines };
      this.configurations.push(configuration);
      if (this.configurations.length > 4) this.configurations.shift();
    }
    actual.offset = this.offset;
    actual.blockMethods = configuration.blocks;
    actual.inlineMethods = configuration.inlines;
    try {
      return run();
    } finally {
      actual.blockMethods = previous.blocks;
      actual.inlineMethods = previous.inlines;
      actual.offset = previous.offset;
    }
  }
}

/** Discover the new constructor during one bounded native call, then hook only root tokenization. */
export function discoverDescriptorAdapter(invoke: () => void): NativeAdapter {
  let parser: Parser | undefined;
  if (Object.getOwnPropertyDescriptor(Object.prototype, 'options'))
    throw Error('Native parser construction cannot be inspected safely');
  const capture = function (this: object, value: unknown) {
    Object.defineProperty(this, 'options', {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
    if (
      typeof dataProperty(this, 'tokenizeBlock') === 'function' &&
      typeof dataProperty(this, 'tokenizeInline') === 'function'
    )
      parser = this as Parser;
  };
  Object.defineProperty(Object.prototype, 'options', { configurable: true, set: capture });
  try {
    invoke();
  } finally {
    if (Object.getOwnPropertyDescriptor(Object.prototype, 'options')?.set === capture)
      Reflect.deleteProperty(Object.prototype, 'options');
  }
  if (!parser) throw Error('Native Markdown parser discovery is unavailable');
  const registry = registration(parser),
    prototype = Object.getPrototypeOf(parser) as Parser,
    block = prototype.tokenizeBlock;
  if (!parser.options || typeof parser.options !== 'object')
    throw Error('Native parser options are unavailable');
  return {
    protocol: 'descriptors',
    options: parser.options,
    registration(context) {
      const actual = (context as Bridge).actual;
      return [
        ...actual.blockMethods.flatMap((item) => [item.fn, item.block, item.notInLink]),
        ...actual.inlineMethods.flatMap((bucket) => [
          bucket.length,
          ...bucket.flatMap((item) => [item.fn, item.block, item.notInLink]),
        ]),
      ];
    },
    hook(transform) {
      let depth = 0,
        active = true,
        shared: Bridge | undefined;
      const hooked: Parser['tokenizeBlock'] = function (this: Parser, source, point) {
        if (!active || depth) return Reflect.apply(block, this, [source, point]);
        depth++;
        const bridge = (shared = shared?.use(this) ?? new Bridge(this, registry));
        let restoreInline = () => {};
        try {
          restoreInline = replaceMethod(this, 'tokenizeInline', (source, point) =>
            bridge.tokenizeInline(source, point),
          );
          const tree = transform(bridge, () => ({
              type: 'root',
              children: bridge.tokenizeBlock(source, point),
              position: { start: point, end: this.eof ?? point },
            })),
            Frame = registry.Frame;
          if (!Frame) throw Error('Native tokenizer receipts are unavailable');
          const receipt = new Frame(this, '', point.line, point.column),
            types = new Set<string>();
          const prepare = (node: NativeNode) => {
            if (!types.has(node.type)) {
              types.add(node.type);
              receipt.eat('').apply({ type: node.type });
            }
            if (node.type === 'paragraph' && node.data?.hName && node.data.hName !== 'p')
              node.type = 'extendedParagraph';
            node.children?.forEach(prepare);
          };
          prepare(tree);
          return tree.children ?? [];
        } finally {
          restoreInline();
          depth--;
        }
      };
      const restore = replaceMethod(prototype, 'tokenizeBlock', hooked);
      return () => {
        active = false;
        restore();
      };
    },
  };
}
