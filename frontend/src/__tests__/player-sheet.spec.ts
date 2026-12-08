import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/vue';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router';
import type { Character, PlayerNote, SseEvent } from '../types/api';
import {
  formatPlayerSkillLabel,
  formatVisibilityLabel,
} from '../utils/formatters';

class MockEventSource {
  static instances: MockEventSource[] = [];

  readonly url: string;
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent<string>) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  closed = false;
  closeCalls = 0;

  constructor(url: string | URL) {
    this.url = String(url);
    MockEventSource.instances.push(this);
  }

  close(): void {
    this.closed = true;
    this.closeCalls += 1;
  }

  emitOpen(): void {
    this.onopen?.(new Event('open'));
  }

  emitMessage(payload: SseEvent): void {
    const event = new MessageEvent<string>('message', {
      data: JSON.stringify(payload),
    });
    this.onmessage?.(event);
  }
}

function makeCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'char-1',
    name: 'Эльвира Следопыт',
    avatarUrl: null,
    level: 3,
    strength: 2,
    agility: 1,
    magic: -1,
    unspentStatPoints: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    skills: [
      {
        id: 'skill-1',
        characterId: 'char-1',
        name: 'Скрытность',
        description: 'Позволяет прятаться в тени.',
        level: 0,
      },
      {
        id: 'skill-2',
        characterId: 'char-1',
        name: 'Стрельба из лука',
        description: '',
        level: 2,
      },
      {
        id: 'skill-3',
        characterId: 'char-1',
        name: 'Атлетика',
        description: '',
        level: -1,
      },
    ],
    spells: [
      {
        id: 'spell-1',
        characterId: 'char-1',
        name: 'Искра',
        description: 'Создаёт небольшой сноп огня.',
      },
    ],
    statusEffects: [
      {
        id: 'eff-1',
        characterId: 'char-1',
        name: 'Благословение',
        description: '+2 к броскам защиты',
        kind: 'BUFF',
        duration: '3 хода',
      },
      {
        id: 'eff-2',
        characterId: 'char-1',
        name: 'Отравление',
        description: 'Теряет 1 выносливость каждый ход',
        kind: 'DEBUFF',
        duration: '2 раунда',
      },
      {
        id: 'eff-3',
        characterId: 'char-1',
        name: 'Сытость',
        description: 'Бонусы отдыха',
        kind: 'NEUTRAL',
        duration: null,
      },
    ],
    inventory: [
      {
        id: 'item-1',
        characterId: 'char-1',
        name: 'Зелье лечения',
        quantity: 2,
        description: 'Восстанавливает силы.',
      },
    ],
    notes: [
      {
        id: 'gn-1',
        characterId: 'char-1',
        title: 'Шрам на руке',
        content: 'Заметен всем окружающим.',
        visibility: 'ALL',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'gn-2',
        characterId: 'char-1',
        title: 'Тайный шифр',
        content: 'Известно только вам.',
        visibility: 'OWNER_AND_GM',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    playerNotes: [
      {
        id: 'pn-1',
        characterId: 'char-1',
        title: 'Карта подземелья',
        content: 'Вход за водопадом.',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function mountPlayerView(token = 'player-secret-token') {
  const pinia = createPinia();
  const router = createAppRouter(createMemoryHistory());

  await router.push(`/c/${token}`);
  await router.isReady();

  const view = render(App, {
    global: {
      plugins: [pinia, router],
    },
  });

  return { ...view, pinia, router };
}

describe('Player sheet & frontend core (TASK-08)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('1. Форматирование навыков игрока и видимости заметок', () => {
    it('formats skill labels strictly according to player rules', () => {
      expect(formatPlayerSkillLabel('Скрытность', 0)).toBe('Скрытность');
      expect(formatPlayerSkillLabel('Стрельба из лука', 2)).toBe(
        'Стрельба из лука +2',
      );
      expect(formatPlayerSkillLabel('Атлетика', -1)).toBe('Атлетика -1');
    });

    it('maps all Visibility values to Russian labels', () => {
      expect(formatVisibilityLabel('ALL')).toBe('Видно всем');
      expect(formatVisibilityLabel('OWNER_AND_GM')).toBe('Только вам и ГМ');
      expect(formatVisibilityLabel('OTHERS_AND_GM')).toBe('Скрыто от владельца');
      expect(formatVisibilityLabel('GM_ONLY')).toBe('Только ГМ');
    });

    it('renders player skills in DOM without 0/+0 for zero-level skills and with +/- signs', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse(makeCharacter()));
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView();

      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      expect(screen.getByText('Скрытность')).toBeTruthy();
      expect(screen.queryByText(/Скрытность\s*[+-]?0/)).toBeNull();
      expect(screen.getByText('Стрельба из лука +2')).toBeTruthy();
      expect(screen.getByText('Атлетика -1')).toBeTruthy();

      expect(screen.queryByText('Позволяет прятаться в тени.')).toBeNull();
      await fireEvent.click(
        screen.getByRole('button', { name: /Скрытность.*Подробнее/i }),
      );
      expect(screen.getByText('Позволяет прятаться в тени.')).toBeTruthy();

      expect(screen.getByText('Искра')).toBeTruthy();
      expect(screen.getByText('Создаёт небольшой сноп огня.')).toBeTruthy();
      expect(screen.getByText('Зелье лечения')).toBeTruthy();
      expect(screen.getByText('×2')).toBeTruthy();
    });

    it('renders avatar image when avatarUrl is set, switches player tabs, and renders GM stub route', async () => {
      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          return Promise.resolve(
            jsonResponse(
              makeCharacter({
                avatarUrl: '/uploads/char-1.webp',
              }),
            ),
          );
        }
        if (
          url === '/api/party' ||
          url === '/api/quests' ||
          url === '/api/gm/characters'
        ) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      const { router } = await mountPlayerView('tok-tabs');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      const avatar = screen.getByAltText('Эльвира Следопыт') as HTMLImageElement;
      expect(avatar.getAttribute('src')).toBe('/uploads/char-1.webp');

      await fireEvent.click(screen.getByRole('tab', { name: 'Партия' }));
      expect(screen.getByRole('heading', { name: 'Партия' })).toBeTruthy();

      await fireEvent.click(screen.getByRole('tab', { name: 'Квесты' }));
      expect(screen.getByRole('heading', { name: 'Квесты' })).toBeTruthy();

      await fireEvent.click(screen.getByRole('tab', { name: 'Персонаж' }));
      expect(
        screen.getByRole('heading', { name: 'Эльвира Следопыт' }),
      ).toBeTruthy();

      await router.push('/gm/master-token');
      await screen.findByRole('heading', { name: 'Мастерский дашборд' });
    });
  });

  describe('2. Статус-эффекты', () => {
    it('renders BUFF/DEBUFF/NEUTRAL badges with semantic colors and toggles description & duration on click', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse(makeCharacter()));
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView();
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      const buffButton = screen.getByRole('button', {
        name: /Благословение/i,
      });
      const debuffButton = screen.getByRole('button', { name: /Отравление/i });
      const neutralButton = screen.getByRole('button', { name: /Сытость/i });

      expect(buffButton.getAttribute('data-effect-kind')).toBe('BUFF');
      expect(buffButton.className).toContain('emerald');

      expect(debuffButton.getAttribute('data-effect-kind')).toBe('DEBUFF');
      expect(debuffButton.className).toContain('rose');

      expect(neutralButton.getAttribute('data-effect-kind')).toBe('NEUTRAL');
      expect(neutralButton.className).toContain('slate');

      expect(screen.queryByText('+2 к броскам защиты')).toBeNull();

      await fireEvent.click(buffButton);

      expect(screen.getByText('+2 к броскам защиты')).toBeTruthy();
      expect(screen.getByText(/Длительность: 3 хода/)).toBeTruthy();

      await fireEvent.click(buffButton);
      expect(screen.queryByText('+2 к броскам защиты')).toBeNull();
    });
  });

  describe('3. Распределение очков характеристик', () => {
    it('hides + buttons when unspentStatPoints is 0 and displays zero/negative stats', async () => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          makeCharacter({
            strength: 0,
            agility: -2,
            magic: 4,
            unspentStatPoints: 0,
          }),
        ),
      );
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView();
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      expect(screen.getByText('0')).toBeTruthy();
      expect(screen.getByText('-2')).toBeTruthy();
      expect(screen.getByText('4')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Повысить/i })).toBeNull();
    });

    it('opens confirmation modal on +, disables confirm button during request, calls POST /api/me/spend-stat and updates UI', async () => {
      const initialCharacter = makeCharacter({
        agility: 1,
        unspentStatPoints: 2,
      });
      const updatedCharacter = makeCharacter({
        agility: 2,
        unspentStatPoints: 1,
      });

      let resolveSpend!: (res: Response) => void;
      const spendPromise = new Promise<Response>((resolve) => {
        resolveSpend = resolve;
      });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';
          if (url === '/api/me' && method === 'GET') {
            return Promise.resolve(jsonResponse(initialCharacter));
          }
          if ((url === '/api/party' || url === '/api/quests') && method === 'GET') {
            return Promise.resolve(jsonResponse([]));
          }
          if (url === '/api/me/spend-stat' && method === 'POST') {
            return spendPromise;
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-spend');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      expect(screen.getByText(/Доступно очков характеристик:/)).toBeTruthy();

      const plusAgility = screen.getByRole('button', {
        name: 'Повысить Ловкость',
      });
      await fireEvent.click(plusAgility);

      const dialog = screen.getByRole('dialog');
      expect(dialog.textContent).toContain(
        'Повысить характеристику "Ловкость" (1 → 2) за 1 очко?',
      );

      const confirmButton = screen.getByRole('button', {
        name: 'Подтвердить',
      }) as HTMLButtonElement;
      await fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(confirmButton.disabled).toBe(true);
      });

      resolveSpend(jsonResponse(updatedCharacter));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });

      const spendCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === '/api/me/spend-stat' && init?.method === 'POST',
      );
      expect(spendCall).toBeDefined();
      expect(spendCall?.[1]?.headers).toMatchObject({
        'X-Access-Token': 'tok-spend',
      });
      expect(spendCall?.[1]?.body).toBe(JSON.stringify({ stat: 'agility' }));

      expect(screen.getByText('1').closest('[role="status"]')).toBeTruthy();
    });
  });

  describe('4. Заметки мастера и Блокнот игрока', () => {
    it('renders GM note visibility badges and supports creating, editing, and deleting player notes', async () => {
      let currentCharacter = makeCharacter();

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/me' && method === 'GET') {
            return Promise.resolve(jsonResponse(currentCharacter));
          }
          if ((url === '/api/party' || url === '/api/quests') && method === 'GET') {
            return Promise.resolve(jsonResponse([]));
          }

          if (url === '/api/me/player-notes' && method === 'POST') {
            const payload = JSON.parse(String(init?.body)) as {
              title: string;
              content?: string;
            };
            const created: PlayerNote = {
              id: 'pn-new',
              characterId: 'char-1',
              title: payload.title,
              content: payload.content ?? '',
              createdAt: '2026-01-02T00:00:00.000Z',
              updatedAt: '2026-01-02T00:00:00.000Z',
            };
            currentCharacter = {
              ...currentCharacter,
              playerNotes: [...currentCharacter.playerNotes, created],
            };
            return Promise.resolve(jsonResponse(created, 201));
          }

          if (url === '/api/me/player-notes/pn-new' && method === 'PATCH') {
            const payload = JSON.parse(String(init?.body)) as {
              title?: string;
              content?: string;
            };
            const existing = currentCharacter.playerNotes.find(
              (n) => n.id === 'pn-new',
            )!;
            const updated: PlayerNote = {
              ...existing,
              title: payload.title ?? existing.title,
              content: payload.content ?? existing.content,
              updatedAt: '2026-01-03T00:00:00.000Z',
            };
            currentCharacter = {
              ...currentCharacter,
              playerNotes: currentCharacter.playerNotes.map((n) =>
                n.id === 'pn-new' ? updated : n,
              ),
            };
            return Promise.resolve(jsonResponse(updated));
          }

          if (url === '/api/me/player-notes/pn-new' && method === 'DELETE') {
            currentCharacter = {
              ...currentCharacter,
              playerNotes: currentCharacter.playerNotes.filter(
                (n) => n.id !== 'pn-new',
              ),
            };
            return Promise.resolve(new Response(null, { status: 204 }));
          }

          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-notes');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      expect(screen.getByText('Шрам на руке')).toBeTruthy();
      expect(screen.getByText('Видно всем')).toBeTruthy();
      expect(screen.getByText('Тайный шифр')).toBeTruthy();
      expect(screen.getByText('Только вам и ГМ')).toBeTruthy();

      await fireEvent.click(
        screen.getByRole('button', { name: '+ Новая заметка' }),
      );
      await fireEvent.update(
        screen.getByLabelText('Заголовок'),
        'Подозрительный купец',
      );
      await fireEvent.update(
        screen.getByLabelText('Текст заметки'),
        'Встретимся в порту',
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Создать заметку' }),
      );

      await screen.findByText('Подозрительный купец');
      expect(screen.getByText('Встретимся в порту')).toBeTruthy();

      const editButtons = screen.getAllByRole('button', {
        name: 'Редактировать',
      });
      await fireEvent.click(editButtons[1]);

      await fireEvent.update(
        screen.getByLabelText('Заголовок'),
        'Купец из порта',
      );
      await fireEvent.update(
        screen.getByLabelText('Текст заметки'),
        'Пароль: синий фонарь',
      );
      await fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

      await screen.findByText('Купец из порта');
      expect(screen.getByText('Пароль: синий фонарь')).toBeTruthy();

      const deleteButtons = screen.getAllByRole('button', { name: 'Удалить' });
      await fireEvent.click(deleteButtons[1]);
      await fireEvent.click(
        screen.getByRole('button', { name: 'Подтвердить удаление' }),
      );

      await waitFor(() => {
        expect(screen.queryByText('Купец из порта')).toBeNull();
      });

      const noteRequests = fetchMock.mock.calls.filter(([url]) =>
        String(url).startsWith('/api/me/player-notes'),
      );
      expect(noteRequests.map(([url, init]) => [init?.method, url])).toEqual([
        ['POST', '/api/me/player-notes'],
        ['PATCH', '/api/me/player-notes/pn-new'],
        ['DELETE', '/api/me/player-notes/pn-new'],
      ]);
    });
  });

  describe('5. Реакция на SSE и отзыв токена', () => {
    it('reloads GET /api/me on CHARACTER_UPDATED for current character and updates UI', async () => {
      let meCallCount = 0;
      let partyCallCount = 0;
      const firstState = makeCharacter({ name: 'Эльвира', level: 3 });
      const refreshedState = makeCharacter({ name: 'Эльвира', level: 4 });

      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          meCallCount += 1;
          return Promise.resolve(
            jsonResponse(meCallCount === 1 ? firstState : refreshedState),
          );
        }
        if (url === '/api/party') {
          partyCallCount += 1;
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      const { unmount } = await mountPlayerView('tok-sse');
      await screen.findByText('Уровень 3');

      await waitFor(() => {
        expect(MockEventSource.instances).toHaveLength(1);
      });
      const sse = MockEventSource.instances[0];
      expect(sse.url).toBe('/api/events?token=tok-sse');

      sse.emitMessage({
        type: 'CHARACTER_UPDATED',
        characterId: 'other-character',
      });
      expect(meCallCount).toBe(1);
      await waitFor(() => {
        expect(partyCallCount).toBe(2);
      });

      sse.emitMessage({
        type: 'CHARACTER_UPDATED',
        characterId: 'char-1',
      });

      await screen.findByText('Уровень 4');
      expect(meCallCount).toBe(2);

      unmount();
      expect(sse.closed).toBe(true);
    });

    it('shows access denied screen when GET /api/me returns 401', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          jsonResponse(
            { statusCode: 401, message: 'Invalid access token' },
            401,
          ),
        );
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('invalid-token');

      await screen.findByRole('heading', {
        name: 'Ссылка недействительна или доступ закрыт мастером',
      });
      expect(MockEventSource.instances).toHaveLength(0);
    });

    it('closes SSE and shows access denied screen on SSE ACCESS_REVOKED', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse(makeCharacter()));
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('revoked-later');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await waitFor(() => {
        expect(MockEventSource.instances).toHaveLength(1);
      });
      const sse = MockEventSource.instances[0];

      sse.emitMessage({ type: 'ACCESS_REVOKED' });

      await screen.findByRole('heading', {
        name: 'Ссылка недействительна или доступ закрыт мастером',
      });
      expect(sse.closed).toBe(true);
    });
  });
});
