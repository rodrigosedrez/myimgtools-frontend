<script lang="ts">
	import { api, toUserSafeError } from '$lib/api';
	import { appState } from '$lib/stores.svelte';

	interface GalleryItem {
		id: string;
		provider: string;
		title: string;
		author: string;
		thumbUrl: string;
		fullUrl: string;
		width: number;
		height: number;
		sourcePageUrl?: string | null;
	}

	let {
		open = false,
		token,
		removeBackground = $bindable(false),
		allowRemoveBackground = true,
		onSelectFile,
		onClose
	}: {
		open: boolean;
		token: string | null;
		removeBackground: boolean;
		allowRemoveBackground?: boolean;
		onSelectFile: (file: File, meta: { backgroundRemoved: boolean; title: string }) => void | Promise<void>;
		onClose: () => void;
	} = $props();

	let searchQuery = $state('');
	let transparentOnly = $state(false);
	let items = $state<GalleryItem[]>([]);
	let failedIds = $state<Record<string, boolean>>({});
	let hasSearched = $state(false);
	let page = $state(1);
	let totalResults = $state(0);
	let configured = $state(true);
	let notice = $state<string | null>(null);
	let loading = $state(false);
	let importingId = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);

	let visibleItems = $derived(
		items.filter(
			(it) =>
				Boolean(it.thumbUrl?.trim()) &&
				Boolean(it.fullUrl?.trim()) &&
				/^https:\/\//i.test(it.thumbUrl) &&
				!failedIds[it.id]
		)
	);

	function markImageFailed(id: string) {
		if (!failedIds[id]) {
			failedIds = { ...failedIds, [id]: true };
		}
	}

	async function loadGallery(nextPage: number, append: boolean) {
		if (!token) return;
		loading = true;
		hasSearched = true;
		errorMsg = null;
		if (!append) failedIds = {};
		try {
			const langCode = appState.locale.startsWith('pt')
				? 'pt'
				: appState.locale.startsWith('es')
					? 'es'
					: 'en';
			const res = await api.searchStockGallery(token, {
				query: searchQuery.trim(),
				page: nextPage,
				perPage: 18,
				transparentOnly,
				lang: langCode
			});
			configured = res.configured;
			notice = res.notice;
			page = res.page;
			totalResults = res.totalResults;
			const validIncoming = res.items.filter(
				(it) => Boolean(it.thumbUrl?.trim()) && Boolean(it.fullUrl?.trim()) && /^https:\/\//i.test(it.thumbUrl)
			);
			items = append ? [...items, ...validIncoming] : validIncoming;
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			errorMsg = toUserSafeError(err, appState.locale);
			if (msg.includes('503') || msg.toLowerCase().includes('indisponível')) {
				appState.galleryAvailable = false;
				onClose();
			}
		} finally {
			loading = false;
		}
	}

	async function selectItem(item: GalleryItem) {
		if (!token || importingId) return;
		importingId = item.id;
		errorMsg = null;
		try {
			const safeName = `${item.id}.png`;
			const imported = await api.importStockGalleryImage(token, {
				imageUrl: item.fullUrl,
				fileName: safeName,
				removeBackground: allowRemoveBackground && removeBackground
			});
			await onSelectFile(imported.file, {
				backgroundRemoved: imported.backgroundRemoved,
				title: item.title
			});
			onClose();
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			errorMsg = toUserSafeError(err, appState.locale);
			if (msg.includes('503') || msg.toLowerCase().includes('indisponível')) {
				appState.galleryAvailable = false;
				onClose();
			}
		} finally {
			importingId = null;
		}
	}
</script>

{#if open}
	<div
		class="sg-backdrop"
		role="dialog"
		aria-modal="true"
		aria-label={appState.t.galleryModalTitle}
		tabindex="-1"
		onkeydown={(e) => {
			if (e.key === 'Escape') onClose();
		}}
		onclick={(e) => {
			if (e.target === e.currentTarget) onClose();
		}}
	>
		<div class="sg-modal card">
			<div class="sg-head">
				<div>
					<h3>🖼️ {appState.t.galleryModalTitle}</h3>
				</div>
				<button type="button" class="btn" onclick={onClose} aria-label={appState.t.galleryClose}>
					✕ {appState.t.galleryClose}
				</button>
			</div>

			<!-- BARRA DE BUSCA + REMOVER FUNDO -->
			<form
				class="sg-search-bar"
				onsubmit={(e) => {
					e.preventDefault();
					void loadGallery(1, false);
				}}
			>
				<input
					type="search"
					class="sg-search-input"
					placeholder={appState.t.gallerySearchPlaceholder}
					bind:value={searchQuery}
				/>

				<button type="submit" class="btn btn-primary" disabled={loading}>
					🔍 {appState.t.gallerySearchBtn}
				</button>
			</form>

			<div class="sg-options">
				{#if allowRemoveBackground}
					<label class="sg-check">
						<input type="checkbox" bind:checked={removeBackground} />
						<span>🪄 {appState.t.galleryAutoRemoveBg}</span>
					</label>
				{/if}

				<label class="sg-check">
					<input type="checkbox" bind:checked={transparentOnly} />
					<span>✨ {appState.t.galleryTransparentOnly}</span>
				</label>
			</div>

			{#if errorMsg}
				<div class="sg-alert err" role="alert">⚠️ {errorMsg}</div>
			{/if}

			{#if !configured}
				<div class="sg-alert warn">
					ℹ️ {notice || appState.t.galleryNotConfiguredHint}
				</div>
			{:else if notice}
				<div class="sg-alert warn">ℹ️ {notice}</div>
			{/if}

			{#if importingId}
				<div class="sg-alert info">
					⏳ {allowRemoveBackground && removeBackground ? appState.t.removingBgStatus : appState.t.galleryImporting}
				</div>
			{/if}

			<div class="sg-grid-wrap">
				{#if !hasSearched}
					<div class="sg-empty">🔍 {appState.t.galleryInitialHint}</div>
				{:else if loading && visibleItems.length === 0}
					<div class="sg-empty">{appState.t.galleryLoading}</div>
				{:else if visibleItems.length === 0}
					<div class="sg-empty">{appState.t.galleryEmpty}</div>
				{:else}
					<div class="sg-grid">
						{#each visibleItems as item (item.id)}
							<button
								type="button"
								class="sg-card"
								class:is-importing={importingId === item.id}
								disabled={Boolean(importingId)}
								title={item.title}
								onclick={() => selectItem(item)}
							>
								<img
									src={item.thumbUrl}
									alt={item.title}
									loading="lazy"
									onerror={() => markImageFailed(item.id)}
									onload={(e) => {
										if (e.currentTarget.naturalWidth === 0) markImageFailed(item.id);
									}}
								/>
								<div class="sg-card-meta">
									<span class="sg-card-title">{item.title}</span>
									<small>{item.author}</small>
								</div>
							</button>
						{/each}
					</div>

					{#if items.length < totalResults}
						<div class="sg-more-wrap">
							<button
								type="button"
								class="btn"
								disabled={loading}
								onclick={() => loadGallery(page + 1, true)}
							>
								{loading ? appState.t.galleryLoading : appState.t.galleryLoadMore}
							</button>
						</div>
					{/if}
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.sg-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		background: rgba(2, 6, 23, 0.72);
		backdrop-filter: blur(6px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
	}

	.sg-modal {
		width: min(960px, 96vw);
		max-height: 88vh;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1.1rem;
	}

	.sg-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.sg-head h3 {
		margin: 0;
		font-size: 1.05rem;
	}

	.sg-search-bar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.sg-provider-select {
		width: auto;
		min-width: 130px;
		font-weight: 700;
	}

	.sg-search-input {
		flex: 1;
		min-width: 200px;
	}

	.sg-options {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
	}

	.sg-check {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.84rem;
		font-weight: 600;
		cursor: pointer;
	}

	.sg-check input {
		width: auto;
	}

	.sg-alert {
		padding: 0.6rem 0.8rem;
		border-radius: 10px;
		font-size: 0.84rem;
		border: 1px solid var(--border);
	}

	.sg-alert.err {
		background: rgba(239, 68, 68, 0.14);
		border-color: rgba(239, 68, 68, 0.45);
		color: #f87171;
	}

	.sg-alert.warn {
		background: rgba(245, 158, 11, 0.14);
		border-color: rgba(245, 158, 11, 0.42);
		color: #fbbf24;
	}

	.sg-alert.info {
		background: rgba(99, 102, 241, 0.16);
		border-color: rgba(99, 102, 241, 0.45);
		color: var(--text);
	}

	.sg-grid-wrap {
		flex: 1;
		overflow-y: auto;
		padding-right: 0.25rem;
	}

	.sg-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 0.65rem;
	}

	.sg-card {
		display: flex;
		flex-direction: column;
		padding: 0;
		overflow: hidden;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
		text-align: left;
		transition: transform 0.14s ease, border-color 0.14s ease;
	}

	.sg-card:hover:not(:disabled) {
		transform: translateY(-2px);
		border-color: var(--brand-primary);
	}

	.sg-card.is-importing {
		opacity: 0.65;
		border-color: var(--brand-accent);
	}

	.sg-card img {
		width: 100%;
		height: 125px;
		object-fit: cover;
		display: block;
		background: var(--surface);
	}

	.sg-card-meta {
		padding: 0.4rem 0.55rem;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.sg-card-title {
		font-size: 0.76rem;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.sg-card-meta small {
		font-size: 0.7rem;
		color: var(--text-muted);
	}

	.sg-empty {
		padding: 2.5rem 1rem;
		text-align: center;
		color: var(--text-muted);
		font-size: 0.9rem;
	}

	.sg-more-wrap {
		display: flex;
		justify-content: center;
		margin-top: 0.85rem;
	}
</style>
