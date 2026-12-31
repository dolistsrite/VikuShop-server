<script setup lang="ts">
import {t} from '../i18n'
import {computed} from 'vue'
import {type Form, offerOf, parseDecimal} from '../domain/form'
import {offerUnits} from '../domain/offer'
import {offerUnitPriceText} from '../domain/offerTitle'
import AppIcon from '../icons/AppIcon.vue'

const form = defineModel<Form>({required: true})
const perUnit = computed(() => offerUnitPriceText(offerOf(form.value)))

// "1.49" reads "1,49" once the field is left.
function withComma(key: 'amount' | 'price') {
	const text = form.value[key]
	if (parseDecimal(text) === undefined) return
	form.value[key] = text.trim().replaceAll('.', ',').replace(/,$/, '').replace(/^,/, '0,')
}
</script>

<template>
	<div data-field="offer">
		<div class="offer-row">
			<label class="field">
				<span class="field-label">{{ t.quantity }}</span>
				<input
					v-model="form.count"
					name="count"
					inputmode="numeric"
					autocomplete="off"
				>
			</label>
			<span class="sign">×</span>
			<label class="field">
				<span class="field-label">{{ t.size }}</span>
				<input
					v-model="form.amount"
					name="amount"
					inputmode="decimal"
					autocomplete="off"
					@blur="withComma('amount')"
				>
			</label>
			<span />
			<label class="field">
				<span class="field-label">{{ t.unit }}</span>
				<select
					v-model="form.unit"
					name="unit"
				>
					<option value="">–</option>
					<option
						v-for="(unit, key) in offerUnits"
						:key="key"
						:value="key"
					>{{ unit.label }}</option>
				</select>
				<AppIcon
					name="arrow_drop_down"
					class="select-arrow"
				/>
			</label>
			<span class="sign">@</span>
			<label class="field">
				<span class="field-label">{{ t.price }}</span>
				<input
					v-model="form.price"
					name="price"
					inputmode="decimal"
					autocomplete="off"
					@blur="withComma('price')"
				>
				<span>€</span>
			</label>
		</div>
		<!-- Always there, so that nothing below moves. -->
		<p class="unit-price">
			{{ perUnit }}
		</p>
	</div>
</template>
