<script setup lang="ts">
import {onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import Notice from '../components/Notice.vue'
import TopBar from '../components/TopBar.vue'
import {errorText} from '../composables/errorText'
import {setClassic} from '../domain/classicCookie'
import AppIcon from '../icons/AppIcon.vue'
import {useSession} from '../stores/session'
import {useUser} from '../stores/user'

const session = useSession()
const users = useUser()
const router = useRouter()
const error = ref('')

onMounted(async () => {
	try {
		await users.load()
	} catch (e) {
		error.value = errorText(e, 'Der Account konnte nicht geladen werden.')
	}
})

function classic() {
	setClassic()
	location.href = '/'
}

async function logout() {
	error.value = ''
	if (await session.logout()) {
		users.clear()
		await router.replace('/login')
	} else {
		error.value = 'Keine Verbindung zum Server: Du bist noch angemeldet.'
	}
}
</script>

<template>
	<main
		class="page"
		data-page="account"
	>
		<TopBar title="Account" />
		<p class="account-name">
			{{ users.user?.name || users.user?.username }}
		</p>
		<Notice v-if="error">
			{{ error }}
		</Notice>
		<div class="card">
			<button
				class="row"
				type="button"
				data-testid="classic"
				@click="classic"
			>
				<AppIcon name="open_in_browser" />
				<span class="row-title">Klassisches Web</span>
			</button>
			<button
				class="row"
				type="button"
				data-testid="logout"
				@click="logout"
			>
				<AppIcon name="logout" />
				<span class="row-title">Abmelden</span>
			</button>
		</div>
	</main>
</template>
