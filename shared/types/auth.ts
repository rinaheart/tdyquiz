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
