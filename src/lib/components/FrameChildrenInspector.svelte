<script lang="ts">
	import {
		createFrameImageChild,
		createFrameTextChild,
		type FrameChildLayer
	} from '$lib/frameClipping';
	import { UNIVERSAL_IMAGE_ACCEPT } from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';

	let {
		isFrame = $bindable(false),
		children = $bindable<FrameChildLayer[]>([]),
		selectedChildId = $bindable<string | null>(null)
	}: {
		isFrame: boolean;
		children: FrameChildLayer[];
		selectedChildId?: string | null;
	} = $props();

	let selectedChild = $derived(children.find((c) => c.id === selectedChildId) ?? null);

	function handleAddImages(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const files = Array.from(input.files ?? []);
		if (files.length === 0) return;
		const created = files.map((f) => createFrameImageChild(f));
		children = [...children, ...created];
		selectedChildId = created[created.length - 1].id;
		input.value = '';
	}

	function handleAddText() {
		const child = createFrameTextChild(
			appState.L('TEXTO NA MOLDURA', 'TEXT IN FRAME', 'TEXTO EN MARCO')
		);
		children = [...children, child];
		selectedChildId = child.id;
	}

	function removeChild(id: string) {
		children = children.filter((c) => c.id !== id);
		if (selectedChildId === id) {
			selectedChildId = children[0]?.id ?? null;
		}
	}
</script>

<div class="frame-inspector-box">
	<label class="frame-toggle-row">
		<input type="checkbox" bind:checked={isFrame} />
		<span>
			🖼️ {appState.L(
				'Modo Moldura (recorte interno)',
				'Frame Mode (inner clipping)',
				'Modo Marco (recorte interno)'
			)}
		</span>
	</label>

	{#if isFrame}
		<p class="frame-hint">
			{appState.L(
				'Adicione imagens ou textos dentro da moldura. Qualquer parte que ultrapassar a borda externa fica automaticamente recortada/transparente.',
				'Add images or texts inside the frame. Anything moved past the outer margin is automatically clipped/transparent.',
				'Agrega imágenes o textos dentro del marco. Cualquier parte que supere el borde externo queda automáticamente recortada/transparente.'
			)}
		</p>

		<div class="frame-add-row">
			<label class="btn btn-secondary frame-add-btn">
				📷 + {appState.L('Imagem na Moldura', 'Image in Frame', 'Imagen en Marco')}
				<input
					type="file"
					accept={UNIVERSAL_IMAGE_ACCEPT}
					multiple
					style="display:none;"
					onchange={handleAddImages}
				/>
			</label>
			<button type="button" class="btn btn-secondary frame-add-btn" onclick={handleAddText}>
				🔤 + {appState.L('Texto na Moldura', 'Text in Frame', 'Texto en Marco')}
			</button>
		</div>

		{#if children.length > 0}
			<div class="frame-children-list">
				{#each children as child (child.id)}
					<div class="frame-child-row" class:active={selectedChildId === child.id}>
						<button
							type="button"
							class="frame-child-sel"
							onclick={() => (selectedChildId = child.id)}
						>
							<span>{child.kind === 'image' ? '🖼️' : '🔤'}</span>
							<span class="fc-name">{child.kind === 'text' ? child.text || child.name : child.name}</span>
						</button>
						<button
							type="button"
							class="frame-child-del"
							title={appState.L('Remover da moldura', 'Remove from frame', 'Quitar del marco')}
							onclick={() => removeChild(child.id)}
						>
							🗑️
						</button>
					</div>
				{/each}
			</div>
		{/if}

		{#if selectedChild}
			<div class="frame-child-controls">
				{#if selectedChild.kind === 'text'}
					<label class="fc-label">
						{appState.L('Texto', 'Text', 'Texto')}
						<input type="text" bind:value={selectedChild.text} />
					</label>
					<div class="fc-grid-2">
						<label class="fc-label">
							{appState.L('Cor', 'Color', 'Color')}
							<input type="color" bind:value={selectedChild.color} />
						</label>
						<label class="fc-label">
							{appState.L('Fonte', 'Size', 'Tamaño')}: {selectedChild.fontSize ?? 16}%
							<input type="range" min="6" max="42" bind:value={selectedChild.fontSize} />
						</label>
					</div>
				{/if}

				<div class="fc-grid-2">
					<label class="fc-label">
						X: {Math.round(selectedChild.x)}%
						<input type="range" min="-40" max="140" bind:value={selectedChild.x} />
					</label>
					<label class="fc-label">
						Y: {Math.round(selectedChild.y)}%
						<input type="range" min="-40" max="140" bind:value={selectedChild.y} />
					</label>
				</div>

				<div class="fc-grid-2">
					<label class="fc-label">
						{appState.L('Escala', 'Scale', 'Escala')}: {Math.round(selectedChild.scale)}%
						<input type="range" min="15" max="240" bind:value={selectedChild.scale} />
					</label>
					<label class="fc-label">
						{appState.L('Rotação', 'Rotation', 'Rotación')}: {Math.round(selectedChild.rotation)}°
						<input type="range" min="-180" max="180" bind:value={selectedChild.rotation} />
					</label>
				</div>

				<label class="fc-label">
					{appState.L('Opacidade', 'Opacity', 'Opacidad')}: {Math.round(selectedChild.opacity)}%
					<input type="range" min="10" max="100" bind:value={selectedChild.opacity} />
				</label>
			</div>
		{/if}
	{/if}
</div>

<style>
	.frame-inspector-box {
		border: 1px dashed var(--accent, #6366f1);
		background: color-mix(in srgb, var(--accent, #6366f1) 7%, var(--surface, #111827));
		border-radius: 12px;
		padding: 0.65rem 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.4rem;
	}
	.frame-toggle-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.82rem;
		font-weight: 700;
		cursor: pointer;
	}
	.frame-hint {
		margin: 0;
		font-size: 0.72rem;
		color: var(--muted, #94a3b8);
		line-height: 1.35;
	}
	.frame-add-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.4rem;
	}
	.frame-add-btn {
		font-size: 0.74rem;
		padding: 0.42rem 0.45rem;
		text-align: center;
		cursor: pointer;
	}
	.frame-children-list {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		max-height: 130px;
		overflow-y: auto;
	}
	.frame-child-row {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.25rem 0.4rem;
		border-radius: 8px;
		background: var(--bg-soft, rgba(15, 23, 42, 0.55));
		border: 1px solid transparent;
	}
	.frame-child-row.active {
		border-color: var(--accent, #6366f1);
	}
	.frame-child-sel {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		background: transparent;
		border: none;
		color: inherit;
		font-size: 0.78rem;
		text-align: left;
		cursor: pointer;
		padding: 0.1rem 0;
	}
	.fc-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.frame-child-del {
		background: transparent;
		border: none;
		cursor: pointer;
		font-size: 0.82rem;
		padding: 0.1rem 0.25rem;
	}
	.frame-child-controls {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--border, rgba(148, 163, 184, 0.2));
	}
	.fc-grid-2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}
	.fc-label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.72rem;
		font-weight: 600;
	}
	.fc-label input[type='text'] {
		padding: 0.32rem 0.45rem;
		border-radius: 7px;
		border: 1px solid var(--border, #334155);
		background: var(--bg, #0b0f19);
		color: var(--text, #f8fafc);
		font-size: 0.8rem;
	}
	.fc-label input[type='color'] {
		width: 100%;
		height: 28px;
		padding: 0;
		border: 1px solid var(--border, #334155);
		border-radius: 6px;
		background: transparent;
		cursor: pointer;
	}
</style>
