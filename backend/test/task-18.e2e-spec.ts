import * as http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import type {
  RestoreSessionResult,
  SessionSnapshotV1,
} from '../src/session/session.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface RelationResponse {
  id: string;
  kind: 'NPC' | 'FACTION';
  name: string;
  comment: string;
  value: number;
  isGlobal: boolean;
  characterId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PartyMemberWithRelations {
  id: string;
  name: string;
  relations: RelationResponse[];
}

interface SseEventData {
  type: string;
  role?: string;
}

class MiniSseClient {
  readonly events: SseEventData[] = [];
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
        resolve(client);
      });
      client.req = req;
      req.on('error', reject);
    });
  }

  async waitForEventCount(
    type: string,
    expectedCount: number,
    timeoutMs = 2000,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const count = this.events.filter((e) => e.type === type).length;
      if (count >= expectedCount) {
        return;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(
      `Timed out waiting for ${expectedCount} "${type}" SSE events (received: ${this.events.map((e) => e.type).join(', ')})`,
    );
  }

  close(): void {
    this.req?.destroy();
    this.req = null;
  }
}

describe('TASK-18: World Relations (NPCs & Factions) (e2e)', () => {
  const gmToken = 'test-gm-relations-token';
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
    if (app) {
      await app.close();
    }
    if (testDb) {
      testDb.cleanup();
    }
    if (previousGmToken === undefined) {
      delete process.env.GM_TOKEN;
    } else {
      process.env.GM_TOKEN = previousGmToken;
    }
  });

  beforeEach(async () => {
    await prisma.relation.deleteMany();
    await prisma.diceRoll.deleteMany();
    await prisma.quest.deleteMany();
    await prisma.character.deleteMany();
  });

  it('1. Enforces auth (401) and strict role isolation (403) across GM and player relation endpoints', async () => {
    const alice = await prisma.character.create({ data: { name: 'Алиса' } });

    // No token -> 401
    await request(httpServer).get('/api/gm/relations').expect(401);
    await request(httpServer)
      .post('/api/gm/relations')
      .send({ name: 'Стража', isGlobal: true })
      .expect(401);
    await request(httpServer).get('/api/relations').expect(401);
    await request(httpServer)
      .post('/api/me/relations')
      .send({ name: 'Кузнец' })
      .expect(401);

    // Invalid token -> 401
    await request(httpServer)
      .get('/api/relations')
      .set('X-Access-Token', 'invalid-token')
      .expect(401);

    // PLAYER on GM routes -> 403
    await request(httpServer)
      .get('/api/gm/relations')
      .set('X-Access-Token', alice.accessToken)
      .expect(403);
    await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', alice.accessToken)
      .send({ name: 'Стража', isGlobal: true })
      .expect(403);

    // GM on PLAYER routes -> 403
    await request(httpServer)
      .get('/api/relations')
      .set('X-Access-Token', gmToken)
      .expect(403);
    await request(httpServer)
      .post('/api/me/relations')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Кузнец' })
      .expect(403);
  });

  it('2. Supports full GM CRUD for global and personal relations, negative/zero/positive integers, and validation', async () => {
    const alice = await prisma.character.create({ data: { name: 'Алиса' } });
    const bob = await prisma.character.create({ data: { name: 'Боб' } });

    // Create global faction relation with negative value
    const globalRes = await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({
        kind: 'FACTION',
        name: '  Орден Алого Заката  ',
        comment: 'Подозревают партию в краже артефакта',
        value: -4,
        isGlobal: true,
      })
      .expect(201);

    const globalRel = globalRes.body as RelationResponse;
    expect(globalRel).toMatchObject({
      kind: 'FACTION',
      name: 'Орден Алого Заката',
      comment: 'Подозревают партию в краже артефакта',
      value: -4,
      isGlobal: true,
      characterId: null,
    });

    // Create personal NPC relation with defaults (kind=NPC, value=0, comment="")
    const personalRes = await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Трактирщик Ганс',
        isGlobal: false,
        characterId: alice.id,
      })
      .expect(201);

    const personalRel = personalRes.body as RelationResponse;
    expect(personalRel).toMatchObject({
      kind: 'NPC',
      name: 'Трактирщик Ганс',
      comment: '',
      value: 0,
      isGlobal: false,
      characterId: alice.id,
    });

    // Validation failures -> 400
    await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Ошибка', isGlobal: true, characterId: alice.id })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Без владельца', isGlobal: false })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Несуществующий',
        isGlobal: false,
        characterId: 'unknown-char-id',
      })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Дробь', isGlobal: true, value: 1.5 })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({ name: '   ', isGlobal: true })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Неверный тип', kind: 'GUILD', isGlobal: true })
      .expect(400);

    // GM updates personal relation -> reassign to Bob, positive score
    const patchedRes = await request(httpServer)
      .patch(`/api/gm/relations/${personalRel.id}`)
      .set('X-Access-Token', gmToken)
      .send({
        kind: 'NPC',
        name: 'Старый Ганс',
        comment: 'Спас его таверну',
        value: 7,
        characterId: bob.id,
      })
      .expect(200);

    expect(patchedRes.body as RelationResponse).toMatchObject({
      id: personalRel.id,
      name: 'Старый Ганс',
      comment: 'Спас его таверну',
      value: 7,
      isGlobal: false,
      characterId: bob.id,
    });

    // GM promotes personal relation to global (auto-clears characterId)
    const promotedRes = await request(httpServer)
      .patch(`/api/gm/relations/${personalRel.id}`)
      .set('X-Access-Token', gmToken)
      .send({ isGlobal: true, value: -10 })
      .expect(200);

    expect(promotedRes.body as RelationResponse).toMatchObject({
      id: personalRel.id,
      isGlobal: true,
      characterId: null,
      value: -10,
    });

    // GM lists all relations
    const listRes = await request(httpServer)
      .get('/api/gm/relations')
      .set('X-Access-Token', gmToken)
      .expect(200);
    expect((listRes.body as RelationResponse[]).map((r) => r.id)).toEqual([
      globalRel.id,
      personalRel.id,
    ]);

    // GM deletes relation & 404 for unknown
    await request(httpServer)
      .delete(`/api/gm/relations/${personalRel.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    await request(httpServer)
      .delete(`/api/gm/relations/${personalRel.id}`)
      .set('X-Access-Token', gmToken)
      .expect(404);
  });

  it('3. Allows players to manage own personal relations, forbids editing global relations (403), isolates other players (404), and exposes teammates relations on GET /api/party', async () => {
    const alice = await prisma.character.create({ data: { name: 'Алиса' } });
    const bob = await prisma.character.create({ data: { name: 'Боб' } });

    // GM creates a global party relation
    const globalRel = (
      await request(httpServer)
        .post('/api/gm/relations')
        .set('X-Access-Token', gmToken)
        .send({
          kind: 'FACTION',
          name: 'Совет Магов',
          comment: 'Наняли партию',
          value: 3,
          isGlobal: true,
        })
        .expect(201)
    ).body as RelationResponse;

    // Alice creates her own personal relation (including negative value)
    const aliceRel = (
      await request(httpServer)
        .post('/api/me/relations')
        .set('X-Access-Token', alice.accessToken)
        .send({
          kind: 'NPC',
          name: 'Капитан Маркус',
          comment: 'Непростая история',
          value: -3,
        })
        .expect(201)
    ).body as RelationResponse;

    expect(aliceRel).toMatchObject({
      kind: 'NPC',
      name: 'Капитан Маркус',
      comment: 'Непростая история',
      value: -3,
      isGlobal: false,
      characterId: alice.id,
    });

    // Player cannot pass isGlobal or characterId (forbidNonWhitelisted -> 400)
    await request(httpServer)
      .post('/api/me/relations')
      .set('X-Access-Token', alice.accessToken)
      .send({ name: 'Хак', isGlobal: true })
      .expect(400);

    await request(httpServer)
      .post('/api/me/relations')
      .set('X-Access-Token', alice.accessToken)
      .send({ name: 'Хак2', characterId: bob.id })
      .expect(400);

    // Bob creates his personal relation
    const bobRel = (
      await request(httpServer)
        .post('/api/me/relations')
        .set('X-Access-Token', bob.accessToken)
        .send({
          kind: 'FACTION',
          name: 'Купеческая гильдия',
          comment: 'Постоянный клиент',
          value: 5,
        })
        .expect(201)
    ).body as RelationResponse;

    // GET /api/relations for Alice returns global + Alice's personal (not Bob's)
    const aliceRelations = (
      await request(httpServer)
        .get('/api/relations')
        .set('X-Access-Token', alice.accessToken)
        .expect(200)
    ).body as RelationResponse[];

    expect(aliceRelations.map((r) => r.id)).toEqual([
      globalRel.id,
      aliceRel.id,
    ]);

    // GET /api/party for Alice exposes Bob's personal relations (and NOT global relations)
    const aliceParty = (
      await request(httpServer)
        .get('/api/party')
        .set('X-Access-Token', alice.accessToken)
        .expect(200)
    ).body as PartyMemberWithRelations[];

    expect(aliceParty).toHaveLength(1);
    expect(aliceParty[0].id).toBe(bob.id);
    expect(aliceParty[0].relations).toHaveLength(1);
    expect(aliceParty[0].relations[0]).toMatchObject({
      id: bobRel.id,
      kind: 'FACTION',
      name: 'Купеческая гильдия',
      value: 5,
      isGlobal: false,
      characterId: bob.id,
    });

    // Alice can edit her own personal relation (change value to positive)
    const updatedAliceRel = (
      await request(httpServer)
        .patch(`/api/me/relations/${aliceRel.id}`)
        .set('X-Access-Token', alice.accessToken)
        .send({ value: 2, comment: 'Помирились после боя' })
        .expect(200)
    ).body as RelationResponse;

    expect(updatedAliceRel).toMatchObject({
      id: aliceRel.id,
      value: 2,
      comment: 'Помирились после боя',
    });

    // Alice CANNOT edit or delete global party relation -> 403 Forbidden
    await request(httpServer)
      .patch(`/api/me/relations/${globalRel.id}`)
      .set('X-Access-Token', alice.accessToken)
      .send({ value: 99 })
      .expect(403);

    await request(httpServer)
      .delete(`/api/me/relations/${globalRel.id}`)
      .set('X-Access-Token', alice.accessToken)
      .expect(403);

    // Alice CANNOT edit or delete Bob's personal relation -> 404 Not Found
    await request(httpServer)
      .patch(`/api/me/relations/${bobRel.id}`)
      .set('X-Access-Token', alice.accessToken)
      .send({ value: -99 })
      .expect(404);

    await request(httpServer)
      .delete(`/api/me/relations/${bobRel.id}`)
      .set('X-Access-Token', alice.accessToken)
      .expect(404);

    // Alice can delete her own personal relation -> 204
    await request(httpServer)
      .delete(`/api/me/relations/${aliceRel.id}`)
      .set('X-Access-Token', alice.accessToken)
      .expect(204);

    // Verify Bob still has his relation and global relation is untouched
    const remaining = await prisma.relation.findMany();
    expect(remaining.map((r) => r.id).sort()).toEqual(
      [globalRel.id, bobRel.id].sort(),
    );
  });

  it('4. Broadcasts RELATIONS_UPDATED via SSE, cascades on character deletion, and round-trips relations in session export/import', async () => {
    const alice = await prisma.character.create({
      data: { name: 'Алиса', accessToken: 'tok-alice-rel' },
    });

    const gmSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${gmToken}`,
    );
    const playerSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${alice.accessToken}`,
    );

    try {
      await gmSse.waitForEventCount('CONNECTED', 1);
      await playerSse.waitForEventCount('CONNECTED', 1);

      // GM creates global relation -> SSE RELATIONS_UPDATED
      const globalRel = (
        await request(httpServer)
          .post('/api/gm/relations')
          .set('X-Access-Token', gmToken)
          .send({
            kind: 'FACTION',
            name: 'Королевская стража',
            comment: 'Насторожены',
            value: -2,
            isGlobal: true,
          })
          .expect(201)
      ).body as RelationResponse;

      await gmSse.waitForEventCount('RELATIONS_UPDATED', 1);
      await playerSse.waitForEventCount('RELATIONS_UPDATED', 1);

      // Player creates personal relation -> SSE RELATIONS_UPDATED
      const personalRel = (
        await request(httpServer)
          .post('/api/me/relations')
          .set('X-Access-Token', alice.accessToken)
          .send({
            kind: 'NPC',
            name: 'Алхимик Вера',
            comment: 'Скидка на зелья',
            value: 4,
          })
          .expect(201)
      ).body as RelationResponse;

      await gmSse.waitForEventCount('RELATIONS_UPDATED', 2);
      await playerSse.waitForEventCount('RELATIONS_UPDATED', 2);

      // Export session snapshot includes both relations
      const exportRes = await request(httpServer)
        .get('/api/gm/session/export')
        .set('X-Access-Token', gmToken)
        .expect(200);

      const snapshot = exportRes.body as SessionSnapshotV1;
      expect(snapshot.relations).toHaveLength(2);
      expect(snapshot.relations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: globalRel.id,
            kind: 'FACTION',
            name: 'Королевская стража',
            value: -2,
            isGlobal: true,
            characterId: null,
          }),
          expect.objectContaining({
            id: personalRel.id,
            kind: 'NPC',
            name: 'Алхимик Вера',
            value: 4,
            isGlobal: false,
            characterId: alice.id,
          }),
        ]),
      );

      // Delete Alice -> personal relation cascades, global relation survives
      await request(httpServer)
        .delete(`/api/gm/characters/${alice.id}`)
        .set('X-Access-Token', gmToken)
        .expect(204);

      expect(await prisma.relation.count()).toBe(1);
      const surviving = await prisma.relation.findFirst();
      expect(surviving?.id).toBe(globalRel.id);

      // Import snapshot restores both Alice and both relations
      const importRes = await request(httpServer)
        .post('/api/gm/session/import')
        .set('X-Access-Token', gmToken)
        .send(snapshot)
        .expect(200);

      const restoreResult = importRes.body as RestoreSessionResult;
      expect(restoreResult.counts).toMatchObject({
        characters: 1,
        relations: 2,
      });

      const restoredRelations = await prisma.relation.findMany({
        orderBy: [{ isGlobal: 'desc' }, { id: 'asc' }],
      });
      expect(restoredRelations).toHaveLength(2);
      expect(restoredRelations[0]).toMatchObject({
        id: globalRel.id,
        value: -2,
        isGlobal: true,
        characterId: null,
      });
      expect(restoredRelations[1]).toMatchObject({
        id: personalRel.id,
        value: 4,
        isGlobal: false,
        characterId: alice.id,
      });

      // Invalid relation reference in snapshot -> 400 and DB preserved
      await request(httpServer)
        .post('/api/gm/session/import')
        .set('X-Access-Token', gmToken)
        .send({
          version: 1,
          characters: [],
          quests: [],
          relations: [
            {
              id: 'bad-rel',
              kind: 'NPC',
              name: 'Призрак',
              value: 1,
              isGlobal: false,
              characterId: 'missing-char',
            },
          ],
        })
        .expect(400);

      expect(await prisma.relation.count()).toBe(2);
    } finally {
      gmSse.close();
      playerSse.close();
    }
  });
});
