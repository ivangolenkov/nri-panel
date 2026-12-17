import { createHmac } from 'node:crypto';
import * as http from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/test-app';
import { createTestDatabase, type TestDatabase } from './helpers/test-db';

interface ActiveRecorderBody {
  identity: string;
  displayName: string;
}

interface CallStatusBody {
  enabled: boolean;
  isActive: boolean;
  participantCount: number;
  roomName: string | null;
  pinnedIdentity: string | null;
  activeRecorders: ActiveRecorderBody[];
}

interface CallTokenBody {
  url: string;
  token: string;
  roomName: string;
  identity: string;
  displayName: string;
  isModerator: boolean;
  expiresAt: string;
}

interface DecodedLiveKitJwt {
  header: { alg: string; typ: string };
  payload: {
    iss: string;
    sub: string;
    name: string;
    metadata: string;
    nbf: number;
    exp: number;
    video: {
      room: string;
      roomJoin: boolean;
      canPublish: boolean;
      canSubscribe: boolean;
      canPublishData: boolean;
      roomAdmin: boolean;
    };
  };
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
                  // ignore non-json comments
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

function verifyAndDecodeHs256Jwt(
  token: string,
  secret: string,
): DecodedLiveKitJwt {
  const parts = token.split('.');
  expect(parts).toHaveLength(3);
  const [encodedHeader, encodedPayload, encodedSignature] = parts;

  const expectedSig = createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');
  expect(encodedSignature).toBe(expectedSig);

  const header = JSON.parse(
    Buffer.from(encodedHeader, 'base64url').toString('utf8'),
  ) as DecodedLiveKitJwt['header'];
  const payload = JSON.parse(
    Buffer.from(encodedPayload, 'base64url').toString('utf8'),
  ) as DecodedLiveKitJwt['payload'];

  return { header, payload };
}

describe('TASK-19 & TASK-20: LiveKit WebRTC Calls, Presence & GM Pin (e2e)', () => {
  const gmToken = 'test-gm-call-token';
  const liveKitEnvKeys = [
    'LIVEKIT_URL',
    'LIVEKIT_API_KEY',
    'LIVEKIT_API_SECRET',
    'LIVEKIT_ROOM_PREFIX',
    'LIVEKIT_TOKEN_TTL_SECONDS',
  ] as const;

  let previousGmToken: string | undefined;
  const previousLiveKitEnv: Record<string, string | undefined> = {};
  let testDb: TestDatabase;
  let app: INestApplication;
  let prisma: PrismaService;
  let httpServer: Server;
  let baseUrl: string;

  function clearLiveKitEnv(): void {
    for (const key of liveKitEnvKeys) {
      delete process.env[key];
    }
  }

  beforeAll(async () => {
    previousGmToken = process.env.GM_TOKEN;
    for (const key of liveKitEnvKeys) {
      previousLiveKitEnv[key] = process.env[key];
    }

    process.env.GM_TOKEN = gmToken;
    clearLiveKitEnv();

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
    testDb?.cleanup();

    if (previousGmToken === undefined) {
      delete process.env.GM_TOKEN;
    } else {
      process.env.GM_TOKEN = previousGmToken;
    }

    for (const key of liveKitEnvKeys) {
      const prev = previousLiveKitEnv[key];
      if (prev === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prev;
      }
    }
  });

  it('gracefully reports disabled status and 503 when LIVEKIT_* is not configured', async () => {
    clearLiveKitEnv();

    const charRes = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Ария' })
      .expect(201);
    const playerToken = (charRes.body as { accessToken: string }).accessToken;

    const expectedDisabled: CallStatusBody = {
      enabled: false,
      isActive: false,
      participantCount: 0,
      roomName: null,
      pinnedIdentity: null,
      activeRecorders: [],
    };

    const gmStatus = await request(httpServer)
      .get('/api/call/status')
      .set('X-Access-Token', gmToken)
      .expect(200);
    expect(gmStatus.body).toEqual(expectedDisabled);

    const playerStatus = await request(httpServer)
      .get('/api/call/status')
      .set('X-Access-Token', playerToken)
      .expect(200);
    expect(playerStatus.body).toEqual(expectedDisabled);

    await request(httpServer)
      .post('/api/call/token')
      .set('X-Access-Token', gmToken)
      .expect(503);

    await request(httpServer)
      .post('/api/call/presence')
      .set('X-Access-Token', playerToken)
      .send({ inCall: true, clientId: 'tab-1' })
      .expect(503);

    await request(httpServer)
      .patch('/api/gm/call/pin')
      .set('X-Access-Token', gmToken)
      .send({ identity: 'gm' })
      .expect(503);
  });

  it('enforces 401/403 auth, role boundaries, and DTO validation on call endpoints', async () => {
    process.env.LIVEKIT_URL = 'wss://livekit.example.test';
    process.env.LIVEKIT_API_KEY = 'APItestkey123456';
    process.env.LIVEKIT_API_SECRET = 'super-secret-livekit-key-at-least-32-chars';

    const charRes = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Борг' })
      .expect(201);
    const playerToken = (charRes.body as { accessToken: string }).accessToken;

    // Missing / invalid tokens -> 401
    await request(httpServer).get('/api/call/status').expect(401);
    await request(httpServer).post('/api/call/token').expect(401);
    await request(httpServer)
      .post('/api/call/presence')
      .send({ inCall: true, clientId: 'tab-1' })
      .expect(401);
    await request(httpServer)
      .patch('/api/gm/call/pin')
      .set('X-Access-Token', 'invalid-token')
      .send({ identity: 'gm' })
      .expect(401);

    // Player calling GM pin endpoint -> 403
    await request(httpServer)
      .patch('/api/gm/call/pin')
      .set('X-Access-Token', playerToken)
      .send({ identity: 'gm' })
      .expect(403);

    // Validation errors -> 400
    await request(httpServer)
      .post('/api/call/presence')
      .set('X-Access-Token', playerToken)
      .send({ inCall: 'yes', clientId: 'tab-1' })
      .expect(400);

    await request(httpServer)
      .post('/api/call/presence')
      .set('X-Access-Token', playerToken)
      .send({ inCall: true, clientId: '' })
      .expect(400);

    await request(httpServer)
      .post('/api/call/presence')
      .set('X-Access-Token', playerToken)
      .send({ inCall: true, clientId: 'tab-1', isRecording: 'yes' })
      .expect(400);

    await request(httpServer)
      .patch('/api/gm/call/pin')
      .set('X-Access-Token', gmToken)
      .send({ identity: '' })
      .expect(400);

    await request(httpServer)
      .patch('/api/gm/call/pin')
      .set('X-Access-Token', gmToken)
      .send({ identity: 123 })
      .expect(400);
  });

  it('uses a single stable room, tracks automatic Live presence with SSE, persists GM pin, and cleans up on token revocation', async () => {
    const apiUrl = 'wss://livekit.example.test/';
    const apiKey = 'APIlivekitTestKey99';
    const apiSecret = '0123456789abcdef0123456789abcdef-secret';

    process.env.LIVEKIT_URL = apiUrl;
    process.env.LIVEKIT_API_KEY = apiKey;
    process.env.LIVEKIT_API_SECRET = apiSecret;
    process.env.LIVEKIT_ROOM_PREFIX = 'campaign_alpha';
    process.env.LIVEKIT_TOKEN_TTL_SECONDS = '3600';

    const charRes = await request(httpServer)
      .post('/api/gm/characters')
      .set('X-Access-Token', gmToken)
      .send({ name: 'Лира' })
      .expect(201);
    const createdChar = charRes.body as { id: string; accessToken: string };

    await prisma.character.update({
      where: { id: createdChar.id },
      data: { avatarUrl: '/uploads/lyra.webp' },
    });

    // Status exposes single stable roomName without leaking secrets
    const statusRes = await request(httpServer)
      .get('/api/call/status')
      .set('X-Access-Token', createdChar.accessToken)
      .expect(200);
    const initialStatus = statusRes.body as CallStatusBody;
    expect(initialStatus).toEqual({
      enabled: true,
      isActive: false,
      participantCount: 0,
      roomName: 'campaign_alpha',
      pinnedIdentity: null,
      activeRecorders: [],
    });
    expect(JSON.stringify(initialStatus)).not.toContain(apiSecret);
    expect(JSON.stringify(initialStatus)).not.toContain(apiKey);

    // GM token
    const gmTokenRes = await request(httpServer)
      .post('/api/call/token')
      .set('X-Access-Token', gmToken)
      .expect(200);
    const gmCallBody = gmTokenRes.body as CallTokenBody;
    expect(gmCallBody.url).toBe('wss://livekit.example.test');
    expect(gmCallBody.roomName).toBe('campaign_alpha');
    expect(gmCallBody.identity).toBe('gm');
    expect(gmCallBody.displayName).toBe('Гейммастер');
    expect(gmCallBody.isModerator).toBe(true);

    const decodedGm = verifyAndDecodeHs256Jwt(gmCallBody.token, apiSecret);
    expect(decodedGm.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(decodedGm.payload.iss).toBe(apiKey);
    expect(decodedGm.payload.sub).toBe('gm');
    expect(decodedGm.payload.name).toBe('Гейммастер');
    expect(JSON.parse(decodedGm.payload.metadata)).toEqual({
      role: 'GM',
      characterId: null,
      avatarUrl: null,
    });
    expect(decodedGm.payload.video).toEqual({
      room: 'campaign_alpha',
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      roomAdmin: true,
    });
    expect(decodedGm.payload.exp - decodedGm.payload.nbf).toBe(3610);

    // Player token
    const playerTokenRes = await request(httpServer)
      .post('/api/call/token')
      .set('X-Access-Token', createdChar.accessToken)
      .expect(200);
    const playerCallBody = playerTokenRes.body as CallTokenBody;
    expect(playerCallBody.roomName).toBe('campaign_alpha');
    expect(playerCallBody.identity).toBe(`player:${createdChar.id}`);
    expect(playerCallBody.displayName).toBe('Лира');
    expect(playerCallBody.isModerator).toBe(false);

    const decodedPlayer = verifyAndDecodeHs256Jwt(
      playerCallBody.token,
      apiSecret,
    );
    expect(decodedPlayer.payload.video.roomAdmin).toBe(false);
    expect(decodedPlayer.payload.video.room).toBe('campaign_alpha');
    expect(JSON.parse(decodedPlayer.payload.metadata)).toEqual({
      role: 'PLAYER',
      characterId: createdChar.id,
      avatarUrl: '/uploads/lyra.webp',
    });

    // Connect SSE clients for GM and Player
    const gmSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${encodeURIComponent(gmToken)}`,
    );
    const playerSse = await MiniSseClient.connect(
      `${baseUrl}/api/events?token=${encodeURIComponent(createdChar.accessToken)}`,
    );

    try {
      await gmSse.waitForEventCount('CONNECTED', 1);
      await playerSse.waitForEventCount('CONNECTED', 1);

      // Player joins call -> Live becomes true automatically (count = 1)
      const pJoinRes = await request(httpServer)
        .post('/api/call/presence')
        .set('X-Access-Token', createdChar.accessToken)
        .send({ inCall: true, clientId: 'player-tab-1' })
        .expect(200);
      expect(pJoinRes.body).toMatchObject({
        enabled: true,
        isActive: true,
        participantCount: 1,
      });

      await gmSse.waitForEventCount('CALL_UPDATED', 1);
      await playerSse.waitForEventCount('CALL_UPDATED', 1);

      // GM joins call -> count = 2
      const gmJoinRes = await request(httpServer)
        .post('/api/call/presence')
        .set('X-Access-Token', gmToken)
        .send({ inCall: true, clientId: 'gm-tab-1' })
        .expect(200);
      expect(gmJoinRes.body).toMatchObject({
        isActive: true,
        participantCount: 2,
        activeRecorders: [],
      });

      await gmSse.waitForEventCount('CALL_UPDATED', 2);
      await playerSse.waitForEventCount('CALL_UPDATED', 2);

      // Player starts local recording -> activeRecorders updated & SSE CALL_UPDATED sent
      const pRecStartRes = await request(httpServer)
        .post('/api/call/presence')
        .set('X-Access-Token', createdChar.accessToken)
        .send({ inCall: true, clientId: 'player-tab-1', isRecording: true })
        .expect(200);
      expect(pRecStartRes.body).toMatchObject({
        activeRecorders: [
          { identity: `player:${createdChar.id}`, displayName: 'Лира' },
        ],
      });

      await gmSse.waitForEventCount('CALL_UPDATED', 3);
      await playerSse.waitForEventCount('CALL_UPDATED', 3);

      // GM also starts local recording -> GM listed first, then player
      const gmRecStartRes = await request(httpServer)
        .post('/api/call/presence')
        .set('X-Access-Token', gmToken)
        .send({ inCall: true, clientId: 'gm-tab-1', isRecording: true })
        .expect(200);
      expect(gmRecStartRes.body).toMatchObject({
        activeRecorders: [
          { identity: 'gm', displayName: 'Гейммастер' },
          { identity: `player:${createdChar.id}`, displayName: 'Лира' },
        ],
      });

      await gmSse.waitForEventCount('CALL_UPDATED', 4);
      await playerSse.waitForEventCount('CALL_UPDATED', 4);

      // GM stops recording while staying in call
      const gmRecStopRes = await request(httpServer)
        .post('/api/call/presence')
        .set('X-Access-Token', gmToken)
        .send({ inCall: true, clientId: 'gm-tab-1', isRecording: false })
        .expect(200);
      expect(gmRecStopRes.body).toMatchObject({
        activeRecorders: [
          { identity: `player:${createdChar.id}`, displayName: 'Лира' },
        ],
      });

      await gmSse.waitForEventCount('CALL_UPDATED', 5);
      await playerSse.waitForEventCount('CALL_UPDATED', 5);

      // GM pins player -> pinnedIdentity persisted & broadcast via SSE
      const pinRes = await request(httpServer)
        .patch('/api/gm/call/pin')
        .set('X-Access-Token', gmToken)
        .send({ identity: `player:${createdChar.id}` })
        .expect(200);
      expect(pinRes.body).toMatchObject({
        pinnedIdentity: `player:${createdChar.id}`,
      });

      await gmSse.waitForEventCount('CALL_UPDATED', 6);
      await playerSse.waitForEventCount('CALL_UPDATED', 6);

      // GM leaves call -> still Live because player is in call (count = 1)
      const gmLeaveRes = await request(httpServer)
        .post('/api/call/presence')
        .set('X-Access-Token', gmToken)
        .send({ inCall: false, clientId: 'gm-tab-1' })
        .expect(200);
      expect(gmLeaveRes.body).toMatchObject({
        isActive: true,
        participantCount: 1,
        activeRecorders: [
          { identity: `player:${createdChar.id}`, displayName: 'Лира' },
        ],
      });

      await gmSse.waitForEventCount('CALL_UPDATED', 7);

      // Regenerating player token revokes access, evicts presence & activeRecorders (isActive -> false), and clears their pin
      await request(httpServer)
        .post(`/api/gm/characters/${createdChar.id}/regenerate-token`)
        .set('X-Access-Token', gmToken)
        .expect(200);

      await gmSse.waitForEventCount('CALL_UPDATED', 8);

      const afterRevokeStatus = await request(httpServer)
        .get('/api/call/status')
        .set('X-Access-Token', gmToken)
        .expect(200);
      expect(afterRevokeStatus.body).toEqual({
        enabled: true,
        isActive: false,
        participantCount: 0,
        roomName: 'campaign_alpha',
        pinnedIdentity: null,
        activeRecorders: [],
      });

      await request(httpServer)
        .get('/api/call/status')
        .set('X-Access-Token', createdChar.accessToken)
        .expect(401);

      await request(httpServer)
        .post('/api/call/token')
        .set('X-Access-Token', createdChar.accessToken)
        .expect(401);
    } finally {
      gmSse.close();
      playerSse.close();
    }
  });
});
