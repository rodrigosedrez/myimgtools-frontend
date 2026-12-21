<script lang="ts">
	import { appState } from '$lib/stores.svelte';
	import type { SavedStudioProject } from '$lib/studioProjects';

	let {
		open = $bindable(false),
		title = '',
		projects = [],
		onLoad,
		onDelete
	}: {
		open: boolean;
		title?: string;
		projects: SavedStudioProject<any>[];
		onLoad: (project: SavedStudioProject<any>) => void | Promise<void>;
		onDelete: (id: string) => void | Promise<void>;
	} = $props();

	function formatDate(iso: string): string {
		try {
			return new Date(iso).toLocaleString(appState.locale, {
				day: '2-digit',
				month: '2-digit',
				year: 'numeric',
				hour: '2-digit',
				minute: '2-digit'
			});
		} catch {
			return iso;
		}
	}
</script>

{#if open}
	<div
		class="sp-backdrop"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => e.target === e.currentTarget && (open = false)}
		onkeydown={(e) => e.key === 'Escape' && (open = false)}
	>
		<div class="sp-modal card">
			<div class="sp-head">
				<div>
					<h3>📂 {title || appState.L('Projetos Salvos', 'Saved Projects', 'Proyectos Guardados')}</h3>
					<span class="muted" style="font-size: 0.8rem;">
						{appState.L(
							'Selecione um projeto salvo para continuar editando de onde parou.',
							'Select a saved project to continue editing right where you left off.',
							'Selecciona un proyecto guardado para seguir editando desde donde lo dejaste.'
						)}
					</span>
				</div>
				<button type="button" class="btn" onclick={() => (open = false)}>✕</button>
			</div>

			{#if projects.length === 0}
				<div class="sp-empty muted">
					{appState.L(
						'Nenhum projeto salvo ainda nesta ferramenta. Crie seu projeto e clique em Salvar para encontrá-lo aqui.',
						'No saved projects in this tool yet. Create your project and click Save to find it here.',
						'Aún no hay proyectos guardados en esta herramienta. Crea tu proyecto y haz clic en Guardar para encontrarlo aquí.'
					)}
				</div>
			{:else}
				<div class="sp-list">
					{#each projects as proj (proj.id)}
						<div class="sp-row">
							<div class="sp-info">
								<strong>{proj.title}</strong>
								<span class="muted">
									{proj.width} × {proj.height} px · {proj.layerCount} {appState.L('camadas', 'layers', 'capas')} · {formatDate(proj.updatedAt)}
								</span>
							</div>
							<div class="sp-actions">
								<button
									type="button"
									class="btn btn-secondary"
									onclick={() => {
										void onLoad(proj);
										open = false;
									}}
								>
									📂 {appState.L('Carregar', 'Load', 'Cargar')}
								</button>
								<button
									type="button"
									class="btn"
									style="border-color: var(--danger); color: var(--danger);"
									title={appState.L('Excluir projeto', 'Delete project', 'Eliminar proyecto')}
									onclick={() => void onDelete(proj.id)}
								>
									🗑️
								</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.sp-backdrop {
		position: fixed;
		inset: 0;
		z-index: 9100;
		background: rgba(8, 12, 24, 0.72);
		backdrop-filter: blur(6px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
	}
	.sp-modal {
		width: min(640px, 100%);
		max-height: 84vh;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		padding: 1.15rem;
		overflow: hidden;
	}
	.sp-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.sp-head h3 {
		margin: 0 0 0.2rem;
		font-size: 1.05rem;
	}
	.sp-empty {
		text-align: center;
		padding: 2rem 1rem;
		border-radius: 12px;
		border: 1px dashed var(--border);
		background: var(--surface-2);
	}
	.sp-list {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		overflow-y: auto;
	}
	.sp-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 0.85rem;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		flex-wrap: wrap;
	}
	.sp-info {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-width: 0;
		flex: 1;
	}
	.sp-info strong {
		font-size: 0.94rem;
		overflow-wrap: anywhere;
		word-break: break-word;
	}
	.sp-info span {
		font-size: 0.76rem;
	}
	.sp-actions {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-shrink: 0;
	}
</style>
