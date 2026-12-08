import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STUDENT_NAV,
  TEACHER_NAV,
  isNavItemActive,
} from '../../src/components/layout/AppShell';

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

test('TEACHER_NAV remains untouched with its 6 original navigation items', () => {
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
