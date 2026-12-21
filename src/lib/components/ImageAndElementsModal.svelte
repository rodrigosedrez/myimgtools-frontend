<script lang="ts">
	import { api, toUserSafeError } from '$lib/api';
	import { appState } from '$lib/stores.svelte';
	import AutoGrowPromptBox from './AutoGrowPromptBox.svelte';

	export type ImageElementsTab = 'local' | 'elements' | 'ai';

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
			meta?: { isElement?: boolean; backgroundRemoved?: boolean; label?: string }
		) => void | Promise<void>;
	} = $props();

	let activeTab = $state<ImageElementsTab>('local');
	let wasOpen = false;
	let localInputEl = $state<HTMLInputElement | null>(null);
	let localDragging = $state(false);
	let localAutoCutout = $state(false);

	// --- Aba Elementos (Iconify API) ---
	const ICONIFY_API = 'https://api.iconify.design';
	const COLORFUL_PREFIXES = ['fluent-emoji:', 'noto:', 'twemoji:', 'openmoji:', 'flat-color-icons:', 'emojione:', 'fxemoji:'];

	const PT_ES_TO_EN: Record<string, string> = {
		bigode: 'mustache',
		bigote: 'mustache',
		chapeu: 'hat',
		sombrero: 'hat',
		bone: 'cap',
		gorra: 'cap',
		oculos: 'glasses',
		gafas: 'glasses',
		lentes: 'glasses',
		coroa: 'crown',
		corona: 'crown',
		barba: 'beard',
		fogo: 'fire',
		fuego: 'fire',
		estrela: 'star',
		estrella: 'star',
		coracao: 'heart',
		corazon: 'heart',
		seta: 'arrow',
		flecha: 'arrow',
		brilho: 'sparkle',
		brillo: 'sparkle',
		raio: 'lightning',
		rayo: 'lightning',
		festa: 'party',
		fiesta: 'party',
		presente: 'gift',
		regalo: 'gift',
		trofeu: 'trophy',
		trofeo: 'trophy',
		sol: 'sun',
		lua: 'moon',
		luna: 'moon',
		nuvem: 'cloud',
		nube: 'cloud',
		flor: 'flower',
		palmeira: 'palm',
		palmera: 'palm',
		arvore: 'tree',
		arbol: 'tree',
		camera: 'camera',
		camara: 'camera',
		musica: 'music',
		microfone: 'microphone',
		microfono: 'microphone',
		balao: 'balloon',
		globo: 'balloon',
		foguete: 'rocket',
		cohete: 'rocket',
		cafe: 'coffee',
		pizza: 'pizza',
		hamburguer: 'burger',
		bolo: 'cake',
		pastel: 'cake',
		dinheiro: 'money',
		dinero: 'money',
		diamante: 'gem',
		anel: 'ring',
		anillo: 'ring',
		borboleta: 'butterfly',
		mariposa: 'butterfly',
		cachorro: 'dog',
		perro: 'dog',
		gato: 'cat',
		carro: 'car',
		coche: 'car',
		aviao: 'airplane',
		avion: 'airplane',
		selo: 'badge',
		megafone: 'megaphone',
		megafono: 'megaphone',
		desconto: 'sale',
		oferta: 'sale',
		gravata: 'necktie',
		corbata: 'necktie',
		laco: 'ribbon',
		fantasma: 'ghost',
		caveira: 'skull',
		calavera: 'skull',
		explosao: 'boom',
		explosion: 'boom',
		futebol: 'soccer',
		futbol: 'soccer',
		bola: 'ball',
		pelota: 'ball',
		medalha: 'medal',
		medalla: 'medal',
		celular: 'phone',
		telefone: 'phone',
		relogio: 'clock',
		reloj: 'clock',
		casa: 'house',
		loja: 'shop',
		tienda: 'shop',
		carrinho: 'cart',
		estrela_cadente: 'star',
		sorriso: 'smile',
		sonrisa: 'smile',
		beijo: 'kiss',
		beso: 'kiss'
	};

	interface ElementCategory {
		id: string;
		labelPt: string;
		labelEn: string;
		labelEs: string;
		queries: string[];
	}

	const ELEMENT_CATEGORIES: ElementCategory[] = [
		{
			id: 'accessories',
			labelPt: '🎩 Acessórios (Chapéu, Bigode, Óculos, Coroa)',
			labelEn: '🎩 Accessories (Hat, Mustache, Glasses, Crown)',
			labelEs: '🎩 Accesorios (Sombrero, Bigote, Gafas, Corona)',
			queries: ['hat', 'mustache', 'glasses', 'crown']
		},
		{
			id: 'effects',
			labelPt: '✨ Brilhos, Efeitos & Reações',
			labelEn: '✨ Sparkles, Effects & Reactions',
			labelEs: '✨ Brillos, Efectos y Reacciones',
			queries: ['sparkle', 'fire', 'star', 'trophy']
		},
		{
			id: 'arrows',
			labelPt: '➡️ Setas, Selos & Promoções',
			labelEn: '➡️ Arrows, Badges & Promos',
			labelEs: '➡️ Flechas, Sellos y Promos',
			queries: ['arrow', 'megaphone', 'gift', 'badge']
		},
		{
			id: 'scene',
			labelPt: '🌴 Objetos de Cenário & Natureza',
			labelEn: '🌴 Scene Props & Nature',
			labelEs: '🌴 Objetos de Escenario y Naturaleza',
			queries: ['sun', 'palm', 'flower', 'cloud']
		},
		{
			id: 'party',
			labelPt: '🎉 Festas, Aniversário & Comemoração',
			labelEn: '🎉 Party, Birthday & Celebration',
			labelEs: '🎉 Fiestas, Cumpleaños y Celebración',
			queries: ['party', 'balloon', 'cake', 'confetti']
		},
		{
			id: 'food',
			labelPt: '🍔 Comidas, Bebidas & Delivery',
			labelEn: '🍔 Food, Drinks & Delivery',
			labelEs: '🍔 Comidas, Bebidas y Delivery',
			queries: ['pizza', 'burger', 'coffee', 'drink']
		},
		{
			id: 'animals',
			labelPt: '🐾 Animais & Pets',
			labelEn: '🐾 Animals & Pets',
			labelEs: '🐾 Animales y Mascotas',
			queries: ['dog', 'cat', 'butterfly', 'lion']
		},
		{
			id: 'business',
			labelPt: '💼 Negócios, Finanças & E-commerce',
			labelEn: '💼 Business, Finance & E-commerce',
			labelEs: '💼 Negocios, Finanzas y E-commerce',
			queries: ['money', 'shopping', 'chart', 'briefcase']
		},
		{
			id: 'social',
			labelPt: '🎵 Música, Vídeo & Redes Sociais',
			labelEn: '🎵 Music, Video & Social Media',
			labelEs: '🎵 Música, Video y Redes Sociales',
			queries: ['music', 'camera', 'microphone', 'video']
		},
		{
			id: 'sports',
			labelPt: '⚽ Esportes, Fitness & Jogos',
			labelEn: '⚽ Sports, Fitness & Games',
			labelEs: '⚽ Deportes, Fitness y Juegos',
			queries: ['soccer', 'basketball', 'medal', 'game']
		},
		{
			id: 'travel',
			labelPt: '🚗 Transportes & Viagem',
			labelEn: '🚗 Transport & Travel',
			labelEs: '🚗 Transportes y Viajes',
			queries: ['rocket', 'airplane', 'car', 'beach']
		},
		{
			id: 'love',
			labelPt: '❤️ Amor, Família & Emoções',
			labelEn: '❤️ Love, Family & Emotions',
			labelEs: '❤️ Amor, Familia y Emociones',
			queries: ['heart', 'smile', 'kiss', 'ring']
		}
	];

	let activeCategory = $state<string>('accessories');
	let elementQuery = $state('');
	let iconResults = $state<string[]>([]);
	let brokenIcons = $state<Record<string, boolean>>({});
	let loadingElements = $state(false);
	let pickingIconId = $state<string | null>(null);
	const categoryCache = new Map<string, string[]>();

	// --- Aba IA ---
	let aiPrompt = $state('');
	let aiRemoveBg = $state(true);
	let aiProvider = $state('auto');
	let generatingAi = $state(false);
	let modalError = $state<string | null>(null);

	let isPaidPlan = $derived(appState.user?.planTier === 'Paid' || appState.user?.planTier === 'Admin');

	// Só sincroniza a aba inicial quando o modal ABRE (evita resetar aba ao digitar na busca!)
	$effect(() => {
		if (open && !wasOpen) {
			wasOpen = true;
			activeTab = initialTab;
			modalError = null;
			if (iconResults.length === 0) {
				void loadCategoryElements(activeCategory);
			}
		} else if (!open && wasOpen) {
			wasOpen = false;
		}
	});

	function normalizeQueryToEnglish(raw: string): string {
		const cleaned = raw
			.trim()
			.toLowerCase()
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '');
		if (!cleaned) return '';
		const words = cleaned.split(/\s+/).map((w) => PT_ES_TO_EN[w] ?? w);
		return words.join(' ');
	}

	function sortColorfulFirst(icons: string[]): string[] {
		const unique = Array.from(new Set(icons));
		return unique.sort((a, b) => {
			const aIdx = COLORFUL_PREFIXES.findIndex((p) => a.startsWith(p));
			const bIdx = COLORFUL_PREFIXES.findIndex((p) => b.startsWith(p));
			const aScore = aIdx === -1 ? 99 : aIdx;
			const bScore = bIdx === -1 ? 99 : bIdx;
			return aScore - bScore;
		});
	}

	async function fetchIconifyQuery(term: string, limit = 24): Promise<string[]> {
		const prefixes = 'fluent-emoji,noto,twemoji,openmoji,flat-color-icons,game-icons,mdi';
		const url = `${ICONIFY_API}/search?query=${encodeURIComponent(term)}&limit=${limit}&prefixes=${encodeURIComponent(prefixes)}`;
		const res = await fetch(url);
		if (!res.ok) return [];
		const data = (await res.json()) as { icons?: string[] };
		return data.icons ?? [];
	}

	async function loadCategoryElements(catId: string) {
		activeCategory = catId;
		modalError = null;
		brokenIcons = {};

		const cached = categoryCache.get(catId);
		if (cached && cached.length > 0) {
			iconResults = cached;
			return;
		}

		const cat = ELEMENT_CATEGORIES.find((c) => c.id === catId) ?? ELEMENT_CATEGORIES[0];
		loadingElements = true;
		try {
			const batches = await Promise.all(cat.queries.map((q) => fetchIconifyQuery(q, 14)));
			const merged = sortColorfulFirst(batches.flat()).slice(0, 48);
			categoryCache.set(catId, merged);
			iconResults = merged;
		} catch {
			modalError = appState.L(
				'Não foi possível carregar os elementos agora. Tente novamente em instantes.',
				'Could not load elements right now. Please try again shortly.',
				'No se pudieron cargar los elementos ahora. Inténtalo de nuevo en unos instantes.'
			);
		} finally {
			loadingElements = false;
		}
	}

	async function searchIconifyElements() {
		const q = normalizeQueryToEnglish(elementQuery);
		if (!q) {
			await loadCategoryElements(activeCategory);
			return;
		}
		loadingElements = true;
		modalError = null;
		brokenIcons = {};
		try {
			let icons = await fetchIconifyQuery(q, 48);
			if (icons.length === 0) {
				// Fallback sem filtro de prefixos para encontrar qualquer ícone existente no catálogo global
				const res = await fetch(`${ICONIFY_API}/search?query=${encodeURIComponent(q)}&limit=48`);
				if (res.ok) {
					const data = (await res.json()) as { icons?: string[] };
					icons = data.icons ?? [];
				}
			}
			iconResults = sortColorfulFirst(icons).slice(0, 48);
		} catch {
			modalError = appState.L(
				'Não foi possível buscar novos elementos agora. Tente outra palavra ou escolha uma categoria.',
				'Could not search elements right now. Try another keyword or pick a category.',
				'No se pudieron buscar elementos ahora. Intenta otra palabra o elige una categoría.'
			);
		} finally {
			loadingElements = false;
		}
	}

	function iconPreviewUrl(iconId: string): string {
		const [prefix, name] = iconId.split(':');
		return `${ICONIFY_API}/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg?height=128`;
	}

	async function pickIconifyElement(iconId: string) {
		pickingIconId = iconId;
		modalError = null;
		try {
			const [prefix, name] = iconId.split(':');
			const svgUrl = `${ICONIFY_API}/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg?height=512`;
			const res = await fetch(svgUrl);
			if (!res.ok) throw new Error('Falha ao baixar elemento');
			let svgText = await res.text();
			if (!svgText.includes('xmlns=')) {
				svgText = svgText.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
			}
			const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
			const svgObjUrl = URL.createObjectURL(svgBlob);
			try {
				const img = await new Promise<HTMLImageElement>((resolve, reject) => {
					const el = new Image();
					el.onload = () => resolve(el);
					el.onerror = () => reject(new Error('Falha ao carregar elemento'));
					el.src = svgObjUrl;
				});
				const size = 512;
				const canvas = document.createElement('canvas');
				canvas.width = size;
				canvas.height = size;
				const ctx = canvas.getContext('2d');
				if (!ctx) throw new Error('Canvas indisponível');
				const ratio = Math.min(size / Math.max(1, img.naturalWidth || size), size / Math.max(1, img.naturalHeight || size));
				const dw = (img.naturalWidth || size) * ratio;
				const dh = (img.naturalHeight || size) * ratio;
				ctx.clearRect(0, 0, size, size);
				ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
				const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
				if (!pngBlob) throw new Error('Falha ao preparar imagem');
				const safeName = `${name.replace(/[^a-z0-9_-]/gi, '_')}.png`;
				const file = new File([pngBlob], safeName, { type: 'image/png' });
				await onSelectFile(file, { isElement: true, backgroundRemoved: true, label: name });
				open = false;
			} finally {
				URL.revokeObjectURL(svgObjUrl);
			}
		} catch (e) {
			modalError = toUserSafeError(e, appState.locale);
		} finally {
			pickingIconId = null;
		}
	}

	async function handleLocalFile(file: File | undefined | null) {
		if (!file) return;
		modalError = null;
		await onSelectFile(file, { isElement: false, backgroundRemoved: !localAutoCutout });
		open = false;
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
		generatingAi = true;
		modalError = null;
		try {
			const res = await api.generateAiLayerImage(token, {
				prompt,
				layerType: 'subject',
				width: 768,
				height: 768,
				removeBackground: aiRemoveBg,
				imageProvider: aiProvider,
				qualityTier: isPaidPlan ? 'pro' : 'draft'
			});
			const file = new File([res.blob], res.fileName || 'elemento_ia.png', {
				type: res.contentType || 'image/png'
			});
			await appState.registerProjectModification(`Elemento IA: ${prompt.slice(0, 32)}`, 'ai', 'modal_ai_elem');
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
		<div class="ie-modal card">
			<div class="ie-head">
				<div>
					<h3>
						{#if activeTab === 'elements'}
							🧩 {appState.L('Elementos & Stickers', 'Elements & Stickers', 'Elementos y Stickers')}
						{:else if activeTab === 'ai'}
							✨ {appState.L('Adicionar Imagem com IA', 'Add Image with AI', 'Agregar Imagen con IA')}
						{:else}
							🖼️ {appState.L('Adicionar Imagem ou Elemento', 'Add Image or Element', 'Agregar Imagen o Elemento')}
						{/if}
					</h3>
					<span class="muted" style="font-size: 0.78rem;">
						{appState.L(
							'Carregue do dispositivo, escolha stickers prontos ou crie sob medida com IA.',
							'Upload from device, pick ready-to-use stickers, or generate custom art with AI.',
							'Sube desde tu dispositivo, elige stickers listos o genera arte a medida con IA.'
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
					}}
				>
					📤 {appState.L('Carregar Local', 'Upload Local', 'Subir Local')}
				</button>
				<button
					type="button"
					class="ie-tab"
					class:active={activeTab === 'elements'}
					onclick={() => {
						activeTab = 'elements';
						modalError = null;
						if (iconResults.length === 0) void loadCategoryElements(activeCategory);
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
					<input
						bind:this={localInputEl}
						type="file"
						accept="image/*"
						style="display: none;"
						onchange={(e) => {
							const f = (e.currentTarget as HTMLInputElement).files?.[0];
							void handleLocalFile(f);
							(e.currentTarget as HTMLInputElement).value = '';
						}}
					/>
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
									elementQuery = '';
									void loadCategoryElements((e.currentTarget as HTMLSelectElement).value);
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
								void searchIconifyElements();
							}}
						>
							<input
								type="search"
								bind:value={elementQuery}
								placeholder={appState.L(
									'Buscar: bigode, chapéu, óculos, coroa, seta, fogo, festa...',
									'Search: mustache, hat, glasses, crown, arrow, fire, party...',
									'Buscar: bigote, sombrero, gafas, corona, flecha, fuego, fiesta...'
								)}
							/>
							<button type="submit" class="btn btn-secondary" class:btn-loading={loadingElements} disabled={loadingElements}>
								🔍 {appState.L('Buscar', 'Search', 'Buscar')}
							</button>
						</form>
					</div>

					{#if loadingElements}
						<div class="muted" style="text-align: center; padding: 2rem;">
							⏳ {appState.L('Carregando elementos...', 'Loading elements...', 'Cargando elementos...')}
						</div>
					{:else if iconResults.filter((id) => !brokenIcons[id]).length === 0}
						<div class="muted" style="text-align: center; padding: 2rem;">
							{appState.L('Nenhum elemento encontrado. Tente outro termo ou categoria.', 'No elements found. Try another term or category.', 'No se encontraron elementos. Prueba otro término o categoría.')}
						</div>
					{:else}
						<div class="ie-grid">
							{#each iconResults as iconId (iconId)}
								{#if !brokenIcons[iconId]}
									<button
										type="button"
										class="ie-tile"
										class:btn-loading={pickingIconId === iconId}
										disabled={pickingIconId !== null}
										title={iconId.split(':')[1] || iconId}
										onclick={() => void pickIconifyElement(iconId)}
									>
										<img
											src={iconPreviewUrl(iconId)}
											alt={iconId.split(':')[1] || iconId}
											loading="lazy"
											onerror={() => (brokenIcons = { ...brokenIcons, [iconId]: true })}
										/>
										<span class="ie-tile-name">{(iconId.split(':')[1] || iconId).replace(/-/g, ' ')}</span>
									</button>
								{/if}
							{/each}
						</div>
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
								'Ex.: chapéu de cowboy realista, óculos neon cyberpunk, selo 3D dourado de oferta...',
								'E.g.: realistic cowboy hat, neon cyberpunk glasses, 3D golden sale badge...',
								'Ej.: sombrero de vaquero realista, gafas neón cyberpunk, sello 3D dorado de oferta...'
							)}
							bind:value={aiPrompt}
						/>
					</div>

					<label class="ie-select-wrap">
						<span class="ie-small-label">
							🧪 {appState.L('Motor de IA', 'AI Engine', 'Motor de IA')}
						</span>
						<select bind:value={aiProvider}>
							<option value="auto">⚡ {appState.L('Automático (Recomendado)', 'Automatic (Recommended)', 'Automático (Recomendado)')}</option>
							<option value="cloudflare">☁️ FLUX.1 Schnell (Rápido)</option>
							<option value="pollinations">🌐 Pollinations (Alternativo)</option>
							<option value="fal-flux-pro" disabled={!isPaidPlan}>🏆 FLUX Pro 1.1 (Pro)</option>
							<option value="fal-ideogram" disabled={!isPaidPlan}>🔤 Ideogram v2a (Pro)</option>
							<option value="fal-recraft" disabled={!isPaidPlan}>🎨 Recraft v3 (Pro)</option>
						</select>
					</label>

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
		width: min(760px, 100%);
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
		grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
		gap: 0.55rem;
		padding-bottom: 0.25rem;
	}
	.ie-tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		padding: 0.65rem 0.4rem;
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
	.ie-tile img {
		width: 48px;
		height: 48px;
		object-fit: contain;
	}
	.ie-tile-name {
		font-size: 0.68rem;
		color: var(--text-muted);
		text-align: center;
		line-height: 1.2;
		overflow-wrap: anywhere;
		word-break: break-word;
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
