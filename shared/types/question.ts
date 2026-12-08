import type { UserRole } from './auth';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type QuestionDifficulty = Difficulty;

export interface QuestionOption {
  id: string;
  text: string;
}

/**
 * Bank question model (server-side / internal mock store only).
 * Never send `correctOptionId` or `explanation` inside StudentQuestionPayload during an active attempt.
 */
export interface Question {
  id: string;
  topicId: string;
  difficulty: Difficulty;
  stem: string;
  options: QuestionOption[];
  correctOptionId: string;
  explanation: string;
  externalCode?: string;
  tags?: string[];
}

/**
 * Sanitized question payload sent to student during an in-progress attempt.
 */
export interface StudentQuestionPayload {
  id: string;
  topicId: string;
  difficulty: Difficulty;
  stem: string;
  options: QuestionOption[];
}

export type QuestionStatus = 'draft' | 'published' | 'archived';

export interface QuestionInput {
  topicId: string;
  difficulty: Difficulty;
  stem: string;
  options: QuestionOption[];
  correctOptionId: string;
  explanation: string;
  status?: QuestionStatus;
  externalCode?: string;
  tags?: string[];
}

export interface ManagedQuestion extends Question {
  status: QuestionStatus;
  version: number;
  externalCode?: string;
  tags?: string[];
  courseId?: string;
  lessonId?: string;
  lessonCode?: string;
  createdByUserId?: string;
  createdByRole?: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionListFilter {
  courseId?: string;
  lessonId?: string;
  topicId?: string;
  difficulty?: Difficulty;
  status?: QuestionStatus;
  tag?: string;
  search?: string;
}

export interface QuestionImportPreviewRow {
  rowNumber: number;
  externalCode?: string;
  topicId?: string;
  topicCode?: string;
  difficulty?: string;
  stemPreview: string;
  tags?: string[];
  isValid: boolean;
  errors: string[];
}

export interface MissingImportLessonError {
  rowNumber: number;
  externalCode: string;
  topic: string;
}

export interface QuestionImportPreview {
  format: 'csv' | 'json';
  totalRows: number;
  validCount: number;
  invalidCount: number;
  missingLessons?: MissingImportLessonError[];
  rows: QuestionImportPreviewRow[];
}

export interface QuestionImportCommitInput {
  format: 'csv' | 'json';
  content: string;
  courseId?: string;
  defaultTopicId?: string;
  idempotencyKey?: string;
  chunkIndex?: number;
  totalChunks?: number;
  totalRows?: number;
}

export interface ImportLessonStat {
  lessonCode: string;
  lessonName: string;
  insertedCount: number;
  updatedCount: number;
}

export interface QuestionImportCommitResult {
  format: 'csv' | 'json';
  totalRows: number;
  importedCount: number;
  insertedCount?: number;
  updatedCount?: number;
  skippedInvalidCount: number;
  chunksCommitted: number;
  importJobId?: string;
  idempotencyKey?: string;
  chunkIndex?: number;
  chunkImportedCount?: number;
  totalChunks?: number;
  status?: 'in_progress' | 'completed' | 'partial' | 'failed';
  deduplicated?: boolean;
  partial?: boolean;
  lessonStats?: ImportLessonStat[];
}
