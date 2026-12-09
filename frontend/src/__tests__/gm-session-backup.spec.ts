import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/vue';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router';
import type {
  Character,
  GmCharacter,
  SessionSnapshot,
  SseEvent,
} from '../types/api';

class MockEventSource {
  static instances: MockEventSource[] = [];

  readonly url: string;
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent<string>) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;

  constructor(url: string | URL) {
    this.url = String(url);
    MockEventSource.instances.push(this);
  }

  close(): void {}

  emitMessage(payload: SseEvent): void {
    this.onmessage?.(
      new MessageEvent<string>('message', { data: JSON.stringify(payload) }),
    );
  }
}

function makeGmCharacter(
  overrides: Partial<GmCharacter> = {},
): GmCharacter {
  return {
    id: 'char-1',
    name: 'Торин',
    avatarUrl: null,
    accessToken: 'tok-torin',
    level: 2,
    strength: 4,
    agility: 2,
    magic: 1,
    unspentStatPoints: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    skills: [],
    spells: [],
    statusEffects: [],
    inventory: [],
    notes: [],
    playerNotes: [],
    ...overrides,
  };
}

function makePlayerCharacter(
  overrides: Partial<Character> = {},
): Character {
  return {
    id: 'char-1',
    name: 'Торин',
    avatarUrl: null,
    level: 2,
    strength: 4,
    agility: 2,
    magic: 1,
    unspentStatPoints: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    skills: [],
    spells: [],
    statusEffects: [],
    inventory: [],
    notes: [],
    playerNotes: [],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function mountRoute(path: string) {
  const pinia = createPinia();
  const router = createAppRouter(createMemoryHistory());

  await router.push(path);
  await router.isReady();

  return render(App, {
    global: {
      plugins: [pinia, router],
    },
  });
}

describe('GM Session Export & Restore JSON (TASK-17)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('exports session JSON file and displays success notice', async () => {
    const snapshot: SessionSnapshot = {
      version: 1,
      exportedAt: '2026-12-10T12:30:00.000Z',
      characters: [
        {
          id: 'char-1',
          name: 'Торин',
          accessToken: 'tok-torin',
          level: 2,
          strength: 4,
          agility: 2,
          magic: 1,
          unspentStatPoints: 0,
          avatarDataUrl: null,
          skills: [],
          spells: [],
          statusEffects: [],
          inventory: [],
          notes: [],
          playerNotes: [],
        },
      ],
      quests: [],
      diceRolls: [],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/gm/characters') {
        return jsonResponse([makeGmCharacter()]);
      }
      if (url === '/api/gm/session/export') {
        return jsonResponse(snapshot);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const createObjectUrlMock = vi.fn(() => 'blob:mock-session');
    const revokeObjectUrlMock = vi.fn();
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      await mountRoute('/gm/gm-secret');

      const exportBtn = await screen.findByRole('button', {
        name: 'Экспорт JSON',
      });
      await fireEvent.click(exportBtn);

      await waitFor(() => {
        expect(createObjectUrlMock).toHaveBeenCalledTimes(1);
      });
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectUrlMock).toHaveBeenCalledWith('blob:mock-session');

      expect(
        await screen.findByText(/Сессия экспортирована в файл nri-session-/),
      ).toBeTruthy();
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectUrl,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: originalRevokeObjectUrl,
      });
    }
  });

  it('validates uploaded JSON, previews contents, restores session, and refreshes GM data', async () => {
    let restored = false;

    const restoredChar = makeGmCharacter({
      id: 'char-restored',
      name: 'Гэндальф',
      accessToken: 'tok-gandalf',
      level: 10,
    });

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/gm/characters' && method === 'GET') {
          return jsonResponse(
            restored ? [restoredChar] : [makeGmCharacter({ name: 'Старый герой' })],
          );
        }

        if (url === '/api/gm/session/import' && method === 'POST') {
          restored = true;
          return jsonResponse({
            restored: true,
            counts: {
              characters: 1,
              quests: 1,
              diceRolls: 2,
              avatars: 1,
            },
          });
        }

        return jsonResponse({}, 404);
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    await mountRoute('/gm/gm-secret');

    expect((await screen.findAllByText('Старый герой')).length).toBeGreaterThan(
      0,
    );

    await fireEvent.click(
      screen.getByRole('button', { name: 'Восстановить' }),
    );
    expect(
      await screen.findByText('Восстановление сессии из JSON'),
    ).toBeTruthy();

    const fileInput = screen.getByLabelText('Файл сессии (.json)');
    const confirmBtn = screen.getByRole('button', {
      name: 'Восстановить сессию',
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    // Invalid JSON file
    const badFile = new File(['{not valid json'], 'broken.json', {
      type: 'application/json',
    });
    await fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(
      await screen.findByText('Файл не является корректным JSON.'),
    ).toBeTruthy();
    expect(confirmBtn.disabled).toBe(true);

    // Unsupported snapshot version
    const wrongVersionFile = new File(
      [JSON.stringify({ version: 2, characters: [], quests: [] })],
      'v2.json',
      { type: 'application/json' },
    );
    await fireEvent.change(fileInput, {
      target: { files: [wrongVersionFile] },
    });
    expect(
      await screen.findByText(/Неподдерживаемая версия снимка сессии/),
    ).toBeTruthy();
    expect(confirmBtn.disabled).toBe(true);

    // Valid snapshot JSON
    const validSnapshot: SessionSnapshot = {
      version: 1,
      exportedAt: '2026-12-10T10:00:00.000Z',
      characters: [
        {
          id: 'char-restored',
          name: 'Гэндальф',
          accessToken: 'tok-gandalf',
          level: 10,
          strength: 2,
          agility: 3,
          magic: 9,
          unspentStatPoints: 0,
          avatarDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
          skills: [],
          spells: [],
          statusEffects: [],
          inventory: [],
          notes: [],
          playerNotes: [],
        },
      ],
      quests: [
        {
          id: 'q-1',
          title: 'Поход к Одинокой горе',
          status: 'ACTIVE',
          isGlobal: true,
          characterIds: [],
          steps: [],
        },
      ],
      diceRolls: [
        {
          id: 'r-1',
          rollerRole: 'GM',
          characterId: null,
          rollerName: 'Гейммастер',
          kind: 'DICE',
          formula: 'd20',
          results: [17],
          modifier: 0,
          total: 17,
          isPrivate: false,
          label: '',
        },
        {
          id: 'r-2',
          rollerRole: 'GM',
          characterId: null,
          rollerName: 'Гейммастер',
          kind: 'RANGE',
          formula: '1..100',
          results: [42],
          modifier: 0,
          total: 42,
          isPrivate: true,
          label: '',
        },
      ],
    };

    const validFile = new File(
      [JSON.stringify(validSnapshot)],
      'campaign.json',
      { type: 'application/json' },
    );
    await fireEvent.change(fileInput, { target: { files: [validFile] } });

    expect(
      await screen.findByText('Файл проверен: campaign.json'),
    ).toBeTruthy();
    expect(screen.getByText('Гэндальф')).toBeTruthy();
    expect(confirmBtn.disabled).toBe(false);

    await fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(
        screen.queryByText('Восстановление сессии из JSON'),
      ).toBeNull();
    });

    expect(
      await screen.findByText(
        'Сессия восстановлена: персонажей — 1, квестов — 1, бросков — 2.',
      ),
    ).toBeTruthy();
    expect(await screen.findAllByText('Гэндальф')).toBeTruthy();
  });

  it('reloads player sheet, party, and quests upon SESSION_RESTORED SSE event', async () => {
    let version = 1;
    const calledUrls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url === '/api/me') {
        return jsonResponse(
          makePlayerCharacter({
            name: version === 1 ? 'Торин (до)' : 'Торин (после)',
          }),
        );
      }
      if (url === '/api/party') {
        return jsonResponse([]);
      }
      if (url === '/api/quests') {
        return jsonResponse([]);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    await mountRoute('/c/tok-torin');

    expect(await screen.findByText('Торин (до)')).toBeTruthy();
    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });

    version = 2;
    calledUrls.length = 0;
    MockEventSource.instances[0]!.emitMessage({ type: 'SESSION_RESTORED' });

    expect(await screen.findByText('Торин (после)')).toBeTruthy();
    await waitFor(() => {
      expect(calledUrls).toContain('/api/me');
      expect(calledUrls).toContain('/api/party');
      expect(calledUrls).toContain('/api/quests');
    });
  });
});
