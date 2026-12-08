import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface DiceRollPayload {
  id: string;
  rollerRole: 'GM' | 'PLAYER';
  characterId: string | null;
  rollerName: string;
  kind: 'DICE' | 'RANGE';
  formula: string;
  results: number[];
  modifier: number;
  total: number;
  isPrivate: boolean;
  label: string;
  createdAt: string;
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

  async waitForCount(type: string, count: number, timeoutMs = 2000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.events.filter((e) => e.type === type).length >= count) {
        return;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(
      `Timed out waiting for ${count} "${type}" SSE events (got ${this.events.filter((e) => e.type === type).length})`,
    );
  }

  close(): void {
    this.req?.destroy();
    this.req = null;
  }
}

describe('TASK-16: Dice Roller & Random Number Generator (e2e)', () => {
  const gmToken = 'test-gm-rolls-token';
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
    await prisma.character.deleteMany();
  });

  it('1. Enforces 401 without token and 403 for PLAYER on DELETE /api/rolls', async () => {
    const player = await prisma.character.create({ data: { name: 'Алиса' } });

    await request(httpServer).get('/api/rolls').expect(401);
    await request(httpServer)
      .post('/api/rolls')
      .send({ kind: 'DICE', sides: 20 })
      .expect(401);
    await request(httpServer).delete('/api/rolls').expect(401);

    await request(httpServer)
      .delete('/api/rolls')
      .set('X-Access-Token', player.accessToken)
      .expect(403);
  });

  it('2. Rolls DnD/custom dice with count & modifiers and generates random numbers in range with validation', async () => {
    const player = await prisma.character.create({
      data: { name: 'Эльвира' },
    });

    const d20Res = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', player.accessToken)
        .send({
          kind: 'DICE',
          sides: 20,
          count: 1,
          modifier: -2,
          label: 'Проверка скрытности',
        })
        .expect(201)
    ).body as DiceRollPayload;

    expect(d20Res.rollerRole).toBe('PLAYER');
    expect(d20Res.characterId).toBe(player.id);
    expect(d20Res.rollerName).toBe('Эльвира');
    expect(d20Res.formula).toBe('d20 - 2');
    expect(d20Res.results).toHaveLength(1);
    expect(d20Res.results[0]).toBeGreaterThanOrEqual(1);
    expect(d20Res.results[0]).toBeLessThanOrEqual(20);
    expect(d20Res.modifier).toBe(-2);
    expect(d20Res.total).toBe(d20Res.results[0] - 2);
    expect(d20Res.isPrivate).toBe(false);
    expect(d20Res.label).toBe('Проверка скрытности');

    const multiCustomRes = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', gmToken)
        .send({
          kind: 'DICE',
          sides: 37,
          count: 4,
          modifier: 5,
        })
        .expect(201)
    ).body as DiceRollPayload;

    expect(multiCustomRes.rollerRole).toBe('GM');
    expect(multiCustomRes.rollerName).toBe('Гейммастер');
    expect(multiCustomRes.formula).toBe('4d37 + 5');
    expect(multiCustomRes.results).toHaveLength(4);
    const sum = multiCustomRes.results.reduce((acc, v) => acc + v, 0);
    expect(multiCustomRes.total).toBe(sum + 5);
    for (const v of multiCustomRes.results) {
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(37);
    }

    const negRangeRes = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', player.accessToken)
        .send({
          kind: 'RANGE',
          min: -10,
          max: -5,
          label: 'Случайный штраф',
        })
        .expect(201)
    ).body as DiceRollPayload;

    expect(negRangeRes.kind).toBe('RANGE');
    expect(negRangeRes.formula).toBe('-10..-5');
    expect(negRangeRes.results).toHaveLength(1);
    expect(negRangeRes.total).toBeGreaterThanOrEqual(-10);
    expect(negRangeRes.total).toBeLessThanOrEqual(-5);

    const exactRangeRes = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', gmToken)
        .send({ kind: 'RANGE', min: 7, max: 7 })
        .expect(201)
    ).body as DiceRollPayload;
    expect(exactRangeRes.total).toBe(7);

    // Validation errors (400)
    await request(httpServer)
      .post('/api/rolls')
      .set('X-Access-Token', gmToken)
      .send({ kind: 'RANGE', min: 20, max: 10 })
      .expect(400);
    await request(httpServer)
      .post('/api/rolls')
      .set('X-Access-Token', gmToken)
      .send({ kind: 'DICE', sides: 1 })
      .expect(400);
    await request(httpServer)
      .post('/api/rolls')
      .set('X-Access-Token', gmToken)
      .send({ kind: 'DICE', sides: 6, count: 0 })
      .expect(400);
    await request(httpServer)
      .post('/api/rolls')
      .set('X-Access-Token', gmToken)
      .send({ kind: 'DICE' })
      .expect(400);
  });

  it('3. Strictly enforces public vs private roll visibility across GM and multiple players and supports GM clear', async () => {
    const alice = await prisma.character.create({ data: { name: 'Алиса' } });
    const bob = await prisma.character.create({ data: { name: 'Боб' } });

    const gmPublic = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', gmToken)
        .send({ kind: 'DICE', sides: 20, isPrivate: false, label: 'gm-pub' })
        .expect(201)
    ).body as DiceRollPayload;

    const gmPrivate = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', gmToken)
        .send({ kind: 'DICE', sides: 100, isPrivate: true, label: 'gm-priv' })
        .expect(201)
    ).body as DiceRollPayload;

    const alicePublic = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', alice.accessToken)
        .send({ kind: 'DICE', sides: 6, isPrivate: false, label: 'alice-pub' })
        .expect(201)
    ).body as DiceRollPayload;

    const alicePrivate = (
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', alice.accessToken)
        .send({
          kind: 'RANGE',
          min: 1,
          max: 50,
          isPrivate: true,
          label: 'alice-priv',
        })
        .expect(201)
    ).body as DiceRollPayload;

    const gmList = (
      await request(httpServer)
        .get('/api/rolls')
        .set('X-Access-Token', gmToken)
        .expect(200)
    ).body as DiceRollPayload[];
    expect(gmList.map((r) => r.id).sort()).toEqual(
      [gmPublic.id, gmPrivate.id, alicePublic.id, alicePrivate.id].sort(),
    );

    const aliceList = (
      await request(httpServer)
        .get('/api/rolls')
        .set('X-Access-Token', alice.accessToken)
        .expect(200)
    ).body as DiceRollPayload[];
    expect(aliceList.map((r) => r.id).sort()).toEqual(
      [gmPublic.id, alicePublic.id, alicePrivate.id].sort(),
    );
    expect(aliceList.some((r) => r.id === gmPrivate.id)).toBe(false);

    const bobList = (
      await request(httpServer)
        .get('/api/rolls')
        .set('X-Access-Token', bob.accessToken)
        .expect(200)
    ).body as DiceRollPayload[];
    expect(bobList.map((r) => r.id).sort()).toEqual(
      [gmPublic.id, alicePublic.id].sort(),
    );
    expect(bobList.some((r) => r.id === gmPrivate.id)).toBe(false);
    expect(bobList.some((r) => r.id === alicePrivate.id)).toBe(false);

    // GM clears history
    await request(httpServer)
      .delete('/api/rolls')
      .set('X-Access-Token', gmToken)
      .expect(204);

    const afterClear = (
      await request(httpServer)
        .get('/api/rolls')
        .set('X-Access-Token', gmToken)
        .expect(200)
    ).body as DiceRollPayload[];
    expect(afterClear).toEqual([]);
  });

  it('4. Delivers SSE ROLLS_UPDATED only to clients authorized to see the roll', async () => {
    const alice = await prisma.character.create({ data: { name: 'Алиса' } });
    const bob = await prisma.character.create({ data: { name: 'Боб' } });

    const gmSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${gmToken}`,
    );
    const aliceSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${alice.accessToken}`,
    );
    const bobSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${bob.accessToken}`,
    );

    try {
      await Promise.all([
        gmSse.waitForCount('CONNECTED', 1),
        aliceSse.waitForCount('CONNECTED', 1),
        bobSse.waitForCount('CONNECTED', 1),
      ]);

      // 1) GM private roll -> ONLY GM gets ROLLS_UPDATED
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', gmToken)
        .send({ kind: 'DICE', sides: 20, isPrivate: true })
        .expect(201);
      await gmSse.waitForCount('ROLLS_UPDATED', 1);
      await new Promise((r) => setTimeout(r, 120));
      expect(aliceSse.events.filter((e) => e.type === 'ROLLS_UPDATED')).toHaveLength(0);
      expect(bobSse.events.filter((e) => e.type === 'ROLLS_UPDATED')).toHaveLength(0);

      // 2) Alice private roll -> GM and Alice get ROLLS_UPDATED, Bob does NOT
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', alice.accessToken)
        .send({ kind: 'DICE', sides: 12, isPrivate: true })
        .expect(201);
      await Promise.all([
        gmSse.waitForCount('ROLLS_UPDATED', 2),
        aliceSse.waitForCount('ROLLS_UPDATED', 1),
      ]);
      await new Promise((r) => setTimeout(r, 120));
      expect(bobSse.events.filter((e) => e.type === 'ROLLS_UPDATED')).toHaveLength(0);

      // 3) Public roll -> GM, Alice, AND Bob all get ROLLS_UPDATED
      await request(httpServer)
        .post('/api/rolls')
        .set('X-Access-Token', bob.accessToken)
        .send({ kind: 'DICE', sides: 6, isPrivate: false })
        .expect(201);
      await Promise.all([
        gmSse.waitForCount('ROLLS_UPDATED', 3),
        aliceSse.waitForCount('ROLLS_UPDATED', 2),
        bobSse.waitForCount('ROLLS_UPDATED', 1),
      ]);
    } finally {
      gmSse.close();
      aliceSse.close();
      bobSse.close();
    }
  });
});
