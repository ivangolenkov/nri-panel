import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/vue';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router';
import type {
  Character,
  GmCharacter,
  PartyMember,
  Relation,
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

function makePlayerCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'char-1',
    name: 'Алиса',
    avatarUrl: null,
    level: 3,
    strength: 2,
    agility: 3,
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

function makeGmCharacters(): GmCharacter[] {
  return [
    {
      ...makePlayerCharacter({ id: 'char-1', name: 'Алиса' }),
      accessToken: 'tok-alice',
    },
    {
      ...makePlayerCharacter({ id: 'char-2', name: 'Боб' }),
      accessToken: 'tok-bob',
    },
  ];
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

describe('World Relations UI (TASK-18)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('1. Player Relations tab renders read-only global party relations, filters by kind, and supports personal CRUD + SSE', async () => {
    let relationsState: Relation[] = [
      {
        id: 'rel-global-1',
        kind: 'FACTION',
        name: 'Орден Алого Заката',
        comment: 'Недолюбливают партию',
        value: -3,
        isGlobal: true,
        characterId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'rel-personal-1',
        kind: 'NPC',
        name: 'Трактирщик Ганс',
        comment: 'Наливает в долг',
        value: 2,
        isGlobal: false,
        characterId: 'char-1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/me' && method === 'GET') {
          return jsonResponse(makePlayerCharacter());
        }
        if (url === '/api/party' && method === 'GET') {
          return jsonResponse([]);
        }
        if (url === '/api/quests' && method === 'GET') {
          return jsonResponse([]);
        }
        if (url === '/api/relations' && method === 'GET') {
          return jsonResponse(relationsState);
        }
        if (url === '/api/me/relations' && method === 'POST') {
          const payload = JSON.parse(String(init?.body ?? '{}')) as {
            kind?: 'NPC' | 'FACTION';
            name: string;
            comment?: string;
            value?: number;
          };
          const created: Relation = {
            id: 'rel-created',
            kind: payload.kind ?? 'NPC',
            name: payload.name,
            comment: payload.comment ?? '',
            value: payload.value ?? 0,
            isGlobal: false,
            characterId: 'char-1',
            createdAt: '2026-01-02T00:00:00.000Z',
            updatedAt: '2026-01-02T00:00:00.000Z',
          };
          relationsState = [...relationsState, created];
          return jsonResponse(created, 201);
        }
        if (url === '/api/me/relations/rel-personal-1' && method === 'PATCH') {
          const payload = JSON.parse(String(init?.body ?? '{}')) as Partial<Relation>;
          relationsState = relationsState.map((rel) =>
            rel.id === 'rel-personal-1' ? { ...rel, ...payload } : rel,
          );
          return jsonResponse(
            relationsState.find((rel) => rel.id === 'rel-personal-1'),
          );
        }
        if (url === '/api/me/relations/rel-created' && method === 'DELETE') {
          relationsState = relationsState.filter((rel) => rel.id !== 'rel-created');
          return new Response(null, { status: 204 });
        }

        throw new Error(`Unexpected request: ${method} ${url}`);
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    await mountRoute('/c/tok-alice');

    const relationsTabBtn = await screen.findByRole('tab', {
      name: 'Отношения',
    });
    await fireEvent.click(relationsTabBtn);

    // Renders both global (read-only) and personal relations
    expect(await screen.findByText('Орден Алого Заката')).toBeTruthy();
    expect(screen.getByText('-3')).toBeTruthy();
    expect(screen.getByText('Вся партия')).toBeTruthy();

    expect(screen.getByText('Трактирщик Ганс')).toBeTruthy();
    expect(screen.getByText('+2')).toBeTruthy();

    // Global relation has no adjust/delete buttons
    expect(
      screen.queryByRole('button', {
        name: 'Увеличить отношение с Орден Алого Заката',
      }),
    ).toBeNull();

    // Filter by FACTION hides NPC
    await fireEvent.click(
      screen.getByRole('button', { name: /Фракции/i }),
    );
    expect(screen.getByText('Орден Алого Заката')).toBeTruthy();
    expect(screen.queryByText('Трактирщик Ганс')).toBeNull();

    // Switch back to ALL
    await fireEvent.click(screen.getByRole('button', { name: /Все/i }));
    expect(screen.getByText('Трактирщик Ганс')).toBeTruthy();

    // Quick +1 on personal relation
    await fireEvent.click(
      screen.getByRole('button', {
        name: 'Увеличить отношение с Трактирщик Ганс',
      }),
    );
    await waitFor(() => {
      expect(screen.getByText('+3')).toBeTruthy();
    });

    // Create new personal relation with negative value
    await fireEvent.click(
      screen.getByRole('button', { name: '+ Добавить отношение' }),
    );
    await fireEvent.update(screen.getByLabelText('Тип'), 'FACTION');
    await fireEvent.update(screen.getByLabelText('Название'), 'Гильдия воров');
    await fireEvent.update(screen.getByLabelText('Значение'), '-5');
    await fireEvent.update(
      screen.getByLabelText('Комментарий'),
      'Долг за контракт',
    );
    await fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Гильдия воров')).toBeTruthy();
    expect(screen.getByText('-5')).toBeTruthy();
    expect(screen.getByText('Долг за контракт')).toBeTruthy();

    // Delete newly created relation
    const createdCard = screen.getByText('Гильдия воров').closest('li')!;
    await fireEvent.click(
      within(createdCard).getByRole('button', { name: 'Удалить' }),
    );
    await fireEvent.click(
      within(createdCard).getByRole('button', {
        name: 'Подтвердить удаление',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByText('Гильдия воров')).toBeNull();
    });

    // SSE RELATIONS_UPDATED reloads relations
    relationsState = [
      ...relationsState,
      {
        id: 'rel-sse',
        kind: 'NPC',
        name: 'Герцог Вальтер',
        comment: 'Добавлено мастером',
        value: 5,
        isGlobal: true,
        characterId: null,
        createdAt: '2026-01-03T00:00:00.000Z',
        updatedAt: '2026-01-03T00:00:00.000Z',
      },
    ];
    MockEventSource.instances[0]?.emitMessage({ type: 'RELATIONS_UPDATED' });
    expect(await screen.findByText('Герцог Вальтер')).toBeTruthy();
    expect(screen.getByText('+5')).toBeTruthy();
  });

  it('2. Party tab displays teammates personal relations read-only and updates on RELATIONS_UPDATED', async () => {
    let partyState: PartyMember[] = [
      {
        id: 'char-2',
        name: 'Бран',
        avatarUrl: null,
        level: 4,
        statusEffects: [],
        notes: [],
        relations: [
          {
            id: 'rel-bran-1',
            kind: 'NPC',
            name: 'Кузнец Тор',
            comment: 'Старый друг',
            value: 4,
            isGlobal: false,
            characterId: 'char-2',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/me') return jsonResponse(makePlayerCharacter());
        if (url === '/api/party') return jsonResponse(partyState);
        if (url === '/api/quests') return jsonResponse([]);
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );

    await mountRoute('/c/tok-alice');
    await fireEvent.click(await screen.findByRole('tab', { name: 'Партия' }));

    expect(await screen.findByText('Кузнец Тор')).toBeTruthy();
    expect(screen.getByText('+4')).toBeTruthy();
    expect(screen.getByText('Старый друг')).toBeTruthy();

    // Update teammate relations via SSE
    partyState = [
      {
        ...partyState[0],
        relations: [
          ...partyState[0].relations!,
          {
            id: 'rel-bran-2',
            kind: 'FACTION',
            name: 'Стража порта',
            comment: 'Конфликт в доках',
            value: -2,
            isGlobal: false,
            characterId: 'char-2',
            createdAt: '2026-01-02T00:00:00.000Z',
            updatedAt: '2026-01-02T00:00:00.000Z',
          },
        ],
      },
    ];
    MockEventSource.instances[0]?.emitMessage({ type: 'RELATIONS_UPDATED' });
    expect(await screen.findByText('Стража порта')).toBeTruthy();
    expect(screen.getByText('-2')).toBeTruthy();
  });

  it('3. GM Relations tab supports creating global/personal relations, filtering, quick -/+ and deleting', async () => {
    let relationsState: Relation[] = [
      {
        id: 'rel-gm-1',
        kind: 'FACTION',
        name: 'Совет Магов',
        comment: 'Наниматели',
        value: 1,
        isGlobal: true,
        characterId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/gm/characters' && method === 'GET') {
          return jsonResponse(makeGmCharacters());
        }
        if (url === '/api/gm/relations' && method === 'GET') {
          return jsonResponse(relationsState);
        }
        if (url === '/api/gm/relations' && method === 'POST') {
          const payload = JSON.parse(String(init?.body ?? '{}')) as {
            kind?: 'NPC' | 'FACTION';
            name: string;
            comment?: string;
            value?: number;
            isGlobal?: boolean;
            characterId?: string | null;
          };
          const created: Relation = {
            id: 'rel-gm-new',
            kind: payload.kind ?? 'NPC',
            name: payload.name,
            comment: payload.comment ?? '',
            value: payload.value ?? 0,
            isGlobal: Boolean(payload.isGlobal),
            characterId: payload.isGlobal ? null : (payload.characterId ?? null),
            createdAt: '2026-01-02T00:00:00.000Z',
            updatedAt: '2026-01-02T00:00:00.000Z',
          };
          relationsState = [...relationsState, created];
          return jsonResponse(created, 201);
        }
        if (url === '/api/gm/relations/rel-gm-1' && method === 'PATCH') {
          const payload = JSON.parse(String(init?.body ?? '{}')) as Partial<Relation>;
          relationsState = relationsState.map((rel) =>
            rel.id === 'rel-gm-1' ? { ...rel, ...payload } : rel,
          );
          return jsonResponse(
            relationsState.find((rel) => rel.id === 'rel-gm-1'),
          );
        }
        if (url === '/api/gm/relations/rel-gm-new' && method === 'DELETE') {
          relationsState = relationsState.filter((rel) => rel.id !== 'rel-gm-new');
          return new Response(null, { status: 204 });
        }

        throw new Error(`Unexpected GM request: ${method} ${url}`);
      }),
    );

    await mountRoute('/gm/gm-secret');

    await fireEvent.click(
      await screen.findByRole('tab', { name: 'Отношения' }),
    );

    expect(await screen.findByText('Совет Магов')).toBeTruthy();
    expect(screen.getByText('+1')).toBeTruthy();

    // GM decreases global relation value from +1 to 0
    await fireEvent.click(
      screen.getByRole('button', { name: 'Уменьшить отношение с Совет Магов' }),
    );
    await waitFor(() => {
      expect(screen.getByText('Нейтральные')).toBeTruthy();
    });

    // GM creates personal relation for Bob with negative value
    await fireEvent.update(screen.getByLabelText('Чьё отношение'), 'char-2');
    await fireEvent.update(screen.getByLabelText('Тип'), 'NPC');
    await fireEvent.update(screen.getByLabelText('Название'), 'Инквизитор');
    await fireEvent.update(screen.getByLabelText('Значение'), '-6');
    await fireEvent.update(
      screen.getByLabelText('Комментарий'),
      'Объявлен в розыск',
    );
    await fireEvent.click(
      screen.getByRole('button', { name: 'Добавить отношение' }),
    );

    expect(await screen.findByText('Инквизитор')).toBeTruthy();
    expect(screen.getByText('-6')).toBeTruthy();

    // Filter by Bob shows only Bob's relation
    await fireEvent.update(
      screen.getByLabelText('Фильтр по принадлежности'),
      'char-2',
    );
    expect(screen.getByText('Инквизитор')).toBeTruthy();
    expect(screen.queryByText('Совет Магов')).toBeNull();

    // Delete Bob's relation
    const bobCard = screen.getByText('Инквизитор').closest('li')!;
    await fireEvent.click(
      within(bobCard).getByRole('button', { name: 'Удалить' }),
    );
    await fireEvent.click(
      within(bobCard).getByRole('button', { name: 'Подтвердить удаление' }),
    );
    await waitFor(() => {
      expect(screen.queryByText('Инквизитор')).toBeNull();
    });
  });
});
