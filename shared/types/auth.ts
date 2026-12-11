export type UserRole = 'owner' | 'teacher' | 'student';

export type AccessStatus = 'pending' | 'active' | 'blocked';

export type AuthResolutionStatus =
  | AccessStatus
  | 'unregistered'
  | 'owner_bootstrap_required';

export interface AppUser {
  id: string;
  email: string;
  displayName: string;
  lastName?: string;
  firstName?: string;
  studentCode?: string;
  role: UserRole;
  accessStatus: AccessStatus;
  classIds: string[];
}

export interface AllowlistEntry {
  id: string;
  email: string;
  displayName: string;
  lastName?: string;
  firstName?: string;
  studentCode?: string;
  classId: string;
  role: UserRole;
  status: AccessStatus;
  createdAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
}

export interface AllowlistInput {
  email: string;
  displayName: string;
  lastName?: string;
  firstName?: string;
  studentCode?: string;
  classId: string;
  role?: UserRole;
  status?: AccessStatus;
}

export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AccessRequest {
  id: string;
  email: string;
  displayName: string;
  lastName?: string;
  firstName?: string;
  studentCode?: string;
  requestedClassId: string;
  status: AccessRequestStatus;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  note?: string;
}

export interface CreateAccessRequestInput {
  email: string;
  displayName: string;
  lastName?: string;
  firstName?: string;
  studentCode?: string;
  requestedClassId: string;
  note?: string;
}

export interface BulkEmailParseResult {
  validEmails: string[];
  duplicateInInput: string[];
  duplicateInAllowlist: string[];
  invalidLines: string[];
}

export interface TeacherAccountSummary {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  accessStatus: AccessStatus;
  assignedClassIds: string[];
}

export interface AssignTeacherInput {
  email: string;
  displayName?: string;
  role?: 'teacher' | 'student';
  assignClassIds?: string[];
}

export interface BulkAddAllowlistResult {
  added: AllowlistEntry[];
  skippedDuplicates: string[];
  invalidEmails: string[];
}

export type AuditLogTargetType =
  | 'system'
  | 'user'
  | 'allowlist'
  | 'access_request'
  | 'class'
  | 'question';

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  action: string;
  targetType: AuditLogTargetType;
  targetId: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogQueryParams {
  action?: string;
  actorEmail?: string;
  targetType?: AuditLogTargetType | 'all';
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface AuditLogPageResponse {
  items: AuditLogRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ExistingStudentCodeSection {
  sectionId: string;
  sectionCode: string;
  sectionName: string;
  courseTitle: string;
  enrollmentStatus: AccessStatus;
}

export interface ExistingStudentCodeActivity {
  attemptId: string;
  mode: 'practice' | 'exam';
  topicTitle: string;
  status: 'in_progress' | 'submitted';
  scorePercent: number | null;
  startedAt: string;
  submittedAt: string | null;
}

export interface ExistingStudentCodeProfile {
  memberId: string;
  studentClassId: string;
  studentClassName: string;
  studentCode: string;
  fullName: string;
  email: string;
  memberStatus: AccessStatus;
  memberCreatedAt: string;
  userId: string | null;
  accountStatus: AccessStatus | null;
  lastLoginAt: string | null;
  accountCreatedAt: string | null;
  enrolledSections: ExistingStudentCodeSection[];
  practiceAttemptsCount: number;
  examAttemptsCount: number;
  inProgressAttemptsCount: number;
  avgExamScorePercent: number | null;
  lastActivityAt: string | null;
  recentActivities: ExistingStudentCodeActivity[];
  hasLearningHistory: boolean;
}

export interface StudentCodeConflictIncomingRequest {
  requestId: string;
  email: string;
  displayName: string;
  studentCode: string;
  requestedClassId: string;
  targetClassId: string;
  createdAt: string;
}

export interface StudentCodeConflictDetails {
  existingProfile: ExistingStudentCodeProfile;
  incomingRequest: StudentCodeConflictIncomingRequest;
}

export interface ApproveAccessRequestOptions {
  replaceEmailForCode?: boolean;
  reviewNote?: string;
}

export type ProfileChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ProfileChangeRequest {
  id: string;
  userId: string;
  userEmail: string;
  currentFullName: string;
  currentStudentCode: string | null;
  currentClassId: string | null;
  currentClassCode: string | null;
  currentClassName: string | null;
  requestedFullName: string | null;
  requestedStudentCode: string | null;
  requestedClassId: string | null;
  requestedClassCode: string | null;
  requestedClassName: string | null;
  reason: string;
  status: ProfileChangeRequestStatus;
  reviewNote: string | null;
  reviewedByEmail: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface CreateProfileChangeRequestInput {
  requestedFullName?: string | null;
  requestedStudentCode?: string | null;
  requestedClassId?: string | null;
  reason?: string;
}

export interface ReviewProfileChangeRequestInput {
  reviewNote?: string;
}

