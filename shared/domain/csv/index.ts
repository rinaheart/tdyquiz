/**
 * RFC-4180 compliant CSV parser and text normalization utilities shared by
 * both the frontend (Demo Mode / chunking) and the Cloudflare Worker backend.
 *
 * Supports:
 * - UTF-8 BOM stripping (\uFEFF)
 * - Escaped double quotes ("") inside quoted fields
 * - Both literal "\n" escapes (1 physical line per record) and real embedded
 *   newlines (LF / CRLF) inside quoted fields
 */

export function normalizeEscapedNewlines(raw: string): string {
  if (!raw) {
    return '';
  }
  return raw
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n');
}

export function parseSemicolonTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const seen = new Set<string>();
    const tags: string[] = [];
    for (const item of raw) {
      const val = String(item ?? '').trim();
      if (val && !seen.has(val)) {
        seen.add(val);
        tags.push(val);
      }
    }
    return tags;
  }
  if (typeof raw !== 'string') {
    return [];
  }
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      tags.push(trimmed);
    }
  }
  return tags;
}

export function parseCsvMatrix(
  rawContent: string,
  options?: { maxColumns?: number; maxRows?: number },
): string[][] {
  const maxColumns = options?.maxColumns ?? 100;
  const maxRows = options?.maxRows ?? 2000;
  const content = rawContent.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const pushCell = (cell: string) => {
    if (currentRow.length >= maxColumns) {
      throw new Error(`Số cột CSV vượt quá giới hạn cho phép (${maxColumns} cột).`);
    }
    currentRow.push(cell);
  };

  const pushCompletedRow = () => {
    if (currentRow.some((cell) => cell.length > 0)) {
      if (rows.length >= maxRows) {
        throw new Error(`Số dòng CSV vượt quá giới hạn cho phép (${maxRows} dòng).`);
      }
      rows.push(currentRow);
    }
    currentRow = [];
    currentField = '';
  };

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];

    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === ',') {
      pushCell(currentField.trim());
      currentField = '';
      continue;
    }

    if (ch === '\r') {
      if (content[i + 1] === '\n') {
        i += 1;
      }
      pushCell(currentField.trim());
      pushCompletedRow();
      continue;
    }

    if (ch === '\n') {
      pushCell(currentField.trim());
      pushCompletedRow();
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    throw new Error('Lỗi cú pháp CSV: có dấu ngoặc kép (") chưa được đóng đúng.');
  }

  pushCell(currentField.trim());
  pushCompletedRow();

  return rows;
}

/**
 * Splits a CSV string into logical RFC-4180 record strings without breaking
 * embedded newlines inside quoted cells (never uses raw text.split('\n')).
 */
export function splitCsvLogicalLines(rawContent: string): string[] {
  const cleaned = rawContent.replace(/^\uFEFF/, '');
  const records: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '"') {
      if (inQuotes && cleaned[i + 1] === '"') {
        current += '""';
        i += 1;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && cleaned[i + 1] === '\n') {
        i += 1;
      }
      if (current.trim().length > 0) {
        records.push(current);
      }
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.trim().length > 0) {
    records.push(current);
  }
  return records;
}
