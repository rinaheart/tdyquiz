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

/**
 * Parses bulk student lines: `Mã SV, Họ tên, Email` (comma, tab, or semicolon separated).
 */
export interface ParsedStudentMemberRow {
  lineNumber: number;
  studentCode: string;
  fullName: string;
  email: string;
}

export interface StudentMemberParseResult {
  members: ParsedStudentMemberRow[];
  errors: LessonLineParseError[];
}

export function validateAndParseStudentMemberLines(rawText: string): StudentMemberParseResult {
  const lines = (rawText ?? '').split(/\r?\n/);
  const members: ParsedStudentMemberRow[] = [];
  const errors: LessonLineParseError[] = [];
  const seenEmails = new Set<string>();
  const seenCodes = new Set<string>();

  lines.forEach((rawLine, idx) => {
    const lineNumber = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    const parts = trimmed.includes('\t')
      ? trimmed.split('\t')
      : trimmed.includes(';')
        ? trimmed.split(';')
        : trimmed.split(',');

    if (parts.length < 3) {
      errors.push({
        lineNumber,
        line: trimmed,
        message: `Dòng ${lineNumber}: cần đủ 3 cột "Mã SV, Họ tên, Email".`,
      });
      return;
    }

    const studentCode = parts[0].trim();
    const email = parts[parts.length - 1].trim().toLowerCase();
    const fullName = parts.slice(1, -1).join(', ').trim();

    // Skip optional header line
    if (
      lineNumber === 1 &&
      /^(mã\s*sv|student_?code|mssv)$/i.test(studentCode) &&
      email.includes('email')
    ) {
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
    if (!fullName || fullName.length < 2 || fullName.length > 120) {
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
      fullName,
      email,
    });
  });

  return { members, errors };
}
