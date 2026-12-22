<script lang="ts">
	import { appState } from '$lib/stores.svelte';
	import { buildLocalizedUrl, type UrlLangSlug } from '$lib/i18n';

	let { mode }: { mode: 'termos' | 'faq' | 'contato' } = $props();

	let langSlug = $derived<UrlLangSlug>(
		appState.locale === 'pt-BR' ? 'ptbr' : appState.locale === 'es-419' ? 'esp' : 'eng'
	);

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
					'Novas contas recebem créditos gratuitos iniciais no Plano Free (10 créditos + armazenamento temporário de até 4 itens por 30 dias). Assinaturas mensais (Plano Paid) concedem renovação mensal de créditos, fila prioritária e biblioteca expandida (até 250 itens). Pacotes avulsos de créditos não expiram. Pagamentos são processados com segurança via Stripe (cartão de crédito e Pix, conforme região).',
					'New accounts start on the Free Plan (10 credits + up to 4 items stored for 30 days). Monthly subscriptions (Paid Plan) grant monthly credit refills, priority processing, and expanded library storage (up to 250 items). One-time credit packs do not expire. Payments are securely processed via Stripe.',
					'Las cuentas nuevas comienzan en el Plan Free (10 créditos + hasta 4 archivos guardados por 30 días). Las suscripciones mensuales (Plan Paid) otorgan recarga mensual de créditos, cola prioritaria y biblioteca ampliada (hasta 250 archivos). Los paquetes de créditos no vencen. Los pagos se procesan de forma segura mediante Stripe.'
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
				<summary>{appState.L('Como funcionam os créditos no MyImgTools?', 'How do credits work on MyImgTools?', '¿Cómo funcionan los créditos en MyImgTools?')}</summary>
				<p>
					{appState.L(
						'Cada operação consome uma pequena quantidade de créditos: troca de formato e recorte custam 1 crédito, remoção de fundo/cenário/camadas com IA custam 2 créditos, e narrações/vídeos Pro em Social Mídia consomem de 5 a 15 créditos. Elementos transparentes, molduras, músicas livres e formatos de marketplaces são 100% gratuitos.',
						'Each action uses a small number of credits: format conversion and cropping cost 1 credit, AI background removal/scenes/layers cost 2 credits, and Pro Social Media voiceovers/videos use 5–15 credits. Transparent elements, frames, free music, and marketplace format presets are 100% free.',
						'Cada operación consume una pequeña cantidad de créditos: conversión y recorte cuestan 1 crédito, fondo/escenario/capas con IA cuestan 2 créditos, y narraciones/videos Pro en Social Media consumen de 5 a 15 créditos. Los elementos transparentes, marcos, música gratis y formatos de marketplaces son 100% gratuitos.'
					)}
				</p>
			</details>

			<details class="faq-item">
				<summary>{appState.L('Os créditos de pacotes avulsos expiram?', 'Do one-time credit packs expire?', '¿Los paquetes de créditos vencen?')}</summary>
				<p>
					{appState.L(
						'Não! Os créditos comprados em pacotes avulsos (200, 700 ou 2.000 créditos) nunca expiram e ficam disponíveis na sua conta pelo tempo que precisar.',
						'No! Credits purchased in one-time packs (200, 700, or 2,000 credits) never expire and stay in your account as long as you need.',
						'¡No! Los créditos comprados en paquetes únicos (200, 700 o 2.000 créditos) nunca vencen y permanecen disponibles en tu cuenta.'
					)}
				</p>
			</details>

			<details class="faq-item">
				<summary>{appState.L('Posso pagar com Pix ou Cartão?', 'What payment methods are accepted?', '¿Qué métodos de pago se aceptan?')}</summary>
				<p>
					{appState.L(
						'Sim! No Brasil, pacotes avulsos aceitam Pix e Cartão de Crédito via Stripe, e a assinatura mensal Paid aceita Cartão de Crédito. Internacionalmente, aceitamos os principais cartões de crédito e débito via Stripe.',
						'Yes! Payments are securely processed via Stripe, accepting major credit/debit cards worldwide and Pix for one-time credit packs in Brazil.',
						'¡Sí! Los pagos se procesan de forma segura mediante Stripe con las principales tarjetas internacionales (y Pix para paquetes en Brasil).'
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
						'Usuários pagantes (Plano Pro) que cancelarem ou deixarem de renovar a assinatura mantêm automaticamente todos os seus arquivos salvos na biblioteca por até 1 ano (365 dias) em nosso sistema, para que você possa baixar ou reativar sua conta com tranquilidade. Já contas exclusivamente gratuitas mantêm até 4 arquivos por 30 dias.',
						'Paying (Pro Plan) users who cancel or stop renewing automatically keep all their existing library files stored in our system for up to 1 year (365 days), giving you plenty of time to download them or reactivate. Free-only accounts store up to 4 files for 30 days.',
						'Los usuarios de pago (Plan Pro) que cancelen o dejen de renovar conservan automáticamente todos sus archivos guardados en la biblioteca hasta por 1 año (365 días) en nuestro sistema. Las cuentas exclusivamente gratuitas guardan hasta 4 archivos durante 30 días.'
					)}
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
</style>
