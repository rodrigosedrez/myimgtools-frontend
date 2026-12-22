<script lang="ts">
	import { fade, scale } from 'svelte/transition';
	import { api, toUserSafeError, type BillingOfferDto } from '$lib/api';
	import { appState } from '$lib/stores.svelte';

	let checkoutBusyCode = $state<string | null>(null);
	let checkoutError = $state<string | null>(null);

	let isProUser = $derived(
		appState.user?.planTier === 'Paid' || Boolean(appState.user?.isAdmin)
	);

	let creditPackOffers = $derived<BillingOfferDto[]>(
		(appState.catalog?.offers ?? []).filter((o) => o.offerType === 'CreditPack')
	);

	let proSubscriptionOffer = $derived<BillingOfferDto | null>(
		(appState.catalog?.offers ?? []).find((o) => o.offerType === 'Subscription') ?? null
	);

	async function startCheckout(offer: BillingOfferDto) {
		if (!appState.token) return;
		checkoutBusyCode = offer.code;
		checkoutError = null;
		try {
			const origin = typeof window !== 'undefined' ? window.location.origin : '';
			const res = await api.createStripeCheckout(
				appState.token,
				offer.code,
				appState.region,
				`${origin}/?billing=success`,
				`${origin}/?billing=cancel`
			);
			if (res.checkoutUrl && typeof window !== 'undefined') {
				window.location.href = res.checkoutUrl;
			}
		} catch (err) {
			checkoutError = toUserSafeError(err, appState.locale);
		} finally {
			checkoutBusyCode = null;
		}
	}

	function close() {
		appState.outOfCreditsModalOpen = false;
		checkoutError = null;
	}
</script>

{#if appState.outOfCreditsModalOpen && appState.user}
	<div
		class="ooc-backdrop"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		transition:fade={{ duration: 150 }}
		onclick={(e) => {
			if (e.target === e.currentTarget) close();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') close();
		}}
	>
		<div class="ooc-card" transition:scale={{ duration: 180, start: 0.94 }}>
			<div class="ooc-head">
				<div class="ooc-badge">
					{#if isProUser}
						🪙 {appState.L('Recarga de Créditos', 'Credit Top-Up', 'Recarga de Créditos')}
					{:else}
						👑 {appState.L('Seja Pro', 'Go Pro', 'Hazte Pro')}
					{/if}
				</div>
				<button type="button" class="ooc-close" aria-label="Fechar" onclick={close}>✕</button>
			</div>

			{#if isProUser}
				<h3>{appState.L('Seus créditos chegaram ao limite!', 'You ran out of credits!', '¡Tus créditos llegaron al límite!')}</h3>
				<p class="ooc-desc">
					{appState.L(
						'Como assinante Pro, você pode adicionar um pacote avulso de créditos agora mesmo. Créditos avulsos nunca expiram e são liberados instantaneamente.',
						'As a Pro member, you can top up with a one-time credit pack right now. Credit packs never expire and are added instantly.',
						'Como miembro Pro, puedes agregar un paquete de créditos ahora mismo. Los créditos nunca vencen y se acreditan al instante.'
					)}
				</p>

				{#if checkoutError}
					<div class="ooc-error">⚠️ {checkoutError}</div>
				{/if}

				<div class="ooc-packs-grid">
					{#each creditPackOffers as offer (offer.code)}
						<div class="ooc-offer-card">
							<div class="ooc-offer-top">
								<strong>🪙 {offer.creditsGranted.toLocaleString('pt-BR')} {appState.L('créditos', 'credits', 'créditos')}</strong>
								<span class="ooc-price">{offer.formattedPrice}</span>
							</div>
							<p class="ooc-offer-sub">{offer.description}</p>
							<button
								type="button"
								class="btn btn-primary full"
								disabled={checkoutBusyCode !== null}
								onclick={() => void startCheckout(offer)}
							>
								{checkoutBusyCode === offer.code
									? appState.L('Redirecionando...', 'Redirecting...', 'Redirigiendo...')
									: appState.L('Comprar Créditos', 'Buy Credits', 'Comprar Créditos')}
							</button>
						</div>
					{/each}
				</div>
			{:else}
				<h3>{appState.L('Seja Pro para continuar criando sem limites!', 'Go Pro to keep creating without limits!', '¡Hazte Pro para seguir creando sin límites!')}</h3>
				<p class="ooc-desc">
					{appState.L(
						'Você utilizou todos os créditos do plano gratuito. Assine o Plano Pro para liberar créditos mensais, fila prioritária, recursos exclusivos de IA e retenção estendida na biblioteca.',
						'You used all your Free plan credits. Upgrade to the Pro Plan for monthly credits, priority processing, exclusive AI tools, and extended library storage.',
						'Usaste todos los créditos del plan gratuito. Pásate al Plan Pro para obtener créditos mensuales, cola prioritaria, herramientas exclusivas de IA y biblioteca ampliada.'
					)}
				</p>

				{#if checkoutError}
					<div class="ooc-error">⚠️ {checkoutError}</div>
				{/if}

				{#if proSubscriptionOffer}
					<div class="ooc-pro-spotlight">
						<div class="ooc-offer-top">
							<strong>👑 {proSubscriptionOffer.name}</strong>
							<span class="ooc-price">{proSubscriptionOffer.formattedPrice}</span>
						</div>
						<ul class="ooc-pro-perks">
							<li>✅ <strong>{proSubscriptionOffer.creditsGranted} {appState.L('créditos mensais', 'monthly credits', 'créditos mensuales')}</strong></li>
							<li>✅ {appState.L('Biblioteca com até 250 arquivos + 1 ano de retenção após cancelamento', 'Up to 250 library files + 1-year retention after cancellation', 'Hasta 250 archivos en biblioteca + 1 año de retención tras cancelar')}</li>
							<li>✅ {appState.L('Até ' + appState.maxProjectsPaid + ' projetos salvos + Fila Prioritária + Narração & Vídeo IA', 'Up to ' + appState.maxProjectsPaid + ' saved projects + Priority Queue + AI Voice & Video', 'Hasta ' + appState.maxProjectsPaid + ' proyectos guardados + Cola Prioritaria + Voz y Video IA')}</li>
						</ul>
						<button
							type="button"
							class="btn btn-primary full"
							disabled={checkoutBusyCode !== null}
							onclick={() => void startCheckout(proSubscriptionOffer!)}
						>
							{checkoutBusyCode === proSubscriptionOffer.code
								? appState.L('Redirecionando...', 'Redirecting...', 'Redirigiendo...')
								: '👑 ' + appState.L('Seja Pro Agora', 'Go Pro Now', 'Hazte Pro Ahora')}
						</button>
					</div>
				{/if}
			{/if}
		</div>
	</div>
{/if}

<style>
	.ooc-backdrop {
		position: fixed;
		inset: 0;
		z-index: 2200;
		background: rgba(6, 10, 22, 0.72);
		backdrop-filter: blur(8px);
		display: grid;
		place-items: center;
		padding: 1rem;
	}
	.ooc-card {
		width: min(560px, 100%);
		max-height: 90vh;
		overflow-y: auto;
		background: var(--surface);
		border: 1px solid color-mix(in srgb, var(--brand-primary) 42%, var(--border));
		border-radius: 20px;
		padding: 1.35rem;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	.ooc-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.ooc-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.3rem 0.75rem;
		border-radius: 999px;
		font-size: 0.78rem;
		font-weight: 800;
		background: var(--brand-gradient);
		color: #ffffff;
	}
	.ooc-close {
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		width: 34px;
		height: 34px;
		border-radius: 10px;
		cursor: pointer;
		font-size: 0.95rem;
	}
	.ooc-card h3 {
		margin: 0;
		font-size: 1.2rem;
	}
	.ooc-desc {
		margin: 0;
		font-size: 0.88rem;
		color: var(--text-muted);
		line-height: 1.5;
	}
	.ooc-error {
		padding: 0.6rem 0.8rem;
		border-radius: 10px;
		font-size: 0.82rem;
		background: rgba(239, 68, 68, 0.14);
		border: 1px solid rgba(239, 68, 68, 0.4);
		color: #f87171;
	}
	.ooc-packs-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 0.75rem;
	}
	.ooc-offer-card,
	.ooc-pro-spotlight {
		background: var(--surface-2);
		border: 1.5px solid color-mix(in srgb, var(--brand-primary) 35%, var(--border));
		border-radius: 14px;
		padding: 0.9rem;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	.ooc-offer-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.ooc-price {
		font-size: 1.15rem;
		font-weight: 800;
		color: var(--brand-accent);
	}
	.ooc-offer-sub {
		margin: 0;
		font-size: 0.78rem;
		color: var(--text-muted);
		flex: 1;
	}
	.ooc-pro-perks {
		margin: 0.2rem 0 0.4rem;
		padding-left: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.84rem;
	}
</style>
