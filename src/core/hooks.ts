/** Any function of Obsidian's, called only through `Reflect.apply`. */
export type NativeFunction = (this: never, ...args: never[]) => unknown;

/** Inspect data properties without running getters on unrelated traced receivers. */
export function dataProperty(value: unknown, key: PropertyKey): unknown {
  const seen = new Set<object>();
  try {
    while (value && (typeof value === 'object' || typeof value === 'function')) {
      if (seen.has(value)) return;
      seen.add(value);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor) return descriptor.value;
      value = Object.getPrototypeOf(value);
    }
  } catch {
    // A proxy's inspection traps must not interrupt the operation being traced.
  }
}

/** Restore our exact property only while nobody else has changed its ownership. */
export function replaceMethod<T extends object, K extends keyof T>(
  target: T,
  key: K,
  replacement: T[K],
) {
  const before = Object.getOwnPropertyDescriptor(target, key);
  if (typeof dataProperty(target, key) !== 'function' || (before && !before.writable))
    throw Error(`Method ${String(key)} is unavailable or locked`);
  const installed = before
    ? { ...before, value: replacement }
    : { value: replacement, writable: true, enumerable: false, configurable: true };
  Object.defineProperty(target, key, installed);
  return () => {
    const current = Object.getOwnPropertyDescriptor(target, key);
    if (
      current?.value !== replacement ||
      current.writable !== installed.writable ||
      current.enumerable !== installed.enumerable ||
      current.configurable !== installed.configurable
    )
      return;
    if (before) Object.defineProperty(target, key, before);
    else Reflect.deleteProperty(target, key);
  };
}
