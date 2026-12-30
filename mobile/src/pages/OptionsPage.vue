<script setup lang="ts">
import {useRoute} from 'vue-router'
import TopBar from '../components/TopBar.vue'
import {smartKey, type SmartPref, usePref} from '../stores/prefs'

const query = useRoute().query
const smart = typeof query.smart === 'string' ? usePref<SmartPref>(smartKey(query.smart), {startReached: true}) : null
</script>

<template>
	<main
		class="page"
		data-page="options"
	>
		<TopBar title="Anzeigen & Filtern" />
		<template v-if="smart">
			<h2 class="group-head">
				Anzeigen
			</h2>
			<div class="card">
				<label class="row">
					<span class="row-title">Erst ab Startdatum</span>
					<input
						v-model="smart.startReached"
						class="switch"
						name="startReached"
						type="checkbox"
						role="switch"
					>
				</label>
			</div>
		</template>
	</main>
</template>
