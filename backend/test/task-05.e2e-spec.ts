import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

type VisibilityValue = 'ALL' | 'OWNER_AND_GM' | 'OTHERS_AND_GM' | 'GM_ONLY';

interface CharacterNoteResponse {
  id: string;
  characterId: string;
  title: string;
  content: string;
  visibility: VisibilityValue;
  createdAt: string;
  updatedAt: string;
}

interface PlayerNoteResponse {
  id: string;
  characterId: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

interface GmCharacterResponse {
  id: string;
  name: string;
  accessToken: string;
  notes: CharacterNoteResponse[];
  playerNotes: PlayerNoteResponse[];
}

interface MeCharacterResponse {
  id: string;
  name: string;
  notes: CharacterNoteResponse[];
  playerNotes: PlayerNoteResponse[];
}

interface PartyMemberResponse {
  id: string;
  name: string;
  avatarUrl: string | null;
  level: number;
  statusEffects: Array<{
    id: string;
    name: string;
    description: string;
    kind: string;
    duration: string | null;
  }>;
  notes: CharacterNoteResponse[];
  [key: string]: unknown;
}

describe('TASK-05: Character Notes Visibility, Player Notes & Party Tab (e2e)', () => {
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

  it('1. Enforces full 4-level CharacterNote visibility matrix across GM, owner (/api/me), and party (/api/party)', async () => {
    const playerA = await prisma.character.create({
      data: { name: 'Игрок А' },
    });
    const playerB = await prisma.character.create({
      data: { name: 'Игрок Б' },
    });

    // Default visibility is GM_ONLY and default content is ""
    const gmOnlyRes = await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'Тайна мастера' })
      .expect(201);

    const gmOnlyNote = gmOnlyRes.body as CharacterNoteResponse;
    expect(gmOnlyNote.visibility).toBe('GM_ONLY');
    expect(gmOnlyNote.content).toBe('');

    await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Общая легенда',
        content: 'Видно всем',
        visibility: 'ALL',
      })
      .expect(201);

    await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Личный секрет',
        content: 'Только владелец и ГМ',
        visibility: 'OWNER_AND_GM',
      })
      .expect(201);

    await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Слухи за спиной',
        content: 'Только сопартийцы и ГМ',
        visibility: 'OTHERS_AND_GM',
      })
      .expect(201);

    // GM sees all 4 notes
    const gmCharsRes = await request(httpServer)
      .get('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .expect(200);
    const gmChars = gmCharsRes.body as GmCharacterResponse[];
    const gmPlayerA = gmChars.find((c) => c.id === playerA.id);
    expect(gmPlayerA).toBeDefined();
    expect(gmPlayerA!.notes).toHaveLength(4);
    expect(gmPlayerA!.notes.map((n) => n.visibility)).toEqual([
      'GM_ONLY',
      'ALL',
      'OWNER_AND_GM',
      'OTHERS_AND_GM',
    ]);

    // Owner (Player A) in GET /api/me sees only ALL and OWNER_AND_GM with visibility field
    const meRes = await request(httpServer)
      .get('/api/me')
      .set('X-Access-Token', playerA.accessToken)
      .expect(200);
    const me = meRes.body as MeCharacterResponse;
    expect(me.notes).toHaveLength(2);
    expect(me.notes.map((n) => ({ title: n.title, visibility: n.visibility }))).toEqual([
      { title: 'Общая легенда', visibility: 'ALL' },
      { title: 'Личный секрет', visibility: 'OWNER_AND_GM' },
    ]);

    // Teammate (Player B) in GET /api/party sees only ALL and OTHERS_AND_GM for Player A with visibility field
    const partyRes = await request(httpServer)
      .get('/api/party')
      .set('X-Access-Token', playerB.accessToken)
      .expect(200);
    const party = partyRes.body as PartyMemberResponse[];
    expect(party).toHaveLength(1);
    expect(party[0].id).toBe(playerA.id);
    expect(party[0].notes).toHaveLength(2);
    expect(
      party[0].notes.map((n) => ({ title: n.title, visibility: n.visibility })),
    ).toEqual([
      { title: 'Общая легенда', visibility: 'ALL' },
      { title: 'Слухи за спиной', visibility: 'OTHERS_AND_GM' },
    ]);
  });

  it('2. Supports dynamic visibility switching, GM note editing/deletion, validation and auth guards', async () => {
    const playerA = await prisma.character.create({
      data: { name: 'Арагорн' },
    });
    const playerB = await prisma.character.create({
      data: { name: 'Леголас' },
    });

    const createdRes = await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .set('X-Access-Token', gmToken)
      .send({
        title: 'Скрытая метка',
        content: 'Начальный текст',
        visibility: 'GM_ONLY',
      })
      .expect(201);
    const note = createdRes.body as CharacterNoteResponse;

    // Initially neither Player A nor Player B sees GM_ONLY
    const meInitial = (
      await request(httpServer)
        .get('/api/me')
        .set('X-Access-Token', playerA.accessToken)
        .expect(200)
    ).body as MeCharacterResponse;
    expect(meInitial.notes).toHaveLength(0);

    const partyInitial = (
      await request(httpServer)
        .get('/api/party')
        .set('X-Access-Token', playerB.accessToken)
        .expect(200)
    ).body as PartyMemberResponse[];
    expect(partyInitial[0].notes).toHaveLength(0);

    // Switch GM_ONLY -> OWNER_AND_GM
    const visOwnerRes = await request(httpServer)
      .patch(`/api/gm/notes/${note.id}/visibility`)
      .set('X-Access-Token', gmToken)
      .send({ visibility: 'OWNER_AND_GM' })
      .expect(200);
    expect((visOwnerRes.body as CharacterNoteResponse).visibility).toBe(
      'OWNER_AND_GM',
    );

    const meOwner = (
      await request(httpServer)
        .get('/api/me')
        .set('X-Access-Token', playerA.accessToken)
        .expect(200)
    ).body as MeCharacterResponse;
    expect(meOwner.notes).toHaveLength(1);
    expect(meOwner.notes[0].visibility).toBe('OWNER_AND_GM');

    const partyOwner = (
      await request(httpServer)
        .get('/api/party')
        .set('X-Access-Token', playerB.accessToken)
        .expect(200)
    ).body as PartyMemberResponse[];
    expect(partyOwner[0].notes).toHaveLength(0);

    // Switch OWNER_AND_GM -> OTHERS_AND_GM
    await request(httpServer)
      .patch(`/api/gm/notes/${note.id}/visibility`)
      .set('X-Access-Token', gmToken)
      .send({ visibility: 'OTHERS_AND_GM' })
      .expect(200);

    const meOthers = (
      await request(httpServer)
        .get('/api/me')
        .set('X-Access-Token', playerA.accessToken)
        .expect(200)
    ).body as MeCharacterResponse;
    expect(meOthers.notes).toHaveLength(0);

    const partyOthers = (
      await request(httpServer)
        .get('/api/party')
        .set('X-Access-Token', playerB.accessToken)
        .expect(200)
    ).body as PartyMemberResponse[];
    expect(partyOthers[0].notes).toHaveLength(1);
    expect(partyOthers[0].notes[0].visibility).toBe('OTHERS_AND_GM');

    // PATCH /api/gm/notes/:noteId updates title, content, and visibility
    const patchedRes = await request(httpServer)
      .patch(`/api/gm/notes/${note.id}`)
      .set('X-Access-Token', gmToken)
      .send({
        title: '  Обновлённый заголовок  ',
        content: 'Новый текст',
        visibility: 'ALL',
      })
      .expect(200);
    const patched = patchedRes.body as CharacterNoteResponse;
    expect(patched.title).toBe('Обновлённый заголовок');
    expect(patched.content).toBe('Новый текст');
    expect(patched.visibility).toBe('ALL');

    // Both owner and teammate now see it
    const meAll = (
      await request(httpServer)
        .get('/api/me')
        .set('X-Access-Token', playerA.accessToken)
        .expect(200)
    ).body as MeCharacterResponse;
    expect(meAll.notes).toHaveLength(1);

    const partyAll = (
      await request(httpServer)
        .get('/api/party')
        .set('X-Access-Token', playerB.accessToken)
        .expect(200)
    ).body as PartyMemberResponse[];
    expect(partyAll[0].notes).toHaveLength(1);

    // Auth & validation checks on GM note endpoints
    await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .send({ title: 'Без токена' })
      .expect(401);

    await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .set('X-Access-Token', playerA.accessToken)
      .send({ title: 'Игрок не может' })
      .expect(403);

    await request(httpServer)
      .patch(`/api/gm/notes/${note.id}`)
      .set('X-Access-Token', playerA.accessToken)
      .send({ title: 'Нет доступа' })
      .expect(403);

    await request(httpServer)
      .patch(`/api/gm/notes/${note.id}/visibility`)
      .set('X-Access-Token', playerA.accessToken)
      .send({ visibility: 'ALL' })
      .expect(403);

    await request(httpServer)
      .delete(`/api/gm/notes/${note.id}`)
      .set('X-Access-Token', playerA.accessToken)
      .expect(403);

    await request(httpServer)
      .post(`/api/gm/characters/${playerA.id}/notes`)
      .set('X-Access-Token', gmToken)
      .send({ title: '   ' })
      .expect(400);

    await request(httpServer)
      .patch(`/api/gm/notes/${note.id}/visibility`)
      .set('X-Access-Token', gmToken)
      .send({ visibility: 'PUBLIC' })
      .expect(400);

    await request(httpServer)
      .post('/api/gm/characters/non-existent-id/notes')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Несуществующий' })
      .expect(404);

    await request(httpServer)
      .patch('/api/gm/notes/non-existent-note')
      .set('X-Access-Token', gmToken)
      .send({ title: 'Несуществующая' })
      .expect(404);

    // DELETE /api/gm/notes/:noteId
    await request(httpServer)
      .delete(`/api/gm/notes/${note.id}`)
      .set('X-Access-Token', gmToken)
      .expect(204);

    await request(httpServer)
      .delete(`/api/gm/notes/${note.id}`)
      .set('X-Access-Token', gmToken)
      .expect(404);
  });

  it('3. Isolates GET /api/party: excludes self, strips private character sheet fields, and forbids GM', async () => {
    const requester = await prisma.character.create({
      data: {
        name: 'Гимли',
        level: 3,
      },
    });

    const teammate = await prisma.character.create({
      data: {
        name: 'Гэндальф',
        avatarUrl: '/uploads/gandalf.webp',
        level: 10,
        strength: 4,
        agility: 5,
        magic: 18,
        unspentStatPoints: 2,
        skills: { create: { name: 'Мудрость', level: 5 } },
        spells: { create: { name: 'Свет Анора', description: 'Освещает тьму' } },
        statusEffects: {
          create: {
            name: 'Благословение',
            description: '+1 к проверкам',
            kind: 'BUFF',
            duration: '3 раунда',
          },
        },
        inventory: { create: { name: 'Посох', quantity: 1 } },
        playerNotes: {
          create: { title: 'Личный дневник', content: 'Секрет мага' },
        },
        notes: {
          create: [
            { title: 'Публичная', content: 'Для всех', visibility: 'ALL' },
            {
              title: 'Только Гэндальфу',
              content: 'Скрыто от партии',
              visibility: 'OWNER_AND_GM',
            },
            {
              title: 'Партии о Гэндальфе',
              content: 'Видит партия',
              visibility: 'OTHERS_AND_GM',
            },
            {
              title: 'Секрет ГМ',
              content: 'Никто не видит',
              visibility: 'GM_ONLY',
            },
          ],
        },
      },
    });

    // Unauthenticated -> 401
    await request(httpServer).get('/api/party').expect(401);

    // GM token -> 403
    await request(httpServer)
      .get('/api/party')
      .set('X-Access-Token', gmToken)
      .expect(403);

    // Player request -> 200
    const partyRes = await request(httpServer)
      .get('/api/party')
      .set('X-Access-Token', requester.accessToken)
      .expect(200);

    const party = partyRes.body as PartyMemberResponse[];
    expect(party).toHaveLength(1);
    const member = party[0];

    expect(member.id).toBe(teammate.id);
    expect(member.id).not.toBe(requester.id);
    expect(member.name).toBe('Гэндальф');
    expect(member.avatarUrl).toBe('/uploads/gandalf.webp');
    expect(member.level).toBe(10);
    expect(member.statusEffects).toHaveLength(1);
    expect(member.statusEffects[0]).toMatchObject({
      name: 'Благословение',
      kind: 'BUFF',
      duration: '3 раунда',
    });

    expect(member.notes.map((n) => n.visibility)).toEqual([
      'ALL',
      'OTHERS_AND_GM',
    ]);

    // Verify strict field isolation
    const forbiddenFields = [
      'accessToken',
      'strength',
      'agility',
      'magic',
      'unspentStatPoints',
      'skills',
      'spells',
      'inventory',
      'playerNotes',
    ];
    for (const field of forbiddenFields) {
      expect(Object.prototype.hasOwnProperty.call(member, field)).toBe(false);
    }
    expect(Object.keys(member).sort()).toEqual(
      [
        'avatarUrl',
        'id',
        'level',
        'name',
        'notes',
        'relations',
        'statusEffects',
      ].sort(),
    );
  });

  it('4. Enforces PlayerNote CRUD for owner, strict 404 isolation from other players, hidden from party, and read-only in GM view', async () => {
    const playerA = await prisma.character.create({
      data: { name: 'Игрок А' },
    });
    const playerB = await prisma.character.create({
      data: { name: 'Игрок Б' },
    });

    // Unauthorized -> 401
    await request(httpServer)
      .post('/api/me/player-notes')
      .send({ title: 'Без токена' })
      .expect(401);

    // Validation -> 400
    await request(httpServer)
      .post('/api/me/player-notes')
      .set('X-Access-Token', playerA.accessToken)
      .send({ title: '   ' })
      .expect(400);

    // Player A creates two notes (first with default empty content)
    const note1Res = await request(httpServer)
      .post('/api/me/player-notes')
      .set('X-Access-Token', playerA.accessToken)
      .send({ title: 'Первая запись' })
      .expect(201);
    const note1 = note1Res.body as PlayerNoteResponse;
    expect(note1.characterId).toBe(playerA.id);
    expect(note1.title).toBe('Первая запись');
    expect(note1.content).toBe('');

    // Ensure distinct createdAt for deterministic desc order verification
    await new Promise((resolve) => setTimeout(resolve, 15));

    const note2Res = await request(httpServer)
      .post('/api/me/player-notes')
      .set('X-Access-Token', playerA.accessToken)
      .send({ title: 'Вторая запись', content: 'Заметки о таверне' })
      .expect(201);
    const note2 = note2Res.body as PlayerNoteResponse;

    // Player A sees both in GET /api/me
    const meA = (
      await request(httpServer)
        .get('/api/me')
        .set('X-Access-Token', playerA.accessToken)
        .expect(200)
    ).body as MeCharacterResponse;
    expect(meA.playerNotes).toHaveLength(2);
    expect(meA.playerNotes.map((n) => n.id)).toContain(note1.id);
    expect(meA.playerNotes.map((n) => n.id)).toContain(note2.id);

    // Player A edits note1
    const updatedRes = await request(httpServer)
      .patch(`/api/me/player-notes/${note1.id}`)
      .set('X-Access-Token', playerA.accessToken)
      .send({ title: 'Обновлённая первая', content: 'Купил верёвку' })
      .expect(200);
    expect((updatedRes.body as PlayerNoteResponse).title).toBe(
      'Обновлённая первая',
    );
    expect((updatedRes.body as PlayerNoteResponse).content).toBe(
      'Купил верёвку',
    );

    // Player B gets 404 when trying to edit or delete Player A's note
    await request(httpServer)
      .patch(`/api/me/player-notes/${note1.id}`)
      .set('X-Access-Token', playerB.accessToken)
      .send({ title: 'Взлом' })
      .expect(404);

    await request(httpServer)
      .delete(`/api/me/player-notes/${note1.id}`)
      .set('X-Access-Token', playerB.accessToken)
      .expect(404);

    // Non-existent noteId -> 404
    await request(httpServer)
      .patch('/api/me/player-notes/non-existent-id')
      .set('X-Access-Token', playerA.accessToken)
      .send({ title: 'Нет такой' })
      .expect(404);

    await request(httpServer)
      .delete('/api/me/player-notes/non-existent-id')
      .set('X-Access-Token', playerA.accessToken)
      .expect(404);

    // Note1 remains intact
    const note1InDb = await prisma.playerNote.findUnique({
      where: { id: note1.id },
    });
    expect(note1InDb?.title).toBe('Обновлённая первая');

    // Player B does not see Player A's playerNotes in GET /api/party
    const partyB = (
      await request(httpServer)
        .get('/api/party')
        .set('X-Access-Token', playerB.accessToken)
        .expect(200)
    ).body as PartyMemberResponse[];
    expect(partyB).toHaveLength(1);
    expect(partyB[0].playerNotes).toBeUndefined();

    // GM sees playerNotes in GET /api/gm/characters (sorted by createdAt desc)
    const gmChars = (
      await request(httpServer)
        .get('/api/gm/characters')
        .set('X-Access-Token', gmToken)
        .expect(200)
    ).body as GmCharacterResponse[];
    const gmPlayerA = gmChars.find((c) => c.id === playerA.id);
    expect(gmPlayerA).toBeDefined();
    expect(gmPlayerA!.playerNotes.map((n) => n.id)).toEqual([
      note2.id,
      note1.id,
    ]);

    // GM gets 403 on all /api/me/player-notes* mutations
    await request(httpServer)
      .post('/api/me/player-notes')
      .set('X-Access-Token', gmToken)
      .send({ title: 'ГМ не должен' })
      .expect(403);

    await request(httpServer)
      .patch(`/api/me/player-notes/${note1.id}`)
      .set('X-Access-Token', gmToken)
      .send({ title: 'ГМ не должен менять' })
      .expect(403);

    await request(httpServer)
      .delete(`/api/me/player-notes/${note1.id}`)
      .set('X-Access-Token', gmToken)
      .expect(403);

    // Player A deletes note1
    await request(httpServer)
      .delete(`/api/me/player-notes/${note1.id}`)
      .set('X-Access-Token', playerA.accessToken)
      .expect(204);

    const meAAfterDelete = (
      await request(httpServer)
        .get('/api/me')
        .set('X-Access-Token', playerA.accessToken)
        .expect(200)
    ).body as MeCharacterResponse;
    expect(meAAfterDelete.playerNotes.map((n) => n.id)).toEqual([note2.id]);
  });
});
