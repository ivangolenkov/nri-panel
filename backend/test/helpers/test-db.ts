import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export interface TestDatabase {
  tempDir: string;
  dbPath: string;
  databaseUrl: string;
  uploadDir: string;
  cleanup: () => void;
}

export function createTestDatabase(): TestDatabase {
  const tempDir = path.join(os.tmpdir(), `nri-panel-test-${randomUUID()}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const uploadDir = path.join(tempDir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });

  const dbPath = path.join(tempDir, 'test.sqlite');
  const databaseUrl = `file:${dbPath}`;
  const backendRoot = path.resolve(__dirname, '../..');
  const previousDatabaseUrl = process.env.DATABASE_URL;
  const previousUploadDir = process.env.UPLOAD_DIR;

  try {
    execFileSync('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], {
      cwd: backendRoot,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
      },
      stdio: 'pipe',
    });
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }

  process.env.DATABASE_URL = databaseUrl;
  process.env.UPLOAD_DIR = uploadDir;

  return {
    tempDir,
    dbPath,
    databaseUrl,
    uploadDir,
    cleanup: (): void => {
      if (previousDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = previousDatabaseUrl;
      }
      if (previousUploadDir === undefined) {
        delete process.env.UPLOAD_DIR;
      } else {
        process.env.UPLOAD_DIR = previousUploadDir;
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}
