/**
 * Single source of truth for the application release version (`v[yyyyMMdd]-[HHmm]`).
 * Shared across frontend screens (`LoginPage`, `AccountPage`), tests, and Worker if needed.
 */
export const APP_VERSION = 'v20261209-0408' as const;

export const APP_VERSION_PATTERN = /^v\d{8}-\d{4}$/;

export function isValidAppVersion(version: string): boolean {
  return APP_VERSION_PATTERN.test(version);
}
