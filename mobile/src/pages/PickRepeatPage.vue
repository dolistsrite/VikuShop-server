<script setup lang="ts">
// The choices of the form's repeat row (#564); "Apply" takes them over, back
// discards them.
import {computed, reactive, ref} from 'vue'
import {useRouter} from 'vue-router'
import TopBar from '../components/TopBar.vue'
import {useBack} from '../composables/useBack'
import {maxAmount, readRepeat, type RepeatChoice, type RepeatUnit, writeRepeat} from '../domain/repeat'
import {t} from '../i18n'
import AppIcon from '../icons/AppIcon.vue'
import {useDraft} from '../stores/draft'

const back = useBack()
const store = useDraft()
const form = store.draft && !store.draft.parent ? store.draft.form : null
// Opened without a form of a main task, as after a reload.
if (!form) void useRouter().replace('/')

const initial = {after: form?.repeatAfter ?? 0, mode: form?.repeatMode ?? 0}
const setting = reactive(readRepeat(initial.after, initial.mode))
const amount = ref(String(setting.amount))
// Hours only where the task has them already, as set in the web.
const units: RepeatUnit[] = setting.unit === 'hours' ? ['hours', 'days', 'weeks'] : ['days', 'weeks']
const unitNames = {hours: t.unitHours, days: t.unitDays, weeks: t.unitWeeks}
const choices: {choice: RepeatChoice, name: string}[] = [
	{choice: 'never', name: t.repeatNever},
	{choice: 'interval', name: t.repeatEvery},
	{choice: 'weekly', name: t.repeatWeeklyChoice},
	{choice: 'monthly', name: t.repeatMonthlyChoice},
]

const error = computed(() => {
	if (setting.choice !== 'interval') return ''
	const n = Number(amount.value)
	if (!/^\d+$/.test(amount.value) || n === 0) return t.repeatAmountInvalid
	return n > maxAmount(setting.unit) ? t.repeatAmountTooLarge(maxAmount(setting.unit)) : ''
})

function apply() {
	if (error.value || !form) return
	const written = writeRepeat({...setting, amount: Number(amount.value)}, initial.after, initial.mode)
	form.repeatAfter = written.after
	form.repeatMode = written.mode
	back()
}
</script>

<template>
	<main
		class="page form-page"
		data-page="pick-repeat"
	>
		<TopBar :title="t.repeat" />
		<form
			class="task-form"
			novalidate
			@submit.prevent="apply"
		>
			<div
				role="radiogroup"
				:aria-label="t.repeat"
			>
				<template
					v-for="item in choices"
					:key="item.choice"
				>
					<button
						class="row row-pick"
						type="button"
						role="radio"
						:aria-checked="setting.choice === item.choice"
						:data-choice="item.choice"
						:data-row="item.choice"
						@click="setting.choice = item.choice"
					>
						<span class="row-title">{{ item.name }}</span>
						<AppIcon
							v-if="setting.choice === item.choice"
							class="accent"
							name="check"
						/>
					</button>
					<template v-if="item.choice === 'interval' && setting.choice === 'interval'">
						<div
							class="repeat-interval"
							data-row="amount"
						>
							<label class="field">
								<span class="field-label">{{ t.repeatAmount }}</span>
								<input
									v-model="amount"
									name="amount"
									inputmode="numeric"
									autocomplete="off"
								>
							</label>
							<button
								v-for="unit in units"
								:key="unit"
								class="unit-chip"
								type="button"
								:aria-pressed="setting.unit === unit"
								:data-unit="unit"
								@click="setting.unit = unit"
							>
								{{ unitNames[unit] }}
							</button>
						</div>
						<p
							v-if="error"
							class="notice"
							role="alert"
						>
							{{ error }}
						</p>
						<!-- Right under the interval, which alone it belongs to. -->
						<label
							class="row row-pick"
							data-row="fromDone"
						>
							<span class="row-title">{{ t.repeatFromDone }}</span>
							<input
								v-model="setting.fromDone"
								class="switch"
								name="fromDone"
								type="checkbox"
								role="switch"
							>
						</label>
					</template>
				</template>
			</div>
			<footer class="form-footer">
				<button
					class="button save"
					type="submit"
					data-testid="apply"
					:disabled="!!error"
				>
					{{ t.apply }}
				</button>
			</footer>
		</form>
	</main>
</template>
