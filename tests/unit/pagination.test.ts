import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  buildPageNumbers,
  normalizePageSize,
  paginateItems,
} from '../../src/utils/pagination';

describe('normalizePageSize', () => {
  it('returns default page size for empty, invalid, or non-positive values', () => {
    assert.equal(normalizePageSize(''), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize(null), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize('abc'), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize(0), DEFAULT_PAGE_SIZE);
    assert.equal(normalizePageSize(-5), DEFAULT_PAGE_SIZE);
  });

  it('parses valid numeric strings and clamps to MAX_PAGE_SIZE', () => {
    assert.equal(normalizePageSize('15'), 15);
    assert.equal(normalizePageSize(' 25 '), 25);
    assert.equal(normalizePageSize(12.8), 12);
    assert.equal(normalizePageSize(500), MAX_PAGE_SIZE);
  });
});

describe('paginateItems', () => {
  const sample = Array.from({ length: 105 }, (_, i) => `Q-${i + 1}`);

  it('defaults to 10 items on page 1 with accurate 1-based range bounds', () => {
    const res = paginateItems(sample, 1, 10);
    assert.equal(res.items.length, 10);
    assert.equal(res.items[0], 'Q-1');
    assert.equal(res.items[9], 'Q-10');
    assert.equal(res.totalItems, 105);
    assert.equal(res.totalPages, 11);
    assert.equal(res.startIndex, 1);
    assert.equal(res.endIndex, 10);
    assert.equal(res.hasPrev, false);
    assert.equal(res.hasNext, true);
  });

  it('clamps page numbers beyond totalPages and handles last partial page', () => {
    const res = paginateItems(sample, 99, 10);
    assert.equal(res.page, 11);
    assert.equal(res.items.length, 5);
    assert.equal(res.items[0], 'Q-101');
    assert.equal(res.startIndex, 101);
    assert.equal(res.endIndex, 105);
    assert.equal(res.hasPrev, true);
    assert.equal(res.hasNext, false);
  });

  it('handles custom page sizes and empty lists cleanly', () => {
    const custom = paginateItems(sample, 2, 25);
    assert.equal(custom.totalPages, 5);
    assert.equal(custom.startIndex, 26);
    assert.equal(custom.endIndex, 50);

    const empty = paginateItems([], 3, 10);
    assert.deepEqual(empty.items, []);
    assert.equal(empty.page, 1);
    assert.equal(empty.totalPages, 1);
    assert.equal(empty.startIndex, 0);
    assert.equal(empty.endIndex, 0);
  });
});

describe('buildPageNumbers', () => {
  it('returns all pages when totalPages fits within maxVisible', () => {
    assert.deepEqual(buildPageNumbers(1, 5, 7), [1, 2, 3, 4, 5]);
    assert.deepEqual(buildPageNumbers(4, 7, 7), [1, 2, 3, 4, 5, 6, 7]);
  });

  it('inserts ellipsis cleanly at start, middle, and end for large page counts', () => {
    assert.deepEqual(buildPageNumbers(1, 12, 7), [1, 2, 3, 4, 5, 'ellipsis', 12]);
    assert.deepEqual(buildPageNumbers(6, 12, 7), [1, 'ellipsis', 5, 6, 7, 'ellipsis', 12]);
    assert.deepEqual(buildPageNumbers(12, 12, 7), [1, 'ellipsis', 8, 9, 10, 11, 12]);
  });
});
