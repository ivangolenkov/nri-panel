import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/vue';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router';
import type {
  Character,
  PartyMember,
  PlayerQuest,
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

function makeCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'char-1',
    name: 'Эльвира Следопыт',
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

function makePartyMembers(): PartyMember[] {
  return [
    {
      id: 'char-2',
      name: 'Бран Каменный Щит',
      avatarUrl: '/uploads/bran.webp',
      level: 5,
      statusEffects: [
        {
          id: 'eff-p1',
          characterId: 'char-2',
          name: 'Каменная кожа',
          description: '+3 к броне на время боя',
          kind: 'BUFF',
          duration: '4 раунда',
        },
        {
          id: 'eff-p2',
          characterId: 'char-2',
          name: 'Усталость',
          description: '-1 к ловкости',
          kind: 'DEBUFF',
          duration: null,
        },
      ],
      notes: [
        {
          id: 'pn-all',
          characterId: 'char-2',
          title: 'Боевой клич',
          content: 'Всегда бросается в гущу сражения.',
          visibility: 'ALL',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'pn-others',
          characterId: 'char-2',
          title: 'Проклятый медальон',
          content: 'Вы замечаете, что амулет светится во тьме.',
          visibility: 'OTHERS_AND_GM',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
    {
      id: 'char-3',
      name: 'Лира',
      avatarUrl: null,
      level: 2,
      statusEffects: [],
      notes: [],
    },
  ];
}

function makeQuests(): PlayerQuest[] {
  return [
    {
      id: 'q-active-1',
      title: 'Тайна старой башни',
      description: 'Исследовать заброшенную обсерваторию на холме.',
      status: 'ACTIVE',
      isGlobal: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      steps: [
        {
          id: 'step-1',
          questId: 'q-active-1',
          sortOrder: 0,
          title: 'Найти ключ у смотрителя',
          status: 'COMPLETED',
        },
        {
          id: 'step-2',
          questId: 'q-active-1',
          sortOrder: 1,
          title: 'Договориться со стражей',
          status: 'FAILED',
        },
        {
          id: 'step-3',
          questId: 'q-active-1',
          sortOrder: 2,
          title: 'Подняться на верхний ярус',
          status: 'ACTIVE',
        },
      ],
    },
    {
      id: 'q-active-empty',
      title: 'Шёпот из катакомб',
      description: 'Разобраться, что тревожит жителей квартала.',
      status: 'ACTIVE',
      isGlobal: false,
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      steps: [],
    },
    {
      id: 'q-completed-1',
      title: 'Спасение каравана',
      description: 'Сопроводить торговцев через перевал.',
      status: 'COMPLETED',
      isGlobal: false,
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
      steps: [
        {
          id: 'step-c1',
          questId: 'q-completed-1',
          sortOrder: 0,
          title: 'Отбить засаду гоблинов',
          status: 'COMPLETED',
        },
        {
          id: 'step-c2',
          questId: 'q-completed-1',
          sortOrder: 1,
          title: 'Сохранить все повозки',
          status: 'FAILED',
        },
      ],
    },
    {
      id: 'q-failed-1',
      title: 'Поручение гильдии',
      description: 'Выкупить свиток до рассвета.',
      status: 'FAILED',
      isGlobal: false,
      createdAt: '2026-01-04T00:00:00.000Z',
      updatedAt: '2026-01-04T00:00:00.000Z',
      steps: [
        {
          id: 'step-f1',
          questId: 'q-failed-1',
          sortOrder: 0,
          title: 'Успеть на аукцион',
          status: 'FAILED',
        },
      ],
    },
  ];
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function mountPlayerView(token = 'player-token') {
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

describe('Player Party & Quests tabs (TASK-09)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('1. Вкладка «Партия»', () => {
    it('renders party member cards with avatar/initials, level, expandable status effects, and note visibility badges', async () => {
      const party = makePartyMembers();
      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party') {
          return Promise.resolve(jsonResponse(party));
        }
        if (url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-party');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await fireEvent.click(screen.getByRole('tab', { name: 'Партия' }));

      await screen.findByRole('heading', { name: 'Бран Каменный Щит' });
      expect(screen.getByText('Уровень 5')).toBeTruthy();

      const avatar = screen.getByAltText('Бран Каменный Щит') as HTMLImageElement;
      expect(avatar.getAttribute('src')).toBe('/uploads/bran.webp');

      expect(screen.getByRole('heading', { name: 'Лира' })).toBeTruthy();
      expect(screen.getByText('Уровень 2')).toBeTruthy();
      expect(screen.getByText('ЛИ')).toBeTruthy();

      expect(screen.getByText('Боевой клич')).toBeTruthy();
      expect(screen.getByText('Видно всем')).toBeTruthy();
      expect(screen.getByText('Проклятый медальон')).toBeTruthy();
      expect(screen.getByText('Скрыто от владельца')).toBeTruthy();

      expect(screen.queryByText('+3 к броне на время боя')).toBeNull();
      await fireEvent.click(
        screen.getByRole('button', { name: /Каменная кожа/i }),
      );
      expect(screen.getByText('+3 к броне на время боя')).toBeTruthy();
      expect(screen.getByText(/Длительность: 4 раунда/)).toBeTruthy();
    });

    it('renders empty state when there are no other characters in the party', async () => {
      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party' || url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-empty-party');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await fireEvent.click(screen.getByRole('tab', { name: 'Партия' }));

      await screen.findByText('В партии пока нет других персонажей');
    });
  });

  describe('2. Вкладка «Квесты» и фильтры', () => {
    it('shows ACTIVE quests by default, filters COMPLETED/FAILED with step statuses, and renders quests with empty steps', async () => {
      const quests = makeQuests();
      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party') {
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/quests') {
          return Promise.resolve(jsonResponse(quests));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-quests');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await fireEvent.click(screen.getByRole('tab', { name: 'Квесты' }));

      const activeBtn = screen.getByRole('button', { name: /Активные/i });
      const completedBtn = screen.getByRole('button', { name: /Выполненные/i });
      const failedBtn = screen.getByRole('button', { name: /Проваленные/i });

      expect(activeBtn.getAttribute('aria-pressed')).toBe('true');
      expect(activeBtn.textContent).toContain('2');
      expect(completedBtn.textContent).toContain('1');
      expect(failedBtn.textContent).toContain('1');

      expect(screen.getByText('Тайна старой башни')).toBeTruthy();
      expect(
        screen.getByText('Исследовать заброшенную обсерваторию на холме.'),
      ).toBeTruthy();
      expect(screen.getByText('Шёпот из катакомб')).toBeTruthy();
      expect(
        screen.getByText('Разобраться, что тревожит жителей квартала.'),
      ).toBeTruthy();

      expect(screen.queryByText('Спасение каравана')).toBeNull();
      expect(screen.queryByText('Поручение гильдии')).toBeNull();

      const step1 = screen
        .getByText('Найти ключ у смотрителя')
        .closest('[data-step-status]');
      const step2 = screen
        .getByText('Договориться со стражей')
        .closest('[data-step-status]');
      const step3 = screen
        .getByText('Подняться на верхний ярус')
        .closest('[data-step-status]');

      expect(step1?.getAttribute('data-step-status')).toBe('COMPLETED');
      expect(step2?.getAttribute('data-step-status')).toBe('FAILED');
      expect(step3?.getAttribute('data-step-status')).toBe('ACTIVE');

      await fireEvent.click(completedBtn);
      expect(completedBtn.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByText('Спасение каравана')).toBeTruthy();
      expect(screen.getByText('Отбить засаду гоблинов')).toBeTruthy();
      expect(screen.getByText('Сохранить все повозки')).toBeTruthy();
      expect(screen.queryByText('Тайна старой башни')).toBeNull();

      await fireEvent.click(failedBtn);
      expect(failedBtn.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByText('Поручение гильдии')).toBeTruthy();
      expect(screen.getByText('Успеть на аукцион')).toBeTruthy();
      expect(screen.queryByText('Спасение каравана')).toBeNull();
    });

    it('renders empty filter state when no active quests exist', async () => {
      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party' || url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-no-quests');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });

      await fireEvent.click(screen.getByRole('tab', { name: 'Квесты' }));

      await screen.findByText('Нет активных квестов');
    });
  });

  describe('3. Обновление по SSE', () => {
    it('reloads GET /api/party on CHARACTER_UPDATED for another character and updates party card', async () => {
      let partyCallCount = 0;
      const initialParty: PartyMember[] = [
        {
          id: 'char-2',
          name: 'Бран',
          avatarUrl: null,
          level: 4,
          statusEffects: [],
          notes: [],
        },
      ];
      const updatedParty: PartyMember[] = [
        {
          id: 'char-2',
          name: 'Бран',
          avatarUrl: null,
          level: 5,
          statusEffects: [],
          notes: [
            {
              id: 'pn-new',
              characterId: 'char-2',
              title: 'Новое ранение',
              content: 'Хромает на левую ногу.',
              visibility: 'ALL',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        },
      ];

      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party') {
          partyCallCount += 1;
          return Promise.resolve(
            jsonResponse(partyCallCount === 1 ? initialParty : updatedParty),
          );
        }
        if (url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-sse-party');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });
      await fireEvent.click(screen.getByRole('tab', { name: 'Партия' }));

      await screen.findByText('Уровень 4');

      await waitFor(() => {
        expect(MockEventSource.instances).toHaveLength(1);
      });
      const sse = MockEventSource.instances[0];

      sse.emitMessage({
        type: 'CHARACTER_UPDATED',
        characterId: 'char-2',
      });

      await screen.findByText('Уровень 5');
      expect(screen.getByText('Новое ранение')).toBeTruthy();
      expect(partyCallCount).toBe(2);
    });

    it('reloads GET /api/quests on QUESTS_UPDATED and updates quest journal', async () => {
      let questsCallCount = 0;
      const initialQuests: PlayerQuest[] = [
        {
          id: 'q-1',
          title: 'Старый контракт',
          description: 'Доставить посылку.',
          status: 'ACTIVE',
          isGlobal: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          steps: [],
        },
      ];
      const updatedQuests: PlayerQuest[] = [
        ...initialQuests,
        {
          id: 'q-2',
          title: 'Охота на грифона',
          description: 'Выследить чудовище в горах.',
          status: 'ACTIVE',
          isGlobal: true,
          createdAt: '2026-01-02T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
          steps: [
            {
              id: 's-new',
              questId: 'q-2',
              sortOrder: 0,
              title: 'Осмотреть гнездо',
              status: 'ACTIVE',
            },
          ],
        },
      ];

      const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
        const url = String(input);
        if (url === '/api/me') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party') {
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/quests') {
          questsCallCount += 1;
          return Promise.resolve(
            jsonResponse(questsCallCount === 1 ? initialQuests : updatedQuests),
          );
        }
        return Promise.reject(new Error(`Unexpected url: ${url}`));
      });
      vi.stubGlobal('fetch', fetchMock);

      await mountPlayerView('tok-sse-quests');
      await screen.findByRole('heading', { name: 'Эльвира Следопыт' });
      await fireEvent.click(screen.getByRole('tab', { name: 'Квесты' }));

      await screen.findByText('Старый контракт');
      expect(screen.queryByText('Охота на грифона')).toBeNull();

      await waitFor(() => {
        expect(MockEventSource.instances).toHaveLength(1);
      });
      const sse = MockEventSource.instances[0];

      sse.emitMessage({ type: 'QUESTS_UPDATED' });

      await screen.findByText('Охота на грифона');
      expect(screen.getByText('Осмотреть гнездо')).toBeTruthy();
      await waitFor(() => {
        expect(questsCallCount).toBe(2);
      });
    });
  });
});
