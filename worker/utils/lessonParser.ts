import { ApiHttpError } from '../api/httpError';
import {
  combineVietnameseName,
  normalizeStudentClassCode,
  resolveVietnameseNameParts,
  splitVietnameseFullName,
  validateAndParseLessonLines,
  validateAndParseStudentMemberLines,
  validateAndParseStudentRoster,
  validateAndParseStudentRoster4Col,
  type LessonLineParseError,
  type LessonParseResult,
  type ParsedCourseLesson,
  type ParsedStudentMemberRow,
  type ParsedStudentRoster4ColRow,
  type SplitVietnameseName,
  type StudentMemberParseResult,
  type StudentRoster4ColParseResult,
} from '../../src/utils/lessonParser';

export {
  combineVietnameseName,
  normalizeStudentClassCode,
  resolveVietnameseNameParts,
  splitVietnameseFullName,
  validateAndParseLessonLines,
  validateAndParseStudentMemberLines,
  validateAndParseStudentRoster,
  validateAndParseStudentRoster4Col,
  type LessonLineParseError,
  type LessonParseResult,
  type ParsedCourseLesson,
  type ParsedStudentMemberRow,
  type ParsedStudentRoster4ColRow,
  type SplitVietnameseName,
  type StudentMemberParseResult,
  type StudentRoster4ColParseResult,
};

export function parseLessonLinesOrThrow(rawText: string): ParsedCourseLesson[] {
  const { lessons, errors } = validateAndParseLessonLines(rawText);
  if (errors.length > 0) {
    throw new ApiHttpError(
      400,
      'LESSON_SYNTAX_ERROR',
      errors.map((e) => e.message).join(' | '),
      { details: { errors } },
    );
  }
  if (lessons.length === 0) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Danh sách bài học không được rỗng. Nhập mỗi dòng theo mẫu "B01 - Tên bài học".',
    );
  }
  return lessons;
}

export function parseStudentMemberLinesOrThrow(rawText: string): ParsedStudentMemberRow[] {
  const { members, errors } = validateAndParseStudentMemberLines(rawText);
  if (errors.length > 0) {
    throw new ApiHttpError(
      400,
      'STUDENT_MEMBER_PARSE_ERROR',
      errors.map((e) => e.message).join(' | '),
      { details: { errors } },
    );
  }
  if (members.length === 0) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Danh sách sinh viên dán vào đang trống.',
    );
  }
  return members;
}

export function parseStudentRoster4ColOrThrow(rawText: string): StudentRoster4ColParseResult {
  const parsed = validateAndParseStudentRoster4Col(rawText);
  if (parsed.errors.length > 0) {
    throw new ApiHttpError(
      400,
      'STUDENT_ROSTER_PARSE_ERROR',
      parsed.errors.map((e) => e.message).join(' | '),
      { details: { errors: parsed.errors } },
    );
  }
  if (parsed.rows.length === 0) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Danh sách CSV / dữ liệu 4 cột đang trống.',
    );
  }
  return parsed;
}
