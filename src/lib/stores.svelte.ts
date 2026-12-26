import {
	detectAutomaticLocale,
	DICTIONARIES,
	localeToRegion,
	pickLocale,
	type BillingRegion,
	type SupportedLocale
} from './i18n';
import { api, type RegionalBillingCatalog, type UserCreditsSummary, type UserProfile } from './api';

export type ColorScheme = 'dark' | 'light';
export type BrandTheme = 'indigo-cyan' | 'emerald-graphite' | 'violet-coral';

const TOKEN_KEY = 'myimgtools:access_token';
const CACHED_USER_KEY = 'myimgtools:cached_user';
const ADMIN_KEY_STORAGE = 'myimgtools:admin_key';
const GUEST_THEME_KEY = 'myimgtools:theme:guest';
const BRAND_THEME_KEY = 'myimgtools:brand_theme';
const PROJECT_STATE_KEY = 'myimgtools:open_project_edits';

export const PROJECT_EDITS_PER_CREDIT = 8;
export const NORMAL_EDITS_PER_CYCLE = 8;
export const NORMAL_CYCLE_CREDIT_COST = 1;
export const CONVERTER_EDITS_PER_CYCLE = 2;
export const CONVERTER_CYCLE_CREDIT_COST = 1;
export const AI_EDITS_PER_CYCLE = 1;
export const AI_CYCLE_CREDIT_COST = 5;
export const AI_BG_REMOVE_CREDIT_COST = 2;
export const AI_VIDEO_CREDIT_COST = 35;

export function getMultiFilesConverterCreditCost(fileCount: number): number {
	return fileCount > 15 ? 4 : 2;
}

export type ModificationKind = 'normal' | 'ai' | 'converter';

export interface ProjectEditChargeResult {
	kind: ModificationKind;
	charged: boolean;
	creditsCharged: number;
	editCountInCycle: number;
	cycleLimit: number;
	remainingFreeInCycle: number;
	totalEditsInProject: number;
	creditsSpentInProject: number;
	notice: string;
}

function userThemeKey(userId: string) {
	return `myimgtools:theme:user:${userId}`;
}

class AppState {
	locale = $state<SupportedLocale>('pt-BR');
	region = $state<BillingRegion>('BR');
	localeSource = $state<string>('auto');

	colorScheme = $state<ColorScheme>('dark');
	brandTheme = $state<BrandTheme>('indigo-cyan');

	token = $state<string | null>(null);
	adminKey = $state<string>('');
	user = $state<UserProfile | null>(null);
	creditsSummary = $state<UserCreditsSummary | null>(null);
	catalog = $state<RegionalBillingCatalog | null>(null);
	publicHealth = $state<Record<string, unknown> | null>(null);
	galleryAvailable = $state<boolean>(false);

	// Filtro de tentativas até acertar (antes do download):
	// - Troca de formato: 2 tentativas = 1 crédito (ao baixar, desconta 1 crédito e reseta)
	// - Processamento normal (E-commerce, Recorte): 8 alterações = 1 crédito
	// - Elementos/camadas com IA: 4 alterações por camada = 2 créditos
	projectId = $state<string>('proj_default');
	projectEditCount = $state<number>(0); // 0..7 (normais -> 1 cr na 8ª)
	converterEditCount = $state<number>(0); // 0..1 (troca de formato -> cobra na 2ª ou ao baixar)
	converterPendingDownloadCharge = $state<boolean>(false);
	converterPendingCreditCost = $state<number>(CONVERTER_CYCLE_CREDIT_COST);
	projectAiEditCount = $state<number>(0); // 0..3 (IA -> 2 cr na 4ª)
	layerAiEditCounts = $state<Record<string, number>>({});
	projectTotalEdits = $state<number>(0);
	projectCreditsSpent = $state<number>(0);

	// Limites de projetos salvos (configuráveis pelo Admin) e modal de créditos esgotados
	maxProjectsFree = $state<number>(3);
	maxProjectsPaid = $state<number>(30);
	freePlanInitialCredits = $state<number>(10);
	featureAccess = $state<Record<string, 'Free' | 'Paid'>>({});
	outOfCreditsModalOpen = $state<boolean>(false);

	isFeatureAllowed(featureKey: string): boolean {
		if (this.user?.isAdmin || this.user?.planTier === 'Paid') return true;
		const required = this.featureAccess[featureKey];
		return required !== 'Paid';
	}

	get maxProjectsForCurrentUser(): number {
		if (this.user?.isAdmin || this.user?.planTier === 'Paid') return this.maxProjectsPaid;
		return this.maxProjectsFree;
	}

	triggerOutOfCreditsModal() {
		if (!this.user) return;
		this.outOfCreditsModalOpen = true;
	}

	checkCreditsDepleted(balance?: number | null) {
		if (this.user && typeof balance === 'number' && balance <= 0) {
			this.outOfCreditsModalOpen = true;
		}
	}

	// Overlay global de carregamento com fundo desfocado para etapas finais que levam ao download
	globalLoadingActive = $state<boolean>(false);
	globalLoadingLabel = $state<string>('');
	globalLoadingSublabel = $state<string>('');
	globalLoadingProgress = $state<number>(0);
	private globalLoadingTimer: ReturnType<typeof setInterval> | null = null;

	startGlobalLoading(label?: string, sublabel?: string) {
		if (this.globalLoadingTimer) {
			clearInterval(this.globalLoadingTimer);
			this.globalLoadingTimer = null;
		}
		this.globalLoadingActive = true;
		this.globalLoadingLabel =
			label ||
			this.L(
				'Processando seu arquivo...',
				'Processing your file...',
				'Procesando tu archivo...'
			);
		this.globalLoadingSublabel =
			sublabel ||
			this.L(
				'Preparando o resultado final para download. Aguarde alguns instantes.',
				'Preparing your final result for download. Please wait a moment.',
				'Preparando el resultado final para descargar. Espera unos instantes.'
			);
		this.globalLoadingProgress = 6;
		this.globalLoadingTimer = setInterval(() => {
			if (this.globalLoadingProgress < 45) {
				this.globalLoadingProgress = Math.min(45, this.globalLoadingProgress + 3);
			} else if (this.globalLoadingProgress < 78) {
				this.globalLoadingProgress = Math.min(78, this.globalLoadingProgress + 2);
			} else if (this.globalLoadingProgress < 94) {
				this.globalLoadingProgress = Math.min(94, this.globalLoadingProgress + 1);
			}
		}, 750);
	}

	stopGlobalLoading() {
		if (this.globalLoadingTimer) {
			clearInterval(this.globalLoadingTimer);
			this.globalLoadingTimer = null;
		}
		if (!this.globalLoadingActive) return;
		this.globalLoadingProgress = 100;
		setTimeout(() => {
			this.globalLoadingActive = false;
			this.globalLoadingProgress = 0;
		}, 180);
	}

	t = $derived(DICTIONARIES[this.locale]);

	L(pt: string, en: string, es: string): string {
		return pickLocale(this.locale, pt, en, es);
	}

	init() {
		if (typeof window === 'undefined') return;

		// 1. Identificação automática da localidade (en-US / pt-BR / es-419)
		const detected = detectAutomaticLocale();
		this.locale = detected.locale;
		this.region = detected.region;
		this.localeSource = detected.source;

		// 2. Identidade visual (paleta de marca) e tema inicial de visitante
		const savedBrand = localStorage.getItem(BRAND_THEME_KEY) as BrandTheme | null;
		if (savedBrand === 'indigo-cyan' || savedBrand === 'emerald-graphite' || savedBrand === 'violet-coral') {
			this.brandTheme = savedBrand;
		}
		const guestTheme = localStorage.getItem(GUEST_THEME_KEY) as ColorScheme | null;
		this.colorScheme = guestTheme === 'light' ? 'light' : 'dark';
		this.applyDomAttributes();

		// 3. Restaura sessão se houver token salvo (+ cache de perfil para evitar flash do avatar "U")
		this.token = localStorage.getItem(TOKEN_KEY);
		if (this.token) {
			try {
				const rawUser = localStorage.getItem(CACHED_USER_KEY);
				if (rawUser) {
					const parsed = JSON.parse(rawUser) as UserProfile;
					if (parsed?.username) this.user = parsed;
				}
			} catch {
				// ignora cache inválido
			}
		}
		this.adminKey = localStorage.getItem(ADMIN_KEY_STORAGE) || '';
		this.restoreOpenProjectState();

		void this.refreshPublicData();
		if (this.token) {
			void this.refreshUserSession();
		}

		window.addEventListener('myimgtools:session-expired', () => {
			if (this.token) {
				this.logout();
			}
		});
	}

	get isCreditLocaleLocked(): boolean {
		if (!this.user || this.user.isAdmin) return false;
		const locked = this.user.creditRegionLocale;
		if (!locked) return false;
		return locked !== this.locale;
	}

	get effectiveCreditBalance(): number {
		if (this.isCreditLocaleLocked) return 0;
		return this.user?.creditBalance ?? 0;
	}

	get creditLockedLanguageLabel(): string {
		const locked = this.user?.creditRegionLocale;
		if (locked === 'pt-BR') return 'Português (BR)';
		if (locked === 'es-419') return 'Español (LATAM)';
		return 'English (US)';
	}

	getCreditLocaleLockMessage(): string {
		const label = this.creditLockedLanguageLabel;
		return this.L(
			`Seus créditos pagos só podem ser utilizados no idioma em que o serviço foi pago (${label}). Ao mudar de idioma, eles ficam indisponíveis. Volte para ${label} para utilizá-los.`,
			`Your paid credits can only be used in the language where you paid for the service (${label}). When switching languages, they become unavailable. Switch back to ${label} to use them.`,
			`Tus créditos pagos solo pueden utilizarse en el idioma en que pagaste el servicio (${label}). Al cambiar de idioma, dejan de estar disponibles. Vuelve a ${label} para usarlos.`
		);
	}

	applyDomAttributes() {
		if (typeof document === 'undefined') return;
		document.documentElement.setAttribute('data-theme', this.colorScheme);
		document.documentElement.setAttribute('data-brand-theme', this.brandTheme);
		document.documentElement.setAttribute('lang', this.locale);
	}

	async setLocale(newLocale: SupportedLocale, persistToUser = true) {
		this.locale = newLocale;
		this.region = localeToRegion(newLocale);
		this.localeSource = 'manual';
		this.applyDomAttributes();
		await this.loadCatalog();

		if (persistToUser && this.token && this.user) {
			try {
				this.user = await api.updateMyPreferences(this.token, undefined, newLocale);
			} catch {
				// mantém escolha local se offline
			}
		}
	}

	async toggleColorScheme() {
		const next: ColorScheme = this.colorScheme === 'dark' ? 'light' : 'dark';
		await this.setColorScheme(next);
	}

	async setColorScheme(next: ColorScheme) {
		this.colorScheme = next;
		this.applyDomAttributes();

		if (typeof window !== 'undefined') {
			localStorage.setItem(GUEST_THEME_KEY, next);
			if (this.user) {
				localStorage.setItem(userThemeKey(this.user.id), next);
			}
		}

		// Persiste o tema claro/escuro vinculado à conta do usuário no PostgreSQL (MainApi)
		if (this.token && this.user) {
			try {
				this.user = await api.updateMyPreferences(this.token, next, undefined);
			} catch {
				// fallback já salvo em localStorage por userId
			}
		}
	}

	setBrandTheme(theme: BrandTheme) {
		this.brandTheme = theme;
		if (typeof window !== 'undefined') {
			localStorage.setItem(BRAND_THEME_KEY, theme);
		}
		this.applyDomAttributes();
	}

	async refreshPublicData() {
		await Promise.all([this.loadCatalog(), this.loadHealth(), this.loadPortalLimits()]);
	}

	async loadPortalLimits() {
		try {
			const lim = await api.getPortalLimits();
			if (lim?.maxProjectsFree > 0) this.maxProjectsFree = lim.maxProjectsFree;
			if (lim?.maxProjectsPaid > 0) this.maxProjectsPaid = lim.maxProjectsPaid;
			if (typeof lim?.freePlanInitialCredits === 'number' && lim.freePlanInitialCredits >= 0) {
				this.freePlanInitialCredits = lim.freePlanInitialCredits;
			}
			if (lim?.featureAccess) this.featureAccess = lim.featureAccess;
		} catch {
			// mantém valores padrão (3 Free / 30 Paid)
		}
	}

	async loadCatalog() {
		try {
			this.catalog = await api.getBillingCatalog(this.region);
		} catch {
			// ignora se API estiver subindo
		}
	}

	async loadHealth() {
		try {
			this.publicHealth = await api.getPublicHealth();
		} catch {
			this.publicHealth = { status: 'Offline' };
		}
	}

	async setSessionToken(token: string, adminKey?: string) {
		this.token = token;
		if (typeof window !== 'undefined') {
			localStorage.setItem(TOKEN_KEY, token);
			if (adminKey !== undefined) {
				this.adminKey = adminKey;
				localStorage.setItem(ADMIN_KEY_STORAGE, adminKey);
			}
		}
		await this.refreshUserSession();
	}

	async refreshUserSession() {
		if (!this.token) return;
		try {
			const profile = await api.getMe(this.token);
			this.user = profile;
			if (typeof window !== 'undefined') {
				try {
					localStorage.setItem(CACHED_USER_KEY, JSON.stringify(profile));
				} catch {
					// ignora
				}
			}

			// Vincula tema escuro/claro salvo no usuário (PostgreSQL -> fallback localStorage por userId)
			const savedPerUser =
				typeof window !== 'undefined'
					? (localStorage.getItem(userThemeKey(profile.id)) as ColorScheme | null)
					: null;
			const resolvedTheme: ColorScheme =
				profile.preferredTheme === 'light' || profile.preferredTheme === 'dark'
					? profile.preferredTheme
					: savedPerUser || this.colorScheme;

			this.colorScheme = resolvedTheme;
			if (typeof window !== 'undefined') {
				localStorage.setItem(userThemeKey(profile.id), resolvedTheme);
				localStorage.setItem(GUEST_THEME_KEY, resolvedTheme);
			}
			this.applyDomAttributes();

			this.creditsSummary = await api.getMyCredits(this.token);
			void this.refreshGalleryStatus();
		} catch {
			this.logout();
		}
	}

	async refreshGalleryStatus() {
		if (!this.token) {
			this.galleryAvailable = false;
			return;
		}
		try {
			const status = await api.getStockGalleryStatus(this.token);
			this.galleryAvailable = Boolean(status.available);
		} catch {
			this.galleryAvailable = false;
		}
	}

	restoreOpenProjectState() {
		if (typeof sessionStorage === 'undefined') return;
		try {
			const raw = sessionStorage.getItem(PROJECT_STATE_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as {
					projectId?: string;
					projectEditCount?: number;
					converterEditCount?: number;
					converterPendingDownloadCharge?: boolean;
					converterPendingCreditCost?: number;
					projectAiEditCount?: number;
					layerAiEditCounts?: Record<string, number>;
					projectTotalEdits?: number;
					projectCreditsSpent?: number;
				};
				this.projectId = parsed.projectId || this.generateProjectId();
				this.projectEditCount = Math.max(0, Math.min(NORMAL_EDITS_PER_CYCLE - 1, Number(parsed.projectEditCount) || 0));
				this.converterEditCount = Math.max(0, Math.min(CONVERTER_EDITS_PER_CYCLE - 1, Number(parsed.converterEditCount) || 0));
				this.converterPendingDownloadCharge = Boolean(parsed.converterPendingDownloadCharge);
				this.converterPendingCreditCost = Math.max(1, Number(parsed.converterPendingCreditCost) || CONVERTER_CYCLE_CREDIT_COST);
				this.projectAiEditCount = Math.max(0, Math.min(AI_EDITS_PER_CYCLE - 1, Number(parsed.projectAiEditCount) || 0));
				this.layerAiEditCounts = parsed.layerAiEditCounts ?? {};
				this.projectTotalEdits = Math.max(0, Number(parsed.projectTotalEdits) || 0);
				this.projectCreditsSpent = Math.max(0, Number(parsed.projectCreditsSpent) || 0);
				return;
			}
		} catch {
			// ignora storage corrompido
		}
		this.projectId = this.generateProjectId();
		this.persistOpenProjectState();
	}

	private generateProjectId(): string {
		return `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
	}

	private persistOpenProjectState() {
		if (typeof sessionStorage === 'undefined') return;
		try {
			sessionStorage.setItem(
				PROJECT_STATE_KEY,
				JSON.stringify({
					projectId: this.projectId,
					projectEditCount: this.projectEditCount,
					converterEditCount: this.converterEditCount,
					converterPendingDownloadCharge: this.converterPendingDownloadCharge,
					converterPendingCreditCost: this.converterPendingCreditCost,
					projectAiEditCount: this.projectAiEditCount,
					layerAiEditCounts: this.layerAiEditCounts,
					projectTotalEdits: this.projectTotalEdits,
					projectCreditsSpent: this.projectCreditsSpent
				})
			);
		} catch {
			// ignora erro de quota
		}
	}

	startNewProject() {
		this.projectId = this.generateProjectId();
		this.projectEditCount = 0;
		this.converterEditCount = 0;
		this.converterPendingDownloadCharge = false;
		this.converterPendingCreditCost = CONVERTER_CYCLE_CREDIT_COST;
		this.projectAiEditCount = 0;
		this.layerAiEditCounts = {};
		this.projectTotalEdits = 0;
		this.projectCreditsSpent = 0;
		this.persistOpenProjectState();
	}

	/**
	 * Filtro de tentativas até acertar (antes do botão Baixar):
	 * - Troca de formato: até 2 tentativas -> cobra o custo da operação (1, 2 ou 4 créditos) na 2ª ou ao baixar e reseta.
	 * - Elementos que usam IA (por camada): até 4 alterações -> 2 créditos na 4ª.
	 * - Elementos normais de processamento: até 8 alterações -> 1 crédito na 8ª.
	 */
	getServiceCreditCost(operationCode: string, fallbackCost: number): number {
		const found = this.catalog?.serviceCosts?.find(
			(c) => c.operationCode.toLowerCase() === operationCode.toLowerCase()
		);
		if (found && typeof found.creditsCost === 'number' && found.creditsCost >= 0) {
			return found.creditsCost;
		}
		return fallbackCost;
	}

	async chargeDirectOperationCredits(
		operationCode: string,
		fallbackCost: number,
		reason: string
	): Promise<{ creditsCharged: number; balanceAfter: number; notice: string }> {
		const creditCost = this.getServiceCreditCost(operationCode, fallbackCost);
		if (creditCost <= 0 || !this.token) {
			return {
				creditsCharged: 0,
				balanceAfter: this.user?.creditBalance ?? 0,
				notice: this.L('0 créditos gastos.', '0 credits used.', '0 créditos gastados.')
			};
		}

		if (this.isCreditLocaleLocked) {
			throw new Error(this.getCreditLocaleLockMessage());
		}

		if (this.user && this.user.creditBalance < creditCost) {
			this.triggerOutOfCreditsModal();
			throw new Error(
				this.L(
					`Saldo insuficiente (${this.user.creditBalance} créditos). Esta ação requer ${creditCost} créditos.`,
					`Insufficient balance (${this.user.creditBalance} credits). This action requires ${creditCost} credits.`,
					`Saldo insuficiente (${this.user.creditBalance} créditos). Esta acción requiere ${creditCost} créditos.`
				)
			);
		}

		const extRef = `direct:${operationCode}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
		let tx;
		try {
			tx = await api.consumeMyCredits(this.token, creditCost, reason, extRef);
		} catch (err) {
			const msg = err instanceof Error ? err.message.toLowerCase() : '';
			if (msg.includes('insuficien') || msg.includes('crédit') || msg.includes('credit') || msg.includes('402')) {
				this.triggerOutOfCreditsModal();
			}
			throw err;
		}

		if (this.user) {
			this.user = { ...this.user, creditBalance: tx.balanceAfter };
		}
		this.checkCreditsDepleted(tx.balanceAfter);
		if (this.creditsSummary) {
			this.creditsSummary = {
				...this.creditsSummary,
				creditBalance: tx.balanceAfter,
				totalCreditsSpent: (this.creditsSummary.totalCreditsSpent ?? 0) + Math.abs(tx.amount),
				recentTransactions: [tx, ...this.creditsSummary.recentTransactions].slice(0, 50)
			};
		}

		return {
			creditsCharged: creditCost,
			balanceAfter: tx.balanceAfter,
			notice: this.L(
				`-${creditCost} créditos (saldo atual: ${tx.balanceAfter}).`,
				`-${creditCost} credits (balance: ${tx.balanceAfter}).`,
				`-${creditCost} créditos (saldo actual: ${tx.balanceAfter}).`
			)
		};
	}

	async registerProjectModification(
		reason: string,
		kind: ModificationKind = 'normal',
		layerKey?: string,
		customCreditCost?: number
	): Promise<ProjectEditChargeResult> {
		const isAi = kind === 'ai';
		const isConverter = kind === 'converter';
		const cycleLimit = isAi
			? AI_EDITS_PER_CYCLE
			: isConverter
				? CONVERTER_EDITS_PER_CYCLE
				: NORMAL_EDITS_PER_CYCLE;
		const creditCost = isAi
			? Math.max(1, customCreditCost ?? AI_CYCLE_CREDIT_COST)
			: isConverter
				? Math.max(1, customCreditCost ?? CONVERTER_CYCLE_CREDIT_COST)
				: NORMAL_CYCLE_CREDIT_COST;

		const currentCount = isAi
			? layerKey
				? (this.layerAiEditCounts[layerKey] ?? 0)
				: this.projectAiEditCount
			: isConverter
				? this.converterEditCount
				: this.projectEditCount;

		const nextCount = currentCount + 1;
		const nextTotal = this.projectTotalEdits + 1;

		if (nextCount < cycleLimit) {
			if (isAi) {
				if (layerKey) {
					this.layerAiEditCounts = { ...this.layerAiEditCounts, [layerKey]: nextCount };
				}
				this.projectAiEditCount = nextCount;
			} else if (isConverter) {
				this.converterEditCount = nextCount;
				this.converterPendingDownloadCharge = true;
				this.converterPendingCreditCost = creditCost;
			} else {
				this.projectEditCount = nextCount;
			}
			this.projectTotalEdits = nextTotal;
			this.persistOpenProjectState();
			const remaining = cycleLimit - nextCount;
			return {
				kind,
				charged: false,
				creditsCharged: 0,
				editCountInCycle: nextCount,
				cycleLimit,
				remainingFreeInCycle: remaining,
				totalEditsInProject: nextTotal,
				creditsSpentInProject: this.projectCreditsSpent,
				notice: isAi
					? `Tentativa IA ${nextCount}/${cycleLimit} (0 créditos gastos · faltam ${remaining} ajuste(s) para ${creditCost} créditos).`
					: `Tentativa ${nextCount}/${cycleLimit} (0 créditos gastos · faltam ${remaining} ajuste(s) para ${creditCost} crédito(s)).`
			};
		}

		// Atingiu o limite do ciclo (2ª tentativa formato = 1/2/4 cr | 4ª tentativa IA = 2 cr | 8ª tentativa normal = 1 cr) -> debita via MainApi
		if (this.token) {
			if (this.isCreditLocaleLocked) {
				throw new Error(this.getCreditLocaleLockMessage());
			}
			if (this.user && this.user.creditBalance < creditCost) {
				this.triggerOutOfCreditsModal();
				throw new Error(
					this.L(
						'Saldo de créditos insuficiente para concluir esta ação.',
						'Insufficient credit balance to complete this action.',
						'Saldo de créditos insuficiente para completar esta acción.'
					)
				);
			}
			const cycleNumber = this.projectCreditsSpent + 1;
			const safeLayer = layerKey ? `:${layerKey}` : '';
			const extRef = `project:${this.projectId}:${kind}${safeLayer}:cycle:${cycleNumber}:${Date.now()}`;
			let tx;
			try {
				tx = await api.consumeMyCredits(
					this.token,
					creditCost,
					isAi
						? `IA (${cycleLimit} tentativas · ${creditCost} créditos): ${reason}`
						: isConverter
							? `Troca de formato (${cycleLimit} tentativas · ${creditCost} crédito(s)): ${reason}`
							: `Processamento (${cycleLimit} tentativas · ${creditCost} créditos): ${reason}`,
					extRef
				);
			} catch (err) {
				const msg = err instanceof Error ? err.message.toLowerCase() : '';
				if (msg.includes('insuficien') || msg.includes('crédit') || msg.includes('credit') || msg.includes('402')) {
					this.triggerOutOfCreditsModal();
				}
				throw err;
			}

			if (this.user) {
				this.user = { ...this.user, creditBalance: tx.balanceAfter };
			}
			this.checkCreditsDepleted(tx.balanceAfter);
			if (this.creditsSummary) {
				this.creditsSummary = {
					...this.creditsSummary,
					creditBalance: tx.balanceAfter,
					totalCreditsSpent: (this.creditsSummary.totalCreditsSpent ?? 0) + Math.abs(tx.amount),
					recentTransactions: [tx, ...this.creditsSummary.recentTransactions].slice(0, 50)
				};
			}
		}

		if (isAi) {
			if (layerKey) {
				this.layerAiEditCounts = { ...this.layerAiEditCounts, [layerKey]: 0 };
			}
			this.projectAiEditCount = 0;
		} else if (isConverter) {
			this.converterEditCount = 0;
			this.converterPendingDownloadCharge = false;
			this.converterPendingCreditCost = CONVERTER_CYCLE_CREDIT_COST;
		} else {
			this.projectEditCount = 0;
		}
		this.projectTotalEdits = nextTotal;
		this.projectCreditsSpent += creditCost;
		this.persistOpenProjectState();

		return {
			kind,
			charged: true,
			creditsCharged: creditCost,
			editCountInCycle: cycleLimit,
			cycleLimit,
			remainingFreeInCycle: cycleLimit,
			totalEditsInProject: nextTotal,
			creditsSpentInProject: this.projectCreditsSpent,
			notice: `${cycleLimit}ª tentativa concluída! ${creditCost} crédito(s) consumido(s) (saldo atual: ${this.user?.creditBalance ?? '—'} créditos).`
		};
	}

	/**
	 * Ao baixar na aba Troca de Formato: desconta o custo da conversão (1 cr individual/lote formatos,
	 * 2 cr até 15 arquivos, 4 cr de 16 a 30 arquivos) caso ainda não tenha sido cobrado, e reseta as tentativas para 0.
	 */
	async chargeConverterOnDownload(reason: string, customCreditCost?: number): Promise<void> {
		if (!this.converterPendingDownloadCharge && this.converterEditCount === 0) {
			return;
		}
		const cost = Math.max(1, customCreditCost ?? this.converterPendingCreditCost ?? CONVERTER_CYCLE_CREDIT_COST);
		if (this.token) {
			const extRef = `project:${this.projectId}:converter:download:${Date.now()}`;
			const tx = await api.consumeMyCredits(
				this.token,
				cost,
				`Troca de formato (download · ${cost} crédito(s)): ${reason}`,
				extRef
			);
			if (this.user) {
				this.user = { ...this.user, creditBalance: tx.balanceAfter };
			}
			this.checkCreditsDepleted(tx.balanceAfter);
			if (this.creditsSummary) {
				this.creditsSummary = {
					...this.creditsSummary,
					creditBalance: tx.balanceAfter,
					totalCreditsSpent: (this.creditsSummary.totalCreditsSpent ?? 0) + Math.abs(tx.amount),
					recentTransactions: [tx, ...this.creditsSummary.recentTransactions].slice(0, 50)
				};
			}
			this.projectCreditsSpent += cost;
		}
		this.converterEditCount = 0;
		this.converterPendingDownloadCharge = false;
		this.converterPendingCreditCost = CONVERTER_CYCLE_CREDIT_COST;
		this.persistOpenProjectState();
	}

	/**
	 * Cobrança direta de créditos para recursos Premium exclusivos do Plano Pago
	 * (ex.: Voz IA Estúdio = 5 cr, Vídeo Curto IA Cinema = 15 cr).
	 */
	async chargePremiumCredits(amount: number, reason: string, refTag: string): Promise<void> {
		if (!this.token || amount <= 0) return;
		if (this.isCreditLocaleLocked) {
			throw new Error(this.getCreditLocaleLockMessage());
		}
		if (this.user && this.user.creditBalance < amount) {
			this.triggerOutOfCreditsModal();
			throw new Error(
				this.L(
					'Saldo de créditos insuficiente para esta ação.',
					'Insufficient credit balance for this action.',
					'Saldo de créditos insuficiente para esta acción.'
				)
			);
		}
		const extRef = `premium:${this.projectId}:${refTag}:${Date.now()}`;
		let tx;
		try {
			tx = await api.consumeMyCredits(this.token, amount, `${reason} (${amount} créditos)`, extRef);
		} catch (err) {
			const msg = err instanceof Error ? err.message.toLowerCase() : '';
			if (msg.includes('insuficien') || msg.includes('crédit') || msg.includes('credit') || msg.includes('402')) {
				this.triggerOutOfCreditsModal();
			}
			throw err;
		}
		if (this.user) {
			this.user = { ...this.user, creditBalance: tx.balanceAfter };
		}
		this.checkCreditsDepleted(tx.balanceAfter);
		if (this.creditsSummary) {
			this.creditsSummary = {
				...this.creditsSummary,
				creditBalance: tx.balanceAfter,
				totalCreditsSpent: (this.creditsSummary.totalCreditsSpent ?? 0) + Math.abs(tx.amount),
				recentTransactions: [tx, ...this.creditsSummary.recentTransactions].slice(0, 50)
			};
		}
		this.projectCreditsSpent += amount;
		this.persistOpenProjectState();
	}

	logout() {
		this.token = null;
		this.user = null;
		this.creditsSummary = null;
		if (typeof window !== 'undefined') {
			localStorage.removeItem(TOKEN_KEY);
			localStorage.removeItem(CACHED_USER_KEY);
			const guestTheme = localStorage.getItem(GUEST_THEME_KEY) as ColorScheme | null;
			this.colorScheme = guestTheme === 'light' ? 'light' : 'dark';
		}
		this.applyDomAttributes();
	}
}

export const appState = new AppState();
