<script lang="ts">
	import { appState } from '$lib/stores.svelte';

	/**
	 * Renderiza imagens geradas em um <canvas> protegido por camada transparente,
	 * impedindo "Salvar imagem como...", "Abrir imagem em uma nova guia" e arrastar
	 * a imagem para fora da página. O download ocorre exclusivamente pelo botão oficial.
	 */
	let {
		blob,
		alt = '',
		compact = false,
		maxHeight = 480,
		tileHeight
	}: {
		blob: Blob | null | undefined;
		alt?: string;
		compact?: boolean;
		maxHeight?: number;
		tileHeight?: number;
	} = $props();

	let canvasEl: HTMLCanvasElement | null = $state(null);
	let renderError = $state(false);

	$effect(() => {
		const currentBlob = blob;
		const canvas = canvasEl;
		let cancelled = false;

		renderError = false;
		if (!currentBlob || !canvas) return;

		(async () => {
			let tempUrl: string | null = null;
			try {
				let drawSource: CanvasImageSource;
				let srcW = 0;
				let srcH = 0;
				let bitmapToClose: ImageBitmap | null = null;

				if (typeof createImageBitmap === 'function') {
					try {
						const bmp = await createImageBitmap(currentBlob);
						bitmapToClose = bmp;
						drawSource = bmp;
						srcW = bmp.width;
						srcH = bmp.height;
					} catch {
						tempUrl = URL.createObjectURL(currentBlob);
						const img = await loadHtmlImage(tempUrl);
						drawSource = img;
						srcW = img.naturalWidth || img.width;
						srcH = img.naturalHeight || img.height;
					}
				} else {
					tempUrl = URL.createObjectURL(currentBlob);
					const img = await loadHtmlImage(tempUrl);
					drawSource = img;
					srcW = img.naturalWidth || img.width;
					srcH = img.naturalHeight || img.height;
				}

				if (cancelled || !canvas || srcW <= 0 || srcH <= 0) {
					bitmapToClose?.close();
					return;
				}

				// Limita resolução interna no canvas de pré-visualização mantendo nitidez
				const maxDim = compact ? Math.max(240, (tileHeight ?? 0) * 2) : 1600;
				const ratio = Math.min(1, maxDim / Math.max(srcW, srcH));
				const targetW = Math.max(1, Math.round(srcW * ratio));
				const targetH = Math.max(1, Math.round(srcH * ratio));

				canvas.width = targetW;
				canvas.height = targetH;

				const ctx = canvas.getContext('2d');
				if (ctx) {
					ctx.clearRect(0, 0, targetW, targetH);
					ctx.drawImage(drawSource, 0, 0, targetW, targetH);
				}

				bitmapToClose?.close();
			} catch {
				if (!cancelled) renderError = true;
			} finally {
				if (tempUrl) URL.revokeObjectURL(tempUrl);
			}
		})();

		return () => {
			cancelled = true;
		};
	});

	function loadHtmlImage(src: string): Promise<HTMLImageElement> {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('Falha ao decodificar imagem'));
			img.src = src;
		});
	}

	function blockEvent(e: Event) {
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<div
	class="protected-wrap"
	class:compact
	style={compact && tileHeight ? `height: ${tileHeight}px;` : ''}
	role="img"
	aria-label={alt}
	oncontextmenu={blockEvent}
	ondragstart={blockEvent}
>
	{#if renderError}
		<div class="protected-fallback">
			{appState.L('Pré-visualização pronta para download', 'Preview ready for download', 'Vista previa lista para descargar')}
		</div>
	{:else}
		<canvas
			bind:this={canvasEl}
			class="protected-canvas"
			style={compact ? (tileHeight ? `max-height: ${tileHeight - 4}px;` : '') : `max-height: ${maxHeight}px;`}
		></canvas>
		<div
			class="protected-shield"
			oncontextmenu={blockEvent}
			ondragstart={blockEvent}
		></div>
	{/if}
</div>

<style>
	.protected-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		max-width: 100%;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
		-webkit-user-drag: none;
	}

	.protected-wrap.compact {
		width: 100%;
		height: 76px;
	}

	.protected-canvas {
		display: block;
		max-width: 100%;
		height: auto;
		border-radius: 10px;
		box-shadow: 0 12px 30px rgba(0, 0, 0, 0.28);
		pointer-events: none;
		user-select: none;
		-webkit-user-drag: none;
	}

	.protected-wrap.compact .protected-canvas {
		max-width: 100%;
		max-height: 72px;
		width: auto;
		height: auto;
		border-radius: 6px;
		box-shadow: none;
	}

	.protected-shield {
		position: absolute;
		inset: 0;
		z-index: 2;
		background: transparent;
		cursor: default;
		user-select: none;
		-webkit-user-select: none;
		-webkit-user-drag: none;
		-webkit-touch-callout: none;
	}

	.protected-fallback {
		font-size: 0.85rem;
		color: var(--text-muted);
		padding: 1rem;
	}
</style>
