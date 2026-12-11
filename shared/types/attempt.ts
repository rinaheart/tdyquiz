import type { Topic, TopicWithStats } from './academic';
import type {
  Difficulty,
  QuestionOption,
  StudentQuestionPayload,
} from './question';

export type AttemptStatus = 'in_progress' | 'submitted';

export type AttemptMode = 'practice' | 'exam';

export type AttemptReviewPolicy = 'full_review' | 'exam_summary_only';

export type PracticeReviewType = 'wrong_review' | 'bookmarked_review';

export interface QuizConfig {
  questionCount: number;
  ratios: Record<Difficulty, number>;
  passThresholdPercent: number;
  immediateFeedback?: boolean;
  reviewType?: PracticeReviewType;
}

export interface DifficultyAllocation {
  easy: number;
  medium: number;
  hard: number;
}

export interface DifficultyShortage {
  difficulty: Difficulty;
  required: number;
  available: number;
}

export interface Attempt {
  id: string;
  userId: string;
  topicId: string;
  mode?: AttemptMode;
  questionIds: string[];
  /** Preserves deterministic option ordering for each question across reloads */
  optionOrders: Record<string, string[]>;
  flaggedQuestionIds: string[];
  config: QuizConfig;
  status: AttemptStatus;
  startedAt: string;
  submittedAt: string | null;
}

export interface ImmediateAnswerFeedback {
  isCorrect: boolean;
  correctOptionId: string;
  explanation: string;
  locked: true;
}

export interface AttemptResponse {
  attemptId: string;
  questionId: string;
  selectedOptionId: string | null;
  revision: number;
  savedAt: string;
  /**
   * Populated ONLY in practice attempts with immediateFeedback === true
   * when selectedOptionId !== null. Never sent for unanswered items or exams.
   */
  feedback?: ImmediateAnswerFeedback;
}

export interface StartAttemptConfigInput {
  questionCount?: number;
  ratios?: Record<Difficulty, number>;
  immediateFeedback?: boolean;
}

export interface StartAttemptInput {
  topicId: string;
  config?: StartAttemptConfigInput;
  immediateFeedback?: boolean;
  forceNew?: boolean;
}

export interface StartCourseExamInput {
  courseId: string;
  questionCount: 20 | 30;
  ratios?: Record<Difficulty, number>;
  forceNew?: boolean;
}

export interface ActiveAttemptPayload {
  attempt: Attempt;
  topic: Topic;
  courseTitle: string;
  questions: StudentQuestionPayload[];
  responses: Record<string, AttemptResponse>;
  /**
   * Populated ONLY when attempt.mode === 'practice' && attempt.config.immediateFeedback === true,
   * strictly keyed by questionIds that already have selectedOptionId !== null.
   */
  feedbackByQuestionId?: Record<string, ImmediateAnswerFeedback>;
}

export interface SaveResponseInput {
  attemptId: string;
  questionId: string;
  selectedOptionId: string | null;
  clientRevision: number;
}

export interface SaveResponseResult {
  applied: boolean;
  stale: boolean;
  locked?: boolean;
  response: AttemptResponse;
  feedback?: ImmediateAnswerFeedback;
}

export interface GradedQuestionItem {
  questionId: string;
  sourceTopicId?: string;
  questionVersion?: number;
  difficulty: Difficulty;
  stem: string;
  options: QuestionOption[];
  selectedOptionId: string | null;
  correctOptionId: string | null;
  isCorrect: boolean;
  explanation: string;
}

export interface AttemptResultPayload {
  attemptId: string;
  userId: string;
  topicId: string;
  topicTitle: string;
  courseTitle: string;
  attemptMode?: AttemptMode;
  reviewPolicy?: AttemptReviewPolicy;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  scorePercent: number;
  passThresholdPercent: number;
  passed: boolean;
  startedAt: string;
  submittedAt: string;
  items: GradedQuestionItem[];
}

export interface AttemptHistoryRow {
  attemptId: string;
  userId: string;
  topicId: string;
  topicTitle: string;
  courseTitle: string;
  mode?: AttemptMode;
  status: AttemptStatus;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number | null;
  scorePercent: number | null;
  passed: boolean | null;
  startedAt: string;
  submittedAt: string | null;
}

export interface StudentDashboardSummary {
  accessibleCoursesCount: number;
  accessibleTopicsCount: number;
  completedAttemptsCount: number;
  averageScorePercent: number | null;
  inProgressAttempts: AttemptHistoryRow[];
  recentAttempts: AttemptHistoryRow[];
  activeTopics: TopicWithStats[];
  wrongQuestionsNeedReviewCount?: number;
  bookmarkedQuestionsCount?: number;
}

export type WrongQuestionFilter = 'need_review' | 'mastered' | 'all';

export interface WrongQuestionStatItem {
  questionId: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  stemPreview: string;
  seenCount: number;
  correctCount: number;
  wrongCount: number;
  consecutiveCorrect: number;
  lastIsCorrect: boolean;
  isMastered: boolean;
  lastAnsweredAt: string;
}

export interface WrongQuestionsCourseSummary {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  needReviewCount: number;
  lastWrongCount: number;
  masteredCount: number;
  inProgressAttemptId: string | null;
}

export interface StudentWrongQuestionsSummary {
  totalNeedReviewCount: number;
  lastWrongCount: number;
  masteredCount: number;
  inProgressAttemptId: string | null;
  courses: WrongQuestionsCourseSummary[];
  items: WrongQuestionStatItem[];
}

export interface StartWrongReviewAttemptInput {
  courseId?: string;
  questionCount?: number;
  immediateFeedback?: boolean;
  forceNew?: boolean;
}

export interface StudentBookmarkItem {
  questionId: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  stemPreview: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentBookmarksCourseSummary {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  count: number;
}

export interface StudentBookmarksSummary {
  totalCount: number;
  byCourse: StudentBookmarksCourseSummary[];
  items: StudentBookmarkItem[];
}

export interface UpsertBookmarkInput {
  note?: string;
}

export interface UpsertBookmarkResult {
  bookmarked: true;
  questionId: string;
  note: string;
  updatedAt: string;
}

export interface RemoveBookmarkResult {
  bookmarked: false;
  questionId: string;
}

export interface StartBookmarkedReviewInput {
  courseId: string;
  questionCount?: number;
  immediateFeedback?: boolean;
  forceNew?: boolean;
}

export interface TeacherDashboardSummary {
  classesCount: number;
  totalStudentsCount: number;
  activeAccountsCount: number;
  blockedAccountsCount: number;
  pendingRequestsCount: number;
  topicsCount: number;
  totalDemoAttemptsCount: number;
  submittedDemoAttemptsCount: number;
  publishedQuestionsCount?: number;
  activeSectionsCount?: number;
  unassignedSectionsCount?: number;
  openFlagsCount?: number;
}

export interface DiscardPracticeAttemptResult {
  discarded: true;
  attemptId: string;
}

