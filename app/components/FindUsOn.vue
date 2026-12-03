<script setup lang="ts">
import type { Component } from 'vue'
import SvgSocialsInstagram from '~/components/svg/socials/instagram.vue'
import SvgSocialsX from '~/components/svg/socials/x.vue'
import SvgSocialsTikTok from '~/components/svg/socials/tiktok.vue'

const SOCIAL_LINKS: { name: string, href: string, icon: Component, fill: string, hover: string }[] = [
	{ name: 'Instagram', href: 'https://www.instagram.com/grugbox.wrld', icon: SvgSocialsInstagram, fill: 'bg-[#e4405f]', hover: 'hover:bg-[#c23651]' },
	{ name: 'X (Twitter)', href: 'https://x.com/grugboxworld', icon: SvgSocialsX, fill: 'bg-[#1da1f2]', hover: 'hover:bg-[#1989ce]' },
	{ name: 'TikTok', href: 'https://www.tiktok.com/@grugbox', icon: SvgSocialsTikTok, fill: 'bg-[#901c91]', hover: 'hover:bg-[#7a187b]' },
]
</script>

<template lang="pug">
section(aria-label="Find us on" class="bg-zinc-50 p-6 lg:p-8 flex flex-col gap-6 border border-zinc-100")
	div(class="flex flex-col gap-2")
		h2(class="text-xs font-bold tracking-wide uppercase") Find Us On
		div(class="flex items-center" aria-hidden="true")
			div(class="h-px w-10 shrink-0 bg-black")
			div(class="h-px flex-1 bg-zinc-200")
	ul(class="flex flex-col gap-2")
		li(v-for="social in SOCIAL_LINKS" :key="social.name")
			a(:href="social.href" target="_blank" rel="noopener noreferrer" :class="[social.fill, social.hover]" class="flex items-center gap-3 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-white duration-200")
				//- component(:is="social.icon" class="size-4 shrink-0" aria-hidden="true")
				span {{ social.name }}
</template>
