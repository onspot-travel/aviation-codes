// An index stores row offsets until a lookup replaces that entry with its decoded object.
export function catalog<T extends object, Fields extends unknown[]>(
  packed: string,
  rows: string,
  decode: (fields: Fields) => T
) {
  let entries: Record<string, number | T>;
  function index(): Record<string, number | T> {
    entries ??= JSON.parse(packed);
    return entries;
  }
  function get(code: string): T | undefined {
    const key = code.toUpperCase();
    const data = index();
    const entry = data[key];
    if (typeof entry !== "number") return entry;
    const line = rows.slice(entry, rows.indexOf("\n", entry));
    const record = decode(JSON.parse(line));
    data[key] = record;
    return record;
  }
  let keys: string[] | undefined;
  let order: string[] | undefined;
  function sourceKeys() {
    order ??= Object.keys(index());
    return order;
  }
  function sortedKeys() {
    keys ??= [...sourceKeys()].sort();
    return keys;
  }
  return {
    get,
    is: (code: string) => Object.hasOwn(index(), code.toUpperCase()),
    codes: () => [...sortedKeys()],
    sourceKeys,
    count: () => sortedKeys().length,
    // Preserve the source order for search, independent of the sorted public codes list.
    search(limit: number, matches: (row: T) => boolean): T[] {
      const results: T[] = [];
      for (const key of sourceKeys()) {
        if (results.length >= limit) break;
        const row = get(key);
        if (row && matches(row)) results.push(row);
      }
      return results;
    },
  };
}
