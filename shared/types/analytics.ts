export type AnalyticsModeFilter = 'practice' | 'exam' | 'all';

export type AnalyticsStudentStatusFilter =
  | 'all'
  | 'not_started'
  | 'at_risk'
  | 'progressing'
  | 'passed';

export type AnalyticsStudentSortField =
  | 'accuracy'
  | 'bestScore'
  | 'attempts'
  | 'lastAttemptAt'
  | 'name'
  | 'studentCode';

export interface AnalyticsFilterParams {
  courseId?: string;
  sectionId?: string;
  studentClassId?: string;
  mode?: AnalyticsModeFilter;
  days?: number | null;
}

export interface AnalyticsStudentQueryParams extends AnalyticsFilterParams {
  status?: AnalyticsStudentStatusFilter;
  search?: string;
  sortBy?: AnalyticsStudentSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface AnalyticsKpiSummary {
  totalStudents: number;
  participatedStudents: number;
  notStartedStudents: number;
  participationRatePercent: number;
  totalSubmittedAttempts: number;
  practiceAttemptsCount: number;
  examAttemptsCount: number;
  inProgressAttemptsCount: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  avgBestScorePercent: number | null;
  passedStudentsCount: number;
  passRatePercent: number | null;
  atRiskStudentsCount: number;
  activeLast7DaysStudents: number;
  attemptsLast7DaysCount: number;
}

export interface CourseAnalyticsRow {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  sectionsCount: number;
  lessonsCount: number;
  totalStudents: number;
  participatedStudents: number;
  participationRatePercent: number;
  submittedAttemptsCount: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  avgBestScorePercent: number | null;
  passRatePercent: number | null;
}

export interface SectionAnalyticsRow {
  sectionId: string;
  sectionCode: string;
  sectionName: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  declaredSize: number;
  totalStudents: number;
  participatedStudents: number;
  notStartedStudents: number;
  participationRatePercent: number;
  submittedAttemptsCount: number;
  avgAttemptsPerStudent: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  avgBestScorePercent: number | null;
  passRatePercent: number | null;
  atRiskStudentsCount: number;
}

export interface StudentClassAnalyticsRow {
  studentClassId: string;
  studentClassCode: string;
  studentClassName: string;
  declaredSize: number;
  totalStudents: number;
  participatedStudents: number;
  notStartedStudents: number;
  participationRatePercent: number;
  submittedAttemptsCount: number;
  avgAttemptsPerStudent: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  avgBestScorePercent: number | null;
  passRatePercent: number | null;
  atRiskStudentsCount: number;
}

export interface LessonAnalyticsRow {
  topicId: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  lessonCode: string;
  lessonName: string;
  sortOrder: number;
  totalStudents: number;
  participatedStudents: number;
  participationRatePercent: number;
  submittedAttemptsCount: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  avgBestScorePercent: number | null;
  passRatePercent: number | null;
}

export type StudentAnalyticsBucket = Exclude<AnalyticsStudentStatusFilter, 'all'>;

export interface StudentAnalyticsRow {
  email: string;
  userId: string | null;
  studentCode: string;
  fullName: string;
  studentClassCode: string;
  studentClassName: string;
  sectionCodes: string[];
  studiedTopicsCount: number;
  totalScopeTopicsCount: number;
  submittedAttemptsCount: number;
  practiceAttemptsCount: number;
  examAttemptsCount: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  bestScorePercent: number | null;
  lastAttemptAt: string | null;
  statusBucket: StudentAnalyticsBucket;
}

export interface StudentLessonProgressItem {
  topicId: string;
  courseId: string;
  courseCode: string;
  lessonCode: string;
  lessonName: string;
  sortOrder: number;
  submittedAttemptsCount: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  bestScorePercent: number | null;
  lastScorePercent: number | null;
  lastAttemptAt: string | null;
}

export interface AnalyticsFilterOptions {
  courses: Array<{ id: string; code: string; title: string }>;
  sections: Array<{ id: string; code: string; name: string; courseId: string }>;
  studentClasses: Array<{ id: string; code: string; name: string }>;
}

export interface TeacherAnalyticsOverviewResponse {
  scopeRole: 'teacher' | 'owner';
  appliedFilter: {
    courseId: string | null;
    sectionId: string | null;
    studentClassId: string | null;
    mode: AnalyticsModeFilter;
    days: number | null;
  };
  filterOptions: AnalyticsFilterOptions;
  kpi: AnalyticsKpiSummary;
  byCourse: CourseAnalyticsRow[];
  bySection: SectionAnalyticsRow[];
  byStudentClass: StudentClassAnalyticsRow[];
  attentionLessons: LessonAnalyticsRow[];
}

export interface TeacherAnalyticsLessonsResponse {
  lessons: LessonAnalyticsRow[];
}

export interface TeacherAnalyticsStudentsResponse {
  items: StudentAnalyticsRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summaryCounts: {
    all: number;
    not_started: number;
    at_risk: number;
    progressing: number;
    passed: number;
  };
}

export interface TeacherAnalyticsStudentDetailResponse {
  student: StudentAnalyticsRow;
  lessons: StudentLessonProgressItem[];
}
