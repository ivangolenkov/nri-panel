import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import type { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface SseEventData {
  type: string;
  role?: string;
  characterId?: string;
  [key: string]: unknown;
}

interface CharacterResponse {
  id: string;
  name: string;
  avatarUrl: string | null;
  accessToken: string;
}

interface Waiter {
  predicate: () => boolean;
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class SseTestClient {
  readonly events: SseEventData[] = [];
  readonly rawChunks: string[] = [];
  statusCode = 0;
  headers: http.IncomingHttpHeaders = {};
  ended = false;

  private req: http.ClientRequest | null = null;
  private res: http.IncomingMessage | null = null;
  private buffer = '';
  private manuallyClosed = false;
  private waiters: Waiter[] = [];

  static connect(url: string): Promise<SseTestClient> {
    const client = new SseTestClient();
    return client.open(url).then(() => client);
  }

  private open(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = http.get(url, { agent: false }, (res) => {
        this.res = res;
        this.statusCode = res.statusCode ?? 0;
        this.headers = res.headers;

        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          this.rawChunks.push(chunk);
          this.buffer += chunk.replace(/\r\n/g, '\n');

          let boundary = this.buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const rawFrame = this.buffer.slice(0, boundary);
            this.buffer = this.buffer.slice(boundary + 2);
            this.parseFrame(rawFrame);
            boundary = this.buffer.indexOf('\n\n');
          }

          this.notifyWaiters();
        });

        res.on('end', () => {
          this.ended = true;
          this.notifyWaiters();
        });

        res.on('close', () => {
          this.ended = true;
          this.notifyWaiters();
        });

        resolve();
      });

      this.req = req;

      req.on('error', (error: Error) => {
        if (!this.manuallyClosed) {
          reject(error);
        }
      });
    });
  }

  private parseFrame(frame: string): void {
    const dataLines: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) {
      return;
    }

    const rawData = dataLines.join('\n');
    const parsed: unknown = JSON.parse(rawData);
    if (parsed && typeof parsed === 'object') {
      this.events.push(parsed as SseEventData);
    }
  }

  private notifyWaiters(): void {
    const remaining: Waiter[] = [];
    for (const waiter of this.waiters) {
      if (waiter.predicate()) {
        clearTimeout(waiter.timer);
        waiter.resolve();
      } else {
        remaining.push(waiter);
      }
    }
    this.waiters = remaining;
  }

  waitFor(
    predicate: () => boolean,
    description: string,
    timeoutMs = 3000,
  ): Promise<void> {
    if (predicate()) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        predicate,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((item) => item !== waiter);
          reject(
            new Error(
              `Timed out waiting for "${description}". Received events: ${JSON.stringify(this.events)}`,
            ),
          );
        }, timeoutMs),
      };
      this.waiters.push(waiter);
    });
  }

  async waitForEvent(
    matcher: (event: SseEventData) => boolean,
    description: string,
    fromIndex = 0,
  ): Promise<SseEventData> {
    let matched: SseEventData | undefined;
    await this.waitFor(() => {
      for (let i = fromIndex; i < this.events.length; i += 1) {
        if (matcher(this.events[i])) {
          matched = this.events[i];
          return true;
        }
      }
      return false;
    }, description);

    if (!matched) {
      throw new Error(`Matched event missing for ${description}`);
    }
    return matched;
  }

  waitForEnd(timeoutMs = 3000): Promise<void> {
    return this.waitFor(() => this.ended, 'SSE stream end', timeoutMs);
  }

  close(): void {
    this.manuallyClosed = true;
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error('SSE client closed'));
    }
    this.waiters = [];
    this.res?.destroy();
    this.req?.destroy();
    this.res = null;
    this.req = null;
  }
}

describe('TASK-07: Avatars (sharp) & Real-time SSE (e2e)', () => {
  const gmToken = 'test-gm-secret-token';
  let previousGmToken: string | undefined;
  let testDb: TestDatabase;
  let app: INestApplication;
  let prisma: PrismaService;
  let httpServer: http.Server;
  let baseUrl: string;
  const activeSseClients: SseTestClient[] = [];

  async function openSse(token?: string): Promise<SseTestClient> {
    const query =
      token === undefined ? '' : `?token=${encodeURIComponent(token)}`;
    const client = await SseTestClient.connect(`${baseUrl}/api/events${query}`);
    activeSseClients.push(client);
    return client;
  }

  function closeAllSseClients(): void {
    while (activeSseClients.length > 0) {
      const client = activeSseClients.pop();
      client?.close();
    }
  }

  beforeAll(async () => {
    previousGmToken = process.env.GM_TOKEN;
    process.env.GM_TOKEN = gmToken;
    testDb = createTestDatabase();
    ({ app, prisma } = await createTestApp());
    httpServer = (await app.listen(0, '127.0.0.1')) as http.Server;
    const address = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    closeAllSseClients();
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
    closeAllSseClients();
    await prisma.quest.deleteMany();
    await prisma.character.deleteMany();
    for (const entry of fs.readdirSync(testDb.uploadDir)) {
      fs.rmSync(path.join(testDb.uploadDir, entry), {
        recursive: true,
        force: true,
      });
    }
  });

  it('1. Uploads, converts avatars to 256x256 WebP, serves /uploads, cleans old files, and validates errors', async () => {
    const character = await prisma.character.create({
      data: { name: 'Эльвира' },
    });

    const pngBuffer = await sharp({
      create: {
        width: 600,
        height: 400,
        channels: 3,
        background: { r: 180, g: 50, b: 90 },
      },
    })
      .png()
      .toBuffer();

    // First upload (PNG -> 256x256 WebP)
    const uploadRes1 = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', pngBuffer, {
        filename: 'avatar.png',
        contentType: 'image/png',
      })
      .expect(200);

    const updated1 = uploadRes1.body as CharacterResponse;
    expect(updated1.avatarUrl).toMatch(/^\/uploads\/.+\.webp$/);
    const firstFilename = path.basename(updated1.avatarUrl as string);
    const firstDiskPath = path.join(testDb.uploadDir, firstFilename);
    expect(fs.existsSync(firstDiskPath)).toBe(true);

    // Fetch public /uploads/<file>.webp and verify 256x256 WebP via sharp
    const serveRes = await request(httpServer)
      .get(updated1.avatarUrl as string)
      .expect(200);

    expect(serveRes.headers['content-type']).toContain('image/webp');
    const servedBuffer = Buffer.isBuffer(serveRes.body)
      ? serveRes.body
      : Buffer.from(serveRes.body as Uint8Array);
    const metadata = await sharp(servedBuffer).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.width).toBe(256);
    expect(metadata.height).toBe(256);

    // Re-upload (JPEG -> new WebP) deletes previous file from disk
    const jpegBuffer = await sharp({
      create: {
        width: 300,
        height: 500,
        channels: 3,
        background: { r: 30, g: 140, b: 200 },
      },
    })
      .jpeg()
      .toBuffer();

    const uploadRes2 = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', jpegBuffer, {
        filename: 'avatar.jpg',
        contentType: 'image/jpeg',
      })
      .expect(200);

    const updated2 = uploadRes2.body as CharacterResponse;
    expect(updated2.avatarUrl).toMatch(/^\/uploads\/.+\.webp$/);
    expect(updated2.avatarUrl).not.toBe(updated1.avatarUrl);

    const secondFilename = path.basename(updated2.avatarUrl as string);
    expect(fs.existsSync(firstDiskPath)).toBe(false);
    expect(fs.existsSync(path.join(testDb.uploadDir, secondFilename))).toBe(
      true,
    );
    expect(fs.readdirSync(testDb.uploadDir)).toEqual([secondFilename]);

    // Validation & auth rejections leave existing avatar intact
    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/avatar`)
      .set('X-Access-Token', character.accessToken)
      .attach('file', pngBuffer, {
        filename: 'forbidden.png',
        contentType: 'image/png',
      })
      .expect(403);

    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .expect(400);

    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', Buffer.from('plain text file'), {
        filename: 'note.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', Buffer.from('corrupted-not-a-png'), {
        filename: 'broken.png',
        contentType: 'image/png',
      })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/characters/non-existent-id/avatar')
      .set('X-Access-Token', gmToken)
      .attach('file', pngBuffer, {
        filename: 'missing-char.png',
        contentType: 'image/png',
      })
      .expect(404);

    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0xff);
    const oversizedRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/avatar`)
      .set('X-Access-Token', gmToken)
      .attach('file', oversizedBuffer, {
        filename: 'too-big.png',
        contentType: 'image/png',
      });
    expect([400, 413]).toContain(oversizedRes.status);

    expect(fs.readdirSync(testDb.uploadDir)).toEqual([secondFilename]);

    // Deleting character removes its avatar file from disk
    await request(httpServer)
      .delete(`/api/gm/characters/${character.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    expect(fs.readdirSync(testDb.uploadDir)).toEqual([]);
  });

  it('2. Enforces SSE authorization via ?token= for GM and PLAYER', async () => {
    const player = await prisma.character.create({
      data: { name: 'Бард' },
    });

    await request(httpServer).get('/api/events').expect(401);
    await request(httpServer).get('/api/events?token=').expect(401);
    await request(httpServer)
      .get('/api/events?token=invalid-token-value')
      .expect(401);

    // Query token must NOT bypass header auth on regular REST endpoints
    await request(httpServer)
      .get(`/api/me?token=${encodeURIComponent(player.accessToken)}`)
      .expect(401);

    const gmSse = await openSse(gmToken);
    expect(gmSse.statusCode).toBe(200);
    expect(gmSse.headers['content-type']).toContain('text/event-stream');
    await gmSse.waitForEvent(
      (event) => event.type === 'CONNECTED' && event.role === 'GM',
      'GM CONNECTED event',
    );

    const playerSse = await openSse(player.accessToken);
    expect(playerSse.statusCode).toBe(200);
    expect(playerSse.headers['content-type']).toContain('text/event-stream');
    await playerSse.waitForEvent(
      (event) => event.type === 'CONNECTED' && event.role === 'PLAYER',
      'PLAYER CONNECTED event',
    );
  });

  it('3. Broadcasts lightweight CHARACTER_UPDATED and QUESTS_UPDATED invalidation signals in real time', async () => {
    const hero = await prisma.character.create({
      data: { name: 'Торин', unspentStatPoints: 1 },
    });
    const companion = await prisma.character.create({
      data: { name: 'Гэндальф' },
    });

    const gmSse = await openSse(gmToken);
    const heroSse = await openSse(hero.accessToken);
    const companionSse = await openSse(companion.accessToken);

    await Promise.all([
      gmSse.waitForEvent((e) => e.type === 'CONNECTED', 'GM connected'),
      heroSse.waitForEvent((e) => e.type === 'CONNECTED', 'Hero connected'),
      companionSse.waitForEvent(
        (e) => e.type === 'CONNECTED',
        'Companion connected',
      ),
    ]);

    // 3a. GM updates character stats -> CHARACTER_UPDATED
    let heroIdx = heroSse.events.length;
    let gmIdx = gmSse.events.length;
    await request(httpServer)
      .patch(`/api/gm/characters/${hero.id}`)
      .set('X-Access-Token', gmToken)
      .send({ strength: 5 })
      .expect(200);

    await Promise.all([
      heroSse.waitForEvent(
        (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
        'Hero CHARACTER_UPDATED after stat patch',
        heroIdx,
      ),
      gmSse.waitForEvent(
        (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
        'GM CHARACTER_UPDATED after stat patch',
        gmIdx,
      ),
    ]);

    // 3b. GM creates skill & GM_ONLY note -> CHARACTER_UPDATED without leaking note content
    heroIdx = heroSse.events.length;
    await request(httpServer)
      .post(`/api/gm/characters/${hero.id}/skills`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Кузнечное дело', level: 2 })
      .expect(201);

    await heroSse.waitForEvent(
      (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
      'Hero CHARACTER_UPDATED after skill create',
      heroIdx,
    );

    const secretTitle = 'Тайна подземелья';
    const secretContent = 'Дракон проснется в полночь';
    const companionIdx = companionSse.events.length;
    heroIdx = heroSse.events.length;

    await request(httpServer)
      .post(`/api/gm/characters/${hero.id}/notes`)
      .set('X-Access-Token', gmToken)
      .send({
        title: secretTitle,
        content: secretContent,
        visibility: 'GM_ONLY',
      })
      .expect(201);

    const noteSignal = await heroSse.waitForEvent(
      (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
      'Hero CHARACTER_UPDATED after GM_ONLY note',
      heroIdx,
    );
    await companionSse.waitForEvent(
      (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
      'Companion CHARACTER_UPDATED after note',
      companionIdx,
    );

    expect(Object.keys(noteSignal).sort()).toEqual(['characterId', 'type']);
    const allHeroRaw = heroSse.rawChunks.join('');
    const allCompanionRaw = companionSse.rawChunks.join('');
    expect(allHeroRaw).not.toContain(secretTitle);
    expect(allHeroRaw).not.toContain(secretContent);
    expect(allHeroRaw).not.toContain('GM_ONLY');
    expect(allCompanionRaw).not.toContain(secretTitle);
    expect(allCompanionRaw).not.toContain(secretContent);

    // 3c. Player spends stat point & manages PlayerNote -> GM receives CHARACTER_UPDATED
    gmIdx = gmSse.events.length;
    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', hero.accessToken)
      .send({ stat: 'strength' })
      .expect(200);

    await gmSse.waitForEvent(
      (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
      'GM CHARACTER_UPDATED after spend-stat',
      gmIdx,
    );

    const playerNoteText = 'Личная заметка о карте';
    gmIdx = gmSse.events.length;
    const playerNoteRes = await request(httpServer)
      .post('/api/me/player-notes')
      .set('X-Access-Token', hero.accessToken)
      .send({ title: 'Дневник', content: playerNoteText })
      .expect(201);
    const playerNoteId = (playerNoteRes.body as { id: string }).id;

    const playerNoteSignal = await gmSse.waitForEvent(
      (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
      'GM CHARACTER_UPDATED after PlayerNote create',
      gmIdx,
    );
    expect(Object.keys(playerNoteSignal).sort()).toEqual([
      'characterId',
      'type',
    ]);
    expect(gmSse.rawChunks.join('')).not.toContain(playerNoteText);

    gmIdx = gmSse.events.length;
    await request(httpServer)
      .delete(`/api/me/player-notes/${playerNoteId}`)
      .set('X-Access-Token', hero.accessToken)
      .expect(204);

    await gmSse.waitForEvent(
      (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
      'GM CHARACTER_UPDATED after PlayerNote delete',
      gmIdx,
    );

    // 3d. Quest and QuestStep mutations -> QUESTS_UPDATED
    heroIdx = heroSse.events.length;
    gmIdx = gmSse.events.length;
    const questRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Осада Эребора', isGlobal: true })
      .expect(201);
    const questId = (questRes.body as { id: string }).id;

    await Promise.all([
      heroSse.waitForEvent(
        (e) => e.type === 'QUESTS_UPDATED',
        'Hero QUESTS_UPDATED on quest create',
        heroIdx,
      ),
      gmSse.waitForEvent(
        (e) => e.type === 'QUESTS_UPDATED',
        'GM QUESTS_UPDATED on quest create',
        gmIdx,
      ),
    ]);

    heroIdx = heroSse.events.length;
    const step1Res = await request(httpServer)
      .post(`/api/gm/quests/${questId}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Секретный шаг', isHidden: true })
      .expect(201);
    const step1Id = (step1Res.body as { id: string }).id;

    const questStepSignal = await heroSse.waitForEvent(
      (e) => e.type === 'QUESTS_UPDATED',
      'Hero QUESTS_UPDATED on step create',
      heroIdx,
    );
    expect(Object.keys(questStepSignal)).toEqual(['type']);
    expect(heroSse.rawChunks.join('')).not.toContain('Секретный шаг');

    heroIdx = heroSse.events.length;
    await request(httpServer)
      .patch(`/api/gm/steps/${step1Id}`)
      .set('X-Access-Token', gmToken)
      .send({ status: 'COMPLETED' })
      .expect(200);

    await heroSse.waitForEvent(
      (e) => e.type === 'QUESTS_UPDATED',
      'Hero QUESTS_UPDATED on step update',
      heroIdx,
    );

    heroIdx = heroSse.events.length;
    await request(httpServer)
      .patch(`/api/gm/quests/${questId}/steps/reorder`)
      .set('X-Access-Token', gmToken)
      .send({ stepIds: [step1Id] })
      .expect(200);

    await heroSse.waitForEvent(
      (e) => e.type === 'QUESTS_UPDATED',
      'Hero QUESTS_UPDATED on step reorder',
      heroIdx,
    );
  });

  it('4. Revokes and closes active SSE sessions on regenerate-token and character deletion', async () => {
    const hero = await prisma.character.create({
      data: { name: 'Леголас' },
    });
    const oldToken = hero.accessToken;

    const gmSse = await openSse(gmToken);
    const playerSse = await openSse(oldToken);

    await Promise.all([
      gmSse.waitForEvent((e) => e.type === 'CONNECTED', 'GM connected'),
      playerSse.waitForEvent((e) => e.type === 'CONNECTED', 'Player connected'),
    ]);

    // 4a. Regenerating token sends ACCESS_REVOKED and closes player's SSE stream
    const gmIdxBeforeRegen = gmSse.events.length;
    const regenRes = await request(httpServer)
      .post(`/api/gm/characters/${hero.id}/regenerate-token`)
      .set('X-Access-Token', gmToken)
      .expect(200);
    const newToken = (regenRes.body as CharacterResponse).accessToken;
    expect(newToken).not.toBe(oldToken);

    await Promise.all([
      playerSse.waitForEvent(
        (e) => e.type === 'ACCESS_REVOKED',
        'Player ACCESS_REVOKED after regenerate-token',
      ),
      playerSse.waitForEnd(),
      gmSse.waitForEvent(
        (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
        'GM CHARACTER_UPDATED after regenerate-token',
        gmIdxBeforeRegen,
      ),
    ]);
    expect(playerSse.ended).toBe(true);

    // Old token cannot reconnect; new token connects normally
    await request(httpServer)
      .get(`/api/events?token=${encodeURIComponent(oldToken)}`)
      .expect(401);

    const playerReconnectedSse = await openSse(newToken);
    await playerReconnectedSse.waitForEvent(
      (e) => e.type === 'CONNECTED' && e.role === 'PLAYER',
      'Player reconnected with new token',
    );

    // 4b. Deleting character sends ACCESS_REVOKED, closes player's SSE stream, and notifies GM
    const gmIdxBeforeDelete = gmSse.events.length;
    await request(httpServer)
      .delete(`/api/gm/characters/${hero.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    await Promise.all([
      playerReconnectedSse.waitForEvent(
        (e) => e.type === 'ACCESS_REVOKED',
        'Player ACCESS_REVOKED after character deletion',
      ),
      playerReconnectedSse.waitForEnd(),
      gmSse.waitForEvent(
        (e) => e.type === 'CHARACTER_UPDATED' && e.characterId === hero.id,
        'GM CHARACTER_UPDATED after character deletion',
        gmIdxBeforeDelete,
      ),
    ]);
    expect(playerReconnectedSse.ended).toBe(true);

    await request(httpServer)
      .get(`/api/events?token=${encodeURIComponent(newToken)}`)
      .expect(401);
  });
});
