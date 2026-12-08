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
  InventoryItem,
  Skill,
  Spell,
  StatusEffect,
} from '../types/api';

class MockEventSource {
  readonly url: string;
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent<string>) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;

  constructor(url: string | URL) {
    this.url = String(url);
  }

  close(): void {}
}

function makeCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'char-1',
    name: 'Эльвира',
    avatarUrl: null,
    level: 2,
    strength: 3,
    agility: 1,
    magic: 4,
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

describe('Circular 3-sector StatsWheel & Player Self-Editing UI', () => {
  beforeEach(() => {
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders 3 colored sectors in StatsWheel (strength=red, magic=blue, agility=green) on player sheet and GM editor', async () => {
    const gmChar: GmCharacter = {
      ...makeCharacter({ strength: 5, magic: -1, agility: 2 }),
      accessToken: 'player-tok',
    };

    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const url = String(input);
      if (url === '/api/me') {
        return Promise.resolve(
          jsonResponse(makeCharacter({ strength: 5, magic: -1, agility: 2 })),
        );
      }
      if (url === '/api/gm/characters') {
        return Promise.resolve(jsonResponse([gmChar]));
      }
      if (
        url === '/api/party' ||
        url === '/api/quests' ||
        url === '/api/gm/quests'
      ) {
        return Promise.resolve(jsonResponse([]));
      }
      return Promise.reject(new Error(`Unexpected url: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = await mountRoute('/c/player-tok');
    await screen.findByRole('heading', { name: 'Эльвира' });

    const wheel = screen.getByTestId('stats-wheel');
    expect(wheel).toBeTruthy();

    const strengthSector = container.querySelector(
      '[data-stat-sector="strength"]',
    );
    const magicSector = container.querySelector('[data-stat-sector="magic"]');
    const agilitySector = container.querySelector(
      '[data-stat-sector="agility"]',
    );

    expect(strengthSector?.getAttribute('data-sector-color')).toBe('red');
    expect(magicSector?.getAttribute('data-sector-color')).toBe('blue');
    expect(agilitySector?.getAttribute('data-sector-color')).toBe('green');

    expect(
      container.querySelector('[data-stat-overlay="strength"]')?.textContent,
    ).toContain('5');
    expect(
      container.querySelector('[data-stat-overlay="magic"]')?.textContent,
    ).toContain('-1');
    expect(
      container.querySelector('[data-stat-overlay="agility"]')?.textContent,
    ).toContain('2');

    cleanup();

    const gmView = await mountRoute('/gm/master-tok');
    await screen.findByRole('heading', { name: 'Мастерский дашборд' });
    expect(await screen.findByTestId('stats-wheel')).toBeTruthy();
    expect(
      gmView.container
        .querySelector('[data-stat-sector="strength"]')
        ?.getAttribute('data-sector-color'),
    ).toBe('red');
    expect(
      gmView.container
        .querySelector('[data-stat-sector="magic"]')
        ?.getAttribute('data-sector-color'),
    ).toBe('blue');
    expect(
      gmView.container
        .querySelector('[data-stat-sector="agility"]')
        ?.getAttribute('data-sector-color'),
    ).toBe('green');
  });

  it('allows player to level up, edit character parameters, upload avatar, and CRUD effects, skills, spells, and inventory', async () => {
    let state = makeCharacter();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/me' && method === 'GET') {
          return Promise.resolve(jsonResponse(state));
        }
        if (url === '/api/party' || url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }

        if (url === '/api/me/level-up' && method === 'POST') {
          state = {
            ...state,
            level: state.level + 1,
            unspentStatPoints: state.unspentStatPoints + 1,
          };
          return Promise.resolve(jsonResponse(state));
        }

        if (url === '/api/me' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body)) as Partial<Character>;
          state = { ...state, ...body };
          return Promise.resolve(jsonResponse(state));
        }

        if (url === '/api/me/avatar' && method === 'POST') {
          state = { ...state, avatarUrl: '/uploads/new-avatar.webp' };
          return Promise.resolve(jsonResponse(state));
        }

        if (url === '/api/me/effects' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            name: string;
            kind: StatusEffect['kind'];
            duration?: string | null;
            description?: string;
          };
          const created: StatusEffect = {
            id: 'eff-new',
            characterId: state.id,
            name: body.name,
            kind: body.kind,
            duration: body.duration ?? null,
            description: body.description ?? '',
          };
          state = { ...state, statusEffects: [...state.statusEffects, created] };
          return Promise.resolve(jsonResponse(created, 201));
        }

        if (url === '/api/me/effects/eff-new' && method === 'DELETE') {
          state = {
            ...state,
            statusEffects: state.statusEffects.filter((e) => e.id !== 'eff-new'),
          };
          return Promise.resolve(new Response(null, { status: 204 }));
        }

        if (url === '/api/me/skills' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            name: string;
            level?: number;
            description?: string;
          };
          const created: Skill = {
            id: 'skill-new',
            characterId: state.id,
            name: body.name,
            level: body.level ?? 0,
            description: body.description ?? '',
          };
          state = { ...state, skills: [...state.skills, created] };
          return Promise.resolve(jsonResponse(created, 201));
        }

        if (url === '/api/me/skills/skill-new' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body)) as Partial<Skill>;
          const updated = {
            ...state.skills.find((s) => s.id === 'skill-new')!,
            ...body,
          };
          state = {
            ...state,
            skills: state.skills.map((s) =>
              s.id === 'skill-new' ? updated : s,
            ),
          };
          return Promise.resolve(jsonResponse(updated));
        }

        if (url === '/api/me/spells' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            name: string;
            description?: string;
          };
          const created: Spell = {
            id: 'spell-new',
            characterId: state.id,
            name: body.name,
            description: body.description ?? '',
          };
          state = { ...state, spells: [...state.spells, created] };
          return Promise.resolve(jsonResponse(created, 201));
        }

        if (url === '/api/me/inventory' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            name: string;
            quantity?: number;
            description?: string;
          };
          const created: InventoryItem = {
            id: 'item-new',
            characterId: state.id,
            name: body.name,
            quantity: body.quantity ?? 1,
            description: body.description ?? '',
          };
          state = { ...state, inventory: [...state.inventory, created] };
          return Promise.resolve(jsonResponse(created, 201));
        }

        if (url === '/api/me/inventory/item-new' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body)) as Partial<InventoryItem>;
          const updated = {
            ...state.inventory.find((i) => i.id === 'item-new')!,
            ...body,
          };
          state = {
            ...state,
            inventory: state.inventory.map((i) =>
              i.id === 'item-new' ? updated : i,
            ),
          };
          return Promise.resolve(jsonResponse(updated));
        }

        if (url === '/api/me/inventory/item-new' && method === 'DELETE') {
          state = {
            ...state,
            inventory: state.inventory.filter((i) => i.id !== 'item-new'),
          };
          return Promise.resolve(new Response(null, { status: 204 }));
        }

        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      });
    vi.stubGlobal('fetch', fetchMock);

    await mountRoute('/c/player-edit-token');
    await screen.findByRole('heading', { name: 'Эльвира' });

    // 1. Level up
    await fireEvent.click(screen.getByRole('button', { name: '+1 уровень' }));
    await screen.findByText('Уровень 3');

    // 2. Edit parameters directly
    await fireEvent.click(
      screen.getByRole('button', { name: 'Редактировать параметры' }),
    );
    await fireEvent.update(screen.getByLabelText('Имя персонажа'), 'Эльвира II');
    await fireEvent.update(screen.getByLabelText('Сила'), '7');
    await fireEvent.update(screen.getByLabelText('Магия'), '-2');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Сохранить параметры' }),
    );
    await screen.findByRole('heading', { name: 'Эльвира II' });
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('-2')).toBeTruthy();

    // 3. Avatar upload
    const fileInput = screen.getByLabelText('Загрузка аватара');
    const avatarFile = new File(['png-bytes'], 'hero.png', {
      type: 'image/png',
    });
    await fireEvent.change(fileInput, { target: { files: [avatarFile] } });
    await waitFor(() => {
      const img = screen.getByAltText('Эльвира II') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe('/uploads/new-avatar.webp');
    });

    // 4. Status effect create & delete
    await fireEvent.click(
      screen.getByRole('button', { name: '+ Добавить эффект' }),
    );
    await fireEvent.update(
      screen.getByLabelText('Название эффекта'),
      'Ускорение',
    );
    await fireEvent.update(screen.getByLabelText('Тип эффекта'), 'BUFF');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Создать эффект' }),
    );
    const effectBadge = await screen.findByRole('button', {
      name: /Ускорение/i,
    });
    await fireEvent.click(effectBadge);
    await fireEvent.click(
      screen.getByRole('button', { name: 'Удалить эффект Ускорение' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Ускорение/i })).toBeNull();
    });

    // 5. Skill create & quick +1
    await fireEvent.click(
      screen.getByRole('button', { name: '+ Добавить навык' }),
    );
    await fireEvent.update(
      screen.getByLabelText('Название навыка'),
      'Акробатика',
    );
    await fireEvent.update(screen.getByLabelText('Уровень навыка'), '1');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Создать навык' }),
    );
    await screen.findByText('Акробатика +1');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Увеличить уровень навыка Акробатика' }),
    );
    await screen.findByText('Акробатика +2');

    // 6. Spell create
    await fireEvent.click(
      screen.getByRole('button', { name: '+ Добавить заклинание' }),
    );
    await fireEvent.update(
      screen.getByLabelText('Название заклинания'),
      'Ледяной луч',
    );
    await fireEvent.click(
      screen.getByRole('button', { name: 'Создать заклинание' }),
    );
    await screen.findByText('Ледяной луч');

    // 7. Inventory create, +1 quantity, and delete
    await fireEvent.click(
      screen.getByRole('button', { name: '+ Добавить предмет' }),
    );
    await fireEvent.update(
      screen.getByLabelText('Название предмета'),
      'Стрелы',
    );
    await fireEvent.update(screen.getByLabelText('Количество'), '5');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Добавить предмет' }),
    );
    await screen.findByText('Стрелы');
    expect(screen.getByText('×5')).toBeTruthy();

    await fireEvent.click(
      screen.getByRole('button', { name: 'Увеличить количество предмета Стрелы' }),
    );
    await screen.findByText('×6');

    await fireEvent.click(
      screen.getByRole('button', { name: 'Удалить предмет Стрелы' }),
    );
    await waitFor(() => {
      expect(screen.queryByText('Стрелы')).toBeNull();
    });
  });
});
