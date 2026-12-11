import type abcjs from "abcjs";

/**
 * abcjs is ~250 KB and is only needed once notation must be rendered or
 * played — load it on first use instead of on first paint, keeping the
 * initial JS of pages that don't show notation yet (e.g. /trainer) small.
 *
 * abcjs ships as CommonJS: the dynamic-import namespace only reliably
 * exposes `default` (module.exports), which its ambient typings don't
 * declare — hence the cast.
 */
let abcjsModule: Promise<typeof abcjs> | null = null;

export function loadAbcjs(): Promise<typeof abcjs> {
  abcjsModule ??= (import("abcjs") as Promise<unknown>).then(
    (ns) => (ns as { default: typeof abcjs }).default,
    (error: unknown) => {
      // A rejected promise would otherwise be memoized forever — reset so
      // the next call retries (e.g. after a network blip).
      abcjsModule = null;
      throw error;
    },
  );
  return abcjsModule;
}
