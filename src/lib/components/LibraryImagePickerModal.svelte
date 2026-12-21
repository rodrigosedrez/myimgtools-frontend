<script lang="ts">
	import { api, type UserLibraryItemDto } from '$lib/api';
	import ProtectedPreviewCanvas from '$lib/components/ProtectedPreviewCanvas.svelte';
	import { appState } from '$lib/stores.svelte';

	let {
		onSelect,
		onClose
	}: {
		onSelect: (file: File) => void;
		onClose: () => void;
	} = $props();

	let items = $state<UserLibraryItemDto[]>([]);
	let thumbBlobs = $state<Record<string, Blob>>({});
	let loading = $state(true);
	let selectingId = $state<string | null>(null);
	let search = $state('');
	let showTransparentBg = $state(false);
	let errorMsg = $state<string | null>(null);

	let filtered = $derived.by(() => {
		const q = search.trim().toLowerCase();
		if (!q) return items;
		return items.filter(
			(i) =>
				i.title.toLowerCase().includes(q) ||
				i.folderName.toLowerCase().includes(q) ||
				i.subFolder.toLowerCase().includes(q)
		);
	});

	$effect(() => {
		const token = appState.token;
		let cancelled = false;

		if (!token) {
			loading = false;
			errorMsg = appState.t.authRequiredBanner;
			return;
		}

		loading = true;
		errorMsg = null;

		(async () => {
			try {
				const data = await api.getMyLibrary(token);
				if (cancelled) return;
				items = data.items;
				loading = false;

				// Carrega miniaturas de forma progressiva
				for (const item of data.items.slice(0, 24)) {
					if (cancelled) break;
					try {
						const svc = item.thumbnailStorageKey.startsWith('library/')
							? 'library'
							: item.sourceService;
						const blob = await api.fetchLibraryAssetBlob(token, svc, item.thumbnailStorageKey);
						if (!cancelled) {
							thumbBlobs = { ...thumbBlobs, [item.id]: blob };
						}
					} catch {
						// ignora miniatura individual indisponível
					}
				}
			} catch (err) {
				if (!cancelled) {
					errorMsg = err instanceof Error ? err.message : String(err);
					loading = false;
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	});

	async function pickItem(item: UserLibraryItemDto) {
		const token = appState.token;
		if (!token) return;
		selectingId = item.id;
		errorMsg = null;
		try {
			const useThumb = item.isEcommerceKit;
			const key = useThumb ? item.thumbnailStorageKey : item.assetStorageKey;
			const svc = key.startsWith('library/') ? 'library' : item.sourceService;
			const blob = await api.fetchLibraryAssetBlob(token, svc, key);
			const fileName = useThumb
				? `${item.title.replace(/[^a-z0-9_-]/gi, '_')}.webp`
				: item.assetFileName || 'biblioteca_imagem.png';
			const file = new File([blob], fileName, { type: blob.type || 'image/png' });
			onSelect(file);
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : String(err);
		} finally {
			selectingId = null;
		}
	}
</script>

<div class="lib-picker-backdrop" role="presentation" onclick={onClose}>
	<div
		class="lib-picker-modal card"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => {
			if (e.key === 'Escape') onClose();
		}}
	>
		<div class="lib-picker-head">
			<div>
				<h3>📚 {appState.t.libraryTitle}</h3>
				<span class="muted" style="font-size: 0.8rem;">{appState.t.pickLibraryHint}</span>
			</div>
			<div style="display:flex; align-items:center; gap:0.65rem;">
				<label class="picker-transp-toggle">
					<input type="checkbox" bind:checked={showTransparentBg} />
					<span>{appState.L('Ver fundo transparente', 'Show transparent background', 'Ver fondo transparente')}</span>
				</label>
				<button type="button" class="btn" onclick={onClose}>✕</button>
			</div>
		</div>

		<input
			type="search"
			class="lib-picker-search"
			placeholder={appState.t.librarySearchPlaceholder}
			bind:value={search}
		/>

		{#if errorMsg}
			<div class="banner-err">⚠️ {errorMsg}</div>
		{/if}

		{#if loading}
			<div class="muted" style="padding: 2rem; text-align: center;">{appState.t.processing}</div>
		{:else if filtered.length === 0}
			<div class="lib-picker-empty">
				<div style="font-size: 2rem;">📂</div>
				<strong>{appState.t.libraryEmptyTitle}</strong>
				<p class="muted" style="font-size: 0.82rem;">{appState.t.libraryEmptyHint}</p>
			</div>
		{:else}
			<div class="lib-picker-grid">
				{#each filtered as item}
					<button
						type="button"
						class="lib-picker-card"
						disabled={selectingId !== null}
						onclick={() => pickItem(item)}
					>
						<div
							class="lib-picker-thumb"
							class:checkerboard={showTransparentBg}
							class:white-stage-bg={!showTransparentBg}
						>
							{#if thumbBlobs[item.id]}
								<ProtectedPreviewCanvas blob={thumbBlobs[item.id]} alt={item.title} compact={true} />
							{:else}
								<span style="font-size: 1.4rem;">{item.isEcommerceKit ? '📦' : '🖼️'}</span>
							{/if}
						</div>
						<div class="lib-picker-meta">
							<strong>{selectingId === item.id ? appState.t.processing : item.title}</strong>
							<small>{item.folderName} / {item.subFolder}</small>
						</div>
					</button>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	.picker-transp-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.76rem;
		font-weight: 600;
		color: var(--text-muted);
		cursor: pointer;
		white-space: nowrap;
	}
	.picker-transp-toggle input[type='checkbox'] {
		width: 14px;
		height: 14px;
		margin: 0;
		cursor: pointer;
	}
	.white-stage-bg {
		background: #ffffff !important;
	}
	.lib-picker-backdrop {
		position: fixed;
		inset: 0;
		z-index: 90;
		background: rgba(5, 8, 18, 0.72);
		backdrop-filter: blur(5px);
		display: grid;
		place-items: center;
		padding: 1rem;
	}

	.lib-picker-modal {
		width: 100%;
		max-width: 720px;
		max-height: 82vh;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1.15rem;
		overflow: hidden;
	}

	.lib-picker-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.lib-picker-head h3 {
		margin: 0;
	}

	.lib-picker-search {
		width: 100%;
		padding: 0.55rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 0.86rem;
	}

	.lib-picker-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.4rem;
		padding: 2rem 1rem;
	}

	.lib-picker-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 0.7rem;
		overflow-y: auto;
		padding-right: 4px;
	}

	.lib-picker-card {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.5rem;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
		cursor: pointer;
		transition: border-color 0.14s ease, transform 0.12s ease;
	}

	.lib-picker-card:hover {
		border-color: var(--brand-primary);
		transform: translateY(-2px);
	}

	.lib-picker-thumb {
		width: 100%;
		height: 86px;
		border-radius: 8px;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		border: 1px solid var(--border);
	}

	.lib-picker-meta {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
	}

	.lib-picker-meta strong {
		font-size: 0.8rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.lib-picker-meta small {
		font-size: 0.71rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
