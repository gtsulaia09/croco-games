/** Combinatorics shared by engines (hand evaluation, lead and answer options). Deterministic order. */

/** Every k-element subset of `items`, in lexicographic index order. */
export function* combinations<T>(items: readonly T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) {
    yield acc.slice();
    return;
  }
  for (let i = start; i <= items.length - (k - acc.length); i++) {
    acc.push(items[i]!);
    yield* combinations(items, k, i + 1, acc);
    acc.pop();
  }
}

/** `combinations` collected into an array. */
export function combos<T>(items: readonly T[], k: number): T[][] {
  return [...combinations(items, k)];
}
