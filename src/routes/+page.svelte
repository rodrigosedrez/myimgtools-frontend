<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { buildLocalizedUrl, detectAutomaticLocale, localeToUrlSlug } from '$lib/i18n';

	onMount(() => {
		const detected = detectAutomaticLocale();
		const slug = localeToUrlSlug(detected.locale);
		void goto(buildLocalizedUrl(slug, 'inicio'), { replaceState: true });
	});
</script>
