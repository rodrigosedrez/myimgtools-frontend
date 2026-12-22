<script lang="ts">
	import { api, toUserSafeError } from '$lib/api';
	import { resolveBrowserSafePreview } from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';
	import ToneAdjustmentsPanel from '$lib/components/ToneAdjustmentsPanel.svelte';
	import { applyToneAdjustmentsToCanvas } from '$lib/imageAdjustments';
	import {
		beginPinchGesture,
		createDoubleTapDetector,
		createIdlePinchSession,
		updatePinchGesture,
		type PinchSession
	} from '$lib/mobileGestures';

	/**
	 * Editor Visual de Posicionamento e Redimensionamento para E-commerce.
	 * - Permite arrastar a foto para qualquer ponto do quadro e redimensionar pelas 4 alças de canto.
	 * - Quando a foto é reduzida (deixando área exposta ao redor), sintetiza automaticamente
	 *   por baixo dos panos um fundo contextual coerente com as bordas e iluminação da foto original.
	 * - Exporta a composição final em resolução cheia (targetWidth x targetHeight) para envio/download.
	 */
	let {
		file,
		targetWidth = 1000,
		targetHeight = 1000,
		portalDisplayName = 'E-commerce',
		onRegisterExporter,
		onChangeFile,
		onOpenCropEditor
	}: {
		file: File;
		targetWidth?: number;
		targetHeight?: number;
		portalDisplayName?: string;
		onRegisterExporter?: (exporter: () => Promise<File>) => void;
		onChangeFile?: () => void;
		onOpenCropEditor?: (f: File) => void;
	} = $props();

	let stageEl: HTMLDivElement | null = $state(null);
	let previewCanvas: HTMLCanvasElement | null = $state(null);

	let loadedImg = $state<HTMLImageElement | null>(null);
	let imgNaturalW = $state(1);
	let imgNaturalH = $state(1);

	// Modo 3: Fotografia Comercial IA (Bria Product Shot fal.ai / Photoroom / Gemini / Estúdio Branco 84%)
	const ECOM_STUDIO_PRESETS = [
		{ id: 'white_studio', icon: '⬜', pt: 'Estúdio Branco 84%', en: 'White Studio 84%', es: 'Estudio Blanco 84%', credits: 2 },
		{ id: 'marble_luxury', icon: '🪨', pt: 'Mármore Luxo', en: 'Marble Luxury', es: 'Mármol Lujo', credits: 5 },
		{ id: 'minimal_podium', icon: '🏛️', pt: 'Pódio Minimalista', en: 'Minimal Podium', es: 'Podio Minimalista', credits: 5 },
		{ id: 'warm_wood', icon: '🪵', pt: 'Madeira Natural', en: 'Natural Wood', es: 'Madera Natural', credits: 5 },
		{ id: 'lifestyle_nature', icon: '🌿', pt: 'Luz Natural', en: 'Natural Light', es: 'Luz Natural', credits: 5 },
		{ id: 'dark_luxury', icon: '✨', pt: 'Luxo Escuro', en: 'Dark Luxury', es: 'Lujo Oscuro', credits: 5 }
	] as const;

	let studioScenePreset = $state<string>('marble_luxury');
	let studioCustomPrompt = $state<string>('');
	let studioGenerating = $state<boolean>(false);
	let studioError = $state<string | null>(null);
	let studioInfo = $state<string | null>(null);
	let studioOverrideFile = $state<File | null>(null);
	let lastPropFile: File | null = null;

	$effect(() => {
		if (file !== lastPropFile) {
			lastPropFile = file;
			studioOverrideFile = null;
			studioInfo = null;
			studioError = null;
		}
	});

	let activeFile = $derived(studioOverrideFile ?? file);

	async function handleGenerateCommercialShot() {
		if (!appState.token) return;
		studioGenerating = true;
		studioError = null;
		studioInfo = null;
		try {
			const presetObj = ECOM_STUDIO_PRESETS.find((p) => p.id === studioScenePreset);
			const creditCost = studioCustomPrompt.trim() ? 5 : (presetObj?.credits ?? 5);

			await appState.chargePremiumCredits(
				creditCost,
				`Fotografia Comercial E-commerce IA (${studioScenePreset})`,
				`ecom_shot_${studioScenePreset}`
			);

			const res = await api.generateEcommerceProductShot(appState.token, file, {
				scenePreset: studioScenePreset,
				scenePrompt: studioCustomPrompt.trim() || undefined,
				width: targetWidth,
				height: targetHeight
			});

			studioOverrideFile = res.file;
			posX = 50;
			posY = 50;
			scalePct = 100;
			studioInfo = `${res.providerUsed}${res.note ? ' · ' + res.note : ''}`;
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			studioGenerating = false;
		}
	}

	// Posição (% do centro no quadro) e escala (% relativa ao fit inicial)
	let posX = $state(50);
	let posY = $state(50);
	let scalePct = $state(86);

	// Controles de Brilho, Contraste e Gama
	let brightness = $state(100);
	let contrast = $state(100);
	let gamma = $state(1);

	// Cores amostradas das bordas da imagem original para fundo contextual automático
	interface BorderPalette {
		top: string;
		bottom: string;
		left: string;
		right: string;
		avg: string;
		isTransparentBorder: boolean;
	}

	let borderPalette = $state<BorderPalette>({
		top: '#f4f6fa',
		bottom: '#e5e9f2',
		left: '#eef1f7',
		right: '#eef1f7',
		avg: '#eef1f7',
		isTransparentBorder: false
	});

	// Estado de arraste/redimensionamento direto no palco
	type DragMode = 'move' | 'resize' | null;
	let dragMode = $state<DragMode>(null);
	let startClientX = 0;
	let startClientY = 0;
	let startPosX = 50;
	let startPosY = 50;
	let startScale = 86;
	let startDist = 1;
	let snapCenterX = $state(false);
	let snapCenterY = $state(false);

	// Calcula se a foto está menor que o quadro (ativando visualmente o selo de fundo contextual)
	let contextBgActive = $derived(scalePct < 98 || Math.abs(posX - 50) > 1 || Math.abs(posY - 50) > 1);

	// Carrega o arquivo (original ou foto comercial gerada por IA) e amostra o fundo existente
	$effect(() => {
		const currentFile = activeFile;
		const isAiStudioShot = studioOverrideFile !== null;
		let cancelled = false;
		let localUrl: string | null = null;

		loadedImg = null;
		posX = 50;
		posY = 50;
		scalePct = isAiStudioShot ? 100 : 86;
		brightness = 100;
		contrast = 100;
		gamma = 1;

		(async () => {
			try {
				const safe = await resolveBrowserSafePreview(currentFile, { maxDim: 2048 });
				if (cancelled) {
					if (safe?.url) URL.revokeObjectURL(safe.url);
					return;
				}
				localUrl = safe?.url ?? URL.createObjectURL(currentFile);
				const img = await loadImage(localUrl);
				if (cancelled) return;

				imgNaturalW = img.naturalWidth || img.width || 1;
				imgNaturalH = img.naturalHeight || img.height || 1;
				borderPalette = sampleImageBorderContext(img);
				loadedImg = img;
			} catch {
				// ignora falha transitória
			}
		})();

		return () => {
			cancelled = true;
			if (localUrl) {
				URL.revokeObjectURL(localUrl);
				localUrl = null;
			}
		};
	});

	// Registra o exportador no componente pai para salvar posição + escala + fundo contextual ao baixar
	$effect(() => {
		onRegisterExporter?.(exportComposedFile);
	});

	// Redesenha a prévia ao vivo sempre que imagem, posição, escala ou dimensões mudam
	$effect(() => {
		const img = loadedImg;
		const canvas = previewCanvas;
		const w = Math.max(200, targetWidth);
		const h = Math.max(200, targetHeight);
		const x = posX;
		const y = posY;
		const s = scalePct;
		const palette = borderPalette;
		const b = brightness;
		const c = contrast;
		const g = gamma;

		if (!img || !canvas) return;

		const previewMax = 760;
		const ratio = Math.min(1, previewMax / Math.max(w, h));
		const cw = Math.max(160, Math.round(w * ratio));
		const ch = Math.max(160, Math.round(h * ratio));

		if (canvas.width !== cw) canvas.width = cw;
		if (canvas.height !== ch) canvas.height = ch;

		renderComposition(canvas, img, cw, ch, x, y, s, palette, { brightness: b, contrast: c, gamma: g });
	});

	function loadImage(src: string): Promise<HTMLImageElement> {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('Falha ao carregar imagem'));
			img.src = src;
		});
	}

	/**
	 * Amostra os pixels das 4 bordas da imagem original para extrair o contexto de cor/luz
	 * existente, permitindo sintetizar um fundo contínuo quando a foto for reduzida.
	 */
	function sampleImageBorderContext(img: HTMLImageElement): BorderPalette {
		const sampleSize = 64;
		const off = document.createElement('canvas');
		off.width = sampleSize;
		off.height = sampleSize;
		const ctx = off.getContext('2d');
		if (!ctx) {
			return {
				top: '#f4f6fa',
				bottom: '#e5e9f2',
				left: '#eef1f7',
				right: '#eef1f7',
				avg: '#eef1f7',
				isTransparentBorder: false
			};
		}

		ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
		const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

		const avgRegion = (x0: number, y0: number, x1: number, y1: number) => {
			let r = 0;
			let g = 0;
			let b = 0;
			let opaque = 0;
			let total = 0;
			for (let yy = y0; yy < y1; yy++) {
				for (let xx = x0; xx < x1; xx++) {
					const idx = (yy * sampleSize + xx) * 4;
					const a = data[idx + 3];
					total++;
					if (a > 24) {
						r += data[idx];
						g += data[idx + 1];
						b += data[idx + 2];
						opaque++;
					}
				}
			}
			if (opaque === 0) return { rgb: [244, 246, 250] as [number, number, number], opaqueRatio: 0 };
			return {
				rgb: [Math.round(r / opaque), Math.round(g / opaque), Math.round(b / opaque)] as [
					number,
					number,
					number
				],
				opaqueRatio: opaque / Math.max(1, total)
			};
		};

		const top = avgRegion(0, 0, sampleSize, 4);
		const bottom = avgRegion(0, sampleSize - 4, sampleSize, sampleSize);
		const left = avgRegion(0, 0, 4, sampleSize);
		const right = avgRegion(sampleSize - 4, 0, sampleSize, sampleSize);

		const avgOpaque = (top.opaqueRatio + bottom.opaqueRatio + left.opaqueRatio + right.opaqueRatio) / 4;
		if (avgOpaque < 0.35) {
			// Imagem já tem fundo transparente (recorte PNG): usa estúdio limpo suave
			return {
				top: '#ffffff',
				bottom: '#eef2f7',
				left: '#f8fafc',
				right: '#f1f5f9',
				avg: '#f8fafc',
				isTransparentBorder: true
			};
		}

		const avgRgb: [number, number, number] = [
			Math.round((top.rgb[0] + bottom.rgb[0] + left.rgb[0] + right.rgb[0]) / 4),
			Math.round((top.rgb[1] + bottom.rgb[1] + left.rgb[1] + right.rgb[1]) / 4),
			Math.round((top.rgb[2] + bottom.rgb[2] + left.rgb[2] + right.rgb[2]) / 4)
		];

		const toCss = (c: [number, number, number]) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
		return {
			top: toCss(top.rgb),
			bottom: toCss(bottom.rgb),
			left: toCss(left.rgb),
			right: toCss(right.rgb),
			avg: toCss(avgRgb),
			isTransparentBorder: false
		};
	}

	function computeDrawRect(canvasW: number, canvasH: number, imgW: number, imgH: number, xPct: number, yPct: number, sPct: number) {
		const baseFit = Math.min(canvasW / Math.max(1, imgW), canvasH / Math.max(1, imgH));
		const drawW = Math.max(16, imgW * baseFit * (sPct / 100));
		const drawH = Math.max(16, imgH * baseFit * (sPct / 100));
		const drawX = (xPct / 100) * canvasW - drawW / 2;
		const drawY = (yPct / 100) * canvasH - drawH / 2;
		return { drawX, drawY, drawW, drawH };
	}

	/**
	 * Renderiza a composição completa:
	 * 1. Fundo contextual sintetizado a partir das cores/iluminação das bordas + extensão ambiente suave
	 * 2. Imagem do produto posicionada e redimensionada com transição suave nas bordas quando reduzida
	 */
	function renderComposition(
		canvas: HTMLCanvasElement,
		img: HTMLImageElement,
		cw: number,
		ch: number,
		xPct: number,
		yPct: number,
		sPct: number,
		palette: BorderPalette,
		tone?: { brightness: number; contrast: number; gamma: number }
	) {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		ctx.clearRect(0, 0, cw, ch);

		// 1. Base contextual com gradiente vertical + horizontal fiel às bordas da foto original
		const vGrad = ctx.createLinearGradient(0, 0, 0, ch);
		vGrad.addColorStop(0, palette.top);
		vGrad.addColorStop(0.5, palette.avg);
		vGrad.addColorStop(1, palette.bottom);
		ctx.fillStyle = vGrad;
		ctx.fillRect(0, 0, cw, ch);

		const hGrad = ctx.createLinearGradient(0, 0, cw, 0);
		hGrad.addColorStop(0, palette.left);
		hGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
		hGrad.addColorStop(1, palette.right);
		ctx.save();
		ctx.globalAlpha = 0.45;
		ctx.fillStyle = hGrad;
		ctx.fillRect(0, 0, cw, ch);
		ctx.restore();

		// 2. Extensão ambiente desfocada da própria cena para manter textura e iluminação reais
		if (!palette.isTransparentBorder) {
			ctx.save();
			const blurPx = Math.max(18, Math.round(Math.max(cw, ch) * 0.055));
			ctx.filter = `blur(${blurPx}px) saturate(1.06)`;
			ctx.globalAlpha = 0.68;
			const coverScale = Math.max(cw / Math.max(1, img.naturalWidth), ch / Math.max(1, img.naturalHeight)) * 1.18;
			const bgW = img.naturalWidth * coverScale;
			const bgH = img.naturalHeight * coverScale;
			ctx.drawImage(img, (cw - bgW) / 2, (ch - bgH) / 2, bgW, bgH);
			ctx.restore();

			// Véu suave com a cor média das bordas para uniformizar transições
			ctx.save();
			ctx.globalAlpha = 0.34;
			ctx.fillStyle = palette.avg;
			ctx.fillRect(0, 0, cw, ch);
			ctx.restore();
		} else {
			// Recorte transparente: iluminação radial suave de estúdio
			const rad = ctx.createRadialGradient(cw * 0.5, ch * 0.46, cw * 0.08, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.72);
			rad.addColorStop(0, '#ffffff');
			rad.addColorStop(1, '#e6ecf5');
			ctx.fillStyle = rad;
			ctx.fillRect(0, 0, cw, ch);
		}

		// 3. Desenha a foto principal na posição e tamanho escolhidos pelo usuário
		const { drawX, drawY, drawW, drawH } = computeDrawRect(cw, ch, img.naturalWidth, img.naturalHeight, xPct, yPct, sPct);

		// Sombra sutil de contato quando a imagem tem bordas transparentes (recorte de produto)
		if (palette.isTransparentBorder) {
			ctx.save();
			ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
			ctx.shadowBlur = Math.max(12, Math.round(cw * 0.025));
			ctx.shadowOffsetY = Math.max(4, Math.round(ch * 0.01));
			ctx.drawImage(img, drawX, drawY, drawW, drawH);
			ctx.restore();
		} else {
			ctx.drawImage(img, drawX, drawY, drawW, drawH);

			// Se a imagem foi reduzida dentro do quadro, suaviza levemente o encontro das bordas com o fundo contextual
			if (sPct < 96) {
				const feather = Math.max(6, Math.round(Math.min(drawW, drawH) * 0.045));
				ctx.save();
				ctx.strokeStyle = palette.avg;
				ctx.lineWidth = feather;
				ctx.filter = `blur(${Math.max(4, Math.round(feather * 0.65))}px)`;
				ctx.globalAlpha = 0.55;
				ctx.strokeRect(drawX, drawY, drawW, drawH);
				ctx.restore();
			}
		}

		// 4. Aplica Brilho, Contraste e Gama finais (preservando fidelidade entre prévia e exportação)
		if (tone) {
			applyToneAdjustmentsToCanvas(canvas, tone);
		}
	}

	/**
	 * Gera o arquivo final em alta resolução (targetWidth x targetHeight) com o posicionamento,
	 * redimensionamento, fundo contextual e Brilho/Contraste/Gama aplicados.
	 */
	export async function exportComposedFile(): Promise<File> {
		if (!loadedImg) return file;

		const outW = Math.max(200, Math.round(targetWidth));
		const outH = Math.max(200, Math.round(targetHeight));
		const off = document.createElement('canvas');
		off.width = outW;
		off.height = outH;

		renderComposition(off, loadedImg, outW, outH, posX, posY, scalePct, borderPalette, {
			brightness,
			contrast,
			gamma
		});

		const blob = await new Promise<Blob | null>((resolve) => off.toBlob((b) => resolve(b), 'image/png', 0.96));
		if (!blob) return file;

		const baseName = file.name.replace(/\.[^.]+$/, '');
		return new File([blob], `${baseName}_ecom_${outW}x${outH}.png`, { type: 'image/png' });
	}

	// Caixa visual interativa (em % do palco) para mostrar o contorno e as 4 alças de redimensionamento
	let overlayBox = $derived.by(() => {
		const w = Math.max(200, targetWidth);
		const h = Math.max(200, targetHeight);
		const r = computeDrawRect(w, h, imgNaturalW, imgNaturalH, posX, posY, scalePct);
		return {
			leftPct: (r.drawX / w) * 100,
			topPct: (r.drawY / h) * 100,
			widthPct: (r.drawW / w) * 100,
			heightPct: (r.drawH / h) * 100
		};
	});

	let pinchSession: PinchSession = createIdlePinchSession();
	const detectDoubleTap = createDoubleTapDetector(300);

	function startMove(e: PointerEvent) {
		if (pinchSession.active) return;
		e.preventDefault();
		e.stopPropagation();
		if (detectDoubleTap('ecom-subject')) {
			posX = 50;
			posY = 50;
			scalePct = 100;
			return;
		}
		dragMode = 'move';
		startClientX = e.clientX;
		startClientY = e.clientY;
		startPosX = posX;
		startPosY = posY;
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {}
	}

	function onTouchStartStage(e: TouchEvent) {
		if (e.touches.length < 2) return;
		dragMode = null;
		const s = beginPinchGesture(e, {
			x: posX,
			y: posY,
			size: scalePct,
			rotation: 0,
			minSize: 20,
			maxSize: 150,
			allowRotate: false
		});
		if (s) pinchSession = s;
	}

	function onTouchMoveStage(e: TouchEvent) {
		if (!pinchSession.active || e.touches.length < 2) return;
		const upd = updatePinchGesture(e, pinchSession, stageEl);
		if (!upd) return;
		posX = Math.max(5, Math.min(95, upd.x));
		posY = Math.max(5, Math.min(95, upd.y));
		scalePct = upd.size;
	}

	function onTouchEndStage(e: TouchEvent) {
		if (e.touches.length < 2 && pinchSession.active) {
			pinchSession = createIdlePinchSession();
		}
	}

	function startResize(e: PointerEvent) {
		if (!stageEl) return;
		e.preventDefault();
		e.stopPropagation();
		const rect = stageEl.getBoundingClientRect();
		const cx = rect.left + (posX / 100) * rect.width;
		const cy = rect.top + (posY / 100) * rect.height;
		dragMode = 'resize';
		startScale = scalePct;
		startDist = Math.max(12, Math.hypot(e.clientX - cx, e.clientY - cy));
	}

	function onPointerMove(e: PointerEvent) {
		if (!dragMode || !stageEl) return;
		const rect = stageEl.getBoundingClientRect();

		if (dragMode === 'move') {
			const dx = ((e.clientX - startClientX) / rect.width) * 100;
			const dy = ((e.clientY - startClientY) / rect.height) * 100;
			let nextX = Math.max(5, Math.min(95, startPosX + dx));
			let nextY = Math.max(5, Math.min(95, startPosY + dy));

			// Imã suave no centro (50% / 50%)
			if (Math.abs(nextX - 50) < 2) {
				nextX = 50;
				snapCenterX = true;
			} else {
				snapCenterX = false;
			}
			if (Math.abs(nextY - 50) < 2) {
				nextY = 50;
				snapCenterY = true;
			} else {
				snapCenterY = false;
			}

			posX = Math.round(nextX * 10) / 10;
			posY = Math.round(nextY * 10) / 10;
		} else if (dragMode === 'resize') {
			const cx = rect.left + (posX / 100) * rect.width;
			const cy = rect.top + (posY / 100) * rect.height;
			const curDist = Math.max(10, Math.hypot(e.clientX - cx, e.clientY - cy));
			const factor = curDist / startDist;
			scalePct = Math.round(Math.max(20, Math.min(150, startScale * factor)));
		}
	}

	function endDrag() {
		dragMode = null;
		snapCenterX = false;
		snapCenterY = false;
	}
</script>

<svelte:window onpointermove={onPointerMove} onpointerup={endDrag} />

<div class="ecom-editor-shell">
	<div class="ecom-editor-head">
		<div>
			<strong>✂️ {appState.t.ecomEditorTitle} · {portalDisplayName}</strong>
			<div class="muted" style="font-size: 0.78rem;">{appState.t.ecomEditorHint}</div>
		</div>
		<div class="ecom-head-badges">
			<span class="badge mono">{targetWidth} × {targetHeight} px</span>
			{#if contextBgActive}
				<span class="badge badge-ok">{appState.t.ecomAutoContextBgBadge}</span>
			{/if}
		</div>
	</div>

	<!-- PALCO INTERATIVO (ARRRASTAR + REDIMENSIONAR PELOS 4 CANTOS) -->
	<div class="mobile-gesture-hint">
		🤏 {appState.L('Pinça: tamanho', 'Pinch: resize', 'Pellizco: tamaño')} · ✋ {appState.L('Arraste: mover', 'Drag: move', 'Arrastra: mover')} · 👆2× {appState.L('Centralizar', 'Center', 'Centrar')}
	</div>
	<div class="ecom-stage-wrap">
		<div
			bind:this={stageEl}
			class="ecom-stage"
			style="aspect-ratio: {targetWidth} / {targetHeight};"
			role="application"
			aria-label={appState.t.ecomEditorTitle}
			ontouchstart={onTouchStartStage}
			ontouchmove={onTouchMoveStage}
			ontouchend={onTouchEndStage}
			ontouchcancel={onTouchEndStage}
			oncontextmenu={(e) => e.preventDefault()}
			ondragstart={(e) => e.preventDefault()}
		>
			<canvas bind:this={previewCanvas} class="ecom-preview-canvas"></canvas>

			{#if snapCenterX}
				<div class="snap-line snap-v"></div>
			{/if}
			{#if snapCenterY}
				<div class="snap-line snap-h"></div>
			{/if}

			{#if loadedImg}
				<div
					class="ecom-selection-box"
					style="left:{overlayBox.leftPct}%; top:{overlayBox.topPct}%; width:{overlayBox.widthPct}%; height:{overlayBox.heightPct}%;"
					role="button"
					tabindex="0"
					onpointerdown={startMove}
				>
					<div class="ecom-handle nw" onpointerdown={startResize}></div>
					<div class="ecom-handle ne" onpointerdown={startResize}></div>
					<div class="ecom-handle sw" onpointerdown={startResize}></div>
					<div class="ecom-handle se" onpointerdown={startResize}></div>
				</div>
			{/if}
		</div>
	</div>

	<!-- FOTOGRAFIA COMERCIAL IA (MODO 3: BRIA PRODUCT SHOT / PHOTOROOM / GEMINI / ESTÚDIO BRANCO 84%) -->
	<div class="ecom-ai-studio-panel">
		<div class="ecom-ai-head">
			<div>
				<strong>✨ {appState.L('Fotografia Comercial com IA (Modo Estúdio)', 'AI Commercial Product Photography (Studio Mode)', 'Fotografía Comercial con IA (Modo Estudio)')}</strong>
				<div class="muted" style="font-size: 0.76rem;">
					{appState.L(
						'Enquadra o produto automaticamente e gera cenário comercial realista preservando 100% do rótulo e formato original.',
						'Automatically frames the product and creates a realistic commercial studio scene while preserving 100% of the original label and shape.',
						'Encuadra el producto automáticamente y genera un escenario comercial realista preservando el 100% del producto original.'
					)}
				</div>
			</div>
			{#if studioOverrideFile}
				<button
					type="button"
					class="btn btn-secondary"
					style="font-size:0.78rem; padding: 0.35rem 0.65rem;"
					onclick={() => {
						studioOverrideFile = null;
						studioInfo = null;
					}}
				>
					↩️ {appState.L('Restaurar Original', 'Restore Original', 'Restaurar Original')}
				</button>
			{/if}
		</div>

		<div class="ecom-presets-row">
			{#each ECOM_STUDIO_PRESETS as p (p.id)}
				<button
					type="button"
					class="ecom-preset-pill"
					class:active={studioScenePreset === p.id && !studioCustomPrompt.trim()}
					disabled={studioGenerating}
					onclick={() => {
						studioScenePreset = p.id;
						studioCustomPrompt = '';
					}}
				>
					<span>{p.icon} {appState.L(p.pt, p.en, p.es)}</span>
					<small>{p.credits} {appState.L('créditos', 'credits', 'créditos')}</small>
				</button>
			{/each}
		</div>

		<div class="ecom-ai-action-row">
			<input
				type="text"
				class="ecom-ai-prompt"
				bind:value={studioCustomPrompt}
				disabled={studioGenerating}
				placeholder={appState.L('Ou descreva um cenário comercial personalizado...', 'Or describe a custom commercial scene...', 'O describe un escenario comercial personalizado...')}
			/>
			<button
				type="button"
				class="btn btn-primary ecom-ai-go-btn"
				disabled={studioGenerating || !appState.token}
				onclick={() => void handleGenerateCommercialShot()}
			>
				{studioGenerating
					? '⏳ ' + appState.L('Gerando Foto Comercial...', 'Generating Studio Shot...', 'Generando Foto Comercial...')
					: '✨ ' + appState.L('Gerar Foto Comercial IA', 'Generate AI Product Shot', 'Generar Foto Comercial IA')}
			</button>
		</div>

		<small class="muted" style="font-size: 0.72rem;">
			ℹ️ {appState.L(
				'Todo conteúdo gerado por IA (dando certo ou errado) é salvo automaticamente na sua Biblioteca em "Criações IA".',
				'All AI-generated content is automatically saved in your Library under "AI Creations".',
				'Todo contenido generado por IA se guarda automáticamente en tu Biblioteca en "Creaciones IA".'
			)}
		</small>

		{#if studioError}
			<div class="ecom-ai-msg error">⚠️ {studioError}</div>
		{/if}
		{#if studioInfo}
			<div class="ecom-ai-msg ok">✅ {studioInfo}</div>
		{/if}
	</div>

	<!-- CONTROLES RÁPIDOS DE ESCALA, POSIÇÃO, LUZ/COR E TROCA DE IMAGEM -->
	<div class="ecom-editor-controls">
		<ToneAdjustmentsPanel bind:brightness bind:contrast bind:gamma compact />

		<div class="ecom-scale-field">
			<label for="ecom-scale-slider">
				{appState.t.ecomScaleLabel}: <strong>{scalePct}%</strong> · X {Math.round(posX)}% · Y {Math.round(posY)}%
			</label>
			<input id="ecom-scale-slider" type="range" min="20" max="150" bind:value={scalePct} />
		</div>

		<div class="ecom-quick-btns">
			<button
				type="button"
				class="btn"
				onclick={() => {
					posX = 50;
					posY = 50;
				}}
			>
				{appState.t.ecomCenterBtn}
			</button>
			<button
				type="button"
				class="btn"
				onclick={() => {
					posX = 50;
					posY = 50;
					scalePct = 100;
				}}
			>
				{appState.t.ecomFitBtn}
			</button>
			<button
				type="button"
				class="btn"
				onclick={() => {
					posX = 50;
					posY = 50;
					scalePct = 86;
					brightness = 100;
					contrast = 100;
					gamma = 1;
				}}
			>
				{appState.t.ecomResetBtn}
			</button>
			{#if onOpenCropEditor}
				<button type="button" class="btn" onclick={() => onOpenCropEditor?.(file)}>
					{appState.t.openInEditorBtn}
				</button>
			{/if}
			{#if onChangeFile}
				<button type="button" class="btn" onclick={onChangeFile}>
					{appState.t.changeFileBtn}
				</button>
			{/if}
		</div>
	</div>
</div>

<style>
	.ecom-editor-shell {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.ecom-editor-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}

	.ecom-head-badges {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}

	.ecom-stage-wrap {
		display: flex;
		justify-content: center;
		align-items: center;
		padding: 0.85rem;
		border-radius: 16px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}

	.ecom-stage {
		position: relative;
		width: 100%;
		max-width: 440px;
		max-height: 440px;
		border-radius: 12px;
		overflow: hidden;
		box-shadow: 0 14px 36px rgba(0, 0, 0, 0.25);
		border: 1px solid color-mix(in srgb, var(--brand-primary) 35%, var(--border));
		user-select: none;
		-webkit-user-select: none;
		touch-action: pan-y;
	}

	.ecom-preview-canvas {
		width: 100%;
		height: 100%;
		display: block;
		pointer-events: none;
	}

	.snap-line {
		position: absolute;
		pointer-events: none;
		z-index: 4;
		background: var(--brand-accent);
		opacity: 0.85;
	}

	.snap-v {
		top: 0;
		bottom: 0;
		left: 50%;
		width: 1.5px;
		transform: translateX(-50%);
	}

	.snap-h {
		left: 0;
		right: 0;
		top: 50%;
		height: 1.5px;
		transform: translateY(-50%);
	}

	.ecom-selection-box {
		position: absolute;
		border: 2px dashed color-mix(in srgb, var(--brand-primary) 90%, #ffffff);
		box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.45);
		cursor: grab;
		z-index: 5;
		touch-action: none;
	}

	.ecom-selection-box:active {
		cursor: grabbing;
	}

	.ecom-handle {
		position: absolute;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: #ffffff;
		border: 2.5px solid var(--brand-primary);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
		z-index: 6;
	}

	.ecom-handle.nw {
		top: -7px;
		left: -7px;
		cursor: nwse-resize;
	}

	.ecom-handle.ne {
		top: -7px;
		right: -7px;
		cursor: nesw-resize;
	}

	.ecom-handle.sw {
		bottom: -7px;
		left: -7px;
		cursor: nesw-resize;
	}

	.ecom-handle.se {
		bottom: -7px;
		right: -7px;
		cursor: nwse-resize;
	}

	.ecom-editor-controls {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		padding: 0.75rem 0.9rem;
		border-radius: 14px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}

	.ecom-scale-field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		font-size: 0.82rem;
	}

	.ecom-quick-btns {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	@media (max-width: 768px) {
		.ecom-stage-wrap {
			padding: 0.35rem;
			border-radius: 12px;
		}
		.ecom-stage {
			max-width: 100%;
			max-height: 56dvh;
			touch-action: none;
			user-select: none;
			-webkit-user-select: none;
		}
		.ecom-selection-box,
		.ecom-handle {
			touch-action: none;
		}
		.ecom-handle {
			width: 24px;
			height: 24px;
		}
		.ecom-handle.nw { top: -12px; left: -12px; }
		.ecom-handle.ne { top: -12px; right: -12px; }
		.ecom-handle.sw { bottom: -12px; left: -12px; }
		.ecom-handle.se { bottom: -12px; right: -12px; }
	}
	.ecom-stage {
		touch-action: none;
	}
	.ecom-ai-studio-panel {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		padding: 0.85rem 0.95rem;
		border-radius: 14px;
		background: color-mix(in srgb, var(--brand-primary) 7%, var(--surface-2));
		border: 1.5px solid color-mix(in srgb, var(--brand-primary) 35%, var(--border));
	}
	.ecom-ai-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.65rem;
		flex-wrap: wrap;
	}
	.ecom-presets-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}
	.ecom-preset-pill {
		display: inline-flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.1rem;
		padding: 0.42rem 0.7rem;
		border-radius: 11px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		font-size: 0.78rem;
		font-weight: 700;
		cursor: pointer;
		transition: border-color 0.15s ease, background 0.15s ease, transform 0.15s ease;
	}
	.ecom-preset-pill small {
		font-size: 0.67rem;
		font-weight: 600;
		color: var(--text-muted);
	}
	.ecom-preset-pill:hover {
		border-color: var(--brand-primary);
		transform: translateY(-1px);
	}
	.ecom-preset-pill.active {
		background: color-mix(in srgb, var(--brand-primary) 18%, var(--surface));
		border-color: var(--brand-primary);
		box-shadow: 0 0 0 1px color-mix(in srgb, var(--brand-accent) 40%, transparent);
	}
	.ecom-ai-action-row {
		display: flex;
		gap: 0.55rem;
		flex-wrap: wrap;
	}
	.ecom-ai-prompt {
		flex: 1 1 220px;
		padding: 0.55rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		font-size: 0.83rem;
	}
	.ecom-ai-go-btn {
		white-space: nowrap;
	}
	.ecom-ai-msg {
		padding: 0.5rem 0.75rem;
		border-radius: 10px;
		font-size: 0.8rem;
		font-weight: 600;
	}
	.ecom-ai-msg.error {
		background: rgba(239, 68, 68, 0.14);
		border: 1px solid rgba(239, 68, 68, 0.4);
		color: #f87171;
	}
	.ecom-ai-msg.ok {
		background: rgba(16, 185, 129, 0.14);
		border: 1px solid rgba(16, 185, 129, 0.4);
		color: #34d399;
	}
	.ecom-editor-shell,
	.ecom-stage-wrap,
	.ecom-editor-controls {
		scrollbar-width: thin;
		scrollbar-color: var(--brand-primary) color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
	}
	.ecom-editor-shell ::-webkit-scrollbar {
		width: 8px;
		height: 8px;
	}
	.ecom-editor-shell ::-webkit-scrollbar-track {
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		border-radius: 999px;
	}
	.ecom-editor-shell ::-webkit-scrollbar-thumb {
		background: var(--brand-gradient);
		border-radius: 999px;
		border: 2px solid transparent;
		background-clip: content-box;
	}
	.ecom-editor-shell ::-webkit-scrollbar-thumb:hover {
		background: color-mix(in srgb, var(--brand-accent) 40%, var(--brand-primary));
		border: 1px solid transparent;
		background-clip: content-box;
	}
	.mobile-gesture-hint {
		display: none;
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--text-muted);
		text-align: center;
		padding: 0.3rem 0.6rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 26%, var(--border));
	}
	@media (max-width: 900px), (pointer: coarse) {
		.mobile-gesture-hint {
			display: block;
		}
	}
</style>
