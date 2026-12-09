import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  OWNER_NAV,
  STUDENT_NAV,
  TEACHER_NAV,
  isNavItemActive,
} from '../../src/components/layout/AppShell';
import { isWorkflowAuditPanelVisibleRole } from '../../src/components/common/StudentWorkflowAuditPanel';

test('STUDENT_NAV separates Ôn tập and Kiểm tra as independent top-level items without Khóa học parent', () => {
  assert.equal(STUDENT_NAV.length, 4);
  assert.deepEqual(
    STUDENT_NAV.map((item) => ({
      id: item.id,
      to: item.to,
      label: item.label,
      mobileLabel: item.mobileLabel,
    })),
    [
      {
        id: 'student-dashboard',
        to: '/student',
        label: 'Tổng quan',
        mobileLabel: 'Tổng quan',
      },
      {
        id: 'catalog-practice',
        to: '/catalog?mode=practice',
        label: 'Ôn tập',
        mobileLabel: 'Ôn tập',
      },
      {
        id: 'catalog-exam',
        to: '/catalog?mode=exam',
        label: 'Kiểm tra',
        mobileLabel: 'Kiểm tra',
      },
      {
        id: 'student-history',
        to: '/history',
        label: 'Lịch sử làm bài',
        mobileLabel: 'Lịch sử',
      },
    ],
  );

  // Distinct icon components across all 4 Student items
  const uniqueIcons = new Set(STUDENT_NAV.map((item) => item.icon));
  assert.equal(uniqueIcons.size, 4);

  // None of the Student labels or mobileLabels contain "Khóa học" or nested grouping props
  for (const item of STUDENT_NAV) {
    assert.equal(item.label.includes('Khóa học'), false);
    assert.equal(item.mobileLabel.includes('Khóa học'), false);
    assert.equal(item.desktopOnly, undefined);
    assert.equal('groupLabel' in item, false);
    assert.equal('isSubItem' in item, false);
  }
});

test('OWNER_NAV and TEACHER_NAV are strictly separated (AD-1) and Teacher keeps Tiến độ on mobile', () => {
  assert.deepEqual(
    OWNER_NAV.map((item) => ({
      id: item.id,
      to: item.to,
      desktopOnly: Boolean(item.desktopOnly),
    })),
    [
      { id: 'owner-dashboard', to: '/owner', desktopOnly: false },
      { id: 'owner-setup', to: '/teacher/setup', desktopOnly: false },
      { id: 'owner-questions', to: '/teacher/questions', desktopOnly: false },
      { id: 'owner-analytics', to: '/teacher/analytics', desktopOnly: false },
      { id: 'owner-requests', to: '/teacher/requests', desktopOnly: false },
      { id: 'owner-allowlist', to: '/teacher/allowlist', desktopOnly: true },
      { id: 'owner-audit-logs', to: '/owner/audit-logs', desktopOnly: true },
    ],
  );

  assert.deepEqual(
    TEACHER_NAV.map((item) => ({
      id: item.id,
      to: item.to,
      label: item.label,
      desktopOnly: Boolean(item.desktopOnly),
    })),
    [
      {
        id: 'teacher-dashboard',
        to: '/teacher',
        label: 'Lớp của tôi',
        desktopOnly: false,
      },
      {
        id: 'teacher-analytics',
        to: '/teacher/analytics',
        label: 'Tiến độ ôn tập',
        desktopOnly: false,
      },
      {
        id: 'teacher-requests',
        to: '/teacher/requests',
        label: 'Yêu cầu chờ duyệt',
        desktopOnly: false,
      },
      {
        id: 'teacher-questions',
        to: '/teacher/questions',
        label: 'Ngân hàng câu hỏi',
        desktopOnly: false,
      },
      {
        id: 'teacher-catalog',
        to: '/catalog?mode=practice',
        label: 'Xem khóa học',
        desktopOnly: true,
      },
    ],
  );

  // Teacher mobile bottom nav has exactly 4 items and excludes Owner-only Setup/Allowlist/Audit
  const teacherMobileItems = TEACHER_NAV.filter((item) => !item.desktopOnly);
  assert.equal(teacherMobileItems.length, 4);
  assert.equal(
    TEACHER_NAV.some((item) => item.to === '/teacher/setup' || item.to === '/teacher/allowlist' || item.to === '/owner/audit-logs'),
    false,
  );

  // Active state routing checks for Owner & Teacher routes
  assert.equal(isNavItemActive('owner-dashboard', '/owner', ''), true);
  assert.equal(isNavItemActive('owner-audit-logs', '/owner/audit-logs', ''), true);
  assert.equal(isNavItemActive('teacher-dashboard', '/teacher', ''), true);
  assert.equal(isNavItemActive('teacher-dashboard', '/teacher/sections/sec-1', ''), true);
  assert.equal(isNavItemActive('teacher-analytics', '/teacher/analytics', ''), true);
});

test('isNavItemActive activates strictly one matching Student tab based on pathname and mode query', () => {
  const activeIdsFor = (pathname: string, search = '') =>
    STUDENT_NAV.filter((item) =>
      isNavItemActive(item.id, pathname, search),
    ).map((item) => item.id);

  assert.deepEqual(activeIdsFor('/student'), ['student-dashboard']);
  assert.deepEqual(activeIdsFor('/catalog', '?mode=practice'), [
    'catalog-practice',
  ]);
  assert.deepEqual(
    activeIdsFor('/catalog', '?mode=practice&courseId=crs-research'),
    ['catalog-practice'],
  );
  assert.deepEqual(activeIdsFor('/catalog'), ['catalog-practice']);
  assert.deepEqual(activeIdsFor('/practice'), ['catalog-practice']);
  assert.deepEqual(activeIdsFor('/topic/topic-vars-design'), [
    'catalog-practice',
  ]);

  assert.deepEqual(activeIdsFor('/catalog', '?mode=exam'), ['catalog-exam']);
  assert.deepEqual(
    activeIdsFor('/catalog', '?mode=exam&courseId=crs-research'),
    ['catalog-exam'],
  );
  assert.deepEqual(activeIdsFor('/catalog', '?mode=EXAM'), ['catalog-exam']);
  assert.deepEqual(activeIdsFor('/exam'), ['catalog-exam']);

  assert.deepEqual(activeIdsFor('/history'), ['student-history']);
  assert.deepEqual(activeIdsFor('/result/att-123'), ['student-history']);

  assert.deepEqual(activeIdsFor('/account'), []);
  assert.deepEqual(activeIdsFor('/attempt/att-123'), []);
});

test('StudentWorkflowAuditPanel is restricted strictly to owner and teacher and excluded from student pages', () => {
  assert.equal(isWorkflowAuditPanelVisibleRole('owner'), true);
  assert.equal(isWorkflowAuditPanelVisibleRole('teacher'), true);
  assert.equal(isWorkflowAuditPanelVisibleRole('student'), false);
  assert.equal(isWorkflowAuditPanelVisibleRole(null), false);
  assert.equal(isWorkflowAuditPanelVisibleRole(undefined), false);

  const pendingSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/PendingAccessPage.tsx'),
    'utf8',
  );
  const studentDashSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/student/StudentDashboardPage.tsx'),
    'utf8',
  );
  const ownerSetupSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/teacher/OwnerSetupPage.tsx'),
    'utf8',
  );

  assert.equal(pendingSource.includes('StudentWorkflowAuditPanel'), false);
  assert.equal(studentDashSource.includes('StudentWorkflowAuditPanel'), false);
  assert.equal(ownerSetupSource.includes('StudentWorkflowAuditPanel'), true);
});

test('CatalogPage omits top-of-content Ôn tập | Kiểm tra mode switcher bar', () => {
  const catalogSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/student/CatalogPage.tsx'),
    'utf8',
  );
  assert.equal(catalogSource.includes('catalog-tab-practice'), false);
  assert.equal(catalogSource.includes('catalog-tab-exam'), false);
  assert.equal(catalogSource.includes('Phân mục Khóa học'), false);
});

test('LoginPage aligns with Stitch mobile_chung_01 & desktop_chung_01 sign-in layout', () => {
  const loginSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/LoginPage.tsx'),
    'utf8',
  );
  assert.equal(loginSource.includes('max-w-md'), true);
  assert.equal(loginSource.includes('md:max-w-lg'), true);
  assert.equal(loginSource.includes('h-20 w-20'), true);
  assert.equal(loginSource.includes('md:h-24 md:w-24'), true);
  assert.equal(
    loginSource.includes('Chỉ dành cho tài khoản được giảng viên cấp quyền'),
    false,
  );
});

test('APP_VERSION follows v[yyyyMMdd]-[HHmm] format from a single source and is rendered in LoginPage and AccountPage', async () => {
  const { APP_VERSION, isValidAppVersion } = await import('../../shared/version');
  const frontendReExport = await import('../../src/constants/version');

  assert.equal(isValidAppVersion(APP_VERSION), true);
  assert.match(APP_VERSION, /^v\d{8}-\d{4}$/);
  assert.equal(frontendReExport.APP_VERSION, APP_VERSION);

  const loginSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/LoginPage.tsx'),
    'utf8',
  );
  const accountSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/student/AccountPage.tsx'),
    'utf8',
  );

  assert.equal(loginSource.includes('APP_VERSION'), true);
  assert.equal(loginSource.includes('data-testid="app-version-info"'), true);
  assert.equal(accountSource.includes('APP_VERSION'), true);
  assert.equal(accountSource.includes('data-testid="app-version-info"'), true);
});

test('User avatar uses TdyUserAvatar matching TdyQuizLogo concentric double-ring SVG style and h-9 w-9 dimensions', () => {
  const logoSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/common/TdyQuizLogo.tsx'),
    'utf8',
  );
  const appShellSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/layout/AppShell.tsx'),
    'utf8',
  );
  const accountSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/student/AccountPage.tsx'),
    'utf8',
  );

  assert.equal(logoSource.includes('export function TdyUserAvatar'), true);
  assert.equal(appShellSource.includes('TdyUserAvatar'), true);
  assert.equal(accountSource.includes('TdyUserAvatar'), true);
  assert.equal(
    appShellSource.includes('border-2 border-[#00443E] bg-transparent'),
    false,
  );
  assert.equal(
    accountSource.includes('border-2 border-[#00443E] bg-transparent'),
    false,
  );
  assert.equal(appShellSource.includes('data-testid="demo-mode-badge-desktop"'), true);
  assert.equal(appShellSource.includes('data-testid="demo-mode-badge-mobile"'), true);
  assert.equal(appShellSource.includes('Demo Mode'), true);
});


