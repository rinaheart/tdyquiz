export interface ParsedCourseLesson {
  lessonCode: string;
  lessonName: string;
  sortOrder: number;
  lineNumber: number;
}

export interface LessonLineParseError {
  lineNumber: number;
  line: string;
  message: string;
}

export interface LessonParseResult {
  lessons: ParsedCourseLesson[];
  errors: LessonLineParseError[];
}

const LESSON_LINE_RE = /^(B\d{2})\s*[-–—:]\s*(.+)$/i;

/**
 * Parses multi-line lesson definitions in `B01 - Tên bài học` format.
 * Ignores blank lines, normalizes Bxx uppercase, detects syntax errors and duplicate codes per course.
 */
export function validateAndParseLessonLines(rawText: string): LessonParseResult {
  const lines = (rawText ?? '').split(/\r?\n/);
  const lessons: ParsedCourseLesson[] = [];
  const errors: LessonLineParseError[] = [];
  const seenCodes = new Set<string>();

  lines.forEach((rawLine, idx) => {
    const lineNumber = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    const match = LESSON_LINE_RE.exec(trimmed);
    if (!match) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: sai cú pháp "${trimmed}". Đúng chuẩn là "Bxx - Tên bài học" (ví dụ: "B01 - Đại cương Dịch tễ học").`,
      });
      return;
    }

    const lessonCode = match[1].toUpperCase();
    const lessonName = match[2].trim();

    if (!lessonName || lessonName.length > 200) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: tên bài học cho mã ${lessonCode} phải từ 1 đến 200 ký tự.`,
      });
      return;
    }

    if (seenCodes.has(lessonCode)) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: trùng mã bài học "${lessonCode}" trong cùng Học phần.`,
      });
      return;
    }

    seenCodes.add(lessonCode);
    lessons.push({
      lessonCode,
      lessonName,
      sortOrder: lessons.length + 1,
      lineNumber,
    });
  });

  return { lessons, errors };
}

export interface SplitVietnameseName {
  /** Họ và chữ lót (e.g. "Nguyễn Văn", "Nguyễn Thị Kim", or "" for 1-word name) */
  lastName: string;
  /** Tên (e.g. "An", "Ân", "Chương") */
  firstName: string;
  /** Họ và tên đầy đủ chuẩn (e.g. "Nguyễn Văn An", "Nguyễn Thị Kim Ân") */
  fullName: string;
}

/**
 * Splits a Vietnamese full name ("Nguyễn Văn An") or comma-separated ("Nguyễn Văn, An")
 * into unified { lastName, firstName, fullName } for consistent database storage.
 */
export function splitVietnameseFullName(raw: string): SplitVietnameseName {
  const cleaned = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { lastName: '', firstName: '', fullName: '' };
  }

  const commaIdx = cleaned.lastIndexOf(',');
  if (commaIdx > 0 && commaIdx < cleaned.length - 1) {
    const left = cleaned.slice(0, commaIdx).trim().replace(/\s+/g, ' ');
    const right = cleaned.slice(commaIdx + 1).trim().replace(/\s+/g, ' ');
    if (left && right) {
      return {
        lastName: left,
        firstName: right,
        fullName: `${left} ${right}`,
      };
    }
  }

  const normalized = cleaned.replace(/,/g, ' ').trim().replace(/\s+/g, ' ');
  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) {
    return { lastName: '', firstName: '', fullName: '' };
  }
  if (tokens.length === 1) {
    return { lastName: '', firstName: tokens[0], fullName: tokens[0] };
  }

  const firstName = tokens[tokens.length - 1];
  const lastName = tokens.slice(0, -1).join(' ');
  return {
    lastName,
    firstName,
    fullName: `${lastName} ${firstName}`,
  };
}

/**
 * Combines separate Họ (+ chữ lót) and Tên (e.g. exported from UMS) into unified name parts.
 */
export function combineVietnameseName(
  lastNameRaw: string,
  firstNameRaw: string,
): SplitVietnameseName {
  const lastName = (lastNameRaw ?? '').trim().replace(/\s+/g, ' ');
  const firstName = (firstNameRaw ?? '').trim().replace(/\s+/g, ' ');
  if (lastName && firstName) {
    return {
      lastName,
      firstName,
      fullName: `${lastName} ${firstName}`,
    };
  }
  return splitVietnameseFullName(lastName || firstName);
}

/**
 * Resolves unified name parts from stored DB/input fields, falling back to splitting fullName.
 */
export function resolveVietnameseNameParts(input: {
  fullName?: string | null;
  lastName?: string | null;
  firstName?: string | null;
}): SplitVietnameseName {
  const lastName = (input.lastName ?? '').trim().replace(/\s+/g, ' ');
  const firstName = (input.firstName ?? '').trim().replace(/\s+/g, ' ');
  if (firstName) {
    return {
      lastName,
      firstName,
      fullName: lastName ? `${lastName} ${firstName}` : firstName,
    };
  }
  return splitVietnameseFullName(input.fullName ?? lastName);
}

/**
 * Heuristic check for student codes (e.g. 241010001, DD25001, SV-001) vs Vietnamese names.
 */
function looksLikeStudentCode(raw: string): boolean {
  const v = (raw ?? '').trim();
  if (v.length < 3 || v.length > 32) return false;
  if (/\s/.test(v)) return false;
  return /^[A-Za-z0-9._-]+$/.test(v) && /\d/.test(v);
}

function stripVietnameseHeaderKey(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function detectUnquotedDelimiter(line: string): ',' | ';' | '\t' {
  let inQuotes = false;
  let hasTab = false;
  let hasSemicolon = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '\t') hasTab = true;
      if (ch === ';') hasSemicolon = true;
    }
  }
  if (hasTab) return '\t';
  if (hasSemicolon) return ';';
  return ',';
}

function splitDelimitedLineRfc4180(line: string, delimiter: ',' | ';' | '\t'): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' && current.trim().length === 0) {
      inQuotes = true;
      current = '';
      continue;
    }
    if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

const CLASS_HEADER_KEYS = new Set([
  'lopsv',
  'lop',
  'malop',
  'malopsv',
  'class',
  'classcode',
  'studentclass',
]);
const CODE_HEADER_KEYS = new Set([
  'masv',
  'masinhvien',
  'mssv',
  'studentcode',
  'code',
]);
const FULL_NAME_HEADER_KEYS = new Set([
  'hoten',
  'hovaten',
  'ten',
  'tensinhvien',
  'fullname',
  'name',
]);
const LAST_NAME_HEADER_KEYS = new Set([
  'ho',
  'holot',
  'hodem',
  'hovachulot',
  'hovatenlot',
  'hovatendem',
  'lastname',
  'surname',
  'familyname',
]);
const FIRST_NAME_HEADER_KEYS = new Set([
  'ten',
  'tensv',
  'firstname',
  'givenname',
]);

function isEmailHeaderKey(key: string): boolean {
  return key.includes('email') || key === 'gmail' || key === 'mail';
}

/**
 * Parses bulk student lines for a single selected Lớp SV:
 * Supports both CSV and TSV, 3 columns (`Mã SV, Họ Tên, Email` or `Họ Tên, Mã SV, Email`)
 * and 4 columns (`Mã SV, Họ lót, Tên, Email` or `Họ lót, Tên, Mã SV, Email`).
 */
export interface ParsedStudentMemberRow {
  lineNumber: number;
  studentCode: string;
  lastName: string;
  firstName: string;
  fullName: string;
  email: string;
}

export interface StudentMemberParseResult {
  members: ParsedStudentMemberRow[];
  errors: LessonLineParseError[];
}

type MemberHeaderLayout =
  | '3col_code_first'
  | '3col_name_first'
  | '4col_code_first'
  | '4col_name_first'
  | null;

function detectMemberHeaderLayout(cells: string[]): MemberHeaderLayout {
  if (cells.length === 3) {
    const k0 = stripVietnameseHeaderKey(cells[0]);
    const k1 = stripVietnameseHeaderKey(cells[1]);
    const k2 = stripVietnameseHeaderKey(cells[2]);
    if (!isEmailHeaderKey(k2)) return null;
    if (CODE_HEADER_KEYS.has(k0) && FULL_NAME_HEADER_KEYS.has(k1)) return '3col_code_first';
    if (FULL_NAME_HEADER_KEYS.has(k0) && CODE_HEADER_KEYS.has(k1)) return '3col_name_first';
  }
  if (cells.length === 4) {
    const k0 = stripVietnameseHeaderKey(cells[0]);
    const k1 = stripVietnameseHeaderKey(cells[1]);
    const k2 = stripVietnameseHeaderKey(cells[2]);
    const k3 = stripVietnameseHeaderKey(cells[3]);
    if (!isEmailHeaderKey(k3)) return null;
    if (CODE_HEADER_KEYS.has(k0) && (LAST_NAME_HEADER_KEYS.has(k1) || FIRST_NAME_HEADER_KEYS.has(k2))) {
      return '4col_code_first';
    }
    if ((LAST_NAME_HEADER_KEYS.has(k0) || FIRST_NAME_HEADER_KEYS.has(k1)) && CODE_HEADER_KEYS.has(k2)) {
      return '4col_name_first';
    }
  }
  return null;
}

export function validateAndParseStudentMemberLines(rawText: string): StudentMemberParseResult {
  const cleanText = (rawText ?? '').replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/);
  const members: ParsedStudentMemberRow[] = [];
  const errors: LessonLineParseError[] = [];
  const seenEmails = new Set<string>();
  const seenCodes = new Set<string>();

  let sawFirstNonEmptyLine = false;
  let headerLayout: MemberHeaderLayout = null;

  lines.forEach((rawLine, idx) => {
    const lineNumber = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    const delimiter = detectUnquotedDelimiter(trimmed);
    const parts = splitDelimitedLineRfc4180(trimmed, delimiter);

    if (!sawFirstNonEmptyLine) {
      sawFirstNonEmptyLine = true;
      const detected = detectMemberHeaderLayout(parts);
      if (detected) {
        headerLayout = detected;
        return;
      }
    }

    if (parts.length !== 3 && parts.length !== 4) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: cần 3 cột ("Mã SV, Họ Tên, Email") hoặc 4 cột ("Mã SV, Họ lót, Tên, Email").`,
      });
      return;
    }

    let studentCode = '';
    let nameParts: SplitVietnameseName;
    const email = parts[parts.length - 1].trim().toLowerCase();

    if (parts.length === 4) {
      const codeFirst =
        looksLikeStudentCode(parts[0]) && !looksLikeStudentCode(parts[2])
          ? true
          : !looksLikeStudentCode(parts[0]) && looksLikeStudentCode(parts[2])
            ? false
            : headerLayout === '4col_code_first'
              ? true
              : headerLayout === '4col_name_first'
                ? false
                : !/\s/.test(parts[0]);
      if (codeFirst) {
        studentCode = parts[0].trim();
        nameParts = combineVietnameseName(parts[1], parts[2]);
      } else {
        nameParts = combineVietnameseName(parts[0], parts[1]);
        studentCode = parts[2].trim();
      }
    } else {
      const codeFirst =
        looksLikeStudentCode(parts[0]) && !looksLikeStudentCode(parts[1])
          ? true
          : !looksLikeStudentCode(parts[0]) && looksLikeStudentCode(parts[1])
            ? false
            : headerLayout === '3col_name_first'
              ? false
              : true;
      if (codeFirst) {
        studentCode = parts[0].trim();
        nameParts = splitVietnameseFullName(parts[1]);
      } else {
        nameParts = splitVietnameseFullName(parts[0]);
        studentCode = parts[1].trim();
      }
    }

    if (!studentCode || studentCode.length > 32) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Mã SV phải từ 1 đến 32 ký tự.`,
      });
      return;
    }
    if (!nameParts.fullName || nameParts.fullName.length < 2 || nameParts.fullName.length > 120) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Họ tên phải từ 2 đến 120 ký tự.`,
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Email "${email}" không đúng định dạng.`,
      });
      return;
    }
    if (seenCodes.has(studentCode.toUpperCase())) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Trùng Mã SV "${studentCode}" trong danh sách dán vào.`,
      });
      return;
    }
    if (seenEmails.has(email)) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Trùng Email "${email}" trong danh sách dán vào.`,
      });
      return;
    }

    seenCodes.add(studentCode.toUpperCase());
    seenEmails.add(email);
    members.push({
      lineNumber,
      studentCode,
      lastName: nameParts.lastName,
      firstName: nameParts.firstName,
      fullName: nameParts.fullName,
      email,
    });
  });

  return { members, errors };
}

export interface ParsedStudentRoster4ColRow {
  lineNumber: number;
  classCode: string;
  lastName: string;
  firstName: string;
  fullName: string;
  studentCode: string;
  email: string;
}

export interface StudentRoster4ColParseResult {
  rows: ParsedStudentRoster4ColRow[];
  classCodes: string[];
  errors: LessonLineParseError[];
}

export function normalizeStudentClassCode(raw: string): string {
  return (raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

type RosterHeaderLayout =
  | '5col_code_first'
  | '5col_name_first'
  | '4col_code_first'
  | '4col_name_first'
  | null;

function detectRosterHeaderLayout(cells: string[]): RosterHeaderLayout {
  if (cells.length === 5) {
    const k0 = stripVietnameseHeaderKey(cells[0]);
    const k1 = stripVietnameseHeaderKey(cells[1]);
    const k2 = stripVietnameseHeaderKey(cells[2]);
    const k3 = stripVietnameseHeaderKey(cells[3]);
    const k4 = stripVietnameseHeaderKey(cells[4]);
    if (!CLASS_HEADER_KEYS.has(k0) || !isEmailHeaderKey(k4)) return null;
    if (CODE_HEADER_KEYS.has(k1) && (LAST_NAME_HEADER_KEYS.has(k2) || FIRST_NAME_HEADER_KEYS.has(k3))) {
      return '5col_code_first';
    }
    if ((LAST_NAME_HEADER_KEYS.has(k1) || FIRST_NAME_HEADER_KEYS.has(k2)) && CODE_HEADER_KEYS.has(k3)) {
      return '5col_name_first';
    }
  }
  if (cells.length === 4) {
    const k0 = stripVietnameseHeaderKey(cells[0]);
    const k1 = stripVietnameseHeaderKey(cells[1]);
    const k2 = stripVietnameseHeaderKey(cells[2]);
    const k3 = stripVietnameseHeaderKey(cells[3]);
    if (!CLASS_HEADER_KEYS.has(k0) || !isEmailHeaderKey(k3)) return null;
    if (CODE_HEADER_KEYS.has(k1) && FULL_NAME_HEADER_KEYS.has(k2)) {
      return '4col_code_first';
    }
    if (FULL_NAME_HEADER_KEYS.has(k1) && CODE_HEADER_KEYS.has(k2)) {
      return '4col_name_first';
    }
    if (FULL_NAME_HEADER_KEYS.has(k1) || CODE_HEADER_KEYS.has(k2)) {
      return '4col_name_first';
    }
  }
  return null;
}

/**
 * Parses bulk class roster CSV or TSV lines in both 4-column and 5-column layouts:
 * - 5-col UMS (TSV/CSV): `Lớp SV | Mã SV | Họ (+ chữ lót) | Tên | email`
 *   Example: `ĐD 19A\t241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn`
 * - 5-col Name-first (CSV/TSV): `Lớp SV | Họ (+ chữ lót) | Tên | Mã SV | email`
 *   Example: `ĐD 19A, Nguyễn Văn, An, 241010001, email@gmail.com`
 * - 4-col Name-first (CSV/TSV): `Lớp SV | Họ Tên | Mã SV | email` (also handles `"Nguyễn Văn, An"`)
 *   Example: `ĐD 19A, Nguyễn Văn An, 241010001, email@gmail.com`
 * - 4-col Code-first (TSV/CSV): `Lớp SV | Mã SV | Họ Tên | email`
 * Automatically splits single-column Họ Tên into unified `{ lastName, firstName, fullName }`.
 */
export function validateAndParseStudentRoster4Col(rawText: string): StudentRoster4ColParseResult {
  const cleanText = (rawText ?? '').replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/);
  const rows: ParsedStudentRoster4ColRow[] = [];
  const errors: LessonLineParseError[] = [];
  const classCodesSet = new Set<string>();
  const seenEmailsPerClass = new Set<string>();
  const seenCodesPerClass = new Set<string>();

  let sawFirstNonEmptyLine = false;
  let headerLayout: RosterHeaderLayout = null;

  lines.forEach((rawLine, idx) => {
    const lineNumber = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    const delimiter = detectUnquotedDelimiter(trimmed);
    const parts = splitDelimitedLineRfc4180(trimmed, delimiter);

    if (!sawFirstNonEmptyLine) {
      sawFirstNonEmptyLine = true;
      const detected = detectRosterHeaderLayout(parts);
      if (detected) {
        headerLayout = detected;
        return;
      }
    }

    if (parts.length !== 4 && parts.length !== 5) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: cần 4 cột ("Lớp SV, Họ Tên, Mã SV, email") hoặc 5 cột chuẩn UMS ("Lớp SV, Mã SV, Họ lót, Tên, email" / "Lớp SV, Họ lót, Tên, Mã SV, email") — hiện có ${parts.length} cột.`,
      });
      return;
    }

    const classCode = normalizeStudentClassCode(parts[0]);
    const email = parts[parts.length - 1].trim().toLowerCase();
    let studentCode = '';
    let nameParts: SplitVietnameseName;

    if (parts.length === 5) {
      const codeFirst =
        looksLikeStudentCode(parts[1]) && !looksLikeStudentCode(parts[3])
          ? true
          : !looksLikeStudentCode(parts[1]) && looksLikeStudentCode(parts[3])
            ? false
            : headerLayout === '5col_code_first'
              ? true
              : headerLayout === '5col_name_first'
                ? false
                : !/\s/.test(parts[1]) && (/\s/.test(parts[2]) || /\s/.test(parts[3]));
      if (codeFirst) {
        // UMS order: Lớp SV | Mã SV | Họ (+ chữ lót) | Tên | email
        studentCode = parts[1].trim();
        nameParts = combineVietnameseName(parts[2], parts[3]);
      } else {
        // Name-first order: Lớp SV | Họ (+ chữ lót) | Tên | Mã SV | email
        nameParts = combineVietnameseName(parts[1], parts[2]);
        studentCode = parts[3].trim();
      }
    } else {
      const codeFirst =
        looksLikeStudentCode(parts[1]) && !looksLikeStudentCode(parts[2])
          ? true
          : !looksLikeStudentCode(parts[1]) && looksLikeStudentCode(parts[2])
            ? false
            : headerLayout === '4col_code_first';
      if (codeFirst) {
        studentCode = parts[1].trim();
        nameParts = splitVietnameseFullName(parts[2]);
      } else {
        nameParts = splitVietnameseFullName(parts[1]);
        studentCode = parts[2].trim();
      }
    }

    if (!classCode || classCode.length > 32) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Lớp SV phải từ 1 đến 32 ký tự.`,
      });
      return;
    }
    if (!nameParts.fullName || nameParts.fullName.length < 2 || nameParts.fullName.length > 120) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Họ Tên phải từ 2 đến 120 ký tự.`,
      });
      return;
    }
    if (!studentCode || studentCode.length > 32) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Mã SV phải từ 1 đến 32 ký tự.`,
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Email "${email}" không đúng định dạng.`,
      });
      return;
    }

    const emailKey = `${classCode}::${email}`;
    const codeKey = `${classCode}::${studentCode.toUpperCase()}`;
    if (seenEmailsPerClass.has(emailKey)) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Trùng Email "${email}" trong Lớp SV "${classCode}".`,
      });
      return;
    }
    if (seenCodesPerClass.has(codeKey)) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: Trùng Mã SV "${studentCode}" trong Lớp SV "${classCode}".`,
      });
      return;
    }

    seenEmailsPerClass.add(emailKey);
    seenCodesPerClass.add(codeKey);
    classCodesSet.add(classCode);
    rows.push({
      lineNumber,
      classCode,
      lastName: nameParts.lastName,
      firstName: nameParts.firstName,
      fullName: nameParts.fullName,
      studentCode,
      email,
    });
  });

  return {
    rows,
    classCodes: Array.from(classCodesSet),
    errors,
  };
}

export const validateAndParseStudentRoster = validateAndParseStudentRoster4Col;


