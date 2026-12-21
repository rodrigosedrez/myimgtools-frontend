<script lang="ts">
	import { appState } from '$lib/stores.svelte';

	export interface PaperFormatSpec {
		id: string;
		labelPt: string;
		labelEn: string;
		labelEs: string;
		mmLabel: string;
		w: number; // px @ 150 DPI
		h: number; // px @ 150 DPI
	}

	const PAPER_FORMATS: PaperFormatSpec[] = [
		{ id: 'a4', labelPt: 'A4 Padrão', labelEn: 'A4 Standard', labelEs: 'A4 Estándar', mmLabel: '210 × 297 mm', w: 1240, h: 1754 },
		{ id: 'a5', labelPt: 'A5 Panfleto', labelEn: 'A5 Flyer', labelEs: 'A5 Volante', mmLabel: '148 × 210 mm', w: 874, h: 1240 },
		{ id: 'a3', labelPt: 'A3 Cartaz', labelEn: 'A3 Poster', labelEs: 'A3 Póster', mmLabel: '297 × 420 mm', w: 1754, h: 2480 },
		{ id: 'a6', labelPt: 'A6 Mini Flyer', labelEn: 'A6 Mini Flyer', labelEs: 'A6 Mini Volante', mmLabel: '105 × 148 mm', w: 620, h: 874 },
		{ id: 'letter', labelPt: 'Carta (US Letter)', labelEn: 'US Letter', labelEs: 'Carta (US Letter)', mmLabel: '216 × 279 mm', w: 1275, h: 1650 },
		{ id: 'postcard', labelPt: 'Cartão Postal', labelEn: 'Postcard', labelEs: 'Postal', mmLabel: '100 × 150 mm', w: 600, h: 900 }
	];

	let {
		open = $bindable(false),
		renderPreviewCanvas,
		onApplyPaperToEditor,
		onExportPrint
	}: {
		open: boolean;
		renderPreviewCanvas: (opts: {
			targetW: number;
			targetH: number;
			marginPct: number;
			whiteBackground: boolean;
		}) => Promise<HTMLCanvasElement | null>;
		onApplyPaperToEditor: (w: number, h: number) => void;
		onExportPrint: (opts: { targetW: number; targetH: number; marginPct: number; paperName: string }) => Promise<void>;
	} = $props();

	let selectedPaperId = $state<string>('a4');
	let orientation = $state<'portrait' | 'landscape'>('portrait');
	let marginPct = $state<number>(4); // 0, 4, 8%
	let previewUrl = $state<string | null>(null);
	let loadingPreview = $state(false);
	let exporting = $state(false);

	let currentPaper = $derived(PAPER_FORMATS.find((p) => p.id === selectedPaperId) ?? PAPER_FORMATS[0]);
	let targetW = $derived(orientation === 'portrait' ? currentPaper.w : currentPaper.h);
	let targetH = $derived(orientation === 'portrait' ? currentPaper.h : currentPaper.w);

	$effect(() => {
		if (!open) return;
		const _w = targetW;
		const _h = targetH;
		const _m = marginPct;
		let cancelled = false;
		loadingPreview = true;

		void renderPreviewCanvas({
			targetW: _w,
			targetH: _h,
			marginPct: _m,
			whiteBackground: true
		})
			.then((canvas) => {
				if (cancelled || !canvas) return;
				const nextUrl = canvas.toDataURL('image/png');
				previewUrl = nextUrl;
			})
			.finally(() => {
				if (!cancelled) loadingPreview = false;
			});

		return () => {
			cancelled = true;
		};
	});

	async function handleExport() {
		exporting = true;
		try {
			await onExportPrint({
				targetW,
				targetH,
				marginPct,
				paperName: `${currentPaper.id.toUpperCase()}_${orientation}`
			});
			open = false;
		} finally {
			exporting = false;
		}
	}

	function handleApplyToEditor() {
		onApplyPaperToEditor(targetW, targetH);
		open = false;
	}
</script>

{#if open}
	<div
		class="print-modal-backdrop"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) open = false;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') open = false;
		}}
	>
		<div class="print-modal-card">
			<header class="print-modal-header">
				<div>
					<h3>🖨️ {appState.L('Versão para Impressão', 'Print Version', 'Versión para Impresión')}</h3>
					<p class="print-sub">
						{appState.L(
							'Fundo branco puro e dimensionamento em tamanhos oficiais de papel para conferir como ficará impresso.',
							'Pure white background and official paper sizes so you can preview exactly how it will print.',
							'Fondo blanco puro y tamaños oficiales de papel para verificar cómo quedará impreso.'
						)}
					</p>
				</div>
				<button type="button" class="print-close-btn" aria-label="Fechar" onclick={() => (open = false)}>✕</button>
			</header>

			<div class="print-modal-body">
				<div class="print-controls">
					<div class="print-section-title">
						📄 {appState.L('Tamanho do Papel', 'Paper Size', 'Tamaño de Papel')}
					</div>
					<div class="paper-grid">
						{#each PAPER_FORMATS as pf (pf.id)}
							<button
								type="button"
								class="paper-pill"
								class:active={selectedPaperId === pf.id}
								onclick={() => (selectedPaperId = pf.id)}
							>
								<strong>{appState.L(pf.labelPt, pf.labelEn, pf.labelEs)}</strong>
								<small>{pf.mmLabel}</small>
							</button>
						{/each}
					</div>

					<div class="print-section-title" style="margin-top: 0.75rem;">
						📐 {appState.L('Orientação', 'Orientation', 'Orientación')}
					</div>
					<div class="orient-row">
						<button
							type="button"
							class="paper-pill"
							class:active={orientation === 'portrait'}
							onclick={() => (orientation = 'portrait')}
						>
							▮ {appState.L('Retrato (Vertical)', 'Portrait', 'Vertical')}
						</button>
						<button
							type="button"
							class="paper-pill"
							class:active={orientation === 'landscape'}
							onclick={() => (orientation = 'landscape')}
						>
							▬ {appState.L('Paisagem (Horizontal)', 'Landscape', 'Horizontal')}
						</button>
					</div>

					<div class="print-section-title" style="margin-top: 0.75rem;">
						📏 {appState.L('Margem branca de impressão', 'White print margin', 'Margen blanco de impresión')}
					</div>
					<div class="margin-row">
						<button type="button" class="paper-pill" class:active={marginPct === 0} onclick={() => (marginPct = 0)}>
							0 mm
						</button>
						<button type="button" class="paper-pill" class:active={marginPct === 4} onclick={() => (marginPct = 4)}>
							5 mm
						</button>
						<button type="button" class="paper-pill" class:active={marginPct === 8} onclick={() => (marginPct = 8)}>
							10 mm
						</button>
					</div>

					<div class="print-spec-badge">
						{appState.L('Resolução de saída:', 'Output resolution:', 'Resolución de salida:')}
						<strong>{targetW} × {targetH} px</strong>
					</div>

					<div class="print-actions">
						<button type="button" class="btn btn-secondary full" onclick={handleApplyToEditor}>
							📐 {appState.L('Aplicar tamanho ao editor', 'Apply size to editor', 'Aplicar tamaño al editor')}
						</button>
						<button
							type="button"
							class="btn btn-primary full"
							disabled={exporting}
							onclick={handleExport}
						>
							{exporting
								? appState.L('Preparando impressão...', 'Preparing print...', 'Preparando impresión...')
								: appState.L('🖨️ Finalizar Versão para Impressão', '🖨️ Finish Print Version', '🖨️ Finalizar Versión para Impresión')}
						</button>
					</div>
				</div>

				<div class="print-paper-stage">
					<div class="paper-sheet" style="aspect-ratio: {targetW} / {targetH};">
						{#if loadingPreview && !previewUrl}
							<div class="paper-loading">{appState.L('Carregando folha...', 'Loading sheet...', 'Cargando hoja...')}</div>
						{:else if previewUrl}
							<img src={previewUrl} alt="Prévia para impressão" class="paper-preview-img" />
						{/if}
					</div>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.print-modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 1200;
		background: rgba(2, 6, 23, 0.72);
		backdrop-filter: blur(6px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
	}
	.print-modal-card {
		width: min(980px, 100%);
		max-height: 92vh;
		overflow-y: auto;
		background: #ffffff;
		color: #0f172a;
		border-radius: 18px;
		box-shadow: 0 24px 70px rgba(0, 0, 0, 0.45);
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.print-modal-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
		border-bottom: 1px solid #e2e8f0;
		padding-bottom: 0.75rem;
	}
	.print-modal-header h3 {
		margin: 0;
		font-size: 1.15rem;
		color: #0f172a;
	}
	.print-sub {
		margin: 0.25rem 0 0;
		font-size: 0.84rem;
		color: #475569;
	}
	.print-close-btn {
		background: #f1f5f9;
		color: #0f172a;
		border: 1px solid #cbd5e1;
		border-radius: 10px;
		width: 34px;
		height: 34px;
		font-weight: 700;
		cursor: pointer;
	}
	.print-modal-body {
		display: grid;
		grid-template-columns: 320px 1fr;
		gap: 1.25rem;
		align-items: start;
	}
	@media (max-width: 780px) {
		.print-modal-body {
			grid-template-columns: 1fr;
		}
	}
	.print-controls {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.print-section-title {
		font-size: 0.82rem;
		font-weight: 700;
		color: #334155;
	}
	.paper-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}
	.orient-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}
	.margin-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.45rem;
	}
	.paper-pill {
		background: #f8fafc;
		color: #0f172a;
		border: 1.5px solid #cbd5e1;
		border-radius: 10px;
		padding: 0.5rem 0.55rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.15rem;
		font-size: 0.78rem;
		cursor: pointer;
		transition: all 0.15s ease;
	}
	.paper-pill small {
		font-size: 0.68rem;
		color: #64748b;
	}
	.paper-pill.active {
		border-color: #4f46e5;
		background: #eef2ff;
		color: #312e81;
	}
	.print-spec-badge {
		margin-top: 0.5rem;
		padding: 0.5rem 0.7rem;
		border-radius: 10px;
		background: #f1f5f9;
		color: #334155;
		font-size: 0.78rem;
		display: flex;
		justify-content: space-between;
	}
	.print-actions {
		margin-top: 0.65rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.print-paper-stage {
		background: #e2e8f0;
		border-radius: 14px;
		padding: 1.25rem;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 360px;
	}
	.paper-sheet {
		background: #ffffff;
		max-width: 100%;
		max-height: 62vh;
		width: auto;
		height: 100%;
		box-shadow: 0 12px 32px rgba(15, 23, 42, 0.25);
		border: 1px solid #cbd5e1;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
	}
	.paper-preview-img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		display: block;
	}
	.paper-loading {
		padding: 2rem;
		color: #64748b;
		font-size: 0.85rem;
	}
</style>
