<script lang="ts">
	import { api, toUserSafeError, type UserLibraryItemDto } from '$lib/api';
	import { appState } from '$lib/stores.svelte';
	import { UNIVERSAL_IMAGE_ACCEPT, normalizeSpecialImageFile } from '$lib/localThumbnailCache';
	import AutoGrowPromptBox from './AutoGrowPromptBox.svelte';

	export type ImageElementsTab = 'local' | 'library' | 'elements' | 'ai';

	interface ElementItem {
		id: string;
		title: string;
		thumbUrl: string;
		fullUrl: string;
		width: number;
		height: number;
	}

	let {
		open = $bindable(false),
		initialTab = 'local',
		token = null,
		onSelectFile
	}: {
		open: boolean;
		initialTab?: ImageElementsTab;
		token: string | null;
		onSelectFile: (
			file: File,
			meta?: { isElement?: boolean; isFrame?: boolean; backgroundRemoved?: boolean; label?: string }
		) => void | Promise<void>;
	} = $props();

	let activeTab = $state<ImageElementsTab>('local');
	let wasOpen = false;
	let mobileSubViewActive = $state(false);
	let localInputEl = $state<HTMLInputElement | null>(null);
	let localDragging = $state(false);
	let localAutoCutout = $state(false);

	function isMobileViewport(): boolean {
		return typeof window !== 'undefined' && window.innerWidth <= 900;
	}

	// --- Aba Biblioteca (Imagens salvas na conta do usuário) ---
	let libItems = $state<UserLibraryItemDto[]>([]);
	let libThumbUrls = $state<Record<string, string>>({});
	let libLoading = $state(false);
	let libLoadedOnce = $state(false);
	let libSearch = $state('');
	let libPickingId = $state<string | null>(null);

	let filteredLibItems = $derived.by(() => {
		const q = libSearch.trim().toLowerCase();
		const imagesOnly = libItems.filter((it) => {
			const fmt = (it.format || '').toLowerCase();
			const ct = (it.contentType || '').toLowerCase();
			return !ct.startsWith('audio/') && !ct.startsWith('video/') && !['mp3', 'wav', 'ogg', 'm4a', 'mp4', 'webm', 'mov', 'zip'].includes(fmt);
		});
		if (!q) return imagesOnly;
		return imagesOnly.filter(
			(i) =>
				i.title.toLowerCase().includes(q) ||
				i.folderName.toLowerCase().includes(q) ||
				i.subFolder.toLowerCase().includes(q)
		);
	});

	async function loadLibraryImages(force = false) {
		const activeTok = token || appState.token;
		if (!activeTok) {
			modalError = appState.t.authRequiredBanner;
			return;
		}
		if (libLoading || (libLoadedOnce && !force)) return;
		libLoading = true;
		modalError = null;
		try {
			const data = await api.getMyLibrary(activeTok);
			libItems = data.items ?? [];
			libLoadedOnce = true;
			const imageItems = libItems.filter((it) => {
				const ct = (it.contentType || '').toLowerCase();
				return !ct.startsWith('audio/') && !ct.startsWith('video/');
			});
			for (const item of imageItems.slice(0, 30)) {
				if (libThumbUrls[item.id]) continue;
				try {
					const svc = item.thumbnailStorageKey.startsWith('library/')
						? 'library'
						: item.sourceService;
					const blob = await api.fetchLibraryAssetBlob(activeTok, svc, item.thumbnailStorageKey);
					libThumbUrls = { ...libThumbUrls, [item.id]: URL.createObjectURL(blob) };
				} catch {
					// ignora miniatura individual indisponível
				}
			}
		} catch (e) {
			modalError = toUserSafeError(e, appState.locale);
		} finally {
			libLoading = false;
		}
	}

	async function pickLibraryImage(item: UserLibraryItemDto) {
		const activeTok = token || appState.token;
		if (!activeTok || libPickingId) return;
		libPickingId = item.id;
		modalError = null;
		try {
			const svc = item.storageKey.startsWith('library/') ? 'library' : item.sourceService;
			const blob = await api.fetchLibraryAssetBlob(activeTok, svc, item.storageKey);
			const ext = (item.format || 'png').replace(/^\./, '').toLowerCase();
			const safeName = `${(item.title || 'imagem').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.${ext}`;
			const file = new File([blob], safeName, { type: blob.type || item.contentType || 'image/png' });
			await onSelectFile(file, {
				isElement: false,
				backgroundRemoved: false,
				label: item.title || safeName
			});
			open = false;
		} catch (e) {
			modalError = toUserSafeError(e, appState.locale);
		} finally {
			libPickingId = null;
		}
	}

	// --- Aba Elementos (Pixabay Vetores & Ilustrações Transparentes) ---
	interface ElementCategory {
		id: string;
		labelPt: string;
		labelEn: string;
		labelEs: string;
		query: string;
	}

	const ELEMENT_CATEGORIES: ElementCategory[] = [
		{
			id: 'hats',
			labelPt: '🎩 Chapéus & Acessórios',
			labelEn: '🎩 Hats & Accessories',
			labelEs: '🎩 Sombreros y Accesorios',
			query: 'hat'
		},
		{
			id: 'glasses',
			labelPt: '🕶️ Óculos & Estilo',
			labelEn: '🕶️ Glasses & Style',
			labelEs: '🕶️ Gafas y Estilo',
			query: 'glasses'
		},
		{
			id: 'crown',
			labelPt: '👑 Coroas & Realeza',
			labelEn: '👑 Crowns & Royalty',
			labelEs: '👑 Coronas y Realeza',
			query: 'crown'
		},
		{
			id: 'badges',
			labelPt: '🏷️ Selos, Ofertas & Promoções',
			labelEn: '🏷️ Badges, Offers & Promos',
			labelEs: '🏷️ Sellos, Ofertas y Promos',
			query: 'sale'
		},
		{
			id: 'arrows',
			labelPt: '➡️ Setas & Ponteiros',
			labelEn: '➡️ Arrows & Pointers',
			labelEs: '➡️ Flechas y Punteros',
			query: 'arrow'
		},
		{
			id: 'frames',
			labelPt: '🖼️ Molduras, Bordas & Banners',
			labelEn: '🖼️ Frames, Borders & Banners',
			labelEs: '🖼️ Marcos, Bordes y Banners',
			query: 'frame'
		},
		{
			id: 'effects',
			labelPt: '✨ Estrelas, Brilhos & Efeitos',
			labelEn: '✨ Stars, Sparkles & Effects',
			labelEs: '✨ Estrellas, Brillos y Efectos',
			query: 'star'
		},
		{
			id: 'fire',
			labelPt: '🔥 Fogo, Raios & Energia',
			labelEn: '🔥 Fire, Lightning & Energy',
			labelEs: '🔥 Fuego, Rayos y Energía',
			query: 'fire'
		},
		{
			id: 'scene',
			labelPt: '🌴 Flores, Natureza & Cenário',
			labelEn: '🌴 Flowers, Nature & Scene',
			labelEs: '🌴 Flores, Naturaleza y Escenario',
			query: 'flower'
		},
		{
			id: 'party',
			labelPt: '🎉 Festas, Balões & Presentes',
			labelEn: '🎉 Party, Balloons & Gifts',
			labelEs: '🎉 Fiestas, Globos y Regalos',
			query: 'balloon'
		},
		{
			id: 'food',
			labelPt: '🍔 Comidas, Bebidas & Delivery',
			labelEn: '🍔 Food, Drinks & Delivery',
			labelEs: '🍔 Comidas, Bebidas y Delivery',
			query: 'food'
		},
		{
			id: 'animals',
			labelPt: '🐾 Animais & Pets',
			labelEn: '🐾 Animals & Pets',
			labelEs: '🐾 Animales y Mascotas',
			query: 'animal'
		},
		{
			id: 'business',
			labelPt: '💼 Negócios, Finanças & E-commerce',
			labelEn: '💼 Business, Finance & E-commerce',
			labelEs: '💼 Negocios, Finanzas y E-commerce',
			query: 'business'
		},
		{
			id: 'social',
			labelPt: '🎵 Música, Vídeo & Redes Sociais',
			labelEn: '🎵 Music, Video & Social Media',
			labelEs: '🎵 Música, Video y Redes Sociales',
			query: 'music'
		},
		{
			id: 'sports',
			labelPt: '⚽ Esportes, Troféus & Jogos',
			labelEn: '⚽ Sports, Trophies & Games',
			labelEs: '⚽ Deportes, Trofeos y Juegos',
			query: 'trophy'
		},
		{
			id: 'love',
			labelPt: '❤️ Corações & Emoções',
			labelEn: '❤️ Hearts & Emotions',
			labelEs: '❤️ Corazones y Emociones',
			query: 'heart'
		}
	];

	let activeCategory = $state<string>('hats');
	let elementQuery = $state('');
	let elementResults = $state<ElementItem[]>([]);
	let elementPage = $state(1);
	let elementTotal = $state(0);
	let brokenIds = $state<Record<string, boolean>>({});
	let loadingElements = $state(false);
	let pickingElementId = $state<string | null>(null);
	let elementAutoCutout = $state(false);

	// --- Aba IA ---
	let aiPrompt = $state('');
	let aiRemoveBg = $state(true);
	let generatingAi = $state(false);
	let modalError = $state<string | null>(null);

	let isPaidPlan = $derived(appState.user?.planTier === 'Paid' || appState.user?.planTier === 'Admin');

	function pixabayLang(): string {
		if (appState.locale === 'pt-BR') return 'pt';
		if (appState.locale === 'es-419') return 'es';
		return 'en';
	}

	// Só sincroniza a aba inicial quando o modal ABRE (nunca reinicia a aba ao digitar na busca!)
	$effect(() => {
		if (open && !wasOpen) {
			wasOpen = true;
			activeTab = initialTab;
			mobileSubViewActive = false;
			modalError = null;
			if (initialTab === 'elements' && elementResults.length === 0) {
				void fetchPixabayElements(1, false);
			}
		} else if (!open && wasOpen) {
			wasOpen = false;
		}
	});

	async function fetchPixabayElements(page = 1, append = false) {
		const cat = ELEMENT_CATEGORIES.find((c) => c.id === activeCategory) ?? ELEMENT_CATEGORIES[0];
		const q = elementQuery.trim() || cat.query;
		loadingElements = true;
		modalError = null;
		if (!append) {
			brokenIds = {};
		}
		try {
			const res = await api.searchStockGallery(token ?? appState.token, {
				query: q,
				page,
				perPage: 24,
				transparentOnly: true,
				lang: elementQuery.trim() ? pixabayLang() : 'en',
				imageType: 'elements'
			});
			const mapped: ElementItem[] = (res.items ?? []).map((it) => ({
				id: it.id,
				title: it.title,
				thumbUrl: it.thumbUrl,
				fullUrl: it.fullUrl,
				width: it.width,
				height: it.height
			}));
			elementPage = page;
			elementTotal = res.totalResults ?? mapped.length;
			elementResults = append ? [...elementResults, ...mapped] : mapped;
		} catch (e) {
			modalError = toUserSafeError(e, appState.locale);
		} finally {
			loadingElements = false;
		}
	}

	async function pickPixabayElement(item: ElementItem) {
		if (!token) {
			modalError = appState.t.authRequiredBanner;
			return;
		}
		pickingElementId = item.id;
		modalError = null;
		try {
			const safeBase = (item.title.split(',')[0] || 'elemento')
				.trim()
				.replace(/[^a-z0-9_-]/gi, '_')
				.slice(0, 32);
			const imported = await api.importStockGalleryImage(token, {
				imageUrl: item.fullUrl,
				fileName: `${safeBase || 'elemento'}.png`,
				removeBackground: elementAutoCutout
			});
			if (elementAutoCutout) {
				await appState.chargeDirectOperationCredits(
					'ai.remove_background_local',
					2,
					'Recorte de fundo em Elemento IA'
				);
			}
			const detectedFrame =
				activeCategory === 'frames' ||
				/\b(frame|frames|moldura|molduras|border|borders|marco|marcos)\b/i.test(item.title);
			await onSelectFile(imported.file, {
				isElement: true,
				isFrame: detectedFrame,
				backgroundRemoved: true,
				label: item.title.split(',')[0]?.trim() || 'Elemento'
			});
			open = false;
		} catch (e) {
			modalError = toUserSafeError(e, appState.locale);
		} finally {
			pickingElementId = null;
		}
	}

	async function handleLocalFile(file: File | undefined | null) {
		if (!file) return;
		modalError = null;
		try {
			const safeFile = await normalizeSpecialImageFile(file, token ?? appState.token);
			await onSelectFile(safeFile, { isElement: false, backgroundRemoved: !localAutoCutout });
			open = false;
		} catch (e) {
			modalError = toUserSafeError(e, appState.locale);
		}
	}

	async function handleGenerateAiElement() {
		if (!token) {
			modalError = appState.t.authRequiredBanner;
			return;
		}
		const prompt = aiPrompt.trim();
		if (!prompt) {
			modalError = appState.L(
				'Descreva a imagem ou elemento que deseja criar com IA.',
				'Describe the image or element you want to create with AI.',
				'Describe la imagen o elemento que deseas crear con IA.'
			);
			return;
		}
		if ((appState.user?.creditBalance ?? 0) < 5) {
			modalError = appState.L(
				'Saldo insuficiente: gerar imagem com IA consome 5 créditos.',
				'Insufficient balance: generating an AI image costs 5 credits.',
				'Saldo insuficiente: generar una imagen con IA consume 5 créditos.'
			);
			return;
		}
		generatingAi = true;
		modalError = null;
		try {
			const res = await api.generateAiLayerImage(token, {
				prompt,
				layerType: 'subject',
				width: 768,
				height: 768,
				removeBackground: aiRemoveBg,
				imageProvider: 'gemini',
				qualityTier: isPaidPlan ? 'pro' : 'draft'
			});
			const file = new File([res.blob], res.fileName || 'elemento_ia.png', {
				type: res.contentType || 'image/png'
			});
			await appState.chargeDirectOperationCredits(
				'ai.flyers_studio',
				5,
				`Elemento/Imagem IA (Google Gemini): ${prompt.slice(0, 32)}`
			);
			await onSelectFile(file, {
				isElement: false,
				backgroundRemoved: true,
				label: prompt.slice(0, 26)
			});
			aiPrompt = '';
			open = false;
		} catch (e) {
			modalError = toUserSafeError(e, appState.locale);
		} finally {
			generatingAi = false;
		}
	}
</script>

{#if open}
	<div
		class="ie-backdrop"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => e.target === e.currentTarget && (open = false)}
		onkeydown={(e) => e.key === 'Escape' && (open = false)}
	>
		<div class="ie-modal card" class:mobile-subview-open={mobileSubViewActive}>
			<!-- Input de arquivo sempre montado para disparo síncrono imediato no clique mobile -->
			<input
				bind:this={localInputEl}
				type="file"
				accept={UNIVERSAL_IMAGE_ACCEPT}
				style="display: none;"
				onchange={(e) => {
					const f = (e.currentTarget as HTMLInputElement).files?.[0];
					void handleLocalFile(f);
					(e.currentTarget as HTMLInputElement).value = '';
				}}
			/>

			<div class="ie-mobile-back-bar">
				<button
					type="button"
					class="btn btn-secondary ie-mobile-back-btn"
					onclick={() => {
						mobileSubViewActive = false;
						modalError = null;
					}}
				>
					← {appState.L('Retornar', 'Back', 'Volver')}
				</button>
				<button type="button" class="btn" onclick={() => (open = false)}>✕</button>
			</div>

			<div class="ie-head">
				<div>
					<h3>
						{#if activeTab === 'library'}
							📚 {appState.L('Carregar da Biblioteca', 'Load from Library', 'Cargar desde la Biblioteca')}
						{:else if activeTab === 'elements'}
							🧩 {appState.L('Elementos — Vetores & Ilustrações Transparentes', 'Elements — Transparent Vectors & Illustrations', 'Elementos — Vectores e Ilustraciones Transparentes')}
						{:else if activeTab === 'ai'}
							✨ {appState.L('Adicionar Imagem com IA', 'Add Image with AI', 'Agregar Imagen con IA')}
						{:else}
							🖼️ {appState.L('Adicionar Imagem ou Elemento', 'Add Image or Element', 'Agregar Imagen o Elemento')}
						{/if}
					</h3>
					<span class="muted" style="font-size: 0.78rem;">
						{appState.L(
							'Carregue do dispositivo, escolha vetores e ilustrações transparentes ou crie sob medida com IA.',
							'Upload from device, pick transparent vectors & illustrations, or generate custom art with AI.',
							'Sube desde tu dispositivo, elige vectores e ilustraciones transparentes o genera arte a medida con IA.'
						)}
					</span>
				</div>
				<button type="button" class="btn" onclick={() => (open = false)}>✕</button>
			</div>

			<div class="ie-tabs">
				<button
					type="button"
					class="ie-tab"
					class:active={activeTab === 'local'}
					onclick={() => {
						activeTab = 'local';
						modalError = null;
						mobileSubViewActive = true;
						if (isMobileViewport()) {
							localInputEl?.click();
						}
					}}
				>
					📤 {appState.L('Carregar Local', 'Upload Local', 'Subir Local')}
				</button>
				<button
					type="button"
					class="ie-tab"
					class:active={activeTab === 'library'}
					onclick={() => {
						activeTab = 'library';
						modalError = null;
						mobileSubViewActive = true;
						void loadLibraryImages();
					}}
				>
					📚 {appState.L('Biblioteca', 'Library', 'Biblioteca')}
				</button>
				<button
					type="button"
					class="ie-tab"
					class:active={activeTab === 'elements'}
					onclick={() => {
						activeTab = 'elements';
						modalError = null;
						mobileSubViewActive = true;
						if (elementResults.length === 0) void fetchPixabayElements(1, false);
					}}
				>
					🧩 {appState.L('Elementos', 'Elements', 'Elementos')}
				</button>
				<button
					type="button"
					class="ie-tab"
					class:active={activeTab === 'ai'}
					onclick={() => {
						activeTab = 'ai';
						modalError = null;
						mobileSubViewActive = true;
					}}
				>
					✨ {appState.L('Adicionar por IA', 'Add with AI', 'Agregar con IA')}
				</button>
			</div>

			{#if modalError}
				<div class="banner-err" style="margin-bottom: 0.5rem;">⚠️ {modalError}</div>
			{/if}

			{#if activeTab === 'local'}
				<div class="ie-body">
					<div
						class="ie-dropzone"
						class:dragging={localDragging}
						role="button"
						tabindex="0"
						ondragover={(e) => {
							e.preventDefault();
							localDragging = true;
						}}
						ondragleave={() => (localDragging = false)}
						ondrop={(e) => {
							e.preventDefault();
							localDragging = false;
							void handleLocalFile(e.dataTransfer?.files?.[0]);
						}}
						onclick={() => localInputEl?.click()}
						onkeydown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								localInputEl?.click();
							}
						}}
					>
						<span style="font-size: 2.2rem;">📤</span>
						<strong>
							{appState.L(
								'Clique ou arraste uma imagem do seu dispositivo',
								'Click or drag an image from your device',
								'Haz clic o arrastra una imagen desde tu dispositivo'
							)}
						</strong>
						<span class="muted">PNG, JPG, WebP, GIF, AVIF, SVG</span>
					</div>

					<label class="ie-check">
						<input type="checkbox" bind:checked={localAutoCutout} style="width: auto;" />
						<span>
							{appState.L(
								'Remover fundo automaticamente ao inserir (quando disponível no editor)',
								'Automatically remove background on insert (when supported by editor)',
								'Quitar fondo automáticamente al insertar (cuando el editor lo soporte)'
							)}
						</span>
					</label>
				</div>
			{:else if activeTab === 'library'}
				<div class="ie-body">
					<div style="display:flex; gap:0.5rem; align-items:center;">
						<input
							type="search"
							bind:value={libSearch}
							placeholder={appState.L('Filtrar imagens da sua biblioteca...', 'Filter images in your library...', 'Filtrar imágenes de tu biblioteca...')}
							style="flex:1;"
						/>
						<button type="button" class="btn btn-secondary" disabled={libLoading} onclick={() => void loadLibraryImages(true)}>
							🔄 {appState.L('Atualizar', 'Refresh', 'Actualizar')}
						</button>
					</div>

					{#if libLoading}
						<p class="muted" style="text-align:center; padding:1.5rem 0;">
							⏳ {appState.L('Carregando sua biblioteca...', 'Loading your library...', 'Cargando tu biblioteca...')}
						</p>
					{:else if filteredLibItems.length === 0}
						<p class="muted" style="text-align:center; padding:1.5rem 0;">
							{appState.L('Nenhuma imagem encontrada na sua biblioteca.', 'No images found in your library.', 'No se encontraron imágenes en tu biblioteca.')}
						</p>
					{:else}
						<div class="ie-lib-grid">
							{#each filteredLibItems as item (item.id)}
								<button
									type="button"
									class="ie-lib-card"
									disabled={libPickingId !== null}
									onclick={() => void pickLibraryImage(item)}
								>
									<div class="ie-lib-thumb">
										{#if libThumbUrls[item.id]}
											<img src={libThumbUrls[item.id]} alt={item.title} loading="lazy" />
										{:else}
											<span class="muted">🖼️</span>
										{/if}
									</div>
									<span class="ie-lib-title" title={item.title}>
										{libPickingId === item.id ? '⏳...' : item.title}
									</span>
								</button>
							{/each}
						</div>
					{/if}
				</div>
			{:else if activeTab === 'elements'}
				<div class="ie-body">
					<div class="ie-controls-grid">
						<label class="ie-select-wrap">
							<span class="ie-small-label">
								📂 {appState.L('Categorias & Atalhos', 'Categories & Shortcuts', 'Categorías y Atajos')}
							</span>
							<select
								value={activeCategory}
								onchange={(e) => {
									activeCategory = (e.currentTarget as HTMLSelectElement).value;
									elementQuery = '';
									void fetchPixabayElements(1, false);
								}}
							>
								{#each ELEMENT_CATEGORIES as cat}
									<option value={cat.id}>
										{appState.L(cat.labelPt, cat.labelEn, cat.labelEs)}
									</option>
								{/each}
							</select>
						</label>

						<form
							class="ie-search-row"
							onsubmit={(e) => {
								e.preventDefault();
								void fetchPixabayElements(1, false);
							}}
						>
							<input
								type="search"
								bind:value={elementQuery}
								placeholder={appState.L(
									'Buscar elementos...',
									'Search elements...',
									'Buscar elementos...'
								)}
							/>
							<button type="submit" class="btn btn-secondary" class:btn-loading={loadingElements} disabled={loadingElements}>
								🔍 {appState.L('Buscar', 'Search', 'Buscar')}
							</button>
						</form>

						<label class="ie-check">
							<input type="checkbox" bind:checked={elementAutoCutout} style="width: auto;" />
							<span>
								{appState.L(
									'Forçar recorte de fundo com IA ao importar (use caso o vetor tenha fundo branco)',
									'Force AI background cutout on import (use if a vector has a white background)',
									'Forzar recorte de fondo con IA al importar (úsalo si el vector tiene fondo blanco)'
								)}
							</span>
						</label>
					</div>

					{#if loadingElements && elementResults.length === 0}
						<div class="muted" style="text-align: center; padding: 2rem;">
							⏳ {appState.L('Carregando vetores e ilustrações transparentes...', 'Loading transparent vectors and illustrations...', 'Cargando vectores e ilustraciones transparentes...')}
						</div>
					{:else if elementResults.filter((it) => !brokenIds[it.id]).length === 0}
						<div class="muted" style="text-align: center; padding: 2rem;">
							{appState.L('Nenhum elemento encontrado. Tente outro termo ou categoria.', 'No elements found. Try another term or category.', 'No se encontraron elementos. Prueba otro término o categoría.')}
						</div>
					{:else}
						<div class="ie-grid">
							{#each elementResults as item (item.id)}
								{#if !brokenIds[item.id]}
									<button
										type="button"
										class="ie-tile"
										class:btn-loading={pickingElementId === item.id}
										disabled={pickingElementId !== null}
										title={item.title}
										onclick={() => void pickPixabayElement(item)}
									>
										<div class="ie-thumb-box">
											<img
												src={item.thumbUrl}
												alt={item.title}
												loading="lazy"
												onerror={() => (brokenIds = { ...brokenIds, [item.id]: true })}
											/>
										</div>
										<span class="ie-tile-name">{item.title.split(',')[0]?.trim() || 'Elemento'}</span>
									</button>
								{/if}
							{/each}
						</div>

						{#if elementResults.length < elementTotal}
							<button
								type="button"
								class="btn btn-secondary full"
								class:btn-loading={loadingElements}
								disabled={loadingElements}
								onclick={() => void fetchPixabayElements(elementPage + 1, true)}
							>
								{loadingElements
									? appState.L('Carregando mais...', 'Loading more...', 'Cargando más...')
									: appState.L('Carregar mais elementos', 'Load more elements', 'Cargar más elementos')}
							</button>
						{/if}
					{/if}
				</div>
			{:else}
				<div class="ie-body">
					<div class="field">
						<span class="ie-small-label">
							✨ {appState.L(
								'Descreva a imagem ou elemento para criar com IA',
								'Describe the image or element to create with AI',
								'Describe la imagen o elemento para crear con IA'
							)}
						</span>
						<AutoGrowPromptBox
							minRows={3}
							placeholder={appState.L(
								'Descreva a imagem ou elemento desejado...',
								'Describe the image or element you want...',
								'Describe la imagen o elemento que deseas...'
							)}
							bind:value={aiPrompt}
						/>
					</div>

					<label class="ie-check">
						<input type="checkbox" bind:checked={aiRemoveBg} style="width: auto;" />
						<span>
							{appState.L(
								'Gerar com fundo transparente (recorte automático com IA)',
								'Generate with transparent background (automatic AI cutout)',
								'Generar con fondo transparente (recorte automático con IA)'
							)}
						</span>
					</label>

					<button
						type="button"
						class="btn btn-primary full"
						class:btn-loading={generatingAi}
						disabled={generatingAi || !aiPrompt.trim()}
						onclick={() => void handleGenerateAiElement()}
					>
						{generatingAi
							? appState.L('Gerando elemento com IA...', 'Generating element with AI...', 'Generando elemento con IA...')
							: appState.L('✨ Criar e Adicionar à Cena com IA', '✨ Create & Add to Scene with AI', '✨ Crear y Agregar a la Escena con IA')}
					</button>
					<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.ie-backdrop {
		position: fixed;
		inset: 0;
		z-index: 9000;
		background: rgba(8, 12, 24, 0.72);
		backdrop-filter: blur(6px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
	}
	.ie-modal {
		width: min(820px, 100%);
		max-height: 88vh;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		overflow: hidden;
		padding: 1.15rem;
	}
	.ie-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.ie-head h3 {
		margin: 0 0 0.2rem;
		font-size: 1.05rem;
	}
	.ie-tabs {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.45rem;
	}
	.ie-tab {
		padding: 0.58rem 0.65rem;
		border-radius: 10px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-weight: 700;
		font-size: 0.84rem;
		transition: border-color 0.14s ease, background 0.14s ease;
	}
	.ie-tab.active {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 22%, var(--surface-2));
	}
	.ie-body {
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-height: 240px;
	}
	.ie-controls-grid {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	.ie-select-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
	}
	.ie-small-label {
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--text-muted);
	}
	.ie-dropzone {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.4rem;
		padding: 2rem 1rem;
		border-radius: 14px;
		border: 2px dashed var(--border);
		background: var(--input-bg);
		cursor: pointer;
	}
	.ie-dropzone:hover,
	.ie-dropzone.dragging {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--input-bg));
	}
	.ie-check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.82rem;
		color: var(--text-muted);
		cursor: pointer;
	}
	.ie-lib-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 0.65rem;
		max-height: 360px;
		overflow-y: auto;
		padding-right: 0.2rem;
	}
	.ie-lib-card {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.45rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
		text-align: left;
		transition: border-color 0.15s ease, transform 0.15s ease;
	}
	.ie-lib-card:hover:not(:disabled) {
		border-color: var(--brand-primary);
		transform: translateY(-2px);
	}
	.ie-lib-thumb {
		width: 100%;
		aspect-ratio: 1 / 1;
		border-radius: 7px;
		overflow: hidden;
		background: #ffffff;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.ie-lib-thumb img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.ie-lib-title {
		font-size: 0.74rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		width: 100%;
	}
	.ie-search-row {
		display: flex;
		gap: 0.5rem;
	}
	.ie-search-row input {
		flex: 1;
		min-width: 0;
	}
	.ie-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
		gap: 0.6rem;
		padding-bottom: 0.25rem;
	}
	.ie-tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.38rem;
		padding: 0.45rem;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		transition: transform 0.12s ease, border-color 0.14s ease;
	}
	.ie-tile:hover:not(:disabled) {
		transform: translateY(-2px);
		border-color: var(--brand-accent);
	}
	.ie-thumb-box {
		width: 100%;
		aspect-ratio: 1 / 1;
		border-radius: 10px;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.35rem;
		background: linear-gradient(
			145deg,
			color-mix(in srgb, var(--brand-primary) 18%, var(--surface)) 0%,
			color-mix(in srgb, var(--brand-accent) 22%, var(--surface-2)) 100%
		);
		border: 1px solid color-mix(in srgb, var(--brand-accent) 28%, var(--border));
	}
	.ie-thumb-box img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}
	.ie-tile-name {
		font-size: 0.7rem;
		color: var(--text-muted);
		text-align: center;
		line-height: 1.25;
		overflow-wrap: anywhere;
		word-break: break-word;
	}
	.ie-mobile-back-bar {
		display: none;
	}
	@media (max-width: 900px) {
		.ie-modal:not(.mobile-subview-open) .ie-body {
			display: none;
		}
		.ie-modal.mobile-subview-open .ie-head,
		.ie-modal.mobile-subview-open .ie-tabs {
			display: none;
		}
		.ie-modal.mobile-subview-open .ie-mobile-back-bar {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 0.5rem;
			padding-bottom: 0.35rem;
			border-bottom: 1px solid var(--border);
		}
		.ie-mobile-back-btn {
			padding: 0.48rem 0.85rem;
			font-size: 0.85rem;
			font-weight: 700;
		}
		.ie-modal.mobile-subview-open .ie-body {
			flex: 1;
			min-height: 0;
		}
		.ie-modal.mobile-subview-open .ie-lib-grid {
			max-height: none;
		}
	}
	@media (max-width: 600px) {
		.ie-tabs {
			grid-template-columns: 1fr;
		}
		.ie-search-row {
			flex-direction: column;
		}
	}
</style>
