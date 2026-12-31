import {createPinia} from 'pinia'
import {createApp} from 'vue'
import {createWebHistory} from 'vue-router'
import App from './App.vue'
import {clearClassic} from './domain/classicCookie'
import {leaveForMailLink} from './domain/mailLink'
import {language} from './i18n'
import {createAppRouter} from './router'
import {useSession} from './stores/session'
import './styles/tokens.css'
import './styles/base.css'

async function start() {
	// Before the session and the sign-in redirect.
	if (leaveForMailLink()) return
	// Opening /m/ is the way back from the classic web.
	clearClassic()
	document.documentElement.lang = language
	const pinia = createPinia()
	const app = createApp(App).use(pinia)
	await useSession(pinia).start()
	app.use(createAppRouter(createWebHistory('/m/'))).mount('#app')
}

void start()
