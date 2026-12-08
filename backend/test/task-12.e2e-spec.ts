import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from 'testcontainers';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

jest.setTimeout(300_000);

interface CharacterPayload {
  id: string;
  name: string;
  avatarUrl: string | null;
  accessToken: string;
  level: number;
  strength: number;
  agility: number;
  magic: number;
  unspentStatPoints: number;
  skills?: Array<{ id: string; name: string; level: number }>;
  spells?: Array<{ id: string; name: string; description: string }>;
  playerNotes?: Array<{ id: string; title: string; content: string }>;
}

interface QuestPayload {
  id: string;
  title: string;
  isGlobal: boolean;
  steps: Array<{ id: string; title: string; isHidden?: boolean }>;
}

function toBuffer(body: unknown): Buffer {
  if (Buffer.isBuffer(body)) {
    return body;
  }
  if (body instanceof Uint8Array) {
    return Buffer.from(body);
  }
  throw new Error('Expected binary response buffer');
}

describe('TASK-12: Production SPA serving, Docker & testcontainers (e2e)', () => {
  describe('1. SPA static serving and /api + /uploads 404 isolation', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const frontendDistDir = path.join(repoRoot, 'frontend', 'dist');
    let previousStaticDir: string | undefined;
    let testDb: TestDatabase;
    let app: INestApplication;
    let indexHtml: string;

    beforeAll(async () => {
      const indexPath = path.join(frontendDistDir, 'index.html');
      if (!fs.existsSync(indexPath)) {
        throw new Error(
          `Built frontend missing at ${indexPath}. Run "npm run build" before backend e2e tests.`,
        );
      }

      indexHtml = fs.readFileSync(indexPath, 'utf8');
      previousStaticDir = process.env.STATIC_DIR;
      process.env.STATIC_DIR = frontendDistDir;

      testDb = createTestDatabase();
      ({ app } = await createTestApp());
    });

    afterAll(async () => {
      if (previousStaticDir === undefined) {
        delete process.env.STATIC_DIR;
      } else {
        process.env.STATIC_DIR = previousStaticDir;
      }
      if (app) {
        await app.close();
      }
      if (testDb) {
        testDb.cleanup();
      }
    });

    it('serves built SPA for /, /c/:token, /gm/:token and assets while returning 404 for unknown /api/* and /uploads/*', async () => {
      const httpServer = app.getHttpServer() as Server;

      const rootRes = await request(httpServer).get('/').expect(200);
      expect(rootRes.headers['content-type']).toContain('text/html');
      expect(rootRes.text).toBe(indexHtml);

      const playerRouteRes = await request(httpServer)
        .get('/c/some-player-token')
        .expect(200);
      expect(playerRouteRes.headers['content-type']).toContain('text/html');
      expect(playerRouteRes.text).toBe(indexHtml);

      const gmRouteRes = await request(httpServer)
        .get('/gm/some-gm-token')
        .expect(200);
      expect(gmRouteRes.headers['content-type']).toContain('text/html');
      expect(gmRouteRes.text).toBe(indexHtml);

      const assetsDir = path.join(frontendDistDir, 'assets');
      const assetFiles = fs.readdirSync(assetsDir);
      const jsAsset = assetFiles.find((file) => file.endsWith('.js'));
      const cssAsset = assetFiles.find((file) => file.endsWith('.css'));
      expect(jsAsset).toBeDefined();
      expect(cssAsset).toBeDefined();

      const jsRes = await request(httpServer)
        .get(`/assets/${jsAsset as string}`)
        .expect(200);
      expect(jsRes.headers['content-type']).toContain('javascript');

      const cssRes = await request(httpServer)
        .get(`/assets/${cssAsset as string}`)
        .expect(200);
      expect(cssRes.headers['content-type']).toContain('text/css');

      const healthRes = await request(httpServer)
        .get('/api/health')
        .expect(200);
      expect(healthRes.body).toEqual({ status: 'ok', db: 'ok' });

      const unknownApiRes = await request(httpServer)
        .get('/api/unknown-route')
        .set('Accept', 'text/html')
        .expect(404);
      expect(unknownApiRes.headers['content-type']).toContain(
        'application/json',
      );
      expect(unknownApiRes.body).toMatchObject({ statusCode: 404 });
      expect(unknownApiRes.text).not.toContain('<div id="app">');

      const missingUploadRes = await request(httpServer)
        .get('/uploads/missing.webp')
        .expect(404);
      expect(missingUploadRes.headers['content-type']).toContain(
        'application/json',
      );
      expect(missingUploadRes.body).toMatchObject({ statusCode: 404 });

      const dummyFilePath = path.join(testDb.uploadDir, 'existing-avatar.webp');
      fs.writeFileSync(dummyFilePath, Buffer.from('RIFFtest'));
      await request(httpServer)
        .get('/uploads/existing-avatar.webp')
        .expect(200);
    });

    it('starts cleanly without SPA fallback when STATIC_DIR directory does not exist', async () => {
      const savedStaticDir = process.env.STATIC_DIR;
      process.env.STATIC_DIR = path.join(
        testDb.tempDir,
        'missing-static-directory',
      );

      let noStaticApp: INestApplication | undefined;
      try {
        ({ app: noStaticApp } = await createTestApp());
        const httpServer = noStaticApp.getHttpServer() as Server;

        await request(httpServer)
          .get('/api/health')
          .expect(200, { status: 'ok', db: 'ok' });
        await request(httpServer).get('/c/some-token').expect(404);
      } finally {
        if (noStaticApp) {
          await noStaticApp.close();
        }
        process.env.STATIC_DIR = savedStaticDir;
      }
    });
  });

  describe('2. Full Docker container workflow & /data volume persistence (testcontainers)', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const gmToken = 'docker-e2e-gm-secret-token';
    const imageTag = `nri-panel-e2e:${randomUUID()}`;
    let dataDir = '';
    let activeContainer: StartedTestContainer | undefined;

    const startAppContainer = async (): Promise<StartedTestContainer> => {
      return new GenericContainer(imageTag)
        .withExposedPorts(3000)
        .withEnvironment({
          PORT: '3000',
          DATABASE_URL: 'file:/data/db.sqlite',
          UPLOAD_DIR: '/data/uploads',
          STATIC_DIR: '/app/frontend/dist',
          GM_TOKEN: gmToken,
        })
        .withBindMounts([{ source: dataDir, target: '/data', mode: 'rw' }])
        .withWaitStrategy(
          Wait.forHttp('/api/health', 3000).forStatusCode(200),
        )
        .withStartupTimeout(60_000)
        .start();
    };

    const getBaseUrl = (container: StartedTestContainer): string =>
      `http://${container.getHost()}:${container.getMappedPort(3000)}`;

    beforeAll(async () => {
      const rawTempDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'nri-panel-docker-e2e-'),
      );
      dataDir = fs.realpathSync(rawTempDir);
      fs.chmodSync(dataDir, 0o777);

      await GenericContainer.fromDockerfile(repoRoot, 'Dockerfile').build(
        imageTag,
        { deleteOnExit: true },
      );
    }, 300_000);

    afterAll(async () => {
      if (activeContainer) {
        await activeContainer.stop().catch(() => undefined);
        activeContainer = undefined;
      }
      if (dataDir) {
        fs.rmSync(dataDir, { recursive: true, force: true });
      }
    }, 60_000);

    it('runs migrations on empty /data, serves SPA & API, processes Sharp avatars, and persists DB + uploads across container restarts', async () => {
      // 1. Start first container on empty /data
      activeContainer = await startAppContainer();
      const baseUrl1 = getBaseUrl(activeContainer);

      // Healthcheck & SPA vs 404 verification
      const healthRes = await request(baseUrl1).get('/api/health').expect(200);
      expect(healthRes.body).toEqual({ status: 'ok', db: 'ok' });

      const playerSpaRes = await request(baseUrl1)
        .get('/c/test-player')
        .expect(200);
      expect(playerSpaRes.headers['content-type']).toContain('text/html');
      expect(playerSpaRes.text).toContain('<div id="app">');

      const gmSpaRes = await request(baseUrl1).get('/gm/test-gm').expect(200);
      expect(gmSpaRes.headers['content-type']).toContain('text/html');
      expect(gmSpaRes.text).toContain('<div id="app">');

      const scriptMatch = playerSpaRes.text.match(
        /src="(\/assets\/[^"]+\.js)"/,
      );
      expect(scriptMatch).not.toBeNull();
      const assetRes = await request(baseUrl1)
        .get(scriptMatch![1])
        .expect(200);
      expect(assetRes.headers['content-type']).toContain('javascript');

      const apiNotFoundRes = await request(baseUrl1)
        .get('/api/unknown-route')
        .expect(404);
      expect(apiNotFoundRes.headers['content-type']).toContain(
        'application/json',
      );
      expect(apiNotFoundRes.body).toMatchObject({ statusCode: 404 });

      const uploadNotFoundRes = await request(baseUrl1)
        .get('/uploads/missing.webp')
        .expect(404);
      expect(uploadNotFoundRes.headers['content-type']).toContain(
        'application/json',
      );
      expect(uploadNotFoundRes.body).toMatchObject({ statusCode: 404 });

      // 2. Clean DB on initial start
      await request(baseUrl1)
        .get('/api/gm/characters')
        .set('X-Access-Token', gmToken)
        .expect(200, []);

      // 3. Full GM + Player business scenario
      const createCharRes = await request(baseUrl1)
        .post('/api/gm/characters')
        .set('X-Access-Token', gmToken)
        .send({ name: 'Арагорн', strength: 3 })
        .expect(201);
      const character = createCharRes.body as CharacterPayload;
      expect(character.id).toBeTruthy();
      expect(character.accessToken).toBeTruthy();
      expect(character.level).toBe(1);
      expect(character.strength).toBe(3);

      await request(baseUrl1)
        .post(`/api/gm/characters/${character.id}/skills`)
        .set('X-Access-Token', gmToken)
        .send({ name: 'Выслеживание', level: 2 })
        .expect(201);

      await request(baseUrl1)
        .post(`/api/gm/characters/${character.id}/spells`)
        .set('X-Access-Token', gmToken)
        .send({
          name: 'Целебный лист',
          description: 'Снимает усталость в походе',
        })
        .expect(201);

      const questRes = await request(baseUrl1)
        .post('/api/gm/quests')
        .set('X-Access-Token', gmToken)
        .send({
          title: 'Дорога в Ривенделл',
          isGlobal: false,
          characterIds: [character.id],
        })
        .expect(201);
      const quest = questRes.body as QuestPayload;

      await request(baseUrl1)
        .post(`/api/gm/quests/${quest.id}/steps`)
        .set('X-Access-Token', gmToken)
        .send({ title: 'Пересечь брод Бруинена', isHidden: false })
        .expect(201);

      const levelUpRes = await request(baseUrl1)
        .post(`/api/gm/characters/${character.id}/level-up`)
        .set('X-Access-Token', gmToken)
        .expect(200);
      expect((levelUpRes.body as CharacterPayload).level).toBe(2);
      expect((levelUpRes.body as CharacterPayload).unspentStatPoints).toBe(1);

      const pngBuffer = await sharp({
        create: {
          width: 480,
          height: 320,
          channels: 3,
          background: { r: 40, g: 120, b: 85 },
        },
      })
        .png()
        .toBuffer();

      const avatarRes = await request(baseUrl1)
        .post(`/api/gm/characters/${character.id}/avatar`)
        .set('X-Access-Token', gmToken)
        .attach('file', pngBuffer, {
          filename: 'aragorn.png',
          contentType: 'image/png',
        })
        .expect(200);
      const avatarUrl = (avatarRes.body as CharacterPayload).avatarUrl;
      expect(avatarUrl).toMatch(/^\/uploads\/.+\.webp$/);

      const downloadedAvatarRes = await request(baseUrl1)
        .get(avatarUrl as string)
        .expect(200);
      expect(downloadedAvatarRes.headers['content-type']).toContain(
        'image/webp',
      );
      const avatarMeta = await sharp(
        toBuffer(downloadedAvatarRes.body),
      ).metadata();
      expect(avatarMeta.format).toBe('webp');
      expect(avatarMeta.width).toBe(256);
      expect(avatarMeta.height).toBe(256);

      // Player reads sheet, spends stat point, creates personal note
      const meBeforeRes = await request(baseUrl1)
        .get('/api/me')
        .set('X-Access-Token', character.accessToken)
        .expect(200);
      const meBefore = meBeforeRes.body as CharacterPayload;
      expect(meBefore.level).toBe(2);
      expect(meBefore.unspentStatPoints).toBe(1);
      expect(meBefore.skills).toHaveLength(1);
      expect(meBefore.spells).toHaveLength(1);
      expect(meBefore.avatarUrl).toBe(avatarUrl);

      const spendRes = await request(baseUrl1)
        .post('/api/me/spend-stat')
        .set('X-Access-Token', character.accessToken)
        .send({ stat: 'agility' })
        .expect(200);
      expect((spendRes.body as CharacterPayload).agility).toBe(2);
      expect((spendRes.body as CharacterPayload).unspentStatPoints).toBe(0);

      await request(baseUrl1)
        .post('/api/me/player-notes')
        .set('X-Access-Token', character.accessToken)
        .send({
          title: 'Трактир Гарцующий пони',
          content: 'Поговорить с трактирщиком Барлиманом',
        })
        .expect(201);

      const gmCharsRes1 = await request(baseUrl1)
        .get('/api/gm/characters')
        .set('X-Access-Token', gmToken)
        .expect(200);
      const gmChars1 = gmCharsRes1.body as CharacterPayload[];
      expect(gmChars1).toHaveLength(1);
      expect(gmChars1[0]?.agility).toBe(2);
      expect(gmChars1[0]?.playerNotes).toEqual([
        expect.objectContaining({
          title: 'Трактир Гарцующий пони',
          content: 'Поговорить с трактирщиком Барлиманом',
        }),
      ]);

      // 4. Stop first container and start a brand-new container on the same /data volume
      await activeContainer.stop();
      activeContainer = undefined;

      expect(fs.existsSync(path.join(dataDir, 'db.sqlite'))).toBe(true);
      expect(
        fs.existsSync(
          path.join(dataDir, 'uploads', path.basename(avatarUrl as string)),
        ),
      ).toBe(true);

      activeContainer = await startAppContainer();
      const baseUrl2 = getBaseUrl(activeContainer);

      const gmCharsRes2 = await request(baseUrl2)
        .get('/api/gm/characters')
        .set('X-Access-Token', gmToken)
        .expect(200);
      const gmChars2 = gmCharsRes2.body as CharacterPayload[];
      expect(gmChars2).toHaveLength(1);
      expect(gmChars2[0]).toMatchObject({
        id: character.id,
        name: 'Арагорн',
        level: 2,
        strength: 3,
        agility: 2,
        magic: 1,
        unspentStatPoints: 0,
        avatarUrl,
      });
      expect(gmChars2[0]?.skills).toHaveLength(1);
      expect(gmChars2[0]?.spells).toHaveLength(1);
      expect(gmChars2[0]?.playerNotes).toHaveLength(1);
      expect(gmChars2[0]?.playerNotes?.[0]?.title).toBe(
        'Трактир Гарцующий пони',
      );

      const playerQuestsRes2 = await request(baseUrl2)
        .get('/api/quests')
        .set('X-Access-Token', character.accessToken)
        .expect(200);
      const playerQuests2 = playerQuestsRes2.body as QuestPayload[];
      expect(playerQuests2).toHaveLength(1);
      expect(playerQuests2[0]?.title).toBe('Дорога в Ривенделл');
      expect(playerQuests2[0]?.steps).toHaveLength(1);

      const persistedAvatarRes = await request(baseUrl2)
        .get(avatarUrl as string)
        .expect(200);
      const persistedMeta = await sharp(
        toBuffer(persistedAvatarRes.body),
      ).metadata();
      expect(persistedMeta.format).toBe('webp');
      expect(persistedMeta.width).toBe(256);
      expect(persistedMeta.height).toBe(256);
    }, 300_000);
  });
});
