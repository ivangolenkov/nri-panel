import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import { Visibility } from '@prisma/client';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface CharacterMeResponse {
  id: string;
  name: string;
  avatarUrl: string | null;
  accessToken?: string;
  level: number;
  strength: number;
  agility: number;
  magic: number;
  unspentStatPoints: number;
  skills: Array<{ id: string; name: string; level: number; description: string }>;
  spells: Array<{ id: string; name: string; description: string }>;
  statusEffects: Array<{
    id: string;
    name: string;
    kind: string;
    duration: string | null;
    description: string;
  }>;
  inventory: Array<{
    id: string;
    name: string;
    quantity: number;
    description: string;
  }>;
  notes: Array<{ id: string; title: string; visibility: string }>;
}

describe('Player Self-Editing API (e2e)', () => {
  const gmToken = 'test-gm-secret-token';
  let previousGmToken: string | undefined;
  let previousUploadDir: string | undefined;
  let tempUploadDir: string;
  let testDb: TestDatabase;
  let app: INestApplication;
  let prisma: PrismaService;
  let httpServer: Server;

  beforeAll(async () => {
    previousGmToken = process.env.GM_TOKEN;
    previousUploadDir = process.env.UPLOAD_DIR;
    process.env.GM_TOKEN = gmToken;
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nri-player-avatars-'));
    process.env.UPLOAD_DIR = tempUploadDir;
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
    if (previousUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = previousUploadDir;
    }
    if (app) {
      await app.close();
    }
    if (testDb) {
      testDb.cleanup();
    }
    if (tempUploadDir && fs.existsSync(tempUploadDir)) {
      fs.rmSync(tempUploadDir, { recursive: true, force: true });
    }
  });

  afterEach(async () => {
    await prisma.character.deleteMany();
  });

  it('1. Enforces 401 without token and 403 for GM token on all player self-edit endpoints', async () => {
    const player = await prisma.character.create({
      data: {
        name: 'Арагорн',
        skills: { create: { name: 'Следопытство', level: 1 } },
        spells: { create: { name: 'Искра' } },
        statusEffects: { create: { name: 'Усталость', kind: 'DEBUFF' } },
        inventory: { create: { name: 'Меч', quantity: 1 } },
      },
      include: {
        skills: true,
        spells: true,
        statusEffects: true,
        inventory: true,
      },
    });

    const endpoints: Array<{
      method: 'post' | 'patch' | 'delete';
      path: string;
      body?: Record<string, unknown>;
    }> = [
      { method: 'patch', path: '/api/me', body: { level: 5 } },
      { method: 'post', path: '/api/me/level-up' },
      { method: 'post', path: '/api/me/skills', body: { name: 'Скрытность' } },
      {
        method: 'patch',
        path: `/api/me/skills/${player.skills[0].id}`,
        body: { level: 2 },
      },
      { method: 'delete', path: `/api/me/skills/${player.skills[0].id}` },
      { method: 'post', path: '/api/me/spells', body: { name: 'Свет' } },
      {
        method: 'patch',
        path: `/api/me/spells/${player.spells[0].id}`,
        body: { name: 'Сияние' },
      },
      { method: 'delete', path: `/api/me/spells/${player.spells[0].id}` },
      { method: 'post', path: '/api/me/effects', body: { name: 'Яд' } },
      {
        method: 'patch',
        path: `/api/me/effects/${player.statusEffects[0].id}`,
        body: { kind: 'BUFF' },
      },
      { method: 'delete', path: `/api/me/effects/${player.statusEffects[0].id}` },
      { method: 'post', path: '/api/me/inventory', body: { name: 'Факел' } },
      {
        method: 'patch',
        path: `/api/me/inventory/${player.inventory[0].id}`,
        body: { quantity: 3 },
      },
      { method: 'delete', path: `/api/me/inventory/${player.inventory[0].id}` },
    ];

    for (const ep of endpoints) {
      const unauthReq = request(httpServer)[ep.method](ep.path);
      await unauthReq.send(ep.body).expect(401);

      const gmReq = request(httpServer)[ep.method](ep.path);
      await gmReq
        .set('X-Access-Token', gmToken)
        .send(ep.body)
        .expect(403);
    }
  });

  it('2. Allows player to update own parameters, level up, and upload avatar without leaking accessToken or secret GM notes', async () => {
    const player = await prisma.character.create({
      data: {
        name: 'Эльвира',
        level: 2,
        strength: 1,
        agility: 1,
        magic: 1,
        unspentStatPoints: 0,
        notes: {
          create: [
            { title: 'Публичная', content: 'A', visibility: Visibility.ALL },
            {
              title: 'Личная от ГМ',
              content: 'B',
              visibility: Visibility.OWNER_AND_GM,
            },
            {
              title: 'Секрет для других',
              content: 'C',
              visibility: Visibility.OTHERS_AND_GM,
            },
            { title: 'Тайна ГМ', content: 'D', visibility: Visibility.GM_ONLY },
          ],
        },
      },
    });

    const patchRes = await request(httpServer)
      .patch('/api/me')
      .set('X-Access-Token', player.accessToken)
      .send({
        name: 'Эльвира Следопыт',
        level: -1,
        strength: 5,
        agility: 0,
        magic: -2,
        unspentStatPoints: 3,
      })
      .expect(200);

    const patched = patchRes.body as CharacterMeResponse;
    expect(patched.name).toBe('Эльвира Следопыт');
    expect(patched.level).toBe(-1);
    expect(patched.strength).toBe(5);
    expect(patched.agility).toBe(0);
    expect(patched.magic).toBe(-2);
    expect(patched.unspentStatPoints).toBe(3);
    expect(patched.accessToken).toBeUndefined();
    expect(patched.notes.map((n) => n.visibility).sort()).toEqual([
      'ALL',
      'OWNER_AND_GM',
    ]);

    const levelUpRes = await request(httpServer)
      .post('/api/me/level-up')
      .set('X-Access-Token', player.accessToken)
      .expect(200);

    const leveled = levelUpRes.body as CharacterMeResponse;
    expect(leveled.level).toBe(0);
    expect(leveled.unspentStatPoints).toBe(4);
    expect(leveled.accessToken).toBeUndefined();
    expect(leveled.notes.map((n) => n.visibility).sort()).toEqual([
      'ALL',
      'OWNER_AND_GM',
    ]);

    const pngBuffer = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 3,
        background: { r: 220, g: 38, b: 38 },
      },
    })
      .png()
      .toBuffer();

    const avatarRes = await request(httpServer)
      .post('/api/me/avatar')
      .set('X-Access-Token', player.accessToken)
      .attach('file', pngBuffer, {
        filename: 'avatar.png',
        contentType: 'image/png',
      })
      .expect(200);

    const withAvatar = avatarRes.body as CharacterMeResponse;
    expect(withAvatar.avatarUrl).toMatch(/^\/uploads\//);
    expect(withAvatar.accessToken).toBeUndefined();
    expect(withAvatar.notes.map((n) => n.visibility).sort()).toEqual([
      'ALL',
      'OWNER_AND_GM',
    ]);
  });

  it('3. Allows player full CRUD on own skills, spells, status effects, and inventory (including negative integers)', async () => {
    const player = await prisma.character.create({
      data: { name: 'Гэндальф' },
    });

    // Skills
    const createdSkill = (
      await request(httpServer)
        .post('/api/me/skills')
        .set('X-Access-Token', player.accessToken)
        .send({ name: 'Скрытность', level: -2, description: 'Тяжёлый доспех' })
        .expect(201)
    ).body as { id: string; name: string; level: number };
    expect(createdSkill.level).toBe(-2);

    const updatedSkill = (
      await request(httpServer)
        .patch(`/api/me/skills/${createdSkill.id}`)
        .set('X-Access-Token', player.accessToken)
        .send({ level: 3, name: 'Тень' })
        .expect(200)
    ).body as { id: string; name: string; level: number };
    expect(updatedSkill.name).toBe('Тень');
    expect(updatedSkill.level).toBe(3);

    await request(httpServer)
      .delete(`/api/me/skills/${createdSkill.id}`)
      .set('X-Access-Token', player.accessToken)
      .expect(204);

    // Spells
    const createdSpell = (
      await request(httpServer)
        .post('/api/me/spells')
        .set('X-Access-Token', player.accessToken)
        .send({ name: 'Огненный шар', description: 'Урон по площади' })
        .expect(201)
    ).body as { id: string; name: string };
    expect(createdSpell.name).toBe('Огненный шар');

    const updatedSpell = (
      await request(httpServer)
        .patch(`/api/me/spells/${createdSpell.id}`)
        .set('X-Access-Token', player.accessToken)
        .send({ description: 'Большой взрыв' })
        .expect(200)
    ).body as { id: string; description: string };
    expect(updatedSpell.description).toBe('Большой взрыв');

    await request(httpServer)
      .delete(`/api/me/spells/${createdSpell.id}`)
      .set('X-Access-Token', player.accessToken)
      .expect(204);

    // Effects
    const createdEffect = (
      await request(httpServer)
        .post('/api/me/effects')
        .set('X-Access-Token', player.accessToken)
        .send({
          name: 'Благословение',
          kind: 'BUFF',
          duration: '3 хода',
          description: '+1 к броскам',
        })
        .expect(201)
    ).body as { id: string; kind: string; duration: string | null };
    expect(createdEffect.kind).toBe('BUFF');
    expect(createdEffect.duration).toBe('3 хода');

    const updatedEffect = (
      await request(httpServer)
        .patch(`/api/me/effects/${createdEffect.id}`)
        .set('X-Access-Token', player.accessToken)
        .send({ kind: 'DEBUFF', duration: null })
        .expect(200)
    ).body as { id: string; kind: string; duration: string | null };
    expect(updatedEffect.kind).toBe('DEBUFF');
    expect(updatedEffect.duration).toBeNull();

    await request(httpServer)
      .delete(`/api/me/effects/${createdEffect.id}`)
      .set('X-Access-Token', player.accessToken)
      .expect(204);

    // Inventory
    const createdItem = (
      await request(httpServer)
        .post('/api/me/inventory')
        .set('X-Access-Token', player.accessToken)
        .send({ name: 'Золотые монеты', quantity: -5, description: 'Долг' })
        .expect(201)
    ).body as { id: string; quantity: number };
    expect(createdItem.quantity).toBe(-5);

    const updatedItem = (
      await request(httpServer)
        .patch(`/api/me/inventory/${createdItem.id}`)
        .set('X-Access-Token', player.accessToken)
        .send({ quantity: 10 })
        .expect(200)
    ).body as { id: string; quantity: number };
    expect(updatedItem.quantity).toBe(10);

    await request(httpServer)
      .delete(`/api/me/inventory/${createdItem.id}`)
      .set('X-Access-Token', player.accessToken)
      .expect(204);
  });

  it('4. Prevents a player from editing or deleting another player character items (404)', async () => {
    const alice = await prisma.character.create({ data: { name: 'Алиса' } });
    const bob = await prisma.character.create({
      data: {
        name: 'Боб',
        skills: { create: { name: 'Кузнечное дело', level: 2 } },
        spells: { create: { name: 'Щит' } },
        statusEffects: { create: { name: 'Сонливость', kind: 'DEBUFF' } },
        inventory: { create: { name: 'Молот', quantity: 1 } },
      },
      include: {
        skills: true,
        spells: true,
        statusEffects: true,
        inventory: true,
      },
    });

    await request(httpServer)
      .patch(`/api/me/skills/${bob.skills[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .send({ level: 99 })
      .expect(404);
    await request(httpServer)
      .delete(`/api/me/skills/${bob.skills[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .expect(404);

    await request(httpServer)
      .patch(`/api/me/spells/${bob.spells[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .send({ name: 'Взлом' })
      .expect(404);
    await request(httpServer)
      .delete(`/api/me/spells/${bob.spells[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .expect(404);

    await request(httpServer)
      .patch(`/api/me/effects/${bob.statusEffects[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .send({ name: 'Снято' })
      .expect(404);
    await request(httpServer)
      .delete(`/api/me/effects/${bob.statusEffects[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .expect(404);

    await request(httpServer)
      .patch(`/api/me/inventory/${bob.inventory[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .send({ quantity: 0 })
      .expect(404);
    await request(httpServer)
      .delete(`/api/me/inventory/${bob.inventory[0].id}`)
      .set('X-Access-Token', alice.accessToken)
      .expect(404);

    const bobAfter = await prisma.character.findUniqueOrThrow({
      where: { id: bob.id },
      include: {
        skills: true,
        spells: true,
        statusEffects: true,
        inventory: true,
      },
    });
    expect(bobAfter.skills[0].level).toBe(2);
    expect(bobAfter.spells[0].name).toBe('Щит');
    expect(bobAfter.statusEffects[0].name).toBe('Сонливость');
    expect(bobAfter.inventory[0].quantity).toBe(1);
  });
});
