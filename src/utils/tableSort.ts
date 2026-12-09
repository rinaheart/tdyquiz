export type SortDirection = 'asc' | 'desc';

export type SortablePrimitive = string | number | null | undefined;

export interface SortTableOptions<T, K extends string = string> {
  sortBy: K;
  sortDir: SortDirection;
  getValue: (row: T, sortBy: K) => SortablePrimitive;
}

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}|$)/;

function isMissingSortValue(
  value: SortablePrimitive,
): value is null | undefined {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'number' && Number.isNaN(value))
  );
}

function compareNonMissingValues(
  a: string | number,
  b: string | number,
): number {
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  const strA = String(a);
  const strB = String(b);

  if (ISO_DATE_PREFIX_RE.test(strA) && ISO_DATE_PREFIX_RE.test(strB)) {
    const timeA = Date.parse(strA);
    const timeB = Date.parse(strB);
    if (Number.isFinite(timeA) && Number.isFinite(timeB)) {
      return timeA - timeB;
    }
  }

  return strA.localeCompare(strB, 'vi', { sensitivity: 'base' });
}

/**
 * Sắp xếp mảng dữ liệu bảng bất biến (immutable).
 * Giá trị `null`, `undefined`, hoặc `NaN` luôn được đẩy xuống cuối danh sách
 * ở cả hai chiều `asc` và `desc` (không ép `null` thành `0`).
 */
export function sortTableRows<T, K extends string = string>(
  rows: readonly T[],
  options: SortTableOptions<T, K>,
): T[] {
  const { sortBy, sortDir, getValue } = options;

  return [...rows].sort((rowA, rowB) => {
    const valA = getValue(rowA, sortBy);
    const valB = getValue(rowB, sortBy);

    const missingA = isMissingSortValue(valA);
    const missingB = isMissingSortValue(valB);

    if (missingA && missingB) return 0;
    if (missingA) return 1;
    if (missingB) return -1;

    const cmp = compareNonMissingValues(valA, valB);
    return sortDir === 'asc' ? cmp : -cmp;
  });
}

/**
 * Tính trạng thái sắp xếp tiếp theo khi người dùng bấm vào tiêu đề cột.
 * - Bấm lại cột đang active: đảo chiều `asc` <-> `desc`.
 * - Bấm cột mới: áp dụng `defaultDir` ('asc' cho cột chữ/mã, 'desc' cho cột số liệu/tỷ lệ/thời gian).
 */
export function getNextSortState<K extends string>(
  currentBy: K,
  currentDir: SortDirection,
  targetBy: K,
  defaultDir: SortDirection = 'asc',
): { sortBy: K; sortDir: SortDirection } {
  if (currentBy === targetBy) {
    return {
      sortBy: targetBy,
      sortDir: currentDir === 'asc' ? 'desc' : 'asc',
    };
  }
  return {
    sortBy: targetBy,
    sortDir: defaultDir,
  };
}
