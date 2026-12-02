<script setup lang="ts">
const props = defineProps<{
	src: string
	durationSeconds: number
}>()

const audio = ref<HTMLAudioElement | null>(null)
const isPlaying = ref(false)
const isLoading = ref(false)
const hasError = ref(false)

const durationLabel = computed(() => {
	if (props.durationSeconds < 60) return 'Under 1 minute'
	const minutes = Math.round(props.durationSeconds / 60)
	return minutes === 1 ? '1 minute' : `${minutes} minutes`
})

const buttonLabel = computed(() => {
	if (isLoading.value) return 'Loading audio'
	if (hasError.value) return 'Retry audio'
	if (isPlaying.value) return 'Pause'
	return 'Listen'
})

function showError() {
	hasError.value = true
	isPlaying.value = false
	isLoading.value = false
}

async function togglePlayback() {
	const player = audio.value
	if (!player || isLoading.value) return
	if (!player.paused && !hasError.value) {
		player.pause()
		return
	}

	if (!player.getAttribute('src') || hasError.value) player.src = props.src
	hasError.value = false
	isLoading.value = true
	try {
		await player.play()
	} catch {
		if (audio.value === player) showError()
	} finally {
		isLoading.value = false
	}
}

onBeforeUnmount(() => audio.value?.pause())
</script>

<template lang="pug">
div(class="flex flex-col items-start gap-2 -mb-4")
	button(
		type="button"
		class="inline-flex min-h-11 items-center gap-2.5 rounded-full text-sm text-zinc-900 hover:text-brand-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent cursor-pointer"
		:aria-disabled="isLoading"
		@click="togglePlayback"
	)
		span(class="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-900 text-white")
			svg-pause(v-if="isPlaying" class="size-4")
			svg-play(v-else class="size-4")
		span(class="font-medium") {{ buttonLabel }}
		span(class="text-zinc-500" aria-hidden="true") ·
		span(class="text-zinc-500") {{ durationLabel }}
	audio(
		ref="audio"
		preload="none"
		@playing="isPlaying = true"
		@pause="isPlaying = false"
		@ended="isPlaying = false"
		@error="showError"
	)
	p(v-if="hasError" role="status" class="text-sm text-zinc-600") The audio couldn’t play. Try again.
</template>
