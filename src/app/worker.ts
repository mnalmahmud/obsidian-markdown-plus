import type { SyntaxOptions, SyntaxResources } from '../document/feature';
import { installNativeSemantics } from './pipeline';
import type { NativeDocument, NativeSections } from '../core/syntax';

const scope = self as unknown as {
  importScripts(path: string): void;
  onmessage(event: { data: { path: string; options: Record<string, unknown> } }): void;
  postMessage(value: unknown): void;
};

scope.onmessage = ({ data: { path, options } }) => {
  try {
    scope.importScripts(path);
    const receive = scope.onmessage,
      post = scope.postMessage;
    const defaults: SyntaxOptions = { smartPunctuation: false };
    let syntaxOptions = defaults;
    let resources: SyntaxResources = {};
    const semantics = installNativeSemantics(
      (source) => {
        let result: NativeSections | undefined;
        try {
          scope.postMessage = (value) => {
            result = value as NativeSections;
          };
          Reflect.apply(receive, scope, [
            { data: { parseSections: source, options, parseOptions: { parseFrontmatter: true } } },
          ]);
        } finally {
          scope.postMessage = post;
        }
        if (!result) throw Error('Native worker returned no result');
        return result;
      },
      () => syntaxOptions,
      () => resources,
    );
    let latest: { key: string; syntax: NativeDocument } | undefined;
    const key = (source: string, nativeOptions: unknown, parseOptions: unknown) =>
      JSON.stringify([source, nativeOptions, parseOptions, syntaxOptions, resources]);
    scope.onmessage = (event) => {
      resources = (event.data as unknown as { resources?: SyntaxResources }).resources ?? {};
      syntaxOptions =
        (event.data as unknown as { extendedMarkdown?: SyntaxOptions }).extendedMarkdown ??
        defaults;
      const request = event.data as unknown as {
        analyzeSource?: string;
        parseSections?: string;
        options?: Record<string, unknown>;
        parseOptions?: { parseFrontmatter?: boolean };
      };
      const source = request.analyzeSource;
      if (typeof source === 'string') {
        try {
          const identity = key(source, options, { parseFrontmatter: true });
          scope.postMessage({
            syntax: latest?.key === identity ? latest.syntax : semantics.analyze(source),
          });
        } catch (error) {
          scope.postMessage({ error: String(error) });
        }
      } else if (
        typeof request.parseSections === 'string' &&
        request.parseOptions?.parseFrontmatter === true
      ) {
        const identity = key(request.parseSections, request.options, request.parseOptions);
        let result: NativeSections | undefined;
        const send = scope.postMessage;
        try {
          scope.postMessage = (value) => {
            result = value as NativeSections;
          };
          const compiled = semantics.compile(request.parseSections, (source) => {
            Reflect.apply(receive, scope, [{ data: { ...event.data, parseSections: source } }]);
            if (!result) throw Error('Native worker returned no result');
            return result;
          });
          latest = { key: identity, syntax: compiled.syntax };
          result = compiled.result;
        } catch (error) {
          result = undefined;
          semantics.plain(() => Reflect.apply(receive, scope, [event]));
          if (result) Object.assign(result, { failure: String(error) });
        } finally {
          scope.postMessage = send;
        }
        scope.postMessage(result);
      } else Reflect.apply(receive, scope, [event]);
    };
    scope.postMessage({ ready: true });
  } catch (error) {
    scope.postMessage({ error: String(error) });
  }
};
