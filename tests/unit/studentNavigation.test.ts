import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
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

test('TEACHER_NAV keeps original items plus desktopOnly Tiến độ ôn tập item', () => {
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
        label: 'Tổng quan',
        desktopOnly: false,
      },
      {
        id: 'teacher-analytics',
        to: '/teacher/analytics',
        label: 'Tiến độ ôn tập',
        desktopOnly: true,
      },
      {
        id: 'teacher-allowlist',
        to: '/teacher/allowlist',
        label: 'Accept List',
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
        id: 'teacher-setup',
        to: '/teacher/setup',
        label: 'Thiết lập lớp & học phần',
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
