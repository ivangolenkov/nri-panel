import * as fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import * as path from 'node:path';
import { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import type {
  RestoreSessionResult,
  SessionSnapshotV1,
} from '../src/session/session.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface SseEventData {
  type: string;
  role?: string;
}

class MiniSseClient {
  readonly events: SseEventData[] = [];
  closed = false;
  private req: http.ClientRequest | null = null;
  private buffer = '';

  static connect(url: string): Promise<MiniSseClient> {
    const client = new MiniSseClient();
    return new Promise((resolve, reject) => {
      const req = http.get(url, { agent: false }, (res) => {
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          client.buffer += chunk.replace(/\r\n/g, '\n');
          let idx = client.buffer.indexOf('\n\n');
          while (idx !== -1) {
            const frame = client.buffer.slice(0, idx);
            client.buffer = client.buffer.slice(idx + 2);
            for (const line of frame.split('\n')) {
              if (line.startsWith('data:')) {
                try {
                  client.events.push(
                    JSON.parse(line.slice(5).trim()) as SseEventData,
                  );
                } catch {
                  // ignore non-json
                }
              }
            }
            idx = client.buffer.indexOf('\n\n');
          }
        });
        res.on('end', () => {
          client.closed = true;
        });
        res.on('close', () => {
          client.closed = true;
        });
        resolve(client);
      });
      client.req = req;
      req.on('error', reject);
    });
  }

  async waitForEvent(type: string, timeoutMs = 2000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.events.some((e) => e.type === type)) {
        return;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(
      `Timed out waiting for "${type}" SSE event (received: ${this.events.map((e) => e.type).join(', ')})`,
    );
  }

  async waitForClose(timeoutMs = 2000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.closed) {
        return;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('Timed out waiting for SSE stream to close');
  }

  close(): void {
    this.req?.destroy();
    this.req = null;
  }
}

async function createSamplePngBuffer(color: {
  r: number;
  g: number;
  b: number;
}): Promise<Buffer> {
  return sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

describe('TASK-17: GM Session Export & Restore JSON (e2e)', () => {
  const gmToken = 'test-gm-session-token';
  let previousGmToken: string | undefined;
  let testDb: TestDatabase;
  let app: INestApplication;
  let prisma: PrismaService;
  let httpServer: Server;
  let baseUrl: string;

  beforeAll(async () => {
    previousGmToken = process.env.GM_TOKEN;
    process.env.GM_TOKEN = gmToken;
    testDb = createTestDatabase();
    ({ app, prisma } = await createTestApp());
    await app.listen(0, '127.0.0.1');
    httpServer = app.getHttpServer() as Server;
    const address = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (previousGmToken === undefined) {
      delete process.env.GM_TOKEN;
    } else {
      process.env.GM_TOKEN = previousGmToken;
    }
    if (app) {
      await app.close();
    }
    if (testDb) {
      testDb.cleanup();
    }
  });

  afterEach(async () => {
    await prisma.diceRoll.deleteMany();
    await prisma.questAssignment.deleteMany();
    await prisma.questStep.deleteMany();
    await prisma.quest.deleteMany();
    await prisma.character.deleteMany();
    for (const file of fs.readdirSync(testDb.uploadDir)) {
      fs.rmSync(path.join(testDb.uploadDir, file), { force: true });
    }
  });

  it('1. Enforces 401 without token and 403 for PLAYER on export and import', async () => {
    const player = await prisma.character.create({ data: { name: 'Лира' } });

    await request(httpServer).get('/api/gm/session/export').expect(401);
    await request(httpServer)
      .post('/api/gm/session/import')
      .send({ version: 1, characters: [], quests: [], diceRolls: [] })
      .expect(401);

    await request(httpServer)
      .get('/api/gm/session/export')
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', player.accessToken)
      .send({ version: 1, characters: [], quests: [], diceRolls: [] })
      .expect(403);
  });

  it('2. Performs full round-trip export and atomic restore including avatars, negative integers, relations, and empty/large snapshots', async () => {
    const createChar1 = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Торин',
        level: 4,
        strength: 5,
        agility: -2,
        magic: 0,
        unspentStatPoints: 2,
      })
      .expect(201);
    const char1 = createChar1.body as { id: string; accessToken: string };

    const createChar2 = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Эльвира',
        level: 3,
        strength: 1,
        agility: 3,
        magic: 6,
        unspentStatPoints: 0,
      })
      .expect(201);
    const char2 = createChar2.body as { id: string; accessToken: string };

    // Upload avatar for char1
    const png1 = await createSamplePngBuffer({ r: 200, g: 40, b: 40 });
    const avatarRes = await request(httpServer)
      .post(`/api/gm/characters/${char1.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', png1, { filename: 'torin.png', contentType: 'image/png' })
      .expect(200);
    const originalAvatarUrl = (avatarRes.body as { avatarUrl: string })
      .avatarUrl;
    expect(originalAvatarUrl).toMatch(/^\/uploads\/.+\.webp$/);

    // Add skills (including negative level), spell, status effect, inventory (negative qty), notes (all visibilities), playerNote
    await request(httpServer)
      .post(`/api/gm/characters/${char1.id}/skills`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Скрытность', description: 'Тяжёлая броня', level: -1 })
      .expect(201);

    await request(httpServer)
      .post(`/api/gm/characters/${char1.id}/spells`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Искра', description: 'Поджигает факел' })
      .expect(201);

    await request(httpServer)
      .post(`/api/gm/characters/${char1.id}/effects`)
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Проклятие',
        description: '-1 к атаке',
        kind: 'DEBUFF',
        duration: '2 хода',
      })
      .expect(201);

    await request(httpServer)
      .post(`/api/gm/characters/${char1.id}/inventory`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Долг тавернщику', quantity: -5, description: 'Золотые' })
      .expect(201);

    for (const visibility of [
      'ALL',
      'OWNER_AND_GM',
      'OTHERS_AND_GM',
      'GM_ONLY',
    ] as const) {
      await request(httpServer)
        .post(`/api/gm/characters/${char1.id}/notes`)
        .set('X-Access-Token', gmToken)
        .send({
          title: `Note ${visibility}`,
          content: `Secret ${visibility}`,
          visibility,
        })
        .expect(201);
    }

    await request(httpServer)
      .post('/api/me/player-notes')
      .set('X-Access-Token', char1.accessToken)
      .send({ title: 'Дневник', content: 'Не доверять трактирщику' })
      .expect(201);

    // Add quests (personal + global) with visible & hidden steps
    const questRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Тайна башни',
        description: 'Найти ключ',
        status: 'ACTIVE',
        isGlobal: false,
        characterIds: [char1.id],
      })
      .expect(201);
    const questId = (questRes.body as { id: string }).id;

    await request(httpServer)
      .post(`/api/gm/quests/${questId}/steps`)
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Скрытый шаг',
        status: 'ACTIVE',
        isHidden: true,
        sortOrder: -1,
      })
      .expect(201);

    await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Спасение деревни',
        status: 'COMPLETED',
        isGlobal: true,
      })
      .expect(201);

    // Add dice rolls (public player roll + private GM roll)
    await request(httpServer)
      .post('/api/rolls')
      .set('X-Access-Token', char1.accessToken)
      .send({
        kind: 'DICE',
        sides: 20,
        count: 1,
        modifier: -2,
        isPrivate: false,
        label: 'Проверка ловкости',
      })
      .expect(201);

    await request(httpServer)
      .post('/api/rolls')
      .set('X-Access-Token', gmToken)
      .send({
        kind: 'RANGE',
        min: 1,
        max: 100,
        isPrivate: true,
        label: 'Случайная встреча',
      })
      .expect(201);

    // Export full session
    const exportRes = await request(httpServer)
      .get('/api/gm/session/export')
      .set('X-Access-Token', gmToken)
      .expect(200);

    expect(exportRes.headers['cache-control']).toBe('no-store');
    const snapshot = exportRes.body as SessionSnapshotV1;

    expect(snapshot.version).toBe(1);
    expect(typeof snapshot.exportedAt).toBe('string');
    expect(snapshot.characters).toHaveLength(2);
    expect(snapshot.quests).toHaveLength(2);
    expect(snapshot.diceRolls).toHaveLength(2);

    const exportedChar1 = snapshot.characters.find((c) => c.id === char1.id);
    expect(exportedChar1).toBeDefined();
    expect(exportedChar1?.accessToken).toBe(char1.accessToken);
    expect(exportedChar1?.agility).toBe(-2);
    expect(exportedChar1?.avatarDataUrl).toMatch(/^data:image\/webp;base64,/);
    expect(exportedChar1?.skills[0]?.level).toBe(-1);
    expect(exportedChar1?.inventory[0]?.quantity).toBe(-5);
    expect(exportedChar1?.notes).toHaveLength(4);
    expect(exportedChar1?.playerNotes).toHaveLength(1);

    // Mutate current state drastically before restoring
    await request(httpServer)
      .patch(`/api/gm/characters/${char1.id}`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Испорченное Имя', level: 99 })
      .expect(200);

    const extraCharRes = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Лишний персонаж' })
      .expect(201);
    const extraChar = extraCharRes.body as { id: string };
    const png2 = await createSamplePngBuffer({ r: 20, g: 20, b: 220 });
    const extraAvatarRes = await request(httpServer)
      .post(`/api/gm/characters/${extraChar.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', png2, { filename: 'extra.png', contentType: 'image/png' })
      .expect(200);
    const extraAvatarUrl = (extraAvatarRes.body as { avatarUrl: string })
      .avatarUrl;

    await request(httpServer)
      .delete('/api/rolls')
      .set('X-Access-Token', gmToken)
      .expect(204);

    // Restore from exported snapshot
    const importRes = await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', gmToken)
      .send(snapshot)
      .expect(200);

    const restoreResult = importRes.body as RestoreSessionResult;
    expect(restoreResult).toEqual({
      restored: true,
      counts: {
        characters: 2,
        quests: 2,
        diceRolls: 2,
        relations: 0,
        avatars: 1,
      },
    });

    // Verify all entities restored accurately
    const gmCharsRes = await request(httpServer)
      .get('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .expect(200);
    const restoredChars = gmCharsRes.body as Array<{
      id: string;
      name: string;
      accessToken: string;
      level: number;
      agility: number;
      avatarUrl: string | null;
      skills: Array<{ level: number }>;
      inventory: Array<{ quantity: number }>;
      notes: Array<{ visibility: string }>;
      playerNotes: Array<{ title: string }>;
    }>;
    expect(restoredChars).toHaveLength(2);
    const restoredChar1 = restoredChars.find((c) => c.id === char1.id);
    const restoredChar2 = restoredChars.find((c) => c.id === char2.id);
    expect(restoredChar2?.name).toBe('Эльвира');
    expect(restoredChar2?.accessToken).toBe(char2.accessToken);
    expect(restoredChar1?.name).toBe('Торин');
    expect(restoredChar1?.level).toBe(4);
    expect(restoredChar1?.agility).toBe(-2);
    expect(restoredChar1?.accessToken).toBe(char1.accessToken);
    expect(restoredChar1?.skills[0]?.level).toBe(-1);
    expect(restoredChar1?.inventory[0]?.quantity).toBe(-5);
    expect(restoredChar1?.notes).toHaveLength(4);
    expect(restoredChar1?.playerNotes[0]?.title).toBe('Дневник');
    expect(restoredChar1?.avatarUrl).toMatch(/^\/uploads\/.+\.webp$/);

    // Restored avatar is served via /uploads, while old avatar files were deleted
    await request(httpServer)
      .get(restoredChar1!.avatarUrl!)
      .expect(200)
      .expect('Content-Type', /image\/webp/);
    expect(
      fs.existsSync(path.join(testDb.uploadDir, path.basename(extraAvatarUrl))),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(testDb.uploadDir, path.basename(originalAvatarUrl)),
      ),
    ).toBe(false);

    // Player token continues to work and privacy filtering still holds
    const meRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', char1.accessToken)
      .expect(200);
    const me = meRes.body as {
      name: string;
      notes: Array<{ visibility: string }>;
    };
    expect(me.name).toBe('Торин');
    expect(me.notes.map((n) => n.visibility).sort()).toEqual([
      'ALL',
      'OWNER_AND_GM',
    ]);

    const gmQuestsRes = await request(httpServer)
      .get('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .expect(200);
    expect(gmQuestsRes.body as unknown[]).toHaveLength(2);

    const gmRollsRes = await request(httpServer)
      .get('/api/rolls')
      .set('X-Access-Token', gmToken)
      .expect(200);
    expect(gmRollsRes.body as unknown[]).toHaveLength(2);

    // Large payload (> 150 KB) succeeds without 413
    const largeSnapshot: SessionSnapshotV1 = {
      ...snapshot,
      characters: snapshot.characters.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              notes: [
                {
                  id: 'large-note-1',
                  title: 'Большая хроника',
                  content: 'А'.repeat(160_000),
                  visibility: 'GM_ONLY',
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }
          : c,
      ),
    };
    await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', gmToken)
      .send(largeSnapshot)
      .expect(200);

    // Empty session restore succeeds and cleans up uploads
    const emptyRestore = await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', gmToken)
      .send({ version: 1, characters: [], quests: [], diceRolls: [] })
      .expect(200);
    expect(emptyRestore.body).toEqual({
      restored: true,
      counts: {
        characters: 0,
        quests: 0,
        diceRolls: 0,
        relations: 0,
        avatars: 0,
      },
    });
    expect(fs.readdirSync(testDb.uploadDir)).toHaveLength(0);
    expect(await prisma.character.count()).toBe(0);
  });

  it('3. Rejects invalid snapshots with 400 and preserves existing DB and avatar files intact', async () => {
    const existing = await prisma.character.create({
      data: { name: 'Хранитель', accessToken: 'keep-token-1' },
    });
    const png = await createSamplePngBuffer({ r: 30, g: 180, b: 80 });
    const avatarRes = await request(httpServer)
      .post(`/api/gm/characters/${existing.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', png, { filename: 'keep.png', contentType: 'image/png' })
      .expect(200);
    const existingAvatarFile = path.basename(
      (avatarRes.body as { avatarUrl: string }).avatarUrl,
    );

    // Wrong version
    await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', gmToken)
      .send({ version: 2, characters: [], quests: [], diceRolls: [] })
      .expect(400);

    // Duplicate accessToken
    await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', gmToken)
      .send({
        version: 1,
        characters: [
          {
            id: 'c1',
            name: 'A',
            accessToken: 'dup-token',
            level: 1,
            strength: 1,
            agility: 1,
            magic: 1,
            unspentStatPoints: 0,
            skills: [],
            spells: [],
            statusEffects: [],
            inventory: [],
            notes: [],
            playerNotes: [],
          },
          {
            id: 'c2',
            name: 'B',
            accessToken: 'dup-token',
            level: 1,
            strength: 1,
            agility: 1,
            magic: 1,
            unspentStatPoints: 0,
            skills: [],
            spells: [],
            statusEffects: [],
            inventory: [],
            notes: [],
            playerNotes: [],
          },
        ],
        quests: [],
        diceRolls: [],
      })
      .expect(400);

    // Dangling quest characterId
    await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', gmToken)
      .send({
        version: 1,
        characters: [],
        quests: [
          {
            id: 'q1',
            title: 'Broken quest',
            status: 'ACTIVE',
            isGlobal: false,
            characterIds: ['nonexistent-char'],
            steps: [],
          },
        ],
        diceRolls: [],
      })
      .expect(400);

    // Corrupted avatarDataUrl
    await request(httpServer)
      .post('/api/gm/session/import')
      .set('X-Access-Token', gmToken)
      .send({
        version: 1,
        characters: [
          {
            id: 'c-bad-avatar',
            name: 'Corrupted',
            accessToken: 'tok-bad',
            level: 1,
            strength: 1,
            agility: 1,
            magic: 1,
            unspentStatPoints: 0,
            avatarDataUrl: 'data:image/webp;base64,bm90LWFuLWltYWdl',
            skills: [],
            spells: [],
            statusEffects: [],
            inventory: [],
            notes: [],
            playerNotes: [],
          },
        ],
        quests: [],
        diceRolls: [],
      })
      .expect(400);

    // Original DB record and avatar file remain untouched
    const stillThere = await prisma.character.findUnique({
      where: { id: existing.id },
    });
    expect(stillThere?.name).toBe('Хранитель');
    expect(fs.readdirSync(testDb.uploadDir)).toEqual([existingAvatarFile]);
  });

  it('4. Reconciles SSE sessions: revokes removed players and emits SESSION_RESTORED to GM and surviving players', async () => {
    const survivor = await prisma.character.create({
      data: { name: 'Выживший', accessToken: 'tok-survivor' },
    });
    const removed = await prisma.character.create({
      data: { name: 'Удаляемый', accessToken: 'tok-removed' },
    });

    const gmSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${encodeURIComponent(gmToken)}`,
    );
    const survivorSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${encodeURIComponent(survivor.accessToken)}`,
    );
    const removedSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${encodeURIComponent(removed.accessToken)}`,
    );

    try {
      await Promise.all([
        gmSse.waitForEvent('CONNECTED'),
        survivorSse.waitForEvent('CONNECTED'),
        removedSse.waitForEvent('CONNECTED'),
      ]);

      await request(httpServer)
        .post('/api/gm/session/import')
        .set('X-Access-Token', gmToken)
        .send({
          version: 1,
          characters: [
            {
              id: survivor.id,
              name: 'Выживший (обновлённый)',
              accessToken: survivor.accessToken,
              level: 5,
              strength: 3,
              agility: 3,
              magic: 3,
              unspentStatPoints: 1,
              avatarDataUrl: null,
              skills: [],
              spells: [],
              statusEffects: [],
              inventory: [],
              notes: [],
              playerNotes: [],
            },
          ],
          quests: [],
          diceRolls: [],
        })
        .expect(200);

      await Promise.all([
        gmSse.waitForEvent('SESSION_RESTORED'),
        survivorSse.waitForEvent('SESSION_RESTORED'),
        removedSse.waitForEvent('ACCESS_REVOKED'),
        removedSse.waitForClose(),
      ]);

      expect(gmSse.events.some((e) => e.type === 'ACCESS_REVOKED')).toBe(false);
      expect(survivorSse.events.some((e) => e.type === 'ACCESS_REVOKED')).toBe(
        false,
      );
      expect(removedSse.events.some((e) => e.type === 'SESSION_RESTORED')).toBe(
        false,
      );
    } finally {
      gmSse.close();
      survivorSse.close();
      removedSse.close();
    }
  });
});
