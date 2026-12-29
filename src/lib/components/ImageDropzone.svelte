<script lang="ts">
	import LibraryImagePickerModal from '$lib/components/LibraryImagePickerModal.svelte';
	import {
		UNIVERSAL_IMAGE_ACCEPT,
		getFileExtension,
		isSupportedImageFile,
		normalizeSpecialImageFile,
		resolveBrowserSafePreview
	} from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';

	let {
		accept = UNIVERSAL_IMAGE_ACCEPT,
		multiple = false,
		label = '',
		hint = '',
		file = $bindable<File | null>(null),
		files = $bindable<FileList | null>(null),
		allowGimpEditor = true,
		allowLibraryPicker = true,
		onOpenEditor
	}: {
		accept?: string;
		multiple?: boolean;
		label?: string;
		hint?: string;
		file?: File | null;
		files?: FileList | null;
		allowGimpEditor?: boolean;
		allowLibraryPicker?: boolean;
		onOpenEditor?: (f: File) => void;
	} = $props();

	let dragging = $state(false);
	let inputEl: HTMLInputElement | null = null;
	let previewUrl = $state<string | null>(null);
	let previewLoading = $state(false);
	let previewBadge = $state<string | null>(null);
	let previewBroken = $state(false);
	let libraryPickerOpen = $state(false);

	let isVideoOnly = $derived(accept.includes('video') && !accept.includes('image'));
	let showLibraryOption = $derived(allowLibraryPicker && !isVideoOnly);

	let effectiveAccept = $derived(
		accept === 'image/*' ? UNIVERSAL_IMAGE_ACCEPT : accept
	);

	let isCurrentFileImage = $derived(isSupportedImageFile(file));

	$effect(() => {
		const currentFile = file;
		let cancelled = false;
		let localUrl: string | null = null;

		previewUrl = null;
		previewBadge = null;
		previewBroken = false;

		if (!currentFile || !isSupportedImageFile(currentFile)) {
			previewLoading = false;
			return;
		}

		previewLoading = true;

		(async () => {
			try {
				const safe = await resolveBrowserSafePreview(currentFile, { maxDim: 512 });
				if (cancelled) {
					if (safe?.url) URL.revokeObjectURL(safe.url);
					return;
				}
				if (safe?.url) {
					localUrl = safe.url;
					previewUrl = localUrl;
					previewBadge = safe.convertedViaBackend
						? 'Convertida para miniatura WebP/PNG (cache local)'
						: safe.fromCache
							? 'Miniatura em cache local'
							: null;
				} else {
					// Último fallback direto caso o formato seja desconhecido e sem login
					localUrl = URL.createObjectURL(currentFile);
					previewUrl = localUrl;
				}
			} catch {
				if (!cancelled) {
					localUrl = URL.createObjectURL(currentFile);
					previewUrl = localUrl;
				}
			} finally {
				if (!cancelled) {
					previewLoading = false;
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

	async function handleFiles(list: FileList | null) {
		if (!list || list.length === 0) return;
		const normalizedArr: File[] = [];
		for (const item of Array.from(list)) {
			if (isSupportedImageFile(item)) {
				normalizedArr.push(await normalizeSpecialImageFile(item, appState.token));
			} else {
				normalizedArr.push(item);
			}
		}
		try {
			const dt = new DataTransfer();
			for (const nf of normalizedArr) dt.items.add(nf);
			files = dt.files;
		} catch {
			files = list;
		}
		file = normalizedArr[0] ?? list[0];
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragging = false;
		handleFiles(e.dataTransfer?.files ?? null);
	}

	function onDragOver(e: DragEvent) {
		e.preventDefault();
		dragging = true;
	}

	function clearSelection(e: MouseEvent) {
		e.stopPropagation();
		file = null;
		files = null;
		if (inputEl) inputEl.value = '';
	}

	function selectFromLibrary(picked: File) {
		libraryPickerOpen = false;
		file = picked;
		try {
			const dt = new DataTransfer();
			dt.items.add(picked);
			files = dt.files;
		} catch {
			files = null;
		}
	}

	function formatSize(bytes: number) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
	}
</script>

<div
	class="dropzone"
	class:dragging
	class:has-file={Boolean(file || files?.length)}
	role="region"
	aria-label={label || appState.t.pickLocalTitle}
	ondragover={onDragOver}
	ondragleave={() => (dragging = false)}
	ondrop={onDrop}
>
	<input
		bind:this={inputEl}
		type="file"
		accept={effectiveAccept}
		{multiple}
		class="hidden-input"
		onchange={(e) => handleFiles((e.currentTarget as HTMLInputElement).files)}
	/>

	{#if multiple && files && files.length > 1}
		<div class="dz-selected">
			<div class="dz-icon-circle">📦</div>
			<div class="dz-title">{files.length} arquivos selecionados</div>
			<div class="dz-hint">
				{Array.from(files)
					.slice(0, 3)
					.map((f) => f.name)
					.join(', ')}{files.length > 3 ? ` +${files.length - 3}` : ''}
			</div>
			<div class="dz-actions">
				<button type="button" class="btn" onclick={() => inputEl?.click()}>💻 {appState.t.pickLocalTitle}</button>
				<button type="button" class="btn" onclick={clearSelection}>{appState.t.changeFileBtn}</button>
			</div>
		</div>
	{:else if file}
		<div class="dz-preview-wrap">
			{#if previewLoading}
				<div class="dz-thumb dz-thumb-loading" aria-label="Gerando miniatura">
					<span class="dz-spinner"></span>
				</div>
			{:else if previewUrl && !previewBroken}
				<img
					src={previewUrl}
					alt={file.name}
					class="dz-thumb"
					onerror={() => (previewBroken = true)}
				/>
			{:else}
				<div class="dz-icon-circle">{isCurrentFileImage ? '🖼️' : '🎬'}</div>
			{/if}
			<div class="dz-file-info">
				<strong>{file.name}</strong>
				<span class="dz-hint">
					{formatSize(file.size)} · {file.type || (getFileExtension(file.name) ? `.${getFileExtension(file.name).toUpperCase()}` : 'arquivo')}
					{#if previewBadge}
						· {previewBadge}
					{/if}
				</span>
				<div class="dz-actions">
					{#if allowGimpEditor && isCurrentFileImage && onOpenEditor}
						<button
							type="button"
							class="btn btn-primary"
							onclick={(e) => {
								e.stopPropagation();
								if (file) onOpenEditor(file);
							}}
						>
							{appState.t.openInEditorBtn}
						</button>
					{/if}
					{#if showLibraryOption}
						<button
							type="button"
							class="btn btn-accent"
							onclick={(e) => {
								e.stopPropagation();
								libraryPickerOpen = true;
							}}
						>
							📚 {appState.t.railLibrary}
						</button>
					{/if}
					<button type="button" class="btn" onclick={() => inputEl?.click()}>💻 Local</button>
					<button type="button" class="btn" onclick={clearSelection}>{appState.t.changeFileBtn}</button>
				</div>
			</div>
		</div>
	{:else if showLibraryOption}
		<!-- DUAS ÁREAS CLICÁVEIS LADO A LADO: LOCAL + BIBLIOTECA MYIMGTOOLS -->
		<div class="dz-dual-grid">
			<button
				type="button"
				class="dz-dual-box dz-dual-local"
				onclick={() => inputEl?.click()}
			>
				<div class="dz-icon-circle">💻</div>
				<div class="dz-title">{appState.t.pickLocalTitle}</div>
				<div class="dz-hint">{hint || appState.t.pickLocalHint}</div>
				<span class="dz-pill">{appState.t.dropzoneClickOrDrag}</span>
			</button>

			<button
				type="button"
				class="dz-dual-box dz-dual-library"
				onclick={() => (libraryPickerOpen = true)}
			>
				<div class="dz-icon-circle">📚</div>
				<div class="dz-title">{appState.t.pickLibraryTitle}</div>
				<div class="dz-hint">{appState.t.pickLibraryHint}</div>
				<span class="dz-pill dz-pill-lib">📚 {appState.t.railLibrary}</span>
			</button>
		</div>
	{:else}
		<button type="button" class="dz-empty-btn" onclick={() => inputEl?.click()}>
			<div class="dz-icon-circle">{accept.includes('video') ? '🎬' : '🖼️'}</div>
			<div class="dz-title">{label || appState.t.dropzoneDefaultLabel}</div>
			<div class="dz-hint">{hint || appState.t.dropzoneDefaultHint}</div>
			<span class="dz-pill">{appState.t.dropzoneClickOrDrag}</span>
		</button>
	{/if}
</div>

{#if libraryPickerOpen}
	<LibraryImagePickerModal
		onSelect={selectFromLibrary}
		onClose={() => (libraryPickerOpen = false)}
	/>
{/if}

<style>
	.hidden-input {
		display: none;
	}

	.dropzone {
		width: 100%;
		max-width: 100%;
		min-height: 172px;
		border: 2px dashed color-mix(in srgb, var(--brand-primary) 42%, var(--border));
		border-radius: 16px;
		background: color-mix(in srgb, var(--brand-primary) 5%, var(--surface-2));
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		overflow: hidden;
		transition: border-color 0.16s ease, background 0.16s ease;
	}

	.dz-dual-grid {
		width: 100%;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.85rem;
	}

	.dz-dual-box {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.45rem;
		padding: 1.1rem 0.9rem;
		border-radius: 14px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		transition: border-color 0.16s ease, transform 0.14s ease, background 0.16s ease;
	}

	.dz-dual-box:hover {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 8%, var(--surface));
		transform: translateY(-2px);
	}

	.dz-dual-library:hover {
		border-color: var(--brand-accent);
		background: color-mix(in srgb, var(--brand-accent) 10%, var(--surface));
	}

	.dz-pill-lib {
		background: linear-gradient(135deg, #06b6d4, #4f46e5);
	}

	.dz-empty-btn {
		width: 100%;
		border: none;
		background: transparent;
		color: var(--text);
		cursor: pointer;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.45rem;
	}

	@media (max-width: 680px) {
		.dz-dual-grid {
			grid-template-columns: 1fr;
		}
	}

	.dropzone:hover,
	.dropzone.dragging {
		border-color: var(--brand-accent);
		background: color-mix(in srgb, var(--brand-accent) 12%, var(--surface-2));
		transform: translateY(-1px);
	}

	.dropzone.has-file {
		border-style: solid;
		border-color: color-mix(in srgb, var(--brand-primary) 55%, var(--border));
	}

	.dz-empty,
	.dz-selected {
		width: 100%;
		max-width: 100%;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.45rem;
	}

	.dz-icon-circle {
		width: 54px;
		height: 54px;
		border-radius: 16px;
		background: var(--surface);
		border: 1px solid var(--border);
		display: grid;
		place-items: center;
		font-size: 1.65rem;
		box-shadow: 0 6px 16px rgba(0, 0, 0, 0.08);
	}

	.dz-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.98rem;
		color: var(--text);
		max-width: 100%;
		overflow-wrap: anywhere;
		word-break: break-word;
		white-space: normal;
		line-height: 1.35;
	}

	.dz-hint {
		font-size: 0.8rem;
		color: var(--text-muted);
		max-width: 100%;
		overflow-wrap: anywhere;
		word-break: break-word;
		white-space: normal;
		line-height: 1.38;
	}

	.dz-pill {
		margin-top: 0.25rem;
		padding: 0.35rem 0.85rem;
		border-radius: 999px;
		font-size: 0.78rem;
		font-weight: 700;
		background: var(--brand-gradient);
		color: #ffffff;
	}

	.dz-preview-wrap {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 1rem;
		width: 100%;
		max-width: 100%;
		min-width: 0;
	}

	.dz-thumb {
		width: 112px;
		height: 112px;
		object-fit: contain;
		border-radius: 12px;
		background-color: var(--surface);
		background-image:
			linear-gradient(45deg, rgba(148, 163, 184, 0.14) 25%, transparent 25%),
			linear-gradient(-45deg, rgba(148, 163, 184, 0.14) 25%, transparent 25%),
			linear-gradient(45deg, transparent 75%, rgba(148, 163, 184, 0.14) 75%),
			linear-gradient(-45deg, transparent 75%, rgba(148, 163, 184, 0.14) 75%);
		background-size: 16px 16px;
		background-position: 0 0, 0 8px, 8px -8px, -8px 0;
		border: 1px solid var(--border);
		padding: 4px;
		display: block;
		flex-shrink: 0;
	}

	.dz-thumb-loading {
		display: grid;
		place-items: center;
	}

	.dz-spinner {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 3px solid color-mix(in srgb, var(--brand-primary) 25%, transparent);
		border-top-color: var(--brand-primary);
		animation: dzSpin 0.8s linear infinite;
	}

	@keyframes dzSpin {
		to {
			transform: rotate(360deg);
		}
	}

	.dz-file-info {
		flex: 1 1 200px;
		min-width: 0;
		max-width: 100%;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.dz-file-info strong {
		display: block;
		max-width: 100%;
		overflow-wrap: anywhere;
		word-break: break-word;
		white-space: normal;
		line-height: 1.35;
	}

	.dz-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.4rem;
	}
</style>
