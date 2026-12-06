import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildPopulatedWranglerConfig,
  parseD1CreateDatabaseId,
  parseD1ListJson,
  parseSetupRemoteD1Args,
  resolveFirebaseProjectIdForEnv,
  runSetupRemoteD1,
  type CommandResult,
  type WranglerRunner,
} from '../../scripts/setupRemoteD1';
import {
  stripJsonComments,
  validateCrossEnvironmentRateLimitIsolation,
  validateWranglerProductionConfig,
  validateWranglerStagingConfig,
  type WranglerConfigShape,
} from '../../scripts/verifyDeploymentConfig';

function makeTempWorkspace(t: test.TestContext): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdyquiz-d1-setup-'));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const repoRoot = process.cwd();
  fs.copyFileSync(
    path.join(repoRoot, 'wrangler.production.jsonc.example'),
    path.join(dir, 'wrangler.production.jsonc.example'),
  );
  fs.copyFileSync(
    path.join(repoRoot, 'wrangler.staging.jsonc.example'),
    path.join(dir, 'wrangler.staging.jsonc.example'),
  );
  return dir;
}

test('parseSetupRemoteD1Args parses defaults and explicit flags', () => {
  const prodDefault = parseSetupRemoteD1Args([]);
  assert.deepEqual(prodDefault, {
    targetEnv: 'production',
    databaseName: 'tdyquiz-prod',
    applyMigrations: false,
    dryRun: false,
  });

  const stagingFlags = parseSetupRemoteD1Args([
    '--staging',
    '--db-name=custom-staging-db',
    '--database-id=99999999-8888-4777-8666-555555555555',
    '--firebase-project-id=tdyquiz-staging-42',
    '--location=apac',
    '--apply-migrations',
    '--dry-run',
  ]);
  assert.deepEqual(stagingFlags, {
    targetEnv: 'staging',
    databaseName: 'custom-staging-db',
    databaseId: '99999999-8888-4777-8666-555555555555',
    firebaseProjectId: 'tdyquiz-staging-42',
    location: 'apac',
    applyMigrations: true,
    dryRun: true,
  });

  const envFlag = parseSetupRemoteD1Args(['--env=staging']);
  assert.equal(envFlag.targetEnv, 'staging');
  assert.equal(envFlag.databaseName, 'tdyquiz-staging');
});

test('resolveFirebaseProjectIdForEnv respects precedence and rejects placeholders', (t) => {
  const dir = makeTempWorkspace(t);
  fs.writeFileSync(
    path.join(dir, '.env.production-app.local'),
    'VITE_FIREBASE_PROJECT_ID=tdyquiz-from-env-file\n',
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'firebase-applet-config.json'),
    JSON.stringify({ projectId: 'tdyquiz-from-applet-json' }),
    'utf8',
  );

  // Explicit CLI flag wins over env and files
  assert.equal(
    resolveFirebaseProjectIdForEnv({
      targetEnv: 'production',
      explicitProjectId: 'tdyquiz-explicit',
      env: { FIREBASE_PROJECT_ID: 'tdyquiz-env', VITE_FIREBASE_PROJECT_ID: 'tdyquiz-vite' },
      cwd: dir,
    }),
    'tdyquiz-explicit',
  );

  // Environment variable wins over files
  assert.equal(
    resolveFirebaseProjectIdForEnv({
      targetEnv: 'production',
      env: { FIREBASE_PROJECT_ID: 'tdyquiz-env' },
      cwd: dir,
    }),
    'tdyquiz-env',
  );

  // Falls back to .env.production-app.local before firebase-applet-config.json
  assert.equal(
    resolveFirebaseProjectIdForEnv({
      targetEnv: 'production',
      env: {},
      cwd: dir,
    }),
    'tdyquiz-from-env-file',
  );

  // Falls back to firebase-applet-config.json when .env.production-app.local is absent
  fs.unlinkSync(path.join(dir, '.env.production-app.local'));
  assert.equal(
    resolveFirebaseProjectIdForEnv({
      targetEnv: 'production',
      env: {},
      cwd: dir,
    }),
    'tdyquiz-from-applet-json',
  );

  // Staging reads .env.staging-app.local and ignores production files
  fs.writeFileSync(
    path.join(dir, '.env.staging-app.local'),
    'VITE_FIREBASE_PROJECT_ID="tdyquiz-staging-real"\n',
    'utf8',
  );
  assert.equal(
    resolveFirebaseProjectIdForEnv({
      targetEnv: 'staging',
      env: {},
      cwd: dir,
    }),
    'tdyquiz-staging-real',
  );

  // Rejects placeholders
  assert.throws(
    () =>
      resolveFirebaseProjectIdForEnv({
        targetEnv: 'production',
        explicitProjectId: 'ci-dummy',
        env: {},
        cwd: dir,
      }),
    /placeholder/i,
  );
  assert.throws(
    () =>
      resolveFirebaseProjectIdForEnv({
        targetEnv: 'staging',
        explicitProjectId: '<REPLACE_WITH_STAGING_PROJECT>',
        env: {},
        cwd: dir,
      }),
    /placeholder/i,
  );
});

test('parseD1ListJson and parseD1CreateDatabaseId handle Wrangler JSON and human output', () => {
  const sampleUuid = '11111111-2222-4333-8444-555555555555';
  const listStdout = `
 ⛅️ wrangler 4.10.0
[
  { "uuid": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", "name": "other-db" },
  { "uuid": "${sampleUuid}", "name": "tdyquiz-prod" }
]
`;
  assert.equal(parseD1ListJson(listStdout, 'tdyquiz-prod'), sampleUuid);
  assert.equal(parseD1ListJson(listStdout, 'missing-db'), null);

  const humanCreateOutput = `
✅ Successfully created DB 'tdyquiz-prod' in region APAC
Created your new D1 database.

{
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "tdyquiz-prod",
      "database_id": "${sampleUuid}"
    }
  ]
}
`;
  assert.equal(parseD1CreateDatabaseId(humanCreateOutput), sampleUuid);
  assert.equal(
    parseD1CreateDatabaseId(JSON.stringify({ result: { uuid: sampleUuid } })),
    sampleUuid,
  );
  assert.equal(parseD1CreateDatabaseId('no uuid here'), null);
});

test('runSetupRemoteD1 fails cleanly without mutations when Wrangler is not logged in', (t) => {
  const dir = makeTempWorkspace(t);
  const calls: string[][] = [];
  const runner: WranglerRunner = (args): CommandResult => {
    calls.push(args);
    return {
      exitCode: 1,
      stdout: '',
      stderr: 'You are not authenticated. Please run `wrangler login`.',
    };
  };

  assert.throws(
    () =>
      runSetupRemoteD1(
        {
          targetEnv: 'production',
          databaseName: 'tdyquiz-prod',
          firebaseProjectId: 'tdyquiz',
          applyMigrations: true,
          dryRun: false,
        },
        { cwd: dir, env: {}, runWrangler: runner },
      ),
    /wrangler login/i,
  );

  assert.deepEqual(calls, [['whoami']]);
  assert.equal(fs.existsSync(path.join(dir, 'wrangler.production.jsonc')), false);
});

test('runSetupRemoteD1 reuses existing D1 database from d1 list without recreating', (t) => {
  const dir = makeTempWorkspace(t);
  const existingUuid = '12345678-1234-4123-8123-1234567890ab';
  const calls: string[][] = [];

  const runner: WranglerRunner = (args): CommandResult => {
    calls.push(args);
    if (args[0] === 'whoami') {
      return { exitCode: 0, stdout: 'Logged in as owner@tdy.io.vn', stderr: '' };
    }
    if (args[0] === 'd1' && args[1] === 'list') {
      return {
        exitCode: 0,
        stdout: JSON.stringify([{ uuid: existingUuid, name: 'tdyquiz-prod' }]),
        stderr: '',
      };
    }
    throw new Error(`Unexpected wrangler call: ${args.join(' ')}`);
  };

  const summary = runSetupRemoteD1(
    {
      targetEnv: 'production',
      databaseName: 'tdyquiz-prod',
      firebaseProjectId: 'tdyquiz',
      applyMigrations: false,
      dryRun: false,
    },
    { cwd: dir, env: {}, runWrangler: runner },
  );

  assert.equal(summary.status, 'PASS');
  assert.equal(summary.databaseCreated, false);
  assert.equal(summary.databaseId, existingUuid);
  assert.equal(summary.migrationsApplied, false);
  assert.deepEqual(calls, [['whoami'], ['d1', 'list', '--json']]);

  const outputPath = path.join(dir, 'wrangler.production.jsonc');
  assert.equal(fs.existsSync(outputPath), true);
  const parsed = JSON.parse(stripJsonComments(fs.readFileSync(outputPath, 'utf8'))) as WranglerConfigShape;
  assert.equal(parsed.d1_databases?.[0]?.database_id, existingUuid);
  assert.equal(parsed.d1_databases?.[0]?.database_name, 'tdyquiz-prod');
  assert.equal(parsed.vars?.FIREBASE_PROJECT_ID, 'tdyquiz');
  assert.equal(parsed.vars?.REQUIRE_RATE_LIMITS, 'true');
  assert.equal('INITIAL_OWNER_EMAIL' in (parsed.vars ?? {}), false);
  assert.equal(validateWranglerProductionConfig(parsed, { isTemplate: false }).valid, true);
});

test('runSetupRemoteD1 creates new D1 database with location and applies migrations when requested', (t) => {
  const dir = makeTempWorkspace(t);
  const createdUuid = '87654321-4321-4321-8321-ba0987654321';
  const calls: string[][] = [];

  const runner: WranglerRunner = (args): CommandResult => {
    calls.push(args);
    if (args[0] === 'whoami') {
      return { exitCode: 0, stdout: 'Authenticated', stderr: '' };
    }
    if (args[0] === 'd1' && args[1] === 'list') {
      return { exitCode: 0, stdout: '[]', stderr: '' };
    }
    if (args[0] === 'd1' && args[1] === 'create') {
      return {
        exitCode: 0,
        stdout: `[[d1_databases]]\n"database_id": "${createdUuid}"`,
        stderr: '',
      };
    }
    if (args[0] === 'd1' && args[1] === 'migrations' && args[2] === 'apply') {
      return { exitCode: 0, stdout: 'Applied 4 migrations', stderr: '' };
    }
    throw new Error(`Unexpected wrangler call: ${args.join(' ')}`);
  };

  const summary = runSetupRemoteD1(
    {
      targetEnv: 'production',
      databaseName: 'tdyquiz-prod',
      firebaseProjectId: 'tdyquiz',
      location: 'apac',
      applyMigrations: true,
      dryRun: false,
    },
    { cwd: dir, env: {}, runWrangler: runner },
  );

  assert.equal(summary.databaseCreated, true);
  assert.equal(summary.databaseId, createdUuid);
  assert.equal(summary.migrationsApplied, true);
  assert.deepEqual(calls, [
    ['whoami'],
    ['d1', 'list', '--json'],
    ['d1', 'create', 'tdyquiz-prod', '--location', 'apac'],
    [
      'd1',
      'migrations',
      'apply',
      'tdyquiz-prod',
      '--remote',
      '--config',
      'wrangler.production.jsonc',
      '-y',
    ],
  ]);
});

test('runSetupRemoteD1 configures staging config with disjoint rate-limit namespaces', (t) => {
  const dir = makeTempWorkspace(t);
  const stagingUuid = 'abcdef12-3456-4789-8abc-def123456789';

  const runner: WranglerRunner = (args): CommandResult => {
    if (args[0] === 'whoami') {
      return { exitCode: 0, stdout: 'OK', stderr: '' };
    }
    if (args[0] === 'd1' && args[1] === 'list') {
      return { exitCode: 0, stdout: '[]', stderr: '' };
    }
    if (args[0] === 'd1' && args[1] === 'create') {
      return { exitCode: 0, stdout: JSON.stringify({ uuid: stagingUuid }), stderr: '' };
    }
    throw new Error(`Unexpected wrangler call: ${args.join(' ')}`);
  };

  const summary = runSetupRemoteD1(
    {
      targetEnv: 'staging',
      databaseName: 'tdyquiz-staging',
      firebaseProjectId: 'tdyquiz-staging',
      applyMigrations: false,
      dryRun: false,
    },
    { cwd: dir, env: {}, runWrangler: runner },
  );

  assert.equal(summary.targetEnv, 'staging');
  assert.equal(summary.configPath, 'wrangler.staging.jsonc');

  const stagingParsed = JSON.parse(
    stripJsonComments(fs.readFileSync(path.join(dir, 'wrangler.staging.jsonc'), 'utf8')),
  ) as WranglerConfigShape;
  const prodTemplate = JSON.parse(
    stripJsonComments(fs.readFileSync(path.join(dir, 'wrangler.production.jsonc.example'), 'utf8')),
  ) as WranglerConfigShape;

  assert.equal(validateWranglerStagingConfig(stagingParsed, { isTemplate: false }).valid, true);
  assert.deepEqual(
    validateCrossEnvironmentRateLimitIsolation(prodTemplate, stagingParsed, 'production', 'staging'),
    [],
  );
});

test('runSetupRemoteD1 --dry-run validates without calling wrangler or writing files', (t) => {
  const dir = makeTempWorkspace(t);
  let called = false;

  const summary = runSetupRemoteD1(
    {
      targetEnv: 'production',
      databaseName: 'tdyquiz-prod',
      firebaseProjectId: 'tdyquiz',
      applyMigrations: true,
      dryRun: true,
    },
    {
      cwd: dir,
      env: {},
      runWrangler: () => {
        called = true;
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    },
  );

  assert.equal(called, false);
  assert.equal(summary.dryRun, true);
  assert.equal(summary.migrationsApplied, false);
  assert.equal(fs.existsSync(path.join(dir, 'wrangler.production.jsonc')), false);
});

test('buildPopulatedWranglerConfig strips any accidental INITIAL_OWNER_EMAIL from template vars', () => {
  const repoRoot = process.cwd();
  const templateConfig = JSON.parse(
    stripJsonComments(fs.readFileSync(path.join(repoRoot, 'wrangler.production.jsonc.example'), 'utf8')),
  ) as WranglerConfigShape;
  templateConfig.vars = {
    ...(templateConfig.vars ?? {}),
    INITIAL_OWNER_EMAIL: 'accidental@example.com',
  };

  const output = buildPopulatedWranglerConfig({
    targetEnv: 'production',
    templateConfig,
    databaseName: 'tdyquiz-prod',
    databaseId: '11111111-2222-4333-8444-555555555555',
    firebaseProjectId: 'tdyquiz',
  });
  const parsed = JSON.parse(output) as WranglerConfigShape;
  assert.equal('INITIAL_OWNER_EMAIL' in (parsed.vars ?? {}), false);
});

test('runSetupRemoteD1 writes valid wrangler.production.jsonc offline when --database-id is supplied and rejects invalid UUIDs', (t) => {
  const dir = makeTempWorkspace(t);
  let called = false;

  const summary = runSetupRemoteD1(
    {
      targetEnv: 'production',
      databaseName: 'tdyquiz-prod',
      databaseId: '99999999-8888-4777-8666-555555555555',
      firebaseProjectId: 'tdyquiz',
      applyMigrations: false,
      dryRun: false,
    },
    {
      cwd: dir,
      env: {},
      runWrangler: () => {
        called = true;
        return { exitCode: 1, stdout: '', stderr: 'should not be called' };
      },
    },
  );

  assert.equal(called, false);
  assert.equal(summary.status, 'PASS');
  assert.equal(summary.databaseCreated, false);
  assert.equal(summary.databaseId, '99999999-8888-4777-8666-555555555555');
  assert.equal(summary.migrationsApplied, false);

  const outputPath = path.join(dir, 'wrangler.production.jsonc');
  assert.equal(fs.existsSync(outputPath), true);
  const parsed = JSON.parse(stripJsonComments(fs.readFileSync(outputPath, 'utf8'))) as WranglerConfigShape;
  assert.equal(parsed.name, 'tdyquiz');
  assert.equal(parsed.d1_databases?.[0]?.database_id, '99999999-8888-4777-8666-555555555555');
  assert.equal(validateWranglerProductionConfig(parsed, { isTemplate: false }).valid, true);

  assert.throws(
    () =>
      runSetupRemoteD1(
        {
          targetEnv: 'production',
          databaseName: 'tdyquiz-prod',
          databaseId: 'not-a-uuid',
          firebaseProjectId: 'tdyquiz',
          applyMigrations: false,
          dryRun: false,
        },
        { cwd: dir, env: {} },
      ),
    /Invalid D1 database_id/i,
  );
});

test('runSetupRemoteD1 reads CLOUDFLARE_D1_DATABASE_ID from env when --database-id is omitted', (t) => {
  const dir = makeTempWorkspace(t);
  let called = false;

  const summary = runSetupRemoteD1(
    {
      targetEnv: 'production',
      databaseName: 'tdyquiz-prod',
      applyMigrations: false,
      dryRun: false,
    },
    {
      cwd: dir,
      env: {
        FIREBASE_PROJECT_ID: 'tdyquiz',
        CLOUDFLARE_D1_DATABASE_ID: '77777777-6666-4555-8444-333333333333',
      },
      runWrangler: () => {
        called = true;
        return { exitCode: 1, stdout: '', stderr: 'should not be called' };
      },
    },
  );

  assert.equal(called, false);
  assert.equal(summary.databaseId, '77777777-6666-4555-8444-333333333333');
  const parsed = JSON.parse(
    stripJsonComments(fs.readFileSync(path.join(dir, 'wrangler.production.jsonc'), 'utf8')),
  ) as WranglerConfigShape;
  assert.equal(parsed.d1_databases?.[0]?.database_id, '77777777-6666-4555-8444-333333333333');
});
