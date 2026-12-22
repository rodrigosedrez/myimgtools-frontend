<script lang="ts">
	import { onMount } from 'svelte';
	import { api, toUserSafeError } from '$lib/api';
	import { appState } from '$lib/stores.svelte';

	let { token }: { token: string | null } = $props();

	type AdminTab = 'overview' | 'ai' | 'pricing' | 'visitors' | 'emails' | 'apis';
	let activeTab = $state<AdminTab>('overview');

	let loading = $state(false);
	let saving = $state(false);
	let errorMsg = $state<string | null>(null);
	let successMsg = $state<string | null>(null);

	// Dados carregados da API
	let settingsData = $state<any>(null);
	let overviewData = $state<any>(null);

	// Estados editáveis
	let aiDraft = $state<Record<string, string>>({});
	let costDraft = $state<Record<string, number>>({});
	let maxProjectsFreeDraft = $state(3);
	let maxProjectsPaidDraft = $state(30);
	let planDraft = $state<Array<{ region: string; offerCode: string; name: string; currency: string; displayAmount: number; creditsGranted: number }>>([]);
	let emailDraft = $state({
		contactEmail: 'contact@myimgtools.net',
		senderName: 'MyImgTools',
		autoSendWelcomeEmail: true,
		welcomeSubject: '',
		welcomeBody: '',
		promoSubject: '',
		promoBody: '',
		smtpHost: '',
		smtpPort: 587,
		smtpUser: '',
		smtpPassword: '',
		smtpUseSsl: true
	});
	let campaignTestEmail = $state('');

	// Visitante de teste
	let visitorUsername = $state('');
	let visitorEmail = $state('');
	let visitorPassword = $state('');
	let visitorPlan = $state<'Free' | 'Paid'>('Paid');
	let visitorCredits = $state(100);
	let visitorLocale = $state<'pt-BR' | 'en-US' | 'es-419'>('pt-BR');
	let visitorSendWelcome = $state(true);
	let createdVisitor = $state<any>(null);

	async function loadAll() {
		if (!token) return;
		loading = true;
		errorMsg = null;
		try {
			const [s, o] = await Promise.all([
				api.getAdminSettings(token, appState.adminKey),
				api.getAdminOverview(token, appState.adminKey)
			]);
			settingsData = s;
			overviewData = o;

			// Popula rascunhos editáveis
			const nextAi: Record<string, string> = {};
			for (const f of s.aiFields ?? []) {
				nextAi[f.fieldKey] = f.currentProvider;
			}
			aiDraft = nextAi;

			const nextCosts: Record<string, number> = {};
			for (const c of s.serviceCosts ?? []) {
				nextCosts[c.operationCode] = c.creditsCost;
			}
			costDraft = nextCosts;

			if (s.projectLimits) {
				maxProjectsFreeDraft = Number(s.projectLimits.maxProjectsFree) || 3;
				maxProjectsPaidDraft = Number(s.projectLimits.maxProjectsPaid) || 30;
			}

			const nextPlans: typeof planDraft = [];
			for (const reg of ['BR', 'US', 'LATAM']) {
				for (const off of s.offersByRegion?.[reg] ?? []) {
					nextPlans.push({
						region: reg,
						offerCode: off.code,
						name: off.name,
						currency: off.currency,
						displayAmount: Number(off.displayAmount),
						creditsGranted: Number(off.creditsGranted)
					});
				}
			}
			planDraft = nextPlans;

			if (s.email) {
				emailDraft = {
					contactEmail: s.email.contactEmail || 'contact@myimgtools.net',
					senderName: s.email.senderName || 'MyImgTools',
					autoSendWelcomeEmail: Boolean(s.email.autoSendWelcomeEmail),
					welcomeSubject: s.email.welcomeSubject || '',
					welcomeBody: s.email.welcomeBody || '',
					promoSubject: s.email.promoSubject || '',
					promoBody: s.email.promoBody || '',
					smtpHost: s.email.smtpHost || '',
					smtpPort: s.email.smtpPort || 587,
					smtpUser: s.email.smtpUser || '',
					smtpPassword: '',
					smtpUseSsl: s.email.smtpUseSsl ?? true
				};
			}
		} catch (e) {
			errorMsg = toUserSafeError(e, appState.locale);
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void loadAll();
	});

	async function saveAi() {
		if (!token) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			await api.updateAdminAiSettings(token, aiDraft, appState.adminKey);
			successMsg = 'Modelos de IA atualizados com sucesso!';
			await loadAll();
		} catch (e) {
			errorMsg = toUserSafeError(e, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function saveCosts() {
		if (!token) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			await api.updateAdminCosts(token, costDraft, appState.adminKey);
			await appState.loadCatalog();
			successMsg = 'Custos de créditos atualizados em todo o portal!';
			await loadAll();
		} catch (e) {
			errorMsg = toUserSafeError(e, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function savePlans() {
		if (!token) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			await api.updateAdminPlans(
				token,
				planDraft.map((p) => ({
					region: p.region,
					offerCode: p.offerCode,
					displayAmount: Number(p.displayAmount),
					creditsGranted: Number(p.creditsGranted)
				})),
				appState.adminKey
			);
			await appState.loadCatalog();
			successMsg = 'Valores dos planos e pacotes atualizados em tempo real!';
			await loadAll();
		} catch (e) {
			errorMsg = toUserSafeError(e, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function saveEmailConfig() {
		if (!token) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.updateAdminEmailSettings(token, emailDraft, appState.adminKey);
			successMsg = res.smtpConfigured
				? 'Configurações de e-mail e SMTP salvas e prontas para disparo!'
				: 'Templates e e-mail de contato salvos (preencha o SMTP para envio automático).';
			await loadAll();
		} catch (e) {
			errorMsg = toUserSafeError(e, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function sendCampaign(isTest: boolean) {
		if (!token) return;
		if (isTest && !campaignTestEmail.trim()) {
			errorMsg = 'Informe um e-mail de destino para o envio de teste.';
			return;
		}
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.sendAdminEmailCampaign(
				token,
				{
					testEmail: isTest ? campaignTestEmail.trim() : null,
					subject: emailDraft.promoSubject,
					body: emailDraft.promoBody
				},
				appState.adminKey
			);
			successMsg = `${res.message} (Enviados: ${res.sentCount} · Falhas: ${res.failedCount})`;
		} catch (e) {
			errorMsg = toUserSafeError(e, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function createTestVisitor(e: SubmitEvent) {
		e.preventDefault();
		if (!token) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		createdVisitor = null;
		try {
			const res = await api.createAdminTestVisitor(
				token,
				{
					username: visitorUsername.trim(),
					email: visitorEmail.trim(),
					password: visitorPassword.trim() || null,
					planTier: visitorPlan,
					credits: Number(visitorCredits),
					preferredLocale: visitorLocale,
					sendWelcomeEmail: visitorSendWelcome
				},
				appState.adminKey
			);
			createdVisitor = res;
			visitorUsername = '';
			visitorEmail = '';
			visitorPassword = '';
			successMsg = `Visitante "${res.username}" cadastrado com ${res.creditBalance} créditos!`;
			await loadAll();
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}
</script>

<div class="admin-panel">
	<div class="card admin-header">
		<div>
			<h2>⚙️ Configurações do Administrador</h2>
			<p class="muted" style="font-size: 0.85rem;">
				Controle central de IAs, créditos, preços de planos, visitantes de teste, e-mails, APIs vigentes e financeiro do portal.
			</p>
		</div>
		<button type="button" class="btn btn-secondary" disabled={loading} onclick={() => void loadAll()}>
			🔄 {loading ? 'Atualizando...' : 'Atualizar Dados'}
		</button>
	</div>

	<div class="admin-tabs">
		<button type="button" class="btn {activeTab === 'overview' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'overview')}>
			📊 Visão Geral & Financeiro
		</button>
		<button type="button" class="btn {activeTab === 'ai' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'ai')}>
			🤖 IAs do Sistema
		</button>
		<button type="button" class="btn {activeTab === 'pricing' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'pricing')}>
			🪙 Custos & Planos
		</button>
		<button type="button" class="btn {activeTab === 'visitors' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'visitors')}>
			🧪 Cadastrar Visitante Teste
		</button>
		<button type="button" class="btn {activeTab === 'emails' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'emails')}>
			📧 E-mails & Campanhas
		</button>
		<button type="button" class="btn {activeTab === 'apis' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'apis')}>
			🔌 APIs & Custos Reais
		</button>
	</div>

	{#if errorMsg}
		<div class="banner-err">⚠️ {errorMsg}</div>
	{/if}
	{#if successMsg}
		<div class="banner-ok">✅ {successMsg}</div>
	{/if}

	{#if loading && !overviewData}
		<div class="card muted" style="text-align:center; padding: 2rem;">⏳ Carregando painel administrativo...</div>
	{:else if activeTab === 'overview' && overviewData}
		<!-- CONTROLE FINANCEIRO -->
		<section class="card">
			<h3>💰 Controle Financeiro do Portal</h3>
			<div class="kpi-grid">
				<div class="kpi-box">
					<span class="muted">Receita Bruta Est.</span>
					<strong>R$ {Number(overviewData.finance.estGrossRevenueBrl).toFixed(2)}</strong>
				</div>
				<div class="kpi-box">
					<span class="muted">Taxas Stripe Est.</span>
					<strong style="color:#f59e0b;">− R$ {Number(overviewData.finance.estStripeFeesBrl).toFixed(2)}</strong>
				</div>
				<div class="kpi-box">
					<span class="muted">Custo APIs Est.</span>
					<strong style="color:#f97316;">− R$ {Number(overviewData.finance.estApiCostBrl).toFixed(2)}</strong>
				</div>
				<div class="kpi-box">
					<span class="muted">Lucro Líquido Est.</span>
					<strong style="color: {overviewData.finance.estNetProfitBrl >= 0 ? '#10b981' : '#ef4444'};">
						R$ {Number(overviewData.finance.estNetProfitBrl).toFixed(2)}
					</strong>
				</div>
			</div>

			<div class="kpi-grid" style="margin-top: 0.75rem;">
				<div class="kpi-box">
					<span class="muted">Créditos Vendidos</span>
					<strong>🪙 {overviewData.finance.creditsPurchased}</strong>
				</div>
				<div class="kpi-box">
					<span class="muted">Créditos Consumidos</span>
					<strong>🔥 {overviewData.finance.creditsConsumed}</strong>
				</div>
				<div class="kpi-box">
					<span class="muted">Créditos Bônus / Admin</span>
					<strong>🎁 {overviewData.finance.creditsGrantedFreeOrAdmin}</strong>
				</div>
				<div class="kpi-box">
					<span class="muted">Em Circulação (Saldos)</span>
					<strong>🏦 {overviewData.finance.totalCreditsOutstanding}</strong>
				</div>
			</div>

			<div class="stripe-live-bar">
				<strong>💳 Saldo ao vivo na Stripe:</strong>
				<span>{overviewData.finance.stripeLiveBalance}</span>
			</div>
		</section>

		<!-- USUÁRIOS, PLANOS E PAÍSES -->
		<div class="grid-2">
			<section class="card">
				<h3>👥 Usuários por Plano ({overviewData.users.totalUsers} cadastrados · {overviewData.users.activeUsers} ativos)</h3>
				<div class="stat-list">
					{#each overviewData.users.byPlan as p}
						<div class="stat-row">
							<strong>{p.plan}</strong>
							<span>{p.count} usuário(s) · 🪙 {p.totalCredits} cr</span>
						</div>
					{/each}
				</div>
			</section>

			<section class="card">
				<h3>🌍 Usuários por País / Região</h3>
				<div class="stat-list">
					{#each overviewData.users.byCountry as c}
						<div class="stat-row">
							<strong>{c.flag} {c.country} <small class="muted">({c.locale})</small></strong>
							<span>{c.count} usuário(s)</span>
						</div>
					{/each}
				</div>
			</section>
		</div>

		<section class="card">
			<h3>📋 Usuários Recentes</h3>
			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>Usuário</th>
							<th>E-mail</th>
							<th>Plano</th>
							<th>País</th>
							<th>Créditos</th>
							<th>Cadastro</th>
						</tr>
					</thead>
					<tbody>
						{#each overviewData.users.recentUsers as u}
							<tr>
								<td><strong>{u.username}</strong></td>
								<td class="muted">{u.email}</td>
								<td><span class="badge {u.planTier === 'Paid' ? 'badge-paid' : ''}">{u.planTier}</span></td>
								<td>{u.country}</td>
								<td>🪙 {u.creditBalance}</td>
								<td class="mono" style="font-size:0.76rem;">{new Date(u.createdAtUtc).toLocaleDateString('pt-BR')}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{:else if activeTab === 'ai' && settingsData}
		<section class="card">
			<h3>🤖 IAs Utilizadas em Cada Campo do Sistema</h3>
			<p class="muted" style="font-size:0.84rem; margin-bottom: 1rem;">
				Selecione qual motor de Inteligência Artificial cada módulo do MyImgTools deve utilizar.
			</p>
			<div class="ai-config-list">
				{#each settingsData.aiFields as f (f.fieldKey)}
					<div class="ai-config-row">
						<div>
							<strong>{f.label}</strong>
							<div class="muted" style="font-size:0.76rem;">Campo: <code>{f.fieldKey}</code></div>
						</div>
						<select bind:value={aiDraft[f.fieldKey]}>
							{#each f.options as opt}
								<option value={opt.id}>{opt.label} — {opt.pricingHint}</option>
							{/each}
						</select>
					</div>
				{/each}
			</div>
			<div style="margin-top: 1rem; display:flex; justify-content:flex-end;">
				<button type="button" class="btn btn-primary" disabled={saving} onclick={() => void saveAi()}>
					💾 {saving ? 'Salvando...' : 'Salvar IAs do Sistema'}
				</button>
			</div>
		</section>
	{:else if activeTab === 'pricing' && settingsData}
		<section class="card">
			<h3>📁 Limite de Projetos Salvos por Plano</h3>
			<p class="muted" style="font-size:0.84rem; margin-bottom: 0.75rem;">
				Define quantos projetos salvos (Flyers, Thumbnails e Social Mídia) cada plano pode manter simultaneamente. Usuários pagantes que cancelarem mantêm arquivos na biblioteca por 1 ano (365 dias).
			</p>
			<div class="limits-grid">
				<label class="field-box">
					<span>Máximo de projetos (Plano Free)</span>
					<input type="number" min="1" max="500" bind:value={maxProjectsFreeDraft} />
				</label>
				<label class="field-box">
					<span>Máximo de projetos (Plano Pro / Paid)</span>
					<input type="number" min="1" max="5000" bind:value={maxProjectsPaidDraft} />
				</label>
			</div>
			<div style="margin-top: 0.85rem; display:flex; justify-content:flex-end;">
				<button
					type="button"
					class="btn btn-primary"
					disabled={saving}
					onclick={async () => {
						if (!token) return;
						saving = true;
						errorMsg = null;
						successMsg = null;
						try {
							const res = await api.updateAdminProjectLimits(token, maxProjectsFreeDraft, maxProjectsPaidDraft, appState.adminKey);
							appState.maxProjectsFree = res.maxProjectsFree;
							appState.maxProjectsPaid = res.maxProjectsPaid;
							successMsg = `Limites atualizados: Free até ${res.maxProjectsFree} projeto(s) · Pro até ${res.maxProjectsPaid} projeto(s).`;
						} catch (e) {
							errorMsg = toUserSafeError(e, appState.locale);
						} finally {
							saving = false;
						}
					}}
				>
					💾 {saving ? 'Salvando...' : 'Salvar Limite de Projetos'}
				</button>
			</div>
		</section>

		<section class="card">
			<h3>🪙 Custos de Créditos por Atividade</h3>
			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>Atividade</th>
							<th>Modo</th>
							<th>Créditos</th>
						</tr>
					</thead>
					<tbody>
						{#each settingsData.serviceCosts as c (c.operationCode)}
							<tr>
								<td>
									<strong>{c.namePtBr}</strong>
									<div class="muted" style="font-size:0.74rem;"><code>{c.operationCode}</code></div>
								</td>
								<td class="muted" style="font-size:0.8rem;">{c.executionMode}</td>
								<td>
									<input
										type="number"
										min="0"
										max="500"
										class="num-input"
										bind:value={costDraft[c.operationCode]}
									/>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div style="margin-top: 0.85rem; display:flex; justify-content:flex-end;">
				<button type="button" class="btn btn-primary" disabled={saving} onclick={() => void saveCosts()}>
					💾 {saving ? 'Salvando...' : 'Salvar Custos em Créditos'}
				</button>
			</div>
		</section>

		<section class="card">
			<h3>💳 Valores dos Planos & Pacotes (BR / US / LATAM)</h3>
			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>Região</th>
							<th>Plano / Pacote</th>
							<th>Moeda</th>
							<th>Valor</th>
							<th>Créditos</th>
						</tr>
					</thead>
					<tbody>
						{#each planDraft as p}
							<tr>
								<td><span class="badge">{p.region}</span></td>
								<td><strong>{p.name}</strong></td>
								<td class="mono">{p.currency}</td>
								<td>
									<input type="number" step="0.10" min="0.50" class="num-input" bind:value={p.displayAmount} />
								</td>
								<td>
									<input type="number" min="1" max="100000" class="num-input" bind:value={p.creditsGranted} />
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div style="margin-top: 0.85rem; display:flex; justify-content:flex-end;">
				<button type="button" class="btn btn-primary" disabled={saving} onclick={() => void savePlans()}>
					💾 {saving ? 'Salvando...' : 'Salvar Valores dos Planos'}
				</button>
			</div>
		</section>
	{:else if activeTab === 'visitors'}
		<section class="card">
			<h3>🧪 Cadastrar Visitante para Teste com Créditos Personalizados</h3>
			<p class="muted" style="font-size:0.84rem; margin-bottom: 1rem;">
				Crie uma conta de teste definindo o plano e o saldo exato de créditos para clientes ou avaliadores testarem o produto.
			</p>
			<form class="visitor-form" onsubmit={createTestVisitor}>
				<div class="grid-2">
					<div class="field">
						<label for="vis-u">Nome de usuário</label>
						<input id="vis-u" type="text" required minlength="3" bind:value={visitorUsername} />
					</div>
					<div class="field">
						<label for="vis-e">E-mail do visitante</label>
						<input id="vis-e" type="email" required bind:value={visitorEmail} />
					</div>
				</div>

				<div class="grid-3">
					<div class="field">
						<label for="vis-p">Senha (deixe vazio para gerar forte)</label>
						<input id="vis-p" type="text" bind:value={visitorPassword} />
					</div>
					<div class="field">
						<label for="vis-plan">Plano</label>
						<select id="vis-plan" bind:value={visitorPlan}>
							<option value="Paid">Paid (Acesso Completo Pro)</option>
							<option value="Free">Free (Padrão)</option>
						</select>
					</div>
					<div class="field">
						<label for="vis-cr">Créditos iniciais</label>
						<input id="vis-cr" type="number" min="0" max="100000" required bind:value={visitorCredits} />
					</div>
				</div>

				<div class="row-between" style="flex-wrap:wrap; gap:0.75rem; margin-top: 0.5rem;">
					<label style="display:inline-flex; align-items:center; gap:0.4rem; font-size:0.84rem; cursor:pointer;">
						<input type="checkbox" bind:checked={visitorSendWelcome} style="width:auto;" />
						Enviar e-mail de boas-vindas automaticamente
					</label>
					<button type="submit" class="btn btn-primary" disabled={saving}>
						🚀 {saving ? 'Criando...' : 'Cadastrar Visitante Teste'}
					</button>
				</div>
			</form>

			{#if createdVisitor}
				<div class="visitor-created-box">
					<h4>✅ Credenciais do Visitante Criado</h4>
					<p><strong>Usuário:</strong> <code>{createdVisitor.username}</code> · <strong>E-mail:</strong> <code>{createdVisitor.email}</code></p>
					<p><strong>Senha:</strong> <code>{createdVisitor.generatedPassword}</code> · <strong>Plano:</strong> {createdVisitor.planTier} · <strong>Créditos:</strong> 🪙 {createdVisitor.creditBalance}</p>
					{#if createdVisitor.welcomeEmailNote}
						<small class="muted">📧 {createdVisitor.welcomeEmailNote}</small>
					{/if}
				</div>
			{/if}
		</section>
	{:else if activeTab === 'emails' && settingsData}
		<section class="card">
			<h3>📧 E-mail de Contato, Boas-Vindas & Promoções</h3>
			<div class="grid-2">
				<div class="field">
					<label for="em-contact">E-mail de Contato Oficial</label>
					<input id="em-contact" type="email" bind:value={emailDraft.contactEmail} />
				</div>
				<div class="field">
					<label for="em-sender">Nome do Remetente</label>
					<input id="em-sender" type="text" bind:value={emailDraft.senderName} />
				</div>
			</div>

			<div class="email-subbox">
				<label style="display:inline-flex; align-items:center; gap:0.4rem; font-weight:700; margin-bottom:0.5rem; cursor:pointer;">
					<input type="checkbox" bind:checked={emailDraft.autoSendWelcomeEmail} style="width:auto;" />
					🎉 Disparar automaticamente E-mail de Agradecimento ao cadastrar novo usuário
				</label>
				<div class="field">
					<label for="em-wsub">Assunto (Agradecimento Cadastro)</label>
					<input id="em-wsub" type="text" bind:value={emailDraft.welcomeSubject} />
				</div>
				<div class="field">
					<label for="em-wbody">Mensagem (variáveis: <code>{'{{username}}'}</code>, <code>{'{{contactEmail}}'}</code>)</label>
					<textarea id="em-wbody" rows="4" bind:value={emailDraft.welcomeBody}></textarea>
				</div>
			</div>

			<div class="email-subbox">
				<h4 style="margin:0 0 0.5rem;">📣 E-mail de Promoções Futuras / Novas Atualizações</h4>
				<div class="field">
					<label for="em-psub">Assunto da Campanha</label>
					<input id="em-psub" type="text" bind:value={emailDraft.promoSubject} />
				</div>
				<div class="field">
					<label for="em-pbody">Conteúdo da Campanha</label>
					<textarea id="em-pbody" rows="4" bind:value={emailDraft.promoBody}></textarea>
				</div>
				<div class="row-gap" style="flex-wrap:wrap; margin-top: 0.5rem;">
					<input type="email" style="max-width:260px;" placeholder="E-mail para teste..." bind:value={campaignTestEmail} />
					<button type="button" class="btn btn-secondary" disabled={saving} onclick={() => void sendCampaign(true)}>
						✉️ Enviar Teste
					</button>
					<button type="button" class="btn btn-primary" disabled={saving} onclick={() => void sendCampaign(false)}>
						📣 Disparar para Todos os Usuários
					</button>
				</div>
			</div>

			<div class="email-subbox">
				<h4 style="margin:0 0 0.5rem;">🔌 Servidor SMTP ({settingsData.email?.smtpConfigured ? '✅ Configurado' : '⚠️ Pendente'})</h4>
				<div class="grid-3">
					<div class="field">
						<label for="smtp-h">SMTP Host</label>
						<input id="smtp-h" type="text" bind:value={emailDraft.smtpHost} />
					</div>
					<div class="field">
						<label for="smtp-p">Porta</label>
						<input id="smtp-p" type="number" bind:value={emailDraft.smtpPort} />
					</div>
					<div class="field">
						<label for="smtp-u">Usuário SMTP</label>
						<input id="smtp-u" type="text" bind:value={emailDraft.smtpUser} />
					</div>
				</div>
				<div class="grid-2">
					<div class="field">
						<label for="smtp-pass">Senha SMTP {settingsData.email?.hasSmtpPassword ? '(já salva — deixe vazio para manter)' : ''}</label>
						<input id="smtp-pass" type="password" bind:value={emailDraft.smtpPassword} />
					</div>
					<label style="display:inline-flex; align-items:center; gap:0.4rem; align-self:center; cursor:pointer;">
						<input type="checkbox" bind:checked={emailDraft.smtpUseSsl} style="width:auto;" />
						Usar TLS / SSL
					</label>
				</div>
			</div>

			<div style="margin-top: 1rem; display:flex; justify-content:flex-end;">
				<button type="button" class="btn btn-primary" disabled={saving} onclick={() => void saveEmailConfig()}>
					💾 {saving ? 'Salvando...' : 'Salvar Configurações de E-mail'}
				</button>
			</div>
		</section>
	{:else if activeTab === 'apis' && overviewData}
		<section class="card">
			<h3>🔌 APIs Vigentes no Sistema & Valores Cobrados Atuais</h3>
			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>API / Serviço</th>
							<th>Tipo</th>
							<th>Status</th>
							<th>Valor / Tarifa Atual</th>
							<th>Consulta ao Vivo</th>
						</tr>
					</thead>
					<tbody>
						{#each overviewData.apis as a}
							<tr>
								<td><strong>{a.name}</strong></td>
								<td class="muted">{a.category}</td>
								<td>
									<span class="badge {a.configured ? 'badge-ok' : ''}">
										{a.configured ? '✅ Ativa' : '⚠️ Pendente'}
									</span>
								</td>
								<td class="mono" style="font-size:0.78rem;">{a.unitCost}</td>
								<td class="muted" style="font-size:0.8rem;">{a.liveUsage}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
</div>

<style>
	.admin-panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.admin-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
	}
	.admin-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}
	.kpi-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
		gap: 0.75rem;
		margin-top: 0.65rem;
	}
	.kpi-box {
		padding: 0.85rem 1rem;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.kpi-box strong {
		font-size: 1.25rem;
	}
	.stripe-live-bar {
		margin-top: 0.85rem;
		padding: 0.75rem 1rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		font-size: 0.86rem;
	}
	.stat-list {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		margin-top: 0.65rem;
	}
	.stat-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 0.55rem 0.75rem;
		border-radius: 10px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 0.86rem;
	}
	.ai-config-list {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.ai-config-row {
		display: grid;
		grid-template-columns: 1fr minmax(240px, 380px);
		gap: 0.75rem;
		align-items: center;
		padding: 0.75rem;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	@media (max-width: 760px) {
		.ai-config-row {
			grid-template-columns: 1fr;
		}
	}
	.num-input {
		width: 96px;
		padding: 0.35rem 0.5rem;
	}
	.visitor-created-box {
		margin-top: 1rem;
		padding: 0.9rem 1rem;
		border-radius: 12px;
		border: 1px solid #10b981;
		background: rgba(16, 185, 129, 0.1);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.86rem;
	}
	.visitor-created-box h4,
	.visitor-created-box p {
		margin: 0;
	}
	.email-subbox {
		margin-top: 0.9rem;
		padding: 0.9rem 1rem;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	textarea {
		width: 100%;
		padding: 0.55rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--bg);
		color: var(--text);
		font-family: inherit;
		font-size: 0.85rem;
	}
</style>
