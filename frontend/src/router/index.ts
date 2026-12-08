import { defineComponent, h } from 'vue';
import {
  createRouter,
  createWebHistory,
  type RouterHistory,
  type RouteRecordRaw,
} from 'vue-router';
import AccessDeniedView from '../views/AccessDeniedView.vue';
import GmLayoutView from '../views/GmLayoutView.vue';
import PlayerLayoutView from '../views/PlayerLayoutView.vue';

const HomePlaceholder = defineComponent({
  name: 'HomePlaceholder',
  setup() {
    return () =>
      h(
        'section',
        {
          class:
            'mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center',
        },
        [
          h(
            'h1',
            { class: 'text-2xl font-bold tracking-tight text-amber-400' },
            'NRI Panel',
          ),
          h(
            'p',
            { class: 'mt-2 text-sm text-slate-400' },
            'Панель сопровождения настольной ролевой игры. Откройте персональную ссылку /c/<token> или мастерскую ссылку /gm/<token>.',
          ),
        ],
      );
  },
});

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: HomePlaceholder,
  },
  {
    path: '/c/:token',
    name: 'player',
    component: PlayerLayoutView,
  },
  {
    path: '/gm/:token',
    name: 'gm',
    component: GmLayoutView,
  },
  {
    path: '/access-denied',
    name: 'access-denied',
    component: AccessDeniedView,
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: AccessDeniedView,
  },
];

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  return createRouter({
    history,
    routes,
  });
}

const router = createAppRouter();

export default router;
