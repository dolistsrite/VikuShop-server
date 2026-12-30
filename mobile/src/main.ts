import {createPinia} from 'pinia'
import {createApp} from 'vue'
import {createWebHistory} from 'vue-router'
import App from './App.vue'
import {clearClassic} from './domain/classicCookie'
import {createAppRouter} from './router'
import {useSession} from './stores/session'
import './styles/tokens.css'
import './styles/base.css'

async function start() {
	// Opening /m/ is the way back from the classic web.
	clearClassic()
	const pinia = createPinia()
	const app = createApp(App).use(pinia)
	await useSession(pinia).start()
	app.use(createAppRouter(createWebHistory('/m/'))).mount('#app')
}

void start()
