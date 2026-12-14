// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ActionCallback<TArgs extends any[] = any[]> = (...args: TArgs) => void | Promise<void>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FilterCallback<T = any, TArgs extends any[] = any[]> = (
  value: T,
  ...args: TArgs
) => T | Promise<T>;

interface HookEntry<T> {
  id: string;
  callback: T;
  priority: number;
}

/**
 * WordPress-compatible HookRegistry supporting prioritized async Actions and Filters.
 */
export class HookRegistry {
  private actions = new Map<string, HookEntry<ActionCallback>[]>();
  private filters = new Map<string, HookEntry<FilterCallback>[]>();

  addAction<TArgs extends unknown[]>(
    hook: string,
    callback: ActionCallback<TArgs>,
    priority = 10,
    id = crypto.randomUUID(),
  ): () => void {
    const list = this.actions.get(hook) ?? [];
    list.push({ id, callback: callback as ActionCallback, priority });
    list.sort((a, b) => a.priority - b.priority);
    this.actions.set(hook, list);
    return () => this.removeAction(hook, id);
  }

  removeAction(hook: string, id: string): void {
    const list = this.actions.get(hook);
    if (!list) return;
    this.actions.set(
      hook,
      list.filter((entry) => entry.id !== id),
    );
  }

  hasAction(hook: string): boolean {
    return (this.actions.get(hook)?.length ?? 0) > 0;
  }

  async doAction<TArgs extends unknown[]>(hook: string, ...args: TArgs): Promise<void> {
    const list = this.actions.get(hook);
    if (!list || list.length === 0) return;
    for (const entry of [...list]) {
      await entry.callback(...args);
    }
  }

  addFilter<T, TArgs extends unknown[]>(
    hook: string,
    callback: FilterCallback<T, TArgs>,
    priority = 10,
    id = crypto.randomUUID(),
  ): () => void {
    const list = this.filters.get(hook) ?? [];
    list.push({ id, callback: callback as FilterCallback, priority });
    list.sort((a, b) => a.priority - b.priority);
    this.filters.set(hook, list);
    return () => this.removeFilter(hook, id);
  }

  removeFilter(hook: string, id: string): void {
    const list = this.filters.get(hook);
    if (!list) return;
    this.filters.set(
      hook,
      list.filter((entry) => entry.id !== id),
    );
  }

  hasFilter(hook: string): boolean {
    return (this.filters.get(hook)?.length ?? 0) > 0;
  }

  async applyFilters<T, TArgs extends unknown[]>(
    hook: string,
    initialValue: T,
    ...args: TArgs
  ): Promise<T> {
    const list = this.filters.get(hook);
    if (!list || list.length === 0) return initialValue;
    let value = initialValue;
    for (const entry of [...list]) {
      value = (await entry.callback(value, ...args)) as T;
    }
    return value;
  }
}

export function createHookRegistry(): HookRegistry {
  return new HookRegistry();
}

export const hooks = createHookRegistry();
