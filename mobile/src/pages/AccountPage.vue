<script setup lang="ts">
import {t} from '../i18n'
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
		error.value = errorText(e, t.accountNotLoaded)
	}
})

function classic() {
	setClassic()
	location.href = '/'
}

async function logout() {
	error.value = ''
	if (await session.logout()) {
		await router.replace('/login')
	} else {
		error.value = t.stillSignedIn
	}
}
</script>

<template>
	<main
		class="page"
		data-page="account"
	>
		<TopBar :title="t.account" />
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
				<span class="row-title">{{ t.desktopView }}</span>
			</button>
			<button
				class="row"
				type="button"
				data-testid="logout"
				@click="logout"
			>
				<AppIcon name="logout" />
				<span class="row-title">{{ t.signOut }}</span>
			</button>
		</div>
	</main>
</template>
