import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface SkillResponse {
  id: string;
  characterId: string;
  name: string;
  description: string;
  level: number;
}

interface SpellResponse {
  id: string;
  characterId: string;
  name: string;
  description: string;
}

interface StatusEffectResponse {
  id: string;
  characterId: string;
  name: string;
  description: string;
  kind: 'BUFF' | 'DEBUFF' | 'NEUTRAL';
  duration: string | null;
}

interface InventoryItemResponse {
  id: string;
  characterId: string;
  name: string;
  quantity: number;
  description: string;
}

interface CharacterSheetResponse {
  id: string;
  name: string;
  accessToken?: string;
  skills: SkillResponse[];
  spells: SpellResponse[];
  statusEffects: StatusEffectResponse[];
  inventory: InventoryItemResponse[];
}

describe('TASK-04: Skills, Spells, Status Effects & Inventory CRUD (e2e)', () => {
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

  it('1. Enforces auth (401) and role isolation (403) across all skills, spells, effects and inventory endpoints', async () => {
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

    const skillId = player.skills[0].id;
    const spellId = player.spells[0].id;
    const effectId = player.statusEffects[0].id;
    const itemId = player.inventory[0].id;

    const endpoints: Array<{
      method: 'post' | 'patch' | 'delete';
      path: string;
      body?: Record<string, unknown>;
    }> = [
      {
        method: 'post',
        path: `/api/gm/characters/${player.id}/skills`,
        body: { name: 'Скрытность' },
      },
      {
        method: 'patch',
        path: `/api/gm/skills/${skillId}`,
        body: { level: 2 },
      },
      { method: 'delete', path: `/api/gm/skills/${skillId}` },
      {
        method: 'post',
        path: `/api/gm/characters/${player.id}/spells`,
        body: { name: 'Свет' },
      },
      {
        method: 'patch',
        path: `/api/gm/spells/${spellId}`,
        body: { name: 'Яркая искра' },
      },
      { method: 'delete', path: `/api/gm/spells/${spellId}` },
      {
        method: 'post',
        path: `/api/gm/characters/${player.id}/effects`,
        body: { name: 'Благословение', kind: 'BUFF' },
      },
      {
        method: 'patch',
        path: `/api/gm/effects/${effectId}`,
        body: { kind: 'NEUTRAL' },
      },
      { method: 'delete', path: `/api/gm/effects/${effectId}` },
      {
        method: 'post',
        path: `/api/gm/characters/${player.id}/inventory`,
        body: { name: 'Факел' },
      },
      {
        method: 'patch',
        path: `/api/gm/inventory/${itemId}`,
        body: { quantity: 2 },
      },
      { method: 'delete', path: `/api/gm/inventory/${itemId}` },
    ];

    for (const endpoint of endpoints) {
      const api = request(httpServer);
      const unauthReq = api[endpoint.method](endpoint.path);
      if (endpoint.body) {
        unauthReq.send(endpoint.body);
      }
      await unauthReq.expect(401);

      const playerReq = api[endpoint.method](endpoint.path).set(
        'X-Access-Token',
        player.accessToken,
      );
      if (endpoint.body) {
        playerReq.send(endpoint.body);
      }
      await playerReq.expect(403);
    }
  });

  it('2. Full Skill lifecycle: defaults, positive/negative levels, 400 validation, delete and removal from /api/me', async () => {
    const character = await prisma.character.create({
      data: { name: 'Леголас' },
    });

    const createDefaultRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/skills`)
      .set('X-Access-Token', gmToken)
      .send({ name: '  Стрельба из лука  ' })
      .expect(201);

    const createdSkill = createDefaultRes.body as SkillResponse;
    expect(createdSkill.characterId).toBe(character.id);
    expect(createdSkill.name).toBe('Стрельба из лука');
    expect(createdSkill.description).toBe('');
    expect(createdSkill.level).toBe(0);

    const createNegativeRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/skills`)
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Тяжёлая броня',
        description: 'Штраф за отсутствие практики',
        level: -3,
      })
      .expect(201);

    const negativeSkill = createNegativeRes.body as SkillResponse;
    expect(negativeSkill.level).toBe(-3);
    expect(negativeSkill.description).toBe('Штраф за отсутствие практики');

    const patchPlusRes = await request(httpServer)
      .patch(`/api/gm/skills/${createdSkill.id}`)
      .set('X-Access-Token', gmToken)
      .send({ level: 3, description: 'Меткий выстрел' })
      .expect(200);

    expect((patchPlusRes.body as SkillResponse).level).toBe(3);
    expect((patchPlusRes.body as SkillResponse).description).toBe(
      'Меткий выстрел',
    );

    const patchMinusRes = await request(httpServer)
      .patch(`/api/gm/skills/${createdSkill.id}`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Акробатика', level: -2 })
      .expect(200);

    const patchedMinus = patchMinusRes.body as SkillResponse;
    expect(patchedMinus.name).toBe('Акробатика');
    expect(patchedMinus.level).toBe(-2);

    // Invalid payloads -> 400
    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/skills`)
      .set('X-Access-Token', gmToken)
      .send({ name: '   ' })
      .expect(400);

    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/skills`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Тест', level: 1.5 })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/skills/${createdSkill.id}`)
      .set('X-Access-Token', gmToken)
      .send({ level: 1.5 })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/skills/${createdSkill.id}`)
      .set('X-Access-Token', gmToken)
      .send({ level: '2' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/skills/${createdSkill.id}`)
      .set('X-Access-Token', gmToken)
      .send({ level: null })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/skills/${createdSkill.id}`)
      .set('X-Access-Token', gmToken)
      .send({ extra: true })
      .expect(400);

    await request(httpServer)
      .delete(`/api/gm/skills/${createdSkill.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    const meRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', character.accessToken)
      .expect(200);

    const me = meRes.body as CharacterSheetResponse;
    expect(me.skills).toHaveLength(1);
    expect(me.skills[0]?.id).toBe(negativeSkill.id);
    expect(me.skills[0]?.level).toBe(-3);
  });

  it('3. Full Spell lifecycle: create, edit, 400 validation and delete', async () => {
    const character = await prisma.character.create({
      data: { name: 'Гэндальф' },
    });

    const createRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/spells`)
      .set('X-Access-Token', gmToken)
      .send({ name: '  Свет Истари  ' })
      .expect(201);

    const created = createRes.body as SpellResponse;
    expect(created.characterId).toBe(character.id);
    expect(created.name).toBe('Свет Истари');
    expect(created.description).toBe('');

    const patchRes = await request(httpServer)
      .patch(`/api/gm/spells/${created.id}`)
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Пламя Анора',
        description: 'Ослепляющая вспышка против порождений тьмы',
      })
      .expect(200);

    const updated = patchRes.body as SpellResponse;
    expect(updated.name).toBe('Пламя Анора');
    expect(updated.description).toBe(
      'Ослепляющая вспышка против порождений тьмы',
    );

    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/spells`)
      .set('X-Access-Token', gmToken)
      .send({ name: '' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/spells/${created.id}`)
      .set('X-Access-Token', gmToken)
      .send({ description: 42 })
      .expect(400);

    await request(httpServer)
      .delete(`/api/gm/spells/${created.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    const meRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', character.accessToken)
      .expect(200);

    expect((meRes.body as CharacterSheetResponse).spells).toEqual([]);
  });

  it('4. Full StatusEffect lifecycle: default NEUTRAL, BUFF/DEBUFF + duration, clearing duration with null, 400 invalid kind and delete', async () => {
    const character = await prisma.character.create({
      data: { name: 'Фродо' },
    });

    const neutralRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/effects`)
      .set('X-Access-Token', gmToken)
      .send({ name: '  Бремя Кольца  ' })
      .expect(201);

    const neutralEffect = neutralRes.body as StatusEffectResponse;
    expect(neutralEffect.name).toBe('Бремя Кольца');
    expect(neutralEffect.kind).toBe('NEUTRAL');
    expect(neutralEffect.description).toBe('');
    expect(neutralEffect.duration).toBeNull();

    const buffRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/effects`)
      .set('X-Access-Token', gmToken)
      .send({
        name: 'Свет Эарендила',
        description: 'Освещает темноту',
        kind: 'BUFF',
        duration: '2 сцены',
      })
      .expect(201);

    const buffEffect = buffRes.body as StatusEffectResponse;
    expect(buffEffect.kind).toBe('BUFF');
    expect(buffEffect.duration).toBe('2 сцены');

    // PATCH without duration preserves existing duration
    const renameBuffRes = await request(httpServer)
      .patch(`/api/gm/effects/${buffEffect.id}`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Свет Фиала', kind: 'DEBUFF' })
      .expect(200);

    const renamedBuff = renameBuffRes.body as StatusEffectResponse;
    expect(renamedBuff.name).toBe('Свет Фиала');
    expect(renamedBuff.kind).toBe('DEBUFF');
    expect(renamedBuff.duration).toBe('2 сцены');

    // Clear duration with null
    const clearDurationRes = await request(httpServer)
      .patch(`/api/gm/effects/${buffEffect.id}`)
      .set('X-Access-Token', gmToken)
      .send({ duration: null })
      .expect(200);

    expect((clearDurationRes.body as StatusEffectResponse).duration).toBeNull();

    // Invalid kind / payloads -> 400
    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/effects`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Аура', kind: 'MAGIC' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/effects/${buffEffect.id}`)
      .set('X-Access-Token', gmToken)
      .send({ kind: null })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/effects/${buffEffect.id}`)
      .set('X-Access-Token', gmToken)
      .send({ duration: 10 })
      .expect(400);

    await request(httpServer)
      .delete(`/api/gm/effects/${neutralEffect.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    const meRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', character.accessToken)
      .expect(200);

    const me = meRes.body as CharacterSheetResponse;
    expect(me.statusEffects).toHaveLength(1);
    expect(me.statusEffects[0]?.id).toBe(buffEffect.id);
    expect(me.statusEffects[0]?.duration).toBeNull();
  });

  it('5. Full InventoryItem lifecycle: default quantity 1, zero and negative quantities, 400 validation and delete', async () => {
    const character = await prisma.character.create({
      data: { name: 'Сэм' },
    });

    const createRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/inventory`)
      .set('X-Access-Token', gmToken)
      .send({ name: '  Лембас  ' })
      .expect(201);

    const item = createRes.body as InventoryItemResponse;
    expect(item.characterId).toBe(character.id);
    expect(item.name).toBe('Лембас');
    expect(item.quantity).toBe(1);
    expect(item.description).toBe('');

    const zeroRes = await request(httpServer)
      .patch(`/api/gm/inventory/${item.id}`)
      .set('X-Access-Token', gmToken)
      .send({ quantity: 0, description: 'Запас закончился' })
      .expect(200);

    expect((zeroRes.body as InventoryItemResponse).quantity).toBe(0);
    expect((zeroRes.body as InventoryItemResponse).description).toBe(
      'Запас закончился',
    );

    const negativeRes = await request(httpServer)
      .patch(`/api/gm/inventory/${item.id}`)
      .set('X-Access-Token', gmToken)
      .send({ quantity: -5 })
      .expect(200);

    expect((negativeRes.body as InventoryItemResponse).quantity).toBe(-5);

    const createNegativeRes = await request(httpServer)
      .post(`/api/gm/characters/${character.id}/inventory`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Долг таверне', quantity: -10 })
      .expect(201);

    expect((createNegativeRes.body as InventoryItemResponse).quantity).toBe(
      -10,
    );

    // Invalid payloads -> 400
    await request(httpServer)
      .post(`/api/gm/characters/${character.id}/inventory`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Тест', quantity: 2.5 })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/inventory/${item.id}`)
      .set('X-Access-Token', gmToken)
      .send({ quantity: '3' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/inventory/${item.id}`)
      .set('X-Access-Token', gmToken)
      .send({ quantity: null })
      .expect(400);

    await request(httpServer)
      .delete(`/api/gm/inventory/${item.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    const meRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', character.accessToken)
      .expect(200);

    const me = meRes.body as CharacterSheetResponse;
    expect(me.inventory).toHaveLength(1);
    expect(me.inventory[0]?.id).toBe(
      (createNegativeRes.body as InventoryItemResponse).id,
    );
  });

  it('6. Isolates collections per character in GET /api/me & GET /api/gm/characters, preserves deterministic ordering, handles 404 and cascades on delete', async () => {
    const first = await prisma.character.create({ data: { name: 'Боромир' } });
    const second = await prisma.character.create({ data: { name: 'Фарамир' } });

    const s1 = (
      await request(httpServer)
        .post(`/api/gm/characters/${first.id}/skills`)
        .set('X-Access-Token', gmToken)
        .send({ name: 'Фехтование', level: 2 })
        .expect(201)
    ).body as SkillResponse;
    const s2 = (
      await request(httpServer)
        .post(`/api/gm/characters/${first.id}/skills`)
        .set('X-Access-Token', gmToken)
        .send({ name: 'Верховая езда', level: 1 })
        .expect(201)
    ).body as SkillResponse;

    const sp1 = (
      await request(httpServer)
        .post(`/api/gm/characters/${first.id}/spells`)
        .set('X-Access-Token', gmToken)
        .send({ name: 'Боевой клич' })
        .expect(201)
    ).body as SpellResponse;
    const ef1 = (
      await request(httpServer)
        .post(`/api/gm/characters/${first.id}/effects`)
        .set('X-Access-Token', gmToken)
        .send({ name: 'Решимость', kind: 'BUFF' })
        .expect(201)
    ).body as StatusEffectResponse;
    const inv1 = (
      await request(httpServer)
        .post(`/api/gm/characters/${first.id}/inventory`)
        .set('X-Access-Token', gmToken)
        .send({ name: 'Рог Гондора', quantity: 1 })
        .expect(201)
    ).body as InventoryItemResponse;

    const secondSkill = (
      await request(httpServer)
        .post(`/api/gm/characters/${second.id}/skills`)
        .set('X-Access-Token', gmToken)
        .send({ name: 'Скрытность', level: 3 })
        .expect(201)
    ).body as SkillResponse;

    const expectedFirstSkillIds = [s1.id, s2.id].sort();

    const firstMeRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', first.accessToken)
      .expect(200);
    const firstMe = firstMeRes.body as CharacterSheetResponse;
    expect(firstMe.skills.map((s) => s.id)).toEqual(expectedFirstSkillIds);
    expect(firstMe.spells.map((s) => s.id)).toEqual([sp1.id]);
    expect(firstMe.statusEffects.map((e) => e.id)).toEqual([ef1.id]);
    expect(firstMe.inventory.map((i) => i.id)).toEqual([inv1.id]);

    const secondMeRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', second.accessToken)
      .expect(200);
    const secondMe = secondMeRes.body as CharacterSheetResponse;
    expect(secondMe.skills.map((s) => s.id)).toEqual([secondSkill.id]);
    expect(secondMe.spells).toEqual([]);
    expect(secondMe.statusEffects).toEqual([]);
    expect(secondMe.inventory).toEqual([]);

    const gmListRes = await request(httpServer)
      .get('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .expect(200);
    const gmList = gmListRes.body as CharacterSheetResponse[];
    expect(gmList).toHaveLength(2);
    const gmFirst = gmList.find((c) => c.id === first.id)!;
    const gmSecond = gmList.find((c) => c.id === second.id)!;
    expect(gmFirst.skills.map((s) => s.id)).toEqual(expectedFirstSkillIds);
    expect(gmFirst.spells.map((s) => s.id)).toEqual([sp1.id]);
    expect(gmFirst.statusEffects.map((e) => e.id)).toEqual([ef1.id]);
    expect(gmFirst.inventory.map((i) => i.id)).toEqual([inv1.id]);
    expect(gmSecond.skills.map((s) => s.id)).toEqual([secondSkill.id]);
    expect(gmSecond.spells).toEqual([]);
    expect(gmSecond.statusEffects).toEqual([]);
    expect(gmSecond.inventory).toEqual([]);

    // 404 for missing characterId and missing item IDs
    const missingId = 'non-existent-id';
    await request(httpServer)
      .post(`/api/gm/characters/${missingId}/skills`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Навык' })
      .expect(404);
    await request(httpServer)
      .post(`/api/gm/characters/${missingId}/spells`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Заклинание' })
      .expect(404);
    await request(httpServer)
      .post(`/api/gm/characters/${missingId}/effects`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Эффект' })
      .expect(404);
    await request(httpServer)
      .post(`/api/gm/characters/${missingId}/inventory`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Предмет' })
      .expect(404);

    await request(httpServer)
      .patch(`/api/gm/skills/${missingId}`)
      .set('X-Access-Token', gmToken)
      .send({ level: 1 })
      .expect(404);
    await request(httpServer)
      .delete(`/api/gm/skills/${missingId}`)
      .set('X-Access-Token', gmToken)
      .expect(404);

    await request(httpServer)
      .patch(`/api/gm/spells/${missingId}`)
      .set('X-Access-Token', gmToken)
      .send({ name: 'Новое' })
      .expect(404);
    await request(httpServer)
      .delete(`/api/gm/spells/${missingId}`)
      .set('X-Access-Token', gmToken)
      .expect(404);

    await request(httpServer)
      .patch(`/api/gm/effects/${missingId}`)
      .set('X-Access-Token', gmToken)
      .send({ kind: 'BUFF' })
      .expect(404);
    await request(httpServer)
      .delete(`/api/gm/effects/${missingId}`)
      .set('X-Access-Token', gmToken)
      .expect(404);

    await request(httpServer)
      .patch(`/api/gm/inventory/${missingId}`)
      .set('X-Access-Token', gmToken)
      .send({ quantity: 2 })
      .expect(404);
    await request(httpServer)
      .delete(`/api/gm/inventory/${missingId}`)
      .set('X-Access-Token', gmToken)
      .expect(404);

    // Cascade delete when character is deleted
    await request(httpServer)
      .delete(`/api/gm/characters/${first.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    expect(
      await prisma.skill.findMany({ where: { characterId: first.id } }),
    ).toEqual([]);
    expect(
      await prisma.spell.findMany({ where: { characterId: first.id } }),
    ).toEqual([]);
    expect(
      await prisma.statusEffect.findMany({ where: { characterId: first.id } }),
    ).toEqual([]);
    expect(
      await prisma.inventoryItem.findMany({ where: { characterId: first.id } }),
    ).toEqual([]);
    expect(
      await prisma.skill.findMany({ where: { characterId: second.id } }),
    ).toHaveLength(1);
  });
});
