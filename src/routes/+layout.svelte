<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { appState } from '$lib/stores.svelte';

	let { children } = $props();

	onMount(() => {
		appState.init();
	});

	afterNavigate(({ to }) => {
		if (typeof window === 'undefined' || !to?.url) return;
		const dl = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
		if (Array.isArray(dl)) {
			dl.push({
				event: 'page_view',
				page_path: to.url.pathname + to.url.search,
				page_location: to.url.href,
				page_title: document.title
			});
		}
	});
</script>

{@render children()}
