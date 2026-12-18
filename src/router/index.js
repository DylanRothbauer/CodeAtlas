import { createRouter, createWebHistory } from 'vue-router'
import { session, clearSession } from '../stores/session.js'
import HomeView from '../views/HomeView.vue'
const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/repositories',
      component: () => import('../views/RepositoriesView.vue'),
    },
    { path: '/', redirect: '/repositories/storefront/architecture' },
    ...['overview', 'architecture', 'impact', 'health'].map((name) => ({
      name,
      path: '/repositories/:repo/' + name,
      component: HomeView,
    })),
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to) => {
  const id = to.params.repo
  if (id && id !== 'storefront' && session.value?.id !== id)
    return '/repositories'
  if (!id || id === 'storefront') clearSession()
})
export default router
