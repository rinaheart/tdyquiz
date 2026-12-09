import type { Topic, TopicWithStats } from './academic';
import type {
  Difficulty,
  QuestionOption,
  StudentQuestionPayload,
} from './question';

export type AttemptStatus = 'in_progress' | 'submitted';

export type AttemptMode = 'practice' | 'exam';

export type AttemptReviewPolicy = 'full_review' | 'exam_summary_only';

export interface QuizConfig {
  questionCount: number;
  ratios: Record<Difficulty, number>;
  passThresholdPercent: number;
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

export interface AttemptResponse {
  attemptId: string;
  questionId: string;
  selectedOptionId: string | null;
  revision: number;
  savedAt: string;
}

export interface StartAttemptConfigInput {
  questionCount?: number;
  ratios?: Record<Difficulty, number>;
}

export interface StartAttemptInput {
  topicId: string;
  config?: StartAttemptConfigInput;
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
  response: AttemptResponse;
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
