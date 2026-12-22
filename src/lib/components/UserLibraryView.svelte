<script lang="ts">
	import { api, toUserSafeError, type UserLibraryItemDto, type UserLibraryOverview } from '$lib/api';
	import ProtectedPreviewCanvas from '$lib/components/ProtectedPreviewCanvas.svelte';
	import { UNIVERSAL_IMAGE_ACCEPT } from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';

	let {
		token,
		onUpgradeClick,
		onReuseImageInSection
	}: {
		token: string | null;
		onUpgradeClick?: () => void;
		onReuseImageInSection?: (targetSection: 'ecommerce' | 'recorte' | 'ia-studio' | 'formatos', file: File) => void;
	} = $props();

	let overview = $state<UserLibraryOverview | null>(null);
	let loading = $state(false);
	let uploading = $state(false);
	let errorMsg = $state<string | null>(null);
	let infoMsg = $state<string | null>(null);
	let searchQuery = $state('');

	// Controle da árvore expansível (categorias e subpastas)
	let expandedCategories = $state<Record<string, boolean>>({});
	let expandedSubFolders = $state<Record<string, boolean>>({});

	// Item selecionado + prévia carregada em memória (Blob protegido) ou streaming interno
	let selectedItem = $state<UserLibraryItemDto | null>(null);
	let previewBlob = $state<Blob | null>(null);
	let previewMediaUrl = $state<string | null>(null);
	let previewMediaError = $state(false);
	let loadingPreview = $state(false);
	let showTransparentBg = $state(false);
	let downloadingAsset = $state(false);
	let reuseMenuOpen = $state(false);

	// Estado do player interno de áudio/vídeo da Biblioteca
	let mediaEl = $state<HTMLMediaElement | null>(null);
	let playerPlaying = $state(false);
	let playerCurrentTime = $state(0);
	let playerDuration = $state(0);
	let playerVolume = $state(1);
	let playerMuted = $state(false);
	let playerBuffering = $state(false);

	let uploadInput: HTMLInputElement | null = null;

	const CATEGORY_ICONS: Record<string, string> = {
		'criacoes-ia': '🤖',
		ecommerce: '🏪',
		formatos: '🔄',
		recorte: '✂️',
		'ia-studio': '✨',
		thumbnails: '🎬',
		uploads: '📤'
	};

	function itemMediaKind(item: UserLibraryItemDto): 'image' | 'audio' | 'video' | 'kit' {
		if (item.isEcommerceKit) return 'kit';
		const ct = (item.assetContentType || '').toLowerCase();
		const fn = (item.assetFileName || '').toLowerCase();
		if (ct.startsWith('audio/') || fn.endsWith('.mp3') || fn.endsWith('.wav') || fn.endsWith('.ogg') || fn.endsWith('.m4a')) return 'audio';
		if (ct.startsWith('video/') || fn.endsWith('.mp4') || fn.endsWith('.webm') || fn.endsWith('.mov')) return 'video';
		return 'image';
	}

	function itemIcon(item: UserLibraryItemDto): string {
		const kind = itemMediaKind(item);
		if (kind === 'kit') return '📦';
		if (kind === 'audio') return '🎙️';
		if (kind === 'video') return '🎬';
		return '🖼️';
	}

	function repairUtf8Text(value: string | null | undefined): string {
		if (!value) return '';
		if (!/[ÃÂâ]/.test(value)) return value;
		try {
			const bytes = new Uint8Array(value.length);
			for (let i = 0; i < value.length; i++) {
				const code = value.charCodeAt(i);
				if (code > 255) return value;
				bytes[i] = code;
			}
			return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		} catch {
			return value;
		}
	}

	function categoryDisplayLabel(key: string, fallback: string): string {
		if (key === 'criacoes-ia') {
			return appState.L('Criações IA', 'AI Creations', 'Creaciones IA');
		}
		return repairUtf8Text(fallback);
	}

	interface TreeSubFolder {
		name: string;
		items: UserLibraryItemDto[];
	}

	interface TreeCategory {
		key: string;
		label: string;
		icon: string;
		total: number;
		subFolders: TreeSubFolder[];
	}

	let filteredItems = $derived.by(() => {
		const list = overview?.items ?? [];
		const q = searchQuery.trim().toLowerCase();
		if (!q) return list;
		return list.filter(
			(i) =>
				i.title.toLowerCase().includes(q) ||
				i.folderName.toLowerCase().includes(q) ||
				i.subFolder.toLowerCase().includes(q) ||
				i.changeDetails.toLowerCase().includes(q)
		);
	});

	let treeNodes = $derived.by<TreeCategory[]>(() => {
		const catMap = new Map<string, { label: string; subs: Map<string, UserLibraryItemDto[]> }>();

		for (const item of filteredItems) {
			const catKey = item.category || 'uploads';
			let catEntry = catMap.get(catKey);
			if (!catEntry) {
				catEntry = { label: item.folderName || catKey, subs: new Map() };
				catMap.set(catKey, catEntry);
			}
			const subKey = repairUtf8Text(item.subFolder || 'Projetos');
			let subList = catEntry.subs.get(subKey);
			if (!subList) {
				subList = [];
				catEntry.subs.set(subKey, subList);
			}
			subList.push(item);
		}

		const result: TreeCategory[] = [];
		for (const [key, val] of catMap.entries()) {
			const subFolders: TreeSubFolder[] = [];
			let total = 0;
			for (const [subName, items] of val.subs.entries()) {
				subFolders.push({ name: subName, items });
				total += items.length;
			}
			result.push({
				key,
				label: categoryDisplayLabel(key, val.label),
				icon: CATEGORY_ICONS[key] ?? '📁',
				total,
				subFolders
			});
		}
		// Mantém a pasta dedicada "Criações IA" sempre em destaque no topo da árvore
		result.sort((a, b) => {
			if (a.key === 'criacoes-ia' && b.key !== 'criacoes-ia') return -1;
			if (b.key === 'criacoes-ia' && a.key !== 'criacoes-ia') return 1;
			return a.label.localeCompare(b.label);
		});
		return result;
	});

	export async function loadLibrary(preferredSelectId?: string | null) {
		if (!token) return;
		loading = true;
		errorMsg = null;
		try {
			const data = await api.getMyLibrary(token);
			overview = data;

			// Expande automaticamente todas as pastas iniciais para fácil navegação
			const nextCats: Record<string, boolean> = { ...expandedCategories };
			const nextSubs: Record<string, boolean> = { ...expandedSubFolders };
			for (const item of data.items) {
				if (nextCats[item.category] === undefined) nextCats[item.category] = true;
				const subId = `${item.category}::${item.subFolder}`;
				if (nextSubs[subId] === undefined) nextSubs[subId] = true;
			}
			expandedCategories = nextCats;
			expandedSubFolders = nextSubs;

			if (preferredSelectId) {
				const preferred = data.items.find((x) => x.id === preferredSelectId) ?? null;
				selectedItem = preferred ?? data.items[0] ?? null;
			} else if (selectedItem) {
				const stillThere = data.items.find((x) => x.id === selectedItem?.id) ?? null;
				if (!stillThere) {
					selectedItem = data.items[0] ?? null;
				}
			} else if (data.items.length > 0) {
				selectedItem = data.items[0];
			}
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			loading = false;
		}
	}

	// Carrega automaticamente quando o token estiver presente
	$effect(() => {
		if (token) {
			void loadLibrary();
		}
	});

	// Carrega a miniatura protegida ou ticket de streaming sempre que o item selecionado muda
	// IMPORTANTE: não ler previewMediaUrl dentro do $effect para evitar loop reativo no Svelte 5
	$effect(() => {
		const item = selectedItem;
		const activeToken = token;
		let cancelled = false;

		previewBlob = null;
		previewMediaUrl = null;
		previewMediaError = false;
		playerPlaying = false;
		playerCurrentTime = 0;
		playerDuration = 0;
		playerBuffering = false;
		reuseMenuOpen = false;

		if (!item || !activeToken) {
			loadingPreview = false;
			return;
		}

		loadingPreview = true;
		(async () => {
			try {
				const kind = itemMediaKind(item);
				if (kind === 'audio' || kind === 'video') {
					// Streaming progressivo (HTTP 206 Range) em baixa qualidade sem baixar o arquivo original
					const ticket = await api.getLibraryStreamTicket(activeToken, item.id);
					if (!cancelled) {
						previewMediaUrl = ticket.streamUrl;
					}
					return;
				}

				// Para imagens / kits E-commerce, carrega a miniatura protegida no canvas
				const thumbService = item.thumbnailStorageKey.startsWith('library/')
					? 'library'
					: item.sourceService;
				const blob = await api.fetchLibraryAssetBlob(activeToken, thumbService, item.thumbnailStorageKey);
				if (!cancelled) {
					previewBlob = blob;
				}
			} catch {
				if (!cancelled) {
					previewBlob = null;
					previewMediaUrl = null;
					previewMediaError = true;
				}
			} finally {
				if (!cancelled) {
					loadingPreview = false;
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	});

	function formatMediaTime(sec: number): string {
		if (!Number.isFinite(sec) || sec < 0) return '00:00';
		const m = Math.floor(sec / 60);
		const s = Math.floor(sec % 60);
		return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
	}

	async function togglePlayerPlay() {
		if (!mediaEl) return;
		try {
			if (mediaEl.paused) {
				await mediaEl.play();
			} else {
				mediaEl.pause();
			}
		} catch {
			previewMediaError = true;
		}
	}

	function seekPlayer(e: Event) {
		if (!mediaEl) return;
		const val = Number((e.currentTarget as HTMLInputElement).value);
		if (Number.isFinite(val)) {
			mediaEl.currentTime = val;
			playerCurrentTime = val;
		}
	}

	function changePlayerVolume(e: Event) {
		const val = Number((e.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(val)) return;
		playerVolume = val;
		playerMuted = val === 0;
		if (mediaEl) {
			mediaEl.volume = val;
			mediaEl.muted = val === 0;
		}
	}

	function togglePlayerMute() {
		playerMuted = !playerMuted;
		if (mediaEl) {
			mediaEl.muted = playerMuted;
		}
	}

	function toggleCategory(catKey: string) {
		expandedCategories = { ...expandedCategories, [catKey]: !expandedCategories[catKey] };
	}

	function toggleSubFolder(catKey: string, subName: string) {
		const id = `${catKey}::${subName}`;
		expandedSubFolders = { ...expandedSubFolders, [id]: !expandedSubFolders[id] };
	}

	async function handleUploadToLibrary(files: FileList | null) {
		if (!files || files.length === 0 || !token) return;
		const file = files[0];
		uploading = true;
		errorMsg = null;
		infoMsg = null;
		try {
			const created = await api.uploadLibraryImage(token, file, {
				title: file.name,
				subFolder: 'Meus Uploads',
				changeDetails: 'Imagem salva pelo usuário para reutilização em projetos'
			});
			await loadLibrary();
			selectedItem = created;
			infoMsg = `"${created.title}" salvo na sua biblioteca!`;
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			uploading = false;
			if (uploadInput) uploadInput.value = '';
		}
	}

	async function handleDownloadItem(item: UserLibraryItemDto) {
		if (!token) return;
		downloadingAsset = true;
		errorMsg = null;
		try {
			// Prioriza download direto do Cloudflare R2 via URL assinada (sem trafegar bytes pelo backend)
			const direct = await api.getLibraryDirectDownloadUrl(token, item.id);
			if (direct.isDirectCloudflare && direct.downloadUrl) {
				const a = document.createElement('a');
				a.href = direct.downloadUrl;
				a.download = direct.fileName || item.assetFileName || 'arquivo';
				a.rel = 'noopener noreferrer';
				a.style.display = 'none';
				document.body.appendChild(a);
				a.click();
				document.body.removeChild(a);
				return;
			}

			// Fallback local quando R2 não está configurado no ambiente de desenvolvimento
			const svc = item.assetStorageKey.startsWith('library/')
				? 'library'
				: item.sourceService;
			const blob = await api.fetchLibraryAssetBlob(token, svc, item.assetStorageKey);
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = item.assetFileName || 'arquivo';
			a.style.display = 'none';
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			setTimeout(() => URL.revokeObjectURL(url), 1500);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			downloadingAsset = false;
		}
	}

	async function handleDownloadSelected() {
		if (!selectedItem) return;
		await handleDownloadItem(selectedItem);
	}

	async function handleReuseIn(targetSection: 'ecommerce' | 'recorte' | 'ia-studio' | 'formatos') {
		if (!selectedItem || !token || !onReuseImageInSection) return;
		reuseMenuOpen = false;
		try {
			// Para kits E-commerce, reutiliza a miniatura da imagem enviada pelo usuário; para imagens comuns, usa o asset
			const useThumb = selectedItem.isEcommerceKit;
			const key = useThumb ? selectedItem.thumbnailStorageKey : selectedItem.assetStorageKey;
			const svc = key.startsWith('library/') ? 'library' : selectedItem.sourceService;
			const blob = await api.fetchLibraryAssetBlob(token, svc, key);
			const fileName = useThumb
				? `${selectedItem.title.replace(/[^a-z0-9_-]/gi, '_')}.webp`
				: selectedItem.assetFileName;
			const file = new File([blob], fileName, { type: blob.type || 'image/png' });
			onReuseImageInSection(targetSection, file);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		}
	}

	async function handleDeleteItem(item: UserLibraryItemDto) {
		if (!token) return;
		errorMsg = null;
		infoMsg = null;

		// Calcula o arquivo logo acima na ordem visual da árvore; se não houver acima, pega o logo abaixo
		let nextPreferredId: string | null = null;
		const wasSelected = selectedItem?.id === item.id;
		if (wasSelected) {
			const visualOrder: UserLibraryItemDto[] = [];
			for (const cat of treeNodes) {
				for (const sub of cat.subFolders) {
					for (const entry of sub.items) {
						visualOrder.push(entry);
					}
				}
			}
			const list = visualOrder.length > 0 ? visualOrder : filteredItems;
			const idx = list.findIndex((x) => x.id === item.id);
			if (idx > 0) {
				nextPreferredId = list[idx - 1].id;
			} else if (idx === 0 && list.length > 1) {
				nextPreferredId = list[1].id;
			}
		}

		try {
			await api.deleteLibraryItem(token, item.id);
			if (wasSelected) {
				selectedItem = null;
				previewBlob = null;
			}
			await loadLibrary(nextPreferredId);
			infoMsg = `"${item.title}" removido da biblioteca.`;
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		}
	}

	async function handleDeleteSelected() {
		if (!selectedItem) return;
		await handleDeleteItem(selectedItem);
	}

	function formatDate(iso: string) {
		try {
			return new Date(iso).toLocaleString(appState.locale, {
				day: '2-digit',
				month: '2-digit',
				year: 'numeric',
				hour: '2-digit',
				minute: '2-digit'
			});
		} catch {
			return iso;
		}
	}
</script>

<div class="library-shell">
	<!-- CABEÇALHO + REGRA DE RETENÇÃO POR PLANO (FREE 30 DIAS / PRO PERSISTENTE — SEM TAMANHO EM DISCO) -->
	<section class="card library-header-card">
		<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem;">
			<div>
				<h2>📚 {appState.t.libraryTitle}</h2>
				<p class="muted" style="font-size: 0.85rem;">{appState.t.librarySubtitle}</p>
			</div>

			<div class="row-gap">
				{#if overview}
					<span class="badge mono">
						🗂️ {overview.currentCount} / {overview.maxItems} {appState.t.libraryItemsCount}
					</span>
				{/if}

				<input
					bind:this={uploadInput}
					type="file"
					accept={UNIVERSAL_IMAGE_ACCEPT}
					class="hidden-file"
					onchange={(e) => handleUploadToLibrary((e.currentTarget as HTMLInputElement).files)}
				/>
				<button
					type="button"
					class="btn btn-primary"
					disabled={uploading || !token}
					onclick={() => uploadInput?.click()}
				>
					{uploading ? appState.t.processing : appState.t.libraryUploadBtn}
				</button>
				<button type="button" class="btn" disabled={loading} onclick={() => loadLibrary()}>
					🔄
				</button>
			</div>
		</div>

		{#if overview}
			{#if overview.isPersistent}
				<div class="plan-retention-banner pro">
					<span>{appState.t.libraryProNotice}</span>
					<span class="badge badge-ok">{appState.t.libraryPersistentLabel}</span>
				</div>
			{:else}
				<div class="plan-retention-banner free">
					<span>{appState.t.libraryFreeNotice}</span>
					{#if onUpgradeClick}
						<button type="button" class="btn btn-accent" onclick={onUpgradeClick}>
							⚡ {appState.t.upgradePaidCta}
						</button>
					{/if}
				</div>
			{/if}
		{/if}
	</section>

	{#if errorMsg}
		<div class="banner-err">⚠️ {errorMsg}</div>
	{/if}
	{#if infoMsg}
		<div class="banner-ok">✅ {infoMsg}</div>
	{/if}

	<!-- EXPLORADOR EM 2 PAINÉIS: ÁRVORE À ESQUERDA + VISUALIZADOR E DETALHES À DIREITA -->
	<div class="library-explorer-grid">
		<!-- PAINEL ESQUERDO: NAVEGADOR EM ÁRVORE -->
		<aside class="card library-tree-pane">
			<div class="tree-pane-header">
				<strong>🌳 {appState.t.libraryTreeTitle}</strong>
				<input
					type="search"
					class="tree-search"
					placeholder={appState.t.librarySearchPlaceholder}
					bind:value={searchQuery}
				/>
			</div>

			{#if loading && !overview}
				<div class="muted" style="padding: 1rem;">{appState.t.processing}</div>
			{:else if treeNodes.length === 0}
				<div class="tree-empty">
					<div style="font-size: 1.8rem;">📂</div>
					<strong>{appState.t.libraryEmptyTitle}</strong>
					<p class="muted" style="font-size: 0.8rem;">{appState.t.libraryEmptyHint}</p>
				</div>
			{:else}
				<div class="tree-root">
					{#each treeNodes as cat}
						<div class="tree-cat">
							<button
								type="button"
								class="tree-folder-btn"
								onclick={() => toggleCategory(cat.key)}
							>
								<span class="tree-caret">{expandedCategories[cat.key] ? '▾' : '▸'}</span>
								<span>{cat.icon} {cat.label}</span>
								<span class="tree-count">{cat.total}</span>
							</button>

							{#if expandedCategories[cat.key]}
								<div class="tree-children">
									{#each cat.subFolders as sub}
										{@const subId = `${cat.key}::${sub.name}`}
										<div class="tree-sub">
											<button
												type="button"
												class="tree-subfolder-btn"
												onclick={() => toggleSubFolder(cat.key, sub.name)}
											>
												<span class="tree-caret">{expandedSubFolders[subId] ? '▾' : '▸'}</span>
												<span>📁 {sub.name}</span>
												<span class="tree-count">{sub.items.length}</span>
											</button>

											{#if expandedSubFolders[subId]}
												<div class="tree-leaf-list">
													{#each sub.items as item}
														<div
															class="tree-leaf-row"
															class:active={selectedItem?.id === item.id}
															class:eviction-next={Boolean(item.willBeEvictedNext)}
															title={item.willBeEvictedNext ? appState.t.libraryEvictionTooltip : repairUtf8Text(item.title)}
														>
															<button
																type="button"
																class="tree-leaf-btn"
																onclick={() => (selectedItem = item)}
															>
																<span class="leaf-ico">{itemIcon(item)}</span>
																<span class="leaf-title">{repairUtf8Text(item.title)}</span>
																{#if item.willBeEvictedNext}
																	<span class="eviction-pill">
																		{appState.t.libraryEvictionBadge}
																	</span>
																{/if}
															</button>
															<div class="leaf-quick-actions">
																<button
																	type="button"
																	class="leaf-icon-btn"
																	title={item.isEcommerceKit ? appState.t.libraryDownloadZip : appState.t.libraryDownloadAsset}
																	onclick={(e) => {
																		e.stopPropagation();
																		void handleDownloadItem(item);
																	}}
																>
																	⬇️
																</button>
																<button
																	type="button"
																	class="leaf-icon-btn danger"
																	title={appState.t.libraryDeleteItem}
																	onclick={(e) => {
																		e.stopPropagation();
																		void handleDeleteItem(item);
																	}}
																>
																	🗑️
																</button>
															</div>
															{#if item.willBeEvictedNext}
																<div class="eviction-hover-tooltip" role="tooltip">
																	⚠️ {appState.t.libraryEvictionTooltip}
																</div>
															{/if}
														</div>
													{/each}
												</div>
											{/if}
										</div>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</aside>

		<!-- PAINEL DIREITO: VISUALIZADOR LATERAL + DETALHES DA ALTERAÇÃO -->
		<section class="card library-viewer-pane">
			{#if !selectedItem}
				<div class="viewer-empty">
					<div style="font-size: 2.2rem;">🖼️</div>
					<p class="muted">{appState.t.librarySelectItemHint}</p>
				</div>
			{:else}
				<div class="viewer-head">
					<div>
						<h3>{itemIcon(selectedItem)} {repairUtf8Text(selectedItem.title)}</h3>
						<div class="muted" style="font-size: 0.8rem;">
							{repairUtf8Text(selectedItem.folderName)} / {repairUtf8Text(selectedItem.subFolder)} · {formatDate(selectedItem.createdAtUtc)}
						</div>
					</div>

					<div class="viewer-actions">
						<button
							type="button"
							class="btn btn-primary"
							disabled={downloadingAsset}
							onclick={handleDownloadSelected}
						>
							{downloadingAsset
								? appState.t.processing
								: selectedItem.isEcommerceKit
									? appState.t.libraryDownloadZip
									: appState.t.libraryDownloadAsset}
						</button>

						{#if onReuseImageInSection && itemMediaKind(selectedItem) === 'image'}
							<div class="reuse-dropdown">
								<button
									type="button"
									class="btn btn-accent"
									onclick={() => (reuseMenuOpen = !reuseMenuOpen)}
								>
									{appState.t.libraryUseInProject} ▾
								</button>
								{#if reuseMenuOpen}
									<div class="reuse-popover card">
										<button type="button" onclick={() => handleReuseIn('ecommerce')}>
											🏪 {appState.t.railEcommerce}
										</button>
										<button type="button" onclick={() => handleReuseIn('recorte')}>
											✂️ {appState.t.railCrop}
										</button>
										<button type="button" onclick={() => handleReuseIn('ia-studio')}>
											✨ {appState.t.railAi}
										</button>
										<button type="button" onclick={() => handleReuseIn('formatos')}>
											🔄 {appState.t.railFormat}
										</button>
									</div>
								{/if}
							</div>
						{/if}

						<button type="button" class="btn btn-danger" onclick={handleDeleteSelected}>
							{appState.t.libraryDeleteItem}
						</button>
						{#if selectedItem.ownerHashShort}
							<div class="detail-chip">
								<span class="muted">🔐 {appState.t.libraryOwnerHashLabel}</span>
								<strong class="mono">#{selectedItem.ownerHashShort}</strong>
							</div>
						{/if}
					</div>
				</div>

				<!-- VISUALIZADOR PROTEGIDO (BLOQUEIA BOTÃO DIREITO / NOVA GUIA) -->
				{#if itemMediaKind(selectedItem) === 'image'}
					<div class="lib-transp-bar">
						<label class="lib-transp-toggle">
							<input type="checkbox" bind:checked={showTransparentBg} />
							<span>{appState.L('Ver fundo transparente', 'Show transparent background', 'Ver fondo transparente')}</span>
						</label>
					</div>
				{/if}
				<div
					class="viewer-stage"
					class:checkerboard={showTransparentBg && itemMediaKind(selectedItem) === 'image'}
					class:white-stage-bg={!showTransparentBg && itemMediaKind(selectedItem) === 'image'}
					oncontextmenu={(e) => e.preventDefault()}
					ondragstart={(e) => e.preventDefault()}
				>
					{#if loadingPreview}
						<div class="muted">{appState.t.processing}</div>
					{:else if itemMediaKind(selectedItem) === 'audio' && previewMediaUrl}
						<div class="internal-media-player">
							<div class="player-top-meta">
								<div class="player-cover-icon" class:is-playing={playerPlaying}>🎙️</div>
								<div class="player-track-info">
									<strong class="player-track-title">{selectedItem.title}</strong>
									<span class="stream-quality-pill">
										⚡ {appState.L('Streaming em baixa qualidade (prévia)', 'Low-quality streaming preview', 'Streaming en baja calidad (vista previa)')}
									</span>
								</div>
							</div>

							<audio
								bind:this={mediaEl}
								src={previewMediaUrl}
								preload="metadata"
								onplay={() => { playerPlaying = true; previewMediaError = false; }}
								onpause={() => { playerPlaying = false; }}
								onended={() => { playerPlaying = false; }}
								onwaiting={() => { playerBuffering = true; }}
								oncanplay={() => { playerBuffering = false; }}
								onloadedmetadata={(e) => {
									const el = e.currentTarget as HTMLAudioElement;
									playerDuration = Number.isFinite(el.duration) ? el.duration : 0;
								}}
								ontimeupdate={(e) => {
									const el = e.currentTarget as HTMLAudioElement;
									playerCurrentTime = el.currentTime || 0;
									if (!playerDuration && Number.isFinite(el.duration)) playerDuration = el.duration;
								}}
								onerror={() => { previewMediaError = true; playerPlaying = false; playerBuffering = false; }}
							></audio>

							{#if previewMediaError}
								<div class="player-error-box">
									⚠️ {appState.L('Não foi possível carregar a prévia deste áudio.', 'Could not load audio preview.', 'No se pudo cargar la vista previa de este audio.')}
								</div>
							{:else}
								<div class="player-controls-bar">
									<button
										type="button"
										class="player-play-btn"
										onclick={togglePlayerPlay}
										aria-label={playerPlaying ? appState.L('Pausar', 'Pause', 'Pausar') : appState.L('Reproduzir', 'Play', 'Reproducir')}
									>
										{#if playerBuffering}
											⏳
										{:else if playerPlaying}
											⏸️
										{:else}
											▶️
										{/if}
									</button>

									<div class="player-timeline-wrap">
										<input
											type="range"
											class="player-seek-range"
											min="0"
											max={playerDuration || 100}
											step="0.1"
											value={playerCurrentTime}
											oninput={seekPlayer}
											aria-label={appState.L('Progresso do áudio', 'Audio progress', 'Progreso del audio')}
										/>
										<div class="player-time-row mono">
											<span>{formatMediaTime(playerCurrentTime)}</span>
											<span>{formatMediaTime(playerDuration)}</span>
										</div>
									</div>

									<div class="player-volume-wrap">
										<button
											type="button"
											class="player-icon-btn"
											onclick={togglePlayerMute}
											aria-label={playerMuted ? appState.L('Ativar som', 'Unmute', 'Activar sonido') : appState.L('Silenciar', 'Mute', 'Silenciar')}
										>
											{playerMuted || playerVolume === 0 ? '🔇' : '🔊'}
										</button>
										<input
											type="range"
											class="player-vol-range"
											min="0"
											max="1"
											step="0.05"
											value={playerMuted ? 0 : playerVolume}
											oninput={changePlayerVolume}
											aria-label={appState.L('Volume', 'Volume', 'Volumen')}
										/>
									</div>
								</div>
							{/if}

							<small class="muted" style="display: block; margin-top: 0.45rem; font-size: 0.72rem;">
								{appState.L('Clique em Baixar Arquivo para obter o áudio original em alta qualidade.', 'Click Download File to get the original high-quality audio.', 'Haz clic en Descargar Archivo para obtener el audio original en alta calidad.')}
							</small>
						</div>
					{:else if itemMediaKind(selectedItem) === 'video' && previewMediaUrl}
						<div class="internal-media-player internal-video-player">
							<span class="stream-quality-pill" style="margin-bottom: 0.45rem;">
								⚡ {appState.L('Streaming em baixa qualidade (prévia)', 'Low-quality streaming preview', 'Streaming en baja calidad (vista previa)')}
							</span>

							<div class="player-video-frame" onclick={togglePlayerPlay} role="presentation">
								<video
									bind:this={mediaEl}
									src={previewMediaUrl}
									playsinline
									preload="metadata"
									disablepictureinpicture
									class="player-video-el"
									oncontextmenu={(e) => e.preventDefault()}
									onplay={() => { playerPlaying = true; previewMediaError = false; }}
									onpause={() => { playerPlaying = false; }}
									onended={() => { playerPlaying = false; }}
									onwaiting={() => { playerBuffering = true; }}
									oncanplay={() => { playerBuffering = false; }}
									onloadedmetadata={(e) => {
										const el = e.currentTarget as HTMLVideoElement;
										playerDuration = Number.isFinite(el.duration) ? el.duration : 0;
									}}
									ontimeupdate={(e) => {
										const el = e.currentTarget as HTMLVideoElement;
										playerCurrentTime = el.currentTime || 0;
										if (!playerDuration && Number.isFinite(el.duration)) playerDuration = el.duration;
									}}
									onerror={() => { previewMediaError = true; playerPlaying = false; playerBuffering = false; }}
								>
									<track kind="captions" />
								</video>
								{#if !playerPlaying && !previewMediaError}
									<div class="player-video-overlay-play">▶️</div>
								{/if}
							</div>

							{#if previewMediaError}
								<div class="player-error-box">
									⚠️ {appState.L('Não foi possível carregar a prévia deste vídeo.', 'Could not load video preview.', 'No se pudo cargar la vista previa de este video.')}
								</div>
							{:else}
								<div class="player-controls-bar" style="margin-top: 0.55rem;">
									<button
										type="button"
										class="player-play-btn"
										onclick={togglePlayerPlay}
										aria-label={playerPlaying ? appState.L('Pausar', 'Pause', 'Pausar') : appState.L('Reproduzir', 'Play', 'Reproducir')}
									>
										{#if playerBuffering}
											⏳
										{:else if playerPlaying}
											⏸️
										{:else}
											▶️
										{/if}
									</button>

									<div class="player-timeline-wrap">
										<input
											type="range"
											class="player-seek-range"
											min="0"
											max={playerDuration || 100}
											step="0.1"
											value={playerCurrentTime}
											oninput={seekPlayer}
											aria-label={appState.L('Progresso do vídeo', 'Video progress', 'Progreso del video')}
										/>
										<div class="player-time-row mono">
											<span>{formatMediaTime(playerCurrentTime)}</span>
											<span>{formatMediaTime(playerDuration)}</span>
										</div>
									</div>

									<div class="player-volume-wrap">
										<button
											type="button"
											class="player-icon-btn"
											onclick={togglePlayerMute}
											aria-label={playerMuted ? appState.L('Ativar som', 'Unmute', 'Activar sonido') : appState.L('Silenciar', 'Mute', 'Silenciar')}
										>
											{playerMuted || playerVolume === 0 ? '🔇' : '🔊'}
										</button>
										<input
											type="range"
											class="player-vol-range"
											min="0"
											max="1"
											step="0.05"
											value={playerMuted ? 0 : playerVolume}
											oninput={changePlayerVolume}
											aria-label={appState.L('Volume', 'Volume', 'Volumen')}
										/>
									</div>
								</div>
							{/if}

							<small class="muted" style="display: block; margin-top: 0.4rem; font-size: 0.72rem;">
								{appState.L('Clique em Baixar Arquivo para obter o vídeo original em alta qualidade.', 'Click Download File to get the original high-quality video.', 'Haz clic en Descargar Archivo para obtener el video original en alta calidad.')}
							</small>
						</div>
					{:else if previewBlob}
						<ProtectedPreviewCanvas
							blob={previewBlob}
							alt={selectedItem.title}
							maxHeight={380}
						/>
					{:else if previewMediaError && (itemMediaKind(selectedItem) === 'audio' || itemMediaKind(selectedItem) === 'video')}
						<div class="internal-media-player">
							<div class="player-error-box">
								⚠️ {appState.L('Não foi possível carregar a prévia desta mídia no momento. Use o botão Baixar Arquivo para obter o original.', 'Could not load media preview right now. Use Download File to get the original.', 'No se pudo cargar la vista previa de este medio en este momento. Usa Descargar Archivo para obtener el original.')}
							</div>
						</div>
					{:else}
						<div class="muted">📦 {selectedItem.assetFileName}</div>
					{/if}
				</div>

				{#if selectedItem.willBeEvictedNext}
					<div class="eviction-viewer-banner" title={appState.t.libraryEvictionTooltip}>
						⚠️ {appState.t.libraryEvictionTooltip}
					</div>
				{/if}

				{#if selectedItem.isEcommerceKit}
					<div class="ecom-kit-note">
						📦 {appState.t.libraryEcommerceZipNote}
					</div>
				{/if}

				<!-- DETALHES DA ALTERAÇÃO (SEM TAMANHO EM DISCO) -->
				<div class="details-panel">
					<h4>📝 {appState.t.libraryDetailsTitle}</h4>
					<p class="details-desc">{repairUtf8Text(selectedItem.changeDetails)}</p>

					<div class="details-grid">
						<div class="detail-chip">
							<span class="muted">{appState.L('Pasta', 'Folder', 'Carpeta')}</span>
							<strong>{repairUtf8Text(selectedItem.folderName)} / {repairUtf8Text(selectedItem.subFolder)}</strong>
						</div>
						<div class="detail-chip">
							<span class="muted">{appState.L('Operação', 'Operation', 'Operación')}</span>
							<strong class="mono">{selectedItem.operationType}</strong>
						</div>
						{#if selectedItem.width && selectedItem.height}
							<div class="detail-chip">
								<span class="muted">{appState.L('Dimensões', 'Dimensions', 'Dimensiones')}</span>
								<strong class="mono">{selectedItem.width} × {selectedItem.height} px</strong>
							</div>
						{/if}
						<div class="detail-chip">
							<span class="muted">{appState.L('Retenção', 'Retention', 'Retención')}</span>
							{#if selectedItem.expiresAtUtc}
								<strong class="warn-txt">
									⏳ {appState.t.libraryExpiresInDays} {selectedItem.daysRemaining ?? 30}d
								</strong>
							{:else}
								<strong class="ok-txt">♾️ {appState.t.libraryPersistentLabel}</strong>
							{/if}
						</div>
						{#if selectedItem.ownerHashShort}
							<div class="detail-chip">
								<span class="muted">🔐 {appState.t.libraryOwnerHashLabel}</span>
								<strong class="mono">#{selectedItem.ownerHashShort}</strong>
							</div>
						{/if}
					</div>
				</div>
			{/if}
		</section>
	</div>
</div>

<style>
	.lib-transp-bar {
		display: flex;
		justify-content: flex-end;
		margin-bottom: 0.35rem;
	}
	.lib-transp-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--text-muted);
		cursor: pointer;
		user-select: none;
	}
	.lib-transp-toggle input[type='checkbox'] {
		width: 14px;
		height: 14px;
		margin: 0;
		cursor: pointer;
	}
	.white-stage-bg {
		background: #ffffff !important;
	}
	.hidden-file {
		display: none;
	}

	.library-shell {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.library-header-card {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.plan-retention-banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.7rem 0.95rem;
		border-radius: 12px;
		font-size: 0.84rem;
		font-weight: 600;
	}

	.plan-retention-banner.free {
		background: color-mix(in srgb, #f59e0b 14%, var(--surface-2));
		border: 1px solid color-mix(in srgb, #f59e0b 45%, var(--border));
		color: var(--text);
	}

	.plan-retention-banner.pro {
		background: color-mix(in srgb, #10b981 12%, var(--surface-2));
		border: 1px solid color-mix(in srgb, #10b981 40%, var(--border));
		color: var(--text);
	}

	.library-explorer-grid {
		display: grid;
		grid-template-columns: 310px minmax(0, 1fr);
		gap: 1rem;
		align-items: start;
	}

	.library-tree-pane {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 0.95rem;
		max-height: 760px;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--brand-primary) color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
	}

	.library-tree-pane::-webkit-scrollbar,
	.library-shell ::-webkit-scrollbar {
		width: 8px;
		height: 8px;
	}

	.library-tree-pane::-webkit-scrollbar-track,
	.library-shell ::-webkit-scrollbar-track {
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		border-radius: 999px;
		margin: 6px 0;
	}

	.library-tree-pane::-webkit-scrollbar-thumb,
	.library-shell ::-webkit-scrollbar-thumb {
		background: var(--brand-gradient);
		border-radius: 999px;
		border: 2px solid transparent;
		background-clip: content-box;
		min-height: 36px;
	}

	.library-tree-pane::-webkit-scrollbar-thumb:hover,
	.library-shell ::-webkit-scrollbar-thumb:hover {
		background: color-mix(in srgb, var(--brand-accent) 40%, var(--brand-primary));
		border: 1px solid transparent;
		background-clip: content-box;
	}

	.tree-pane-header {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.tree-search {
		width: 100%;
		padding: 0.5rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 0.83rem;
	}

	.tree-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.45rem;
		padding: 1.5rem 0.75rem;
	}

	.tree-root {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.tree-folder-btn,
	.tree-subfolder-btn,
	.tree-leaf-btn {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		border: 1px solid transparent;
		background: transparent;
		color: var(--text);
		border-radius: 9px;
		padding: 0.42rem 0.55rem;
		cursor: pointer;
		text-align: left;
		font-size: 0.84rem;
		transition: background 0.12s ease, border-color 0.12s ease;
	}

	.tree-folder-btn {
		font-weight: 700;
		background: var(--surface-2);
	}

	.tree-subfolder-btn {
		font-weight: 600;
		font-size: 0.81rem;
		color: var(--text-muted);
	}

	.tree-folder-btn:hover,
	.tree-subfolder-btn:hover,
	.tree-leaf-btn:hover {
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
	}

	.tree-leaf-btn.active {
		background: color-mix(in srgb, var(--brand-primary) 18%, var(--surface-2));
		border-color: var(--brand-primary);
		font-weight: 700;
	}

	.tree-caret {
		width: 14px;
		display: inline-block;
		color: var(--text-muted);
		flex-shrink: 0;
	}

	.tree-count {
		margin-left: auto;
		font-size: 0.72rem;
		padding: 0.1rem 0.42rem;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-muted);
	}

	.tree-children {
		padding-left: 0.85rem;
		margin-top: 0.2rem;
		border-left: 1px dashed var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.tree-leaf-list {
		padding-left: 0.9rem;
		margin-top: 0.15rem;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.tree-leaf-row {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.2rem;
		border: 1px solid transparent;
		border-radius: 9px;
		transition: background 0.12s ease, border-color 0.12s ease;
	}

	.tree-leaf-row:hover {
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
	}

	.tree-leaf-row.active {
		background: color-mix(in srgb, var(--brand-primary) 18%, var(--surface-2));
		border-color: var(--brand-primary);
	}

	.tree-leaf-row.eviction-next {
		border: 1px dashed #f59e0b;
		background: color-mix(in srgb, #f59e0b 12%, var(--surface-2));
	}

	.tree-leaf-btn {
		flex: 1;
		min-width: 0;
		align-items: flex-start;
		padding: 0.4rem 0.45rem;
		background: transparent;
		border: none;
	}

	.eviction-pill {
		margin-left: auto;
		flex-shrink: 0;
		font-size: 0.68rem;
		font-weight: 700;
		padding: 0.1rem 0.4rem;
		border-radius: 999px;
		background: rgba(245, 158, 11, 0.22);
		color: #f59e0b;
		border: 1px solid rgba(245, 158, 11, 0.5);
	}

	.leaf-quick-actions {
		display: flex;
		align-items: center;
		gap: 0.15rem;
		padding-right: 0.25rem;
		flex-shrink: 0;
	}

	.leaf-icon-btn {
		border: none;
		background: transparent;
		cursor: pointer;
		font-size: 0.78rem;
		padding: 0.2rem 0.28rem;
		border-radius: 6px;
		opacity: 0.72;
		transition: opacity 0.12s ease, background 0.12s ease;
	}

	.leaf-icon-btn:hover {
		opacity: 1;
		background: var(--surface);
	}

	.leaf-icon-btn.danger:hover {
		background: rgba(239, 68, 68, 0.18);
	}

	.eviction-hover-tooltip {
		display: none;
		position: absolute;
		left: 0;
		right: 0;
		bottom: calc(100% + 6px);
		z-index: 40;
		padding: 0.5rem 0.65rem;
		border-radius: 9px;
		background: #1f2937;
		color: #fef3c7;
		border: 1px solid #f59e0b;
		font-size: 0.74rem;
		line-height: 1.35;
		box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45);
		pointer-events: none;
	}

	.tree-leaf-row.eviction-next:hover .eviction-hover-tooltip {
		display: block;
	}

	.eviction-viewer-banner {
		padding: 0.65rem 0.9rem;
		border-radius: 10px;
		background: color-mix(in srgb, #f59e0b 14%, var(--surface-2));
		border: 1px dashed #f59e0b;
		font-size: 0.82rem;
		font-weight: 600;
	}

	.leaf-ico {
		flex-shrink: 0;
	}

	.leaf-title {
		white-space: normal;
		overflow-wrap: anywhere;
		word-break: break-word;
		line-height: 1.3;
		text-align: left;
		min-width: 0;
	}

	.library-viewer-pane {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		min-height: 480px;
		min-width: 0;
		max-width: 100%;
	}

	.viewer-empty {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		padding: 3rem 1rem;
		text-align: center;
	}

	.viewer-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		min-width: 0;
		max-width: 100%;
	}

	.viewer-head > div {
		min-width: 0;
		max-width: 100%;
	}

	.viewer-head h3,
	.viewer-head .muted {
		overflow-wrap: anywhere;
		word-break: break-word;
		white-space: normal;
		line-height: 1.35;
	}

	.viewer-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		align-items: center;
	}

	.reuse-dropdown {
		position: relative;
	}

	.reuse-popover {
		position: absolute;
		right: 0;
		top: calc(100% + 6px);
		z-index: 30;
		min-width: 170px;
		padding: 0.35rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		box-shadow: 0 14px 30px rgba(0, 0, 0, 0.35);
	}

	.reuse-popover button {
		text-align: left;
		padding: 0.48rem 0.65rem;
		border-radius: 8px;
		border: none;
		background: transparent;
		color: var(--text);
		font-size: 0.84rem;
		font-weight: 600;
		cursor: pointer;
	}

	.reuse-popover button:hover {
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
	}

	.viewer-stage {
		min-height: 290px;
		border-radius: 14px;
		border: 1px solid var(--border);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		overflow: hidden;
	}

	.ecom-kit-note {
		padding: 0.6rem 0.85rem;
		border-radius: 10px;
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 30%, var(--border));
		font-size: 0.82rem;
	}

	.details-panel {
		padding: 0.9rem 1rem;
		border-radius: 14px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.details-panel h4 {
		margin: 0;
		font-size: 0.92rem;
	}

	.details-desc {
		margin: 0;
		font-size: 0.86rem;
		color: var(--text);
		line-height: 1.45;
		overflow-wrap: anywhere;
		word-break: break-word;
	}

	.details-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
		gap: 0.6rem;
	}

	.detail-chip {
		padding: 0.5rem 0.7rem;
		border-radius: 10px;
		background: var(--surface);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		font-size: 0.8rem;
	}

	.ok-txt {
		color: #10b981;
	}

	.warn-txt {
		color: #f59e0b;
	}

	.btn-danger {
		border-color: color-mix(in srgb, #ef4444 45%, var(--border));
		color: #ef4444;
	}

	.internal-media-player {
		width: 100%;
		max-width: 520px;
		padding: 1.1rem 1.25rem;
		border-radius: 14px;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.65rem;
		text-align: center;
	}
	.internal-video-player {
		max-width: 640px;
		padding: 0.85rem 1rem;
	}
	.player-top-meta {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 0.85rem;
		text-align: left;
	}
	.player-cover-icon {
		width: 52px;
		height: 52px;
		border-radius: 14px;
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 35%, var(--border));
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.6rem;
		flex-shrink: 0;
		transition: transform 0.25s ease;
	}
	.player-cover-icon.is-playing {
		transform: scale(1.06);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--brand-primary) 22%, transparent);
	}
	.player-track-info {
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.3rem;
	}
	.player-track-title {
		font-size: 0.92rem;
		white-space: normal;
		overflow-wrap: anywhere;
		word-break: break-word;
		line-height: 1.32;
		max-width: 100%;
	}
	.player-controls-bar {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 0.65rem;
		padding: 0.55rem 0.75rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.player-play-btn {
		width: 40px;
		height: 40px;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--brand-primary) 45%, var(--border));
		background: color-mix(in srgb, var(--brand-primary) 18%, var(--surface));
		color: var(--text);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 1rem;
		flex-shrink: 0;
		transition: transform 0.12s ease, background 0.15s ease;
	}
	.player-play-btn:hover {
		background: color-mix(in srgb, var(--brand-primary) 28%, var(--surface));
		transform: scale(1.04);
	}
	.player-timeline-wrap {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.player-seek-range,
	.player-vol-range {
		width: 100%;
		accent-color: var(--brand-primary);
		cursor: pointer;
	}
	.player-time-row {
		display: flex;
		justify-content: space-between;
		font-size: 0.7rem;
		color: var(--muted);
	}
	.player-volume-wrap {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		width: 96px;
		flex-shrink: 0;
	}
	.player-icon-btn {
		border: none;
		background: transparent;
		cursor: pointer;
		font-size: 0.95rem;
		padding: 0.15rem;
		color: var(--text);
	}
	.player-video-frame {
		position: relative;
		width: 100%;
		border-radius: 10px;
		overflow: hidden;
		background: #000;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.player-video-el {
		width: 100%;
		max-width: 100%;
		max-height: 360px;
		display: block;
	}
	.player-video-overlay-play {
		position: absolute;
		width: 58px;
		height: 58px;
		border-radius: 999px;
		background: rgba(15, 23, 42, 0.72);
		border: 2px solid rgba(255, 255, 255, 0.75);
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.5rem;
		pointer-events: none;
	}
	.player-error-box {
		width: 100%;
		padding: 0.65rem 0.85rem;
		border-radius: 10px;
		background: color-mix(in srgb, #ef4444 12%, var(--surface-2));
		border: 1px solid color-mix(in srgb, #ef4444 35%, var(--border));
		font-size: 0.8rem;
		color: #ef4444;
	}
	.stream-quality-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.22rem 0.65rem;
		border-radius: 999px;
		font-size: 0.72rem;
		font-weight: 700;
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 42%, var(--border));
		color: var(--text);
	}

	@media (max-width: 900px) {
		.library-explorer-grid {
			grid-template-columns: 1fr;
		}
		.library-tree-pane {
			max-height: 320px;
		}
	}
</style>
