<script setup lang="ts">
import {t} from '../i18n'
import {computed, onMounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {startOidc} from '../api/auth'
import {getInfo} from '../api/info'
import type {Info} from '../api/types'
import {BRAND_NAME} from '../brand'
import Notice from '../components/Notice.vue'
import {errorText} from '../composables/errorText'
import {useSession} from '../stores/session'

const session = useSession()
const router = useRouter()
const route = useRoute()

const info = ref<Info | null>(null)
const username = ref('')
const password = ref('')
const totp = ref('')
const needsTotp = ref(false)
const busy = ref(false)
const error = ref('')

const passwordLogin = computed(() => !info.value || info.value.auth.local.enabled || info.value.auth.ldap.enabled)
const providers = computed(() => info.value?.auth.openid_connect.enabled ? info.value.auth.openid_connect.providers ?? [] : [])

onMounted(async () => {
	try {
		info.value = await getInfo()
	} catch (e) {
		error.value = errorText(e, t.signInNotLoaded)
	}
})

async function submit() {
	error.value = ''
	busy.value = true
	try {
		const result = await session.login(username.value, password.value, needsTotp.value ? totp.value : undefined)
		if (result.status === 'totp') {
			needsTotp.value = true
		} else if (result.status === 'error') {
			error.value = errorText(result.error, t.signInFailed)
		} else {
			// Only a path of this app.
			const next = typeof route.query.next === 'string' && /^\/(?!\/)/.test(route.query.next) ? route.query.next : '/'
			await router.replace(next)
		}
	} finally {
		busy.value = false
	}
}
</script>

<template>
	<main
		class="page narrow"
		data-page="login"
	>
		<h1 class="login-title">
			{{ BRAND_NAME }}
		</h1>
		<form
			v-if="passwordLogin"
			class="stack"
			@submit.prevent="submit"
		>
			<label class="field">
				<span class="field-label">{{ t.username }}</span>
				<input
					v-model="username"
					name="username"
					autocomplete="username"
					autocapitalize="none"
					autocorrect="off"
					required
				>
			</label>
			<label class="field">
				<span class="field-label">{{ t.password }}</span>
				<input
					v-model="password"
					name="password"
					type="password"
					autocomplete="current-password"
					required
				>
			</label>
			<label
				v-if="needsTotp"
				class="field"
			>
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
				:disabled="busy"
			>
				{{ t.signIn }}
			</button>
		</form>
		<Notice v-if="error">
			{{ error }}
		</Notice>
		<div
			v-if="providers.length"
			class="stack"
		>
			<button
				v-for="provider in providers"
				:key="provider.key"
				class="button tonal"
				type="button"
				data-testid="oidc"
				@click="startOidc(provider)"
			>
				{{ t.signInWith(provider.name) }}
			</button>
		</div>
		<!-- The classic web's own pages. -->
		<p
			v-if="info?.auth.local.enabled"
			class="links"
		>
			<a
				v-if="info.auth.local.registration_enabled"
				href="/register"
			>{{ t.createAccount }}</a>
			<a href="/get-password-reset">{{ t.forgotPassword }}</a>
		</p>
	</main>
</template>
