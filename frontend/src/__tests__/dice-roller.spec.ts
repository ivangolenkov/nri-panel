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
import type { Character, DiceRoll, GmCharacter, SseEvent } from '../types/api';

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

function makeCharacter(): Character {
  return {
    id: 'char-1',
    name: 'Эльвира',
    avatarUrl: null,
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

describe('DiceRollerDrawer & Rolls Store (TASK-16)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('allows player to roll DnD dice (public & private), generate random range numbers, and shows SSE unread badge', async () => {
    let rolls: DiceRoll[] = [];

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/me' && method === 'GET') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party' || url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/rolls' && method === 'GET') {
          return Promise.resolve(jsonResponse(rolls));
        }
        if (url === '/api/rolls' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            kind: 'DICE' | 'RANGE';
            sides?: number;
            count?: number;
            modifier?: number;
            min?: number;
            max?: number;
            isPrivate?: boolean;
            label?: string;
          };

          const created: DiceRoll =
            body.kind === 'DICE'
              ? {
                  id: `roll-${rolls.length + 1}`,
                  rollerRole: 'PLAYER',
                  characterId: 'char-1',
                  rollerName: 'Эльвира',
                  kind: 'DICE',
                  formula: `${(body.count ?? 1) === 1 ? '' : body.count}d${body.sides}${body.modifier ? ` + ${body.modifier}` : ''}`,
                  results: Array.from({ length: body.count ?? 1 }, () => 20),
                  modifier: body.modifier ?? 0,
                  total: 20 * (body.count ?? 1) + (body.modifier ?? 0),
                  isPrivate: Boolean(body.isPrivate),
                  label: body.label ?? '',
                  createdAt: '2026-01-01T12:00:00.000Z',
                }
              : {
                  id: `roll-${rolls.length + 1}`,
                  rollerRole: 'PLAYER',
                  characterId: 'char-1',
                  rollerName: 'Эльвира',
                  kind: 'RANGE',
                  formula: `${body.min}..${body.max}`,
                  results: [42],
                  modifier: 0,
                  total: 42,
                  isPrivate: Boolean(body.isPrivate),
                  label: body.label ?? '',
                  createdAt: '2026-01-01T12:01:00.000Z',
                };

          rolls = [created, ...rolls];
          return Promise.resolve(jsonResponse(created, 201));
        }

        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      });
    vi.stubGlobal('fetch', fetchMock);

    await mountRoute('/c/player-dice-token');
    await screen.findByRole('heading', { name: 'Эльвира' });

    // SSE event while drawer is closed increments unread badge
    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });
    MockEventSource.instances[0].emitMessage({ type: 'ROLLS_UPDATED' });
    expect((await screen.findByTestId('dice-unread-badge')).textContent).toBe(
      '1',
    );

    // Open drawer -> clears badge and loads rolls
    await fireEvent.click(screen.getByTestId('dice-roller-fab'));
    await screen.findByRole('dialog', {
      name: 'Броски дайсов и случайные числа',
    });
    expect(screen.queryByTestId('dice-unread-badge')).toBeNull();

    // Player should not see GM clear button
    expect(
      screen.queryByRole('button', { name: 'Очистить историю' }),
    ).toBeNull();

    // Public d20 roll
    await fireEvent.update(
      screen.getByLabelText('Комментарий (необязательно)'),
      'Атака из лука',
    );
    await fireEvent.click(screen.getByRole('button', { name: 'Бросить d20' }));

    await screen.findByText('Атака из лука');
    expect(screen.getByText('Крит 20')).toBeTruthy();
    expect(screen.getByText('Открытый')).toBeTruthy();

    // Private 2d6 + 3 roll
    await fireEvent.click(screen.getByRole('button', { name: 'd6' }));
    await fireEvent.update(screen.getByLabelText('Кол-во'), '2');
    await fireEvent.update(screen.getByLabelText('Модификатор'), '3');
    await fireEvent.click(
      screen.getByRole('button', { name: /В закрытую/i }),
    );
    await fireEvent.click(
      screen.getByRole('button', { name: 'Бросить 2d6 + 3 (в закрытую)' }),
    );

    await screen.findByText('2d6 + 3');
    expect(screen.getByText('Закрытый · игрок и ГМ')).toBeTruthy();

    // Switch to random number range mode
    await fireEvent.click(
      screen.getByRole('tab', { name: 'Случайное число' }),
    );
    await fireEvent.update(screen.getByLabelText('От'), '50');
    await fireEvent.update(screen.getByLabelText('До'), '10');
    await fireEvent.click(
      screen.getByRole('button', {
        name: 'Сгенерировать (50..10) (в закрытую)',
      }),
    );
    expect(
      screen.getByText('Значение «От» не может быть больше значения «До»'),
    ).toBeTruthy();

    await fireEvent.update(screen.getByLabelText('От'), '1');
    await fireEvent.update(screen.getByLabelText('До'), '100');
    await fireEvent.click(
      screen.getByRole('button', {
        name: 'Сгенерировать (1..100) (в закрытую)',
      }),
    );

    await screen.findByText('1..100');
    expect(screen.getByText('42')).toBeTruthy();
  });

  it('allows GM to roll privately (GM-only) and clear roll history', async () => {
    const gmChar: GmCharacter = {
      ...makeCharacter(),
      accessToken: 'player-tok',
    };
    let rolls: DiceRoll[] = [];

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/gm/characters') {
          return Promise.resolve(jsonResponse([gmChar]));
        }
        if (url === '/api/gm/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/rolls' && method === 'GET') {
          return Promise.resolve(jsonResponse(rolls));
        }
        if (url === '/api/rolls' && method === 'POST') {
          const created: DiceRoll = {
            id: 'gm-roll-1',
            rollerRole: 'GM',
            characterId: null,
            rollerName: 'Гейммастер',
            kind: 'DICE',
            formula: 'd100',
            results: [88],
            modifier: 0,
            total: 88,
            isPrivate: true,
            label: 'Случайная встреча',
            createdAt: '2026-01-01T12:05:00.000Z',
          };
          rolls = [created, ...rolls];
          return Promise.resolve(jsonResponse(created, 201));
        }
        if (url === '/api/rolls' && method === 'DELETE') {
          rolls = [];
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      });
    vi.stubGlobal('fetch', fetchMock);

    await mountRoute('/gm/master-dice-token');
    await screen.findByRole('heading', { name: 'Мастерский дашборд' });

    await fireEvent.click(await screen.findByTestId('dice-roller-fab'));
    await screen.findByRole('dialog', {
      name: 'Броски дайсов и случайные числа',
    });

    await fireEvent.click(
      screen.getByRole('button', { name: /В закрытую.*Только ГМ/i }),
    );
    await fireEvent.click(screen.getByRole('button', { name: 'd100' }));
    await fireEvent.click(
      screen.getByRole('button', { name: 'Бросить d100 (в закрытую)' }),
    );

    await screen.findByText('Закрытый · только ГМ');
    expect(screen.getByText('88')).toBeTruthy();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Очистить историю' }),
    );

    await waitFor(() => {
      expect(screen.queryByText('Закрытый · только ГМ')).toBeNull();
    });
  });
});
