<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { buildLocalizedUrl, detectAutomaticLocale, localeToUrlSlug, urlSlugToLocale } from '$lib/i18n';

	onMount(() => {
		const rawLang = page.params.lang;
		const parsed = urlSlugToLocale(rawLang);
		const slug = parsed ? localeToUrlSlug(parsed) : localeToUrlSlug(detectAutomaticLocale().locale);
		void goto(buildLocalizedUrl(slug, 'inicio'), { replaceState: true });
	});
</script>
