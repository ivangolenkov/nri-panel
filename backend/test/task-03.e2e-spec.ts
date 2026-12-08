import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface CharacterResponse {
  id: string;
  name: string;
  avatarUrl: string | null;
  accessToken?: string;
  level: number;
  strength: number;
  agility: number;
  magic: number;
  unspentStatPoints: number;
  createdAt: string;
  updatedAt: string;
  skills: unknown[];
  spells: unknown[];
  statusEffects: unknown[];
  inventory: unknown[];
  notes: Array<{
    id: string;
    title: string;
    content: string;
    visibility: string;
  }>;
  playerNotes: unknown[];
}

describe('TASK-03: Level Up & Atomic Stat Spending (e2e)', () => {
  const gmToken = 'test-gm-secret-token';
  let previousGmToken: string | undefined;
  let testDb: TestDatabase;
  let app: INestApplication;
  let prisma: PrismaService;
  let httpServer: Server;

  beforeAll(async () => {
    previousGmToken = process.env.GM_TOKEN;
    process.env.GM_TOKEN = gmToken;
    testDb = createTestDatabase();
    ({ app, prisma } = await createTestApp());
    httpServer = app.getHttpServer() as Server;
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
    await prisma.character.deleteMany();
  });

  it('1. Enforces auth (401) and role isolation (403) on level-up and spend-stat', async () => {
    const player = await prisma.character.create({
      data: { name: 'Арагорн', unspentStatPoints: 1 },
    });

    await request(httpServer)
      .post(`/api/gm/characters/${player.id}/level-up`)
      .expect(401);

    await request(httpServer)
      .post('/api/me/spend-stat')
      .send({ stat: 'strength' })
      .expect(401);

    await request(httpServer)
      .post(`/api/gm/characters/${player.id}/level-up`)
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', gmToken)
      .send({ stat: 'strength' })
      .expect(403);
  });

  it('2. GM level-up atomically increments level and unspentStatPoints (including accumulation, negative values and 404)', async () => {
    const character = await prisma.character.create({
      data: { name: 'Гимли' },
    });

    const firstRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/level-up`)
      .set('X-Access-Token', gmToken)
      .expect(200);

    const afterFirst = firstRes.body as CharacterResponse;
    expect(afterFirst.id).toBe(character.id);
    expect(afterFirst.level).toBe(2);
    expect(afterFirst.unspentStatPoints).toBe(1);
    expect(afterFirst.accessToken).toBe(character.accessToken);
    expect(afterFirst.skills).toEqual([]);
    expect(afterFirst.spells).toEqual([]);
    expect(afterFirst.statusEffects).toEqual([]);
    expect(afterFirst.inventory).toEqual([]);
    expect(afterFirst.notes).toEqual([]);
    expect(afterFirst.playerNotes).toEqual([]);

    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/level-up`)
      .set('X-Access-Token', gmToken)
      .expect(200);

    const thirdRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/level-up`)
      .set('X-Access-Token', gmToken)
      .expect(200);

    const afterThird = thirdRes.body as CharacterResponse;
    expect(afterThird.level).toBe(4);
    expect(afterThird.unspentStatPoints).toBe(3);

    // Also works from negative/zero values
    const cursed = await prisma.character.create({
      data: {
        name: 'Проклятый',
        level: -2,
        unspentStatPoints: -1,
      },
    });

    const cursedRes = await request(httpServer)
      .post(`/api/gm/characters/${cursed.id}/level-up`)
      .set('X-Access-Token', gmToken)
      .expect(200);

    const cursedAfter = cursedRes.body as CharacterResponse;
    expect(cursedAfter.level).toBe(-1);
    expect(cursedAfter.unspentStatPoints).toBe(0);

    await request(httpServer)
      .post('/api/gm/characters/non-existent-id/level-up')
      .set('X-Access-Token', gmToken)
      .expect(404);
  });

  it('3. Player spend-stat updates strength/agility/magic, returns /api/me format and rejects invalid payloads or empty points with 400', async () => {
    const character = await prisma.character.create({
      data: {
        name: 'Мерри',
        strength: -1,
        agility: 2,
        magic: 0,
        unspentStatPoints: 3,
        notes: {
          create: [
            { title: 'Видимая', content: 'Текст', visibility: 'OWNER_AND_GM' },
            { title: 'Скрытая', content: 'Секрет', visibility: 'GM_ONLY' },
          ],
        },
      },
    });

    const strRes = await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', character.accessToken)
      .send({ stat: 'strength' })
      .expect(200);

    const afterStr = strRes.body as CharacterResponse;
    expect('accessToken' in afterStr).toBe(false);
    expect(afterStr.strength).toBe(0);
    expect(afterStr.agility).toBe(2);
    expect(afterStr.magic).toBe(0);
    expect(afterStr.unspentStatPoints).toBe(2);
    expect(afterStr.notes.map((n) => n.visibility)).toEqual(['OWNER_AND_GM']);

    const agiRes = await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', character.accessToken)
      .send({ stat: 'agility' })
      .expect(200);

    expect((agiRes.body as CharacterResponse).agility).toBe(3);
    expect((agiRes.body as CharacterResponse).unspentStatPoints).toBe(1);

    const magRes = await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', character.accessToken)
      .send({ stat: 'magic' })
      .expect(200);

    const afterMag = magRes.body as CharacterResponse;
    expect(afterMag.strength).toBe(0);
    expect(afterMag.agility).toBe(3);
    expect(afterMag.magic).toBe(1);
    expect(afterMag.unspentStatPoints).toBe(0);

    // unspentStatPoints === 0 -> 400
    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', character.accessToken)
      .send({ stat: 'strength' })
      .expect(400);

    // Negative unspentStatPoints -> 400
    const negativePointsChar = await prisma.character.create({
      data: {
        name: 'Пиппин',
        strength: 2,
        unspentStatPoints: -2,
      },
    });

    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', negativePointsChar.accessToken)
      .send({ stat: 'strength' })
      .expect(400);

    const unchangedNegative = await prisma.character.findUniqueOrThrow({
      where: { id: negativePointsChar.id },
    });
    expect(unchangedNegative.strength).toBe(2);
    expect(unchangedNegative.unspentStatPoints).toBe(-2);

    // Invalid payloads -> 400
    const validationTarget = await prisma.character.create({
      data: { name: 'Сэм', unspentStatPoints: 2 },
    });

    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', validationTarget.accessToken)
      .send({ stat: 'charisma' })
      .expect(400);

    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', validationTarget.accessToken)
      .send({ stat: 'level' })
      .expect(400);

    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', validationTarget.accessToken)
      .send({})
      .expect(400);

    await request(httpServer)
      .post('/api/me/spend-stat')
      .set('X-Access-Token', validationTarget.accessToken)
      .send({ stat: 'strength', extra: 1 })
      .expect(400);

    const unchangedTarget = await prisma.character.findUniqueOrThrow({
      where: { id: validationTarget.id },
    });
    expect(unchangedTarget.unspentStatPoints).toBe(2);
    expect(unchangedTarget.strength).toBe(1);
  });

  it('4. Concurrent spend-stat requests prevent race conditions (1 succeeds with 200, 4 fail with 400)', async () => {
    const character = await prisma.character.create({
      data: {
        name: 'Гэндальф',
        strength: 1,
        unspentStatPoints: 1,
      },
    });

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(httpServer)
          .post('/api/me/spend-stat')
          .set('X-Access-Token', character.accessToken)
          .send({ stat: 'strength' }),
      ),
    );

    const statuses = responses.map((res) => res.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 400)).toHaveLength(4);

    const persisted = await prisma.character.findUniqueOrThrow({
      where: { id: character.id },
    });
    expect(persisted.unspentStatPoints).toBe(0);
    expect(persisted.strength).toBe(2);
  });
});
