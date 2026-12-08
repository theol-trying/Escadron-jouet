/**
 * Follows a list of items from one server update to the next (by id) and tells which ones just
 * appeared and which just went away, with their last known state: a special item that hit
 * something or ran out, a pickup someone took. No protocol change needed for the effects.
 */
export class ItemTracker<K, T> {
  private known = new Map<K, T>();
  private lastList: readonly T[] | null = null;

  constructor(private readonly idOf: (item: T) => K) {}

  /**
   * Call with the current list. Nothing happens when it is the same list as last time (no new
   * server update); otherwise returns the items that appeared and those that are gone.
   */
  public update(list: readonly T[]): { added: T[]; removed: T[] } {
    if (list === this.lastList) return { added: [], removed: [] };
    this.lastList = list;
    const next = new Map<K, T>();
    const added: T[] = [];
    for (const item of list) {
      const id = this.idOf(item);
      if (!this.known.has(id)) added.push(item);
      next.set(id, item);
    }
    const removed: T[] = [];
    for (const [id, item] of this.known) if (!next.has(id)) removed.push(item);
    this.known = next;
    return { added, removed };
  }

  /** Forget everything (new match, leaving): nothing will count as removed. */
  public reset(): void {
    this.known.clear();
    this.lastList = null;
  }

  public has(id: K): boolean {
    return this.known.has(id);
  }
}
