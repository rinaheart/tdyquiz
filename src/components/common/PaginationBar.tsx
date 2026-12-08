import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  MAX_PAGE_SIZE,
  MIN_PAGE_SIZE,
  PAGE_SIZE_PRESETS,
  buildPageNumbers,
  normalizePageSize,
} from '../../utils/pagination';

export interface PaginationToolbarProps {
  totalItems: number;
  startIndex: number;
  endIndex: number;
  page: number;
  totalPages: number;
  pageSize: number;
  onPageSizeChange: (nextSize: number) => void;
  itemLabel?: string;
}

export function PaginationToolbar({
  totalItems,
  startIndex,
  endIndex,
  page,
  totalPages,
  pageSize,
  onPageSizeChange,
  itemLabel = 'câu hỏi',
}: PaginationToolbarProps) {
  const [draftValue, setDraftValue] = useState<string>(String(pageSize));
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setDraftValue(String(pageSize));
  }, [pageSize]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const commitDraft = (raw: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const normalized = normalizePageSize(raw, pageSize);
    setDraftValue(String(normalized));
    if (normalized !== pageSize) {
      onPageSizeChange(normalized);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraftValue(raw);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const trimmed = raw.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= MIN_PAGE_SIZE) {
      debounceTimerRef.current = setTimeout(() => {
        const clamped = normalizePageSize(trimmed, pageSize);
        setDraftValue(String(clamped));
        if (clamped !== pageSize) {
          onPageSizeChange(clamped);
        }
      }, 450);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitDraft(draftValue);
  };

  const handleSelectPreset = (preset: number) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setDraftValue(String(preset));
    if (preset !== pageSize) {
      onPageSizeChange(preset);
    }
  };

  return (
    <div
      data-testid="pagination-toolbar"
      className="flex flex-col gap-3 rounded-lg border border-[#BEC9C6]/65 bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
    >
      <p
        data-testid="pagination-summary"
        className="text-xs leading-relaxed text-[#3F4947] tabular-nums sm:text-sm"
      >
        Hiển thị{' '}
        <span className="font-semibold text-[#191C1C]">
          {startIndex}–{endIndex}
        </span>{' '}
        trong tổng số{' '}
        <span className="font-semibold text-[#191C1C]">{totalItems}</span>{' '}
        {itemLabel}
        {totalPages > 1 ? (
          <>
            <span aria-hidden="true"> · </span>
            <span className="font-medium text-[#00443E]">
              Trang {page}/{totalPages}
            </span>
          </>
        ) : null}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end">
        <div
          className="inline-flex items-center gap-1 rounded-md bg-[#F2F4F2] p-1"
          role="group"
          aria-label="Chọn nhanh số câu mỗi trang"
        >
          {PAGE_SIZE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleSelectPreset(preset)}
              aria-pressed={pageSize === preset}
              className={`min-h-[38px] min-w-[40px] rounded px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-100 whitespace-nowrap ${
                pageSize === preset
                  ? 'bg-[#00443E] text-white shadow-xs'
                  : 'text-[#3F4947] hover:text-[#191C1C]'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleFormSubmit}
          className="flex items-center gap-2"
        >
          <label
            htmlFor="qb-page-size-input"
            className="text-xs font-medium text-[#3F4947] whitespace-nowrap"
          >
            Số câu / trang
          </label>
          <input
            id="qb-page-size-input"
            data-testid="page-size-input"
            type="number"
            inputMode="numeric"
            min={MIN_PAGE_SIZE}
            max={MAX_PAGE_SIZE}
            value={draftValue}
            onChange={handleInputChange}
            onBlur={() => commitDraft(draftValue)}
            aria-label="Số câu hỏi mỗi trang"
            className="min-h-[42px] w-[68px] [appearance:textfield] rounded-md border border-[#BEC9C6]/80 bg-[#F8FAF8] px-3 text-center font-mono text-base font-semibold tabular-nums text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/25 sm:min-h-[40px] sm:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
        </form>
      </div>
    </div>
  );
}

export interface PaginationControlsProps {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}

export function PaginationControls({
  page,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  onPageChange,
  itemLabel = 'câu hỏi',
}: PaginationControlsProps) {
  if (totalPages <= 1) {
    return null;
  }

  const pageTokens = buildPageNumbers(page, totalPages, 7);
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav
      aria-label="Phân trang danh sách câu hỏi"
      data-testid="pagination-controls"
      className="scroll-mb-24 rounded-lg border border-[#BEC9C6]/65 bg-white px-4 py-3.5 sm:px-5"
    >
      {/* Mobile-first compact thumb-friendly pager */}
      <div className="flex items-center justify-between gap-2 sm:hidden">
        <button
          type="button"
          disabled={!hasPrev}
          onClick={() => onPageChange(page - 1)}
          aria-label="Trang trước"
          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md border border-[#BEC9C6]/80 bg-white px-4 text-xs font-semibold text-[#191C1C] transition-colors duration-100 active:bg-[#F2F4F2] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
        >
          <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Trước</span>
        </button>

        <div className="relative min-w-0 flex-1 max-w-[168px]">
          <label htmlFor="qb-mobile-page-select" className="sr-only">
            Chuyển nhanh đến trang
          </label>
          <select
            id="qb-mobile-page-select"
            data-testid="mobile-page-select"
            value={page}
            onChange={(e) => onPageChange(Number(e.target.value))}
            className="min-h-[44px] w-full appearance-none rounded-md border border-[#BEC9C6]/80 bg-[#F8FAF8] pl-4 pr-9 text-center text-sm font-semibold tabular-nums text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/25"
          >
            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
              (pageNum) => (
                <option key={pageNum} value={pageNum}>
                  Trang {pageNum} / {totalPages}
                </option>
              ),
            )}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
            aria-hidden="true"
          />
        </div>

        <button
          type="button"
          disabled={!hasNext}
          onClick={() => onPageChange(page + 1)}
          aria-label="Trang sau"
          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors duration-100 active:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
        >
          <span>Sau</span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* Desktop full numbered pager */}
      <div className="hidden items-center justify-between gap-4 sm:flex">
        <p className="text-xs text-[#3F4947] tabular-nums">
          Hiển thị{' '}
          <span className="font-semibold text-[#191C1C]">
            {startIndex}–{endIndex}
          </span>{' '}
          / <span className="font-semibold text-[#191C1C]">{totalItems}</span>{' '}
          {itemLabel}
        </p>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => onPageChange(page - 1)}
            aria-label="Trang trước"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-[#BEC9C6]/80 bg-white px-3.5 text-xs font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Trang trước</span>
          </button>

          <div className="flex items-center gap-1">
            {pageTokens.map((token, idx) =>
              token === 'ellipsis' ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="inline-flex h-10 w-8 items-center justify-center text-xs font-semibold text-[#3F4947]"
                  aria-hidden="true"
                >
                  …
                </span>
              ) : (
                <button
                  key={token}
                  type="button"
                  onClick={() => onPageChange(token)}
                  aria-label={`Trang ${token}`}
                  aria-current={token === page ? 'page' : undefined}
                  className={`inline-flex h-10 min-w-[40px] items-center justify-center rounded-md px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors duration-100 ${
                    token === page
                      ? 'bg-[#00443E] text-white shadow-xs'
                      : 'text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                  }`}
                >
                  {token}
                </button>
              ),
            )}
          </div>

          <button
            type="button"
            disabled={!hasNext}
            onClick={() => onPageChange(page + 1)}
            aria-label="Trang sau"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-[#BEC9C6]/80 bg-white px-3.5 text-xs font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            <span>Trang sau</span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  );
}
