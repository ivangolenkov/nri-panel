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
  GmCharacter,
  GmQuest,
  GmQuestStep,
  QuestStatus,
  SseEvent,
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

function makeCharacter(overrides: Partial<GmCharacter> = {}): GmCharacter {
  return {
    id: 'char-1',
    name: 'Эльвира Следопыт',
    avatarUrl: null,
    accessToken: 'player-token-1',
    level: 3,
    strength: 2,
    agility: 4,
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

function makeQuest(overrides: Partial<GmQuest> = {}): GmQuest {
  return {
    id: 'quest-1',
    title: 'Тайна заброшенной башни',
    description: 'Выяснить, кто зажигает сигнальный огонь на вершине.',
    status: 'ACTIVE',
    isGlobal: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    characterIds: ['char-1'],
    steps: [],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function mountGmQuestsTab(token = 'gm-secret-token') {
  const pinia = createPinia();
  const router = createAppRouter(createMemoryHistory());

  await router.push(`/gm/${token}`);
  await router.isReady();

  const view = render(App, {
    global: {
      plugins: [pinia, router],
    },
  });

  await screen.findByRole('tab', { name: 'Квесты' });
  await fireEvent.click(screen.getByRole('tab', { name: 'Квесты' }));
  await screen.findByRole('heading', { name: 'Конструктор квестов' });

  return { ...view, pinia, router };
}

describe('GM quests constructor (TASK-11)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('1. Создание квеста и управление назначениями', () => {
    it('creates a quest via POST /api/gm/quests, filters quests, and deletes with confirmation', async () => {
      const char1 = makeCharacter({ id: 'char-1', name: 'Эльвира Следопыт' });
      const quests: GmQuest[] = [
        makeQuest({
          id: 'quest-done',
          title: 'Спасение каравана',
          status: 'COMPLETED',
          isGlobal: true,
          characterIds: [],
        }),
      ];

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([char1]));
          }
          if (url === '/api/gm/quests' && method === 'GET') {
            return Promise.resolve(jsonResponse(quests));
          }
          if (url === '/api/gm/quests' && method === 'POST') {
            const payload = JSON.parse(String(init?.body)) as {
              title: string;
              description?: string;
              isGlobal?: boolean;
            };
            const created = makeQuest({
              id: 'quest-new',
              title: payload.title,
              description: payload.description ?? '',
              isGlobal: payload.isGlobal ?? false,
              characterIds: [],
            });
            quests.unshift(created);
            return Promise.resolve(jsonResponse(created, 201));
          }
          if (url === '/api/gm/quests/quest-new' && method === 'DELETE') {
            const idx = quests.findIndex((q) => q.id === 'quest-new');
            if (idx !== -1) {
              quests.splice(idx, 1);
            }
            return Promise.resolve(new Response(null, { status: 204 }));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmQuestsTab();
      await screen.findByRole('heading', { name: 'Спасение каравана' });

      await fireEvent.click(
        screen.getByRole('button', { name: '+ Новый квест' }),
      );
      await fireEvent.update(
        screen.getByLabelText('Название нового квеста'),
        'Охота на грифона',
      );
      await fireEvent.update(
        screen.getByLabelText('Описание нового квеста'),
        'Найти гнездо на северном хребте.',
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Создать квест' }),
      );

      await screen.findByRole('heading', { name: 'Охота на грифона' });
      await waitFor(() => {
        expect(screen.queryByLabelText('Название нового квеста')).toBeNull();
      });

      const postCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/gm/quests' && init?.method === 'POST',
      );
      expect(postCall).toBeTruthy();
      expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({
        title: 'Охота на грифона',
        description: 'Найти гнездо на северном хребте.',
        isGlobal: false,
      });

      const filterGroup = screen.getByRole('group', {
        name: 'Фильтр квестов по статусу',
      });
      const completedFilterBtn = within(filterGroup).getByRole('button', {
        name: /Выполненные/,
      });
      await fireEvent.click(completedFilterBtn);
      expect(completedFilterBtn.getAttribute('aria-pressed')).toBe('true');
      await waitFor(() => {
        expect(
          screen.queryByRole('heading', { name: 'Охота на грифона' }),
        ).toBeNull();
      });
      expect(
        screen.getByRole('heading', { name: 'Спасение каравана' }),
      ).toBeTruthy();

      await fireEvent.click(
        within(filterGroup).getByRole('button', { name: /Активные/ }),
      );
      await screen.findByRole('heading', { name: 'Охота на грифона' });
      await waitFor(() => {
        expect(screen.queryByLabelText('Название нового квеста')).toBeNull();
      });

      await fireEvent.click(
        screen.getByRole('button', { name: 'Удалить квест' }),
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Подтвердить удаление' }),
      );

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: 'Охота на грифона' })).toBeNull();
      });
    });

    it('toggles isGlobal and character assignment checkboxes sending correct PATCH /api/gm/quests/:id payloads', async () => {
      const char1 = makeCharacter({ id: 'char-1', name: 'Эльвира Следопыт' });
      const char2 = makeCharacter({ id: 'char-2', name: 'Торин Дубощит', level: 4 });
      let quest = makeQuest({
        id: 'quest-assign',
        title: 'Секретный контракт',
        isGlobal: true,
        characterIds: [],
      });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([char1, char2]));
          }
          if (url === '/api/gm/quests' && method === 'GET') {
            return Promise.resolve(jsonResponse([quest]));
          }
          if (url === '/api/gm/quests/quest-assign' && method === 'PATCH') {
            const payload = JSON.parse(String(init?.body)) as Partial<GmQuest>;
            quest = {
              ...quest,
              ...payload,
            };
            return Promise.resolve(jsonResponse(quest));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmQuestsTab();
      await screen.findByRole('heading', { name: 'Секретный контракт' });

      const globalCheckbox = screen.getByLabelText(
        'Общий квест (виден всей партии)',
      ) as HTMLInputElement;
      expect(globalCheckbox.checked).toBe(true);
      expect(
        screen.queryByRole('group', { name: 'Назначенные персонажи' }),
      ).toBeNull();

      await fireEvent.click(globalCheckbox);

      const assignGroup = await screen.findByRole('group', {
        name: 'Назначенные персонажи',
      });
      const elviraCheckbox = within(assignGroup).getByRole('checkbox', {
        name: /Эльвира Следопыт/,
      }) as HTMLInputElement;
      const torinCheckbox = within(assignGroup).getByRole('checkbox', {
        name: /Торин Дубощит/,
      }) as HTMLInputElement;

      expect(elviraCheckbox.checked).toBe(false);
      expect(torinCheckbox.checked).toBe(false);

      await fireEvent.click(elviraCheckbox);
      await waitFor(() => {
        expect(elviraCheckbox.checked).toBe(true);
      });

      await fireEvent.click(torinCheckbox);
      await waitFor(() => {
        expect(torinCheckbox.checked).toBe(true);
      });

      await fireEvent.click(elviraCheckbox);
      await waitFor(() => {
        expect(elviraCheckbox.checked).toBe(false);
      });

      await fireEvent.click(globalCheckbox);
      await waitFor(() => {
        expect(
          screen.queryByRole('group', { name: 'Назначенные персонажи' }),
        ).toBeNull();
      });

      const patchPayloads = fetchMock.mock.calls
        .filter(
          ([url, init]) =>
            String(url) === '/api/gm/quests/quest-assign' &&
            init?.method === 'PATCH',
        )
        .map(([, init]) => JSON.parse(String(init?.body)));

      expect(patchPayloads).toEqual([
        { isGlobal: false, characterIds: [] },
        { isGlobal: false, characterIds: ['char-1'] },
        { isGlobal: false, characterIds: ['char-1', 'char-2'] },
        { isGlobal: false, characterIds: ['char-2'] },
        { isGlobal: true },
      ]);
    });
  });

  describe('2. Работа с шагами квеста', () => {
    it('adds a step, toggles isHidden with dashed border & badge, updates step status independently from quest status, and refreshes on SSE QUESTS_UPDATED', async () => {
      let questsFetchCount = 0;
      let quest = makeQuest({
        id: 'quest-steps',
        title: 'Спуск в катакомбы',
        status: 'ACTIVE',
        steps: [
          {
            id: 'step-1',
            questId: 'quest-steps',
            sortOrder: 0,
            title: 'Найти вход в склеп',
            status: 'COMPLETED',
            isHidden: false,
          },
        ],
      });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([makeCharacter()]));
          }
          if (url === '/api/gm/quests' && method === 'GET') {
            questsFetchCount += 1;
            if (questsFetchCount >= 2) {
              quest = {
                ...quest,
                title: 'Спуск в катакомбы (обновлено по SSE)',
              };
            }
            return Promise.resolve(jsonResponse([quest]));
          }
          if (
            url === '/api/gm/quests/quest-steps/steps' &&
            method === 'POST'
          ) {
            const payload = JSON.parse(String(init?.body)) as {
              title: string;
              isHidden?: boolean;
            };
            const created: GmQuestStep = {
              id: 'step-2',
              questId: 'quest-steps',
              sortOrder: quest.steps.length,
              title: payload.title,
              status: 'ACTIVE',
              isHidden: payload.isHidden ?? false,
            };
            quest = {
              ...quest,
              steps: [...quest.steps, created],
            };
            return Promise.resolve(jsonResponse(created, 201));
          }
          if (url === '/api/gm/steps/step-2' && method === 'PATCH') {
            const payload = JSON.parse(String(init?.body)) as {
              title?: string;
              status?: QuestStatus;
              isHidden?: boolean;
            };
            let updatedStep!: GmQuestStep;
            quest = {
              ...quest,
              steps: quest.steps.map((step) => {
                if (step.id !== 'step-2') {
                  return step;
                }
                updatedStep = { ...step, ...payload };
                return updatedStep;
              }),
            };
            return Promise.resolve(jsonResponse(updatedStep));
          }
          if (url === '/api/gm/quests/quest-steps' && method === 'PATCH') {
            const payload = JSON.parse(String(init?.body)) as Partial<GmQuest>;
            quest = {
              ...quest,
              ...payload,
            };
            return Promise.resolve(jsonResponse(quest));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmQuestsTab();
      await screen.findByText('Найти вход в склеп');

      await fireEvent.update(
        screen.getByLabelText('Название нового шага'),
        'Победить стража алтаря',
      );
      await fireEvent.click(screen.getByLabelText('Добавить скрытым'));
      await fireEvent.click(
        screen.getByRole('button', { name: 'Добавить шаг' }),
      );

      await screen.findByText('Победить стража алтаря');

      const step2Item = screen
        .getByText('Победить стража алтаря')
        .closest('li') as HTMLLIElement;
      expect(step2Item.getAttribute('data-step-hidden')).toBe('true');
      expect(step2Item.className).toContain('border-dashed');
      expect(within(step2Item).getByText('Скрыт от игроков')).toBeTruthy();

      const hiddenCheckbox = within(step2Item).getByLabelText(
        'Скрыт от игроков: Победить стража алтаря',
      ) as HTMLInputElement;
      expect(hiddenCheckbox.checked).toBe(true);

      await fireEvent.click(hiddenCheckbox);
      await waitFor(() => {
        expect(step2Item.getAttribute('data-step-hidden')).toBe('false');
      });
      expect(step2Item.className).not.toContain('border-dashed');
      expect(within(step2Item).queryByText('Скрыт от игроков')).toBeNull();

      await fireEvent.click(hiddenCheckbox);
      await waitFor(() => {
        expect(step2Item.getAttribute('data-step-hidden')).toBe('true');
      });

      const step2StatusSelect = within(step2Item).getByLabelText(
        'Статус шага Победить стража алтаря',
      ) as HTMLSelectElement;
      await fireEvent.update(step2StatusSelect, 'FAILED');
      await waitFor(() => {
        expect(step2StatusSelect.value).toBe('FAILED');
      });

      const questStatusSelect = screen.getByLabelText(
        'Статус квеста',
      ) as HTMLSelectElement;
      await fireEvent.update(questStatusSelect, 'COMPLETED');
      await waitFor(() => {
        expect(questStatusSelect.value).toBe('COMPLETED');
      });

      const step1Item = screen
        .getByText('Найти вход в склеп')
        .closest('li') as HTMLLIElement;
      const step1StatusSelect = within(step1Item).getByLabelText(
        'Статус шага Найти вход в склеп',
      ) as HTMLSelectElement;
      expect(step1StatusSelect.value).toBe('COMPLETED');
      expect(step2StatusSelect.value).toBe('FAILED');

      const postStepCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/gm/quests/quest-steps/steps' &&
          init?.method === 'POST',
      );
      expect(JSON.parse(String(postStepCall?.[1]?.body))).toEqual({
        title: 'Победить стража алтаря',
        isHidden: true,
      });

      const step2Patches = fetchMock.mock.calls
        .filter(
          ([url, init]) =>
            String(url) === '/api/gm/steps/step-2' && init?.method === 'PATCH',
        )
        .map(([, init]) => JSON.parse(String(init?.body)));
      expect(step2Patches).toEqual([
        { isHidden: false },
        { isHidden: true },
        { status: 'FAILED' },
      ]);

      await waitFor(() => {
        expect(MockEventSource.instances).toHaveLength(1);
      });
      MockEventSource.instances[0].emitMessage({ type: 'QUESTS_UPDATED' });
      await screen.findByRole('heading', {
        name: 'Спуск в катакомбы (обновлено по SSE)',
      });
    });

    it('edits quest title/description, edits step title, and deletes step', async () => {
      let quest = makeQuest({
        id: 'quest-edit',
        title: 'Старый заголовок',
        description: 'Старое описание',
        steps: [
          {
            id: 'step-edit',
            questId: 'quest-edit',
            sortOrder: 0,
            title: 'Обыскать архив',
            status: 'ACTIVE',
            isHidden: false,
          },
        ],
      });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([]));
          }
          if (url === '/api/gm/quests' && method === 'GET') {
            return Promise.resolve(jsonResponse([quest]));
          }
          if (url === '/api/gm/quests/quest-edit' && method === 'PATCH') {
            const payload = JSON.parse(String(init?.body)) as Partial<GmQuest>;
            quest = { ...quest, ...payload };
            return Promise.resolve(jsonResponse(quest));
          }
          if (url === '/api/gm/steps/step-edit' && method === 'PATCH') {
            const payload = JSON.parse(
              String(init?.body),
            ) as Partial<GmQuestStep>;
            let updated!: GmQuestStep;
            quest = {
              ...quest,
              steps: quest.steps.map((step) => {
                if (step.id !== 'step-edit') {
                  return step;
                }
                updated = { ...step, ...payload };
                return updated;
              }),
            };
            return Promise.resolve(jsonResponse(updated));
          }
          if (url === '/api/gm/steps/step-edit' && method === 'DELETE') {
            quest = { ...quest, steps: [] };
            return Promise.resolve(new Response(null, { status: 204 }));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmQuestsTab();
      await screen.findByRole('heading', { name: 'Старый заголовок' });

      await fireEvent.update(
        screen.getByLabelText('Заголовок квеста'),
        'Новый заголовок',
      );
      await fireEvent.update(
        screen.getByLabelText('Описание квеста'),
        'Обновлённое описание',
      );
      await fireEvent.click(
        screen.getByRole('button', { name: 'Сохранить квест' }),
      );

      await screen.findByRole('heading', { name: 'Новый заголовок' });
      await screen.findByText('Изменения сохранены');

      await fireEvent.click(
        screen.getByRole('button', { name: 'Редактировать шаг Обыскать архив' }),
      );
      await fireEvent.update(
        screen.getByLabelText('Название шага'),
        'Обыскать тайник в архиве',
      );
      await fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

      await screen.findByText('Обыскать тайник в архиве');

      await fireEvent.click(
        screen.getByRole('button', {
          name: 'Удалить шаг Обыскать тайник в архиве',
        }),
      );

      await waitFor(() => {
        expect(screen.queryByText('Обыскать тайник в архиве')).toBeNull();
      });
    });
  });

  describe('3. Изменение порядка шагов (reorder)', () => {
    it('disables up on first step and down on last step, and calls PATCH /api/gm/quests/:id/steps/reorder with swapped stepIds', async () => {
      let steps: GmQuestStep[] = [
        {
          id: 'step-a',
          questId: 'quest-reorder',
          sortOrder: 0,
          title: 'Шаг первый',
          status: 'ACTIVE',
          isHidden: false,
        },
        {
          id: 'step-b',
          questId: 'quest-reorder',
          sortOrder: 1,
          title: 'Шаг второй',
          status: 'ACTIVE',
          isHidden: false,
        },
        {
          id: 'step-c',
          questId: 'quest-reorder',
          sortOrder: 2,
          title: 'Шаг третий',
          status: 'ACTIVE',
          isHidden: true,
        },
      ];
      const quest = makeQuest({
        id: 'quest-reorder',
        title: 'Цепочка событий',
        steps,
      });

      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation((input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';

          if (url === '/api/gm/characters' && method === 'GET') {
            return Promise.resolve(jsonResponse([]));
          }
          if (url === '/api/gm/quests' && method === 'GET') {
            return Promise.resolve(jsonResponse([quest]));
          }
          if (
            url === '/api/gm/quests/quest-reorder/steps/reorder' &&
            method === 'PATCH'
          ) {
            const payload = JSON.parse(String(init?.body)) as {
              stepIds: string[];
            };
            const byId = new Map(steps.map((step) => [step.id, step]));
            steps = payload.stepIds.map((id, index) => ({
              ...byId.get(id)!,
              sortOrder: index,
            }));
            return Promise.resolve(jsonResponse(steps));
          }
          return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
        });
      vi.stubGlobal('fetch', fetchMock);

      await mountGmQuestsTab();
      await screen.findByText('Шаг первый');

      const moveFirstUp = screen.getByRole('button', {
        name: 'Переместить шаг Шаг первый вверх',
      }) as HTMLButtonElement;
      const moveFirstDown = screen.getByRole('button', {
        name: 'Переместить шаг Шаг первый вниз',
      }) as HTMLButtonElement;
      const moveLastDown = screen.getByRole('button', {
        name: 'Переместить шаг Шаг третий вниз',
      }) as HTMLButtonElement;

      expect(moveFirstUp.disabled).toBe(true);
      expect(moveFirstDown.disabled).toBe(false);
      expect(moveLastDown.disabled).toBe(true);

      await fireEvent.click(moveFirstDown);

      await waitFor(() => {
        const items = screen
          .getByRole('region', { name: 'Шаги квеста' })
          .querySelectorAll('li[data-step-id]');
        expect(
          Array.from(items).map((el) => el.getAttribute('data-step-id')),
        ).toEqual(['step-b', 'step-a', 'step-c']);
      });

      const moveThirdUp = screen.getByRole('button', {
        name: 'Переместить шаг Шаг третий вверх',
      }) as HTMLButtonElement;
      await fireEvent.click(moveThirdUp);

      await waitFor(() => {
        const items = screen
          .getByRole('region', { name: 'Шаги квеста' })
          .querySelectorAll('li[data-step-id]');
        expect(
          Array.from(items).map((el) => el.getAttribute('data-step-id')),
        ).toEqual(['step-b', 'step-c', 'step-a']);
      });

      const reorderPayloads = fetchMock.mock.calls
        .filter(
          ([url, init]) =>
            String(url) === '/api/gm/quests/quest-reorder/steps/reorder' &&
            init?.method === 'PATCH',
        )
        .map(([, init]) => JSON.parse(String(init?.body)));

      expect(reorderPayloads).toEqual([
        { stepIds: ['step-b', 'step-a', 'step-c'] },
        { stepIds: ['step-b', 'step-c', 'step-a'] },
      ]);
    });
  });
});
