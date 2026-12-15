<script lang="ts">
	import { isDefaultToneAdjustments } from '$lib/imageAdjustments';

	let {
		brightness = $bindable(100),
		contrast = $bindable(100),
		gamma = $bindable(1),
		title = 'Luz & Cor (Brilho, Contraste, Gama)',
		compact = false,
		filterId = ''
	}: {
		brightness: number;
		contrast: number;
		gamma: number;
		title?: string;
		compact?: boolean;
		filterId?: string;
	} = $props();

	let isDefault = $derived(isDefaultToneAdjustments({ brightness, contrast, gamma }));
	let gammaExponent = $derived(1 / Math.max(0.2, Math.min(3, gamma)));

	function resetAll() {
		brightness = 100;
		contrast = 100;
		gamma = 1;
	}
</script>

{#if filterId}
	<svg class="tone-svg-defs" aria-hidden="true" focusable="false">
		<defs>
			<filter id={filterId} color-interpolation-filters="sRGB">
				<feComponentTransfer>
					<feFuncR type="gamma" amplitude="1" exponent={gammaExponent} offset="0" />
					<feFuncG type="gamma" amplitude="1" exponent={gammaExponent} offset="0" />
					<feFuncB type="gamma" amplitude="1" exponent={gammaExponent} offset="0" />
				</feComponentTransfer>
			</filter>
		</defs>
	</svg>
{/if}

<div class="tone-panel" class:compact>
	<div class="tone-head">
		<span class="tone-title">🎚️ {title}</span>
		<button
			type="button"
			class="tone-reset-btn"
			disabled={isDefault}
			title="Restaurar Brilho, Contraste e Gama padrão"
			onclick={resetAll}
		>
			↺ Resetar
		</button>
	</div>

	<div class="tone-sliders">
		<label class="tone-row">
			<div class="tone-label">
				<span>☀️ Brilho</span>
				<strong class="mono">{Math.round(brightness)}%</strong>
			</div>
			<input type="range" min="0" max="200" step="1" bind:value={brightness} />
		</label>

		<label class="tone-row">
			<div class="tone-label">
				<span>◐ Contraste</span>
				<strong class="mono">{Math.round(contrast)}%</strong>
			</div>
			<input type="range" min="0" max="200" step="1" bind:value={contrast} />
		</label>

		<label class="tone-row">
			<div class="tone-label">
				<span>γ Gama</span>
				<strong class="mono">{gamma.toFixed(2)}</strong>
			</div>
			<input type="range" min="0.2" max="3.0" step="0.05" bind:value={gamma} />
		</label>
	</div>
</div>

<style>
	.tone-svg-defs {
		position: absolute;
		width: 0;
		height: 0;
		overflow: hidden;
		pointer-events: none;
	}

	.tone-panel {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0.7rem 0.8rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}

	.tone-panel.compact {
		padding: 0.55rem 0.65rem;
		gap: 0.45rem;
	}

	.tone-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.tone-title {
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--text);
	}

	.tone-reset-btn {
		padding: 0.18rem 0.5rem;
		border-radius: 7px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-muted);
		font-size: 0.72rem;
		font-weight: 600;
		cursor: pointer;
	}

	.tone-reset-btn:hover:not(:disabled) {
		color: var(--text);
		border-color: var(--brand-primary);
	}

	.tone-reset-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.tone-sliders {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.tone-row {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		margin: 0;
	}

	.tone-label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 0.75rem;
		color: var(--text-muted);
	}

	.tone-label strong {
		color: var(--text);
		font-size: 0.74rem;
	}

	.tone-row input[type='range'] {
		width: 100%;
		accent-color: var(--brand-primary);
		cursor: pointer;
		padding: 0;
		height: 18px;
	}
</style>
