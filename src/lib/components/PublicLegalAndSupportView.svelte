<script lang="ts">
	import { onMount } from 'svelte';
	import { appState } from '$lib/stores.svelte';
	import { buildLocalizedUrl, type UrlLangSlug } from '$lib/i18n';

	let { mode }: { mode: 'termos' | 'faq' | 'contato' } = $props();

	let langSlug = $derived<UrlLangSlug>(
		appState.locale === 'pt-BR' ? 'ptbr' : appState.locale === 'es-419' ? 'esp' : 'eng'
	);

	let plansUrl = $derived(buildLocalizedUrl(langSlug, 'planos'));

	function formatCurrency(amount: number, currency: string): string {
		try {
			return new Intl.NumberFormat(appState.locale, {
				style: 'currency',
				currency: currency || (appState.region === 'BR' ? 'BRL' : 'USD')
			}).format(amount);
		} catch {
			return `${currency} ${amount.toFixed(2)}`;
		}
	}

	let paidOffer = $derived(
		(appState.catalog?.offers ?? []).find((o) => o.offerType === 'Subscription') ?? null
	);

	let creditPackOffers = $derived(
		(appState.catalog?.offers ?? []).filter((o) => o.offerType === 'CreditPack')
	);

	let serviceCosts = $derived(appState.catalog?.serviceCosts ?? []);

	let retentionDays = $derived(appState.portalLimits?.paidPostCancelRetentionDays ?? 365);

	let creditPacksSummary = $derived.by(() => {
		if (creditPackOffers.length === 0) return '';
		const crLabel = appState.L('créditos', 'credits', 'créditos');
		return creditPackOffers
			.map(
				(o) =>
					`${o.creditsGranted.toLocaleString(appState.locale)} ${crLabel} (${formatCurrency(o.displayAmount, o.currency)})`
			)
			.join(' · ');
	});

	let paidPlanSummary = $derived.by(() => {
		if (!paidOffer) return '';
		const crLabel = appState.L('créditos/mês', 'credits/mo', 'créditos/mes');
		return `${formatCurrency(paidOffer.displayAmount, paidOffer.currency)} — ${paidOffer.creditsGranted.toLocaleString(appState.locale)} ${crLabel}`;
	});

	onMount(() => {
		if (!appState.catalog) {
			void appState.loadCatalog();
		}
		void appState.loadPortalLimits();
	});

	function goBack() {
		if (typeof window !== 'undefined' && window.history.length > 1) {
			window.history.back();
		} else if (typeof window !== 'undefined') {
			window.location.href = buildLocalizedUrl(langSlug, 'inicio');
		}
	}
</script>

<section class="card public-doc-card">
	<div class="doc-nav-bar">
		<button type="button" class="btn btn-secondary doc-back-btn" onclick={goBack}>
			← {appState.L('Voltar', 'Back', 'Volver')}
		</button>
		<div class="doc-nav-links">
			<a class="btn btn-secondary doc-nav-link" href={buildLocalizedUrl(langSlug, 'inicio')}>
				🏠 {appState.L('Ir para o Início', 'Go to Home', 'Ir al Inicio')}
			</a>
			<a class="btn btn-primary doc-nav-link" href={buildLocalizedUrl(langSlug, 'planos')}>
				💳 {appState.L('Ver Planos', 'View Plans', 'Ver Planes')}
			</a>
		</div>
	</div>

	{#if mode === 'termos'}
		<h2>📜 {appState.L('Termos de Uso — MyImgTools', 'Terms of Service — MyImgTools', 'Términos de Uso — MyImgTools')}</h2>
		<p class="muted" style="margin-bottom: 1rem;">
			{appState.L(
				'Última atualização: Dezembro de 2026 · Aplicável a todos os usuários e visitantes da plataforma MyImgTools (myimgtools.net).',
				'Last updated: December 2026 · Applies to all users and visitors of the MyImgTools platform (myimgtools.net).',
				'Última actualización: Diciembre de 2026 · Aplicable a todos los usuarios y visitantes de la plataforma MyImgTools (myimgtools.net).'
			)}
		</p>

		<div class="doc-section">
			<h3>1. {appState.L('Aceitação dos Termos', 'Acceptance of Terms', 'Aceptación de los Términos')}</h3>
			<p>
				{appState.L(
					'Ao acessar ou utilizar o MyImgTools, você concorda com estes Termos de Uso e com nossa Política de Privacidade. O serviço destina-se à criação, edição, conversão e otimização de imagens, flyers, thumbnails, materiais para e-commerce e conteúdos audiovisuais com auxílio de Inteligência Artificial.',
					'By accessing or using MyImgTools, you agree to these Terms of Service and our Privacy Policy. The service provides image conversion, e-commerce preparation, layered flyers, thumbnails, and AI-assisted visual/audio creation.',
					'Al acceder o utilizar MyImgTools, aceptas estos Términos de Uso y nuestra Política de Privacidad. El servicio está destinado a la creación, edición, conversión y optimización de imágenes, flyers, miniaturas, e-commerce y contenido audiovisual con IA.'
				)}
			</p>
		</div>

		<div class="doc-section">
			<h3>2. {appState.L('Contas, Planos e Créditos', 'Accounts, Plans & Credits', 'Cuentas, Planes y Créditos')}</h3>
			<p>
				{appState.L(
					`Novas contas iniciam no Plano Free (${appState.freePlanInitialCredits} créditos gratuitos + armazenamento temporário de até 4 itens por 30 dias). A assinatura mensal `,
					`New accounts start on the Free Plan (${appState.freePlanInitialCredits} free credits + up to 4 items stored for 30 days). The monthly `,
					`Las cuentas nuevas comienzan en el Plan Free (${appState.freePlanInitialCredits} créditos gratis + hasta 4 archivos guardados por 30 días). La suscripción mensual `
				)}
				<a class="inline-plan-link" href={plansUrl}>
					{appState.L('Plano Paid', 'Paid Plan', 'Plan Paid')}
					{#if paidPlanSummary} ({paidPlanSummary}){/if}
				</a>
				{appState.L(
					' concede renovação mensal de créditos, fila prioritária e biblioteca expandida (até 250 itens). Os ',
					' grants monthly credit refills, priority processing, and expanded library storage (up to 250 items). ',
					' otorga recarga mensual de créditos, cola prioritaria y biblioteca ampliada (hasta 250 archivos). Los '
				)}
				<a class="inline-plan-link" href={plansUrl}>
					{appState.L('pacotes avulsos de créditos', 'one-time credit packs', 'paquetes de créditos')}
				</a>
				{#if creditPacksSummary}
					{' '}({creditPacksSummary})
				{/if}
				{appState.L(
					' não expiram. Pagamentos são processados com segurança via Stripe (cartão de crédito e Pix, conforme região).',
					' never expire. Payments are securely processed via Stripe.',
					' nunca vencen. Los pagos se procesan de forma segura mediante Stripe.'
				)}
			</p>
			<p style="margin-top: 0.55rem;">
				<strong>
					{appState.L(
						'Regra de Idioma e Região dos Créditos:',
						'Credit Language & Regional Binding Policy:',
						'Regla de Idioma y Región de los Créditos:'
					)}
				</strong>{' '}
				{appState.L(
					'Como os valores dos planos e pacotes são ajustados por região/moeda, os créditos adquiridos ou concedidos via assinatura ficam vinculados exclusivamente ao idioma em que o pagamento foi realizado (Português, Inglês ou Espanhol). Caso o usuário altere o idioma do site, os créditos pagos ficarão indisponíveis até que ele retorne ao idioma original da compra.',
					'Because plan and credit pack prices are adjusted by region and currency, purchased credits and subscription grants are strictly bound to the website language in which payment was completed (Portuguese, English, or Spanish). If you switch to a different language, those paid credits will not be available until you switch back to the original purchase language.',
					'Dado que los precios de planes y paquetes se ajustan por región y moneda, los créditos comprados o incluidos en la suscripción quedan vinculados exclusivamente al idioma en que se realizó el pago (Portugués, Inglés o Español). Si cambias el idioma del sitio, los créditos pagos dejarán de estar disponibles hasta que vuelvas al idioma original de compra.'
				)}
			</p>
		</div>

		<div class="doc-section">
			<h3>3. {appState.L('Propriedade Intelectual e Uso Permitido', 'Intellectual Property & Acceptable Use', 'Propiedad Intelectual y Uso Permitido')}</h3>
			<p>
				{appState.L(
					'Você mantém integralmente os direitos sobre os arquivos enviados e sobre as criações finais exportadas. É proibido utilizar a plataforma para gerar, editar ou distribuir conteúdo ilegal, difamatório, fraudulento ou que viole direitos autorais de terceiros.',
					'You retain full rights to the files you upload and the final creations you export. You may not use the platform to generate, edit, or distribute illegal, defamatory, fraudulent, or copyright-infringing content.',
					'Conservas todos los derechos sobre los archivos que subes y las creaciones finales que exportas. Está prohibido usar la plataforma para generar, editar o distribuir contenido ilegal, difamatorio, fraudulento o que infrinja derechos de autor de terceros.'
				)}
			</p>
		</div>

		<div class="doc-section">
			<h3>4. {appState.L('Cancelamento e Reembolsos', 'Cancellation & Refunds', 'Cancelación y Reembolsos')}</h3>
			<p>
				{appState.L(
					'Você pode cancelar sua assinatura recorrente a qualquer momento sem fidelidade; o acesso Paid permanece ativo até o final do ciclo pago. Solicitações de suporte ou reembolso dentro do prazo legal (CDC/LGPD/GDPR) podem ser enviadas para contact@myimgtools.net.',
					'You may cancel your recurring subscription at any time with no lock-in; Paid access remains active until the end of the current billing period. Support or refund requests can be sent to contact@myimgtools.net.',
					'Puedes cancelar tu suscripción recurrente en cualquier momento sin permanencia; el acceso Paid permanece activo hasta el final del ciclo facturado. Las solicitudes de soporte o reembolso pueden enviarse a contact@myimgtools.net.'
				)}
			</p>
		</div>
	{:else if mode === 'faq'}
		<h2>❓ {appState.L('Perguntas Frequentes (FAQ)', 'Frequently Asked Questions (FAQ)', 'Preguntas Frecuentes (FAQ)')}</h2>
		<p class="muted" style="margin-bottom: 1rem;">
			{appState.L(
				'Tire suas dúvidas sobre créditos, formatos, inteligência artificial, segurança e pagamentos.',
				'Quick answers about credits, formats, AI tools, security, and payments.',
				'Respuestas rápidas sobre créditos, formatos, inteligencia artificial, seguridad y pagos.'
			)}
		</p>

		<div class="faq-list">
			<details class="faq-item" open>
				<summary>{appState.L('Como funcionam os créditos e valores atuais no MyImgTools?', 'How do credits and current pricing work on MyImgTools?', '¿Cómo funcionan los créditos y precios actuales en MyImgTools?')}</summary>
				<p>
					{appState.L(
						'Os valores abaixo são carregados em tempo real do nosso catálogo oficial. Você pode consultar todos os detalhes na página de ',
						'The values below are loaded in real time from our official catalog. You can review all options on the ',
						'Los valores a continuación se cargan en tiempo real desde nuestro catálogo oficial. Puedes ver todos los detalles en la página de '
					)}
					<a class="inline-plan-link" href={plansUrl}>{appState.L('Planos e Créditos', 'Plans & Credits', 'Planes y Créditos')}</a>.
				</p>
				{#if serviceCosts.length > 0}
					<div class="live-costs-grid">
						{#each serviceCosts as sc (sc.operationCode)}
							<div class="live-cost-pill">
								<span>
									{appState.locale === 'pt-BR'
										? sc.namePtBr
										: appState.locale === 'es-419'
											? sc.nameEs419
											: sc.nameEnUs}
								</span>
								<strong>
									{sc.creditsCost === 0
										? appState.L('Grátis', 'Free', 'Gratis')
										: `${sc.creditsCost} ${appState.L('crédito(s)', 'credit(s)', 'crédito(s)')}`}
								</strong>
							</div>
						{/each}
					</div>
				{:else}
					<p class="muted" style="margin-top:0.4rem;">
						{appState.L('Carregando tabela atualizada de créditos...', 'Loading live credit table...', 'Cargando tabla actualizada de créditos...')}
					</p>
				{/if}
			</details>

			<details class="faq-item">
				<summary>{appState.L('Quais são os planos e pacotes avulsos disponíveis hoje? Os créditos expiram?', 'What plans and credit packs are available today? Do credits expire?', '¿Cuáles son los planes y paquetes disponibles hoy? ¿Los créditos vencen?')}</summary>
				<p>
					{appState.L(
						'Os créditos comprados em pacotes avulsos nunca expiram! Valores atuais na sua região: ',
						'Credits purchased in one-time packs never expire! Current pricing for your region: ',
						'¡Los créditos comprados en paquetes únicos nunca vencen! Precios actuales para tu región: '
					)}
					{#if paidPlanSummary}
						<a class="inline-plan-link" href={plansUrl}>
							{appState.L('Assinatura Mensal Paid', 'Paid Monthly Subscription', 'Suscripción Mensual Paid')}: {paidPlanSummary}
						</a>
					{/if}
					{#if creditPacksSummary}
						{' · '}
						<a class="inline-plan-link" href={plansUrl}>
							{appState.L('Pacotes Avulsos', 'One-Time Packs', 'Paquetes Únicos')}: {creditPacksSummary}
						</a>
					{/if}
					.
				</p>
			</details>

			<details class="faq-item">
				<summary>{appState.L('Posso usar meus créditos pagos se eu mudar o idioma do site?', 'Can I use my paid credits if I switch the website language?', '¿Puedo usar mis créditos pagos si cambio el idioma del sitio?')}</summary>
				<p>
					{appState.L(
						'Não. Os créditos adquiridos em pacotes ou assinaturas só ficam disponíveis para uso no idioma em que o pagamento foi realizado (Português, Inglês ou Espanhol), pois os valores são diferenciados por região e moeda. Se você alterar o idioma do site, seus créditos pagos ficam temporariamente indisponíveis e voltam a aparecer automaticamente assim que você retornar ao idioma original da compra.',
						'No. Credits purchased in packs or subscriptions can only be used in the website language in which you completed payment (English, Portuguese, or Spanish), as pricing is regionally tailored by currency. If you change the site language, your paid credits become unavailable and automatically reappear as soon as you switch back to your original purchase language.',
						'No. Los créditos adquiridos en paquetes o suscripciones solo están disponibles para usarse en el idioma en que realizaste el pago (Español, Portugués o Inglés), ya que los precios se ajustan por región y moneda. Si cambias el idioma del sitio, tus créditos pagos dejarán de estar disponibles y volverán a aparecer automáticamente al regresar al idioma original de la compra.'
					)}
				</p>
			</details>

			<details class="faq-item">
				<summary>{appState.L('Posso pagar com Pix ou Cartão?', 'What payment methods are accepted?', '¿Qué métodos de pago se aceptan?')}</summary>
				<p>
					{appState.L(
						'Sim! No Brasil, pacotes avulsos aceitam Pix e Cartão de Crédito via Stripe, e a assinatura mensal ',
						'Yes! Payments are securely processed via Stripe, accepting major credit/debit cards worldwide and Pix for one-time credit packs in Brazil. Check ',
						'¡Sí! Los pagos se procesan de forma segura mediante Stripe con las principales tarjetas internacionales (y Pix para paquetes en Brasil). Consulta '
					)}
					<a class="inline-plan-link" href={plansUrl}>{appState.L('Planos e Pacotes', 'Plans & Packs', 'Planes y Paquetes')}</a>
					{appState.L(
						' aceita Cartão de Crédito. Internacionalmente, aceitamos os principais cartões de crédito e débito via Stripe.',
						' for available regional methods.',
						' para ver los métodos disponibles en tu región.'
					)}
				</p>
			</details>

			<details class="faq-item">
				<summary>{appState.L('Onde ficam salvas as criações feitas com IA?', 'Where are my AI creations saved?', '¿Dónde se guardan mis creaciones con IA?')}</summary>
				<p>
					{appState.L(
						'Todas as criações geradas com IA são salvas automaticamente na pasta "Criações IA" da sua Biblioteca dentro da plataforma, para que você possa reutilizar ou baixar quando quiser.',
						'All AI-generated assets are automatically saved in the "AI Creations" folder inside your Library so you can reuse or download them anytime.',
						'Todas las creaciones generadas con IA se guardan automáticamente en la carpeta "Creaciones IA" de tu Biblioteca para reutilizarlas o descargarlas cuando quieras.'
					)}
				</p>
			</details>

			<details class="faq-item">
				<summary>{appState.L('Por quanto tempo meus arquivos ficam salvos se eu cancelar o Plano Pro?', 'How long are my library files kept if I cancel the Pro Plan?', '¿Cuánto tiempo se conservan mis archivos si cancelo el Plan Pro?')}</summary>
				<p>
					{appState.L(
						`Usuários pagantes (${paidOffer ? paidOffer.name : 'Plano Paid'}) que cancelarem ou deixarem de renovar a assinatura mantêm automaticamente todos os seus arquivos salvos na biblioteca por até ${retentionDays} dias (1 ano) em nosso sistema, para que você possa baixar ou reativar sua conta com tranquilidade. Já contas exclusivamente gratuitas mantêm até 4 arquivos por 30 dias. `,
						`Paying (${paidOffer ? paidOffer.name : 'Paid Plan'}) users who cancel or stop renewing automatically keep all their existing library files stored in our system for up to ${retentionDays} days (1 year), giving you plenty of time to download them or reactivate. Free-only accounts store up to 4 files for 30 days. `,
						`Los usuarios de pago (${paidOffer ? paidOffer.name : 'Plan Paid'}) que cancelen o dejen de renovar conservan automáticamente todos sus archivos guardados en la biblioteca hasta por ${retentionDays} días (1 año) en nuestro sistema. Las cuentas exclusivamente gratuitas guardan hasta 4 archivos durante 30 días. `
					)}
					<a class="inline-plan-link" href={plansUrl}>{appState.L('Comparar planos →', 'Compare plans →', 'Comparar planes →')}</a>
				</p>
			</details>
		</div>
	{:else}
		<h2>✉️ {appState.L('Contato & Suporte', 'Contact & Support', 'Contacto y Soporte')}</h2>
		<p class="muted" style="margin-bottom: 1rem;">
			{appState.L(
				'Precisa de ajuda com sua conta, pagamentos, planos corporativos ou privacidade (LGPD/GDPR)? Fale diretamente com nossa equipe.',
				'Need help with your account, billing, enterprise packs, or privacy (GDPR/CCPA)? Reach out directly to our team.',
				'¿Necesitas ayuda con tu cuenta, pagos, planes o privacidad? Contáctanos directamente.'
			)}
		</p>

		<div class="contact-grid">
			<div class="contact-box">
				<strong>📧 {appState.L('Suporte Geral & Financeiro', 'General & Billing Support', 'Soporte General y Facturación')}</strong>
				<a href="mailto:contact@myimgtools.net" class="contact-link">contact@myimgtools.net</a>
				<span class="muted" style="font-size: 0.82rem;">
					{appState.L('Atendimento em até 24h úteis (PT-BR, EN, ES).', 'Response within 24 business hours (EN, PT-BR, ES).', 'Respuesta en hasta 24h hábiles (ES, PT-BR, EN).')}
				</span>
			</div>
			<div class="contact-box">
				<strong>🛡️ {appState.L('Privacidade & Exclusão de Dados', 'Privacy & Data Deletion', 'Privacidad y Eliminación de Datos')}</strong>
				<a href="mailto:contact@myimgtools.net?subject=Privacy%20Request%20-%20MyImgTools" class="contact-link">contact@myimgtools.net</a>
				<span class="muted" style="font-size: 0.82rem;">
					{appState.L('Solicitações LGPD, GDPR e exclusão definitiva de conta.', 'GDPR, CCPA, LGPD and permanent account deletion requests.', 'Solicitudes de privacidad y eliminación definitiva de cuenta.')}
				</span>
			</div>
		</div>
	{/if}

	<div class="doc-nav-bar doc-nav-bottom">
		<button type="button" class="btn btn-secondary doc-back-btn" onclick={goBack}>
			← {appState.L('Voltar para a página anterior', 'Back to previous page', 'Volver a la página anterior')}
		</button>
		<a class="btn btn-primary doc-nav-link" href={buildLocalizedUrl(langSlug, 'inicio')}>
			✨ {appState.L('Retornar ao Estúdio', 'Return to Studio', 'Volver al Estudio')}
		</a>
	</div>
</section>

<style>
	.doc-nav-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding-bottom: 0.75rem;
		border-bottom: 1px solid var(--border);
	}
	.doc-nav-bottom {
		padding-bottom: 0;
		padding-top: 0.85rem;
		margin-top: 0.5rem;
		border-bottom: none;
		border-top: 1px solid var(--border);
	}
	.doc-nav-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.doc-back-btn,
	.doc-nav-link {
		text-decoration: none;
		font-size: 0.84rem;
		padding: 0.45rem 0.85rem;
	}
	.public-doc-card {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		line-height: 1.6;
	}
	.doc-section h3 {
		margin: 0 0 0.35rem;
		font-size: 1rem;
	}
	.doc-section p {
		margin: 0;
		font-size: 0.9rem;
		color: var(--text-muted);
	}
	.faq-list {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}
	.faq-item {
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 0.8rem 1rem;
		background: var(--surface-2);
	}
	.faq-item summary {
		font-weight: 700;
		cursor: pointer;
		font-size: 0.94rem;
	}
	.faq-item p {
		margin: 0.55rem 0 0;
		font-size: 0.88rem;
		color: var(--text-muted);
	}
	.contact-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 0.85rem;
	}
	.contact-box {
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 1rem;
		background: var(--surface-2);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.contact-link {
		font-weight: 800;
		color: var(--brand-primary);
		text-decoration: none;
		font-size: 0.96rem;
	}
	.contact-link:hover {
		text-decoration: underline;
	}
	.inline-plan-link {
		color: var(--brand-primary);
		font-weight: 700;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.inline-plan-link:hover {
		opacity: 0.85;
	}
	.live-costs-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
		gap: 0.5rem;
		margin-top: 0.7rem;
	}
	.live-cost-pill {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--bg);
		font-size: 0.82rem;
	}
	.live-cost-pill strong {
		color: var(--brand-primary);
		white-space: nowrap;
	}
</style>
