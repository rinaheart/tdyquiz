import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sortTableRows, getNextSortState } from '../../src/utils/tableSort';

interface SampleRow {
  id: string;
  name: string;
  rate: number | null | undefined;
  lastAt: string | null;
}

describe('tableSort utilities', () => {
  describe('sortTableRows', () => {
    it('pushes null, undefined, and NaN values to the end in both asc and desc without coercing null to 0', () => {
      const rows: SampleRow[] = [
        { id: '1', name: 'A', rate: null, lastAt: null },
        { id: '2', name: 'B', rate: 0, lastAt: null },
        { id: '3', name: 'C', rate: 85.5, lastAt: null },
        { id: '4', name: 'D', rate: undefined, lastAt: null },
        { id: '5', name: 'E', rate: Number.NaN, lastAt: null },
        { id: '6', name: 'F', rate: 40, lastAt: null },
      ];

      const asc = sortTableRows(rows, {
        sortBy: 'rate',
        sortDir: 'asc',
        getValue: (r) => r.rate,
      });
      assert.deepEqual(
        asc.map((r) => r.id),
        ['2', '6', '3', '1', '4', '5'],
      );

      const desc = sortTableRows(rows, {
        sortBy: 'rate',
        sortDir: 'desc',
        getValue: (r) => r.rate,
      });
      assert.deepEqual(
        desc.map((r) => r.id),
        ['3', '6', '2', '1', '4', '5'],
      );
    });

    it('sorts Vietnamese strings with diacritics using localeCompare(vi)', () => {
      const rows = [
        { name: 'Đặng Văn B' },
        { name: 'An Nguyễn' },
        { name: 'Ẩn Trần' },
        { name: 'Bình Lê' },
        { name: 'Châu Phạm' },
      ];

      const asc = sortTableRows(rows, {
        sortBy: 'name',
        sortDir: 'asc',
        getValue: (r) => r.name,
      });
      assert.equal(asc[0].name, 'An Nguyễn');
      assert.equal(asc[1].name, 'Ẩn Trần');
      assert.equal(asc[2].name, 'Bình Lê');
      assert.equal(asc[3].name, 'Châu Phạm');
      assert.equal(asc[4].name, 'Đặng Văn B');

      const desc = sortTableRows(rows, {
        sortBy: 'name',
        sortDir: 'desc',
        getValue: (r) => r.name,
      });
      assert.equal(desc[0].name, 'Đặng Văn B');
      assert.equal(desc[4].name, 'An Nguyễn');
    });

    it('sorts ISO date strings accurately and keeps null dates at the bottom', () => {
      const rows = [
        { id: '1', lastAt: '2026-03-10T08:00:00.000Z' },
        { id: '2', lastAt: null },
        { id: '3', lastAt: '2026-03-15T14:30:00.000Z' },
        { id: '4', lastAt: '2026-03-01T00:00:00.000Z' },
      ];

      const desc = sortTableRows(rows, {
        sortBy: 'lastAt',
        sortDir: 'desc',
        getValue: (r) => r.lastAt,
      });
      assert.deepEqual(
        desc.map((r) => r.id),
        ['3', '1', '4', '2'],
      );

      const asc = sortTableRows(rows, {
        sortBy: 'lastAt',
        sortDir: 'asc',
        getValue: (r) => r.lastAt,
      });
      assert.deepEqual(
        asc.map((r) => r.id),
        ['4', '1', '3', '2'],
      );
    });
  });

  describe('getNextSortState', () => {
    it('toggles direction between asc and desc when clicking the currently active column', () => {
      assert.deepEqual(getNextSortState('correct_rate', 'desc', 'correct_rate', 'desc'), {
        sortBy: 'correct_rate',
        sortDir: 'asc',
      });
      assert.deepEqual(getNextSortState('student_code', 'asc', 'student_code', 'asc'), {
        sortBy: 'student_code',
        sortDir: 'desc',
      });
    });

    it('uses defaultDir (asc for text/code, desc for numeric/rate/date) when switching to a new column', () => {
      assert.deepEqual(getNextSortState('correct_rate', 'asc', 'full_name', 'asc'), {
        sortBy: 'full_name',
        sortDir: 'asc',
      });
      assert.deepEqual(getNextSortState('full_name', 'asc', 'correct_rate', 'desc'), {
        sortBy: 'correct_rate',
        sortDir: 'desc',
      });
      assert.deepEqual(getNextSortState('full_name', 'asc', 'attempts', 'desc'), {
        sortBy: 'attempts',
        sortDir: 'desc',
      });
    });
  });
});
