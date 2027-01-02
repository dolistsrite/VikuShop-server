import {createRouter, type RouteRecordRaw, type RouterHistory} from 'vue-router'
import {useKept} from './stores/kept'
import AccountPage from './pages/AccountPage.vue'
import ListPage from './pages/ListPage.vue'
import LoginPage from './pages/LoginPage.vue'
import NewListPage from './pages/NewListPage.vue'
import OidcCallbackPage from './pages/OidcCallbackPage.vue'
import OptionsPage from './pages/OptionsPage.vue'
import PickLabelsPage from './pages/PickLabelsPage.vue'
import PickPeoplePage from './pages/PickPeoplePage.vue'
import PickRepeatPage from './pages/PickRepeatPage.vue'
import PickSortPage from './pages/PickSortPage.vue'
import SearchPage from './pages/SearchPage.vue'
import SmartListPage from './pages/SmartListPage.vue'
import StartPage from './pages/StartPage.vue'
import TaskFormPage from './pages/TaskFormPage.vue'
import {useDraft} from './stores/draft'
import {useSession} from './stores/session'

// The paths mirror the classic web's, so that a redirect only puts /m in front.
export const routes: RouteRecordRaw[] = [
	{path: '/login', name: 'login', component: LoginPage},
	{path: '/auth/openid/:provider', name: 'oidc-callback', component: OidcCallbackPage},
	{path: '/', name: 'start', component: StartPage},
	{path: '/assigned', name: 'assigned', component: SmartListPage},
	{path: '/favorites', name: 'favorites', component: SmartListPage},
	{path: '/projects/new', name: 'new-list', component: NewListPage},
	{path: '/projects/:id(\\d+)', name: 'list', component: ListPage},
	{path: '/tasks/new', name: 'new-task', component: TaskFormPage},
	{path: '/tasks/:id(\\d+)', name: 'task', component: TaskFormPage},
	{path: '/search', name: 'search', component: SearchPage},
	{path: '/options', name: 'options', component: OptionsPage},
	{path: '/pick/labels', name: 'pick-labels', component: PickLabelsPage},
	{path: '/pick/people', name: 'pick-people', component: PickPeoplePage},
	{path: '/pick/repeat', name: 'pick-repeat', component: PickRepeatPage},
	{path: '/pick/sort', name: 'pick-sort', component: PickSortPage},
	{path: '/account', name: 'account', component: AccountPage},
	{path: '/:unknown(.*)*', redirect: '/'},
]

export function createAppRouter(history: RouterHistory) {
	const router = createRouter({history, routes, scrollBehavior: (_to, _from, saved) => saved ?? {top: 0}})
	router.beforeEach((to) => {
		if (to.name === 'login' || to.name === 'oidc-callback' || useSession().signedIn) return true
		return {name: 'login', query: to.fullPath === '/' ? {} : {next: to.fullPath}}
	})
	// A form left for good starts fresh the next time.
	router.afterEach((to, _from, failure) => {
		if (!failure) useKept().arrived()
		if (!failure && !['task', 'new-task', 'pick-labels', 'pick-people', 'pick-repeat'].includes(to.name as string)) useDraft().reset()
	})
	return router
}
