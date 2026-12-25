import { dataProperty, replaceMethod, type NativeFunction } from './hooks';
import { discoverDescriptorAdapter } from './native-descriptors';
import type { NativeNode } from './syntax';
import type { SourcePoint } from './positions';

export interface NativeTokenizerContext {
  readonly options?: Record<string, unknown>;
  tokenizeInline: (source: string, point: SourcePoint) => NativeNode[];
}
export interface NativeAdapter {
  readonly protocol: 'named' | 'descriptors';
  readonly options: Record<string, unknown>;
  registration(parser: NativeTokenizerContext): readonly unknown[];
  hook(
    transform: (parser: NativeTokenizerContext, parse: () => NativeNode) => NativeNode,
  ): () => void;
}
interface NamedParser extends NativeTokenizerContext {
  parse: (...args: unknown[]) => NativeNode;
  options: Record<string, unknown>;
  blockTokenizers: Record<string, NativeFunction>;
  blockMethods: string[];
  inlineMethods?: string[];
  inlineTokenizers: Record<string, NativeFunction>;
  interruptParagraph: unknown[];
  tokenizeBlock: (source: string, point: SourcePoint) => NativeNode[];
  constructor: { globalOptions?: Record<string, unknown> };
}

/** One native invocation, with no persistent intrinsic instrumentation. */
function discoverNamedParser(invoke: () => void) {
  const call = dataProperty(Function.prototype, 'call') as NativeFunction;
  let parser: NamedParser | undefined,
    scanning = true;
  let restore = () => {};
  const capture = function (this: NativeFunction, receiver: unknown, ...args: unknown[]) {
    if (
      scanning &&
      typeof dataProperty(receiver, 'parse') === 'function' &&
      typeof dataProperty(receiver, 'tokenizeInline') === 'function' &&
      typeof dataProperty(receiver, 'tokenizeBlock') === 'function' &&
      typeof dataProperty(dataProperty(receiver, 'inlineTokenizers'), 'footnoteCall') ===
        'function' &&
      dataProperty(receiver, 'blockTokenizers')
    ) {
      parser = receiver as NamedParser;
      scanning = false;
      restore();
    }
    return Reflect.apply(call, this, [receiver, ...args]) as unknown;
  };
  try {
    restore = replaceMethod(Function.prototype, 'call', capture);
    invoke();
  } finally {
    scanning = false;
    restore();
  }
  return parser;
}

/** Select a protocol by its observed capabilities, not application version strings. */
export function discoverNativeAdapter(invoke: (source?: string) => void): NativeAdapter {
  const parser = discoverNamedParser(invoke);
  if (!parser) return discoverDescriptorAdapter(invoke);
  const options = parser.constructor.globalOptions,
    prototype = Object.getPrototypeOf(parser) as NamedParser,
    parse = prototype.parse;
  if (!options || typeof options !== 'object') throw Error('Native parser options are unavailable');
  return {
    protocol: 'named',
    get options() {
      return parser.constructor.globalOptions!;
    },
    registration(context) {
      const parser = context as NamedParser;
      return [
        parser.tokenizeBlock,
        parser.tokenizeInline,
        ...parser.blockMethods,
        ...(parser.inlineMethods ?? []),
        ...Object.entries(parser.blockTokenizers).flat(),
        ...Object.entries(parser.inlineTokenizers).flat(),
        ...parser.interruptParagraph.flat(),
      ];
    },
    hook(transform) {
      let active = true;
      const restore = replaceMethod(
        prototype,
        'parse',
        function (this: NamedParser, ...args: unknown[]) {
          const original = () => Reflect.apply(parse, this, args);
          return active ? transform(this, original) : original();
        },
      );
      return () => {
        active = false;
        restore();
      };
    },
  };
}
