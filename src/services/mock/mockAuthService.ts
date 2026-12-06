import type { AppUser, AuthSession } from '../../types/domain';
import {
  isValidEmail,
  normalizeEmail,
  resolveAccessStatus,
} from '../../utils/email';
import { resolveVietnameseNameParts } from '../../utils/lessonParser';
import type { IAuthService } from '../interfaces/authService';
import type { MockDemoStore } from './mockStore';

/**
 * Simulated Google Sign-In for Phase A Demo MVP.
 * Does NOT perform real Google OAuth or store real tokens/passwords.
 */
export class MockAuthService implements IAuthService {
  private readonly store: MockDemoStore;

  constructor(store: MockDemoStore) {
    this.store = store;
  }

  private buildSessionForEmail(
    rawEmail: string,
    signedInAt?: string
  ): AuthSession {
    const email = normalizeEmail(rawEmail);
    const allowlist = this.store.getAllowlist();
    const requests = this.store.getRequests();
    const status = resolveAccessStatus(email, allowlist, requests);

    const matchingEntries = allowlist.filter(
      (entry) => normalizeEmail(entry.email) === email
    );
    const activeEntries = matchingEntries.filter(
      (entry) => entry.status === 'active'
    );
    const allowlistMatch = activeEntries[0] ?? matchingEntries[0];
    const activeClassIds = Array.from(
      new Set(activeEntries.map((entry) => entry.classId).filter(Boolean))
    );

    let user: AppUser | null = null;
    if (allowlistMatch) {
      const nameParts = resolveVietnameseNameParts({
        lastName: allowlistMatch.lastName,
        firstName: allowlistMatch.firstName,
        fullName: allowlistMatch.displayName,
      });
      user = {
        id: allowlistMatch.id,
        email: normalizeEmail(allowlistMatch.email),
        ...(nameParts.lastName ? { lastName: nameParts.lastName } : {}),
        ...(nameParts.firstName ? { firstName: nameParts.firstName } : {}),
        displayName: nameParts.fullName || allowlistMatch.displayName,
        studentCode: allowlistMatch.studentCode,
        role: allowlistMatch.role,
        accessStatus: status === 'active' || status === 'blocked' ? status : allowlistMatch.status,
        classIds: activeClassIds.length > 0 ? activeClassIds : [allowlistMatch.classId],
      };
    }

    return {
      email,
      status,
      user,
      signedInAt: signedInAt ?? new Date().toISOString(),
    };
  }

  public async getCurrentSession(): Promise<AuthSession | null> {
    const saved = this.store.getAuthSession();
    if (!saved) {
      return null;
    }
    // Always re-resolve status against latest allowlist & requests
    const refreshed = this.buildSessionForEmail(saved.email, saved.signedInAt);
    this.store.setAuthSession(refreshed);
    return refreshed;
  }

  public async getCurrentUser(): Promise<AppUser | null> {
    const session = await this.getCurrentSession();
    return session?.user ?? null;
  }

  public async signInDemo(rawEmail: string): Promise<AuthSession> {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) {
      throw new Error('Địa chỉ email không hợp lệ. Vui lòng kiểm tra lại.');
    }

    const session = this.buildSessionForEmail(email);
    this.store.setAuthSession(session);
    return session;
  }

  public async signInWithGoogle(): Promise<AuthSession> {
    throw new Error(
      'Chế độ Demo không sử dụng Google Sign-In thật. Vui lòng chọn tài khoản mẫu hoặc nhập email Demo.'
    );
  }

  public async bootstrapOwner(): Promise<AuthSession> {
    throw new Error(
      'Khởi tạo Owner chỉ khả dụng trong chế độ Production.'
    );
  }

  public async syncProfileEmail(): Promise<AuthSession | null> {
    return this.getCurrentSession();
  }

  public async refreshSession(): Promise<AuthSession | null> {
    return this.getCurrentSession();
  }

  public async signOut(): Promise<void> {
    this.store.setAuthSession(null);
  }
}
