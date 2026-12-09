import type {
  Course,
  CourseLesson,
  CourseSection,
  DemoClass,
  StudentClass,
} from '../types/domain';

const viNaturalCollator = new Intl.Collator('vi', {
  numeric: true,
  sensitivity: 'base',
});

export function compareViNatural(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const left = (a ?? '').trim();
  const right = (b ?? '').trim();
  if (left === right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return viNaturalCollator.compare(left, right);
}

export function extractVietnameseNameSortKey(input: {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  displayName?: string | null;
}): { givenName: string; familyMiddle: string; full: string } {
  const full = (input.fullName ?? input.displayName ?? '').trim().replace(/\s+/g, ' ');
  const explicitFirst = (input.firstName ?? '').trim();
  const explicitLast = (input.lastName ?? '').trim();

  if (explicitFirst) {
    return {
      givenName: explicitFirst,
      familyMiddle: explicitLast,
      full: full || `${explicitLast} ${explicitFirst}`.trim(),
    };
  }

  if (!full) {
    return { givenName: '', familyMiddle: '', full: '' };
  }

  const parts = full.split(' ');
  if (parts.length === 1) {
    return { givenName: parts[0], familyMiddle: '', full };
  }
  const givenName = parts[parts.length - 1];
  const familyMiddle = parts.slice(0, -1).join(' ');
  return { givenName, familyMiddle, full };
}

export function sortStudentClassesAbc<
  T extends Pick<StudentClass, 'code' | 'name'>,
>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => compareViNatural(a.code, b.code) || compareViNatural(a.name, b.name),
  );
}

export function sortCoursesAbc<T extends Pick<Course, 'code' | 'title'>>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (a, b) => compareViNatural(a.code, b.code) || compareViNatural(a.title, b.title),
  );
}

export function sortCourseSectionsAbc<
  T extends Pick<CourseSection, 'code' | 'name'>,
>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => compareViNatural(a.code, b.code) || compareViNatural(a.name, b.name),
  );
}

export function sortCourseLessonsAbc<
  T extends Pick<CourseLesson, 'lessonCode' | 'lessonName' | 'sortOrder'>,
>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) =>
      compareViNatural(a.lessonCode, b.lessonCode) ||
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      compareViNatural(a.lessonName, b.lessonName),
  );
}

export function sortDemoClassesAbc<T extends Pick<DemoClass, 'code' | 'name'>>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (a, b) => compareViNatural(a.code, b.code) || compareViNatural(a.name, b.name),
  );
}

export function sortByCodeAbc<T extends { code: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => compareViNatural(a.code, b.code));
}

export function sortStudentsAbc<
  T extends {
    firstName?: string | null;
    lastName?: string | null;
    fullName: string;
    studentCode?: string | null;
    email?: string | null;
  },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const ka = extractVietnameseNameSortKey(a);
    const kb = extractVietnameseNameSortKey(b);
    return (
      compareViNatural(ka.givenName, kb.givenName) ||
      compareViNatural(ka.familyMiddle, kb.familyMiddle) ||
      compareViNatural(a.studentCode, b.studentCode) ||
      compareViNatural(a.email, b.email)
    );
  });
}

export function sortTeachersAbc<
  T extends {
    displayName: string;
    email: string;
  },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const ka = extractVietnameseNameSortKey({ displayName: a.displayName });
    const kb = extractVietnameseNameSortKey({ displayName: b.displayName });
    return (
      compareViNatural(ka.givenName, kb.givenName) ||
      compareViNatural(ka.full, kb.full) ||
      compareViNatural(a.email, b.email)
    );
  });
}

export function foldVietnameseText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function matchesVietnameseSearch(
  fields: ReadonlyArray<string | null | undefined>,
  rawQuery: string,
): boolean {
  const query = foldVietnameseText(rawQuery);
  if (!query) return true;
  const combined = fields
    .filter((f): f is string => Boolean(f))
    .map(foldVietnameseText)
    .join(' ');
  return combined.includes(query);
}
