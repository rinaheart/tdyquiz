import { ApiHttpError } from '../api/httpError';
import {
  validateAndParseLessonLines,
  validateAndParseStudentMemberLines,
  type LessonLineParseError,
  type LessonParseResult,
  type ParsedCourseLesson,
  type ParsedStudentMemberRow,
  type StudentMemberParseResult,
} from '../../src/utils/lessonParser';

export {
  validateAndParseLessonLines,
  validateAndParseStudentMemberLines,
  type LessonLineParseError,
  type LessonParseResult,
  type ParsedCourseLesson,
  type ParsedStudentMemberRow,
  type StudentMemberParseResult,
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
