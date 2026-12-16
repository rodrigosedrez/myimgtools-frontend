<script lang="ts">
	import { tick } from 'svelte';
	import { appState } from '$lib/stores.svelte';

	let {
		value = $bindable(''),
		id = undefined,
		placeholder = '',
		ariaLabel = undefined,
		disabled = false,
		loading = false,
		submitLabel = '',
		loadingLabel = '',
		minRows = 2,
		compact = false,
		submitVariant = 'secondary',
		onSubmit = undefined
	}: {
		value: string;
		id?: string;
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
		loading?: boolean;
		submitLabel?: string;
		loadingLabel?: string;
		minRows?: number;
		compact?: boolean;
		submitVariant?: 'primary' | 'secondary';
		onSubmit?: () => void;
	} = $props();

	let textareaEl: HTMLTextAreaElement | null = $state(null);

	function resize() {
		if (!textareaEl) return;
		textareaEl.style.height = 'auto';
		textareaEl.style.height = `${textareaEl.scrollHeight}px`;
	}

	$effect(() => {
		// Re-run whenever value changes programmatically (presets, AI plan, clear)
		void value;
		void tick().then(resize);
	});

	function handleKeydown(e: KeyboardEvent) {
		if (onSubmit && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
			e.preventDefault();
			if (!disabled && !loading) onSubmit();
		}
	}
</script>

<div class="ag-prompt-shell" class:compact>
	<textarea
		bind:this={textareaEl}
		{id}
		rows={minRows}
		{placeholder}
		aria-label={ariaLabel || placeholder}
		{disabled}
		bind:value
		oninput={resize}
		onkeydown={handleKeydown}
		class="ag-prompt-textarea"
	></textarea>

	{#if !compact && onSubmit}
		<div class="ag-prompt-footer">
			<span class="ag-prompt-hint">
				{appState.t.promptExpandHint}
				{#if value.trim().length > 0}
					<span class="ag-char-count">· {value.length}</span>
				{/if}
			</span>
			<button
				type="button"
				class="btn {submitVariant === 'primary' ? 'btn-primary' : 'btn-secondary'} ag-submit-btn"
				disabled={disabled || loading}
				onclick={() => onSubmit?.()}
			>
				{loading ? loadingLabel || appState.t.processing : submitLabel}
			</button>
		</div>
	{/if}
</div>

<style>
	.ag-prompt-shell {
		display: flex;
		flex-direction: column;
		width: 100%;
		min-width: 0;
		background: var(--surface-2, var(--surface));
		border: 1.5px solid var(--border);
		border-radius: 16px;
		padding: 0.7rem 0.85rem 0.6rem;
		transition: border-color 0.16s ease, box-shadow 0.16s ease;
	}

	.ag-prompt-shell.compact {
		border-radius: 12px;
		padding: 0.5rem 0.65rem;
	}

	.ag-prompt-shell:focus-within {
		border-color: var(--brand-primary);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand-primary) 20%, transparent);
	}

	.ag-prompt-textarea {
		width: 100%;
		border: none !important;
		outline: none !important;
		box-shadow: none !important;
		background: transparent !important;
		color: var(--text);
		font-family: inherit;
		font-size: 0.95rem;
		line-height: 1.5;
		padding: 0;
		margin: 0;
		resize: none;
		overflow-y: hidden;
		min-height: 2.9em;
		word-break: break-word;
	}

	.ag-prompt-shell.compact .ag-prompt-textarea {
		font-size: 0.86rem;
		min-height: 2.5em;
	}

	.ag-prompt-textarea::placeholder {
		color: var(--text-muted);
		opacity: 0.8;
	}

	.ag-prompt-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-top: 0.55rem;
		padding-top: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
		flex-wrap: wrap;
	}

	.ag-prompt-hint {
		font-size: 0.74rem;
		color: var(--text-muted);
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	.ag-char-count {
		font-variant-numeric: tabular-nums;
		opacity: 0.85;
	}

	.ag-submit-btn {
		margin-left: auto;
		min-height: 40px;
		padding: 0.5rem 1.05rem;
		font-weight: 700;
		white-space: nowrap;
	}

	@media (max-width: 640px) {
		.ag-prompt-shell {
			padding: 0.65rem 0.75rem 0.55rem;
			border-radius: 14px;
		}
		.ag-prompt-textarea {
			font-size: 16px; /* evita zoom automático no iOS Safari */
		}
		.ag-prompt-shell.compact .ag-prompt-textarea {
			font-size: 16px;
		}
		.ag-prompt-footer {
			flex-direction: column;
			align-items: stretch;
			gap: 0.45rem;
		}
		.ag-prompt-hint {
			font-size: 0.72rem;
		}
		.ag-submit-btn {
			width: 100%;
			margin-left: 0;
			min-height: 44px;
		}
	}
</style>
