import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Server } from 'node:http';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

describe('TASK-01: Monorepo & DB infrastructure (e2e)', () => {
  let testDb: TestDatabase;
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    testDb = createTestDatabase();
    ({ app, prisma } = await createTestApp());
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (testDb) {
      testDb.cleanup();
    }
  });

  it('1. GET /api/health returns 200 and { status: "ok", db: "ok" }', async () => {
    const httpServer = app.getHttpServer() as Server;
    const response = await request(httpServer).get('/api/health').expect(200);

    expect(response.body).toEqual({ status: 'ok', db: 'ok' });
  });

  it('2. Freshly migrated database has all 13 tables created and 0 records', async () => {
    const tables = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations' ORDER BY name;",
    );
    const tableNames = tables.map((row) => row.name);

    expect(tableNames).toEqual([
      'CallRoom',
      'Character',
      'CharacterNote',
      'DiceRoll',
      'InventoryItem',
      'PlayerNote',
      'Quest',
      'QuestAssignment',
      'QuestStep',
      'Relation',
      'Skill',
      'Spell',
      'StatusEffect',
    ]);

    const counts = await Promise.all([
      prisma.callRoom.count(),
      prisma.character.count(),
      prisma.skill.count(),
      prisma.spell.count(),
      prisma.statusEffect.count(),
      prisma.inventoryItem.count(),
      prisma.characterNote.count(),
      prisma.playerNote.count(),
      prisma.quest.count(),
      prisma.questStep.count(),
      prisma.questAssignment.count(),
      prisma.diceRoll.count(),
      prisma.relation.count(),
    ]);

    expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('3. SQLite PRAGMAs (journal_mode=wal, foreign_keys=1, busy_timeout=5000) are active', async () => {
    const journalRows = await prisma.$queryRawUnsafe<
      Array<{ journal_mode: string }>
    >('PRAGMA journal_mode;');
    const foreignKeysRows = await prisma.$queryRawUnsafe<
      Array<{ foreign_keys: number | bigint }>
    >('PRAGMA foreign_keys;');
    const busyTimeoutRows = await prisma.$queryRawUnsafe<
      Array<{ timeout: number | bigint }>
    >('PRAGMA busy_timeout;');

    expect(journalRows[0]?.journal_mode.toLowerCase()).toBe('wal');
    expect(Number(foreignKeysRows[0]?.foreign_keys)).toBe(1);
    expect(Number(busyTimeoutRows[0]?.timeout)).toBe(5000);
  });

  it('4. Character defaults set level=1, stats=1, unspentStatPoints=0 and unique accessToken', async () => {
    const first = await prisma.character.create({
      data: { name: 'Арагорн' },
    });
    const second = await prisma.character.create({
      data: { name: 'Гэндальф' },
    });

    try {
      expect(first.level).toBe(1);
      expect(first.strength).toBe(1);
      expect(first.agility).toBe(1);
      expect(first.magic).toBe(1);
      expect(first.unspentStatPoints).toBe(0);
      expect(first.avatarUrl).toBeNull();
      expect(typeof first.accessToken).toBe('string');
      expect(first.accessToken.length).toBeGreaterThan(0);

      expect(typeof second.accessToken).toBe('string');
      expect(second.accessToken.length).toBeGreaterThan(0);
      expect(second.accessToken).not.toBe(first.accessToken);
    } finally {
      await prisma.character.deleteMany({
        where: { id: { in: [first.id, second.id] } },
      });
    }
  });

  it('5. Deleting Character cascades to all child records while preserving Quest; deleting Quest cascades to QuestStep', async () => {
    const character = await prisma.character.create({
      data: {
        name: 'Лира',
        skills: {
          create: { name: 'Скрытность', description: 'Тихий шаг', level: 2 },
        },
        spells: {
          create: { name: 'Свет', description: 'Освещает путь' },
        },
        statusEffects: {
          create: {
            name: 'Благословение',
            description: '+1 к броскам',
            kind: 'BUFF',
            duration: '3 раунда',
          },
        },
        inventory: {
          create: { name: 'Отмычки', quantity: 3, description: 'Стальные' },
        },
        notes: {
          create: {
            title: 'Секрет мастера',
            content: 'Шпион гильдии',
            visibility: 'GM_ONLY',
          },
        },
        playerNotes: {
          create: {
            title: 'Дневник',
            content: 'Найти таверну у причала',
          },
        },
        relations: {
          create: {
            kind: 'FACTION',
            name: 'Гильдия воров',
            comment: 'Старый долг',
            value: -2,
            isGlobal: false,
          },
        },
      },
    });

    const quest = await prisma.quest.create({
      data: {
        title: 'Тайна маяка',
        description: 'Расследовать сигнал на побережье',
        steps: {
          create: [
            { sortOrder: 1, title: 'Добраться до берега' },
            { sortOrder: 2, title: 'Осмотреть башню', isHidden: true },
          ],
        },
        assignments: {
          create: { characterId: character.id },
        },
      },
    });

    expect(await prisma.skill.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.spell.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.statusEffect.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.inventoryItem.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.characterNote.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.playerNote.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.relation.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.questAssignment.count({ where: { characterId: character.id } })).toBe(1);
    expect(await prisma.questStep.count({ where: { questId: quest.id } })).toBe(2);

    await prisma.character.delete({ where: { id: character.id } });

    expect(await prisma.character.count({ where: { id: character.id } })).toBe(0);
    expect(await prisma.skill.count({ where: { characterId: character.id } })).toBe(0);
    expect(await prisma.spell.count({ where: { characterId: character.id } })).toBe(0);
    expect(await prisma.statusEffect.count({ where: { characterId: character.id } })).toBe(0);
    expect(await prisma.inventoryItem.count({ where: { characterId: character.id } })).toBe(0);
    expect(await prisma.characterNote.count({ where: { characterId: character.id } })).toBe(0);
    expect(await prisma.playerNote.count({ where: { characterId: character.id } })).toBe(0);
    expect(await prisma.relation.count({ where: { characterId: character.id } })).toBe(0);
    expect(await prisma.questAssignment.count({ where: { characterId: character.id } })).toBe(0);

    expect(await prisma.quest.count({ where: { id: quest.id } })).toBe(1);
    expect(await prisma.questStep.count({ where: { questId: quest.id } })).toBe(2);

    await prisma.quest.delete({ where: { id: quest.id } });

    expect(await prisma.quest.count({ where: { id: quest.id } })).toBe(0);
    expect(await prisma.questStep.count({ where: { questId: quest.id } })).toBe(0);
  });
});
