<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { appState } from '$lib/stores.svelte';

	let { children } = $props();

	onMount(() => {
		appState.init();
	});
</script>

{@render children()}
