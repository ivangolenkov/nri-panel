import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/vue';
import { createPinia } from 'pinia';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router';

describe('App smoke test', () => {
  it('mounts with Pinia and Vue Router and renders root view without errors', async () => {
    const pinia = createPinia();
    const router = createAppRouter(createMemoryHistory());

    await router.push('/');
    await router.isReady();

    render(App, {
      global: {
        plugins: [pinia, router],
      },
    });

    expect(screen.getByRole('heading', { name: 'NRI Panel' })).toBeTruthy();
  });
});
