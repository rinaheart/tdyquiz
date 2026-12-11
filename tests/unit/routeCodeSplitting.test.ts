import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  CHUNK_RELOAD_STORAGE_KEY,
  ChunkRetryContext,
  RouteChunkErrorBoundary,
  RouteLoadingFallback,
  clearSafeChunkReloadMarker,
  isAttemptRoutePath,
  isChunkLoadError,
  lazyNamed,
  lazyWithRetry,
  trySafeChunkAutoReload,
} from '../../src/app/lazyRoute';

const require = createRequire(import.meta.url);
const babelParser = require('@babel/parser') as typeof import('@babel/parser');

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

const EXPECTED_LAZY_PAGES = [
  'OwnerDashboardPage',
  'TeacherDashboardPage',
  'SectionHubPage',
  'AuditLogPage',
  'TeacherAnalyticsPage',
  'AllowlistPage',
  'AccessRequestsPage',
  'QuestionBankPage',
  'OwnerSetupPage',
  'StudentDashboardPage',
  'CatalogPage',
  'WrongQuestionsPage',
  'BookmarksPage',
  'TopicPage',
  'AttemptPage',
  'ResultPage',
  'HistoryPage',
  'AccountPage',
] as const;

const EXPECTED_EAGER_PAGES = [
  'LoginPage',
  'PendingAccessPage',
  'NotFoundPage',
] as const;

const EXPECTED_ROUTE_PATHS = [
  '/',
  '/login',
  '/pending',
  '/student',
  '/catalog',
  '/practice',
  '/exam',
  '/wrong-questions',
  '/bookmarks',
  '/topic/:topicId',
  '/attempt/:attemptId',
  '/result/:attemptId',
  '/history',
  '/account',
  '/owner',
  '/owner/audit-logs',
  '/teacher',
  '/teacher/sections/:sectionId',
  '/teacher/analytics',
  '/teacher/allowlist',
  '/teacher/requests',
  '/teacher/questions',
  '/teacher/setup',
  '*',
] as const;

function parseTsxFile(relativePath: string) {
  const source = fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
  return babelParser.parse(source, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  });
}

function collectAstNodes(root: unknown, visitor: (node: any) => void): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (Array.isArray(current)) {
      for (const item of current) stack.push(item);
      continue;
    }
    const record = current as Record<string, unknown>;
    if (typeof record.type === 'string') {
      visitor(record);
    }
    for (const key of Object.keys(record)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue;
      stack.push(record[key]);
    }
  }
}

test('router.tsx splits exactly the 12 approved routes via lazyNamed and keeps core shell eager', () => {
  const routerAst = parseTsxFile('src/app/router.tsx');

  const staticImportedSpecifiers = new Map<string, string>();
  const lazyDeclarations = new Map<
    string,
    { importSource: string; exportName: string }
  >();
  const declaredFunctionNames = new Set<string>();
  const routePaths = new Set<string>();

  collectAstNodes(routerAst, (node) => {
    if (node.type === 'ImportDeclaration') {
      const source = node.source?.value;
      for (const spec of node.specifiers ?? []) {
        if (spec.local?.name) {
          staticImportedSpecifiers.set(spec.local.name, source);
        }
      }
    }

    if (node.type === 'FunctionDeclaration' && node.id?.name) {
      declaredFunctionNames.add(node.id.name);
    }

    if (
      node.type === 'VariableDeclarator' &&
      node.id?.type === 'Identifier' &&
      node.init?.type === 'CallExpression' &&
      node.init.callee?.type === 'Identifier' &&
      node.init.callee.name === 'lazyNamed'
    ) {
      const args = node.init.arguments ?? [];
      let dynamicSource = '';
      collectAstNodes(args[0], (inner) => {
        if (
          inner.type === 'CallExpression' &&
          inner.callee?.type === 'Import' &&
          inner.arguments?.[0]?.type === 'StringLiteral'
        ) {
          dynamicSource = inner.arguments[0].value;
        }
      });
      const exportArg =
        args[1]?.type === 'StringLiteral' ? args[1].value : '';
      lazyDeclarations.set(node.id.name, {
        importSource: dynamicSource,
        exportName: exportArg,
      });
    }

    if (
      node.type === 'JSXOpeningElement' &&
      node.name?.type === 'JSXIdentifier' &&
      node.name.name === 'Route'
    ) {
      for (const attr of node.attributes ?? []) {
        if (
          attr.type === 'JSXAttribute' &&
          attr.name?.name === 'path' &&
          attr.value?.type === 'StringLiteral'
        ) {
          routePaths.add(attr.value.value);
        }
      }
    }
  });

  assert.equal(
    lazyDeclarations.size,
    EXPECTED_LAZY_PAGES.length,
    `Expected exactly ${EXPECTED_LAZY_PAGES.length} lazyNamed routes, got ${lazyDeclarations.size}`,
  );

  for (const pageName of EXPECTED_LAZY_PAGES) {
    assert.equal(
      staticImportedSpecifiers.has(pageName),
      false,
      `${pageName} must NOT have a static import in src/app/router.tsx`,
    );
    const lazyInfo = lazyDeclarations.get(pageName);
    assert.ok(lazyInfo, `Missing lazyNamed declaration for ${pageName}`);
    assert.equal(
      lazyInfo.exportName,
      pageName,
      `lazyNamed exportName must match ${pageName}`,
    );
    assert.match(
      lazyInfo.importSource,
      /^\.\.\/pages\/(student|teacher)\//,
      `Expected dynamic import path under ../pages/(student|teacher)/ for ${pageName}, got ${lazyInfo.importSource}`,
    );
  }

  for (const eagerPage of EXPECTED_EAGER_PAGES) {
    assert.ok(
      staticImportedSpecifiers.has(eagerPage),
      `${eagerPage} must remain statically eager-loaded in src/app/router.tsx`,
    );
    assert.equal(
      lazyDeclarations.has(eagerPage),
      false,
      `${eagerPage} must NOT be lazy-loaded`,
    );
  }

  for (const guardFn of ['ProtectedRoute', 'RootRedirect', 'UnauthorizedView']) {
    assert.ok(
      declaredFunctionNames.has(guardFn),
      `${guardFn} must remain eager inside src/app/router.tsx`,
    );
  }

  assert.equal(
    routePaths.size,
    EXPECTED_ROUTE_PATHS.length,
    `Expected ${EXPECTED_ROUTE_PATHS.length} route entries, found ${routePaths.size}`,
  );
  for (const expectedPath of EXPECTED_ROUTE_PATHS) {
    assert.ok(
      routePaths.has(expectedPath),
      `Missing route entry "${expectedPath}" in src/app/router.tsx`,
    );
  }

  const appSource = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSource, /\bAppProviders\b/);
  assert.match(appSource, /\bAppErrorBoundary\b/);
  assert.match(appSource, /\bOfflineIndicator\b/);

  const mainSource = fs.readFileSync(
    path.join(REPO_ROOT, 'src/main.tsx'),
    'utf8',
  );
  assert.equal(
    mainSource.includes('vite:preloadError'),
    true,
    'src/main.tsx must wire vite:preloadError through trySafeChunkAutoReload',
  );
  assert.equal(
    mainSource.includes('trySafeChunkAutoReload'),
    true,
    'src/main.tsx must guard reloads with trySafeChunkAutoReload',
  );
});

test('trySafeChunkAutoReload never reloads during /attempt/ and prevents duplicate reload loops', () => {
  assert.equal(isAttemptRoutePath('/attempt/att-123'), true);
  assert.equal(isAttemptRoutePath('/attempt'), true);
  assert.equal(isAttemptRoutePath('/result/att-123'), false);
  assert.equal(isAttemptRoutePath('/teacher/analytics'), false);

  const memMap = new Map<string, string>();
  const storage = {
    getItem: (k: string) => memMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memMap.set(k, v);
    },
    removeItem: (k: string) => {
      memMap.delete(k);
    },
  };

  let reloadCount = 0;
  const reloadFn = () => {
    reloadCount += 1;
  };

  // Never reload inside /attempt/
  assert.equal(trySafeChunkAutoReload('/attempt/att-123', storage, reloadFn, 1_000_000), false);
  assert.equal(reloadCount, 0);

  // Reloads exactly once outside /attempt/
  assert.equal(trySafeChunkAutoReload('/result/att-123', storage, reloadFn, 1_000_000), true);
  assert.equal(reloadCount, 1);
  assert.ok(memMap.get(CHUNK_RELOAD_STORAGE_KEY)?.startsWith('/result/att-123|'));

  // Blocks immediate second reload on same route within cooldown
  assert.equal(
    trySafeChunkAutoReload('/result/att-123', storage, reloadFn, 1_000_000 + 5_000),
    false,
  );
  assert.equal(reloadCount, 1);

  // Clearing marker resets guard
  clearSafeChunkReloadMarker(storage);
  assert.equal(memMap.has(CHUNK_RELOAD_STORAGE_KEY), false);
  assert.equal(
    trySafeChunkAutoReload('/result/att-123', storage, reloadFn, 1_000_000 + 6_000),
    true,
  );
  assert.equal(reloadCount, 2);

  // Also allows reload after cooldown expires
  assert.equal(
    trySafeChunkAutoReload(
      '/result/att-123',
      storage,
      reloadFn,
      1_000_000 + 6_000 + CHUNK_RELOAD_COOLDOWN_MS + 1,
    ),
    true,
  );
  assert.equal(reloadCount, 3);
});

test('isChunkLoadError identifies dynamic chunk errors and rejects normal runtime errors', () => {
  const chunkErrorSamples: unknown[] = [
    Object.assign(new Error('Loading chunk 42 failed'), {
      name: 'ChunkLoadError',
    }),
    new TypeError('Failed to fetch dynamically imported module: https://app/assets/x.js'),
    new Error('Importing a module script failed.'),
    new Error('error loading dynamically imported module'),
    new Error('Loading CSS chunk styles-123 failed'),
    new Error('Unable to preload CSS for /assets/TopicPage.css'),
  ];

  for (const sample of chunkErrorSamples) {
    assert.equal(isChunkLoadError(sample), true);
  }

  const nonChunkSamples: unknown[] = [
    new ReferenceError('window is not defined'),
    new TypeError("Cannot read properties of undefined (reading 'id')"),
    new Error('Unexpected API validation error'),
    null,
    undefined,
    'string error',
  ];

  for (const sample of nonChunkSamples) {
    assert.equal(isChunkLoadError(sample), false);
  }
});

test('lazyWithRetry retries exactly once on chunk errors and never retries logic errors', async () => {
  let okAttempts = 0;
  const okResult = await lazyWithRetry(async () => {
    okAttempts++;
    return { status: 'ok' };
  });
  assert.equal(okAttempts, 1);
  assert.deepEqual(okResult, { status: 'ok' });

  let retrySuccessAttempts = 0;
  const retriedResult = await lazyWithRetry(
    async () => {
      retrySuccessAttempts++;
      if (retrySuccessAttempts === 1) {
        throw new TypeError(
          'Failed to fetch dynamically imported module: /assets/AttemptPage.js',
        );
      }
      return { recovered: true };
    },
    { retryDelayMs: 0 },
  );
  assert.equal(retrySuccessAttempts, 2);
  assert.deepEqual(retriedResult, { recovered: true });

  let doubleFailAttempts = 0;
  await assert.rejects(
    () =>
      lazyWithRetry(
        async () => {
          doubleFailAttempts++;
          throw new Error('Failed to fetch dynamically imported module');
        },
        { retryDelayMs: 0 },
      ),
    /Failed to fetch dynamically imported module/,
  );
  assert.equal(doubleFailAttempts, 2);

  let nonChunkAttempts = 0;
  await assert.rejects(
    () =>
      lazyWithRetry(
        async () => {
          nonChunkAttempts++;
          throw new ReferenceError('Missing local symbol');
        },
        { retryDelayMs: 0 },
      ),
    /Missing local symbol/,
  );
  assert.equal(nonChunkAttempts, 1);
});

test('lazyNamed, RouteLoadingFallback, and RouteChunkErrorBoundary preserve contract', () => {
  function DemoSamplePage(props: { title: string }) {
    return React.createElement('div', null, props.title);
  }

  const LazySample = lazyNamed(
    async () => ({ DemoSamplePage }),
    'DemoSamplePage',
  );
  assert.equal(LazySample.displayName, 'Lazy(DemoSamplePage)');

  const fallbackHtml = renderToStaticMarkup(
    React.createElement(RouteLoadingFallback, null),
  );
  assert.match(fallbackHtml, /bg-\[#F8FAF8\]/);
  assert.match(fallbackHtml, /role="status"/);
  assert.match(fallbackHtml, /aria-live="polite"/);
  assert.match(fallbackHtml, /Đang tải trang…/);

  const chunkDerived = RouteChunkErrorBoundary.getDerivedStateFromError(
    new Error('Failed to fetch dynamically imported module'),
  );
  assert.equal(chunkDerived.hasError, true);
  assert.equal(chunkDerived.isChunkError, true);

  const runtimeDerived = RouteChunkErrorBoundary.getDerivedStateFromError(
    new Error('State invariant mismatch'),
  );
  assert.equal(runtimeDerived.hasError, true);
  assert.equal(runtimeDerived.isChunkError, false);

  const boundaryInstance = new RouteChunkErrorBoundary({
    resetKey: '/attempt/abc',
    children: React.createElement('div', null, 'child'),
  });
  boundaryInstance.state = {
    hasError: true,
    isChunkError: true,
    message: 'Failed to fetch dynamically imported module',
    retryCount: 0,
  };
  const errorHtml = renderToStaticMarkup(boundaryInstance.render());
  assert.match(errorHtml, /Không thể tải trang/);
  assert.match(errorHtml, /Thử lại/);
  assert.match(errorHtml, /Tải lại trang/);
  assert.ok(ChunkRetryContext);
});
