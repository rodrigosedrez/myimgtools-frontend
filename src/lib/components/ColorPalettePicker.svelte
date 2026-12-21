<script lang="ts">
	import { appState } from '$lib/stores.svelte';

	const VIVID_INITIAL_COLORS = [
		'#FFFFFF', // Branco
		'#0B0F19', // Preto
		'#FACC15', // Amarelo
		'#EF4444', // Vermelho
		'#F97316', // Laranja
		'#2563EB', // Azul
		'#16A34A'  // Verde
	];

	const FULL_PALETTE_COLORS = [
		// Neutros
		'#FFFFFF', '#F1F5F9', '#CBD5E1', '#94A3B8', '#475569', '#1E293B', '#0B0F19',
		// Vermelhos & Rosas
		'#FEE2E2', '#FCA5A5', '#EF4444', '#DC2626', '#991B1B', '#EC4899', '#DB2777',
		// Laranjas & Amarelos
		'#FFEDD5', '#FDBA74', '#F97316', '#EA580C', '#FEF08A', '#FACC15', '#CA8A04',
		// Verdes & Turquesas
		'#DCFCE7', '#86EFAC', '#22C55E', '#16A34A', '#15803D', '#10B981', '#14B8A6',
		// Azuis & Roxos
		'#CFFAFE', '#06B6D4', '#38BDF8', '#2563EB', '#1D4ED8', '#6366F1', '#7C3AED'
	];

	let {
		value = $bindable('#FFFFFF'),
		allowTransparent = false
	}: {
		value: string;
		allowTransparent?: boolean;
	} = $props();

	let open = $state(false);
	let rootEl: HTMLDivElement | null = $state(null);

	function pickColor(color: string) {
		value = color;
		open = false;
	}

	function handleWindowClick(e: MouseEvent) {
		if (!open || !rootEl) return;
		if (!rootEl.contains(e.target as Node)) {
			open = false;
		}
	}
</script>

<svelte:window onclick={handleWindowClick} />

<div class="cp-wrap" bind:this={rootEl}>
	<div class="cp-row">
		{#if allowTransparent}
			<button
				type="button"
				class="cp-dot cp-transparent"
				class:active={value === 'transparent'}
				title={appState.L('Transparente', 'Transparent', 'Transparente')}
				aria-label={appState.L('Transparente', 'Transparent', 'Transparente')}
				onclick={() => pickColor('transparent')}
			></button>
		{/if}

		{#each VIVID_INITIAL_COLORS as c}
			<button
				type="button"
				class="cp-dot"
				class:active={value?.toUpperCase() === c.toUpperCase()}
				style="background: {c};"
				title={c}
				aria-label={c}
				onclick={() => pickColor(c)}
			></button>
		{/each}

		<button
			type="button"
			class="cp-dot cp-plus"
			class:active={open}
			title={appState.L('Mais cores', 'More colors', 'Más colores')}
			aria-label={appState.L('Mais cores', 'More colors', 'Más colores')}
			onclick={(e) => {
				e.stopPropagation();
				open = !open;
			}}
		>
			+
		</button>
	</div>

	{#if open}
		<div
			class="cp-popover"
			role="dialog"
			aria-label={appState.L('Paleta de cores completa', 'Full color palette', 'Paleta de colores completa')}
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => {
				if (e.key === 'Escape') open = false;
			}}
			tabindex="-1"
		>
			<div class="cp-pop-head">
				<span>🎨 {appState.L('Mais cores', 'More colors', 'Más colores')}</span>
				<button type="button" class="cp-pop-close" onclick={() => (open = false)}>✕</button>
			</div>

			<div class="cp-pop-grid">
				{#each FULL_PALETTE_COLORS as c}
					<button
						type="button"
						class="cp-dot"
						class:active={value?.toUpperCase() === c.toUpperCase()}
						style="background: {c};"
						title={c}
						aria-label={c}
						onclick={() => pickColor(c)}
					></button>
				{/each}
			</div>

			<div class="cp-pop-footer">
				<label class="cp-custom-label">
					<span>{appState.L('Personalizada:', 'Custom:', 'Personalizada:')}</span>
					<input
						type="color"
						value={value && value.startsWith('#') ? value : '#4F46E5'}
						oninput={(e) => {
							value = (e.currentTarget as HTMLInputElement).value;
						}}
					/>
				</label>
				{#if allowTransparent}
					<button
						type="button"
						class="cp-clear-btn"
						onclick={() => pickColor('transparent')}
					>
						∅ {appState.L('Sem fundo', 'No fill', 'Sin fondo')}
					</button>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.cp-wrap {
		position: relative;
		display: inline-flex;
		flex-direction: column;
		width: 100%;
	}
	.cp-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
	}
	.cp-dot {
		width: 24px;
		height: 24px;
		border-radius: 999px;
		border: 2px solid rgba(148, 163, 184, 0.45);
		padding: 0;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		transition: transform 0.12s ease, border-color 0.12s ease;
		flex-shrink: 0;
	}
	.cp-dot:hover {
		transform: scale(1.1);
		border-color: var(--brand-accent, #6366f1);
	}
	.cp-dot.active {
		border-color: #ffffff;
		box-shadow: 0 0 0 2px var(--brand-accent, #6366f1);
		transform: scale(1.08);
	}
	.cp-transparent {
		background: repeating-linear-gradient(45deg, #cbd5e1, #cbd5e1 4px, #475569 4px, #475569 8px);
	}
	.cp-plus {
		background: var(--surface-2, #1e293b);
		color: var(--text, #f8fafc);
		font-size: 0.95rem;
		font-weight: 800;
		line-height: 1;
	}
	.cp-popover {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 80;
		width: 224px;
		max-width: calc(100vw - 2rem);
		background: var(--surface, #0f172a);
		color: var(--text, #f8fafc);
		border: 1px solid var(--border, rgba(148, 163, 184, 0.35));
		border-radius: 12px;
		padding: 0.6rem;
		box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.cp-pop-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 0.74rem;
		font-weight: 700;
	}
	.cp-pop-close {
		background: transparent;
		border: none;
		color: inherit;
		cursor: pointer;
		font-size: 0.8rem;
		padding: 0.1rem 0.25rem;
	}
	.cp-pop-grid {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 0.3rem;
		justify-items: center;
	}
	.cp-pop-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		padding-top: 0.4rem;
		border-top: 1px solid var(--border, rgba(148, 163, 184, 0.2));
	}
	.cp-custom-label {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.72rem;
		font-weight: 600;
		cursor: pointer;
	}
	.cp-custom-label input[type='color'] {
		width: 26px;
		height: 22px;
		padding: 0;
		border: 1px solid var(--border, #475569);
		border-radius: 5px;
		background: transparent;
		cursor: pointer;
	}
	.cp-clear-btn {
		background: var(--surface-2, #1e293b);
		color: var(--text, #f8fafc);
		border: 1px solid var(--border, #475569);
		border-radius: 6px;
		font-size: 0.7rem;
		font-weight: 700;
		padding: 0.2rem 0.45rem;
		cursor: pointer;
	}
</style>
