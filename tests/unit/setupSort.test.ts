import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareViNatural,
  matchesVietnameseSearch,
  sortByCodeAbc,
  sortCourseLessonsAbc,
  sortCourseSectionsAbc,
  sortCoursesAbc,
  sortStudentClassesAbc,
  sortStudentsAbc,
  sortTeachersAbc,
} from '../../src/utils/setupSort';

test('sortStudentClassesAbc sorts Vietnamese class codes naturally ABC without mutating input', () => {
  const input = [
    { id: '3', code: 'YK24B', name: 'Y khoa 24B' },
    { id: '1', code: 'ĐD 19B', name: 'Điều dưỡng 19B' },
    { id: '4', code: 'YK24A', name: 'Y khoa 24A' },
    { id: '2', code: 'ĐD 19A', name: 'Điều dưỡng 19A' },
    { id: '5', code: 'YHDP 2', name: 'Y học dự phòng 2' },
    { id: '6', code: 'YHDP 10', name: 'Y học dự phòng 10' },
  ];
  const snapshot = input.map((i) => i.code);
  const sorted = sortStudentClassesAbc(input);

  assert.deepEqual(
    sorted.map((c) => c.code),
    ['ĐD 19A', 'ĐD 19B', 'YHDP 2', 'YHDP 10', 'YK24A', 'YK24B'],
  );
  // Input array remains unmodified
  assert.deepEqual(
    input.map((i) => i.code),
    snapshot,
  );
});

test('sortCoursesAbc and sortCourseSectionsAbc sort naturally by code then title/name', () => {
  const courses = sortCoursesAbc([
    { code: 'SLH-2026', title: 'Sinh lý học' },
    { code: 'DTH-THNCKH', title: 'Dịch tễ học & THNCKH' },
    { code: 'GPB-101', title: 'Giải phẫu bệnh' },
  ]);
  assert.deepEqual(
    courses.map((c) => c.code),
    ['DTH-THNCKH', 'GPB-101', 'SLH-2026'],
  );

  const sections = sortCourseSectionsAbc([
    { code: 'LHP-DTH-N10', name: 'Nhóm 10' },
    { code: 'LHP-DTH-N2', name: 'Nhóm 2' },
    { code: 'LHP-DTH-N1', name: 'Nhóm 1' },
    { code: 'LHP-ATTP-N1', name: 'ATTP Nhóm 1' },
  ]);
  assert.deepEqual(
    sections.map((s) => s.code),
    ['LHP-ATTP-N1', 'LHP-DTH-N1', 'LHP-DTH-N2', 'LHP-DTH-N10'],
  );
});

test('sortCourseLessonsAbc orders B01..B10 naturally', () => {
  const lessons = sortCourseLessonsAbc([
    { lessonCode: 'B10', lessonName: 'Tổng ôn', sortOrder: 10 },
    { lessonCode: 'B02', lessonName: 'Chỉ số đo lường', sortOrder: 2 },
    { lessonCode: 'B01', lessonName: 'Đại cương', sortOrder: 1 },
    { lessonCode: 'B09', lessonName: 'Thiết kế nghiên cứu', sortOrder: 9 },
  ]);
  assert.deepEqual(
    lessons.map((l) => l.lessonCode),
    ['B01', 'B02', 'B09', 'B10'],
  );
});

test('sortStudentsAbc sorts Vietnamese students by given name (Tên) then family/middle name (Họ lót)', () => {
  const students = sortStudentsAbc([
    { fullName: 'Phạm Phong Chương', firstName: 'Chương', lastName: 'Phạm Phong', studentCode: '241010003' },
    { fullName: 'Trần Thị Bình', firstName: 'Bình', lastName: 'Trần Thị', studentCode: '241010002' },
    { fullName: 'Nguyễn Văn An', firstName: 'An', lastName: 'Nguyễn Văn', studentCode: '241010005' },
    { fullName: 'Lê Hoàng An', firstName: 'An', lastName: 'Lê Hoàng', studentCode: '241010001' },
    { fullName: 'Nguyễn Thị Kim Ân', firstName: 'Ân', lastName: 'Nguyễn Thị Kim', studentCode: '241010004' },
  ]);
  assert.deepEqual(
    students.map((s) => s.fullName),
    [
      'Lê Hoàng An',
      'Nguyễn Văn An',
      'Nguyễn Thị Kim Ân',
      'Trần Thị Bình',
      'Phạm Phong Chương',
    ],
  );
});

test('sortTeachersAbc sorts Vietnamese teachers by given name ignoring academic title prefix', () => {
  const teachers = sortTeachersAbc([
    { displayName: 'PGS.TS. Nguyễn Minh Tuấn', email: 'tuan@campus.edu.vn' },
    { displayName: 'ThS. Trần Thị Lan', email: 'lan@campus.edu.vn' },
    { displayName: 'TS. Lê Quốc Bảo', email: 'bao@campus.edu.vn' },
  ]);
  assert.deepEqual(
    teachers.map((t) => t.displayName),
    [
      'TS. Lê Quốc Bảo',
      'ThS. Trần Thị Lan',
      'PGS.TS. Nguyễn Minh Tuấn',
    ],
  );
});

test('compareViNatural, sortByCodeAbc, and matchesVietnameseSearch handle empty strings and diacritics', () => {
  assert.equal(compareViNatural('', 'A'), 1);
  assert.equal(compareViNatural('A', ''), -1);
  assert.deepEqual(
    sortByCodeAbc([{ code: 'YK24' }, { code: 'ĐD 19A' }]).map((x) => x.code),
    ['ĐD 19A', 'YK24'],
  );

  assert.equal(matchesVietnameseSearch(['ĐD 19A', 'Điều dưỡng 19A'], 'dd 19'), true);
  assert.equal(matchesVietnameseSearch(['Dịch tễ học & THNCKH'], 'dich te'), true);
  assert.equal(matchesVietnameseSearch(['Nguyễn Thị Kim Ân'], 'kim an'), true);
  assert.equal(matchesVietnameseSearch(['LHP-DTH-N1'], 'sinh ly'), false);
});
