<script lang="ts">
	import { appState } from '$lib/stores.svelte';

	type Jurisdiction = 'BR' | 'US' | 'EU' | 'ES_LATAM';

	function defaultJurisdiction(): Jurisdiction {
		if (appState.locale === 'pt-BR') return 'BR';
		if (appState.locale === 'es-419') return 'ES_LATAM';
		return 'US';
	}

	let jurisdiction = $state<Jurisdiction>(defaultJurisdiction());

	$effect(() => {
		if (appState.locale === 'pt-BR') jurisdiction = 'BR';
		else if (appState.locale === 'es-419') jurisdiction = 'ES_LATAM';
		else jurisdiction = 'US';
	});
</script>

<div class="privacy-shell">
	<section class="card privacy-header-card">
		<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem;">
			<div>
				<h2 style="margin: 0 0 0.25rem;">
					🛡️ {appState.L('Política de Privacidade e Proteção de Dados', 'Privacy Policy & Data Protection', 'Política de Privacidad y Protección de Datos')}
				</h2>
				<p class="muted" style="margin: 0; font-size: 0.86rem;">
					{appState.L(
						'Selecione a jurisdição para consultar os termos completos de acordo com a legislação do seu país.',
						'Select your jurisdiction to review the full policy tailored to your country’s data protection laws.',
						'Selecciona tu jurisdicción para consultar la política completa conforme a la legislación de tu país.'
					)}
				</p>
			</div>
			<span class="badge">📅 {appState.L('Atualizada em 2026', 'Updated 2026', 'Actualizada en 2026')}</span>
		</div>

		<div class="jurisdiction-tabs" role="tablist" aria-label={appState.L('Jurisdições', 'Jurisdictions', 'Jurisdicciones')}>
			<button type="button" role="tab" aria-selected={jurisdiction === 'BR'} class="btn {jurisdiction === 'BR' ? 'btn-secondary active-jur' : ''}" onclick={() => (jurisdiction = 'BR')}>
				🇧🇷 Brasil (LGPD)
			</button>
			<button type="button" role="tab" aria-selected={jurisdiction === 'US'} class="btn {jurisdiction === 'US' ? 'btn-secondary active-jur' : ''}" onclick={() => (jurisdiction = 'US')}>
				🇺🇸 United States (CCPA / CPRA)
			</button>
			<button type="button" role="tab" aria-selected={jurisdiction === 'EU'} class="btn {jurisdiction === 'EU' ? 'btn-secondary active-jur' : ''}" onclick={() => (jurisdiction = 'EU')}>
				🇪🇺 Europe / UK (GDPR)
			</button>
			<button type="button" role="tab" aria-selected={jurisdiction === 'ES_LATAM'} class="btn {jurisdiction === 'ES_LATAM' ? 'btn-secondary active-jur' : ''}" onclick={() => (jurisdiction = 'ES_LATAM')}>
				🌎🇪🇸 LatAm & España (ARCO / RGPD)
			</button>
		</div>
	</section>

	{#if jurisdiction === 'BR'}
		<article class="card privacy-doc">
			<div class="law-pill">🇧🇷 Lei Geral de Proteção de Dados — LGPD (Lei nº 13.709/2018)</div>
			<h3>Política de Privacidade — Brasil</h3>
			<p>
				O <strong>MyImgTools</strong> (<code>https://myimgtools.net</code>) respeita a privacidade dos seus usuários e trata dados pessoais em conformidade estrita com a <strong>Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018)</strong> e o Marco Civil da Internet (Lei nº 12.965/2014).
			</p>

			<h4>1. Dados Pessoais Coletados</h4>
			<ul>
				<li><strong>Dados cadastrais e de autenticação:</strong> nome de exibição, endereço de e-mail, senha protegida por hash criptográfico seguro e identificador público retornado por login social (Google ou Facebook OAuth 2.0), quando escolhido pelo titular.</li>
				<li><strong>Dados de uso e cobrança:</strong> plano contratado (Free ou Paid), saldo e extrato de créditos e referências de transações processadas com segurança por provedor de pagamentos certificado (não armazenamos números de cartão de crédito).</li>
				<li><strong>Conteúdo enviado e criado:</strong> imagens, vídeos, áudios e textos enviados ou gerados com IA pelo usuário e armazenados em sua Biblioteca privada.</li>
			</ul>

			<h4>2. Bases Legais e Finalidades (Art. 7º da LGPD)</h4>
			<ul>
				<li><strong>Execução de contrato (Art. 7º, V):</strong> autenticar sua conta, disponibilizar os editores de imagem/áudio/vídeo, processar arquivos e gerenciar créditos.</li>
				<li><strong>Consentimento (Art. 7º, I):</strong> vinculação opcional de contas Google/Facebook e uso de microfone/câmera do dispositivo quando autorizado expressamente pelo usuário.</li>
				<li><strong>Cumprimento de obrigação legal e exercício regular de direitos (Art. 7º, II e VI):</strong> registros de segurança, prevenção a fraudes e obrigações fiscais.</li>
			</ul>

			<h4>3. Retenção, Biblioteca e Segurança</h4>
			<p>
				Todas as comunicações utilizam criptografia <strong>HTTPS/TLS</strong>. No <strong>Plano Gratuito</strong>, os arquivos salvos na Biblioteca têm limite reduzido e podem ser excluídos automaticamente em até <strong>30 dias</strong>. No <strong>Plano Pago</strong>, os arquivos permanecem armazenados enquanto a assinatura estiver ativa ou até que o usuário os exclua manualmente.
			</p>

			<h4>4. Compartilhamento e Transferência Internacional (Art. 33º da LGPD)</h4>
			<p>
				<strong>Nunca vendemos seus dados pessoais.</strong> Para executar recursos solicitados por você (como geração de imagem, voz ou vídeo por IA e pagamentos), dados estritamente necessários podem ser processados por provedores de infraestrutura em nuvem localizados na União Europeia e nos Estados Unidos, sob garantias contratuais de segurança e confidencialidade compatíveis com a LGPD.
			</p>

			<h4>5. Seus Direitos como Titular (Art. 18º da LGPD)</h4>
			<p>Você pode, a qualquer momento, solicitar:</p>
			<ul>
				<li>Confirmação da existência de tratamento e <strong>acesso</strong> aos seus dados pessoais;</li>
				<li><strong>Correção</strong> de dados incompletos, inexatos ou desatualizados;</li>
				<li><strong>Anonimização, bloqueio ou eliminação</strong> de dados desnecessários ou tratados em desconformidade;</li>
				<li><strong>Portabilidade</strong> dos dados e <strong>revogação do consentimento</strong> (incluindo desconexão de Google/Facebook na aba <em>Conta</em>);</li>
				<li><strong>Exclusão definitiva da conta</strong> e de todos os arquivos armazenados.</li>
			</ul>

			<h4>6. Encarregado pelo Tratamento de Dados (DPO) e Exclusão</h4>
			<p>
				Para exercer seus direitos ou solicitar exclusão definitiva da conta, acesse <a href="/exclusao-dados.html" target="_blank" rel="noopener">Instruções de Exclusão de Dados</a> ou envie e-mail para <a href="mailto:contact@myimgtools.net">contact@myimgtools.net</a>. Prazo de resposta: até 7 dias úteis. Você também pode peticionar junto à Autoridade Nacional de Proteção de Dados (ANPD).
			</p>
		</article>
	{:else if jurisdiction === 'US'}
		<article class="card privacy-doc">
			<div class="law-pill">🇺🇸 CCPA / CPRA (California Consumer Privacy Act) & US State Privacy Laws</div>
			<h3>Privacy Policy — United States</h3>
			<p>
				<strong>MyImgTools</strong> (<code>https://myimgtools.net</code>) is committed to protecting your privacy in accordance with the <strong>California Consumer Privacy Act (CCPA)</strong>, as amended by the <strong>California Privacy Rights Act (CPRA)</strong>, and applicable U.S. state privacy laws.
			</p>

			<h4>1. Categories of Personal Information Collected</h4>
			<ul>
				<li><strong>Identifiers:</strong> display name, email address, securely hashed password, and public OAuth profile identifier (Google or Facebook) if you choose social sign-in.</li>
				<li><strong>Commercial & Billing Records:</strong> subscription tier (Free/Paid), credit balance, and payment transaction references handled via PCI-compliant payment processors (we never store credit card numbers).</li>
				<li><strong>User Content:</strong> images, audio, video, and AI creations uploaded or generated by you in your private Library.</li>
			</ul>

			<h4>2. Business Purposes & No Sale / No Sharing</h4>
			<p>
				We use your information solely to operate, secure, and deliver the MyImgTools editing studio and billing features. <strong>MyImgTools does NOT sell your personal information and does NOT share your personal information for cross-context behavioral advertising.</strong>
			</p>

			<h4>3. Your California & U.S. Privacy Rights</h4>
			<ul>
				<li><strong>Right to Know & Access:</strong> request disclosure of the categories and specific pieces of personal information we hold about you.</li>
				<li><strong>Right to Delete:</strong> delete files anytime in your Library, disconnect Google/Facebook in Account settings, or request permanent account deletion.</li>
				<li><strong>Right to Correct:</strong> request correction of inaccurate personal information.</li>
				<li><strong>Right to Non-Discrimination:</strong> we will never discriminate against you for exercising your privacy rights.</li>
			</ul>

			<h4>4. Retention, Security & Children’s Privacy (COPPA)</h4>
			<p>
				All traffic is encrypted via HTTPS/TLS. Free plan Library assets may be automatically purged after up to <strong>30 days</strong>. MyImgTools is not directed to children under 13, and we do not knowingly collect personal information from children under 13.
			</p>

			<h4>5. Contact & Data Deletion Requests</h4>
			<p>
				Submit privacy or deletion requests via <a href="/exclusao-dados.html" target="_blank" rel="noopener">User Data Deletion Instructions</a> or email <a href="mailto:contact@myimgtools.net">contact@myimgtools.net</a>. Requests are fulfilled within 7 business days (and always within statutory 45-day limits).
			</p>
		</article>
	{:else if jurisdiction === 'EU'}
		<article class="card privacy-doc">
			<div class="law-pill">🇪🇺 General Data Protection Regulation — GDPR (EU) 2016/679 & UK GDPR</div>
			<h3>Privacy Policy — European Union, EEA & United Kingdom</h3>
			<p>
				<strong>MyImgTools</strong> (<code>https://myimgtools.net</code>) processes personal data in full compliance with <strong>Regulation (EU) 2016/679 (GDPR)</strong> and the <strong>UK GDPR</strong>.
			</p>

			<h4>1. Lawful Bases for Processing (Art. 6 GDPR)</h4>
			<ul>
				<li><strong>Performance of a Contract (Art. 6(1)(b)):</strong> account creation, authentication, media processing, AI studio features, and subscription/credit management.</li>
				<li><strong>Consent (Art. 6(1)(a)):</strong> optional Google/Facebook OAuth sign-in and device camera/microphone access when explicitly granted.</li>
				<li><strong>Legitimate Interests (Art. 6(1)(f)):</strong> platform security, abuse prevention, and service reliability.</li>
				<li><strong>Legal Obligation (Art. 6(1)(c)):</strong> tax, accounting, and statutory compliance records.</li>
			</ul>

			<h4>2. Your GDPR Data Subject Rights (Arts. 15–22)</h4>
			<ul>
				<li><strong>Access (Art. 15)</strong> and <strong>Rectification (Art. 16)</strong> of your personal data;</li>
				<li><strong>Erasure / “Right to be Forgotten” (Art. 17)</strong> and <strong>Restriction of Processing (Art. 18)</strong>;</li>
				<li><strong>Data Portability (Art. 20)</strong> in a structured, machine-readable format;</li>
				<li><strong>Right to Object (Art. 21)</strong> and <strong>Right to Withdraw Consent</strong> at any time;</li>
				<li><strong>Right to Lodge a Complaint</strong> with your local EU/EEA or UK supervisory authority.</li>
			</ul>

			<h4>3. International Data Transfers & Retention</h4>
			<p>
				Core backend infrastructure is hosted in the European Union (Germany). Where AI inference or CDN delivery involves sub-processors outside the EEA/UK, transfers rely on European Commission <strong>Standard Contractual Clauses (SCCs)</strong> or adequacy decisions. Free plan Library items may be deleted automatically after up to <strong>30 days</strong>.
			</p>

			<h4>4. Data Protection Contact (DPO)</h4>
			<p>
				To exercise any GDPR right or request permanent deletion, visit <a href="/exclusao-dados.html" target="_blank" rel="noopener">Data Deletion Instructions</a> or email <a href="mailto:contact@myimgtools.net">contact@myimgtools.net</a>.
			</p>
		</article>
	{:else}
		<article class="card privacy-doc">
			<div class="law-pill">🌎🇪🇸 América Latina y España — RGPD / LOPDGDD · LFPDPPP · Ley 25.326 · Ley 1581 · Ley 21.719</div>
			<h3>Política de Privacidad — América Latina y España</h3>
			<p>
				<strong>MyImgTools</strong> (<code>https://myimgtools.net</code>) protege tus datos personales conforme a los estándares internacionales y a la normativa vigente en los países de habla hispana donde operamos:
			</p>
			<ul>
				<li><strong>España / Unión Europea:</strong> Reglamento (UE) 2016/679 (RGPD) y Ley Orgánica 3/2018 (LOPDGDD).</li>
				<li><strong>México:</strong> Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP).</li>
				<li><strong>Argentina:</strong> Ley 25.326 de Protección de Datos Personales.</li>
				<li><strong>Colombia:</strong> Ley 1581 de 2012 (Régimen General de Protección de Datos / Habeas Data).</li>
				<li><strong>Chile:</strong> Ley 19.628 y Ley 21.719 sobre Protección de Datos Personales.</li>
			</ul>

			<h4>1. Datos Recopilados y Finalidad</h4>
			<p>
				Recopilamos únicamente tu nombre visible, correo electrónico, contraseña cifrada mediante hash seguro, identificador público de inicio de sesión social (Google o Facebook, si lo eliges), historial de créditos/planes y los archivos (imágenes, audios y videos) que subes o generas con IA en tu Biblioteca privada. <strong>Nunca vendemos tus datos personales.</strong>
			</p>

			<h4>2. Derechos ARCO y Portabilidad</h4>
			<p>Puedes ejercer en cualquier momento tus derechos <strong>ARCO</strong> y complementarios:</p>
			<ul>
				<li><strong>Acceso:</strong> conocer qué datos personales conservamos y cómo se utilizan;</li>
				<li><strong>Rectificación:</strong> corregir datos inexactos o incompletos;</li>
				<li><strong>Cancelación / Supresión:</strong> eliminar archivos de tu Biblioteca o solicitar el borrado definitivo de tu cuenta;</li>
				<li><strong>Oposición y Revocación:</strong> oponerte a tratamientos específicos o desvincular Google/Facebook desde la pestaña <em>Cuenta</em>;</li>
				<li><strong>Portabilidad:</strong> solicitar una copia estructurada de tus datos cuando sea aplicable.</li>
			</ul>

			<h4>3. Conservación, Seguridad y Transferencias Internacionales</h4>
			<p>
				Todas las comunicaciones están cifradas mediante HTTPS/TLS. En el <strong>Plan Gratuito</strong>, los archivos de la Biblioteca pueden eliminarse automáticamente en un plazo de hasta <strong>30 días</strong>. La infraestructura principal opera en servidores seguros en la Unión Europea y redes globales con cláusulas contractuales de protección de datos.
			</p>

			<h4>4. Contacto y Eliminación de Datos</h4>
			<p>
				Para ejercer tus derechos o solicitar la eliminación definitiva de tu cuenta, consulta <a href="/exclusao-dados.html" target="_blank" rel="noopener">Instrucciones de Eliminación de Datos</a> o escribe a <a href="mailto:contact@myimgtools.net">contact@myimgtools.net</a> (plazo de respuesta: hasta 7 días hábiles).
			</p>
		</article>
	{/if}
</div>

<style>
	.privacy-shell {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		max-width: 960px;
		margin: 0 auto;
	}
	.privacy-header-card {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	.jurisdiction-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}
	.active-jur {
		border-color: var(--brand-primary) !important;
		box-shadow: 0 0 0 1px color-mix(in srgb, var(--brand-primary) 55%, transparent);
	}
	.privacy-doc {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		line-height: 1.65;
		font-size: 0.92rem;
	}
	.privacy-doc h3 {
		margin: 0.25rem 0 0.15rem;
		font-size: 1.25rem;
	}
	.privacy-doc h4 {
		margin: 0.75rem 0 0.1rem;
		font-size: 1rem;
		color: var(--text);
	}
	.privacy-doc p {
		margin: 0;
		color: var(--text-muted);
	}
	.privacy-doc ul {
		margin: 0;
		padding-left: 1.25rem;
		color: var(--text-muted);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.privacy-doc strong {
		color: var(--text);
	}
	.privacy-doc a {
		color: var(--brand-accent);
		text-decoration: underline;
	}
	.law-pill {
		display: inline-flex;
		align-self: flex-start;
		padding: 0.28rem 0.7rem;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 700;
		background: color-mix(in srgb, var(--brand-primary) 14%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 42%, var(--border));
		color: var(--text);
	}
</style>
