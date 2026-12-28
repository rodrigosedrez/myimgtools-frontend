import type { BillingRegion, SupportedLocale } from './i18n';

export interface MergeAccountSummary {
	id: string;
	username: string;
	email: string;
	planTier: string;
	creditBalance: number;
	googleEmail?: string | null;
	facebookEmail?: string | null;
	hasRecurringSubscription: boolean;
}

export interface SocialLinkOrMergeResponse {
	merged?: boolean;
	requiresMergeChoice?: boolean;
	mergeToken?: string | null;
	message: string;
	provider?: string;
	linkedEmail?: string;
	primaryAccountId?: string;
	primaryUsername?: string;
	primaryEmail?: string;
	primaryPlanTier?: string;
	newCreditBalance?: number;
	creditsTransferred?: number;
	libraryItemsTransferred?: number;
	closedAccountEmail?: string;
	switchedSession?: boolean;
	access_token?: string | null;
	googleConnected?: boolean;
	googleEmail?: string | null;
	facebookConnected?: boolean;
	facebookEmail?: string | null;
	currentAccount?: MergeAccountSummary | null;
	otherAccount?: MergeAccountSummary | null;
}

export interface UserProfile {
	id: string;
	username: string;
	email: string;
	role: string;
	planTier: 'Free' | 'Paid';
	queuePriority: number;
	creditBalance: number;
	preferredTheme: 'dark' | 'light';
	preferredLocale: SupportedLocale;
	isAdmin: boolean;
	hasAdminKey: boolean;
	allowedScopes: string[];
	isActive: boolean;
	createdAtUtc: string;
	googleConnected?: boolean;
	googleEmail?: string | null;
	facebookConnected?: boolean;
	facebookEmail?: string | null;
	creditRegionLocale?: string | null;
	planExpiresAtUtc?: string | null;
}

export interface CreditTransaction {
	id: string;
	type: string;
	amount: number;
	balanceAfter: number;
	reason: string;
	externalReference?: string | null;
	createdAtUtc: string;
}

export interface UserCreditsSummary {
	userId: string;
	username: string;
	planTier: 'Free' | 'Paid';
	queuePriority: number;
	creditBalance: number;
	recentTransactions: CreditTransaction[];
	totalCreditsSpent?: number;
	totalCreditsReceived?: number;
}

export interface BillingOffer {
	code: string;
	offerType: 'Subscription' | 'CreditPack';
	region: BillingRegion;
	locale: string;
	name: string;
	description: string;
	currency: string;
	unitAmountCents: number;
	displayAmount: number;
	formattedPrice: string;
	billingInterval?: string | null;
	creditsGranted: number;
	grantsPlanTier?: string | null;
	queuePriority?: number | null;
	supportedPaymentMethods: string[];
}

export interface ServiceCreditCost {
	operationCode: string;
	microservice: string;
	endpoint: string;
	namePtBr: string;
	nameEnUs: string;
	nameEs419: string;
	creditsCost: number;
	executionMode: string;
	notes: string;
}

export interface RegionalBillingCatalog {
	region: BillingRegion;
	locale: string;
	currency: string;
	provider: string;
	stripeConfigured: boolean;
	offers: BillingOffer[];
	serviceCosts: ServiceCreditCost[];
}

export interface FlyerLayerPlan {
	originalPrompt: string;
	requestedProvider: string;
	plannerUsed: string;
	imageEngineUsed: string;
	category: string;
	canvasWidth: number;
	canvasHeight: number;
	background: {
		prompt: string;
		category: string;
		primaryColorHex: string;
		secondaryColorHex: string;
		storageKey: string;
		downloadUrl: string;
		width: number;
		height: number;
		blobUrl?: string;
	};
	shapes: Array<{
		id: string;
		shapeType: 'ribbon' | 'badge' | 'card' | 'circle' | string;
		label: string;
		fillColorHex: string;
		strokeColorHex: string;
		xPercent: number;
		yPercent: number;
		scalePercent: number;
		rotation: number;
		opacity: number;
	}>;
	images: Array<{
		id: string;
		label: string;
		prompt: string;
		xPercent: number;
		yPercent: number;
		scalePercent: number;
		removeBackgroundRecommended: boolean;
	}>;
	texts: Array<{
		id: string;
		role: string;
		text: string;
		fontFamily: string;
		fontSize: number;
		fontWeight: number;
		colorHex: string;
		backgroundColorHex: string;
		strokeColorHex: string;
		xPercent: number;
		yPercent: number;
		uppercase: boolean;
		letterSpacing: number;
		textAlign: 'left' | 'center' | 'right' | string;
	}>;
	elapsedMs: number;
	note: string;
}

export interface ThumbnailLayerPlan {
	originalPrompt: string;
	engineUsed: string;
	canvasWidth: number;
	canvasHeight: number;
	background: {
		prompt: string;
		themeMood: string;
		primaryColorHex: string;
		secondaryColorHex: string;
		storageKey: string;
		downloadUrl: string;
		width: number;
		height: number;
		blobUrl?: string;
	};
	subjects: Array<{
		id: string;
		label: string;
		prompt: string;
		suggestedXPercent: number;
		suggestedYPercent: number;
		suggestedScalePercent: number;
		removeBackgroundRecommended: boolean;
	}>;
	texts: Array<{
		id: string;
		text: string;
		reelsStylePreset: 'impact' | 'pill' | 'neon' | 'classic' | 'translucent';
		textColorHex: string;
		backgroundColorHex: string;
		strokeColorHex: string;
		fontSize: number;
		xPercent: number;
		yPercent: number;
		uppercase: boolean;
	}>;
	elapsedMs: number;
	note: string;
}

export interface PlatformSummaryItem {
	platform: string;
	portalName: string;
	count: number;
	imageTypes: string[];
}

export interface PlatformSummaryResponse {
	totalPresets: number;
	totalPlatforms: number;
	platforms: PlatformSummaryItem[];
}

export interface PlatformPresetItem {
	id: string;
	name: string;
	platform: string;
	portalName: string;
	portalUrl?: string | null;
	imageType: string;
	targetDimensions: { width: number; height: number; aspectRatio?: number };
	outputFormat: string;
	quality: number;
	maxFileSizeBytes?: number | null;
	backgroundColorHex?: string | null;
	formattingDescription?: string | null;
	formattingSummaryText?: string | null;
}

export interface ProcessedPreviewItem {
	fileName: string;
	contentType: string;
	blobUrl: string;
	blob: Blob;
	width?: number;
	height?: number;
	sizeBytes?: number;
	format?: string;
	storageBucket?: string;
	storedInR2?: boolean;
	note?: string | null;
	variationGroupKey?: string | null;
}

export interface UserLibraryItemDto {
	id: string;
	category: string;
	folderName: string;
	subFolder: string;
	title: string;
	operationType: string;
	changeDetails: string;
	sourceService: 'media' | 'ai' | 'converter' | 'library' | string;
	thumbnailStorageKey: string;
	assetStorageKey: string;
	assetFileName: string;
	assetContentType: string;
	isEcommerceKit: boolean;
	width?: number | null;
	height?: number | null;
	createdAtUtc: string;
	expiresAtUtc?: string | null;
	daysRemaining?: number | null;
	willBeEvictedNext?: boolean;
	ownerHashShort?: string;
}

export interface UserLibraryOverview {
	planTier: 'Free' | 'Paid' | string;
	isPersistent: boolean;
	retentionDays?: number | null;
	maxItems: number;
	currentCount: number;
	items: UserLibraryItemDto[];
}

export interface MultiFileConvertedSummary {
	originalFileName: string;
	outputFileName: string;
	targetFormat: string;
	outputWidth: number;
	outputHeight: number;
	originalSizeBytes: number;
	outputSizeBytes: number;
}

export interface ProcessedPreviewResult {
	title: string;
	subtitle: string;
	elapsedMs?: number;
	primary: ProcessedPreviewItem | null;
	gallery: ProcessedPreviewItem[];
	multiFilesSummary?: MultiFileConvertedSummary[] | null;
	zipDownload?: {
		fileName: string;
		blobUrl: string;
		sizeBytes?: number;
	} | null;
	rawMeta: unknown;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'https://api.myimgtools.net').replace(/\/+$/, '');

/**
 * Salva automaticamente TODA criação gerada por IA (imagens, fundos, recortes, áudios, vídeos)
 * na pasta dedicada "Criações IA" da Biblioteca do usuário, sem precisar finalizar o projeto.
 */
function autoSaveAiCreationToLibrary(
	token: string,
	opts: {
		subFolder: string;
		title: string;
		operationType: string;
		changeDetails: string;
		storageKey: string;
		fileName: string;
		contentType: string;
		width?: number | null;
		height?: number | null;
	}
) {
	if (!token || !opts.storageKey) return;
	void fetch(`${API_BASE}/api/v1/library`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${token}`
		},
		body: JSON.stringify({
			category: 'criacoes-ia',
			folderName: 'Criações IA',
			subFolder: opts.subFolder,
			title: opts.title,
			operationType: opts.operationType,
			changeDetails: opts.changeDetails,
			sourceService: 'ai',
			thumbnailStorageKey: opts.storageKey,
			assetStorageKey: opts.storageKey,
			assetFileName: opts.fileName,
			assetContentType: opts.contentType,
			isEcommerceKit: false,
			width: opts.width ?? null,
			height: opts.height ?? null
		})
	}).catch(() => {});
}

export const CONNECTION_ERROR_SENTINEL = '__CONNECTION_ERROR__';

const TECHNICAL_ERROR_PATTERN =
	/\b(http\s*\d{3}|status\s*\d{3}|\.env|[A-Z]{2,}_(KEY|SECRET|TOKEN|URL)|stripe|fal\.ai|pixabay|cloudflare|gemini|photoroom|openai|mainapi|oauth|cors|json|syntaxerror|typeerror|networkerror|failed to fetch|load failed|fetch|timeout|econn|exception|stack|endpoint|parameter|changelog|dashboard\.stripe|token|bearer|unauthorized|forbidden|internal server|bad gateway|service unavailable|not found|401|403|404|500|502|503|504)\b/i;

export function getConnectionErrorMessage(locale: string = 'pt-BR'): string {
	if (locale === 'en-US') {
		return 'Connection error with the server. Please check your internet connection and try again shortly.';
	}
	if (locale === 'es-419') {
		return 'Error de conexión con el servidor. Verifica tu conexión a internet e inténtalo de nuevo en unos instantes.';
	}
	return 'Erro de conexão com o servidor. Verifique sua internet e tente novamente em instantes.';
}

/**
 * Remove qualquer mensagem técnica/direcionada ao desenvolvedor, deixando apenas
 * mensagens amigáveis de validação do usuário ou a mensagem padrão de erro de conexão.
 */
export function toUserSafeError(err: unknown, locale: string = 'pt-BR'): string {
	const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
	const trimmed = raw.trim();
	if (!trimmed || trimmed === CONNECTION_ERROR_SENTINEL) {
		return getConnectionErrorMessage(locale);
	}
	if (TECHNICAL_ERROR_PATTERN.test(trimmed)) {
		return getConnectionErrorMessage(locale);
	}
	return trimmed;
}

function authHeaders(token?: string | null, adminKey?: string | null): Record<string, string> {
	const h: Record<string, string> = {};
	if (token) h['Authorization'] = `Bearer ${token}`;
	if (adminKey) h['X-Admin-Key'] = adminKey;
	if (typeof document !== 'undefined') {
		const activeLang = document.documentElement.getAttribute('lang');
		if (activeLang) h['X-Active-Locale'] = activeLang;
	}
	return h;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
	const text = await res.text();
	let data: unknown = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = null;
	}

	if (!res.ok) {
		if (res.status === 401) {
			if (typeof window !== 'undefined') {
				window.dispatchEvent(new CustomEvent('myimgtools:session-expired'));
			}
			throw new Error('Sua sessão expirou. Faça login novamente para continuar.');
		}
		if (res.status >= 500 || res.status === 404 || res.status === 405 || res.status === 408 || res.status === 429) {
			throw new Error(CONNECTION_ERROR_SENTINEL);
		}
		const msg =
			data && typeof data === 'object' && ('message' in data || 'error_description' in data)
				? String((data as Record<string, unknown>).message ?? (data as Record<string, unknown>).error_description ?? '')
				: '';
		if (!msg || TECHNICAL_ERROR_PATTERN.test(msg)) {
			throw new Error(CONNECTION_ERROR_SENTINEL);
		}
		throw new Error(msg);
	}
	return data as T;
}

/**
 * Baixa um arquivo protegido do microserviço via Gateway usando Bearer JWT
 * e cria uma Blob URL pronta para <img> e <a download>.
 */
async function fetchAuthenticatedFile(
	gatewayService: 'converter' | 'media' | 'ai',
	storageKey: string,
	token: string,
	fileName: string,
	fallbackContentType = 'application/octet-stream'
): Promise<{ blobUrl: string; blob: Blob; contentType: string; fileName: string }> {
	const cleanKey = storageKey.replace(/^\/+/, '');
	const res = await fetch(`${API_BASE}/api/v1/gateway/${gatewayService}/files/${cleanKey}`, {
		headers: authHeaders(token)
	});
	if (!res.ok) {
		throw new Error(CONNECTION_ERROR_SENTINEL);
	}
	const blob = await res.blob();
	const contentType = res.headers.get('content-type') || blob.type || fallbackContentType;
	return {
		blobUrl: URL.createObjectURL(blob),
		blob,
		contentType,
		fileName
	};
}

function normalizeImageFormatEnum(fmt: string): string {
	switch (fmt.trim().toLowerCase()) {
		case 'jpg':
		case 'jpeg':
			return 'Jpeg';
		case 'png':
			return 'Png';
		case 'avif':
			return 'Avif';
		default:
			return 'WebP';
	}
}

export const api = {
	// --- Health ---
	async getPublicHealth() {
		const res = await fetch(`${API_BASE}/api/v1/gateway/health`);
		return parseJsonOrThrow<Record<string, unknown>>(res);
	},

	async getHealthDetails(token: string) {
		const res = await fetch(`${API_BASE}/api/v1/gateway/health/details`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow<Record<string, unknown>>(res);
	},

	// --- OAuth 2.0 & Users ---
	async loginDirect(identifier: string, password: string) {
		const res = await fetch(`${API_BASE}/api/v1/oauth/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ identifier, password })
		});
		return parseJsonOrThrow<{ access_token: string; refresh_token?: string; expires_in: number; scope: string }>(res);
	},

	async getSocialProviders() {
		const res = await fetch(`${API_BASE}/api/v1/oauth/social/providers`);
		return parseJsonOrThrow<{
			devMode: boolean;
			google: { enabled: boolean; liveOAuth: boolean; authorizeUrl: string | null };
			facebook: { enabled: boolean; liveOAuth: boolean; authorizeUrl: string | null };
		}>(res);
	},

	async loginSocialDev(provider: 'google' | 'facebook', email: string, displayName?: string) {
		const res = await fetch(`${API_BASE}/api/v1/oauth/social/dev-login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ provider, email, displayName })
		});
		return parseJsonOrThrow<{ access_token: string; refresh_token?: string; expires_in: number; scope: string }>(res);
	},

	async completeSocialCallback(provider: 'google' | 'facebook', code: string, redirectUri?: string) {
		const res = await fetch(`${API_BASE}/api/v1/oauth/social/callback`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ provider, code, redirectUri })
		});
		return parseJsonOrThrow<{ access_token: string; refresh_token?: string; expires_in: number; scope: string }>(res);
	},

	async linkSocialAccount(token: string, provider: 'google' | 'facebook', code: string, redirectUri?: string) {
		const res = await fetch(`${API_BASE}/api/v1/oauth/social/link`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ provider, code, redirectUri })
		});
		return parseJsonOrThrow<SocialLinkOrMergeResponse>(res);
	},

	async devLinkSocialAccount(token: string, provider: 'google' | 'facebook', email: string) {
		const res = await fetch(`${API_BASE}/api/v1/oauth/social/dev-link`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ provider, email })
		});
		return parseJsonOrThrow<SocialLinkOrMergeResponse>(res);
	},

	async confirmSocialAccountMerge(token: string, mergeToken: string, primaryAccountId: string) {
		const res = await fetch(`${API_BASE}/api/v1/oauth/social/merge/confirm`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ mergeToken, primaryAccountId })
		});
		return parseJsonOrThrow<SocialLinkOrMergeResponse>(res);
	},

	async unlinkSocialAccount(token: string, provider: 'google' | 'facebook') {
		const res = await fetch(`${API_BASE}/api/v1/users/me/social/${provider}`, {
			method: 'DELETE',
			headers: authHeaders(token)
		});
		return parseJsonOrThrow<UserProfile>(res);
	},

	async changeMyPassword(token: string, newPassword: string, currentPassword?: string) {
		const res = await fetch(`${API_BASE}/api/v1/users/me/password`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ newPassword, currentPassword: currentPassword || undefined })
		});
		return parseJsonOrThrow<{ message: string }>(res);
	},

	async registerUser(username: string, email: string, password: string, preferredLocale?: string) {
		const res = await fetch(`${API_BASE}/api/v1/users/register`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ username, email, password, preferredLocale: preferredLocale || undefined })
		});
		return parseJsonOrThrow<UserProfile>(res);
	},

	async getMe(token: string) {
		const res = await fetch(`${API_BASE}/api/v1/users/me`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow<UserProfile>(res);
	},

	async updateMyPreferences(token: string, preferredTheme?: 'dark' | 'light', preferredLocale?: SupportedLocale) {
		const res = await fetch(`${API_BASE}/api/v1/users/me/preferences`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ preferredTheme, preferredLocale })
		});
		return parseJsonOrThrow<UserProfile>(res);
	},

	async getMyCredits(token: string, limit = 30) {
		const res = await fetch(`${API_BASE}/api/v1/users/me/credits?limit=${limit}`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow<UserCreditsSummary>(res);
	},

	async consumeMyCredits(token: string, amount: number, reason: string, externalReference?: string) {
		const res = await fetch(`${API_BASE}/api/v1/users/me/credits/consume`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ amount, reason, externalReference })
		});
		return parseJsonOrThrow<CreditTransaction>(res);
	},

	async listUsersAdmin(token?: string | null, adminKey?: string | null) {
		const res = await fetch(`${API_BASE}/api/v1/users`, {
			headers: authHeaders(token, adminKey)
		});
		return parseJsonOrThrow<UserProfile[]>(res);
	},

	async updateUserPlanAdmin(userId: string, planTier: 'Free' | 'Paid', token?: string | null, adminKey?: string | null) {
		const res = await fetch(`${API_BASE}/api/v1/users/${userId}/plan`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token, adminKey) },
			body: JSON.stringify({ planTier })
		});
		return parseJsonOrThrow<UserProfile>(res);
	},

	async grantCreditsAdmin(
		userId: string,
		amount: number,
		reason: string,
		token?: string | null,
		adminKey?: string | null
	) {
		const res = await fetch(`${API_BASE}/api/v1/users/${userId}/credits/grant`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token, adminKey) },
			body: JSON.stringify({ amount, type: 'AdminAdjustment', reason })
		});
		return parseJsonOrThrow<CreditTransaction>(res);
	},

	// --- Billing & Stripe ---
	async getBillingCatalog(region: BillingRegion) {
		const res = await fetch(`${API_BASE}/api/v1/billing/catalog?region=${region}`);
		return parseJsonOrThrow<RegionalBillingCatalog>(res);
	},

	async createStripeCheckout(
		token: string,
		offerCode: string,
		region: BillingRegion,
		successUrl?: string,
		cancelUrl?: string
	) {
		const res = await fetch(`${API_BASE}/api/v1/billing/checkout`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ offerCode, region, successUrl, cancelUrl })
		});
		return parseJsonOrThrow<{ sessionId: string; checkoutUrl: string; formattedPrice: string }>(res);
	},

	async confirmStripeCheckoutSession(token: string, sessionId: string) {
		const res = await fetch(
			`${API_BASE}/api/v1/billing/confirm-session?sessionId=${encodeURIComponent(sessionId)}`,
			{
				method: 'POST',
				headers: authHeaders(token)
			}
		);
		return parseJsonOrThrow<{
			confirmed: boolean;
			paymentStatus: string;
			creditBalance: number;
			planTier: string;
		}>(res);
	},

	// =========================================================================
	// 1. TROCA DE FORMATO (ImageConverterApi)
	// =========================================================================
	async convertImage(
		token: string,
		file: File,
		format: string,
		quality: number,
		icoSizes?: string
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('targetFormat', format);
		form.append('quality', String(quality));
		if (icoSizes) form.append('icoSizes', icoSizes);

		const res = await fetch(`${API_BASE}/api/v1/gateway/converter/convert`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			outputFileName: string;
			targetFormat: string;
			contentType: string;
			storageKey: string;
			outputWidth: number;
			outputHeight: number;
			outputSizeBytes: number;
			storageBucket?: string;
			storedInCloudflareR2?: boolean;
			elapsedMs?: number;
			note?: string | null;
		}>(res);

		const fetched = await fetchAuthenticatedFile(
			'converter',
			meta.storageKey,
			token,
			meta.outputFileName,
			meta.contentType
		);

		const primary: ProcessedPreviewItem = {
			...fetched,
			width: meta.outputWidth,
			height: meta.outputHeight,
			sizeBytes: meta.outputSizeBytes,
			format: meta.targetFormat,
			storageBucket: meta.storageBucket,
			storedInR2: meta.storedInCloudflareR2,
			note: meta.note
		};

		return {
			title: `Imagem convertida para .${meta.targetFormat.toUpperCase()}`,
			subtitle: `${meta.outputWidth} × ${meta.outputHeight} px · ${(meta.outputSizeBytes / 1024).toFixed(1)} KB`,
			elapsedMs: meta.elapsedMs,
			primary,
			gallery: [primary],
			zipDownload: null,
			rawMeta: meta
		};
	},

	async convertBatchZip(
		token: string,
		file: File,
		targetFormatsCsv: string,
		quality: number,
		icoSizes?: string
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('targetFormats', targetFormatsCsv);
		form.append('quality', String(quality));
		if (icoSizes) form.append('icoSizes', icoSizes);

		const res = await fetch(`${API_BASE}/api/v1/gateway/converter/convert/batch`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			originalFileName: string;
			zipArchiveStorageKey: string;
			zipArchiveSizeBytes: number;
			storageBucket?: string;
			storedInCloudflareR2?: boolean;
			elapsedMs?: number;
			outputs: Array<{
				outputFileName: string;
				targetFormat: string;
				contentType: string;
				storageKey: string;
				outputWidth: number;
				outputHeight: number;
				outputSizeBytes: number;
				note?: string | null;
			}>;
		}>(res);

		const gallery: ProcessedPreviewItem[] = [];
		for (const item of meta.outputs ?? []) {
			const fetched = await fetchAuthenticatedFile(
				'converter',
				item.storageKey,
				token,
				item.outputFileName,
				item.contentType
			);
			gallery.push({
				...fetched,
				width: item.outputWidth,
				height: item.outputHeight,
				sizeBytes: item.outputSizeBytes,
				format: item.targetFormat,
				storageBucket: meta.storageBucket,
				storedInR2: meta.storedInCloudflareR2,
				note: item.note,
				variationGroupKey: item.variationGroupKey ?? null
			});
		}

		const zipFetched = meta.zipArchiveStorageKey
			? await fetchAuthenticatedFile(
					'converter',
					meta.zipArchiveStorageKey,
					token,
					`${meta.originalFileName.replace(/\.[^.]+$/, '')}_pack.zip`,
					'application/zip'
				)
			: null;

		return {
			title: `Pacote multi-formato gerado (${gallery.length} formatos + ZIP)`,
			subtitle: `${targetFormatsCsv.toUpperCase()} · ZIP ${(meta.zipArchiveSizeBytes / 1024).toFixed(1)} KB`,
			elapsedMs: meta.elapsedMs,
			primary: gallery[0] ?? null,
			gallery,
			zipDownload: zipFetched
				? { fileName: zipFetched.fileName, blobUrl: zipFetched.blobUrl, sizeBytes: meta.zipArchiveSizeBytes }
				: null,
			rawMeta: meta
		};
	},

	async convertMultiFilesZip(
		token: string,
		files: File[],
		format: string,
		quality: number,
		icoSizes?: string
	): Promise<ProcessedPreviewResult> {
		const limited = files.slice(0, 30);
		const form = new FormData();
		for (const f of limited) {
			form.append('files', f, f.name);
		}
		form.append('targetFormat', format);
		form.append('quality', String(quality));
		if (icoSizes) form.append('icoSizes', icoSizes);

		const res = await fetch(`${API_BASE}/api/v1/gateway/converter/convert/multi-files`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			fileCount: number;
			targetFormat: string;
			zipFileName: string;
			zipArchiveStorageKey: string;
			zipArchiveSizeBytes: number;
			storageBucket?: string;
			storedInCloudflareR2?: boolean;
			elapsedMs?: number;
			outputs: Array<{
				originalFileName: string;
				outputFileName: string;
				targetFormat: string;
				contentType: string;
				sourceWidth: number;
				sourceHeight: number;
				outputWidth: number;
				outputHeight: number;
				originalSizeBytes: number;
				outputSizeBytes: number;
				note?: string | null;
			}>;
		}>(res);

		const zipFetched = meta.zipArchiveStorageKey
			? await fetchAuthenticatedFile(
					'converter',
					meta.zipArchiveStorageKey,
					token,
					meta.zipFileName || `convertidos_${meta.targetFormat}.zip`,
					'application/zip'
				)
			: null;

		const summary: MultiFileConvertedSummary[] = (meta.outputs ?? []).map((o) => ({
			originalFileName: o.originalFileName,
			outputFileName: o.outputFileName,
			targetFormat: o.targetFormat,
			outputWidth: o.outputWidth,
			outputHeight: o.outputHeight,
			originalSizeBytes: o.originalSizeBytes,
			outputSizeBytes: o.outputSizeBytes
		}));

		return {
			title: `${meta.fileCount} arquivo(s) convertido(s) para .${meta.targetFormat.toUpperCase()} (ZIP)`,
			subtitle: `ZIP · ${(meta.zipArchiveSizeBytes / 1024).toFixed(1)} KB`,
			elapsedMs: meta.elapsedMs,
			primary: null,
			gallery: [],
			multiFilesSummary: summary,
			zipDownload: zipFetched
				? { fileName: zipFetched.fileName, blobUrl: zipFetched.blobUrl, sizeBytes: meta.zipArchiveSizeBytes }
				: null,
			rawMeta: meta
		};
	},

	// =========================================================================
	// 2. PRODUÇÃO E-COMMERCE, RECORTE GIMP & VÍDEO (MediaProcessorApi)
	// =========================================================================
	async processEcommercePortal(
		token: string,
		file: File,
		portalName: string
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('portalName', portalName);
		form.append('cropMode', 'Smart');
		form.append('syncMainApi', 'true');

		const res = await fetch(`${API_BASE}/api/v1/gateway/media/process/portal`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			elapsedMs?: number;
			storageBucket?: string;
			storedInCloudflareR2?: boolean;
			zipArchiveStorageKey?: string | null;
			zipArchiveSizeBytes?: number | null;
			outputs: Array<{
				label: string;
				fileName: string;
				storageKey: string;
				thumbnailStorageKey?: string | null;
				format: string;
				width: number;
				height: number;
				fileSizeBytes: number;
				note?: string | null;
				variationGroupKey?: string | null;
			}>;
		}>(res);

		const gallery: ProcessedPreviewItem[] = [];
		for (const item of meta.outputs ?? []) {
			const previewKey = item.thumbnailStorageKey || item.storageKey;
			const fetched = await fetchAuthenticatedFile('media', previewKey, token, item.fileName, 'image/webp');
			gallery.push({
				...fetched,
				width: item.width,
				height: item.height,
				sizeBytes: item.fileSizeBytes,
				format: `${item.label} (${item.format})`,
				storageBucket: meta.storageBucket,
				storedInR2: meta.storedInCloudflareR2,
				note: item.note,
				variationGroupKey: item.variationGroupKey ?? null
			});
		}

		const zipFetched = meta.zipArchiveStorageKey
			? await fetchAuthenticatedFile(
					'media',
					meta.zipArchiveStorageKey,
					token,
					`${portalName.toLowerCase().replace(/\s+/g, '_')}_kit_ecommerce.zip`,
					'application/zip'
				)
			: null;

		return {
			title: `Kit completo gerado para ${portalName} (${gallery.length} formatos)`,
			subtitle: `${gallery.length} imagens geradas${zipFetched ? ' + Pacote ZIP pronto para download' : ''}`,
			elapsedMs: meta.elapsedMs,
			primary: gallery[0] ?? null,
			gallery,
			zipDownload: zipFetched
				? {
						fileName: zipFetched.fileName,
						blobUrl: zipFetched.blobUrl,
						sizeBytes: meta.zipArchiveSizeBytes ?? undefined
					}
				: null,
			rawMeta: meta
		};
	},

	async processEcommerceImage(
		token: string,
		file: File,
		opts: { width: number; height: number; format: string; quality: number; platform: string }
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('width', String(opts.width));
		form.append('height', String(opts.height));
		form.append('outputFormat', normalizeImageFormatEnum(opts.format));
		form.append('quality', String(opts.quality));
		form.append('cropMode', 'Smart');
		form.append('syncMainApi', 'true');

		const res = await fetch(`${API_BASE}/api/v1/gateway/media/process/custom`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			elapsedMs?: number;
			storageBucket?: string;
			storedInCloudflareR2?: boolean;
			zipArchiveStorageKey?: string | null;
			outputs: Array<{
				label: string;
				fileName: string;
				storageKey: string;
				thumbnailStorageKey?: string | null;
				format: string;
				width: number;
				height: number;
				fileSizeBytes: number;
				note?: string | null;
				variationGroupKey?: string | null;
			}>;
		}>(res);

		const gallery: ProcessedPreviewItem[] = [];
		for (const item of meta.outputs ?? []) {
			const fetched = await fetchAuthenticatedFile('media', item.storageKey, token, item.fileName, 'image/webp');
			gallery.push({
				...fetched,
				width: item.width,
				height: item.height,
				sizeBytes: item.fileSizeBytes,
				format: item.format,
				storageBucket: meta.storageBucket,
				storedInR2: meta.storedInCloudflareR2,
				note: item.note,
				variationGroupKey: item.variationGroupKey ?? null
			});
		}

		const zipFetched = meta.zipArchiveStorageKey
			? await fetchAuthenticatedFile(
					'media',
					meta.zipArchiveStorageKey,
					token,
					`ecommerce_${opts.platform}.zip`,
					'application/zip'
				)
			: null;

		const primary = gallery[0] ?? null;
		return {
			title: `Foto pronta para ${opts.platform}`,
			subtitle: `${opts.width} × ${opts.height} px · ${opts.format.toUpperCase()}`,
			elapsedMs: meta.elapsedMs,
			primary,
			gallery,
			zipDownload: zipFetched ? { fileName: zipFetched.fileName, blobUrl: zipFetched.blobUrl } : null,
			rawMeta: meta
		};
	},

	async cropGimp4Edges(
		token: string,
		file: File,
		opts: {
			trimLeft: number;
			trimRight: number;
			trimTop: number;
			trimBottom: number;
			resizeWidth?: number;
			resizeHeight?: number;
			format: string;
		}
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('trimLeft', String(opts.trimLeft));
		form.append('trimRight', String(opts.trimRight));
		form.append('trimTop', String(opts.trimTop));
		form.append('trimBottom', String(opts.trimBottom));
		if (opts.resizeWidth) form.append('resizeWidth', String(opts.resizeWidth));
		if (opts.resizeHeight) form.append('resizeHeight', String(opts.resizeHeight));
		form.append('outputFormat', normalizeImageFormatEnum(opts.format));
		form.append('quality', '92');

		const res = await fetch(`${API_BASE}/api/v1/gateway/media/crop`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			outputFileName: string;
			storageKey: string;
			contentType: string;
			format: string;
			outputWidth: number;
			outputHeight: number;
			outputSizeBytes: number;
			storageBucket?: string;
			storedInCloudflareR2?: boolean;
			note?: string | null;
		}>(res);

		const fetched = await fetchAuthenticatedFile(
			'media',
			meta.storageKey,
			token,
			meta.outputFileName,
			meta.contentType
		);

		const primary: ProcessedPreviewItem = {
			...fetched,
			width: meta.outputWidth,
			height: meta.outputHeight,
			sizeBytes: meta.outputSizeBytes,
			format: meta.format,
			storageBucket: meta.storageBucket,
			storedInR2: meta.storedInCloudflareR2,
			note: meta.note
		};

		return {
			title: 'Recorte aplicado com sucesso',
			subtitle: `${meta.outputWidth} × ${meta.outputHeight} px · ${(meta.outputSizeBytes / 1024).toFixed(1)} KB`,
			primary,
			gallery: [primary],
			zipDownload: null,
			rawMeta: meta
		};
	},

	async extractVideoThumbnail(
		token: string,
		file: File,
		timeSeconds: number,
		width: number,
		height: number
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('width', String(width));
		form.append('height', String(height));
		form.append('outputFormat', 'WebP');
		form.append('quality', '90');
		form.append('videoTimestampSeconds', String(timeSeconds));
		form.append('isThumbnail', 'true');
		form.append('syncMainApi', 'true');

		const res = await fetch(`${API_BASE}/api/v1/gateway/media/process/custom`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			elapsedMs?: number;
			storageBucket?: string;
			storedInCloudflareR2?: boolean;
			outputs: Array<{
				fileName: string;
				storageKey: string;
				format: string;
				width: number;
				height: number;
				fileSizeBytes: number;
			}>;
		}>(res);

		const first = meta.outputs?.[0];
		if (!first) throw new Error('Nenhuma thumbnail retornada pelo processamento de vídeo.');

		const fetched = await fetchAuthenticatedFile('media', first.storageKey, token, first.fileName, 'image/webp');
		const primary: ProcessedPreviewItem = {
			...fetched,
			width: first.width,
			height: first.height,
			sizeBytes: first.fileSizeBytes,
			format: first.format,
			storageBucket: meta.storageBucket,
			storedInR2: meta.storedInCloudflareR2
		};

		return {
			title: `Capa extraída do vídeo (${timeSeconds}s)`,
			subtitle: `${first.width} × ${first.height} px · ${(first.fileSizeBytes / 1024).toFixed(1)} KB`,
			elapsedMs: meta.elapsedMs,
			primary,
			gallery: [primary],
			zipDownload: null,
			rawMeta: meta
		};
	},

	// =========================================================================
	// 3. ESTÚDIO IA & THUMBNAIL MERGE (AiImageStudioApi)
	// =========================================================================
	async removeBackgroundAi(token: string, file: File): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('neuralModel', 'birefnet-general-lite');
		form.append('allowDevFallback', 'true');
		form.append('syncMainApi', 'true');

		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/remove-background`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			outputFileName: string;
			storageKey: string;
			contentType: string;
			format: string;
			outputWidth: number;
			outputHeight: number;
			outputSizeBytes: number;
			providerUsed: string;
			elapsedMs?: number;
			note?: string | null;
		}>(res);

		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.outputFileName, meta.contentType);
		const primary: ProcessedPreviewItem = {
			...fetched,
			width: meta.outputWidth,
			height: meta.outputHeight,
			sizeBytes: meta.outputSizeBytes,
			format: meta.format,
			note: meta.note
		};

		autoSaveAiCreationToLibrary(token, {
			subFolder: 'Remoção de Fundo',
			title: `Recorte IA — ${file.name.replace(/\.[^.]+$/, '').slice(0, 32)}`,
			operationType: 'ai_remove_background',
			changeDetails: `Remoção de fundo com IA (${meta.outputWidth} × ${meta.outputHeight} px)`,
			storageKey: meta.storageKey,
			fileName: meta.outputFileName,
			contentType: meta.contentType,
			width: meta.outputWidth,
			height: meta.outputHeight
		});

		return {
			title: 'Fundo removido com transparência real (Alpha=0)',
			subtitle: `${meta.outputWidth} × ${meta.outputHeight} px · Motor: ${meta.providerUsed}`,
			elapsedMs: meta.elapsedMs,
			primary,
			gallery: [primary],
			zipDownload: null,
			rawMeta: meta
		};
	},

	async contextualBackgroundAi(
		token: string,
		file: File,
		contextPrompt: string
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('file', file);
		form.append('contextPrompt', contextPrompt);
		form.append('neuralModel', 'birefnet-general-lite');
		form.append('addShadow', 'true');
		form.append('allowDevFallback', 'true');
		form.append('syncMainApi', 'true');

		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/contextual-background`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			outputFileName: string;
			storageKey: string;
			contentType: string;
			format: string;
			outputWidth: number;
			outputHeight: number;
			outputSizeBytes: number;
			providerUsed: string;
			elapsedMs?: number;
			note?: string | null;
		}>(res);

		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.outputFileName, meta.contentType);
		const primary: ProcessedPreviewItem = {
			...fetched,
			width: meta.outputWidth,
			height: meta.outputHeight,
			sizeBytes: meta.outputSizeBytes,
			format: meta.format,
			note: meta.note
		};

		autoSaveAiCreationToLibrary(token, {
			subFolder: 'Cenários IA',
			title: `Cenário IA — ${contextPrompt.trim().slice(0, 36) || file.name}`,
			operationType: 'ai_contextual_scene',
			changeDetails: `Cenário contextual gerado com IA: "${contextPrompt.trim().slice(0, 120)}"`,
			storageKey: meta.storageKey,
			fileName: meta.outputFileName,
			contentType: meta.contentType,
			width: meta.outputWidth,
			height: meta.outputHeight
		});

		return {
			title: 'Cenário contextual gerado com IA',
			subtitle: `${meta.outputWidth} × ${meta.outputHeight} px · Motor: ${meta.providerUsed}`,
			elapsedMs: meta.elapsedMs,
			primary,
			gallery: [primary],
			zipDownload: null,
			rawMeta: meta
		};
	},

	async planAiThumbnailLayers(
		token: string,
		prompt: string,
		width = 1280,
		height = 720,
		locale = 'pt-BR'
	): Promise<ThumbnailLayerPlan> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/thumbnail-plan`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ prompt, width, height, locale })
		});
		const plan = await parseJsonOrThrow<ThumbnailLayerPlan>(res);

		if (plan.background?.storageKey) {
			const fetched = await fetchAuthenticatedFile(
				'ai',
				plan.background.storageKey,
				token,
				'ai_background.webp',
				'image/webp'
			);
			plan.background.blobUrl = fetched.blobUrl;

			autoSaveAiCreationToLibrary(token, {
				subFolder: 'Thumbnails IA',
				title: `Fundo Thumb IA — ${prompt.trim().slice(0, 34)}`,
				operationType: 'ai_thumbnail_background',
				changeDetails: `Fundo gerado por IA para Thumbnail: "${prompt.trim().slice(0, 120)}"`,
				storageKey: plan.background.storageKey,
				fileName: 'ai_thumbnail_bg.webp',
				contentType: 'image/webp',
				width: plan.background.width || width,
				height: plan.background.height || height
			});
		}
		return plan;
	},

	async planAiFlyerLayers(
		token: string,
		prompt: string,
		width = 1080,
		height = 1350,
		locale = 'pt-BR',
		plannerProvider:
			| 'openai'
			| 'gemini'
			| 'cloudflare'
			| 'local'
			| 'fal-flux-dev'
			| 'fal-ideogram'
			| 'fal-flux-pro'
			| 'fal-recraft'
			| 'cloudflare-flux'
			| 'cloudflare-flux-hq' = 'openai'
	): Promise<FlyerLayerPlan> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/flyer-plan`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ prompt, width, height, locale, plannerProvider })
		});
		const plan = await parseJsonOrThrow<FlyerLayerPlan>(res);
		if (plan.background?.storageKey) {
			try {
				const fetched = await fetchAuthenticatedFile(
					'ai',
					plan.background.storageKey,
					token,
					'flyer_bg.jpg',
					'image/jpeg'
				);
				plan.background.blobUrl = fetched.blobUrl;

				autoSaveAiCreationToLibrary(token, {
					subFolder: 'Flyers IA',
					title: `Fundo Flyer IA — ${prompt.trim().slice(0, 34)}`,
					operationType: 'ai_flyer_background',
					changeDetails: `Fundo gerado por IA para Flyer: "${prompt.trim().slice(0, 120)}"`,
					storageKey: plan.background.storageKey,
					fileName: 'ai_flyer_bg.jpg',
					contentType: 'image/jpeg',
					width: plan.background.width || width,
					height: plan.background.height || height
				});
			} catch {
				// fallback gradiente
			}
		}
		return plan;
	},

	async captureAnonymizedFlyerTemplate(
		token: string,
		payload: {
			category: string;
			canvasWidth: number;
			canvasHeight: number;
			primaryColorHex: string;
			secondaryColorHex: string;
			backgroundStyle: string;
			layers: Array<Record<string, unknown>>;
		}
	) {
		const res = await fetch(`${API_BASE}/api/v1/flyers/templates/capture`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify(payload)
		});
		if (!res.ok) return null;
		return res.json();
	},

	async getStockGalleryStatus(token: string): Promise<{
		available: boolean;
		configured: boolean;
		lastCheckedAtUtc: string | null;
		nextCheckAtUtc: string | null;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/stock-gallery/status`, {
			headers: authHeaders(token)
		});
		if (!res.ok) {
			return { available: false, configured: false, lastCheckedAtUtc: null, nextCheckAtUtc: null };
		}
		return res.json();
	},

	async searchStockGallery(
		token: string | null,
		opts: {
			query?: string;
			page?: number;
			perPage?: number;
			transparentOnly?: boolean;
			lang?: string;
			imageType?: 'all' | 'photo' | 'illustration' | 'vector' | 'elements';
		}
	): Promise<{
		provider: string;
		configured: boolean;
		query: string;
		page: number;
		perPage: number;
		totalResults: number;
		fromCache: boolean;
		notice: string | null;
		items: Array<{
			id: string;
			provider: string;
			title: string;
			author: string;
			thumbUrl: string;
			fullUrl: string;
			width: number;
			height: number;
			sourcePageUrl?: string | null;
		}>;
	}> {
		const params = new URLSearchParams({
			query: opts.query ?? '',
			page: String(opts.page ?? 1),
			perPage: String(opts.perPage ?? 18),
			transparentOnly: String(Boolean(opts.transparentOnly)),
			lang: opts.lang ?? 'pt'
		});
		if (opts.imageType) params.set('imageType', opts.imageType);
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/stock-gallery?${params.toString()}`, {
			headers: token ? authHeaders(token) : undefined
		});
		return parseJsonOrThrow(res);
	},

	async importStockGalleryImage(
		token: string,
		opts: { imageUrl: string; fileName?: string; removeBackground?: boolean }
	): Promise<{
		blobUrl: string;
		blob: Blob;
		file: File;
		fileName: string;
		contentType: string;
		width: number;
		height: number;
		backgroundRemoved: boolean;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/stock-gallery/import`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({
				imageUrl: opts.imageUrl,
				fileName: opts.fileName ?? 'gallery_image.png',
				removeBackground: Boolean(opts.removeBackground)
			})
		});
		const meta = await parseJsonOrThrow<{
			storageKey: string;
			contentType: string;
			fileName: string;
			width: number;
			height: number;
			backgroundRemoved: boolean;
		}>(res);

		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.fileName, meta.contentType);
		const file = new File([fetched.blob], meta.fileName, { type: meta.contentType });
		return {
			...fetched,
			file,
			width: meta.width,
			height: meta.height,
			backgroundRemoved: meta.backgroundRemoved
		};
	},

	async generateAiLayerImage(
		token: string,
		opts: {
			prompt: string;
			layerType: 'background' | 'subject';
			width: number;
			height: number;
			removeBackground?: boolean;
			imageProvider?: string;
			qualityTier?: 'draft' | 'pro';
		}
	): Promise<{
		blobUrl: string;
		blob: Blob;
		fileName: string;
		contentType: string;
		providerUsed: string;
		backgroundRemoved: boolean;
		width: number;
		height: number;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/generate-layer`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({
				prompt: opts.prompt,
				layerType: opts.layerType,
				width: opts.width,
				height: opts.height,
				removeBackground: Boolean(opts.removeBackground),
				imageProvider: opts.imageProvider ?? 'auto',
				qualityTier: opts.qualityTier ?? 'draft'
			})
		});
		const meta = await parseJsonOrThrow<{
			providerUsed: string;
			backgroundRemoved: boolean;
			storageKey: string;
			contentType: string;
			width: number;
			height: number;
		}>(res);

		const ext = meta.contentType.includes('png') ? 'png' : meta.contentType.includes('jpeg') ? 'jpg' : 'webp';
		const fetched = await fetchAuthenticatedFile(
			'ai',
			meta.storageKey,
			token,
			`ai_${opts.layerType}.${ext}`,
			meta.contentType
		);

		autoSaveAiCreationToLibrary(token, {
			subFolder: opts.layerType === 'background' ? 'Fundos IA' : 'Camadas & Elementos IA',
			title: `${opts.layerType === 'background' ? 'Fundo IA' : 'Elemento IA'} — ${opts.prompt.trim().slice(0, 34)}`,
			operationType: opts.layerType === 'background' ? 'ai_layer_background' : 'ai_layer_subject',
			changeDetails: `Imagem gerada por IA (${meta.width} × ${meta.height} px): "${opts.prompt.trim().slice(0, 120)}"`,
			storageKey: meta.storageKey,
			fileName: `ai_${opts.layerType}.${ext}`,
			contentType: meta.contentType,
			width: meta.width,
			height: meta.height
		});

		return {
			...fetched,
			providerUsed: meta.providerUsed,
			backgroundRemoved: meta.backgroundRemoved,
			width: meta.width,
			height: meta.height
		};
	},

	async thumbnailMergeAi(
		token: string,
		baseMedia: File,
		overlayImage?: File | null,
		opts?: { width?: number; height?: number; videoTimestampSeconds?: number }
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('baseMedia', baseMedia);
		if (overlayImage) form.append('overlayImage', overlayImage);
		form.append('removeOverlayBackground', 'true');
		form.append('width', String(opts?.width ?? 1280));
		form.append('height', String(opts?.height ?? 720));
		form.append('outputFormat', 'WebP');
		form.append('videoTimestampSeconds', String(opts?.videoTimestampSeconds ?? 1.0));
		form.append('allowDevFallback', 'true');
		form.append('syncMainApi', 'true');

		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/thumbnail`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			outputFileName: string;
			storageKey: string;
			contentType: string;
			format: string;
			outputWidth: number;
			outputHeight: number;
			outputSizeBytes: number;
			providerUsed: string;
			elapsedMs?: number;
			note?: string | null;
		}>(res);

		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.outputFileName, meta.contentType);
		const primary: ProcessedPreviewItem = {
			...fetched,
			width: meta.outputWidth,
			height: meta.outputHeight,
			sizeBytes: meta.outputSizeBytes,
			format: meta.format,
			note: meta.note
		};

		return {
			title: 'Thumbnail composta gerada',
			subtitle: `${meta.outputWidth} × ${meta.outputHeight} px · Motor: ${meta.providerUsed}`,
			elapsedMs: meta.elapsedMs,
			primary,
			gallery: [primary],
			zipDownload: null,
			rawMeta: meta
		};
	},

	// =========================================================================
	// 4. PRESETS & CATÁLOGO (MainApi + Redis Cache + PresetsCatalogApi)
	// =========================================================================
	async getPlatformPresetsSummary(token: string) {
		const res = await fetch(`${API_BASE}/api/v1/platform-presets/summary`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow<PlatformSummaryResponse>(res);
	},

	async getPresetsByPortal(token: string, portalName: string) {
		const res = await fetch(`${API_BASE}/api/v1/platform-presets/portal/${encodeURIComponent(portalName)}`, {
			headers: authHeaders(token)
		});
		const cacheHeader = res.headers.get('x-cache') || 'NONE';
		const items = await parseJsonOrThrow<PlatformPresetItem[]>(res);
		return { cacheHeader, items };
	},

	async getPresets(token: string) {
		const res = await fetch(`${API_BASE}/api/v1/platform-presets`, {
			headers: authHeaders(token)
		});
		const cacheHeader = res.headers.get('x-cache') || 'NONE';
		const data = await parseJsonOrThrow<unknown[]>(res);
		return { cacheHeader, items: data };
	},

	async syncPresets(token: string) {
		const res = await fetch(`${API_BASE}/api/v1/platform-presets/sync-from-catalog`, {
			method: 'POST',
			headers: authHeaders(token)
		});
		return parseJsonOrThrow<Record<string, unknown>>(res);
	},

	// =========================================================================
	// 5. BIBLIOTECA DO USUÁRIO (MainApi — Free 30 dias / Pro Persistente)
	// =========================================================================
	async getMyLibrary(token: string, category?: string) {
		const qs = category ? `?category=${encodeURIComponent(category)}` : '';
		const res = await fetch(`${API_BASE}/api/v1/library${qs}`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow<UserLibraryOverview>(res);
	},

	async saveLibraryItem(
		token: string,
		payload: {
			category: string;
			folderName: string;
			subFolder: string;
			title: string;
			operationType: string;
			changeDetails: string;
			sourceService: string;
			thumbnailStorageKey: string;
			assetStorageKey: string;
			assetFileName: string;
			assetContentType: string;
			isEcommerceKit?: boolean;
			width?: number | null;
			height?: number | null;
		}
	) {
		const res = await fetch(`${API_BASE}/api/v1/library`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow<UserLibraryItemDto>(res);
	},

	async uploadLibraryImage(
		token: string,
		file: File,
		opts?: {
			title?: string;
			subFolder?: string;
			changeDetails?: string;
			width?: number;
			height?: number;
			skipLibraryRecord?: boolean;
		}
	) {
		const form = new FormData();
		form.append('file', file);
		if (opts?.title) form.append('title', opts.title);
		if (opts?.subFolder) form.append('subFolder', opts.subFolder);
		if (opts?.changeDetails) form.append('changeDetails', opts.changeDetails);
		if (opts?.width) form.append('width', String(opts.width));
		if (opts?.height) form.append('height', String(opts.height));
		if (opts?.skipLibraryRecord) form.append('skipLibraryRecord', 'true');

		const res = await fetch(`${API_BASE}/api/v1/library/upload`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		return parseJsonOrThrow<UserLibraryItemDto & { storageKey?: string }>(res);
	},

	async deleteLibraryItem(token: string, id: string) {
		const res = await fetch(`${API_BASE}/api/v1/library/${encodeURIComponent(id)}`, {
			method: 'DELETE',
			headers: authHeaders(token)
		});
		if (!res.ok) {
			await parseJsonOrThrow(res);
		}
	},

	async getLibraryStreamTicket(
		token: string,
		itemId: string
	): Promise<{ streamUrl: string; mediaKind: 'audio' | 'video'; quality: string; expiresAtUnix: number }> {
		const res = await fetch(`${API_BASE}/api/v1/library/${encodeURIComponent(itemId)}/stream-ticket`, {
			headers: authHeaders(token)
		});
		const data = await parseJsonOrThrow<{
			streamUrl: string;
			mediaKind: 'audio' | 'video';
			quality: string;
			expiresAtUnix: number;
		}>(res);
		return {
			...data,
			streamUrl: data.streamUrl.startsWith('http') ? data.streamUrl : `${API_BASE}${data.streamUrl}`
		};
	},

	async getLibraryDirectDownloadUrl(
		token: string,
		itemId: string
	): Promise<{ downloadUrl: string | null; isDirectCloudflare: boolean; fileName: string }> {
		const res = await fetch(`${API_BASE}/api/v1/library/${encodeURIComponent(itemId)}/download-url`, {
			headers: authHeaders(token)
		});
		return await parseJsonOrThrow<{
			downloadUrl: string | null;
			isDirectCloudflare: boolean;
			fileName: string;
		}>(res);
	},

	async fetchLibraryAssetBlob(token: string, sourceService: string, storageKey: string): Promise<Blob> {
		const svc = (sourceService || 'media').toLowerCase();
		const encodedKey = encodeURI(storageKey.replace(/^\/+/, ''));
		const url =
			svc === 'library'
				? `${API_BASE}/api/v1/library/files/${encodedKey}`
				: `${API_BASE}/api/v1/gateway/${svc}/files/${encodedKey}`;

		const res = await fetch(url, { headers: authHeaders(token) });
		if (!res.ok) {
			throw new Error(CONNECTION_ERROR_SENTINEL);
		}
		return await res.blob();
	},

	// =========================================================================
	// 6. SOCIAL MÍDIA STUDIO (NARRADORES OFICIAIS, ÁUDIO IA, TROCA DE VOZ, MÚSICAS FREE, VÍDEO IA & MP4)
	// =========================================================================
	async getSocialVoices(token: string): Promise<{
		elevenLabsConfigured: boolean;
		voices: Array<{
			voiceId: string;
			name: string;
			gender: string;
			useCase: string;
			accent: string;
			description: string;
			previewUrl: string;
		}>;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/voices`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow(res);
	},

	async getSocialVoicePreviewBlobUrl(token: string, voiceId: string, locale: string): Promise<string | null> {
		const res = await fetch(
			`${API_BASE}/api/v1/gateway/ai/ai/social/voices/${encodeURIComponent(voiceId)}/preview?locale=${encodeURIComponent(locale)}`,
			{ headers: authHeaders(token) }
		);
		if (!res.ok) return null;
		const blob = await res.blob();
		if (!blob || blob.size < 256) return null;
		return URL.createObjectURL(blob);
	},

	async fetchSocialSampleDemoBlobUrl(token: string, locale: string): Promise<string> {
		const res = await fetch(
			`${API_BASE}/api/v1/gateway/ai/ai/social/sample-demo?locale=${encodeURIComponent(locale)}`,
			{ headers: authHeaders(token) }
		);
		if (!res.ok) throw new Error(getConnectionErrorMessage(locale));
		const blob = await res.blob();
		return URL.createObjectURL(blob);
	},

	async getSocialFreeMusicCatalog(token: string): Promise<{
		tracks: Array<{
			id: string;
			titlePt: string;
			titleEn: string;
			titleEs: string;
			mood: string;
			bpm: number;
			defaultDurationSeconds: number;
		}>;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/free-music`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow(res);
	},

	async generateSocialFreeMusic(token: string, trackId: string, durationSeconds = 15) {
		const res = await fetch(
			`${API_BASE}/api/v1/gateway/ai/ai/social/free-music/${encodeURIComponent(trackId)}?durationSeconds=${durationSeconds}`,
			{
				method: 'POST',
				headers: authHeaders(token)
			}
		);
		const meta = await parseJsonOrThrow<{
			storageKey: string;
			fileName: string;
			contentType: string;
			durationSeconds: number;
			providerUsed: string;
		}>(res);
		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.fileName, meta.contentType);
		const file = new File([fetched.blob], meta.fileName, { type: meta.contentType });
		return { ...fetched, file, durationSeconds: meta.durationSeconds, providerUsed: meta.providerUsed };
	},

	async searchSocialFreeMusic(
		token: string,
		opts?: { provider?: string; query?: string; category?: string }
	): Promise<{
		freesoundConfigured: boolean;
		jamendoConfigured: boolean;
		providerUsed: string;
		tracks: Array<{
			id: string;
			title: string;
			artist: string;
			provider: string;
			license: string;
			durationSeconds: number;
			previewUrl: string;
			downloadUrl: string;
			mood: string;
		}>;
	}> {
		const params = new URLSearchParams();
		if (opts?.provider) params.set('provider', opts.provider);
		if (opts?.query) params.set('query', opts.query);
		if (opts?.category) params.set('category', opts.category);
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/free-music/search?${params.toString()}`, {
			headers: authHeaders(token)
		});
		return parseJsonOrThrow(res);
	},

	async importSocialFreeMusic(
		token: string,
		opts: { title: string; audioUrl: string; provider?: string; maxDurationSeconds?: number }
	) {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/free-music/import`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({
				title: opts.title,
				audioUrl: opts.audioUrl,
				provider: opts.provider ?? 'Biblioteca Free',
				maxDurationSeconds: opts.maxDurationSeconds ?? 60
			})
		});
		const meta = await parseJsonOrThrow<{
			storageKey: string;
			fileName: string;
			contentType: string;
			durationSeconds: number;
			providerUsed: string;
		}>(res);
		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.fileName, meta.contentType);
		const file = new File([fetched.blob], meta.fileName, { type: meta.contentType });
		return { ...fetched, file, durationSeconds: meta.durationSeconds, providerUsed: meta.providerUsed };
	},

	async generateSocialTts(
		token: string,
		opts: { text: string; voiceProfile: string; locale: string; speed?: number }
	) {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/tts`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({
				text: opts.text,
				voiceProfile: opts.voiceProfile,
				locale: opts.locale,
				speed: opts.speed ?? 1.0
			})
		});
		const meta = await parseJsonOrThrow<{
			storageKey: string;
			fileName: string;
			contentType: string;
			durationSeconds: number;
			providerUsed: string;
		}>(res);
		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.fileName, meta.contentType);
		const file = new File([fetched.blob], meta.fileName, { type: meta.contentType });

		autoSaveAiCreationToLibrary(token, {
			subFolder: 'Áudios & Vozes IA',
			title: `Voz IA — ${opts.text.trim().slice(0, 34)}`,
			operationType: 'ai_tts_audio',
			changeDetails: `Áudio gerado com IA (${meta.durationSeconds}s): "${opts.text.trim().slice(0, 120)}"`,
			storageKey: meta.storageKey,
			fileName: meta.fileName,
			contentType: meta.contentType
		});

		return { ...fetched, file, durationSeconds: meta.durationSeconds, providerUsed: meta.providerUsed };
	},

	async transformSocialVoice(token: string, file: File, targetVoice: string) {
		const form = new FormData();
		form.append('file', file);
		form.append('targetVoice', targetVoice);
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/voice-change`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			storageKey: string;
			fileName: string;
			contentType: string;
			durationSeconds: number;
			providerUsed: string;
		}>(res);
		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.fileName, meta.contentType);
		const outFile = new File([fetched.blob], meta.fileName, { type: meta.contentType });

		autoSaveAiCreationToLibrary(token, {
			subFolder: 'Áudios & Vozes IA',
			title: `Voz Transformada IA — ${targetVoice}`,
			operationType: 'ai_voice_change',
			changeDetails: `Transformação vocal com IA (${targetVoice} · ${meta.durationSeconds}s)`,
			storageKey: meta.storageKey,
			fileName: meta.fileName,
			contentType: meta.contentType
		});

		return { ...fetched, file: outFile, durationSeconds: meta.durationSeconds, providerUsed: meta.providerUsed };
	},

	async generateSocialShortVideo(
		token: string,
		opts: { prompt: string; width: number; height: number; durationSeconds: number; qualityTier?: 'draft' | 'pro' }
	) {
		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/generate-video`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({
				prompt: opts.prompt,
				width: opts.width,
				height: opts.height,
				durationSeconds: opts.durationSeconds,
				qualityTier: opts.qualityTier ?? 'draft'
			})
		});
		const meta = await parseJsonOrThrow<{
			storageKey: string;
			fileName: string;
			contentType: string;
			width: number;
			height: number;
			durationSeconds: number;
			providerUsed: string;
		}>(res);
		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.fileName, meta.contentType);
		const outFile = new File([fetched.blob], meta.fileName, { type: meta.contentType });

		autoSaveAiCreationToLibrary(token, {
			subFolder: 'Vídeos IA',
			title: `Vídeo IA — ${opts.prompt.trim().slice(0, 34)}`,
			operationType: 'ai_short_video',
			changeDetails: `Vídeo curto gerado por IA (${meta.width} × ${meta.height} px · ${meta.durationSeconds}s): "${opts.prompt.trim().slice(0, 120)}"`,
			storageKey: meta.storageKey,
			fileName: meta.fileName,
			contentType: meta.contentType,
			width: meta.width,
			height: meta.height
		});

		return {
			...fetched,
			file: outFile,
			width: meta.width,
			height: meta.height,
			durationSeconds: meta.durationSeconds,
			providerUsed: meta.providerUsed
		};
	},

	async composeSocialPostVideo(
		token: string,
		opts: {
			canvasBlob: Blob;
			videoFile?: File | null;
			videoSpec?: Record<string, unknown> | null;
			audioTracks: Array<{ file: File; spec: Record<string, unknown> }>;
			width: number;
			height: number;
			totalDurationSeconds: number;
		}
	): Promise<ProcessedPreviewResult> {
		const form = new FormData();
		form.append('canvasImage', new File([opts.canvasBlob], 'canvas.png', { type: 'image/png' }));
		if (opts.videoFile) {
			form.append('videoFile', opts.videoFile);
			if (opts.videoSpec) form.append('videoSpec', JSON.stringify(opts.videoSpec));
		}
		if (opts.audioTracks.length > 0) {
			for (const tr of opts.audioTracks) {
				form.append('audioFiles', tr.file);
			}
			form.append('audioSpecs', JSON.stringify(opts.audioTracks.map((t) => t.spec)));
		}
		form.append('width', String(opts.width));
		form.append('height', String(opts.height));
		form.append('totalDurationSeconds', String(opts.totalDurationSeconds));

		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/social/compose`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			storageKey: string;
			fileName: string;
			contentType: string;
			width: number;
			height: number;
			durationSeconds: number;
			sizeBytes: number;
			elapsedMs: number;
		}>(res);
		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.fileName, 'video/mp4');
		const primary: ProcessedPreviewItem = {
			...fetched,
			width: meta.width,
			height: meta.height,
			sizeBytes: meta.sizeBytes,
			format: 'MP4'
		};
		return {
			title: 'Social Media MP4',
			subtitle: `${meta.width} × ${meta.height} px · ${meta.durationSeconds}s`,
			elapsedMs: meta.elapsedMs,
			primary,
			gallery: [primary],
			zipDownload: null,
			rawMeta: {}
		};
	},

	// ===== PAINEL ADMINISTRATIVO (CONFIGURAÇÕES, IAS, CUSTOS, PLANOS, VISITANTES, E-MAILS, APIS & FINANCEIRO) =====
	async getAdminSettings(token: string, adminKey?: string): Promise<any> {
		const headers: Record<string, string> = { ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings`, { headers });
		return parseJsonOrThrow(res);
	},

	async getAdminOverview(token: string, adminKey?: string): Promise<any> {
		const headers: Record<string, string> = { ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/overview`, { headers });
		return parseJsonOrThrow(res);
	},

	async updateAdminAiSettings(token: string, aiAssignments: Record<string, string>, adminKey?: string): Promise<any> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/ai`, {
			method: 'PUT',
			headers,
			body: JSON.stringify({ aiAssignments })
		});
		return parseJsonOrThrow(res);
	},

	async updateAdminCosts(token: string, serviceCostOverrides: Record<string, number>, adminKey?: string): Promise<any> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/costs`, {
			method: 'PUT',
			headers,
			body: JSON.stringify({ serviceCostOverrides })
		});
		return parseJsonOrThrow(res);
	},

	async updateAdminPlans(
		token: string,
		offers: Array<{ region: string; offerCode: string; displayAmount: number; creditsGranted: number }>,
		adminKey?: string
	): Promise<any> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/plans`, {
			method: 'PUT',
			headers,
			body: JSON.stringify({ offers })
		});
		return parseJsonOrThrow(res);
	},

	async updateAdminEmailSettings(token: string, payload: Record<string, any>, adminKey?: string): Promise<any> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/email`, {
			method: 'PUT',
			headers,
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow(res);
	},

	async sendAdminEmailCampaign(
		token: string,
		payload: { testEmail?: string | null; subject?: string; body?: string },
		adminKey?: string
	): Promise<any> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/email/send-campaign`, {
			method: 'POST',
			headers,
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow(res);
	},

	async createAdminTestVisitor(
		token: string,
		payload: {
			username: string;
			email: string;
			password?: string | null;
			planTier: 'Free' | 'Paid';
			credits: number;
			preferredLocale: string;
			sendWelcomeEmail: boolean;
		},
		adminKey?: string
	): Promise<any> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/test-visitor`, {
			method: 'POST',
			headers,
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow(res);
	},

	async getPortalLimits(): Promise<{
		maxProjectsFree: number;
		maxProjectsPaid: number;
		freePlanInitialCredits?: number;
		paidPostCancelRetentionDays: number;
		featureAccess?: Record<string, 'Free' | 'Paid'>;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/billing/limits`);
		return parseJsonOrThrow(res);
	},

	async updateAdminFeatureAccess(
		token: string,
		featurePlanAccess: Record<string, 'Free' | 'Paid'>
	): Promise<{ saved: boolean; featureAccess: Record<string, 'Free' | 'Paid'>; message: string }> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/feature-access`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ featurePlanAccess })
		});
		return parseJsonOrThrow(res);
	},

	async updateAdminProjectLimits(
		token: string,
		maxProjectsFree: number,
		maxProjectsPaid: number,
		adminKey?: string,
		freePlanInitialCredits?: number,
		applyToExistingFreeAccounts = false
	): Promise<{
		saved: boolean;
		maxProjectsFree: number;
		maxProjectsPaid: number;
		freePlanInitialCredits?: number;
		updatedAccounts?: number;
		message?: string;
	}> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (adminKey) headers['X-Admin-Key'] = adminKey;
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/project-limits`, {
			method: 'PUT',
			headers,
			body: JSON.stringify({
				maxProjectsFree,
				maxProjectsPaid,
				freePlanInitialCredits,
				applyToExistingFreeAccounts
			})
		});
		return parseJsonOrThrow(res);
	},

	async getAdminEcommerceManagement(token: string): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/ecommerce`, {
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	async addAdminEcommercePortal(
		token: string,
		payload: {
			name: string;
			platform: string;
			referenceUrl?: string | null;
			notes?: string | null;
			createStarterPresets?: boolean;
		}
	): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/ecommerce`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow(res);
	},

	async removeAdminEcommercePortal(
		token: string,
		portalName: string,
		portalId?: string | null
	): Promise<any> {
		const qs = new URLSearchParams({ portalName });
		if (portalId) qs.set('portalId', portalId);
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/ecommerce?${qs.toString()}`, {
			method: 'DELETE',
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	async runAdminEcommerceCollector(token: string, portalId?: string | null): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/ecommerce/run-collector`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ portalId: portalId || null })
		});
		return parseJsonOrThrow(res);
	},

	async deleteOwnAccount(token: string, confirmText: string, password?: string | null): Promise<{ deleted: boolean; message: string }> {
		const res = await fetch(`${API_BASE}/api/v1/users/me`, {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ confirmText, password: password || null })
		});
		return parseJsonOrThrow(res);
	},

	async listAdminTestVisitors(token: string): Promise<any[]> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/test-visitors`, {
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	async updateAdminTestVisitor(
		token: string,
		id: string,
		payload: {
			username?: string;
			email?: string;
			planTier?: 'Free' | 'Paid';
			preferredLocale?: string;
			isActive?: boolean;
			newPassword?: string | null;
		}
	): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/test-visitors/${encodeURIComponent(id)}`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow(res);
	},

	async addAdminTestVisitorCredits(
		token: string,
		id: string,
		amount: number,
		reason?: string | null
	): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/test-visitors/${encodeURIComponent(id)}/credits`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ amount, reason: reason || null })
		});
		return parseJsonOrThrow(res);
	},

	async deleteAdminTestVisitor(token: string, id: string): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/test-visitors/${encodeURIComponent(id)}`, {
			method: 'DELETE',
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	// ===== CÓDIGOS PROMOCIONAIS (INFLUENCIADORES) =====
	async detectClientLocalIp(): Promise<string | null> {
		if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') return null;
		return new Promise((resolve) => {
			let done = false;
			let pc: RTCPeerConnection | null = null;
			const finish = (ip: string | null) => {
				if (done) return;
				done = true;
				try {
					pc?.close();
				} catch {}
				resolve(ip);
			};
			const timer = setTimeout(() => finish(null), 650);
			try {
				pc = new RTCPeerConnection({ iceServers: [] });
				pc.createDataChannel('ip');
				pc.onicecandidate = (ev) => {
					const cand = ev?.candidate?.candidate || '';
					const match = cand.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
					if (match && match[1] && !match[1].startsWith('0.')) {
						clearTimeout(timer);
						finish(match[1]);
					}
				};
				pc.createOffer()
					.then((offer) => pc?.setLocalDescription(offer))
					.catch(() => {
						clearTimeout(timer);
						finish(null);
					});
			} catch {
				clearTimeout(timer);
				finish(null);
			}
		});
	},

	async getMyPromoStatus(token: string): Promise<{
		hasRedeemed: boolean;
		redeemedCode: string | null;
		promotionalCredits: number;
		redeemedAtUtc: string | null;
		isEligible: boolean;
		ineligibleReason: string | null;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/users/me/promo-status`, {
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	async redeemMyPromoCode(
		token: string,
		code: string,
		localIp?: string | null
	): Promise<{ redeemed: boolean; code: string; promotionalCredits: number; creditBalance: number; message: string }> {
		const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders(token) };
		if (localIp) headers['X-Client-Local-Ip'] = localIp;
		const res = await fetch(`${API_BASE}/api/v1/users/me/promo-code`, {
			method: 'POST',
			headers,
			body: JSON.stringify({ code: code.trim(), localIp: localIp || null })
		});
		return parseJsonOrThrow(res);
	},

	async listAdminPromoCodes(token: string): Promise<any[]> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/promo-codes`, {
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	async createAdminPromoCode(
		token: string,
		payload: {
			code: string;
			influencerName: string;
			creditsAmount: number;
			maxRedemptions?: number | null;
			expiresAtUtc?: string | null;
		}
	): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/promo-codes`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow(res);
	},

	async toggleAdminPromoCode(token: string, id: string): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/promo-codes/${encodeURIComponent(id)}/toggle`, {
			method: 'PATCH',
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	async deleteAdminPromoCode(token: string, id: string): Promise<any> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/promo-codes/${encodeURIComponent(id)}`, {
			method: 'DELETE',
			headers: { ...authHeaders(token) }
		});
		return parseJsonOrThrow(res);
	},

	async generateAdminAiEmail(
		token: string,
		payload: { goal: string; locale: string; tone: string; prompt: string }
	): Promise<{
		subject?: string;
		body?: string;
		translations?: Record<string, { subject: string; body: string }>;
		providerUsed: string;
	}> {
		const res = await fetch(`${API_BASE}/api/v1/admin/settings/email/generate-ai`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify(payload)
		});
		return parseJsonOrThrow(res);
	},

	async generateEcommerceProductShot(
		token: string,
		file: File,
		opts: { scenePreset: string; scenePrompt?: string; width?: number; height?: number }
	): Promise<{ file: File; blobUrl: string; providerUsed: string; note?: string | null; storageKey: string }> {
		const form = new FormData();
		form.append('file', file);
		form.append('scenePreset', opts.scenePreset || 'marble_luxury');
		if (opts.scenePrompt?.trim()) form.append('scenePrompt', opts.scenePrompt.trim());
		if (opts.width) form.append('width', String(opts.width));
		if (opts.height) form.append('height', String(opts.height));
		form.append('syncMainApi', 'true');

		const res = await fetch(`${API_BASE}/api/v1/gateway/ai/ai/ecommerce-product-shot`, {
			method: 'POST',
			headers: authHeaders(token),
			body: form
		});
		const meta = await parseJsonOrThrow<{
			outputFileName: string;
			storageKey: string;
			contentType: string;
			outputWidth: number;
			outputHeight: number;
			providerUsed: string;
			note?: string | null;
		}>(res);

		const fetched = await fetchAuthenticatedFile('ai', meta.storageKey, token, meta.outputFileName, meta.contentType || 'image/png');
		const blob = await fetch(fetched.blobUrl).then((r) => r.blob());
		const outFile = new File([blob], meta.outputFileName || 'ecommerce_studio.png', {
			type: meta.contentType || 'image/png'
		});

		// Salva automaticamente na pasta "Criações IA" da Biblioteca do usuário
		void this.saveLibraryItem(token, {
			category: 'criacoes-ia',
			folderName: 'Criações IA',
			subFolder: 'E-commerce Estúdio IA',
			title: `E-commerce IA · ${opts.scenePreset}`,
			operationType: 'ecommerce-product-shot',
			changeDetails: `Fotografia comercial IA (${meta.providerUsed}) · ${opts.scenePrompt?.trim() || opts.scenePreset}`,
			sourceService: 'ai',
			thumbnailStorageKey: meta.storageKey,
			assetStorageKey: meta.storageKey,
			assetFileName: meta.outputFileName || 'ecommerce_studio.png',
			assetContentType: meta.contentType || 'image/png',
			width: meta.outputWidth,
			height: meta.outputHeight
		}).catch(() => {});

		return {
			file: outFile,
			blobUrl: fetched.blobUrl,
			providerUsed: meta.providerUsed,
			note: meta.note,
			storageKey: meta.storageKey
		};
	},

	async filterEcommerceBundleZip(
		token: string,
		zipStorageKey: string,
		selectedFileNames: string[],
		outputFileName?: string
	): Promise<Blob> {
		const res = await fetch(`${API_BASE}/api/v1/gateway/media/bundles/filter-zip`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
			body: JSON.stringify({ zipStorageKey, selectedFileNames, outputFileName })
		});
		if (!res.ok) {
			throw new Error(`Falha ao montar ZIP selecionado (HTTP ${res.status}).`);
		}
		return await res.blob();
	}
};
