export const DEFAULT_PAGE_SIZE = 10;
export const MIN_PAGE_SIZE = 1;
export const MAX_PAGE_SIZE = 100;
export const PAGE_SIZE_PRESETS = [10, 20, 50] as const;

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export type PageToken = number | 'ellipsis';

/**
 * Parses and clamps a user-provided page size into [MIN_PAGE_SIZE, MAX_PAGE_SIZE].
 */
export function normalizePageSize(
  raw: unknown,
  fallback: number = DEFAULT_PAGE_SIZE,
): number {
  const safeFallback = Math.min(
    MAX_PAGE_SIZE,
    Math.max(MIN_PAGE_SIZE, Math.round(fallback)),
  );
  if (raw === null || raw === undefined || raw === '') {
    return safeFallback;
  }
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed) || parsed < MIN_PAGE_SIZE) {
    return safeFallback;
  }
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, Math.floor(parsed)));
}

/**
 * Slices a list into the requested 1-based page, clamping out-of-range page numbers safely.
 */
export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  requestedPageSize: number,
): PaginatedResult<T> {
  const pageSize = normalizePageSize(requestedPageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Number.isFinite(requestedPage)
    ? Math.min(totalPages, Math.max(1, Math.floor(requestedPage)))
    : 1;

  if (totalItems === 0) {
    return {
      items: [],
      page: 1,
      pageSize,
      totalItems: 0,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
      hasPrev: false,
      hasNext: false,
    };
  }

  const zeroStart = (safePage - 1) * pageSize;
  const zeroEnd = Math.min(totalItems, zeroStart + pageSize);

  return {
    items: items.slice(zeroStart, zeroEnd),
    page: safePage,
    pageSize,
    totalItems,
    totalPages,
    startIndex: zeroStart + 1,
    endIndex: zeroEnd,
    hasPrev: safePage > 1,
    hasNext: safePage < totalPages,
  };
}

/**
 * Builds a compact pagination token sequence (e.g. [1, 'ellipsis', 4, 5, 6, 'ellipsis', 12])
 * so large question banks remain easy to navigate without overflowing horizontally.
 */
export function buildPageNumbers(
  currentPage: number,
  totalPages: number,
  maxVisible: number = 7,
): PageToken[] {
  if (totalPages <= 1) return [1];
  const safeCurrent = Math.min(totalPages, Math.max(1, Math.floor(currentPage)));
  const limit = Math.max(5, Math.floor(maxVisible));

  if (totalPages <= limit) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const tokens: PageToken[] = [1];
  const innerSlots = limit - 2;
  let start = Math.max(2, safeCurrent - Math.floor((innerSlots - 2) / 2));
  let end = Math.min(totalPages - 1, start + innerSlots - 3);

  // Near the start: show 1 2 3 4 5 ... N
  if (safeCurrent <= Math.ceil(innerSlots / 2) + 1) {
    start = 2;
    end = Math.min(totalPages - 1, limit - 2);
  }
  // Near the end: show 1 ... N-4 N-3 N-2 N-1 N
  else if (safeCurrent >= totalPages - Math.ceil(innerSlots / 2)) {
    end = totalPages - 1;
    start = Math.max(2, totalPages - (limit - 3));
  }

  if (start > 2) {
    tokens.push('ellipsis');
  }
  for (let p = start; p <= end; p += 1) {
    tokens.push(p);
  }
  if (end < totalPages - 1) {
    tokens.push('ellipsis');
  }

  tokens.push(totalPages);
  return tokens;
}
