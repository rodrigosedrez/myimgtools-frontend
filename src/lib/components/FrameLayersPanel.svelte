<script lang="ts">
	import {
		createFrameTextChild,
		type FrameChildLayer
	} from '$lib/frameClipping';
	import ColorPalettePicker from '$lib/components/ColorPalettePicker.svelte';
	import { appState } from '$lib/stores.svelte';

	let {
		frameName,
		children = $bindable<FrameChildLayer[]>([]),
		selectedChildId = $bindable<string | null>(null),
		onExit,
		onOpenAddElement
	}: {
		frameName: string;
		children: FrameChildLayer[];
		selectedChildId?: string | null;
		onExit: () => void;
		onOpenAddElement: () => void;
	} = $props();

	let selectedChild = $derived(children.find((c) => c.id === selectedChildId) ?? null);

	function handleAddText() {
		const child = createFrameTextChild(
			appState.L('TEXTO', 'TEXT', 'TEXTO')
		);
		children = [...children, child];
		selectedChildId = child.id;
	}

	function moveChildOrder(id: string, delta: number) {
		const idx = children.findIndex((c) => c.id === id);
		if (idx < 0) return;
		const nextIdx = idx + delta;
		if (nextIdx < 0 || nextIdx >= children.length) return;
		const copy = [...children];
		const [item] = copy.splice(idx, 1);
		copy.splice(nextIdx, 0, item);
		children = copy;
	}

	function removeChild(id: string) {
		children = children.filter((c) => c.id !== id);
		if (selectedChildId === id) {
			selectedChildId = children[0]?.id ?? null;
		}
	}
</script>

<div class="flp-shell">
	<div class="flp-header">
		<button type="button" class="btn btn-secondary flp-back-btn" onclick={onExit}>
			← {appState.L('Voltar às Camadas', 'Back to Layers', 'Volver a Capas')}
		</button>
		<div class="flp-title-wrap">
			<strong>🖼️ {appState.L('Moldura:', 'Frame:', 'Marco:')} {frameName}</strong>
			<small class="muted">
				{appState.L(
					'Camadas internas recortadas automaticamente nas bordas da moldura.',
					'Inner layers are automatically clipped to the frame edges.',
					'Las capas internas se recortan automáticamente en los bordes del marco.'
				)}
			</small>
		</div>
	</div>

	<!-- BOX CRIAR DENTRO DA MOLDURA -->
	<div class="create-new-box flp-create-box">
		<div class="create-new-label">
			{appState.L('Criar dentro da moldura', 'Create inside frame', 'Crear dentro del marco')}
		</div>
		<div class="flp-add-grid">
			<button type="button" class="btn btn-secondary" onclick={onOpenAddElement}>
				🖼️ + {appState.L('Imagem / Elemento', 'Image / Element', 'Imagen / Elemento')}
			</button>
			<button type="button" class="btn btn-secondary" onclick={handleAddText}>
				🔤 + {appState.L('Texto', 'Text', 'Texto')}
			</button>
		</div>
	</div>

	<!-- LISTA DE CAMADAS DENTRO DA MOLDURA -->
	<div class="flp-block">
		<div class="flp-block-title">
			📚 {appState.L('Camadas da Moldura', 'Frame Layers', 'Capas del Marco')} ({children.length})
		</div>

		{#if children.length === 0}
			<p class="muted" style="font-size: 0.78rem; margin: 0.25rem 0;">
				{appState.L(
					'Nenhuma camada dentro desta moldura ainda. Adicione uma imagem, elemento ou texto acima.',
					'No layers inside this frame yet. Add an image, element or text above.',
					'Aún no hay capas dentro de este marco. Agrega una imagen, elemento o texto arriba.'
				)}
			</p>
		{:else}
			<div class="flp-list">
				{#each [...children].reverse() as child, revIdx (child.id)}
					{@const realIdx = children.length - 1 - revIdx}
					<div class="flp-row" class:selected={selectedChildId === child.id}>
						<button
							type="button"
							class="flp-sel"
							onclick={() => (selectedChildId = child.id)}
						>
							<span>{child.kind === 'image' ? '🖼️' : '🔤'}</span>
							<span class="flp-name">{child.kind === 'text' ? child.text || child.name : child.name}</span>
						</button>
						<div class="flp-btns">
							<button
								type="button"
								disabled={realIdx === children.length - 1}
								onclick={() => moveChildOrder(child.id, 1)}
							>
								↑
							</button>
							<button
								type="button"
								disabled={realIdx === 0}
								onclick={() => moveChildOrder(child.id, -1)}
							>
								↓
							</button>
							<button
								type="button"
								title={appState.L('Remover', 'Remove', 'Quitar')}
								onclick={() => removeChild(child.id)}
							>
								✕
							</button>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</div>

	<!-- INSPETOR DA CAMADA INTERNA SELECIONADA -->
	{#if selectedChild}
		<div class="flp-block">
			<div class="flp-block-title">
				{selectedChild.kind === 'text'
					? '🔤 ' + appState.L('Editar Texto na Moldura', 'Edit Text in Frame', 'Editar Texto en Marco')
					: '🖼️ ' + appState.L('Editar Item na Moldura', 'Edit Item in Frame', 'Editar Elemento en Marco')}
			</div>

			{#if selectedChild.kind === 'text'}
				<label class="flp-label">
					{appState.L('Texto', 'Text', 'Texto')}
					<input type="text" bind:value={selectedChild.text} />
				</label>
				<div class="flp-label">
					{appState.L('Cor do Texto', 'Text Color', 'Color del Texto')}
					<ColorPalettePicker bind:value={selectedChild.color} />
				</div>
				<label class="flp-label">
					{appState.L('Tamanho da Fonte', 'Font Size', 'Tamaño de Fuente')}: {selectedChild.fontSize ?? 16}%
					<input type="range" min="6" max="42" bind:value={selectedChild.fontSize} />
				</label>
			{/if}

			<div class="flp-grid-2">
				<label class="flp-label">
					X: {Math.round(selectedChild.x)}%
					<input type="range" min="-40" max="140" bind:value={selectedChild.x} />
				</label>
				<label class="flp-label">
					Y: {Math.round(selectedChild.y)}%
					<input type="range" min="-40" max="140" bind:value={selectedChild.y} />
				</label>
			</div>

			<div class="flp-grid-2">
				<label class="flp-label">
					{appState.L('Escala', 'Scale', 'Escala')}: {Math.round(selectedChild.scale)}%
					<input type="range" min="15" max="240" bind:value={selectedChild.scale} />
				</label>
				<label class="flp-label">
					{appState.L('Rotação', 'Rotation', 'Rotación')}: {Math.round(selectedChild.rotation)}°
					<input type="range" min="-180" max="180" bind:value={selectedChild.rotation} />
				</label>
			</div>

			<label class="flp-label">
				{appState.L('Opacidade', 'Opacity', 'Opacidad')}: {Math.round(selectedChild.opacity)}%
				<input type="range" min="10" max="100" bind:value={selectedChild.opacity} />
			</label>
		</div>
	{/if}
</div>

<style>
	.flp-shell {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.flp-header {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.65rem 0.75rem;
		border-radius: 12px;
		border: 1.5px solid var(--brand-accent, #6366f1);
		background: color-mix(in srgb, var(--brand-accent, #6366f1) 10%, var(--surface-2, #111827));
	}
	.flp-back-btn {
		align-self: flex-start;
		padding: 0.35rem 0.65rem;
		font-size: 0.78rem;
	}
	.flp-title-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	.flp-title-wrap strong {
		font-size: 0.88rem;
	}
	.flp-title-wrap small {
		font-size: 0.74rem;
		line-height: 1.35;
	}
	.flp-add-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 0.4rem;
	}
	.flp-block {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding-top: 0.45rem;
		border-top: 1px solid var(--border, rgba(148, 163, 184, 0.2));
	}
	.flp-block-title {
		font-size: 0.8rem;
		font-weight: 800;
		color: var(--text);
	}
	.flp-list {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-height: 180px;
		overflow-y: auto;
	}
	.flp-row {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.32rem 0.45rem;
		border-radius: 9px;
		background: var(--surface-2, rgba(15, 23, 42, 0.55));
		border: 1px solid transparent;
	}
	.flp-row.selected {
		border-color: var(--brand-accent, #6366f1);
	}
	.flp-sel {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		background: transparent;
		border: none;
		color: inherit;
		font-size: 0.8rem;
		text-align: left;
		cursor: pointer;
	}
	.flp-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.flp-btns {
		display: flex;
		align-items: center;
		gap: 0.2rem;
	}
	.flp-btns button {
		background: transparent;
		border: 1px solid var(--border, rgba(148, 163, 184, 0.25));
		color: inherit;
		border-radius: 6px;
		padding: 0.15rem 0.35rem;
		font-size: 0.72rem;
		cursor: pointer;
	}
	.flp-grid-2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}
	.flp-label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.74rem;
		font-weight: 600;
	}
	.flp-label input[type='text'] {
		padding: 0.35rem 0.5rem;
		border-radius: 8px;
		border: 1px solid var(--border, #334155);
		background: var(--bg, #0b0f19);
		color: var(--text, #f8fafc);
		font-size: 0.82rem;
	}
</style>
