<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { api, toUserSafeError } from '$lib/api';
	import { appState } from '$lib/stores.svelte';

	let { token }: { token: string | null } = $props();

	type AdminTab = 'overview' | 'ai' | 'pricing' | 'access' | 'ecommerce' | 'promos' | 'visitors' | 'emails' | 'apis';
	let activeTab = $state<AdminTab>('overview');

	let loading = $state(false);
	let saving = $state(false);
	let errorMsg = $state<string | null>(null);
	let successMsg = $state<string | null>(null);

	// Dados carregados da API
	let settingsData = $state<any>(null);
	let overviewData = $state<any>(null);
	let ecommerceData = $state<any>(null);

	// Gestão de E-commerce & Timer do Coletor
	let newEcomName = $state('');
	let newEcomPlatform = $state('Custom');
	let newEcomUrl = $state('');
	let newEcomNotes = $state('');
	let newEcomCreateStarter = $state(true);
	let collectorRunning = $state(false);
	let collectorLastMsg = $state<string | null>(null);
	let nowMs = $state(Date.now());
	let countdownTimer: ReturnType<typeof setInterval> | null = null;

	let countdownText = $derived.by(() => {
		const nextIso = ecommerceData?.collectorStatus?.schedule?.nextRunUtc;
		if (!nextIso) return 'Aguardando agendamento...';
		const targetMs = new Date(nextIso).getTime();
		if (Number.isNaN(targetMs)) return 'Indisponível';
		const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
		if (diffSec <= 0) return 'Executando agora ou iminente...';
		const days = Math.floor(diffSec / 86400);
		const hours = Math.floor((diffSec % 86400) / 3600);
		const mins = Math.floor((diffSec % 3600) / 60);
		const secs = diffSec % 60;
		const pad = (n: number) => String(n).padStart(2, '0');
		return days > 0
			? `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`
			: `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
	});

	// Estados editáveis
	let aiDraft = $state<Record<string, string>>({});
	let costDraft = $state<Record<string, number>>({});
	let featureAccessDraft = $state<Record<string, 'Free' | 'Paid'>>({});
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

	// Listagem & Gestão dos Visitantes de Teste criados pelo Admin
	let testVisitors = $state<any[]>([]);

	// Códigos Promocionais para Influenciadores
	let promoCodes = $state<any[]>([]);
	let newPromoCode = $state('');
	let newPromoInfluencer = $state('');
	let newPromoCredits = $state(50);
	let newPromoMaxUses = $state<string>('');
	let newPromoExpires = $state<string>('');

	async function createPromoCode(e: SubmitEvent) {
		e.preventDefault();
		if (!token || !appState.user?.isAdmin) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const maxUsesNum = newPromoMaxUses.trim() ? Number(newPromoMaxUses) : null;
			const expiresIso = newPromoExpires.trim() ? new Date(newPromoExpires + 'T23:59:59Z').toISOString() : null;
			const res = await api.createAdminPromoCode(token, {
				code: newPromoCode.trim().toUpperCase(),
				influencerName: newPromoInfluencer.trim(),
				creditsAmount: Number(newPromoCredits),
				maxRedemptions: maxUsesNum && maxUsesNum > 0 ? maxUsesNum : null,
				expiresAtUtc: expiresIso
			});
			newPromoCode = '';
			newPromoInfluencer = '';
			newPromoMaxUses = '';
			newPromoExpires = '';
			successMsg = res.message || 'Código promocional criado!';
			promoCodes = await api.listAdminPromoCodes(token);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function togglePromoCode(id: string) {
		if (!token) return;
		saving = true;
		errorMsg = null;
		try {
			await api.toggleAdminPromoCode(token, id);
			promoCodes = await api.listAdminPromoCodes(token);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function deletePromoCode(p: any) {
		if (!token) return;
		if (!confirm(`Remover o código promocional "${p.code}"?`)) return;
		saving = true;
		errorMsg = null;
		try {
			await api.deleteAdminPromoCode(token, p.id);
			successMsg = `Código "${p.code}" removido.`;
			promoCodes = await api.listAdminPromoCodes(token);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}
	let showVisitorsList = $state(false);
	let loadingVisitors = $state(false);
	let editingVisitor = $state<{
		id: string;
		username: string;
		email: string;
		planTier: 'Free' | 'Paid';
		preferredLocale: string;
		isActive: boolean;
		newPassword: string;
	} | null>(null);
	let creditTargetVisitor = $state<{ id: string; username: string; creditBalance: number } | null>(null);
	let addCreditsAmount = $state(50);
	let addCreditsReason = $state('');

	async function loadTestVisitors() {
		if (!token || !appState.user?.isAdmin) return;
		loadingVisitors = true;
		try {
			testVisitors = await api.listAdminTestVisitors(token);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			loadingVisitors = false;
		}
	}

	function startEditVisitor(v: any) {
		creditTargetVisitor = null;
		editingVisitor = {
			id: v.id,
			username: v.username,
			email: v.email,
			planTier: v.planTier === 'Paid' ? 'Paid' : 'Free',
			preferredLocale: v.preferredLocale || 'pt-BR',
			isActive: Boolean(v.isActive),
			newPassword: ''
		};
	}

	async function saveEditVisitor(e: SubmitEvent) {
		e.preventDefault();
		if (!token || !editingVisitor) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.updateAdminTestVisitor(token, editingVisitor.id, {
				username: editingVisitor.username.trim(),
				email: editingVisitor.email.trim(),
				planTier: editingVisitor.planTier,
				preferredLocale: editingVisitor.preferredLocale,
				isActive: editingVisitor.isActive,
				newPassword: editingVisitor.newPassword.trim() || null
			});
			successMsg = res.message || 'Perfil do visitante atualizado!';
			editingVisitor = null;
			await loadTestVisitors();
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function submitAddVisitorCredits(e: SubmitEvent) {
		e.preventDefault();
		if (!token || !creditTargetVisitor) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.addAdminTestVisitorCredits(
				token,
				creditTargetVisitor.id,
				Number(addCreditsAmount),
				addCreditsReason.trim() || null
			);
			successMsg = res.message || 'Créditos adicionados!';
			creditTargetVisitor = null;
			addCreditsAmount = 50;
			addCreditsReason = '';
			await loadTestVisitors();
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function deleteTestVisitorAccount(v: any) {
		if (!token) return;
		const ok = confirm(`Excluir permanentemente a conta de teste "${v.username}" (${v.email})? Esta ação não pode ser desfeita.`);
		if (!ok) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.deleteAdminTestVisitor(token, v.id);
			successMsg = res.message || `Conta "${v.username}" excluída!`;
			if (editingVisitor?.id === v.id) editingVisitor = null;
			if (creditTargetVisitor?.id === v.id) creditTargetVisitor = null;
			await loadTestVisitors();
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function loadAll() {
		if (!token || !appState.user?.isAdmin) return;
		loading = true;
		errorMsg = null;
		try {
			const [s, o, ec, tv, pc] = await Promise.all([
				api.getAdminSettings(token, appState.adminKey),
				api.getAdminOverview(token, appState.adminKey),
				api.getAdminEcommerceManagement(token).catch(() => null),
				api.listAdminTestVisitors(token).catch(() => []),
				api.listAdminPromoCodes(token).catch(() => [])
			]);
			settingsData = s;
			overviewData = o;
			if (ec) ecommerceData = ec;
			if (Array.isArray(tv)) testVisitors = tv;
			if (Array.isArray(pc)) promoCodes = pc;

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

			const nextAccess: Record<string, 'Free' | 'Paid'> = {};
			for (const fa of s.featureAccess ?? []) {
				nextAccess[fa.featureKey] = fa.currentPlan === 'Paid' ? 'Paid' : 'Free';
			}
			featureAccessDraft = nextAccess;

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
		countdownTimer = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
	});

	onDestroy(() => {
		if (countdownTimer) clearInterval(countdownTimer);
	});

	async function addEcommerce(e: SubmitEvent) {
		e.preventDefault();
		if (!token || !appState.user?.isAdmin) return;
		const name = newEcomName.trim();
		if (name.length < 2) {
			errorMsg = 'Informe o nome do novo e-commerce (mínimo 2 caracteres).';
			return;
		}
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.addAdminEcommercePortal(token, {
				name,
				platform: newEcomPlatform,
				referenceUrl: newEcomUrl.trim() || null,
				notes: newEcomNotes.trim() || null,
				createStarterPresets: newEcomCreateStarter
			});
			newEcomName = '';
			newEcomUrl = '';
			newEcomNotes = '';
			successMsg = res.message || `E-commerce "${name}" adicionado com sucesso!`;
			ecommerceData = await api.getAdminEcommerceManagement(token);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function removeEcommerce(portalName: string, portalId?: string | null) {
		if (!token || !appState.user?.isAdmin) return;
		const ok = confirm(`Remover o e-commerce "${portalName}" e todos os seus formatos da aba E-commerce?`);
		if (!ok) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.removeAdminEcommercePortal(token, portalName, portalId);
			successMsg = res.message || `E-commerce "${portalName}" removido.`;
			ecommerceData = await api.getAdminEcommerceManagement(token);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}

	async function runEcommerceCollectorNow(portalId?: string | null, portalName?: string) {
		if (!token || !appState.user?.isAdmin) return;
		collectorRunning = true;
		errorMsg = null;
		successMsg = null;
		collectorLastMsg = null;
		try {
			const res = await api.runAdminEcommerceCollector(token, portalId || null);
			const rep = res?.report;
			const summary = rep
				? `Portais analisados: ${rep.portalsAnalyzed ?? 0} · Formatos descobertos: ${rep.totalPresetsDiscovered ?? 0} · Novos publicados: ${rep.newProposalsCreated ?? 0}`
				: (res?.message || 'Coleta executada com sucesso!');
			collectorLastMsg = portalName ? `[${portalName}] ${summary}` : summary;
			successMsg = `Coleta de e-commerces concluída! ${summary}`;
			ecommerceData = await api.getAdminEcommerceManagement(token);
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			collectorRunning = false;
		}
	}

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

	let groupedFeatureAccess = $derived.by(() => {
		const groups: Array<{
			tabKey: string;
			tabName: string;
			tabIcon: string;
			items: Array<{ featureKey: string; label: string; description: string; currentPlan: string }>;
		}> = [];
		const map = new Map<string, (typeof groups)[number]>();
		for (const item of settingsData?.featureAccess ?? []) {
			let g = map.get(item.tabKey);
			if (!g) {
				g = { tabKey: item.tabKey, tabName: item.tabName, tabIcon: item.tabIcon, items: [] };
				map.set(item.tabKey, g);
				groups.push(g);
			}
			g.items.push(item);
		}
		return groups;
	});

	async function saveFeatureAccess() {
		if (!token || !appState.user?.isAdmin) return;
		saving = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await api.updateAdminFeatureAccess(token, featureAccessDraft);
			appState.featureAccess = res.featureAccess;
			successMsg = res.message || 'Permissões Free / Pro atualizadas com sucesso!';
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
			showVisitorsList = true;
			successMsg = `Visitante "${res.username}" cadastrado com ${res.creditBalance} créditos!`;
			await loadAll();
		} catch (err) {
			errorMsg = toUserSafeError(err, appState.locale);
		} finally {
			saving = false;
		}
	}
</script>

{#if !appState.user?.isAdmin}
	<div class="card">
		<h3>🔒 Acesso Restrito</h3>
		<p class="muted">Esta área de Configurações é exclusiva para administradores autorizados.</p>
	</div>
{:else}
<div class="admin-panel">
	<div class="card admin-header">
		<div>
			<h2>⚙️ Configurações do Administrador</h2>
			<p class="muted" style="font-size: 0.85rem;">
				Controle central de IAs, créditos, preços de planos, e-commerces, visitantes de teste, e-mails, APIs vigentes e financeiro do portal.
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
		<button type="button" class="btn {activeTab === 'access' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'access')}>
			🔐 Acesso Free / Pro
		</button>
		<button type="button" class="btn {activeTab === 'ecommerce' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'ecommerce')}>
			🛒 E-commerce & Coletor
		</button>
		<button type="button" class="btn {activeTab === 'promos' ? 'btn-primary' : 'btn-secondary'}" onclick={() => (activeTab = 'promos')}>
			🎁 Códigos Promocionais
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
	{:else if activeTab === 'promos'}
		<section class="card">
			<h3>🎁 Criar Código Promocional para Influenciadores</h3>
			<p class="muted" style="font-size:0.84rem; margin-bottom:0.85rem;">
				Cada código só pode ser resgatado <strong>1 vez por conta, 1 vez por IP público e 1 vez por IP local</strong>, exclusivamente por usuários que ainda não compraram créditos nem contrataram plano.
			</p>
			<form onsubmit={createPromoCode}>
				<div class="grid-3">
					<div class="field">
						<label for="pr-code">Código (ex: JOAO100) *</label>
						<input id="pr-code" type="text" required minlength="3" maxlength="40" placeholder="INFLUENCER50" bind:value={newPromoCode} />
					</div>
					<div class="field">
						<label for="pr-inf">Nome do Influenciador / Campanha *</label>
						<input id="pr-inf" type="text" required placeholder="Ex: Canal E-commerce Pro" bind:value={newPromoInfluencer} />
					</div>
					<div class="field">
						<label for="pr-cr">Créditos Promocionais *</label>
						<input id="pr-cr" type="number" min="1" max="50000" required bind:value={newPromoCredits} />
					</div>
				</div>
				<div class="grid-2" style="margin-top:0.6rem;">
					<div class="field">
						<label for="pr-max">Limite total de resgates (opcional — vazio = ilimitado)</label>
						<input id="pr-max" type="number" min="1" placeholder="Ex: 200" bind:value={newPromoMaxUses} />
					</div>
					<div class="field">
						<label for="pr-exp">Data de expiração (opcional)</label>
						<input id="pr-exp" type="date" bind:value={newPromoExpires} />
					</div>
				</div>
				<div style="margin-top:0.85rem; display:flex; justify-content:flex-end;">
					<button type="submit" class="btn btn-primary" disabled={saving}>
						🎁 {saving ? 'Criando...' : 'Criar Código Promocional'}
					</button>
				</div>
			</form>
		</section>

		<section class="card">
			<h3>📋 Códigos Promocionais Cadastrados ({promoCodes.length})</h3>
			{#if promoCodes.length === 0}
				<p class="muted">Nenhum código promocional cadastrado ainda.</p>
			{:else}
				<div class="table-wrap">
					<table>
						<thead>
							<tr>
								<th>Código</th>
								<th>Influenciador</th>
								<th>Créditos</th>
								<th>Resgates</th>
								<th>Status</th>
								<th style="text-align:right;">Ações</th>
							</tr>
						</thead>
						<tbody>
							{#each promoCodes as p (p.id)}
								<tr>
									<td>
										<strong class="mono">{p.code}</strong>
										<div class="muted" style="font-size:0.72rem;">?promo={p.code}</div>
									</td>
									<td>{p.influencerName}</td>
									<td><strong>🎁 +{p.creditsAmount}</strong></td>
									<td class="mono">{p.timesRedeemed}{p.maxRedemptions ? ` / ${p.maxRedemptions}` : ''}</td>
									<td>
										<span class="badge {p.isActive ? 'badge-ok' : ''}">
											{p.isActive ? '✅ Ativo' : '⏸️ Pausado'}
										</span>
									</td>
									<td style="text-align:right; white-space:nowrap;">
										<button
											type="button"
											class="btn btn-secondary btn-sm"
											onclick={() => {
												navigator.clipboard?.writeText(`https://myimgtools.net/ptbr/inicio?promo=${p.code}`);
												successMsg = `Link copiado: https://myimgtools.net/ptbr/inicio?promo=${p.code}`;
											}}
										>
											🔗 Link
										</button>
										<button
											type="button"
											class="btn btn-secondary btn-sm"
											disabled={saving}
											onclick={() => void togglePromoCode(p.id)}
										>
											{p.isActive ? '⏸️ Pausar' : '▶️ Ativar'}
										</button>
										<button
											type="button"
											class="btn btn-danger-outline btn-sm"
											disabled={saving}
											onclick={() => void deletePromoCode(p)}
										>
											🗑️ Remover
										</button>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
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

		<section class="card">
			<div class="ecom-collector-header">
				<div>
					<h3>📋 Visitantes de Teste Criados ({testVisitors.length})</h3>
					<p class="muted" style="font-size:0.84rem; margin:0.2rem 0 0;">
						Liste e gerencie as contas criadas por você: edite perfil, adicione créditos ou exclua a conta.
					</p>
				</div>
				<button
					type="button"
					class="btn {showVisitorsList ? 'btn-secondary' : 'btn-primary'}"
					disabled={loadingVisitors}
					onclick={async () => {
						showVisitorsList = !showVisitorsList;
						if (showVisitorsList) await loadTestVisitors();
					}}
				>
					{loadingVisitors
						? '⏳ Carregando...'
						: showVisitorsList
							? '🔼 Ocultar Lista'
							: `📋 Listar (${testVisitors.length})`}
				</button>
			</div>

			{#if showVisitorsList}
				{#if editingVisitor}
					<form class="email-subbox" style="margin-top:0.9rem;" onsubmit={saveEditVisitor}>
						<h4 style="margin:0 0 0.45rem;">✏️ Editar Perfil — {editingVisitor.username}</h4>
						<div class="grid-2">
							<div class="field">
								<label for="ed-vis-u">Nome de usuário</label>
								<input id="ed-vis-u" type="text" required minlength="3" bind:value={editingVisitor.username} />
							</div>
							<div class="field">
								<label for="ed-vis-e">E-mail</label>
								<input id="ed-vis-e" type="email" required bind:value={editingVisitor.email} />
							</div>
						</div>
						<div class="grid-3">
							<div class="field">
								<label for="ed-vis-plan">Plano</label>
								<select id="ed-vis-plan" bind:value={editingVisitor.planTier}>
									<option value="Paid">Paid (Pro)</option>
									<option value="Free">Free</option>
								</select>
							</div>
							<div class="field">
								<label for="ed-vis-loc">Idioma</label>
								<select id="ed-vis-loc" bind:value={editingVisitor.preferredLocale}>
									<option value="pt-BR">Português (BR)</option>
									<option value="en-US">English (US)</option>
									<option value="es-419">Español (LatAm)</option>
								</select>
							</div>
							<div class="field">
								<label for="ed-vis-pass">Nova senha (opcional)</label>
								<input id="ed-vis-pass" type="text" minlength="6" placeholder="Deixe vazio para manter" bind:value={editingVisitor.newPassword} />
							</div>
						</div>
						<div class="row-between" style="flex-wrap:wrap; gap:0.6rem; margin-top:0.4rem;">
							<label style="display:inline-flex; align-items:center; gap:0.4rem; font-size:0.84rem; cursor:pointer;">
								<input type="checkbox" bind:checked={editingVisitor.isActive} style="width:auto;" />
								Conta ativa
							</label>
							<div style="display:flex; gap:0.45rem;">
								<button type="button" class="btn btn-secondary" onclick={() => (editingVisitor = null)}>Cancelar</button>
								<button type="submit" class="btn btn-primary" disabled={saving}>
									💾 {saving ? 'Salvando...' : 'Salvar Alterações'}
								</button>
							</div>
						</div>
					</form>
				{/if}

				{#if creditTargetVisitor}
					<form class="email-subbox" style="margin-top:0.9rem;" onsubmit={submitAddVisitorCredits}>
						<h4 style="margin:0 0 0.45rem;">
							🪙 Adicionar Créditos — {creditTargetVisitor.username} (Saldo atual: {creditTargetVisitor.creditBalance})
						</h4>
						<div class="grid-2">
							<div class="field">
								<label for="add-cr-amt">Quantidade de créditos *</label>
								<input id="add-cr-amt" type="number" min="1" max="100000" required bind:value={addCreditsAmount} />
							</div>
							<div class="field">
								<label for="add-cr-reason">Motivo / Observação (opcional)</label>
								<input id="add-cr-reason" type="text" placeholder="Ex: Bônus extra para testes" bind:value={addCreditsReason} />
							</div>
						</div>
						<div style="display:flex; justify-content:flex-end; gap:0.45rem; margin-top:0.4rem;">
							<button type="button" class="btn btn-secondary" onclick={() => (creditTargetVisitor = null)}>Cancelar</button>
							<button type="submit" class="btn btn-primary" disabled={saving}>
								➕ {saving ? 'Adicionando...' : 'Adicionar Créditos'}
							</button>
						</div>
					</form>
				{/if}

				{#if testVisitors.length === 0}
					<p class="muted" style="margin-top:0.85rem;">Nenhum visitante de teste cadastrado ainda.</p>
				{:else}
					<div class="table-wrap" style="margin-top:0.85rem;">
						<table>
							<thead>
								<tr>
									<th>Usuário / E-mail</th>
									<th>Plano</th>
									<th>Saldo</th>
									<th>Status</th>
									<th style="text-align:right;">Ações</th>
								</tr>
							</thead>
							<tbody>
								{#each testVisitors as v (v.id)}
									<tr>
										<td>
											<strong>{v.username}</strong>
											<div class="muted" style="font-size:0.76rem;">{v.email}</div>
										</td>
										<td>
											<span class="badge {v.planTier === 'Paid' ? 'badge-ok' : ''}">{v.planTier}</span>
										</td>
										<td><strong>🪙 {v.creditBalance}</strong></td>
										<td>
											<span class="badge {v.isActive ? 'badge-ok' : ''}">
												{v.isActive ? 'Ativa' : 'Inativa'}
											</span>
										</td>
										<td style="text-align:right; white-space:nowrap;">
											<button
												type="button"
												class="btn btn-secondary btn-sm"
												disabled={saving}
												onclick={() => startEditVisitor(v)}
											>
												✏️ Editar
											</button>
											<button
												type="button"
												class="btn btn-secondary btn-sm"
												disabled={saving}
												onclick={() => {
													editingVisitor = null;
													creditTargetVisitor = { id: v.id, username: v.username, creditBalance: v.creditBalance };
													addCreditsAmount = 50;
													addCreditsReason = '';
												}}
											>
												🪙 +Créditos
											</button>
											<button
												type="button"
												class="btn btn-danger-outline btn-sm"
												disabled={saving}
												onclick={() => void deleteTestVisitorAccount(v)}
											>
												🗑️ Deletar
											</button>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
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
	{:else if activeTab === 'access' && settingsData}
		<section class="card">
			<div class="ecom-collector-header">
				<div>
					<h3>🔐 Controle de Acesso por Ação (Free vs. Pro)</h3>
					<p class="muted" style="font-size:0.84rem; margin:0.2rem 0 0;">
						Defina individualmente quais ações de cada aba do SaaS ficam liberadas no plano <strong>Free</strong> ou exclusivas para assinantes <strong>Pro (Paid)</strong>.
					</p>
				</div>
				<button type="button" class="btn btn-primary" disabled={saving} onclick={() => void saveFeatureAccess()}>
					💾 {saving ? 'Salvando...' : 'Salvar Permissões Free / Pro'}
				</button>
			</div>
		</section>

		<div class="access-groups-grid">
			{#each groupedFeatureAccess as grp (grp.tabKey)}
				<section class="card access-group-card">
					<h4 class="access-group-title">{grp.tabIcon} {grp.tabName}</h4>
					<div class="access-item-list">
						{#each grp.items as item (item.featureKey)}
							{@const planVal = featureAccessDraft[item.featureKey] ?? 'Free'}
							<div class="access-item-row">
								<div class="access-item-info">
									<strong>{item.label}</strong>
									<span class="muted" style="font-size:0.78rem;">{item.description}</span>
								</div>
								<div class="plan-toggle-group" role="group" aria-label={item.label}>
									<button
										type="button"
										class="plan-toggle-btn {planVal === 'Free' ? 'is-free-active' : ''}"
										onclick={() => (featureAccessDraft[item.featureKey] = 'Free')}
									>
										Free
									</button>
									<button
										type="button"
										class="plan-toggle-btn {planVal === 'Paid' ? 'is-pro-active' : ''}"
										onclick={() => (featureAccessDraft[item.featureKey] = 'Paid')}
									>
										Pro
									</button>
								</div>
							</div>
						{/each}
					</div>
				</section>
			{/each}
		</div>

		<div style="display:flex; justify-content:flex-end;">
			<button type="button" class="btn btn-primary" disabled={saving} onclick={() => void saveFeatureAccess()}>
				💾 {saving ? 'Salvando...' : 'Salvar Permissões Free / Pro'}
			</button>
		</div>
	{:else if activeTab === 'ecommerce'}
		<section class="card">
			<div class="ecom-collector-header">
				<div>
					<h3>⏱️ Timer da API de Coleta Automática (PresetsCatalogApi)</h3>
					<p class="muted" style="font-size:0.84rem; margin:0.2rem 0 0;">
						Monitora automaticamente as especificações de imagens dos marketplaces cadastrados e atualiza a aba E-commerce.
					</p>
				</div>
				<button
					type="button"
					class="btn btn-primary"
					disabled={collectorRunning || saving}
					onclick={() => void runEcommerceCollectorNow()}
				>
					{collectorRunning ? '⏳ Executando coleta...' : '⚡ Executar Coleta Agora'}
				</button>
			</div>

			{#if ecommerceData?.collectorWarning}
				<div class="banner-err" style="margin-top:0.75rem;">⚠️ {ecommerceData.collectorWarning}</div>
			{/if}

			<div class="kpi-grid" style="margin-top:0.85rem;">
				<div class="kpi-box">
					<span class="muted">Próxima Execução Automática</span>
					<strong class="mono" style="color:var(--brand-primary);">{countdownText}</strong>
					{#if ecommerceData?.collectorStatus?.schedule?.nextRunUtc}
						<span class="muted" style="font-size:0.74rem;">
							{new Date(ecommerceData.collectorStatus.schedule.nextRunUtc).toLocaleString()}
						</span>
					{/if}
				</div>
				<div class="kpi-box">
					<span class="muted">Intervalo Agendado</span>
					<strong>
						{ecommerceData?.collectorStatus?.schedule?.enabled
							? `A cada ${ecommerceData.collectorStatus.schedule.intervalDays ?? 30} dia(s)`
							: 'Desabilitado'}
					</strong>
					<span class="muted" style="font-size:0.74rem;">
						Status API: {ecommerceData?.collectorReachable ? '🟢 Online' : '🔴 Indisponível'}
					</span>
				</div>
				<div class="kpi-box">
					<span class="muted">Última Execução</span>
					<strong style="font-size:0.95rem;">
						{ecommerceData?.collectorStatus?.schedule?.lastRunUtc
							? new Date(ecommerceData.collectorStatus.schedule.lastRunUtc).toLocaleString()
							: (ecommerceData?.collectorStatus?.lastReport?.executedAtUtc
								? new Date(ecommerceData.collectorStatus.lastReport.executedAtUtc).toLocaleString()
								: 'Ainda não executada neste ciclo')}
					</strong>
					<span class="muted" style="font-size:0.74rem;">
						Motor IA: {ecommerceData?.collectorStatus?.model || 'Gemini'}
					</span>
				</div>
				<div class="kpi-box">
					<span class="muted">Total de Formatos Ativos</span>
					<strong>{ecommerceData?.totalPresetsInDb ?? 0}</strong>
					<span class="muted" style="font-size:0.74rem;">
						{(ecommerceData?.ecommerces ?? []).length} e-commerce(s) cadastrado(s)
					</span>
				</div>
			</div>

			{#if collectorLastMsg}
				<div class="stripe-live-bar">
					<strong>✅ Resultado da última coleta manual:</strong>
					<span>{collectorLastMsg}</span>
				</div>
			{/if}
		</section>

		<section class="card">
			<h3>➕ Adicionar Novo E-commerce</h3>
			<p class="muted" style="font-size:0.84rem; margin-bottom:0.85rem;">
				Adicione novos marketplaces (ex.: Shein Brasil, TikTok Shop, AliExpress, Leroy Merlin). Todos herdam automaticamente as regras de 3 variações para Banners e Capas Verticais.
			</p>
			<form onsubmit={addEcommerce}>
				<div class="grid-2">
					<div class="field">
						<label for="ecom-name">Nome do E-commerce *</label>
						<input id="ecom-name" bind:value={newEcomName} required placeholder="Ex: TikTok Shop, Shein Brasil..." />
					</div>
					<div class="field">
						<label for="ecom-platform">Categoria / Plataforma Base</label>
						<select id="ecom-platform" bind:value={newEcomPlatform}>
							{#each (ecommerceData?.availablePlatforms ?? ['Custom', 'MercadoLivre', 'Shopee', 'Amazon', 'Magalu', 'Shopify', 'WooCommerce']) as plat}
								<option value={plat}>{plat}</option>
							{/each}
						</select>
					</div>
				</div>
				<div class="grid-2" style="margin-top:0.6rem;">
					<div class="field">
						<label for="ecom-url">URL de Referência / Documentação (opcional)</label>
						<input id="ecom-url" type="url" bind:value={newEcomUrl} placeholder="https://seller.tiktok.com" />
					</div>
					<div class="field">
						<label for="ecom-notes">Observações para a IA Coletora (opcional)</label>
						<input id="ecom-notes" bind:value={newEcomNotes} placeholder="Foto principal 1:1, banner da loja, capa vertical..." />
					</div>
				</div>
				<label style="display:inline-flex; align-items:center; gap:0.45rem; margin-top:0.75rem; cursor:pointer; font-size:0.86rem;">
					<input type="checkbox" bind:checked={newEcomCreateStarter} style="width:auto;" />
					Criar formatos iniciais automaticamente (Foto 1:1, Galeria, Banner 3 variações e Capa Vertical 3 variações)
				</label>
				<div style="margin-top:0.9rem; display:flex; justify-content:flex-end;">
					<button type="submit" class="btn btn-primary" disabled={saving || collectorRunning}>
						➕ {saving ? 'Adicionando...' : 'Adicionar E-commerce'}
					</button>
				</div>
			</form>
		</section>

		<section class="card">
			<h3>🏪 E-commerces Ativos na Plataforma ({(ecommerceData?.ecommerces ?? []).length})</h3>
			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>E-commerce</th>
							<th>Plataforma</th>
							<th>Formatos no Banco</th>
							<th>Coletor IA</th>
							<th style="text-align:right;">Ações</th>
						</tr>
					</thead>
					<tbody>
						{#each (ecommerceData?.ecommerces ?? []) as ec}
							<tr>
								<td>
									<strong>{ec.portalName}</strong>
									{#if ec.referenceUrl}
										<div class="muted" style="font-size:0.74rem;">{ec.referenceUrl}</div>
									{/if}
								</td>
								<td class="muted">{ec.platform}</td>
								<td>
									<span class="badge {ec.presetsCount > 0 ? 'badge-ok' : ''}">
										{ec.presetsCount} formato(s)
									</span>
								</td>
								<td>
									<span class="badge {ec.inCollector ? 'badge-ok' : ''}">
										{ec.inCollector ? '✅ No Coletor' : '📦 Apenas Banco'}
									</span>
								</td>
								<td style="text-align:right; white-space:nowrap;">
									{#if ec.portalId}
										<button
											type="button"
											class="btn btn-secondary btn-sm"
											disabled={collectorRunning || saving}
											onclick={() => void runEcommerceCollectorNow(ec.portalId, ec.portalName)}
											title="Executar coleta de IA apenas para este e-commerce"
										>
											🔄 Coletar
										</button>
									{/if}
									<button
										type="button"
										class="btn btn-danger-outline btn-sm"
										disabled={saving || collectorRunning}
										onclick={() => void removeEcommerce(ec.portalName, ec.portalId)}
										title="Remover e-commerce e seus formatos"
									>
										🗑️ Remover
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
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
{/if}

<style>
	.ecom-collector-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
	}
	.btn-sm {
		padding: 0.35rem 0.65rem;
		font-size: 0.78rem;
		margin-left: 0.3rem;
	}
	.btn-danger-outline {
		background: transparent;
		border: 1px solid rgba(239, 68, 68, 0.55);
		color: #ef4444;
	}
	.btn-danger-outline:hover:not(:disabled) {
		background: rgba(239, 68, 68, 0.14);
	}
	.access-groups-grid {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.access-group-card {
		padding: 1rem 1.15rem;
	}
	.access-group-title {
		margin: 0 0 0.75rem 0;
		font-size: 1rem;
		padding-bottom: 0.45rem;
		border-bottom: 1px solid var(--border);
	}
	.access-item-list {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	.access-item-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.85rem;
		padding: 0.6rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	.access-item-info {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
	}
	.plan-toggle-group {
		display: inline-flex;
		border-radius: 9px;
		border: 1px solid var(--border);
		overflow: hidden;
		flex-shrink: 0;
		background: var(--bg);
	}
	.plan-toggle-btn {
		border: none;
		background: transparent;
		color: var(--text-muted);
		padding: 0.36rem 0.8rem;
		font-size: 0.78rem;
		font-weight: 700;
		cursor: pointer;
		transition: background 0.15s ease, color 0.15s ease;
	}
	.plan-toggle-btn.is-free-active {
		background: #10b981;
		color: #ffffff;
	}
	.plan-toggle-btn.is-pro-active {
		background: var(--brand-primary);
		color: #ffffff;
	}
	@media (max-width: 680px) {
		.access-item-row {
			flex-direction: column;
			align-items: flex-start;
		}
	}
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
