<script setup lang="ts">
import {t} from '../i18n'
import {onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {startOidc} from '../api/auth'
import {ApiError} from '../api/http'
import {getInfo} from '../api/info'
import Notice from '../components/Notice.vue'
import {errorText} from '../composables/errorText'
import {useSession} from '../stores/session'

const session = useSession()
const router = useRouter()
const route = useRoute()

const error = ref('')
const needsTotp = ref(false)
const totp = ref('')
const failed = t.oidcFailed
const key = String(route.params.provider)

onMounted(async () => {
	const {code, state} = route.query
	if (typeof code !== 'string') {
		error.value = failed
		return
	}
	try {
		await session.finishOidc(key, code, typeof state === 'string' ? state : '')
		await router.replace('/')
	} catch (e) {
		if (e instanceof ApiError && e.code === 1017) needsTotp.value = true
		else error.value = errorText(e, failed)
	}
})

// The code works once: the flow starts again and takes the passcode along.
async function restart() {
	try {
		const info = await getInfo()
		const provider = info.auth.openid_connect.providers?.find((p) => p.key === key)
		if (provider) await startOidc(provider, totp.value)
		else error.value = failed
	} catch (e) {
		error.value = errorText(e, failed)
	}
}
</script>

<template>
	<main
		class="page narrow"
		data-page="oidc-callback"
	>
		<form
			v-if="needsTotp"
			class="stack"
			@submit.prevent="restart"
		>
			<p>{{ t.oidcTotp }}</p>
			<label class="field">
				<span class="field-label">{{ t.totp }}</span>
				<input
					v-model="totp"
					name="totp"
					inputmode="numeric"
					autocomplete="one-time-code"
					required
				>
			</label>
			<button
				class="button"
				type="submit"
			>
				{{ t.continue }}
			</button>
		</form>
		<template v-else-if="error">
			<Notice>{{ error }}</Notice>
			<RouterLink to="/login">
				{{ t.signIn }}
			</RouterLink>
		</template>
		<p v-else>
			{{ t.authenticating }}
		</p>
	</main>
</template>
