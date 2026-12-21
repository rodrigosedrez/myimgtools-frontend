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
	let localInputEl = $state<HTMLInputElement | null>(null);
	let localDragging = $state(false);
	let localAutoCutout = $state(false);

	// --- Aba Elementos (Iconify API) ---
	const ICONIFY_API = 'https://api.iconify.design';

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
		brilho: 'sparkles',
		brillo: 'sparkles',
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
		moño: 'ribbon',
		fantasma: 'ghost',
		caveira: 'skull',
		calavera: 'skull',
		explosao: 'boom',
		explosion: 'boom'
	};

	interface ElementCategory {
		id: string;
		labelPt: string;
		labelEn: string;
		labelEs: string;
		presets: string[];
	}

	const ELEMENT_CATEGORIES: ElementCategory[] = [
		{
			id: 'accessories',
			labelPt: '🎩 Acessórios (Chapéu, Bigode, Óculos)',
			labelEn: '🎩 Accessories (Hat, Mustache, Glasses)',
			labelEs: '🎩 Accesorios (Sombrero, Bigote, Gafas)',
			presets: [
				'fluent-emoji:top-hat',
				'fluent-emoji:billed-cap',
				'fluent-emoji:crown',
				'fluent-emoji:sunglasses',
				'fluent-emoji:glasses',
				'fluent-emoji:graduation-cap',
				'fluent-emoji:rescue-workers-helmet',
				'fluent-emoji:womans-hat',
				'fluent-emoji:necktie',
				'fluent-emoji:ribbon',
				'fluent-emoji:disguised-face',
				'noto:crown',
				'noto:sunglasses',
				'noto:top-hat',
				'twemoji:billed-cap',
				'game-icons:mustache',
				'mdi:mustache',
				'game-icons:cowboy-hat',
				'game-icons:pirate-hat',
				'game-icons:wizard-hat'
			]
		},
		{
			id: 'effects',
			labelPt: '✨ Brilhos & Reações',
			labelEn: '✨ Sparkles & Reactions',
			labelEs: '✨ Brillos y Reacciones',
			presets: [
				'fluent-emoji:sparkles',
				'fluent-emoji:fire',
				'fluent-emoji:glowing-star',
				'fluent-emoji:collision',
				'fluent-emoji:high-voltage',
				'fluent-emoji:party-popper',
				'fluent-emoji:confetti-ball',
				'fluent-emoji:red-heart',
				'fluent-emoji:hundred-points',
				'fluent-emoji:trophy',
				'fluent-emoji:smiling-face-with-sunglasses',
				'fluent-emoji:thumbs-up',
				'fluent-emoji:clapping-hands',
				'fluent-emoji:gem-stone',
				'fluent-emoji:rainbow',
				'fluent-emoji:speech-balloon'
			]
		},
		{
			id: 'arrows',
			labelPt: '➡️ Setas, Selos & Promoções',
			labelEn: '➡️ Arrows, Badges & Promos',
			labelEs: '➡️ Flechas, Sellos y Promos',
			presets: [
				'fluent-emoji:right-arrow',
				'fluent-emoji:up-arrow',
				'fluent-emoji:backhand-index-pointing-right',
				'fluent-emoji:check-mark-button',
				'fluent-emoji:megaphone',
				'fluent-emoji:loudspeaker',
				'fluent-emoji:bell',
				'fluent-emoji:money-bag',
				'fluent-emoji:shopping-bags',
				'fluent-emoji:wrapped-gift',
				'fluent-emoji:label',
				'fluent-emoji:pushpin',
				'fluent-emoji:warning',
				'fluent-emoji:prohibited',
				'fluent-emoji:new-button',
				'fluent-emoji:free-button'
			]
		},
		{
			id: 'scene',
			labelPt: '🌴 Objetos de Cenário',
			labelEn: '🌴 Scene Props & Objects',
			labelEs: '🌴 Objetos de Escenario',
			presets: [
				'fluent-emoji:sun',
				'fluent-emoji:crescent-moon',
				'fluent-emoji:cloud',
				'fluent-emoji:palm-tree',
				'fluent-emoji:hibiscus',
				'fluent-emoji:balloon',
				'fluent-emoji:rocket',
				'fluent-emoji:camera-with-flash',
				'fluent-emoji:microphone',
				'fluent-emoji:musical-notes',
				'fluent-emoji:hot-beverage',
				'fluent-emoji:pizza',
				'fluent-emoji:birthday-cake',
				'fluent-emoji:clapper-board',
				'fluent-emoji:laptop',
				'fluent-emoji:light-bulb'
			]
		}
	];

	let activeCategory = $state<string>('accessories');
	let elementQuery = $state('');
	let iconResults = $state<string[]>(ELEMENT_CATEGORIES[0].presets);
	let loadingElements = $state(false);
	let pickingIconId = $state<string | null>(null);

	// --- Aba IA ---
	let aiPrompt = $state('');
	let aiRemoveBg = $state(true);
	let generatingAi = $state(false);
	let modalError = $state<string | null>(null);

	$effect(() => {
		if (open) {
			activeTab = initialTab;
			modalError = null;
			if (!elementQuery.trim()) {
				const cat = ELEMENT_CATEGORIES.find((c) => c.id === activeCategory) ?? ELEMENT_CATEGORIES[0];
				iconResults = cat.presets;
			}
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

	function selectCategory(catId: string) {
		activeCategory = catId;
		elementQuery = '';
		modalError = null;
		const cat = ELEMENT_CATEGORIES.find((c) => c.id === catId) ?? ELEMENT_CATEGORIES[0];
		iconResults = cat.presets;
	}

	async function searchIconifyElements() {
		const q = normalizeQueryToEnglish(elementQuery);
		if (!q) {
			selectCategory(activeCategory);
			return;
		}
		loadingElements = true;
		modalError = null;
		try {
			const url = `${ICONIFY_API}/search?query=${encodeURIComponent(q)}&limit=48`;
			const res = await fetch(url);
			if (!res.ok) throw new Error('Iconify search failed');
			const data = (await res.json()) as { icons?: string[] };
			const rawIcons = data.icons ?? [];
			// Prioriza coleções coloridas estilo sticker/clipart no topo
			const preferred = ['fluent-emoji:', 'noto:', 'twemoji:', 'openmoji:', 'emojione:', 'fxemoji:', 'flat-color-icons:'];
			iconResults = [...rawIcons].sort((a, b) => {
				const aPref = preferred.some((p) => a.startsWith(p)) ? 0 : 1;
				const bPref = preferred.some((p) => b.startsWith(p)) ? 0 : 1;
				return aPref - bPref;
			});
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
			// Converte SVG para PNG transparente 512x512 para compatibilidade total em canvas e exportação MP4/PNG
			const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
			const svgObjUrl = URL.createObjectURL(svgBlob);
			try {
				const img = await new Promise<HTMLImageElement>((resolve, reject) => {
					const el = new Image();
					el.onload = () => resolve(el);
					el.onerror = () => reject(new Error('Falha ao renderizar SVG'));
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
				if (!pngBlob) throw new Error('Falha ao gerar PNG');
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
		await onSelectFile(file, { isElement: false, backgroundRemoved: !localAutoCutout ? true : false });
		open = false;
	}

	async function handleGenerateAiElement() {
		if (!token) {
			modalError = appState.t.authRequiredBanner;
			return;
		}
		if (!aiPrompt.trim()) {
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
			const res = await api.generateLayerAsset(token, {
				prompt: aiPrompt.trim(),
				kind: 'subject',
				width: 768,
				height: 768,
				removeBackground: aiRemoveBg
			});
			const file = new File([res.blob], res.fileName || 'elemento_ia.png', {
				type: res.contentType || 'image/png'
			});
			await onSelectFile(file, {
				isElement: false,
				backgroundRemoved: true,
				label: aiPrompt.trim().slice(0, 26)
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
				<div class="banner-err" style="margin-bottom: 0.75rem;">⚠️ {modalError}</div>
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
								'Buscar elementos: bigode, chapéu, óculos, coroa, seta, fogo, estrela...',
								'Search elements: mustache, hat, glasses, crown, arrow, fire, star...',
								'Buscar elementos: bigote, sombrero, gafas, corona, flecha, fuego, estrella...'
							)}
						/>
						<button type="submit" class="btn btn-secondary" class:btn-loading={loadingElements} disabled={loadingElements}>
							🔍 {appState.L('Buscar', 'Search', 'Buscar')}
						</button>
					</form>

					<div class="ie-cat-pills">
						{#each ELEMENT_CATEGORIES as cat}
							<button
								type="button"
								class="ie-cat-pill"
								class:active={activeCategory === cat.id && !elementQuery.trim()}
								onclick={() => selectCategory(cat.id)}
							>
								{appState.L(cat.labelPt, cat.labelEn, cat.labelEs)}
							</button>
						{/each}
					</div>

					{#if loadingElements}
						<div class="muted" style="text-align: center; padding: 2rem;">
							⏳ {appState.L('Carregando elementos...', 'Loading elements...', 'Cargando elementos...')}
						</div>
					{:else if iconResults.length === 0}
						<div class="muted" style="text-align: center; padding: 2rem;">
							{appState.L('Nenhum elemento encontrado. Tente outro termo.', 'No elements found. Try another term.', 'No se encontraron elementos. Prueba otro término.')}
						</div>
					{:else}
						<div class="ie-grid">
							{#each iconResults as iconId (iconId)}
								<button
									type="button"
									class="ie-tile"
									class:btn-loading={pickingIconId === iconId}
									disabled={pickingIconId !== null}
									title={iconId.split(':')[1] || iconId}
									onclick={() => void pickIconifyElement(iconId)}
								>
									<img src={iconPreviewUrl(iconId)} alt={iconId} loading="lazy" />
									<span class="ie-tile-name">{(iconId.split(':')[1] || iconId).replace(/-/g, ' ')}</span>
								</button>
							{/each}
						</div>
					{/if}
				</div>
			{:else}
				<div class="ie-body">
					<div class="field">
						<label>
							✨ {appState.L(
								'Descreva a imagem ou elemento para criar com IA',
								'Describe the image or element to create with AI',
								'Describe la imagen o elemento para crear con IA'
							)}
						</label>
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

					<label class="ie-check">
						<input type="checkbox" bind:checked={aiRemoveBg} style="width: auto;" />
						<span>
							{appState.L(
								'Gerar com fundo transparente (recorte automático)',
								'Generate with transparent background (automatic cutout)',
								'Generar con fondo transparente (recorte automático)'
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
		min-height: 220px;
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
	.ie-cat-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.ie-cat-pill {
		padding: 0.35rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 0.76rem;
		font-weight: 600;
	}
	.ie-cat-pill.active {
		border-color: var(--brand-accent);
		background: color-mix(in srgb, var(--brand-accent) 20%, var(--surface-2));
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
