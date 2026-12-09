import type { AccessStatus } from './auth';
import type { Difficulty } from './question';

export interface DemoClass {
  id: string;
  code: string;
  name: string;
  academicYear: string;
  description: string;
}

export interface ManagedClass extends DemoClass {
  ownerTeacherId: string | null;
  ownerTeacherEmail?: string | null;
  isArchived: boolean;
  createdAt: string;
}

export interface ClassInput {
  code: string;
  name: string;
  academicYear: string;
  description?: string;
  ownerTeacherId?: string | null;
}

export interface Topic {
  id: string;
  courseId: string;
  chapterId: string;
  lessonId: string;
  title: string;
  description: string;
  estimatedMinutes: number;
  defaultQuestionCount?: number;
  defaultRatios?: Record<Difficulty, number>;
  defaultPassThresholdPercent?: number;
  isLocked?: boolean;
  lockReason?: string;
  lessonCode?: string;
}

export interface TopicWithStats extends Topic {
  courseTitle: string;
  chapterTitle: string;
  lessonTitle: string;
  questionCounts: {
    total: number;
    easy: number;
    medium: number;
    hard: number;
  };
  completedAttemptsCount: number;
  bestScorePercent: number | null;
  inProgressAttemptId: string | null;
  isStudied: boolean;
}

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  topics: Topic[];
  isLocked?: boolean;
  lessonCode?: string;
}

export interface Chapter {
  id: string;
  title: string;
  order: number;
  lessons: Lesson[];
}

export interface Course {
  id: string;
  code: string;
  title: string;
  description: string;
  instructorName: string;
  plannedLessonCount?: number;
  questionCount?: number;
  allowedClassIds: string[];
  chapters: Chapter[];
  courseLessons?: CourseLesson[];
  lockedTopicIds?: string[];
  bankPermissionRole?: CourseBankPermissionRole | null;
}

export interface CourseSetupInput {
  code: string;
  title: string;
  description?: string;
  instructorName?: string;
  plannedLessonCount?: number;
  classIds?: string[];
}

export interface ChapterSetupInput {
  courseId: string;
  title: string;
  order?: number;
}

export interface LessonSetupInput {
  chapterId: string;
  title: string;
  summary?: string;
  order?: number;
}

export interface TopicSetupInput {
  courseId: string;
  chapterId: string;
  lessonId: string;
  title: string;
  description?: string;
  estimatedMinutes?: number;
  defaultQuestionCount?: number;
  defaultEasyRatio?: number;
  defaultMediumRatio?: number;
  defaultHardRatio?: number;
  defaultPassThresholdPercent?: number;
  order?: number;
}

// ---------------------------------------------------------------------------
// 4-Tier Academic Hierarchy v2 (Lớp SV -> Học phần/Bài -> Lớp học phần -> Câu hỏi)
// ---------------------------------------------------------------------------

export interface StudentClass {
  id: string;
  code: string;
  name: string;
  declaredSize: number;
  accountCount: number;
  linkedClassId?: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudentClassInput {
  code: string;
  name: string;
  declaredSize: number;
}

export type StudentMemberStatus = 'pending' | 'active' | 'blocked';

export interface StudentClassMember {
  id: string;
  studentClassId: string;
  studentCode: string;
  lastName: string;
  firstName: string;
  fullName: string;
  email: string;
  status: StudentMemberStatus;
  createdAt: string;
  updatedAt: string;
}

export interface StudentClassMemberInput {
  studentCode: string;
  fullName: string;
  lastName?: string;
  firstName?: string;
  email: string;
  status?: StudentMemberStatus;
}

export interface BulkStudentClassMembersResult {
  added: StudentClassMember[];
  skippedDuplicates: string[];
  errors: Array<{ lineNumber: number; line: string; message: string }>;
}

export type RosterImportInitialStatus = 'pending' | 'active';

export interface BulkStudentRosterImportInput {
  rawText: string;
  initialStatus: RosterImportInitialStatus;
}

export interface BulkStudentRosterClassSummary {
  studentClassId: string;
  linkedClassId: string | null;
  code: string;
  name: string;
  createdNew: boolean;
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
}

export interface BulkStudentRosterImportResult {
  initialStatus: RosterImportInitialStatus;
  totalProcessed: number;
  addedCount: number;
  updatedCount: number;
  skippedDuplicates: string[];
  createdClasses: StudentClass[];
  classSummaries: BulkStudentRosterClassSummary[];
  errors: Array<{ lineNumber: number; line: string; message: string }>;
}

export interface AcceptStudentClassMembersResult {
  studentClassId: string;
  acceptedCount: number;
  members: StudentClassMember[];
}

export interface CourseLesson {
  id: string;
  courseId: string;
  lessonCode: string;
  lessonName: string;
  sortOrder: number;
  backingTopicId: string;
  questionCount: number;
  isLocked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CourseLessonsSyncResult {
  courseId: string;
  plannedLessonCount: number;
  lessons: CourseLesson[];
}

export type CourseSectionStatus = 'active' | 'archived';

export type SectionTeacherRole = 'lead' | 'assistant' | 'viewer';

export interface SectionTeacherAssignment {
  teacherUserId: string;
  email: string;
  displayName: string;
  sectionRole: SectionTeacherRole;
  expiresAt: string | null;
  assignedAt: string;
}

export interface SectionTeacherAssignmentInput {
  teacherUserId: string;
  sectionRole?: SectionTeacherRole;
  expiresAt?: string | null;
}

export type CourseBankPermissionRole = 'contributor' | 'reviewer';

export interface CourseBankPermissionAssignment {
  courseId: string;
  teacherUserId: string;
  email: string;
  displayName: string;
  permissionRole: CourseBankPermissionRole;
  expiresAt: string | null;
  assignedAt: string;
  updatedAt: string;
}

export interface CourseBankPermissionInput {
  teacherUserId: string;
  permissionRole: CourseBankPermissionRole;
  expiresAt?: string | null;
}

export interface CourseSection {
  id: string;
  code: string;
  name: string;
  courseId: string;
  courseCode?: string;
  courseTitle?: string;
  declaredSize: number;
  accountCount: number;
  unlockedTopicIds?: string[] | null;
  assignedTeachers?: SectionTeacherAssignment[];
  currentUserSectionRole?: SectionTeacherRole | 'owner' | null;
  status: CourseSectionStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourseSectionInput {
  code: string;
  name: string;
  courseId: string;
  declaredSize: number;
  status?: CourseSectionStatus;
  unlockedTopicIds?: string[] | null;
}

export interface SectionEnrollment {
  id: string;
  sectionId: string;
  studentMemberId: string | null;
  email: string;
  studentCode: string;
  lastName?: string;
  firstName?: string;
  fullName: string;
  status: AccessStatus;
  unlockedTopicIds?: string[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnrollFromClassInput {
  studentClassId: string;
  mode: 'all' | 'selected';
  memberIds?: string[];
}

export interface EnrollFromClassResult {
  enrolled: SectionEnrollment[];
  skippedDuplicates: string[];
}
