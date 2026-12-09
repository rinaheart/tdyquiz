import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as attemptRepo from '../../worker/repositories/attemptRepository';
import * as businessBarrel from '../../worker/repositories/businessRepository';
import * as sharedRepo from '../../worker/repositories/businessRepositoryShared';
import * as classAccessRepo from '../../worker/repositories/classAccessRepository';
import * as questionBankRepo from '../../worker/repositories/questionBankRepository';

const REPO_INTERNAL_SHARED_EXPORTS = new Set([
  'CANONICAL_SBA_OPTION_IDS',
  'assertClassManagePermission',
  'assertTeacherCourseManagePermission',
  'assertTeacherTopicManagePermission',
  'resolveAccessibleCourseIds',
]);

test('businessRepository barrel re-exports all public symbols from domain repository modules', () => {
  const barrelKeys = new Set(Object.keys(businessBarrel));

  for (const key of Object.keys(classAccessRepo)) {
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing classAccessRepository export "${key}" in businessRepository barrel`,
    );
  }

  for (const key of Object.keys(questionBankRepo)) {
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing questionBankRepository export "${key}" in businessRepository barrel`,
    );
  }

  for (const key of Object.keys(attemptRepo)) {
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing attemptRepository export "${key}" in businessRepository barrel`,
    );
  }

  for (const key of Object.keys(sharedRepo)) {
    if (REPO_INTERNAL_SHARED_EXPORTS.has(key)) continue;
    assert.equal(
      barrelKeys.has(key),
      true,
      `Missing businessRepositoryShared public export "${key}" in businessRepository barrel`,
    );
  }
});

test('repository layout keeps docs categorized, student pages grouped, authSession in worker/auth, and no temp aistudio assets', () => {
  const root = process.cwd();

  // 1. docs/ root contains only README.md and approved categorized subdirectories
  const docsEntries = fs.readdirSync(path.join(root, 'docs'), { withFileTypes: true });
  const docsRootFiles = docsEntries
    .filter((e) => !e.isDirectory() && e.name !== 'antislop.md')
    .map((e) => e.name);
  assert.deepEqual(docsRootFiles, ['README.md']);
  assert.equal(fs.existsSync(path.join(root, 'docs/README.md')), true);
  assert.equal(
    fs.existsSync(path.join(root, 'docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(root, 'docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(root, 'docs/stitch_tdyquiz_uiux_redesign/README.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(root, 'stitch_tdyquiz_uiux_redesign')),
    false,
  );
  for (const dir of [
    'architecture',
    'archive',
    'go-live',
    'runbooks',
    'stitch_tdyquiz_uiux_redesign',
    'templates',
  ]) {
    assert.equal(
      fs.existsSync(path.join(root, 'docs', dir)),
      true,
      `Expected docs/${dir} directory to exist`,
    );
  }

  // 2. Local markdown links in README.md, docs/README.md, and Stitch README resolve to existing files
  for (const mdRel of [
    'README.md',
    'docs/README.md',
    'docs/stitch_tdyquiz_uiux_redesign/README.md',
  ]) {
    const mdFull = path.join(root, mdRel);
    const mdDir = path.dirname(mdFull);
    const content = fs.readFileSync(mdFull, 'utf-8');
    const links = content.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g);
    for (const match of links) {
      const target = match[1];
      if (/^(https?:|mailto:|tel:|#)/i.test(target)) continue;
      const resolvedTarget = path.resolve(
        mdDir,
        decodeURIComponent(target.split('#')[0].split('?')[0]),
      );
      assert.equal(
        fs.existsSync(resolvedTarget),
        true,
        `Broken markdown link in ${mdRel}: ${target}`,
      );
    }
  }

  // 3. authSession lives under worker/auth/ and not at worker root
  assert.equal(fs.existsSync(path.join(root, 'worker/auth/authSession.ts')), true);
  assert.equal(fs.existsSync(path.join(root, 'worker/authSession.ts')), false);

  // 4. Student pages live under src/pages/student/ and not directly under src/pages/
  for (const page of [
    'AttemptPage.tsx',
    'CatalogPage.tsx',
    'HistoryPage.tsx',
    'ResultPage.tsx',
    'StudentDashboardPage.tsx',
    'TopicPage.tsx',
  ]) {
    assert.equal(fs.existsSync(path.join(root, 'src/pages/student', page)), true);
    assert.equal(fs.existsSync(path.join(root, 'src/pages', page)), false);
  }

  // 5. Temp aistudio upload folder and unused devDependencies are removed
  assert.equal(fs.existsSync(path.join(root, 'public/assets/aistudio')), false);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as {
    devDependencies?: Record<string, string>;
  };
  assert.equal(pkg.devDependencies?.autoprefixer, undefined);
  assert.equal(pkg.devDependencies?.esbuild, undefined);
});
