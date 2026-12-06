import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  stripJsonComments,
  validateCrossEnvironmentRateLimitIsolation,
  validateWranglerProductionConfig,
  validateWranglerStagingConfig,
  type WranglerConfigShape,
} from './verifyDeploymentConfig';

export type D1TargetEnv = 'production' | 'staging';

export interface SetupRemoteD1Options {
  targetEnv: D1TargetEnv;
  databaseName: string;
  databaseId?: string;
  firebaseProjectId?: string;
  location?: string;
  applyMigrations: boolean;
  dryRun: boolean;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type WranglerRunner = (args: string[], cwd: string) => CommandResult;

export interface SetupRemoteD1Summary {
  status: 'PASS';
  targetEnv: D1TargetEnv;
  databaseName: string;
  databaseId: string;
  databaseCreated: boolean;
  firebaseProjectId: string;
  configPath: string;
  migrationsApplied: boolean;
  dryRun: boolean;
}

const FULL_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const PLACEHOLDER_REGEX =
  /(your[-_]|<replace|placeholder|example\.com|changeme|ci-dummy|ci-staging-dummy)/i;

export function parseSetupRemoteD1Args(argv: string[]): SetupRemoteD1Options {
  let targetEnv: D1TargetEnv = 'production';
  let databaseName: string | undefined;
  let databaseId: string | undefined;
  let firebaseProjectId: string | undefined;
  let location: string | undefined;
  let applyMigrations = false;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === '--staging' || arg === '--env=staging') {
      targetEnv = 'staging';
    } else if (arg === '--production' || arg === '--env=production') {
      targetEnv = 'production';
    } else if (arg.startsWith('--db-name=')) {
      databaseName = arg.slice('--db-name='.length).trim();
    } else if (arg.startsWith('--database-id=')) {
      databaseId = arg.slice('--database-id='.length).trim();
    } else if (arg.startsWith('--d1-id=')) {
      databaseId = arg.slice('--d1-id='.length).trim();
    } else if (arg.startsWith('--firebase-project-id=')) {
      firebaseProjectId = arg.slice('--firebase-project-id='.length).trim();
    } else if (arg.startsWith('--location=')) {
      location = arg.slice('--location='.length).trim();
    } else if (arg === '--apply-migrations') {
      applyMigrations = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    }
  }

  return {
    targetEnv,
    databaseName:
      databaseName || (targetEnv === 'staging' ? 'tdyquiz-staging' : 'tdyquiz-prod'),
    ...(databaseId ? { databaseId } : {}),
    ...(firebaseProjectId ? { firebaseProjectId } : {}),
    ...(location ? { location } : {}),
    applyMigrations,
    dryRun,
  };
}

function parseDotEnvValue(content: string, key: string): string | null {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const lineKey = line.slice(0, eqIndex).trim();
    if (lineKey !== key) {
      continue;
    }
    const value = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    return value || null;
  }
  return null;
}

export function resolveFirebaseProjectIdForEnv(params: {
  targetEnv: D1TargetEnv;
  explicitProjectId?: string;
  env?: Record<string, string | undefined>;
  cwd?: string;
}): string {
  const cwd = params.cwd ?? process.cwd();
  const env = params.env ?? process.env;

  const candidates: Array<{ source: string; value: string | null | undefined }> = [
    { source: '--firebase-project-id', value: params.explicitProjectId },
    { source: 'FIREBASE_PROJECT_ID', value: env.FIREBASE_PROJECT_ID },
    { source: 'VITE_FIREBASE_PROJECT_ID', value: env.VITE_FIREBASE_PROJECT_ID },
  ];

  if (params.targetEnv === 'production') {
    const prodEnvPath = resolve(cwd, '.env.production-app.local');
    if (existsSync(prodEnvPath)) {
      candidates.push({
        source: '.env.production-app.local',
        value: parseDotEnvValue(readFileSync(prodEnvPath, 'utf8'), 'VITE_FIREBASE_PROJECT_ID'),
      });
    }
    const appletConfigPath = resolve(cwd, 'firebase-applet-config.json');
    if (existsSync(appletConfigPath)) {
      try {
        const parsed = JSON.parse(readFileSync(appletConfigPath, 'utf8')) as {
          projectId?: string;
        };
        candidates.push({
          source: 'firebase-applet-config.json',
          value: parsed.projectId,
        });
      } catch {
        // Ignore malformed optional applet config
      }
    }
  } else {
    const stagingEnvPath = resolve(cwd, '.env.staging-app.local');
    if (existsSync(stagingEnvPath)) {
      candidates.push({
        source: '.env.staging-app.local',
        value: parseDotEnvValue(readFileSync(stagingEnvPath, 'utf8'), 'VITE_FIREBASE_PROJECT_ID'),
      });
    }
  }

  for (const candidate of candidates) {
    const value = (candidate.value ?? '').trim();
    if (!value) {
      continue;
    }
    if (PLACEHOLDER_REGEX.test(value)) {
      throw new Error(
        `Invalid Firebase project ID placeholder found in ${candidate.source}: "${value}".`,
      );
    }
    return value;
  }

  throw new Error(
    params.targetEnv === 'staging'
      ? 'Missing Staging Firebase project ID. Pass --firebase-project-id=<id>, set FIREBASE_PROJECT_ID, or populate .env.staging-app.local.'
      : 'Missing Production Firebase project ID. Pass --firebase-project-id=<id>, set FIREBASE_PROJECT_ID, or populate .env.production-app.local.',
  );
}

export function parseD1ListJson(stdout: string, databaseName: string): string | null {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const arrayStart = trimmed.indexOf('[');
    const arrayEnd = trimmed.lastIndexOf(']');
    if (arrayStart >= 0 && arrayEnd > arrayStart) {
      parsed = JSON.parse(trimmed.slice(arrayStart, arrayEnd + 1));
    }
  }

  if (!Array.isArray(parsed)) {
    return null;
  }

  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as { name?: unknown; uuid?: unknown; id?: unknown };
    if (record.name === databaseName) {
      const uuid =
        typeof record.uuid === 'string'
          ? record.uuid.trim()
          : typeof record.id === 'string'
            ? record.id.trim()
            : '';
      if (UUID_REGEX.test(uuid)) {
        return uuid;
      }
    }
  }

  return null;
}

export function parseD1CreateDatabaseId(stdout: string): string | null {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = JSON.parse(trimmed) as {
      uuid?: unknown;
      database_id?: unknown;
      result?: { uuid?: unknown };
    };
    const jsonUuid =
      typeof parsed?.uuid === 'string'
        ? parsed.uuid
        : typeof parsed?.database_id === 'string'
          ? parsed.database_id
          : typeof parsed?.result?.uuid === 'string'
            ? parsed.result.uuid
            : null;
    if (jsonUuid && UUID_REGEX.test(jsonUuid)) {
      return jsonUuid.match(UUID_REGEX)?.[0] ?? null;
    }
  } catch {
    // Wrangler `d1 create` often prints human instructions + JSONC snippet
  }

  const explicitFieldMatch = trimmed.match(
    /"database_id"\s*:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/i,
  );
  if (explicitFieldMatch?.[1]) {
    return explicitFieldMatch[1];
  }

  const fallbackMatch = trimmed.match(UUID_REGEX);
  return fallbackMatch ? fallbackMatch[0] : null;
}

export function buildPopulatedWranglerConfig(params: {
  targetEnv: D1TargetEnv;
  templateConfig: WranglerConfigShape;
  siblingConfig?: WranglerConfigShape;
  databaseName: string;
  databaseId: string;
  firebaseProjectId: string;
}): string {
  const nextConfig: WranglerConfigShape = structuredClone(params.templateConfig);

  nextConfig.vars = {
    ...(nextConfig.vars ?? {}),
    FIREBASE_PROJECT_ID: params.firebaseProjectId,
    REQUIRE_RATE_LIMITS: 'true',
  };
  delete nextConfig.vars.INITIAL_OWNER_EMAIL;

  if (!Array.isArray(nextConfig.d1_databases) || nextConfig.d1_databases.length === 0) {
    throw new Error('Wrangler template config must declare at least one `d1_databases` binding.');
  }

  nextConfig.d1_databases[0] = {
    ...nextConfig.d1_databases[0],
    binding: 'DB',
    database_name: params.databaseName,
    database_id: params.databaseId,
    migrations_dir: nextConfig.d1_databases[0].migrations_dir ?? './migrations',
  };

  const validation =
    params.targetEnv === 'staging'
      ? validateWranglerStagingConfig(nextConfig, { isTemplate: false })
      : validateWranglerProductionConfig(nextConfig, { isTemplate: false });
  if (!validation.valid) {
    throw new Error(`Generated Wrangler config failed validation: ${validation.errors.join(' | ')}`);
  }

  if (params.siblingConfig) {
    const crossErrors =
      params.targetEnv === 'staging'
        ? validateCrossEnvironmentRateLimitIsolation(
            params.siblingConfig,
            nextConfig,
            'production',
            'staging',
          )
        : validateCrossEnvironmentRateLimitIsolation(
            nextConfig,
            params.siblingConfig,
            'production',
            'staging',
          );
    if (crossErrors.length > 0) {
      throw new Error(`Cross-environment rate-limit check failed: ${crossErrors.join(' | ')}`);
    }
  }

  return `${JSON.stringify(nextConfig, null, 2)}\n`;
}

export function createDefaultWranglerRunner(): WranglerRunner {
  return (args: string[], cwd: string): CommandResult => {
    const wranglerCliEntry = resolve(cwd, 'node_modules/wrangler/bin/wrangler.js');
    if (!existsSync(wranglerCliEntry)) {
      throw new Error(
        `Missing local Wrangler binary at ${wranglerCliEntry}. Run "bun install --frozen-lockfile" first.`,
      );
    }

    const res = spawnSync(process.execPath, [wranglerCliEntry, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    return {
      exitCode: typeof res.status === 'number' ? res.status : 1,
      stdout: res.stdout ?? '',
      stderr: res.stderr ?? '',
    };
  };
}

export function runSetupRemoteD1(
  options: SetupRemoteD1Options,
  deps?: {
    cwd?: string;
    env?: Record<string, string | undefined>;
    runWrangler?: WranglerRunner;
  },
): SetupRemoteD1Summary {
  const cwd = deps?.cwd ?? process.cwd();
  const env = deps?.env ?? process.env;
  const runWrangler = deps?.runWrangler ?? createDefaultWranglerRunner();

  const firebaseProjectId = resolveFirebaseProjectIdForEnv({
    targetEnv: options.targetEnv,
    explicitProjectId: options.firebaseProjectId,
    env,
    cwd,
  });

  const targetTemplateFile =
    options.targetEnv === 'staging'
      ? 'wrangler.staging.jsonc.example'
      : 'wrangler.production.jsonc.example';
  const siblingTemplateFile =
    options.targetEnv === 'staging'
      ? 'wrangler.production.jsonc.example'
      : 'wrangler.staging.jsonc.example';
  const targetOutputFile =
    options.targetEnv === 'staging' ? 'wrangler.staging.jsonc' : 'wrangler.production.jsonc';

  const templatePath = resolve(cwd, targetTemplateFile);
  if (!existsSync(templatePath)) {
    throw new Error(`Missing template file: ${targetTemplateFile}`);
  }
  const templateConfig = JSON.parse(
    stripJsonComments(readFileSync(templatePath, 'utf8')),
  ) as WranglerConfigShape;

  const siblingPath = resolve(cwd, siblingTemplateFile);
  const siblingConfig = existsSync(siblingPath)
    ? (JSON.parse(stripJsonComments(readFileSync(siblingPath, 'utf8'))) as WranglerConfigShape)
    : undefined;

  const envDatabaseId = (
    env.CLOUDFLARE_D1_DATABASE_ID ??
    env.D1_DATABASE_ID ??
    ''
  ).trim();
  const explicitOrEnvDatabaseId = options.databaseId ?? (envDatabaseId || undefined);

  if (explicitOrEnvDatabaseId && !FULL_UUID_REGEX.test(explicitOrEnvDatabaseId)) {
    throw new Error(
      `Invalid D1 database_id "${explicitOrEnvDatabaseId}". Expected a standard UUID (e.g. 11111111-2222-4333-8444-555555555555).`,
    );
  }

  if (options.dryRun) {
    const sampleId = explicitOrEnvDatabaseId ?? '00000000-0000-4000-8000-000000000001';
    buildPopulatedWranglerConfig({
      targetEnv: options.targetEnv,
      templateConfig,
      siblingConfig,
      databaseName: options.databaseName,
      databaseId: sampleId,
      firebaseProjectId,
    });
    return {
      status: 'PASS',
      targetEnv: options.targetEnv,
      databaseName: options.databaseName,
      databaseId: sampleId,
      databaseCreated: false,
      firebaseProjectId,
      configPath: targetOutputFile,
      migrationsApplied: false,
      dryRun: true,
    };
  }

  let databaseId = explicitOrEnvDatabaseId ?? null;
  let databaseCreated = false;
  let whoamiVerified = false;

  const ensureWranglerAuthenticated = () => {
    if (whoamiVerified) {
      return;
    }
    const whoami = runWrangler(['whoami'], cwd);
    if (
      whoami.exitCode !== 0 ||
      /not authenticated|did you forget to login/i.test(whoami.stdout + whoami.stderr)
    ) {
      throw new Error(
        'Cloudflare Wrangler chưa đăng nhập. Hãy chạy "bunx wrangler login" (hoặc đặt CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID) rồi chạy lại lệnh này.',
      );
    }
    whoamiVerified = true;
  };

  if (!databaseId) {
    ensureWranglerAuthenticated();

    const listRes = runWrangler(['d1', 'list', '--json'], cwd);
    if (listRes.exitCode !== 0) {
      throw new Error(`Failed to list Cloudflare D1 databases: ${listRes.stderr || listRes.stdout}`);
    }

    databaseId = parseD1ListJson(listRes.stdout, options.databaseName);

    if (!databaseId) {
      const createArgs = ['d1', 'create', options.databaseName];
      if (options.location) {
        createArgs.push('--location', options.location);
      }
      const createRes = runWrangler(createArgs, cwd);
      if (createRes.exitCode !== 0) {
        throw new Error(
          `Failed to create Cloudflare D1 database "${options.databaseName}": ${createRes.stderr || createRes.stdout}`,
        );
      }

      databaseId = parseD1CreateDatabaseId(`${createRes.stdout}\n${createRes.stderr}`);
      if (!databaseId) {
        const recheckList = runWrangler(['d1', 'list', '--json'], cwd);
        if (recheckList.exitCode === 0) {
          databaseId = parseD1ListJson(recheckList.stdout, options.databaseName);
        }
      }
      if (!databaseId) {
        throw new Error(
          `Created D1 database "${options.databaseName}" but could not extract database_id UUID from Wrangler output.`,
        );
      }
      databaseCreated = true;
    }
  }

  const populatedJson = buildPopulatedWranglerConfig({
    targetEnv: options.targetEnv,
    templateConfig,
    siblingConfig,
    databaseName: options.databaseName,
    databaseId,
    firebaseProjectId,
  });

  writeFileSync(resolve(cwd, targetOutputFile), populatedJson, 'utf8');

  let migrationsApplied = false;
  if (options.applyMigrations) {
    ensureWranglerAuthenticated();
    const migrateRes = runWrangler(
      [
        'd1',
        'migrations',
        'apply',
        options.databaseName,
        '--remote',
        '--config',
        targetOutputFile,
        '-y',
      ],
      cwd,
    );
    if (migrateRes.exitCode !== 0) {
      throw new Error(
        `D1 database & ${targetOutputFile} are ready, but remote migrations failed: ${migrateRes.stderr || migrateRes.stdout}`,
      );
    }
    migrationsApplied = true;
  }

  return {
    status: 'PASS',
    targetEnv: options.targetEnv,
    databaseName: options.databaseName,
    databaseId,
    databaseCreated,
    firebaseProjectId,
    configPath: targetOutputFile,
    migrationsApplied,
    dryRun: false,
  };
}

function main(): void {
  try {
    const options = parseSetupRemoteD1Args(process.argv.slice(2));
    const summary = runSetupRemoteD1(options);
    console.log(JSON.stringify(summary, null, 2));
  } catch (err) {
    console.error(
      `❌ [d1:setup] ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(1);
  }
}

const resolvedArgv1 = process.argv[1] ? resolve(process.argv[1]) : '';
const resolvedScriptPath = resolve(process.cwd(), 'scripts/setupRemoteD1.ts');
const isDirectExecution = Boolean(
  resolvedArgv1 &&
    (process.platform === 'win32'
      ? resolvedArgv1.toLowerCase() === resolvedScriptPath.toLowerCase()
      : resolvedArgv1 === resolvedScriptPath),
);

if (isDirectExecution) {
  main();
}
