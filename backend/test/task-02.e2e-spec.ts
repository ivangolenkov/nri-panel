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

describe('TASK-02: Token Auth & Characters CRUD (e2e)', () => {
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

  it('1. Public access is preserved on GET /api/health without X-Access-Token', async () => {
    const response = await request(httpServer).get('/api/health').expect(200);
    expect(response.body).toEqual({ status: 'ok', db: 'ok' });
  });

  it('2. Returns 401 Unauthorized when X-Access-Token is missing, empty or invalid', async () => {
    await request(httpServer).get('/api/gm/characters').expect(401);
    await request(httpServer).get('/api/me').expect(401);

    await request(httpServer)
      .get('/api/gm/characters')
      .set('X-Access-Token', '')
      .expect(401);
    await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', '   ')
      .expect(401);

    await request(httpServer)
      .get('/api/gm/characters')
      .set('X-Access-Token', 'non-existent-token')
      .expect(401);
    await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', 'non-existent-token')
      .expect(401);
  });

  it('3. Enforces strict role isolation with 403 Forbidden', async () => {
    const player = await prisma.character.create({
      data: { name: 'Боромир' },
    });

    await request(httpServer)
      .get('/api/gm/characters')
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', player.accessToken)
      .send({ name: 'Фарамир' })
      .expect(403);

    await request(httpServer)
      .patch(`/api/gm/characters/${player.id}`)
      .set('X-Access-Token', player.accessToken)
      .send({ level: 5 })
      .expect(403);

    await request(httpServer)
      .delete(`/api/gm/characters/${player.id}`)
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .post(`/api/gm/characters/${player.id}/regenerate-token`)
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', gmToken)
      .expect(403);
  });

  it('4. GM CRUD characters: create, list, update (including 0 and negative ints), validation 400 and 404', async () => {
    const createRes = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: '  Леголас  ' })
      .expect(201);

    const created = createRes.body as CharacterResponse;
    expect(created.name).toBe('Леголас');
    expect(created.level).toBe(1);
    expect(created.strength).toBe(1);
    expect(created.agility).toBe(1);
    expect(created.magic).toBe(1);
    expect(created.unspentStatPoints).toBe(0);
    expect(typeof created.accessToken).toBe('string');
    expect((created.accessToken ?? '').length).toBeGreaterThan(0);
    expect(created.skills).toEqual([]);
    expect(created.spells).toEqual([]);
    expect(created.statusEffects).toEqual([]);
    expect(created.inventory).toEqual([]);
    expect(created.notes).toEqual([]);
    expect(created.playerNotes).toEqual([]);

    const createSecondRes = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Гимли',
        level: 0,
        strength: 5,
        agility: -1,
        magic: -3,
        unspentStatPoints: 2,
      })
      .expect(201);

    const second = createSecondRes.body as CharacterResponse;
    expect(second.accessToken).not.toBe(created.accessToken);
    expect(second.level).toBe(0);
    expect(second.strength).toBe(5);
    expect(second.agility).toBe(-1);
    expect(second.magic).toBe(-3);
    expect(second.unspentStatPoints).toBe(2);

    const listRes = await request(httpServer)
      .get('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .expect(200);

    const list = listRes.body as CharacterResponse[];
    expect(list).toHaveLength(2);
    expect(list.map((c) => c.id)).toEqual([created.id, second.id]);

    const patchRes = await request(httpServer)
      .patch(`/api/gm/characters/${created.id}`)
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Леголас Зеленолист',
        level: 0,
        strength: -2,
        agility: 4,
        magic: 0,
        unspentStatPoints: -1,
      })
      .expect(200);

    const updated = patchRes.body as CharacterResponse;
    expect(updated.name).toBe('Леголас Зеленолист');
    expect(updated.level).toBe(0);
    expect(updated.strength).toBe(-2);
    expect(updated.agility).toBe(4);
    expect(updated.magic).toBe(0);
    expect(updated.unspentStatPoints).toBe(-1);

    const persisted = await prisma.character.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(persisted.level).toBe(0);
    expect(persisted.strength).toBe(-2);
    expect(persisted.agility).toBe(4);
    expect(persisted.magic).toBe(0);
    expect(persisted.unspentStatPoints).toBe(-1);

    // Validation errors -> 400
    await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: '' })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: '   ' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/characters/${created.id}`)
      .set('X-Access-Token', gmToken)
      .send({ name: '' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/characters/${created.id}`)
      .set('X-Access-Token', gmToken)
      .send({ strength: 1.5 })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/characters/${created.id}`)
      .set('X-Access-Token', gmToken)
      .send({ level: '2' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/characters/${created.id}`)
      .set('X-Access-Token', gmToken)
      .send({ unknownField: 42 })
      .expect(400);

    // Non-existent character -> 404
    const missingId = 'non-existent-character-id';
    await request(httpServer)
      .patch(`/api/gm/characters/${missingId}`)
      .set('X-Access-Token', gmToken)
      .send({ level: 2 })
      .expect(404);

    await request(httpServer)
      .delete(`/api/gm/characters/${missingId}`)
      .set('X-Access-Token', gmToken)
      .expect(404);

    await request(httpServer)
      .post(`/api/gm/characters/${missingId}/regenerate-token`)
      .set('X-Access-Token', gmToken)
      .expect(404);
  });

  it('5. GET /api/me returns only own character sheet without accessToken and filters notes', async () => {
    const owner = await prisma.character.create({
      data: {
        name: 'Фродо',
        level: 3,
        strength: 2,
        agility: 4,
        magic: 3,
        unspentStatPoints: 1,
        notes: {
          create: [
            { title: 'Общая', content: 'Хоббит из Шира', visibility: 'ALL' },
            {
              title: 'Личная',
              content: 'Несёт Кольцо',
              visibility: 'OWNER_AND_GM',
            },
            {
              title: 'Для партии',
              content: 'Выглядит уставшим',
              visibility: 'OTHERS_AND_GM',
            },
            {
              title: 'Секрет ГМ',
              content: 'Тень растёт',
              visibility: 'GM_ONLY',
            },
          ],
        },
      },
    });

    await prisma.character.create({
      data: {
        name: 'Сэм',
        notes: {
          create: {
            title: 'Чужая заметка',
            content: 'Не должна попадать Фродо',
            visibility: 'ALL',
          },
        },
      },
    });

    const meRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', owner.accessToken)
      .expect(200);

    const me = meRes.body as CharacterResponse;
    expect(me.id).toBe(owner.id);
    expect(me.name).toBe('Фродо');
    expect(me.level).toBe(3);
    expect(me.strength).toBe(2);
    expect(me.agility).toBe(4);
    expect(me.magic).toBe(3);
    expect(me.unspentStatPoints).toBe(1);
    expect('accessToken' in me).toBe(false);
    expect(me.skills).toEqual([]);
    expect(me.spells).toEqual([]);
    expect(me.statusEffects).toEqual([]);
    expect(me.inventory).toEqual([]);
    expect(me.playerNotes).toEqual([]);
    expect(me.notes.map((n) => n.visibility)).toEqual([
      'ALL',
      'OWNER_AND_GM',
    ]);
  });

  it('6. Regenerating token and deleting character revoke old accessToken immediately', async () => {
    const createRes = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Гэндальф' })
      .expect(201);

    const created = createRes.body as CharacterResponse;
    const oldToken = created.accessToken!;

    await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', oldToken)
      .expect(200);

    const regenRes = await request(httpServer)
      .post(`/api/gm/characters/${created.id}/regenerate-token`)
      .set('X-Access-Token', gmToken)
      .expect(200);

    const regenerated = regenRes.body as CharacterResponse;
    const newToken = regenerated.accessToken!;
    expect(typeof newToken).toBe('string');
    expect(newToken.length).toBeGreaterThan(0);
    expect(newToken).not.toBe(oldToken);

    await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', oldToken)
      .expect(401);

    const meWithNewToken = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', newToken)
      .expect(200);
    expect((meWithNewToken.body as CharacterResponse).id).toBe(created.id);

    await request(httpServer)
      .delete(`/api/gm/characters/${created.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', newToken)
      .expect(401);

    await request(httpServer)
      .delete(`/api/gm/characters/${created.id}`)
      .set('X-Access-Token', gmToken)
      .expect(404);
  });
});
