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
  CharacterNote,
  GmCharacter,
  InventoryItem,
  Skill,
  Spell,
  SseEvent,
  StatusEffect,
} from '../types/api';

class MockEventSource {
  static instances: MockEventSource[] = [];

  readonly url: string;
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent<string>) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  closed = false;

  constructor(url: string | URL) {
    this.url = String(url);
    MockEventSource.instances.push(this);
  }

  close(): void {
    this.closed = true;
  }

  emitMessage(payload: SseEvent): void {
    const event = new MessageEvent<string>('message', {
      data: JSON.stringify(payload),
    });
    this.onmessage?.(event);
  }
}

function makeGmCharacter(overrides: Partial<GmCharacter> = {}): GmCharacter {
  return {
    id: 'char-1',
    name: 'Эльвира Следопыт',
    avatarUrl: null,
    accessToken: 'player-token-1',
    level: 2,
    strength: 3,
    agility: 4,
    magic: 1,
    unspentStatPoints: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    skills: [
      {
        id: 'skill-1',
        characterId: 'char-1',
        name: 'Скрытность',
        description: 'Позволяет действовать незаметно.',
        level: 0,
      },
    ],
    spells: [
      {
        id: 'spell-1',
        characterId: 'char-1',
        name: 'Искра',
        description: 'Небольшой огненный разряд.',
      },
    ],
    statusEffects: [],
    inventory: [],
    notes: [
      {
        id: 'note-1',
        characterId: 'char-1',
        title: 'Секрет гильдии',
        content: 'Работает на тайного информатора.',
        visibility: 'GM_ONLY',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    playerNotes: [
      {
        id: 'pnote-1',
        characterId: 'char-1',
        title: 'Долг трактирщику',
        content: 'Отдать 15 золотых до рассвета.',
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-02T14:30:00.000Z',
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

async function mountGmView(token = 'gm-secret-token') {
  const pinia = createPinia();
  const router = createAppRouter(createMemoryHistory());

  await router.push(`/gm/${token}`);
  await router.isReady();

  const view = render(App, {
    global: {
      plugins: [pinia, router],
    },
  });

  return { ...view, pinia, router };
}

describe('GM panel & character editor (TASK-10)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('1. Создание персонажа с нуля и базовые действия', () => {
    it('shows empty state on clean DB, creates character via POST /api/gm/characters, levels up, and saves negative stats', async () => {
      let createdChar = makeGmCharacter({
        id: 'char-new',
        name: 'Бран Каменный Щит',
        accessToken: 'bran-tok-1',
        level: 1,
        strength: 1,
        agility: 1,
        magic: 1,
        unspentStatPoints: 0,
        skills: [],
        spells: [],
        notes: [],
        playerNotes: [],
      });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([]));
          }

          if (url === '/api/gm/characters' && method === 'POST') {
            const payload = JSON.parse(String(init?.body)) as { name: string };
            createdChar = { ...createdChar, name: payload.name };
            return Promise.resolve(jsonResponse(createdChar, 201));
          }

          if (
            url === `/api/gm/characters/${createdChar.id}/level-up` &&
            method === 'POST'
          ) {
            createdChar = {
              ...createdChar,
              level: createdChar.level + 1,
              unspentStatPoints: createdChar.unspentStatPoints + 1,
            };
            return Promise.resolve(jsonResponse(createdChar));
          }

          if (url === `/api/gm/characters/${createdChar.id}` && method === 'PATCH') {
            const patch = JSON.parse(String(init?.body)) as Partial<GmCharacter>;
            createdChar = { ...createdChar, ...patch };
            return Promise.resolve(jsonResponse(createdChar));
          }

          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmView();

      await screen.findByRole('heading', { name: 'Создать первого персонажа' });
      await fireEvent.update(
        screen.getByLabelText('Имя персонажа'),
        'Бран Каменный Щит',
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Создать первого персонажа' }),
      );

      await screen.findByRole('heading', { name: 'Бран Каменный Щит' });
      expect(screen.getByText('Уровень 1')).toBeTruthy();

      await fireEvent.click(screen.getByRole('button', { name: '+1 уровень' }));

      await waitFor(() => {
        expect(screen.getByText('Уровень 2')).toBeTruthy();
      });

      await fireEvent.update(screen.getByLabelText('Сила'), '-2');
      await fireEvent.update(screen.getByLabelText('Свободные очки'), '-1');
      await fireEvent.click(
        screen.getByRole('button', { name: 'Сохранить параметры' }),
      );

      await screen.findByText('Изменения сохранены');

      const patchCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/gm/characters/char-new' &&
          init?.method === 'PATCH',
      );
      expect(patchCall).toBeTruthy();
      expect(JSON.parse(String(patchCall?.[1]?.body))).toMatchObject({
        name: 'Бран Каменный Щит',
        level: 2,
        strength: -2,
        unspentStatPoints: -1,
      });
    });

    it('supports copying player link, regenerating token, uploading avatar via FormData, and deleting character with confirmation', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });

      let character = makeGmCharacter();

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([character]));
          }
          if (
            url === '/api/gm/characters/char-1/regenerate-token' &&
            method === 'POST'
          ) {
            character = { ...character, accessToken: 'new-token-999' };
            return Promise.resolve(jsonResponse(character));
          }
          if (url === '/api/gm/characters/char-1/avatar' && method === 'POST') {
            character = { ...character, avatarUrl: '/uploads/char-1.webp' };
            return Promise.resolve(jsonResponse(character));
          }
          if (url === '/api/gm/characters/char-1' && method === 'DELETE') {
            return Promise.resolve(new Response(null, { status: 204 }));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmView();
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await fireEvent.click(
        screen.getByRole('button', { name: 'Копировать ссылку' }),
      );
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/c/player-token-1`,
      );
      await screen.findByRole('button', { name: 'Скопировано' });

      const fileInput = screen.getByLabelText('Загрузка аватара');
      const avatarFile = new File(['png-bytes'], 'avatar.png', {
        type: 'image/png',
      });
      Object.defineProperty(fileInput, 'files', {
        value: [avatarFile],
        configurable: true,
      });
      await fireEvent.change(fileInput);

      await waitFor(() => {
        const avatarImgs = screen.getAllByAltText(
          'Эльвира Следопыт',
        ) as HTMLImageElement[];
        expect(avatarImgs.length).toBe(2);
        expect(
          avatarImgs.every(
            (img) => img.getAttribute('src') === '/uploads/char-1.webp',
          ),
        ).toBe(true);
      });

      const uploadCall = fetchMock.mock.calls.find(([url]) =>
        String(url).endsWith('/avatar'),
      );
      expect(uploadCall?.[1]?.body).toBeInstanceOf(FormData);
      const uploadHeaders = uploadCall?.[1]?.headers as Record<string, string>;
      expect(uploadHeaders['Content-Type']).toBeUndefined();

      await fireEvent.click(
        screen.getByRole('button', { name: 'Перевыпустить токен' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Подтвердить перевыпуск' }),
      );

      await screen.findByText(`${window.location.origin}/c/new-token-999`);

      await fireEvent.click(
        screen.getByRole('button', { name: 'Удалить персонажа' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Подтвердить удаление' }),
      );

      await screen.findByRole('heading', { name: 'Создать первого персонажа' });
    });
  });

  describe('2. Навыки, заклинания, эффекты и инвентарь', () => {
    it('shows 0 explicitly on GM skills and sends PATCH +1 / -1 on clicks', async () => {
      let skill: Skill = {
        id: 'skill-1',
        characterId: 'char-1',
        name: 'Скрытность',
        description: '',
        level: 0,
      };
      const character = makeGmCharacter({ skills: [skill] });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([character]));
          }
          if (url === '/api/gm/skills/skill-1' && method === 'PATCH') {
            const payload = JSON.parse(String(init?.body)) as { level: number };
            skill = { ...skill, level: payload.level };
            return Promise.resolve(jsonResponse(skill));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmView();
      await screen.findByText('Скрытность');

      const levelBadge = screen.getByTestId('gm-skill-level');
      expect(levelBadge.textContent?.trim()).toBe('0');
      expect(levelBadge.className).toContain('text-slate-500');

      const plusButton = screen.getByRole('button', {
        name: 'Увеличить уровень навыка Скрытность',
      });
      const minusButton = screen.getByRole('button', {
        name: 'Уменьшить уровень навыка Скрытность',
      });

      await fireEvent.click(plusButton);
      await waitFor(() => {
        expect(screen.getByTestId('gm-skill-level').textContent?.trim()).toBe(
          '+1',
        );
      });

      await fireEvent.click(minusButton);
      await waitFor(() => {
        expect(screen.getByTestId('gm-skill-level').textContent?.trim()).toBe(
          '0',
        );
      });

      await fireEvent.click(minusButton);
      await waitFor(() => {
        expect(screen.getByTestId('gm-skill-level').textContent?.trim()).toBe(
          '-1',
        );
      });

      const skillPatches = fetchMock.mock.calls
        .filter(
          ([url, init]) =>
            String(url) === '/api/gm/skills/skill-1' && init?.method === 'PATCH',
        )
        .map(([, init]) => JSON.parse(String(init?.body)) as { level: number });

      expect(skillPatches).toEqual([
        { level: 1 },
        { level: 0 },
        { level: -1 },
      ]);
    });

    it('creates and deletes spells, and supports status effects and negative inventory quantities', async () => {
      const character = makeGmCharacter({
        spells: [],
        statusEffects: [],
        inventory: [],
      });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([character]));
          }
          if (url === '/api/gm/characters/char-1/spells' && method === 'POST') {
            const payload = JSON.parse(String(init?.body)) as {
              name: string;
              description?: string;
            };
            const created: Spell = {
              id: 'spell-new',
              characterId: 'char-1',
              name: payload.name,
              description: payload.description ?? '',
            };
            return Promise.resolve(jsonResponse(created, 201));
          }
          if (url === '/api/gm/spells/spell-new' && method === 'DELETE') {
            return Promise.resolve(new Response(null, { status: 204 }));
          }
          if (url === '/api/gm/characters/char-1/effects' && method === 'POST') {
            const payload = JSON.parse(String(init?.body)) as {
              name: string;
              kind: 'BUFF' | 'DEBUFF' | 'NEUTRAL';
              duration: string | null;
              description?: string;
            };
            const created: StatusEffect = {
              id: 'eff-new',
              characterId: 'char-1',
              name: payload.name,
              kind: payload.kind,
              duration: payload.duration,
              description: payload.description ?? '',
            };
            return Promise.resolve(jsonResponse(created, 201));
          }
          if (
            url === '/api/gm/characters/char-1/inventory' &&
            method === 'POST'
          ) {
            const payload = JSON.parse(String(init?.body)) as {
              name: string;
              quantity: number;
              description?: string;
            };
            const created: InventoryItem = {
              id: 'item-new',
              characterId: 'char-1',
              name: payload.name,
              quantity: payload.quantity,
              description: payload.description ?? '',
            };
            return Promise.resolve(jsonResponse(created, 201));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmView();
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await fireEvent.click(
        screen.getByRole('button', { name: '+ Добавить заклинание' }),
      );
      await fireEvent.update(
        screen.getByLabelText('Название заклинания'),
        'Ледяная стрела',
      );
      await fireEvent.update(
        screen.getByLabelText('Описание заклинания'),
        'Замедляет цель на 1 ход.',
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Создать заклинание' }),
      );

      await screen.findByText('Ледяная стрела');
      expect(screen.getByText('Замедляет цель на 1 ход.')).toBeTruthy();

      await fireEvent.click(
        screen.getByRole('button', {
          name: 'Удалить заклинание Ледяная стрела',
        }),
      );

      await waitFor(() => {
        expect(screen.queryByText('Ледяная стрела')).toBeNull();
      });

      const spellCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes('spells'),
      );
      expect(spellCalls.map(([url, init]) => [init?.method, url])).toEqual([
        ['POST', '/api/gm/characters/char-1/spells'],
        ['DELETE', '/api/gm/spells/spell-new'],
      ]);

      await fireEvent.click(
        screen.getByRole('button', { name: '+ Добавить эффект' }),
      );
      await fireEvent.update(
        screen.getByLabelText('Название эффекта'),
        'Проклятие бездны',
      );
      await fireEvent.update(screen.getByLabelText('Тип эффекта'), 'DEBUFF');
      await fireEvent.update(
        screen.getByLabelText('Длительность'),
        'До рассвета',
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Создать эффект' }),
      );

      await screen.findByText('Проклятие бездны');

      await fireEvent.click(
        screen.getByRole('button', { name: '+ Добавить предмет' }),
      );
      await fireEvent.update(
        screen.getByLabelText('Название предмета'),
        'Долг монетами',
      );
      await fireEvent.update(screen.getByLabelText('Количество'), '-3');
      await fireEvent.click(
        screen.getByRole('button', { name: 'Добавить предмет' }),
      );

      await screen.findByText('Долг монетами');
      expect(screen.getByText('×-3')).toBeTruthy();
    });
  });

  describe('3. Мастерские заметки и переключение видимости', () => {
    it('immediately calls PATCH /api/gm/notes/:noteId/visibility when visibility select changes', async () => {
      let note: CharacterNote = {
        id: 'note-1',
        characterId: 'char-1',
        title: 'Секрет гильдии',
        content: 'Работает на тайного информатора.',
        visibility: 'GM_ONLY',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      };
      const character = makeGmCharacter({ notes: [note] });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([character]));
          }
          if (
            url === '/api/gm/notes/note-1/visibility' &&
            method === 'PATCH'
          ) {
            const payload = JSON.parse(String(init?.body)) as {
              visibility: CharacterNote['visibility'];
            };
            note = { ...note, visibility: payload.visibility };
            return Promise.resolve(jsonResponse(note));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmView();
      await screen.findByText('Секрет гильдии');

      const visibilitySelect = screen.getByLabelText(
        'Видимость заметки Секрет гильдии',
      ) as HTMLSelectElement;
      expect(visibilitySelect.value).toBe('GM_ONLY');

      await fireEvent.update(visibilitySelect, 'OWNER_AND_GM');
      await waitFor(() => {
        expect(visibilitySelect.value).toBe('OWNER_AND_GM');
      });

      await fireEvent.update(visibilitySelect, 'ALL');
      await waitFor(() => {
        expect(visibilitySelect.value).toBe('ALL');
      });

      const visCalls = fetchMock.mock.calls.filter(
        ([url, init]) =>
          String(url) === '/api/gm/notes/note-1/visibility' &&
          init?.method === 'PATCH',
      );
      expect(
        visCalls.map(([, init]) => JSON.parse(String(init?.body))),
      ).toEqual([{ visibility: 'OWNER_AND_GM' }, { visibility: 'ALL' }]);
    });
  });

  describe('4. Блокнот игрока в режиме чтения (read-only)', () => {
    it('displays playerNotes without any add, edit, or delete controls inside GmPlayerNotebookReadonly', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse([makeGmCharacter()]));
      vi.stubGlobal('fetch', fetchMock);

      await mountGmView();
      await screen.findByRole('heading', {
        name: 'Блокнот игрока (только чтение)',
      });

      const notebookBlock = screen.getByTestId('gm-player-notebook-readonly');
      const scoped = within(notebookBlock);

      expect(scoped.getByText('Долг трактирщику')).toBeTruthy();
      expect(scoped.getByText('Отдать 15 золотых до рассвета.')).toBeTruthy();
      expect(scoped.queryAllByRole('button')).toHaveLength(0);
      expect(scoped.queryAllByRole('textbox')).toHaveLength(0);
      expect(scoped.queryByText(/Редактировать/i)).toBeNull();
      expect(scoped.queryByText(/Удалить/i)).toBeNull();
    });
  });

  describe('5. Авторизация и SSE', () => {
    it('renders access denied screen when GET /api/gm/characters returns 401', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          jsonResponse(
            { statusCode: 401, message: 'Invalid GM token' },
            401,
          ),
        );
      vi.stubGlobal('fetch', fetchMock);

      await mountGmView('wrong-gm-token');

      await screen.findByRole('heading', {
        name: 'Ссылка недействительна или доступ закрыт мастером',
      });
      expect(MockEventSource.instances).toHaveLength(0);
    });

    it('reloads GET /api/gm/characters on SSE CHARACTER_UPDATED and updates UI', async () => {
      let getCount = 0;
      const initialChar = makeGmCharacter({
        strength: 3,
        playerNotes: [],
      });
      const updatedChar = makeGmCharacter({
        strength: 4,
        playerNotes: [
          {
            id: 'pn-live',
            characterId: 'char-1',
            title: 'Запись игрока в реальном времени',
            content: 'Нашли потайную дверь.',
            createdAt: '2026-01-02T10:00:00.000Z',
            updatedAt: '2026-01-02T10:00:00.000Z',
          },
        ],
      });

      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/gm/characters') {
          getCount += 1;
          return Promise.resolve(
            jsonResponse(getCount === 1 ? [initialChar] : [updatedChar]),
          );
        }
        if (url === '/api/gm/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      const { unmount } = await mountGmView('gm-live-token');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await waitFor(() => {
        expect(MockEventSource.instances).toHaveLength(1);
      });
      const sse = MockEventSource.instances[0];
      expect(sse.url).toBe('/api/events?token=gm-live-token');

      sse.emitMessage({
        type: 'CHARACTER_UPDATED',
        characterId: 'char-1',
      });

      await screen.findByText('Запись игрока в реальном времени');
      expect((screen.getByLabelText('Сила') as HTMLInputElement).value).toBe(
        '4',
      );
      expect(getCount).toBe(2);

      await fireEvent.click(screen.getByRole('tab', { name: 'Квесты' }));
      await screen.findByRole('heading', { name: 'Конструктор квестов' });

      unmount();
      expect(sse.closed).toBe(true);
    });
  });
});
