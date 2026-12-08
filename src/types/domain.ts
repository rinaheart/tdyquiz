import type { AppUser, AuthResolutionStatus } from '../../shared/types';

export * from '../../shared/types';

export interface AuthSession {
  email: string;
  status: AuthResolutionStatus;
  user: AppUser | null;
  signedInAt: string;
  tokenEmail?: string;
  emailMismatch?: boolean;
}
