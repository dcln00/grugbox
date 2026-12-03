<script setup lang="ts">
defineProps<{
	title: string
	items: {
		path: string
		title: string
		image: string
		author: string
	}[]
}>()
</script>

<template lang="pug">
section(v-if="items.length" :aria-label="title" class="bg-[#fafafa] py-10 sm:py-12")
	div(class="container")
		div(class="flex flex-col gap-2")
			h2(class="text-xs font-bold tracking-wide uppercase") {{ title }}
			div(class="flex items-center" aria-hidden="true")
				div(class="h-px w-10 shrink-0 bg-black")
				div(class="h-px flex-1 bg-zinc-200")
		ul(class="mt-5 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3")
			li(v-for="item in items" :key="item.path" class="min-w-0")
				NuxtLink(:to="item.path" class="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black")
					div(class="aspect-video overflow-hidden bg-zinc-200")
						video(v-if="isVideo(item.image)" :src="item.image" preload="metadata" muted playsinline class="size-full object-cover")
						NuxtImg(v-else-if="item.image" :src="item.image" alt="" loading="lazy" decoding="async" sizes="100vw sm:50vw lg:33vw" class="size-full object-cover")
					div(class="mt-4 flex flex-col gap-3")
						h3(class="text-xl tracking-tight text-zinc-900 duration-300 group-hover:text-brand-accent") {{ item.title }}
						p(class="text-[10px] uppercase tracking-widest text-zinc-500") By {{ item.author }}
</template>
