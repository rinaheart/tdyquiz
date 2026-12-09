import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react';
import { useId } from 'react';
import type { SortDirection } from '../../utils/tableSort';

export interface SortableTableHeaderProps<K extends string = string> {
  label: string;
  sortKey: K;
  activeSortKey: K;
  sortDir: SortDirection;
  defaultDir?: SortDirection;
  align?: 'left' | 'right';
  className?: string;
  onSort: (targetKey: K, defaultDir: SortDirection) => void;
  'data-testid'?: string;
}

export function SortableTableHeader<K extends string = string>({
  label,
  sortKey,
  activeSortKey,
  sortDir,
  defaultDir = 'desc',
  align = 'left',
  className = '',
  onSort,
  'data-testid': testId,
}: SortableTableHeaderProps<K>) {
  const isActive = activeSortKey === sortKey;
  const ariaSortValue = isActive
    ? sortDir === 'asc'
      ? 'ascending'
      : 'descending'
    : 'none';

  return (
    <th
      scope="col"
      aria-sort={ariaSortValue}
      className={`py-2 ${align === 'right' ? 'text-right' : 'text-left'} ${className}`.trim()}
    >
      <button
        type="button"
        data-testid={testId}
        onClick={() => onSort(sortKey, defaultDir)}
        className={`inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#00443E] ${
          align === 'right' ? 'justify-end text-right' : 'justify-start text-left'
        } ${
          isActive
            ? 'border-[#00443E]/25 bg-[#CAE5E0] font-semibold text-[#00443E]'
            : 'border-transparent bg-transparent font-medium text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          sortDir === 'asc' ? (
            <ChevronUp
              className="h-3.5 w-3.5 shrink-0 stroke-[2.25] text-[#00443E]"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="h-3.5 w-3.5 shrink-0 stroke-[2.25] text-[#00443E]"
              aria-hidden="true"
            />
          )
        ) : (
          <ChevronsUpDown
            className="h-3.5 w-3.5 shrink-0 text-[#6F7977]/70"
            aria-hidden="true"
          />
        )}
      </button>
    </th>
  );
}

export interface MobileSortOption<K extends string = string> {
  value: K;
  label: string;
  defaultDir?: SortDirection;
}

export interface MobileSortBarProps<K extends string = string> {
  options: ReadonlyArray<MobileSortOption<K>>;
  sortBy: K;
  sortDir: SortDirection;
  onSortChange: (nextSortBy: K, nextSortDir: SortDirection) => void;
  className?: string;
}

export function MobileSortBar<K extends string = string>({
  options,
  sortBy,
  sortDir,
  onSortChange,
  className = '',
}: MobileSortBarProps<K>) {
  const selectId = useId();

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] px-2.5 py-1.5 md:hidden ${className}`.trim()}
    >
      <label
        htmlFor={selectId}
        className="shrink-0 text-xs font-semibold text-[#3F4947]"
      >
        Sắp xếp:
      </label>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <select
          id={selectId}
          value={sortBy}
          onChange={(e) => {
            const nextKey = e.target.value as K;
            const matched = options.find((opt) => opt.value === nextKey);
            onSortChange(nextKey, matched?.defaultDir ?? 'desc');
          }}
          className="min-h-[40px] min-w-0 flex-1 truncate rounded-lg border border-[#BEC9C6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#191C1C] focus:border-[#00443E] focus:outline-none"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label="Đảo chiều sắp xếp"
          title={
            sortDir === 'asc'
              ? 'Đang sắp xếp tăng dần (Chạm để đổi sang giảm dần)'
              : 'Đang sắp xếp giảm dần (Chạm để đổi sang tăng dần)'
          }
          onClick={() =>
            onSortChange(sortBy, sortDir === 'asc' ? 'desc' : 'asc')
          }
          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-[#00443E]/25 bg-[#CAE5E0] text-[#00443E] transition-colors hover:bg-[#CAE5E0]/80 focus-visible:outline-2 focus-visible:outline-[#00443E]"
        >
          {sortDir === 'asc' ? (
            <ChevronUp
              className="h-4 w-4 shrink-0 stroke-[2.25] text-[#00443E]"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="h-4 w-4 shrink-0 stroke-[2.25] text-[#00443E]"
              aria-hidden="true"
            />
          )}
        </button>
      </div>
    </div>
  );
}
