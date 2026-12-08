import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

type QuestStatusValue = 'ACTIVE' | 'COMPLETED' | 'FAILED';

interface GmQuestStepResponse {
  id: string;
  questId: string;
  sortOrder: number;
  title: string;
  status: QuestStatusValue;
  isHidden: boolean;
}

interface GmQuestResponse {
  id: string;
  title: string;
  description: string;
  status: QuestStatusValue;
  isGlobal: boolean;
  characterIds: string[];
  steps: GmQuestStepResponse[];
  createdAt: string;
  updatedAt: string;
}

interface PlayerQuestStepResponse {
  id: string;
  questId: string;
  sortOrder: number;
  title: string;
  status: QuestStatusValue;
  [key: string]: unknown;
}

interface PlayerQuestResponse {
  id: string;
  title: string;
  description: string;
  status: QuestStatusValue;
  isGlobal: boolean;
  steps: PlayerQuestStepResponse[];
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
}

describe('TASK-06: Quests, Steps & Assignments (e2e)', () => {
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
    await prisma.quest.deleteMany();
    await prisma.character.deleteMany();
  });

  it('1. Enforces role-based authorization on GM and player quest endpoints', async () => {
    const player = await prisma.character.create({ data: { name: 'Игрок А' } });

    const questRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Спасти деревню', isGlobal: true })
      .expect(201);
    const quest = questRes.body as GmQuestResponse;

    const stepRes = await request(httpServer)
      .post(`/api/gm/quests/${quest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Поговорить со старостой' })
      .expect(201);
    const step = stepRes.body as GmQuestStepResponse;

    // Missing token -> 401
    await request(httpServer).get('/api/gm/quests').expect(401);
    await request(httpServer).get('/api/quests').expect(401);

    // PLAYER receives 403 on all /api/gm/quests* and /api/gm/steps* endpoints
    await request(httpServer)
      .get('/api/gm/quests')
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', player.accessToken)
      .send({ title: 'Взлом' })
      .expect(403);

    await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}`)
      .set('X-Access-Token', player.accessToken)
      .send({ title: 'Взлом' })
      .expect(403);

    await request(httpServer)
      .delete(`/api/gm/quests/${quest.id}`)
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .post(`/api/gm/quests/${quest.id}/steps`)
      .set('X-Access-Token', player.accessToken)
      .send({ title: 'Шаг' })
      .expect(403);

    await request(httpServer)
      .patch(`/api/gm/steps/${step.id}`)
      .set('X-Access-Token', player.accessToken)
      .send({ title: 'Шаг' })
      .expect(403);

    await request(httpServer)
      .delete(`/api/gm/steps/${step.id}`)
      .set('X-Access-Token', player.accessToken)
      .expect(403);

    await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}/steps/reorder`)
      .set('X-Access-Token', player.accessToken)
      .send({ stepIds: [step.id] })
      .expect(403);

    // GM receives 403 on GET /api/quests
    await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', gmToken)
      .expect(403);
  });

  it('2. Filters quests by isGlobal and QuestAssignment, validates characterIds, and cascades on delete', async () => {
    const playerA = await prisma.character.create({ data: { name: 'Игрок А' } });
    const playerB = await prisma.character.create({ data: { name: 'Игрок Б' } });
    const playerC = await prisma.character.create({ data: { name: 'Игрок В' } });

    // Unknown characterId in POST -> 400
    await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Битое назначение',
        characterIds: [playerA.id, 'missing-character-id'],
      })
      .expect(400);

    // Global quest visible to A, B, C
    const globalRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Глобальный поход',
        description: 'Для всей партии',
        isGlobal: true,
      })
      .expect(201);
    const globalQuest = globalRes.body as GmQuestResponse;
    expect(globalQuest.isGlobal).toBe(true);
    expect(globalQuest.characterIds).toEqual([]);

    // Assigned quest for A and B (deduplicates characterIds)
    const privateRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Секрет гильдии',
        isGlobal: false,
        characterIds: [playerA.id, playerB.id, playerA.id],
      })
      .expect(201);
    const privateQuest = privateRes.body as GmQuestResponse;
    expect(new Set(privateQuest.characterIds)).toEqual(
      new Set([playerA.id, playerB.id]),
    );

    const aInitial = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', playerA.accessToken)
      .expect(200);
    const bInitial = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', playerB.accessToken)
      .expect(200);
    const cInitial = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', playerC.accessToken)
      .expect(200);

    const aInitialQuests = aInitial.body as PlayerQuestResponse[];
    const bInitialQuests = bInitial.body as PlayerQuestResponse[];
    const cInitialQuests = cInitial.body as PlayerQuestResponse[];

    expect(aInitialQuests.map((q) => q.id)).toEqual([
      privateQuest.id,
      globalQuest.id,
    ]);
    expect(bInitialQuests.map((q) => q.id)).toEqual([
      privateQuest.id,
      globalQuest.id,
    ]);
    expect(cInitialQuests.map((q) => q.id)).toEqual([globalQuest.id]);

    // Player response must not expose characterIds
    for (const q of aInitialQuests) {
      expect(q).not.toHaveProperty('characterIds');
    }

    // Unknown characterId in PATCH -> 400 and preserves previous assignments
    await request(httpServer)
      .patch(`/api/gm/quests/${privateQuest.id}`)
      .set('X-Access-Token', gmToken)
      .send({ characterIds: ['nonexistent-char'] })
      .expect(400);

    // Reassign to [C] atomically removes from A and B and opens to C
    const reassignedRes = await request(httpServer)
      .patch(`/api/gm/quests/${privateQuest.id}`)
      .set('X-Access-Token', gmToken)
      .send({ characterIds: [playerC.id] })
      .expect(200);
    expect((reassignedRes.body as GmQuestResponse).characterIds).toEqual([
      playerC.id,
    ]);

    // Updating title without characterIds keeps [C]
    const renamedRes = await request(httpServer)
      .patch(`/api/gm/quests/${privateQuest.id}`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Секрет для В' })
      .expect(200);
    expect((renamedRes.body as GmQuestResponse).characterIds).toEqual([
      playerC.id,
    ]);

    const aAfter = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', playerA.accessToken)
      .expect(200);
    const bAfter = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', playerB.accessToken)
      .expect(200);
    const cAfter = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', playerC.accessToken)
      .expect(200);

    expect((aAfter.body as PlayerQuestResponse[]).map((q) => q.id)).toEqual([
      globalQuest.id,
    ]);
    expect((bAfter.body as PlayerQuestResponse[]).map((q) => q.id)).toEqual([
      globalQuest.id,
    ]);
    expect((cAfter.body as PlayerQuestResponse[]).map((q) => q.id)).toEqual([
      privateQuest.id,
      globalQuest.id,
    ]);

    // Delete private quest cascades steps and assignments
    await request(httpServer)
      .post(`/api/gm/quests/${privateQuest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Временный шаг' })
      .expect(201);

    await request(httpServer)
      .delete(`/api/gm/quests/${privateQuest.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    const remainingSteps = await prisma.questStep.count({
      where: { questId: privateQuest.id },
    });
    const remainingAssignments = await prisma.questAssignment.count({
      where: { questId: privateQuest.id },
    });
    expect(remainingSteps).toBe(0);
    expect(remainingAssignments).toBe(0);
  });

  it('3. Hides isHidden steps from players and returns quests with 0 visible steps as steps: []', async () => {
    const player = await prisma.character.create({ data: { name: 'Герой' } });

    const mixedQuestRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Смешанный квест', characterIds: [player.id] })
      .expect(201);
    const mixedQuest = mixedQuestRes.body as GmQuestResponse;

    const allHiddenQuestRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Только скрытые шаги', isGlobal: true })
      .expect(201);
    const allHiddenQuest = allHiddenQuestRes.body as GmQuestResponse;

    const emptyQuestRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Квест без шагов', isGlobal: true })
      .expect(201);
    const emptyQuest = emptyQuestRes.body as GmQuestResponse;

    // 3 steps: visible (0), hidden (1), visible (2)
    await request(httpServer)
      .post(`/api/gm/quests/${mixedQuest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Открытый шаг 1', isHidden: false })
      .expect(201);

    await request(httpServer)
      .post(`/api/gm/quests/${mixedQuest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Тайный шаг', isHidden: true })
      .expect(201);

    await request(httpServer)
      .post(`/api/gm/quests/${mixedQuest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Открытый шаг 2', isHidden: false })
      .expect(201);

    // Hidden step on allHiddenQuest + negative explicit sortOrder check
    const hiddenOnlyStepRes = await request(httpServer)
      .post(`/api/gm/quests/${allHiddenQuest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Секрет', isHidden: true, sortOrder: -3 })
      .expect(201);
    expect((hiddenOnlyStepRes.body as GmQuestStepResponse).sortOrder).toBe(-3);

    // GM sees all 3 steps on mixedQuest including hidden
    const gmRes = await request(httpServer)
      .get('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .expect(200);
    const gmMixed = (gmRes.body as GmQuestResponse[]).find(
      (q) => q.id === mixedQuest.id,
    );
    expect(gmMixed?.steps.map((s) => s.title)).toEqual([
      'Открытый шаг 1',
      'Тайный шаг',
      'Открытый шаг 2',
    ]);
    expect(gmMixed?.steps.map((s) => s.sortOrder)).toEqual([0, 1, 2]);

    // Player sees 2 open steps (without isHidden property) and steps: [] on the other two quests
    const playerRes = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', player.accessToken)
      .expect(200);
    const playerQuests = playerRes.body as PlayerQuestResponse[];

    const playerMixed = playerQuests.find((q) => q.id === mixedQuest.id);
    const playerAllHidden = playerQuests.find(
      (q) => q.id === allHiddenQuest.id,
    );
    const playerEmpty = playerQuests.find((q) => q.id === emptyQuest.id);

    expect(playerMixed?.steps.map((s) => s.title)).toEqual([
      'Открытый шаг 1',
      'Открытый шаг 2',
    ]);
    for (const step of playerMixed?.steps ?? []) {
      expect(step).not.toHaveProperty('isHidden');
    }

    expect(playerAllHidden).toBeDefined();
    expect(playerAllHidden?.steps).toEqual([]);

    expect(playerEmpty).toBeDefined();
    expect(playerEmpty?.steps).toEqual([]);
  });

  it('4. Keeps quest status and step statuses completely independent', async () => {
    const player = await prisma.character.create({ data: { name: 'Следопыт' } });

    const questRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Охота на грифона', characterIds: [player.id] })
      .expect(201);
    const quest = questRes.body as GmQuestResponse;

    const step1Res = await request(httpServer)
      .post(`/api/gm/quests/${quest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Найти следы', status: 'COMPLETED' })
      .expect(201);
    const step1 = step1Res.body as GmQuestStepResponse;

    const step2Res = await request(httpServer)
      .post(`/api/gm/quests/${quest.id}/steps`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Сразиться с тварью', status: 'ACTIVE' })
      .expect(201);
    const step2 = step2Res.body as GmQuestStepResponse;

    // Transition quest to FAILED -> step statuses remain COMPLETED and ACTIVE
    const failedRes = await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}`)
      .set('X-Access-Token', gmToken)
      .send({ status: 'FAILED' })
      .expect(200);
    const failedQuest = failedRes.body as GmQuestResponse;
    expect(failedQuest.status).toBe('FAILED');
    expect(failedQuest.steps.find((s) => s.id === step1.id)?.status).toBe(
      'COMPLETED',
    );
    expect(failedQuest.steps.find((s) => s.id === step2.id)?.status).toBe(
      'ACTIVE',
    );

    // Transition quest to COMPLETED -> step statuses still unchanged
    const completedRes = await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}`)
      .set('X-Access-Token', gmToken)
      .send({ status: 'COMPLETED' })
      .expect(200);
    const completedQuest = completedRes.body as GmQuestResponse;
    expect(completedQuest.status).toBe('COMPLETED');
    expect(completedQuest.steps.find((s) => s.id === step1.id)?.status).toBe(
      'COMPLETED',
    );
    expect(completedQuest.steps.find((s) => s.id === step2.id)?.status).toBe(
      'ACTIVE',
    );

    // Step can also be updated and deleted independently
    const patchedStepRes = await request(httpServer)
      .patch(`/api/gm/steps/${step2.id}`)
      .set('X-Access-Token', gmToken)
      .send({ status: 'FAILED', title: 'Отступить к лагерю' })
      .expect(200);
    expect((patchedStepRes.body as GmQuestStepResponse).status).toBe('FAILED');
    expect((patchedStepRes.body as GmQuestStepResponse).title).toBe(
      'Отступить к лагерю',
    );

    await request(httpServer)
      .delete(`/api/gm/steps/${step1.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    const playerQuestsRes = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', player.accessToken)
      .expect(200);
    const playerQuest = (playerQuestsRes.body as PlayerQuestResponse[])[0];
    expect(playerQuest.status).toBe('COMPLETED');
    expect(playerQuest.steps).toHaveLength(1);
    expect(playerQuest.steps[0].id).toBe(step2.id);
    expect(playerQuest.steps[0].status).toBe('FAILED');
  });

  it('5. Reorders steps atomically and validates stepIds mismatches, duplicates, and foreign steps', async () => {
    const player = await prisma.character.create({ data: { name: 'Бард' } });

    const questRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Баллада о короле', isGlobal: true })
      .expect(201);
    const quest = questRes.body as GmQuestResponse;

    const otherQuestRes = await request(httpServer)
      .post('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Чужой квест', isGlobal: true })
      .expect(201);
    const otherQuest = otherQuestRes.body as GmQuestResponse;

    const s1 = (
      await request(httpServer)
        .post(`/api/gm/quests/${quest.id}/steps`)
        .set('X-Access-Token', gmToken)
        .send({ title: 'Первый' })
        .expect(201)
    ).body as GmQuestStepResponse;

    const s2 = (
      await request(httpServer)
        .post(`/api/gm/quests/${quest.id}/steps`)
        .set('X-Access-Token', gmToken)
        .send({ title: 'Второй' })
        .expect(201)
    ).body as GmQuestStepResponse;

    const s3 = (
      await request(httpServer)
        .post(`/api/gm/quests/${quest.id}/steps`)
        .set('X-Access-Token', gmToken)
        .send({ title: 'Третий' })
        .expect(201)
    ).body as GmQuestStepResponse;

    const foreignStep = (
      await request(httpServer)
        .post(`/api/gm/quests/${otherQuest.id}/steps`)
        .set('X-Access-Token', gmToken)
        .send({ title: 'Чужой шаг' })
        .expect(201)
    ).body as GmQuestStepResponse;

    // Incomplete list -> 400
    await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}/steps/reorder`)
      .set('X-Access-Token', gmToken)
      .send({ stepIds: [s1.id, s2.id] })
      .expect(400);

    // Duplicates -> 400
    await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}/steps/reorder`)
      .set('X-Access-Token', gmToken)
      .send({ stepIds: [s1.id, s1.id, s2.id] })
      .expect(400);

    // Foreign stepId -> 400
    await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}/steps/reorder`)
      .set('X-Access-Token', gmToken)
      .send({ stepIds: [s1.id, s2.id, foreignStep.id] })
      .expect(400);

    // Unknown questId -> 404
    await request(httpServer)
      .patch('/api/gm/quests/nonexistent-quest/steps/reorder')
      .set('X-Access-Token', gmToken)
      .send({ stepIds: [s1.id, s2.id, s3.id] })
      .expect(404);

    // Valid reorder: [s3, s1, s2]
    const reorderRes = await request(httpServer)
      .patch(`/api/gm/quests/${quest.id}/steps/reorder`)
      .set('X-Access-Token', gmToken)
      .send({ stepIds: [s3.id, s1.id, s2.id] })
      .expect(200);

    const reorderedSteps = reorderRes.body as GmQuestStepResponse[];
    expect(reorderedSteps.map((s) => s.id)).toEqual([s3.id, s1.id, s2.id]);
    expect(reorderedSteps.map((s) => s.sortOrder)).toEqual([0, 1, 2]);

    // Reflected in GM GET /api/gm/quests
    const gmRes = await request(httpServer)
      .get('/api/gm/quests')
      .set('X-Access-Token', gmToken)
      .expect(200);
    const gmQuest = (gmRes.body as GmQuestResponse[]).find(
      (q) => q.id === quest.id,
    );
    expect(gmQuest?.steps.map((s) => s.title)).toEqual([
      'Третий',
      'Первый',
      'Второй',
    ]);

    // Reflected in Player GET /api/quests
    const playerRes = await request(httpServer)
      .get('/api/quests')
      .set('X-Access-Token', player.accessToken)
      .expect(200);
    const playerQuest = (playerRes.body as PlayerQuestResponse[]).find(
      (q) => q.id === quest.id,
    );
    expect(playerQuest?.steps.map((s) => s.title)).toEqual([
      'Третий',
      'Первый',
      'Второй',
    ]);
    expect(playerQuest?.steps.map((s) => s.sortOrder)).toEqual([0, 1, 2]);
  });
});
