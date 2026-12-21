<script lang="ts">
	import { resolveBrowserSafePreview } from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';
	import ToneAdjustmentsPanel from '$lib/components/ToneAdjustmentsPanel.svelte';
	import {
		applyToneAdjustmentsToCanvas,
		applyToneAdjustmentsToFile,
		buildToneCssFilter,
		isDefaultToneAdjustments
	} from '$lib/imageAdjustments';

	/**
	 * Editor Global de Imagem com Réguas Horizontais e Verticais (px),
	 * guias de cursor em tempo real, área de corte arrastável (8 alças + mover) e
	 * marcações manuais precisas (Esquerda, Direita, Topo, Base + Redimensionamento opcional).
	 */
	let {
		file,
		mode = 'inline',
		busy = false,
		onApplyServerCrop,
		onApplyLocalFile,
		onClose
	}: {
		file: File;
		mode?: 'inline' | 'modal';
		busy?: boolean;
		onApplyServerCrop?: (opts: {
			trimLeft: number;
			trimRight: number;
			trimTop: number;
			trimBottom: number;
			resizeWidth?: number;
			resizeHeight?: number;
			format: string;
			adjustedFile?: File;
		}) => void | Promise<void>;
		onApplyLocalFile?: (editedFile: File) => void;
		onClose?: () => void;
	} = $props();

	let imgUrl = $state<string | null>(null);
	let imgEl: HTMLImageElement | null = null;
	let stageEl: HTMLDivElement | null = null;

	// Dimensões reais da imagem em pixels
	let naturalW = $state(0);
	let naturalH = $state(0);

	// Dimensões renderizadas no palco
	let displayW = $state(1);
	let displayH = $state(1);

	// Marcações manuais de corte (4 bordas em pixels reais)
	let trimLeft = $state(0);
	let trimRight = $state(0);
	let trimTop = $state(0);
	let trimBottom = $state(0);

	// Redimensionamento final opcional
	let resizeWidth = $state<number | undefined>(undefined);
	let resizeHeight = $state<number | undefined>(undefined);
	let outputFormat = $state('webp');

	// Controles de Brilho, Contraste e Gama
	let brightness = $state(100);
	let contrast = $state(100);
	let gamma = $state(1);
	let showTransparentBg = $state(false);
	const toneFilterId = `editor-gamma-${Math.random().toString(36).slice(2, 9)}`;
	let toneCssFilter = $derived(buildToneCssFilter({ brightness, contrast, gamma }, toneFilterId));

	// Posição do mouse nas réguas GIMP (px reais)
	let cursorX = $state<number | null>(null);
	let cursorY = $state<number | null>(null);

	// Estado de arraste na área de corte
	type DragHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se' | null;
	let activeDrag = $state<DragHandle>(null);
	let dragStartClientX = 0;
	let dragStartClientY = 0;
	let startL = 0;
	let startR = 0;
	let startT = 0;
	let startB = 0;

	$effect(() => {
		const currentFile = file;
		let cancelled = false;
		let localUrl: string | null = null;

		imgUrl = null;
		trimLeft = 0;
		trimRight = 0;
		trimTop = 0;
		trimBottom = 0;

		(async () => {
			try {
				const safe = await resolveBrowserSafePreview(currentFile, { maxDim: 2048 });
				if (cancelled) {
					if (safe?.url) URL.revokeObjectURL(safe.url);
					return;
				}
				localUrl = safe?.url ?? URL.createObjectURL(currentFile);
				imgUrl = localUrl;
			} catch {
				if (!cancelled) {
					localUrl = URL.createObjectURL(currentFile);
					imgUrl = localUrl;
				}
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

	let cropW = $derived(Math.max(1, naturalW - trimLeft - trimRight));
	let cropH = $derived(Math.max(1, naturalH - trimTop - trimBottom));

	// Escala entre px reais e px exibidos na tela
	let scaleX = $derived(naturalW > 0 ? displayW / naturalW : 1);
	let scaleY = $derived(naturalH > 0 ? displayH / naturalH : 1);

	// Coordenadas visuais da caixa de corte
	let boxLeft = $derived(trimLeft * scaleX);
	let boxTop = $derived(trimTop * scaleY);
	let boxWidth = $derived(Math.max(8, cropW * scaleX));
	let boxHeight = $derived(Math.max(8, cropH * scaleY));

	// Ticks das réguas estilo GIMP
	let hTicks = $derived.by(() => {
		if (!naturalW) return [];
		const step = pickRulerStep(naturalW, displayW);
		const ticks: { px: number; pos: number; major: boolean }[] = [];
		const minorStep = Math.max(1, step / 4);
		for (let px = 0; px <= naturalW; px += minorStep) {
			const rounded = Math.round(px);
			ticks.push({
				px: rounded,
				pos: rounded * scaleX,
				major: Math.abs(rounded % step) < 1
			});
		}
		return ticks;
	});

	let vTicks = $derived.by(() => {
		if (!naturalH) return [];
		const step = pickRulerStep(naturalH, displayH);
		const ticks: { px: number; pos: number; major: boolean }[] = [];
		const minorStep = Math.max(1, step / 4);
		for (let px = 0; px <= naturalH; px += minorStep) {
			const rounded = Math.round(px);
			ticks.push({
				px: rounded,
				pos: rounded * scaleY,
				major: Math.abs(rounded % step) < 1
			});
		}
		return ticks;
	});

	function pickRulerStep(natSize: number, dispSize: number) {
		const targetTicks = Math.max(4, Math.floor(dispSize / 75));
		const raw = natSize / targetTicks;
		const candidates = [20, 40, 50, 100, 200, 250, 400, 500, 1000, 2000];
		return candidates.find((c) => c >= raw) ?? 2000;
	}

	function syncDisplayedDimensions() {
		if (!imgEl) return;
		naturalW = imgEl.naturalWidth || 1;
		naturalH = imgEl.naturalHeight || 1;
		displayW = imgEl.clientWidth || 1;
		displayH = imgEl.clientHeight || 1;
	}

	function clampTrims() {
		if (!naturalW || !naturalH) return;
		trimLeft = Math.max(0, Math.min(trimLeft, naturalW - 10));
		trimRight = Math.max(0, Math.min(trimRight, naturalW - trimLeft - 10));
		trimTop = Math.max(0, Math.min(trimTop, naturalH - 10));
		trimBottom = Math.max(0, Math.min(trimBottom, naturalH - trimTop - 10));
	}

	function applyAspectRatio(ratioW: number, ratioH: number) {
		if (!naturalW || !naturalH) return;
		const targetRatio = ratioW / ratioH;
		const currentRatio = naturalW / naturalH;
		let targetW = naturalW;
		let targetH = naturalH;

		if (currentRatio > targetRatio) {
			targetW = Math.round(naturalH * targetRatio);
		} else {
			targetH = Math.round(naturalW / targetRatio);
		}

		const dx = Math.floor((naturalW - targetW) / 2);
		const dy = Math.floor((naturalH - targetH) / 2);
		trimLeft = dx;
		trimRight = naturalW - targetW - dx;
		trimTop = dy;
		trimBottom = naturalH - targetH - dy;
	}

	function resetCrop() {
		trimLeft = 0;
		trimRight = 0;
		trimTop = 0;
		trimBottom = 0;
		resizeWidth = undefined;
		resizeHeight = undefined;
	}

	function startDrag(handle: DragHandle, e: PointerEvent) {
		e.preventDefault();
		e.stopPropagation();
		activeDrag = handle;
		dragStartClientX = e.clientX;
		dragStartClientY = e.clientY;
		startL = trimLeft;
		startR = trimRight;
		startT = trimTop;
		startB = trimBottom;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function onPointerMoveStage(e: PointerEvent) {
		if (!stageEl || !naturalW || !naturalH) return;
		const rect = stageEl.getBoundingClientRect();
		const relX = Math.max(0, Math.min(displayW, e.clientX - rect.left));
		const relY = Math.max(0, Math.min(displayH, e.clientY - rect.top));
		cursorX = Math.round(relX / scaleX);
		cursorY = Math.round(relY / scaleY);

		if (!activeDrag) return;
		const dxPx = Math.round((e.clientX - dragStartClientX) / scaleX);
		const dyPx = Math.round((e.clientY - dragStartClientY) / scaleY);

		if (activeDrag === 'move') {
			const maxDx = startR;
			const minDx = -startL;
			const clampedDx = Math.max(minDx, Math.min(maxDx, dxPx));
			const maxDy = startB;
			const minDy = -startT;
			const clampedDy = Math.max(minDy, Math.min(maxDy, dyPx));
			trimLeft = startL + clampedDx;
			trimRight = startR - clampedDx;
			trimTop = startT + clampedDy;
			trimBottom = startB - clampedDy;
			return;
		}

		if (activeDrag.includes('w')) {
			trimLeft = Math.max(0, Math.min(naturalW - startR - 16, startL + dxPx));
		}
		if (activeDrag.includes('e')) {
			trimRight = Math.max(0, Math.min(naturalW - startL - 16, startR - dxPx));
		}
		if (activeDrag.includes('n')) {
			trimTop = Math.max(0, Math.min(naturalH - startB - 16, startT + dyPx));
		}
		if (activeDrag.includes('s')) {
			trimBottom = Math.max(0, Math.min(naturalH - startT - 16, startB - dyPx));
		}
	}

	function endDrag() {
		activeDrag = null;
	}

	async function exportLocalCroppedFile() {
		if (!imgEl || !naturalW || !naturalH) return;
		const outW = resizeWidth && resizeWidth > 0 ? resizeWidth : cropW;
		const outH = resizeHeight && resizeHeight > 0 ? resizeHeight : cropH;
		const canvas = document.createElement('canvas');
		canvas.width = outW;
		canvas.height = outH;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		ctx.drawImage(imgEl, trimLeft, trimTop, cropW, cropH, 0, 0, outW, outH);
		applyToneAdjustmentsToCanvas(canvas, { brightness, contrast, gamma });
		const mime = file.type === 'image/png' ? 'image/png' : 'image/webp';
		const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.94));
		if (!blob) return;

		const ext = mime === 'image/png' ? 'png' : 'webp';
		const baseName = file.name.replace(/\.[^.]+$/, '');
		const edited = new File([blob], `${baseName}_edited.${ext}`, { type: mime });
		onApplyLocalFile?.(edited);
	}

	async function handleServerCropClick() {
		if (!onApplyServerCrop) return;
		const adj = { brightness, contrast, gamma };
		const adjustedFile = isDefaultToneAdjustments(adj)
			? undefined
			: await applyToneAdjustmentsToFile(file, adj);
		await onApplyServerCrop({
			trimLeft,
			trimRight,
			trimTop,
			trimBottom,
			resizeWidth,
			resizeHeight,
			format: outputFormat,
			adjustedFile
		});
	}
</script>

<svelte:window onresize={syncDisplayedDimensions} onpointerup={endDrag} />

<div class="gimp-editor" class:is-modal={mode === 'modal'}>
	<div class="gimp-toolbar">
		<div class="gimp-title">
			<span>✂️ {appState.L('Editor de Imagem', 'Image Editor', 'Editor de Imagen')}</span>
			<span class="badge mono">{naturalW} × {naturalH} px → {cropW} × {cropH} px</span>
			{#if cursorX !== null && cursorY !== null}
				<span class="badge mono">X: {cursorX}px · Y: {cursorY}px</span>
			{/if}
		</div>

		<div class="ratio-pills">
			<label class="gimp-transp-toggle">
				<input type="checkbox" bind:checked={showTransparentBg} />
				<span>{appState.L('Ver fundo transparente', 'Show transparent background', 'Ver fondo transparente')}</span>
			</label>
			<button type="button" class="pill-btn" onclick={resetCrop}>Original</button>
			<button type="button" class="pill-btn" onclick={() => applyAspectRatio(1, 1)}>1:1</button>
			<button type="button" class="pill-btn" onclick={() => applyAspectRatio(4, 5)}>4:5</button>
			<button type="button" class="pill-btn" onclick={() => applyAspectRatio(16, 9)}>16:9</button>
			{#if onClose}
				<button type="button" class="pill-btn close-btn" onclick={onClose}>✕ {appState.L('Fechar', 'Close', 'Cerrar')}</button>
			{/if}
		</div>
	</div>

	<div class="gimp-body">
		<!-- PALCO COM RÉGUAS ESTILO GIMP (CANTO + RÉGUA TOPO + RÉGUA ESQUERDA + CANVAS) -->
		<div class="gimp-canvas-shell">
			<div class="ruler-corner mono">px</div>

			<!-- Régua Horizontal (Topo) -->
			<div class="ruler-h" style="width: {displayW}px;">
				{#each hTicks as t}
					<div class="tick-h" class:major={t.major} style="left: {t.pos}px;">
						{#if t.major}
							<span class="tick-label">{t.px}</span>
						{/if}
					</div>
				{/each}
				{#if cursorX !== null}
					<div class="ruler-cursor-h" style="left: {cursorX * scaleX}px;"></div>
				{/if}
			</div>

			<!-- Régua Vertical (Esquerda) -->
			<div class="ruler-v" style="height: {displayH}px;">
				{#each vTicks as t}
					<div class="tick-v" class:major={t.major} style="top: {t.pos}px;">
						{#if t.major}
							<span class="tick-label-v">{t.px}</span>
						{/if}
					</div>
				{/each}
				{#if cursorY !== null}
					<div class="ruler-cursor-v" style="top: {cursorY * scaleY}px;"></div>
				{/if}
			</div>

			<!-- Área da Imagem + Seleção de Corte Interativa -->
			<div
				bind:this={stageEl}
				class="gimp-stage"
				class:checkerboard={showTransparentBg}
				class:white-stage-bg={!showTransparentBg}
				onpointermove={onPointerMoveStage}
				onpointerleave={() => {
					cursorX = null;
					cursorY = null;
				}}
			>
				{#if imgUrl}
					<img
						bind:this={imgEl}
						src={imgUrl}
						alt={file.name}
						class="gimp-img"
						style="filter: {toneCssFilter};"
						draggable="false"
						onload={syncDisplayedDimensions}
					/>
				{/if}

				{#if naturalW > 0}
					<!-- Máscara escura fora da área selecionada (4 faixas) -->
					<div class="shade" style="top:0; left:0; width:100%; height:{boxTop}px;"></div>
					<div class="shade" style="top:{boxTop + boxHeight}px; left:0; width:100%; bottom:0;"></div>
					<div class="shade" style="top:{boxTop}px; left:0; width:{boxLeft}px; height:{boxHeight}px;"></div>
					<div
						class="shade"
						style="top:{boxTop}px; left:{boxLeft + boxWidth}px; right:0; height:{boxHeight}px;"
					></div>

					<!-- Caixa de Corte Interativa com Regra dos Terços e 8 Alças -->
					<div
						class="crop-box"
						style="left:{boxLeft}px; top:{boxTop}px; width:{boxWidth}px; height:{boxHeight}px;"
						onpointerdown={(e) => startDrag('move', e)}
					>
						<div class="grid-v1"></div>
						<div class="grid-v2"></div>
						<div class="grid-h1"></div>
						<div class="grid-h2"></div>

						<div class="handle nw" onpointerdown={(e) => startDrag('nw', e)}></div>
						<div class="handle ne" onpointerdown={(e) => startDrag('ne', e)}></div>
						<div class="handle sw" onpointerdown={(e) => startDrag('sw', e)}></div>
						<div class="handle se" onpointerdown={(e) => startDrag('se', e)}></div>
						<div class="handle n" onpointerdown={(e) => startDrag('n', e)}></div>
						<div class="handle s" onpointerdown={(e) => startDrag('s', e)}></div>
						<div class="handle w" onpointerdown={(e) => startDrag('w', e)}></div>
						<div class="handle e" onpointerdown={(e) => startDrag('e', e)}></div>
					</div>
				{/if}
			</div>
		</div>

		<!-- PAINEL LATERAL DE MARCAÇÕES MANUAIS -->
		<div class="gimp-controls">
			<h4>📐 {appState.L('Marcações Manuais (px)', 'Manual Trim Values (px)', 'Recorte Manual (px)')}</h4>
			<p class="muted" style="font-size: 0.78rem; margin-bottom: 0.75rem;">
				{appState.L('Arraste as bordas na imagem ou digite os valores exatos de corte.', 'Drag the handles on the image or type exact crop values.', 'Arrastra los bordes en la imagen o ingresa los valores exactos de recorte.')}
			</p>

			<div class="manual-grid">
				<div class="field">
					<label for="g-tl">⬅️ {appState.L('Esquerda (px)', 'Left (px)', 'Izquierda (px)')}</label>
					<input id="g-tl" type="number" min="0" bind:value={trimLeft} oninput={clampTrims} />
				</div>
				<div class="field">
					<label for="g-tr">➡️ {appState.L('Direita (px)', 'Right (px)', 'Derecha (px)')}</label>
					<input id="g-tr" type="number" min="0" bind:value={trimRight} oninput={clampTrims} />
				</div>
				<div class="field">
					<label for="g-tt">⬆️ {appState.L('Topo (px)', 'Top (px)', 'Arriba (px)')}</label>
					<input id="g-tt" type="number" min="0" bind:value={trimTop} oninput={clampTrims} />
				</div>
				<div class="field">
					<label for="g-tb">⬇️ {appState.L('Base (px)', 'Bottom (px)', 'Abajo (px)')}</label>
					<input id="g-tb" type="number" min="0" bind:value={trimBottom} oninput={clampTrims} />
				</div>
			</div>

			<div class="manual-grid" style="margin-top: 0.25rem;">
				<div class="field">
					<label for="g-rw">{appState.L('Largura final (opc.)', 'Output width (opt.)', 'Ancho final (opc.)')}</label>
					<input id="g-rw" type="number" min="0" placeholder="{cropW}" bind:value={resizeWidth} />
				</div>
				<div class="field">
					<label for="g-rh">{appState.L('Altura final (opc.)', 'Output height (opt.)', 'Alto final (opc.)')}</label>
					<input id="g-rh" type="number" min="0" placeholder="{cropH}" bind:value={resizeHeight} />
				</div>
			</div>

			<div style="margin: 0.65rem 0;">
				<ToneAdjustmentsPanel bind:brightness bind:contrast bind:gamma filterId={toneFilterId} compact />
			</div>

			{#if onApplyServerCrop}
				<div class="field">
					<label for="g-fmt">{appState.L('Formato de saída', 'Output format', 'Formato de salida')}</label>
					<select id="g-fmt" bind:value={outputFormat}>
						<option value="webp">WebP ({appState.L('Recomendado', 'Recommended', 'Recomendado')})</option>
						<option value="png">PNG ({appState.L('Sem perda', 'Lossless', 'Sin pérdida')})</option>
						<option value="jpg">JPG</option>
						<option value="avif">AVIF</option>
					</select>
				</div>
			{/if}

			<div class="ctrl-actions">
				{#if onApplyLocalFile}
					<button type="button" class="btn btn-primary full" onclick={exportLocalCroppedFile}>
						✓ {appState.L('Usar Imagem Editada no Campo', 'Use Edited Image in Field', 'Usar Imagen Editada en el Campo')}
					</button>
				{/if}

				{#if onApplyServerCrop}
					<button
						type="button"
						class="btn btn-primary full"
						disabled={busy}
						onclick={handleServerCropClick}
					>
						{busy ? appState.t.processing : '✂️ ' + appState.L('Aplicar Recorte & Ajustes', 'Apply Crop & Adjustments', 'Aplicar Recorte y Ajustes')}
					</button>
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	.gimp-transp-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.76rem;
		font-weight: 600;
		color: var(--text-muted);
		cursor: pointer;
		white-space: nowrap;
		margin-right: 0.35rem;
	}
	.gimp-transp-toggle input[type='checkbox'] {
		width: 14px;
		height: 14px;
		margin: 0;
		cursor: pointer;
	}
	.white-stage-bg {
		background: #ffffff !important;
	}
	.gimp-editor {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 16px;
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	.gimp-editor.is-modal {
		width: min(1100px, 96vw);
		max-height: 92vh;
		overflow-y: auto;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
	}

	.gimp-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.7rem 1rem;
		background: var(--surface-2);
		border-bottom: 1px solid var(--border);
	}

	.gimp-title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.92rem;
	}

	.ratio-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.pill-btn {
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		border-radius: 8px;
		padding: 0.3rem 0.65rem;
		font-size: 0.78rem;
		font-weight: 600;
	}

	.pill-btn:hover {
		border-color: var(--brand-primary);
	}

	.close-btn {
		background: rgba(239, 68, 68, 0.14);
		border-color: rgba(239, 68, 68, 0.35);
	}

	.gimp-body {
		display: grid;
		grid-template-columns: 1fr 270px;
		gap: 1rem;
		padding: 1rem;
		align-items: start;
	}

	.gimp-canvas-shell {
		display: grid;
		grid-template-columns: 28px auto;
		grid-template-rows: 24px auto;
		justify-content: center;
		background: #1b1f2a;
		border-radius: 12px;
		padding: 10px;
		overflow: auto;
		user-select: none;
	}

	.ruler-corner {
		width: 28px;
		height: 24px;
		background: #252b3b;
		color: #94a3b8;
		font-size: 10px;
		display: grid;
		place-items: center;
		border-right: 1px solid #3b445b;
		border-bottom: 1px solid #3b445b;
	}

	.ruler-h {
		position: relative;
		height: 24px;
		background: #252b3b;
		border-bottom: 1px solid #3b445b;
		overflow: hidden;
	}

	.tick-h {
		position: absolute;
		bottom: 0;
		width: 1px;
		height: 5px;
		background: #64748b;
	}

	.tick-h.major {
		height: 11px;
		background: #cbd5e1;
	}

	.tick-label {
		position: absolute;
		top: -11px;
		left: 3px;
		font-size: 9px;
		font-family: var(--font-mono);
		color: #cbd5e1;
		white-space: nowrap;
	}

	.ruler-cursor-h {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		background: #06b6d4;
		pointer-events: none;
	}

	.ruler-v {
		position: relative;
		width: 28px;
		background: #252b3b;
		border-right: 1px solid #3b445b;
		overflow: hidden;
	}

	.tick-v {
		position: absolute;
		right: 0;
		height: 1px;
		width: 5px;
		background: #64748b;
	}

	.tick-v.major {
		width: 11px;
		background: #cbd5e1;
	}

	.tick-label-v {
		position: absolute;
		left: -16px;
		top: 2px;
		font-size: 9px;
		font-family: var(--font-mono);
		color: #cbd5e1;
		writing-mode: vertical-rl;
		transform: rotate(180deg);
	}

	.ruler-cursor-v {
		position: absolute;
		left: 0;
		right: 0;
		height: 2px;
		background: #06b6d4;
		pointer-events: none;
	}

	.gimp-stage {
		position: relative;
		display: inline-block;
		line-height: 0;
		touch-action: none;
	}

	.gimp-img {
		display: block;
		max-width: 100%;
		max-height: 460px;
		width: auto;
		height: auto;
		pointer-events: none;
	}

	.shade {
		position: absolute;
		background: rgba(5, 8, 20, 0.58);
		pointer-events: none;
	}

	.crop-box {
		position: absolute;
		border: 2px solid #06b6d4;
		box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.75) inset;
		cursor: move;
	}

	.grid-v1,
	.grid-v2,
	.grid-h1,
	.grid-h2 {
		position: absolute;
		pointer-events: none;
		background: rgba(255, 255, 255, 0.35);
	}

	.grid-v1 {
		top: 0;
		bottom: 0;
		left: 33.33%;
		width: 1px;
	}
	.grid-v2 {
		top: 0;
		bottom: 0;
		left: 66.66%;
		width: 1px;
	}
	.grid-h1 {
		left: 0;
		right: 0;
		top: 33.33%;
		height: 1px;
	}
	.grid-h2 {
		left: 0;
		right: 0;
		top: 66.66%;
		height: 1px;
	}

	.handle {
		position: absolute;
		width: 12px;
		height: 12px;
		background: #ffffff;
		border: 2px solid #4f46e5;
		border-radius: 3px;
	}

	.handle.nw {
		top: -6px;
		left: -6px;
		cursor: nwse-resize;
	}
	.handle.ne {
		top: -6px;
		right: -6px;
		cursor: nesw-resize;
	}
	.handle.sw {
		bottom: -6px;
		left: -6px;
		cursor: nesw-resize;
	}
	.handle.se {
		bottom: -6px;
		right: -6px;
		cursor: nwse-resize;
	}
	.handle.n {
		top: -6px;
		left: calc(50% - 6px);
		cursor: ns-resize;
	}
	.handle.s {
		bottom: -6px;
		left: calc(50% - 6px);
		cursor: ns-resize;
	}
	.handle.w {
		left: -6px;
		top: calc(50% - 6px);
		cursor: ew-resize;
	}
	.handle.e {
		right: -6px;
		top: calc(50% - 6px);
		cursor: ew-resize;
	}

	.gimp-controls {
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 0.9rem;
	}

	.manual-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
		margin-bottom: 0.65rem;
	}

	.field label {
		font-size: 0.76rem;
		font-weight: 600;
		color: var(--text-muted);
	}

	.ctrl-actions {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}

	.full {
		width: 100%;
	}

	@media (max-width: 1100px) {
		.gimp-body {
			grid-template-columns: minmax(0, 1fr);
			padding: 0.5rem;
			gap: 0.75rem;
		}
		.gimp-canvas-shell {
			padding: 6px;
			max-width: 100%;
			width: 100%;
			overflow-x: auto;
			-webkit-overflow-scrolling: touch;
		}
		.gimp-img {
			max-width: calc(100vw - 84px);
			max-height: 52dvh;
		}
	}
</style>
