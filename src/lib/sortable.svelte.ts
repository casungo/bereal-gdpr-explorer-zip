export type SortDirection = "ascending" | "descending";

interface SortConfig<T> {
  key: keyof T;
  direction: SortDirection;
}

function compareValues(a: unknown, b: unknown): number {
  if (typeof a === "string" && typeof b === "string") {
    const first = a.toLowerCase();
    const second = b.toLowerCase();
    return first < second ? -1 : first > second ? 1 : 0;
  }
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (a instanceof Date && b instanceof Date) {
    return compareValues(a.getTime(), b.getTime());
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return Number(a) - Number(b);
  }
  return 0;
}

export function createSortableData<T extends object>(
  items: T[] | (() => T[]),
  initialConfig: SortConfig<T> | null = null,
) {
  let sortConfig = $state<SortConfig<T> | null>(initialConfig);

  const sortedItems = $derived.by(() => {
    const currentItems = typeof items === "function" ? items() : items;
    const sortableItems = [...currentItems];
    const config = sortConfig;
    if (config !== null) {
      sortableItems.sort((a, b) => {
        const aValue = a[config.key];
        const bValue = b[config.key];

        if (aValue == null) return bValue == null ? 0 : 1;
        if (bValue == null) return -1;

        const order = compareValues(aValue, bValue);
        return config.direction === "ascending" ? order : -order;
      });
    }
    return sortableItems;
  });

  function requestSort(key: keyof T) {
    let direction: SortDirection = "ascending";
    const currentConfig = sortConfig;
    if (
      currentConfig &&
      currentConfig.key === key &&
      currentConfig.direction === "ascending"
    ) {
      direction = "descending";
    }
    sortConfig = { key, direction };
  }

  return {
    get sortedItems() {
      return sortedItems;
    },
    getSortDirection(key: keyof T) {
      return sortConfig?.key === key ? sortConfig.direction : undefined;
    },
    requestSort,
  };
}
