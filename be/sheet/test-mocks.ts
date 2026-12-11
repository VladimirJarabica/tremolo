/**
 * Test-only mock for `@/be/db` (the Kysely client) — lets BE functions be
 * tested without a database. Only import this from `*.test.ts` files.
 *
 * `createMockDb(state)` returns a chainable stand-in: every builder method
 * (`select`, `where`, `set`, …) records a call into `state.calls` and returns
 * itself; the terminal `execute`/`executeTakeFirst` resolves to the value
 * configured under `state.results["<scope>:<op>:<table>"]` (`scope` is `db`
 * or `trx` — call-sites inside `db.transaction()` use `trx`). `transaction()`
 * passes a `trx` root to the callback; a nested `trx.transaction()` models a
 * savepoint (also a `trx` root, so it shares result keys).
 *
 * A configured value may also be `queue([...])`: terminal calls consume the
 * values in order (an `Error` in the queue makes that call reject) — for
 * testing retry logic. A plain `Error` value always rejects.
 *
 * This verifies orchestration (what is queried/updated, in which order, with
 * which arguments) — not the SQL itself.
 */

export interface MockDbCall {
  scope: "db" | "trx";
  op: "selectFrom" | "deleteFrom" | "updateTable";
  table: string;
  method: string;
  args: unknown[];
}

export interface MockDbState {
  results: Record<string, unknown>;
  calls: MockDbCall[];
}

/** Sequential per-key terminal results: `queue([err, value])`. */
export const queue = (values: unknown[]): { __mockQueue: unknown[] } => ({
  __mockQueue: values,
});

const isQueue = (value: unknown): value is { __mockQueue: unknown[] } =>
  typeof value === "object" &&
  value !== null &&
  "__mockQueue" in value;

const BUILDER_METHODS = [
  "select",
  "selectNoFrom",
  "innerJoin",
  "leftJoin",
  "where",
  "whereRef",
  "returning",
  "set",
  "orderBy",
  "limit",
  "offset",
] as const;

type Chain = Record<string, unknown> & {
  execute: () => Promise<unknown>;
  executeTakeFirst: () => Promise<unknown>;
};

function makeChain(
  state: MockDbState,
  scope: "db" | "trx",
  op: MockDbCall["op"],
  table: string,
): Chain {
  const chain: Record<string, unknown> = {};

  const record = (method: string, args: unknown[]): void => {
    state.calls.push({ scope, op, table, method, args });
  };

  for (const method of BUILDER_METHODS) {
    chain[method] = (...args: unknown[]): Chain => {
      record(method, args);
      return chain as Chain;
    };
  }

  const resolve = (terminal: string): Promise<unknown> => {
    record(terminal, []);
    const raw = state.results[`${scope}:${op}:${table}`];
    let value: unknown = raw;
    if (isQueue(raw)) {
      value = raw.__mockQueue.length > 0 ? raw.__mockQueue.shift() : undefined;
    }
    if (value instanceof Error) {
      return Promise.reject(value);
    }
    return Promise.resolve(value);
  };

  chain.execute = () => resolve("execute");
  chain.executeTakeFirst = () => resolve("executeTakeFirst");

  return chain as Chain;
}

export function createMockDb(state: MockDbState) {
  const rootFor = (scope: "db" | "trx") => ({
    selectFrom: (table: string) => makeChain(state, scope, "selectFrom", table),
    deleteFrom: (table: string) => makeChain(state, scope, "deleteFrom", table),
    updateTable: (table: string) => makeChain(state, scope, "updateTable", table),
    // Nested transaction (savepoint): shares the `trx` result keys.
    transaction: () => ({
      execute: <T>(fn: (trx: unknown) => Promise<T>): Promise<T> =>
        fn(rootFor("trx")),
    }),
  });

  return rootFor("db");
}
