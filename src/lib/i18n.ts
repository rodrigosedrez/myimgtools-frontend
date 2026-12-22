export type SupportedLocale = 'en-US' | 'pt-BR' | 'es-419';
export type BillingRegion = 'US' | 'BR' | 'LATAM';
export type UrlLangSlug = 'eng' | 'ptbr' | 'esp';
export type SectionKey =
	| 'inicio'
	| 'formatos'
	| 'ecommerce'
	| 'recorte'
	| 'ia-studio'
	| 'thumbnails'
	| 'flyers'
	| 'social-midia'
	| 'biblioteca'
	| 'presets'
	| 'planos'
	| 'conta'
	| 'privacidade'
	| 'termos'
	| 'faq'
	| 'contato'
	| 'configuracoes';

const LOCALIZED_SECTION_SLUGS: Record<UrlLangSlug, Record<SectionKey, string>> = {
	ptbr: {
		inicio: 'inicio',
		formatos: 'formatos',
		ecommerce: 'ecommerce',
		recorte: 'recorte',
		'ia-studio': 'ia-studio',
		thumbnails: 'thumbnails',
		flyers: 'flyers',
		'social-midia': 'social-midia',
		biblioteca: 'biblioteca',
		presets: 'presets',
		planos: 'planos',
		conta: 'conta',
		privacidade: 'privacidade',
		termos: 'termos',
		faq: 'faq',
		contato: 'contato',
		configuracoes: 'configuracoes'
	},
	eng: {
		inicio: 'home',
		formatos: 'formats',
		ecommerce: 'ecommerce',
		recorte: 'cut',
		'ia-studio': 'ai-studio',
		thumbnails: 'thumbnails',
		flyers: 'flyers',
		'social-midia': 'social-media',
		biblioteca: 'library',
		presets: 'presets',
		planos: 'plans',
		conta: 'account',
		privacidade: 'privacy',
		termos: 'terms',
		faq: 'faq',
		contato: 'contact',
		configuracoes: 'settings'
	},
	esp: {
		inicio: 'inicio',
		formatos: 'formatos',
		ecommerce: 'ecommerce',
		recorte: 'recorte',
		'ia-studio': 'ia-studio',
		thumbnails: 'miniaturas',
		flyers: 'flyers',
		'social-midia': 'redes-sociales',
		biblioteca: 'biblioteca',
		presets: 'presets',
		planos: 'planes',
		conta: 'cuenta',
		privacidade: 'privacidad',
		termos: 'terminos',
		faq: 'faq',
		contato: 'contacto',
		configuracoes: 'configuracion'
	}
};

const SLUG_TO_SECTION_MAP: Record<string, SectionKey> = {
	// PT-BR
	inicio: 'inicio',
	formatos: 'formatos',
	ecommerce: 'ecommerce',
	recorte: 'recorte',
	'ia-studio': 'ia-studio',
	thumbnails: 'thumbnails',
	flyers: 'flyers',
	'social-midia': 'social-midia',
	'social-media': 'social-midia',
	'redes-sociales': 'social-midia',
	biblioteca: 'biblioteca',
	presets: 'presets',
	planos: 'planos',
	conta: 'conta',
	// EN-US
	home: 'inicio',
	formats: 'formatos',
	cut: 'recorte',
	crop: 'recorte',
	'ai-studio': 'ia-studio',
	library: 'biblioteca',
	plans: 'planos',
	billing: 'planos',
	account: 'conta',
	// ES-419
	miniaturas: 'thumbnails',
	planes: 'planos',
	cuenta: 'conta',
	// Privacidade, Termos, FAQ e Contato (todas as línguas)
	privacidade: 'privacidade',
	privacy: 'privacidade',
	privacidad: 'privacidade',
	termos: 'termos',
	terms: 'termos',
	terminos: 'termos',
	faq: 'faq',
	contato: 'contato',
	contact: 'contato',
	contacto: 'contato',
	configuracoes: 'configuracoes',
	settings: 'configuracoes',
	configuracion: 'configuracoes'
};

export function sectionToLocalizedSlug(section: SectionKey, langSlug: UrlLangSlug): string {
	return LOCALIZED_SECTION_SLUGS[langSlug]?.[section] ?? section;
}

export function localizedSlugToSection(rawSlug?: string | null): SectionKey {
	if (!rawSlug) return 'inicio';
	return SLUG_TO_SECTION_MAP[rawSlug.trim().toLowerCase()] ?? 'inicio';
}

export function buildLocalizedUrl(langSlug: UrlLangSlug, section: SectionKey): string {
	return `/${langSlug}/${sectionToLocalizedSlug(section, langSlug)}`;
}

export function localeToUrlSlug(locale: SupportedLocale): UrlLangSlug {
	switch (locale) {
		case 'pt-BR':
			return 'ptbr';
		case 'es-419':
			return 'esp';
		default:
			return 'eng';
	}
}

export function urlSlugToLocale(slug?: string | null): SupportedLocale | null {
	switch (slug?.toLowerCase()) {
		case 'ptbr':
			return 'pt-BR';
		case 'eng':
			return 'en-US';
		case 'esp':
			return 'es-419';
		default:
			return null;
	}
}

export function pickLocale(locale: SupportedLocale, pt: string, en: string, es: string): string {
	if (locale === 'en-US') return en;
	if (locale === 'es-419') return es;
	return pt;
}

export function localeToRegion(locale: SupportedLocale): BillingRegion {
	switch (locale) {
		case 'pt-BR':
			return 'BR';
		case 'es-419':
			return 'LATAM';
		default:
			return 'US';
	}
}

/**
 * Identificador automático de localidade:
 * Analisa navigator.languages, navigator.language e fuso horário (Intl.DateTimeFormat)
 * para escolher automaticamente entre en-US (EUA), pt-BR (Brasil) e es-419 (LatAm).
 */
export function detectAutomaticLocale(): { locale: SupportedLocale; region: BillingRegion; source: string } {
	if (typeof window === 'undefined') {
		return { locale: 'pt-BR', region: 'BR', source: 'ssr-default' };
	}

	const langs = [...(navigator.languages ?? []), navigator.language].filter(Boolean);
	for (const raw of langs) {
		const lang = raw.toLowerCase();
		if (lang.startsWith('pt')) return { locale: 'pt-BR', region: 'BR', source: `browser:${raw}` };
		if (lang.startsWith('es')) return { locale: 'es-419', region: 'LATAM', source: `browser:${raw}` };
		if (lang.startsWith('en')) return { locale: 'en-US', region: 'US', source: `browser:${raw}` };
	}

	try {
		const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
		if (/Sao_Paulo|Fortaleza|Recife|Bahia|Belem|Manaus|Cuiaba|Porto_Velho|Boa_Vista|Rio_Branco|Araguaina|Maceio/i.test(tz)) {
			return { locale: 'pt-BR', region: 'BR', source: `timezone:${tz}` };
		}
		if (/Mexico|Bogota|Lima|Santiago|Buenos_Aires|Montevideo|Caracas|Guayaquil|La_Paz|Asuncion|Panama|Costa_Rica|Guatemala/i.test(tz)) {
			return { locale: 'es-419', region: 'LATAM', source: `timezone:${tz}` };
		}
	} catch {
		// fallback
	}

	return { locale: 'en-US', region: 'US', source: 'fallback:en-US' };
}

export interface Dictionary {
	brandTagline: string;
	detectedLocale: string;
	themeDark: string;
	themeLight: string;
	themeLinkedHint: string;
	signIn: string;
	signUp: string;
	signOut: string;
	guestMode: string;
	credits: string;
	plan: string;
	priority: string;
	heroTitle: string;
	heroSubtitle: string;
	primaryActionConverter: string;
	primaryActionConverterDesc: string;
	primaryActionEcommerce: string;
	primaryActionEcommerceDesc: string;
	primaryActionCrop: string;
	primaryActionCropDesc: string;
	primaryActionAi: string;
	primaryActionAiDesc: string;
	tabConverter: string;
	tabEcommerce: string;
	tabCrop: string;
	tabAi: string;
	tabPresets: string;
	tabQueue: string;
	tabBilling: string;
	tabAccount: string;
	authRequiredBanner: string;
	username: string;
	email: string;
	password: string;
	clientSecret: string;
	adminKeyOptional: string;
	loginBtn: string;
	registerBtn: string;
	selectImage: string;
	selectVideo: string;
	targetFormat: string;
	quality: string;
	width: string;
	height: string;
	convertNow: string;
	convertBatchZip: string;
	processEcommerce: string;
	extractVideoThumb: string;
	applyGimpCrop: string;
	removeBgLocal: string;
	generateContextualBg: string;
	mergeVideoImage: string;
	contextPromptLabel: string;
	syncPresetsBtn: string;
	loadPresetsBtn: string;
	refreshQueueBtn: string;
	enqueueJobBtn: string;
	checkoutStripeBtn: string;
	buyCreditsBtn: string;
	consumeCreditTestBtn: string;
	grantCreditsAdminBtn: string;
	downloadResult: string;
	resultPreview: string;
	processing: string;
	serviceCostsTitle: string;
	regionalOffersTitle: string;
	creditLedgerTitle: string;
	continueWithGoogle: string;
	continueWithFacebook: string;
	orSecureLogin: string;
	identifierLabel: string;
	confirmPassword: string;
	passwordStrength: string;
	weak: string;
	medium: string;
	strong: string;
	switchToRegister: string;
	switchToLogin: string;
	socialPendingMsg: string;
	menuMainGroup: string;
	menuPlatformGroup: string;
	secureLoginTitle: string;
	secureRegisterTitle: string;
	canvaHeadline: string;
	searchPlaceholder: string;
	upgradePaidCta: string;
	railCreate: string;
	railHome: string;
	railFormat: string;
	railEcommerce: string;
	railCrop: string;
	railAi: string;
	railThumbnails: string;
	railFlyers: string;
	railSocialMedia: string;
	railPresets: string;
	railQueue: string;
	railBilling: string;
	railAccount: string;
	railPrivacy: string;
	exploreToolsTitle: string;
	socialModalTitle: string;
	socialModalHint: string;
	socialContinueBtn: string;
	// Traduções completas adicionais (E-commerce Regional, Editor, Pré-visualização, Projeto 4 alterações)
	backToEditor: string;
	reopenInEditor: string;
	downloadZipBundle: string;
	projectEditsBadge: string;
	newProjectBtn: string;
	newProjectStartedMsg: string;
	ecomRegionTitle: string;
	ecomPortalsMenuTitle: string;
	ecomSelectPortalHint: string;
	ecomNoPortalsInRegion: string;
	ecomViewFormatsBtn: string;
	ecomHideFormatsBtn: string;
	ecomFormatsModalTitle: string;
	ecomCustomSize: string;
	ecomProductImageTitle: string;
	ecomProductImageHint: string;
	ecomGenerateFullKit: string;
	ecomGenerateSingle: string;
	ecomEditorTitle: string;
	ecomEditorHint: string;
	ecomAutoContextBgBadge: string;
	ecomScaleLabel: string;
	ecomCenterBtn: string;
	ecomFitBtn: string;
	ecomResetBtn: string;
	ecomRefreshPortals: string;
	ecomSyncCatalog: string;
	dropzoneDefaultLabel: string;
	dropzoneDefaultHint: string;
	dropzoneClickOrDrag: string;
	openInEditorBtn: string;
	changeFileBtn: string;
	protectedPreviewNotice: string;
	// Biblioteca do Usuário
	railLibrary: string;
	libraryTitle: string;
	librarySubtitle: string;
	libraryTreeTitle: string;
	librarySearchPlaceholder: string;
	libraryUploadBtn: string;
	libraryFreeNotice: string;
	libraryProNotice: string;
	libraryItemsCount: string;
	libraryEmptyTitle: string;
	libraryEmptyHint: string;
	libraryDetailsTitle: string;
	librarySelectItemHint: string;
	libraryUseInProject: string;
	libraryDownloadAsset: string;
	libraryDownloadZip: string;
	libraryDeleteItem: string;
	libraryPersistentLabel: string;
	libraryExpiresInDays: string;
	libraryEcommerceZipNote: string;
	pickLocalTitle: string;
	pickLocalHint: string;
	pickLibraryTitle: string;
	pickLibraryHint: string;
	ecomFineTuneBtn: string;
	ecomApplyFineTuneBtn: string;
	ecomCancelFineTuneBtn: string;
	libraryEvictionBadge: string;
	libraryEvictionTooltip: string;
	libraryOwnerHashLabel: string;
	// Galeria de Imagens (Pexels / Pixabay) & Remoção Automática de Fundo
	galleryButton: string;
	galleryProviderLabel: string;
	galleryModalTitle: string;
	gallerySearchPlaceholder: string;
	gallerySearchBtn: string;
	galleryTransparentOnly: string;
	galleryAutoRemoveBg: string;
	galleryLoading: string;
	galleryImporting: string;
	galleryEmpty: string;
	galleryInitialHint: string;
	galleryLoadMore: string;
	galleryClose: string;
	galleryNotConfiguredHint: string;
	galleryApplyToLayer: string;
	galleryApplyToBg: string;
	autoRemoveBgAllSources: string;
	localShortBtn: string;
	libraryShortBtn: string;
	removingBgStatus: string;
	layerRotateTooltip: string;
	layerDeleteTooltip: string;
	aiQualityLabel: string;
	aiQualityDraft: string;
	aiQualityPro: string;
	aiQualityProLockedHint: string;
	promptExpandHint: string;
	mobileMenuLabel: string;
	mobileCloseMenu: string;
	mobileQuickTools: string;
	mobileAppearance: string;
	aiAutoSaveLibraryNote: string;
}

export const DICTIONARIES: Record<SupportedLocale, Dictionary> = {
	'pt-BR': {
		brandTagline: 'Estúdio de Imagens, E-commerce & IA',
		detectedLocale: 'Localidade detectada',
		themeDark: 'Escuro',
		themeLight: 'Claro',
		themeLinkedHint: 'Tema salvo na sua conta',
		signIn: 'Entrar',
		signUp: 'Criar conta',
		signOut: 'Sair',
		guestMode: 'Visitante',
		credits: 'Créditos',
		plan: 'Plano',
		priority: 'Prioridade',
		heroTitle: 'Produza imagens de e-commerce e converta formatos em segundos',
		heroSubtitle: 'Estúdio criativo de alta velocidade para e-commerce, conversão de formatos, recortes e artes com IA.',
		primaryActionConverter: 'Trocar Formato de Imagem',
		primaryActionConverterDesc: 'PNG, JPG, WebP, AVIF, BMP, GIF, TIFF, TGA e .ICO multi-resolução + lote ZIP.',
		primaryActionEcommerce: 'Produzir para E-commerce',
		primaryActionEcommerceDesc: 'Redimensionamento, otimização, miniatura e pacote ZIP prontos para publicar.',
		primaryActionCrop: 'Recorte 4 Bordas (Editor)',
		primaryActionCropDesc: 'Corte simultâneo em Esquerda, Direita, Topo e Base + resize opcional.',
		primaryActionAi: 'Estúdio IA',
		primaryActionAiDesc: 'Remoção de fundo transparente, cenários contextuais com IA e capa de vídeo.',
		tabConverter: 'Troca de Formato',
		tabEcommerce: 'E-commerce & Vídeo',
		tabCrop: 'Editor de Recorte',
		tabAi: 'Estúdio IA',
		tabPresets: 'Presets & Portais',
		tabQueue: 'Fila',
		tabBilling: 'Planos & Assinatura',
		tabAccount: 'Conta & Créditos',
		authRequiredBanner: 'Faça login ou crie uma conta para utilizar as ferramentas do estúdio.',
		username: 'Usuário',
		email: 'E-mail',
		password: 'Senha',
		clientSecret: 'Chave de acesso',
		adminKeyOptional: 'Chave de acesso (opcional)',
		loginBtn: 'Entrar',
		registerBtn: 'Cadastrar Usuário Free',
		selectImage: 'Selecionar Imagem',
		selectVideo: 'Selecionar Vídeo (MP4/WebM)',
		targetFormat: 'Formato de Destino',
		quality: 'Qualidade (1-100)',
		width: 'Largura (px)',
		height: 'Altura (px)',
		convertNow: 'Converter Imagem Agora',
		convertBatchZip: 'Converter Lote para ZIP',
		processEcommerce: 'Gerar Kit E-commerce (Miniatura + ZIP)',
		extractVideoThumb: 'Extrair Capa do Vídeo',
		applyGimpCrop: 'Aplicar Recorte 4 Bordas',
		removeBgLocal: 'Remover Fundo Transparente',
		generateContextualBg: 'Gerar Fundo Contextual com IA',
		mergeVideoImage: 'Mesclar Vídeo + Imagem em Thumbnail',
		contextPromptLabel: 'Descreva o cenário de fundo desejado...',
		syncPresetsBtn: 'Sincronizar Portais',
		loadPresetsBtn: 'Atualizar Portais',
		refreshQueueBtn: 'Atualizar Status',
		enqueueJobBtn: 'Enfileirar Tarefa Prioritária',
		checkoutStripeBtn: 'Assinar Agora',
		buyCreditsBtn: 'Comprar Créditos',
		consumeCreditTestBtn: 'Testar Débito de 1 Crédito',
		grantCreditsAdminBtn: 'Adicionar Créditos',
		downloadResult: 'Baixar arquivo',
		resultPreview: 'Pré-visualização do Resultado',
		processing: 'Processando...',
		serviceCostsTitle: 'Tabela de Custos em Créditos por Serviço',
		regionalOffersTitle: 'Planos e Pacotes de Créditos',
		creditLedgerTitle: 'Extrato de Créditos',
		continueWithGoogle: 'Continuar com Google',
		continueWithFacebook: 'Continuar com Facebook',
		orSecureLogin: 'ou use seu login seguro',
		identifierLabel: 'Usuário ou E-mail',
		confirmPassword: 'Confirmar Senha',
		passwordStrength: 'Força da senha',
		weak: 'Fraca',
		medium: 'Média',
		strong: 'Forte',
		switchToRegister: 'Não tem conta? Criar conta segura',
		switchToLogin: 'Já possui conta? Fazer login',
		socialPendingMsg: 'Login social em configuração. Tente novamente em instantes ou use seu e-mail e senha.',
		menuMainGroup: 'Estúdio & Produção',
		menuPlatformGroup: 'Plataforma & Conta',
		secureLoginTitle: 'Acessar sua conta',
		secureRegisterTitle: 'Criar conta segura (10 créditos grátis)',
		canvaHeadline: 'O que vamos criar hoje?',
		searchPlaceholder: 'Busque ferramentas, formatos (.ico, webp, avif) ou marketplaces (Mercado Livre, Shopee)...',
		upgradePaidCta: 'Assinar Paid (Prioridade 9)',
		railCreate: 'Criar',
		railHome: 'Início',
		railFormat: 'Troca de Formato',
		railEcommerce: 'E-commerce',
		railCrop: 'Recorte',
		railAi: 'Remover Fundo',
		railThumbnails: 'Thumbnails',
		railFlyers: 'Flyers',
		railSocialMedia: 'Social Mídia',
		railPresets: 'Presets',
		railQueue: 'Fila',
		railBilling: 'Planos',
		railAccount: 'Conta',
		railPrivacy: 'Privacidade',
		exploreToolsTitle: 'Explorar ferramentas',
		socialModalTitle: 'Login Social',
		socialModalHint: 'Escolha ou informe sua conta para entrar com segurança.',
		socialContinueBtn: 'Entrar com esta conta',
		backToEditor: '← Voltar para o Editor',
		reopenInEditor: '✂️ Reabrir no Editor',
		downloadZipBundle: '📦 Baixar Pacote ZIP',
		projectEditsBadge: 'Projeto',
		newProjectBtn: '↻ Novo projeto',
		newProjectStartedMsg: 'Novo projeto aberto iniciado (contador 0/4 alterações).',
		ecomRegionTitle: 'País / Região',
		ecomPortalsMenuTitle: 'Portais de E-commerce',
		ecomSelectPortalHint: 'Selecione uma empresa disponível nesta região',
		ecomNoPortalsInRegion: 'Nenhum portal exclusivo encontrado nesta região.',
		ecomViewFormatsBtn: '📐 Ver formatos do portal',
		ecomHideFormatsBtn: '✕ Fechar formatos',
		ecomFormatsModalTitle: 'Formatos e Especificações Oficiais',
		ecomCustomSize: 'Tamanho Personalizado',
		ecomProductImageTitle: 'Foto do Produto & Posicionamento',
		ecomProductImageHint: 'Arraste a imagem, redimensione e posicione no enquadramento. Se diminuir a foto, um fundo contextual compatível é gerado automaticamente por baixo dos panos.',
		ecomGenerateFullKit: '🚀 Gerar Kit Completo',
		ecomGenerateSingle: '✨ Gerar Imagem',
		ecomEditorTitle: 'Editor de Posição & Tamanho',
		ecomEditorHint: 'Arraste a foto para posicionar ou puxe os cantos para redimensionar.',
		ecomAutoContextBgBadge: '✨ Fundo contextual automático ativo',
		ecomScaleLabel: 'Tamanho da foto',
		ecomCenterBtn: '⊕ Centralizar',
		ecomFitBtn: '⛶ Preencher',
		ecomResetBtn: '↺ Restaurar',
		ecomRefreshPortals: '🔄 Atualizar',
		ecomSyncCatalog: '✨ Sincronizar',
		dropzoneDefaultLabel: 'Arraste sua imagem aqui ou clique para selecionar',
		dropzoneDefaultHint: 'Qualquer formato de imagem (PNG, JPG, WebP, AVIF, GIF, BMP, ICO, TIFF, TGA, SVG, HEIC...)',
		dropzoneClickOrDrag: 'Clique ou arraste aqui',
		openInEditorBtn: '✂️ Abrir no Editor',
		changeFileBtn: '✕ Trocar',
		protectedPreviewNotice: '🔒 Pré-visualização protegida — use o botão Baixar para obter o arquivo.',
		railLibrary: 'Biblioteca',
		libraryTitle: 'Minha Biblioteca de Projetos',
		librarySubtitle: 'Suas imagens geradas, alterações e arquivos prontos para reutilizar em novos projetos.',
		libraryTreeTitle: 'Navegador em Árvore',
		librarySearchPlaceholder: 'Filtrar por nome, pasta ou alteração...',
		libraryUploadBtn: '⬆️ Salvar imagem na biblioteca',
		libraryFreeNotice: '⏳ Plano Free: limite reduzido de até 4 itens salvos (apagados em até 30 dias). Ao adicionar um novo item além do limite, o último elemento marcado é removido automaticamente. Faça upgrade para o Plano Pro para dados persistentes.',
		libraryProNotice: '♾️ Plano Pro ativo: seus projetos e imagens ficam salvos de forma persistente (sem expiração).',
		libraryItemsCount: 'itens salvos',
		libraryEmptyTitle: 'Sua biblioteca ainda está vazia',
		libraryEmptyHint: 'Todas as imagens e kits de E-commerce gerados por você aparecerão organizados aqui automaticamente, ou você pode subir imagens próprias para usar nos projetos.',
		libraryDetailsTitle: 'Detalhes da Alteração',
		librarySelectItemHint: 'Selecione um arquivo na árvore à esquerda para visualizar e ver os detalhes da alteração.',
		libraryUseInProject: '🎨 Usar em Projeto',
		libraryDownloadAsset: '⬇️ Baixar Arquivo',
		libraryDownloadZip: '📦 Baixar Pacote ZIP',
		libraryDeleteItem: '🗑️ Excluir',
		libraryPersistentLabel: 'Persistente (Plano Pro)',
		libraryExpiresInDays: 'Expira em',
		libraryEcommerceZipNote: 'Kit E-commerce: apenas o pacote ZIP final e a miniatura da imagem enviada por você são mantidos na biblioteca.',
		pickLocalTitle: 'Selecione seu arquivo localmente',
		pickLocalHint: 'Arraste do seu computador ou clique para escolher (qualquer formato)',
		pickLibraryTitle: 'Selecione seu arquivo a partir da sua biblioteca do MyImgTools',
		pickLibraryHint: 'Reutilize imagens já salvas ou geradas nos seus projetos',
		ecomFineTuneBtn: '✨ Ajuste Fino no Editor',
		ecomApplyFineTuneBtn: '✅ Aplicar Ajuste Fino',
		ecomCancelFineTuneBtn: 'Cancelar ajuste',
		libraryEvictionBadge: '⚠️ Último',
		libraryEvictionTooltip: 'Este elemento será apagado automaticamente quando um novo elemento for adicionado ao projeto.',
		libraryOwnerHashLabel: 'Hash exclusivo do proprietário',
		galleryButton: '🖼️ Galeria',
		galleryProviderLabel: 'Banco de imagens',
		galleryModalTitle: 'Galeria de Imagens',
		gallerySearchPlaceholder: 'Buscar fotos, objetos ou cenários...',
		gallerySearchBtn: 'Buscar',
		galleryTransparentOnly: 'Somente fundo transparente',
		galleryAutoRemoveBg: 'Remover fundo automaticamente ao selecionar',
		galleryLoading: 'Buscando imagens...',
		galleryImporting: 'Importando imagem selecionada...',
		galleryEmpty: 'Nenhuma imagem encontrada para essa busca.',
		galleryInitialHint: 'Digite o que procura em qualquer idioma e clique em "Buscar" para carregar as imagens.',
		galleryLoadMore: 'Carregar mais',
		galleryClose: 'Fechar',
		galleryNotConfiguredHint: 'Erro de conexão com a galeria no momento. Tente novamente em instantes.',
		galleryApplyToLayer: 'Usar na camada',
		galleryApplyToBg: 'Usar como fundo',
		autoRemoveBgAllSources: 'Remover fundo automaticamente (IA, Local, Biblioteca e Galeria)',
		localShortBtn: '💻 Local',
		libraryShortBtn: '📚 Biblioteca',
		removingBgStatus: 'Removendo fundo automaticamente...',
		layerRotateTooltip: 'Girar item',
		layerDeleteTooltip: 'Excluir item',
		aiQualityLabel: 'Qualidade de geração',
		aiQualityDraft: '⚡ Rascunho (Rápido)',
		aiQualityPro: '💎 Alta Qualidade (Pro)',
		aiQualityProLockedHint: 'Disponível no plano Paid',
		promptExpandHint: 'Enter para nova linha · Ctrl+Enter para enviar',
		mobileMenuLabel: 'Menu',
		mobileCloseMenu: 'Fechar menu',
		mobileQuickTools: 'Ferramentas',
		mobileAppearance: 'Aparência e Idioma',
		aiAutoSaveLibraryNote: 'ℹ️ Todo conteúdo gerado por IA — dando certo ou errado — é salvo automaticamente na Biblioteca do app (pasta Criações IA) para você acessar quando quiser.'
	},
	'en-US': {
		brandTagline: 'AI & E-Commerce Image Studio',
		detectedLocale: 'Detected locality',
		themeDark: 'Dark',
		themeLight: 'Light',
		themeLinkedHint: 'Theme synced to your account',
		signIn: 'Sign in',
		signUp: 'Sign up',
		signOut: 'Sign out',
		guestMode: 'Guest',
		credits: 'Credits',
		plan: 'Plan',
		priority: 'Priority',
		heroTitle: 'Produce e-commerce assets & convert image formats in seconds',
		heroSubtitle: 'High-speed creative studio for e-commerce, format conversion, cropping, and AI design.',
		primaryActionConverter: 'Format Converter',
		primaryActionConverterDesc: 'PNG, JPG, WebP, AVIF, BMP, GIF, TIFF, TGA & multi-size .ICO + batch ZIP.',
		primaryActionEcommerce: 'E-Commerce Production',
		primaryActionEcommerceDesc: 'Resize, optimize, thumbnail & ZIP bundle ready to publish.',
		primaryActionCrop: '4-Edge Crop (Editor)',
		primaryActionCropDesc: 'Simultaneous Left, Right, Top & Bottom trim + optional resize.',
		primaryActionAi: 'AI Studio',
		primaryActionAiDesc: 'True transparent background removal, AI contextual scenes & video covers.',
		tabConverter: 'Format Converter',
		tabEcommerce: 'E-Commerce & Video',
		tabCrop: 'Crop Editor',
		tabAi: 'AI Studio',
		tabPresets: 'Presets & Portals',
		tabQueue: 'Queue',
		tabBilling: 'Plans & Billing',
		tabAccount: 'Account & Credits',
		authRequiredBanner: 'Sign in or register to use the studio tools.',
		username: 'Username',
		email: 'Email',
		password: 'Password',
		clientSecret: 'Access Key',
		adminKeyOptional: 'Access Key (optional)',
		loginBtn: 'Sign In',
		registerBtn: 'Register Free Account',
		selectImage: 'Select Image',
		selectVideo: 'Select Video (MP4/WebM)',
		targetFormat: 'Target Format',
		quality: 'Quality (1-100)',
		width: 'Width (px)',
		height: 'Height (px)',
		convertNow: 'Convert Image Now',
		convertBatchZip: 'Convert Batch to ZIP',
		processEcommerce: 'Generate E-Commerce Kit (Thumb + ZIP)',
		extractVideoThumb: 'Extract Video Thumbnail',
		applyGimpCrop: 'Apply 4-Edge Crop',
		removeBgLocal: 'Remove Transparent Background',
		generateContextualBg: 'Generate AI Contextual Background',
		mergeVideoImage: 'Merge Video + Image Thumbnail',
		contextPromptLabel: 'Describe the desired background scene...',
		syncPresetsBtn: 'Sync Portals',
		loadPresetsBtn: 'Refresh Portals',
		refreshQueueBtn: 'Refresh Status',
		enqueueJobBtn: 'Enqueue Priority Job',
		checkoutStripeBtn: 'Subscribe Now',
		buyCreditsBtn: 'Buy Credits',
		consumeCreditTestBtn: 'Test Consume 1 Credit',
		grantCreditsAdminBtn: 'Add Credits',
		downloadResult: 'Download file',
		resultPreview: 'Result Preview',
		processing: 'Processing...',
		serviceCostsTitle: 'Credit Cost Table per Service',
		regionalOffersTitle: 'Plans & Credit Packs',
		creditLedgerTitle: 'Credit Ledger',
		continueWithGoogle: 'Continue with Google',
		continueWithFacebook: 'Continue with Facebook',
		orSecureLogin: 'or use secure login',
		identifierLabel: 'Username or Email',
		confirmPassword: 'Confirm Password',
		passwordStrength: 'Password strength',
		weak: 'Weak',
		medium: 'Medium',
		strong: 'Strong',
		switchToRegister: "Don't have an account? Create secure account",
		switchToLogin: 'Already have an account? Sign in',
		socialPendingMsg: 'Social sign-in is being configured. Please try again shortly or use your email and password.',
		menuMainGroup: 'Studio & Production',
		menuPlatformGroup: 'Platform & Account',
		secureLoginTitle: 'Sign in to your account',
		secureRegisterTitle: 'Create secure account (10 free credits)',
		canvaHeadline: 'What will you create today?',
		searchPlaceholder: 'Search tools, formats (.ico, webp, avif) or marketplaces (Amazon, Shopify)...',
		upgradePaidCta: 'Upgrade to Paid (Priority 9)',
		railCreate: 'Create',
		railHome: 'Home',
		railFormat: 'Format Converter',
		railEcommerce: 'E-Commerce',
		railCrop: 'Crop',
		railAi: 'Remove Background',
		railThumbnails: 'Thumbnails',
		railFlyers: 'Flyers',
		railSocialMedia: 'Social Media',
		railPresets: 'Presets',
		railQueue: 'Queue',
		railBilling: 'Plans',
		railAccount: 'Account',
		railPrivacy: 'Privacy',
		exploreToolsTitle: 'Explore tools',
		socialModalTitle: 'Social Sign-In',
		socialModalHint: 'Choose or enter your account to sign in securely.',
		socialContinueBtn: 'Continue with this account',
		backToEditor: '← Back to Editor',
		reopenInEditor: '✂️ Reopen in Editor',
		downloadZipBundle: '📦 Download ZIP Bundle',
		projectEditsBadge: 'Project',
		newProjectBtn: '↻ New project',
		newProjectStartedMsg: 'New open project started (0/4 edits counter).',
		ecomRegionTitle: 'Country / Region',
		ecomPortalsMenuTitle: 'E-Commerce Portals',
		ecomSelectPortalHint: 'Choose a marketplace available in this region',
		ecomNoPortalsInRegion: 'No portals available for this region.',
		ecomViewFormatsBtn: '📐 View portal formats',
		ecomHideFormatsBtn: '✕ Close formats',
		ecomFormatsModalTitle: 'Official Formats & Specifications',
		ecomCustomSize: 'Custom Size',
		ecomProductImageTitle: 'Product Photo & Positioning',
		ecomProductImageHint: 'Drop your image, resize and position it freely. When scaled smaller, a matching contextual background is automatically synthesized under the hood.',
		ecomGenerateFullKit: '🚀 Generate Full Kit',
		ecomGenerateSingle: '✨ Generate Image',
		ecomEditorTitle: 'Position & Resize Editor',
		ecomEditorHint: 'Drag the photo to position or pull the corners to resize.',
		ecomAutoContextBgBadge: '✨ Auto contextual background active',
		ecomScaleLabel: 'Photo scale',
		ecomCenterBtn: '⊕ Center',
		ecomFitBtn: '⛶ Fit frame',
		ecomResetBtn: '↺ Reset',
		ecomRefreshPortals: '🔄 Refresh',
		ecomSyncCatalog: '✨ Sync',
		dropzoneDefaultLabel: 'Drag your image here or click to browse',
		dropzoneDefaultHint: 'Any image format (PNG, JPG, WebP, AVIF, GIF, BMP, ICO, TIFF, TGA, SVG, HEIC...)',
		dropzoneClickOrDrag: 'Click or drag here',
		openInEditorBtn: '✂️ Open in Editor',
		changeFileBtn: '✕ Change',
		protectedPreviewNotice: '🔒 Protected preview — click the Download button to save the file.',
		railLibrary: 'Library',
		libraryTitle: 'My Project Library',
		librarySubtitle: 'Your generated images, edits, and reusable assets organized for future projects.',
		libraryTreeTitle: 'Tree Explorer',
		librarySearchPlaceholder: 'Filter by name, folder or edit...',
		libraryUploadBtn: '⬆️ Upload image to library',
		libraryFreeNotice: '⏳ Free Plan: reduced limit of up to 4 saved items (auto-deleted after 30 days). When a new item exceeds the limit, the marked last item is automatically removed. Upgrade to Pro for persistent storage.',
		libraryProNotice: '♾️ Pro Plan active: your saved items are persistent with no expiration.',
		libraryItemsCount: 'saved items',
		libraryEmptyTitle: 'Your library is empty',
		libraryEmptyHint: 'Generated images and E-commerce kits are automatically organized here, or upload your own images to reuse across projects.',
		libraryDetailsTitle: 'Edit Details',
		librarySelectItemHint: 'Pick an item from the tree on the left to inspect its preview and edit details.',
		libraryUseInProject: '🎨 Use in Project',
		libraryDownloadAsset: '⬇️ Download File',
		libraryDownloadZip: '📦 Download ZIP Bundle',
		libraryDeleteItem: '🗑️ Delete',
		libraryPersistentLabel: 'Persistent (Pro Plan)',
		libraryExpiresInDays: 'Expires in',
		libraryEcommerceZipNote: 'E-commerce Kit: only the final ZIP bundle and a thumbnail of your uploaded image are stored in the library.',
		pickLocalTitle: 'Select your file locally',
		pickLocalHint: 'Drag from your computer or click to browse (any format)',
		pickLibraryTitle: 'Select your file from your MyImgTools library',
		pickLibraryHint: 'Reuse images already saved or generated in your projects',
		ecomFineTuneBtn: '✨ Fine-Tune in Editor',
		ecomApplyFineTuneBtn: '✅ Apply Fine-Tune',
		ecomCancelFineTuneBtn: 'Cancel adjustment',
		libraryEvictionBadge: '⚠️ Last',
		libraryEvictionTooltip: 'This item will be automatically deleted when a new item is added to the project.',
		libraryOwnerHashLabel: 'Exclusive owner hash',
		galleryButton: '🖼️ Gallery',
		galleryProviderLabel: 'Image source',
		galleryModalTitle: 'Image Gallery',
		gallerySearchPlaceholder: 'Search photos, objects or scenes...',
		gallerySearchBtn: 'Search',
		galleryTransparentOnly: 'Transparent background only',
		galleryAutoRemoveBg: 'Automatically remove background on select',
		galleryLoading: 'Searching images...',
		galleryImporting: 'Importing selected image...',
		galleryEmpty: 'No images found for this search.',
		galleryInitialHint: 'Type what you are looking for in any language and click "Search" to load images.',
		galleryLoadMore: 'Load more',
		galleryClose: 'Close',
		galleryNotConfiguredHint: 'Connection error with the gallery right now. Please try again shortly.',
		galleryApplyToLayer: 'Use in layer',
		galleryApplyToBg: 'Use as background',
		autoRemoveBgAllSources: 'Auto remove background (AI, Local, Library & Gallery)',
		localShortBtn: '💻 Local',
		libraryShortBtn: '📚 Library',
		removingBgStatus: 'Automatically removing background...',
		layerRotateTooltip: 'Rotate item',
		layerDeleteTooltip: 'Delete item',
		aiQualityLabel: 'Generation quality',
		aiQualityDraft: '⚡ Draft (Fast)',
		aiQualityPro: '💎 High Quality (Pro)',
		aiQualityProLockedHint: 'Available on Paid plan',
		promptExpandHint: 'Enter for new line · Ctrl+Enter to send',
		mobileMenuLabel: 'Menu',
		mobileCloseMenu: 'Close menu',
		mobileQuickTools: 'Tools',
		mobileAppearance: 'Appearance & Language',
		aiAutoSaveLibraryNote: 'ℹ️ All AI-generated content — whether it turns out right or wrong — is automatically saved to the app Library (AI Creations folder) for you to access anytime.'
	},
	'es-419': {
		brandTagline: 'Estudio de Imágenes, E-commerce e IA',
		detectedLocale: 'Localidad detectada',
		themeDark: 'Oscuro',
		themeLight: 'Claro',
		themeLinkedHint: 'Tema guardado en tu cuenta',
		signIn: 'Iniciar sesión',
		signUp: 'Crear cuenta',
		signOut: 'Salir',
		guestMode: 'Invitado',
		credits: 'Créditos',
		plan: 'Plan',
		priority: 'Prioridad',
		heroTitle: 'Produce recursos de e-commerce y convierte formatos en segundos',
		heroSubtitle: 'Estudio creativo ultrarrápido para e-commerce, conversión de formatos, recorte y diseño con IA.',
		primaryActionConverter: 'Cambiar Formato de Imagen',
		primaryActionConverterDesc: 'PNG, JPG, WebP, AVIF, BMP, GIF, TIFF, TGA e .ICO multitamaño + lote ZIP.',
		primaryActionEcommerce: 'Producción E-commerce',
		primaryActionEcommerceDesc: 'Redimensionado, optimización, miniatura y paquete ZIP listos para publicar.',
		primaryActionCrop: 'Recorte 4 Bordes (Editor)',
		primaryActionCropDesc: 'Recorte simultáneo en Izquierda, Derecha, Arriba y Abajo + tamaño opcional.',
		primaryActionAi: 'Estudio IA',
		primaryActionAiDesc: 'Fondo transparente, escenarios contextuales con IA y miniaturas de video.',
		tabConverter: 'Cambio de Formato',
		tabEcommerce: 'E-commerce y Video',
		tabCrop: 'Editor de Recorte',
		tabAi: 'Estudio IA',
		tabPresets: 'Presets y Portales',
		tabQueue: 'Cola',
		tabBilling: 'Planes y Suscripción',
		tabAccount: 'Cuenta y Créditos',
		authRequiredBanner: 'Inicia sesión o crea una cuenta para usar las herramientas del estudio.',
		username: 'Usuario',
		email: 'Correo electrónico',
		password: 'Contraseña',
		clientSecret: 'Clave de acceso',
		adminKeyOptional: 'Clave de acceso (opcional)',
		loginBtn: 'Iniciar sesión',
		registerBtn: 'Registrar Usuario Free',
		selectImage: 'Seleccionar Imagen',
		selectVideo: 'Seleccionar Video (MP4/WebM)',
		targetFormat: 'Formato de Destino',
		quality: 'Calidad (1-100)',
		width: 'Ancho (px)',
		height: 'Alto (px)',
		convertNow: 'Convertir Imagen Ahora',
		convertBatchZip: 'Convertir Lote a ZIP',
		processEcommerce: 'Generar Kit E-commerce (Miniatura + ZIP)',
		extractVideoThumb: 'Extraer Miniatura de Video',
		applyGimpCrop: 'Aplicar Recorte 4 Bordes',
		removeBgLocal: 'Quitar Fondo Transparente',
		generateContextualBg: 'Generar Fondo Contextual con IA',
		mergeVideoImage: 'Combinar Video + Imagen en Miniatura',
		contextPromptLabel: 'Describe el escenario de fondo deseado...',
		syncPresetsBtn: 'Sincronizar Portales',
		loadPresetsBtn: 'Actualizar Portales',
		refreshQueueBtn: 'Actualizar Estado',
		enqueueJobBtn: 'Encolar Trabajo Prioritario',
		checkoutStripeBtn: 'Suscribirse Ahora',
		buyCreditsBtn: 'Comprar Créditos',
		consumeCreditTestBtn: 'Probar Consumo de 1 Crédito',
		grantCreditsAdminBtn: 'Agregar Créditos',
		downloadResult: 'Descargar archivo',
		resultPreview: 'Vista Previa del Resultado',
		processing: 'Procesando...',
		serviceCostsTitle: 'Tabla de Costos en Créditos por Servicio',
		regionalOffersTitle: 'Planes y Paquetes de Créditos',
		creditLedgerTitle: 'Extracto de Créditos',
		continueWithGoogle: 'Continuar con Google',
		continueWithFacebook: 'Continuar con Facebook',
		orSecureLogin: 'o usa tu inicio de sesión seguro',
		identifierLabel: 'Usuario o Correo',
		confirmPassword: 'Confirmar Contraseña',
		passwordStrength: 'Seguridad de contraseña',
		weak: 'Débil',
		medium: 'Media',
		strong: 'Fuerte',
		switchToRegister: '¿No tienes cuenta? Crear cuenta segura',
		switchToLogin: '¿Ya tienes cuenta? Iniciar sesión',
		socialPendingMsg: 'Inicio social en configuración. Inténtalo de nuevo en unos momentos o usa tu correo y contraseña.',
		menuMainGroup: 'Estudio y Producción',
		menuPlatformGroup: 'Plataforma y Cuenta',
		secureLoginTitle: 'Acceder a tu cuenta',
		secureRegisterTitle: 'Crear cuenta segura (10 créditos gratis)',
		canvaHeadline: '¿Qué vamos a crear hoy?',
		searchPlaceholder: 'Busca herramientas, formatos (.ico, webp, avif) o marketplaces (Mercado Libre, Shopee)...',
		upgradePaidCta: 'Activar Paid (Prioridad 9)',
		railCreate: 'Crear',
		railHome: 'Inicio',
		railFormat: 'Cambio de Formato',
		railEcommerce: 'E-commerce',
		railCrop: 'Recorte',
		railAi: 'Quitar Fondo',
		railThumbnails: 'Miniaturas',
		railFlyers: 'Flyers',
		railSocialMedia: 'Redes Sociales',
		railPresets: 'Presets',
		railQueue: 'Cola',
		railBilling: 'Planes',
		railAccount: 'Cuenta',
		railPrivacy: 'Privacidad',
		exploreToolsTitle: 'Explorar herramientas',
		socialModalTitle: 'Inicio Social',
		socialModalHint: 'Elige o ingresa tu cuenta para iniciar sesión con seguridad.',
		socialContinueBtn: 'Entrar con esta cuenta',
		backToEditor: '← Volver al Editor',
		reopenInEditor: '✂️ Reabrir en el Editor',
		downloadZipBundle: '📦 Descargar Paquete ZIP',
		projectEditsBadge: 'Proyecto',
		newProjectBtn: '↻ Nuevo proyecto',
		newProjectStartedMsg: 'Nuevo proyecto abierto iniciado (contador 0/4 cambios).',
		ecomRegionTitle: 'País / Región',
		ecomPortalsMenuTitle: 'Portales de E-commerce',
		ecomSelectPortalHint: 'Elige una empresa disponible en esta región',
		ecomNoPortalsInRegion: 'No hay portales disponibles para esta región.',
		ecomViewFormatsBtn: '📐 Ver formatos del portal',
		ecomHideFormatsBtn: '✕ Cerrar formatos',
		ecomFormatsModalTitle: 'Formatos y Especificaciones Oficiales',
		ecomCustomSize: 'Tamaño Personalizado',
		ecomProductImageTitle: 'Foto del Producto y Posición',
		ecomProductImageHint: 'Arrastra la imagen, redimensiona y ubícala en el lienzo. Si reduces mucho la foto, el sistema genera automáticamente un fondo contextual acorde al fondo original.',
		ecomGenerateFullKit: '🚀 Generar Kit Completo',
		ecomGenerateSingle: '✨ Generar Imagen',
		ecomEditorTitle: 'Editor de Posición y Tamaño',
		ecomEditorHint: 'Arrastra la foto para moverla o tira de las esquinas para redimensionar.',
		ecomAutoContextBgBadge: '✨ Fondo contextual automático activo',
		ecomScaleLabel: 'Tamaño de la foto',
		ecomCenterBtn: '⊕ Centrar',
		ecomFitBtn: '⛶ Ajustar',
		ecomResetBtn: '↺ Restablecer',
		ecomRefreshPortals: '🔄 Actualizar',
		ecomSyncCatalog: '✨ Sincronizar',
		dropzoneDefaultLabel: 'Arrastra tu imagen aquí o haz clic para seleccionar',
		dropzoneDefaultHint: 'Cualquier formato de imagen (PNG, JPG, WebP, AVIF, GIF, BMP, ICO, TIFF, TGA, SVG, HEIC...)',
		dropzoneClickOrDrag: 'Haz clic o arrastra aquí',
		openInEditorBtn: '✂️ Abrir en el Editor',
		changeFileBtn: '✕ Cambiar',
		protectedPreviewNotice: '🔒 Vista previa protegida — usa el botón Descargar para obtener el archivo.',
		railLibrary: 'Biblioteca',
		libraryTitle: 'Mi Biblioteca de Proyectos',
		librarySubtitle: 'Tus imágenes generadas, cambios y archivos listos para reutilizar en nuevos proyectos.',
		libraryTreeTitle: 'Navegador en Árbol',
		librarySearchPlaceholder: 'Filtrar por nombre, carpeta o cambio...',
		libraryUploadBtn: '⬆️ Subir imagen a la biblioteca',
		libraryFreeNotice: '⏳ Plan Free: límite reducido de hasta 4 elementos guardados (eliminados en hasta 30 días). Al agregar un nuevo elemento por encima del límite, el último elemento marcado se elimina automáticamente. Pasa al Plan Pro para datos persistentes.',
		libraryProNotice: '♾️ Plan Pro activo: tus proyectos e imágenes permanecen guardados de forma persistente (sin vencimiento).',
		libraryItemsCount: 'elementos guardados',
		libraryEmptyTitle: 'Tu biblioteca aún está vacía',
		libraryEmptyHint: 'Todas las imágenes y kits de E-commerce que generes aparecerán organizados aquí automáticamente, o puedes subir tus propias imágenes para usarlas en proyectos.',
		libraryDetailsTitle: 'Detalles del Cambio',
		librarySelectItemHint: 'Selecciona un elemento del árbol a la izquierda para ver su vista previa y detalles del cambio.',
		libraryUseInProject: '🎨 Usar en Proyecto',
		libraryDownloadAsset: '⬇️ Descargar Archivo',
		libraryDownloadZip: '📦 Descargar Paquete ZIP',
		libraryDeleteItem: '🗑️ Eliminar',
		libraryPersistentLabel: 'Persistente (Plan Pro)',
		libraryExpiresInDays: 'Expira en',
		libraryEcommerceZipNote: 'Kit E-commerce: solo se guarda el paquete ZIP final y una miniatura de la imagen enviada por ti.',
		pickLocalTitle: 'Selecciona tu archivo localmente',
		pickLocalHint: 'Arrastra desde tu equipo o haz clic para elegir (cualquier formato)',
		pickLibraryTitle: 'Selecciona tu archivo desde tu biblioteca de MyImgTools',
		pickLibraryHint: 'Reutiliza imágenes ya guardadas o generadas en tus proyectos',
		ecomFineTuneBtn: '✨ Ajuste Fino en el Editor',
		ecomApplyFineTuneBtn: '✅ Aplicar Ajuste Fino',
		ecomCancelFineTuneBtn: 'Cancelar ajuste',
		libraryEvictionBadge: '⚠️ Último',
		libraryEvictionTooltip: 'Este elemento se eliminará automáticamente cuando se agregue un nuevo elemento al proyecto.',
		libraryOwnerHashLabel: 'Hash exclusivo del propietario',
		galleryButton: '🖼️ Galería',
		galleryProviderLabel: 'Banco de imágenes',
		galleryModalTitle: 'Galería de Imágenes',
		gallerySearchPlaceholder: 'Buscar fotos, objetos o escenarios...',
		gallerySearchBtn: 'Buscar',
		galleryTransparentOnly: 'Solo fondo transparente',
		galleryAutoRemoveBg: 'Quitar fondo automáticamente al seleccionar',
		galleryLoading: 'Buscando imágenes...',
		galleryImporting: 'Importando imagen seleccionada...',
		galleryEmpty: 'No se encontraron imágenes para esta búsqueda.',
		galleryInitialHint: 'Escribe lo que buscas en cualquier idioma y haz clic en "Buscar" para cargar las imágenes.',
		galleryLoadMore: 'Cargar más',
		galleryClose: 'Cerrar',
		galleryNotConfiguredHint: 'Error de conexión con la galería en este momento. Inténtalo de nuevo en unos instantes.',
		galleryApplyToLayer: 'Usar en la capa',
		galleryApplyToBg: 'Usar como fondo',
		autoRemoveBgAllSources: 'Quitar fondo automáticamente (IA, Local, Biblioteca y Galería)',
		localShortBtn: '💻 Local',
		libraryShortBtn: '📚 Biblioteca',
		removingBgStatus: 'Quitando fondo automáticamente...',
		layerRotateTooltip: 'Girar elemento',
		layerDeleteTooltip: 'Eliminar elemento',
		aiQualityLabel: 'Calidad de generación',
		aiQualityDraft: '⚡ Borrador (Rápido)',
		aiQualityPro: '💎 Alta Calidad (Pro)',
		aiQualityProLockedHint: 'Disponible en el plan Paid',
		promptExpandHint: 'Enter para nueva línea · Ctrl+Enter para enviar',
		mobileMenuLabel: 'Menú',
		mobileCloseMenu: 'Cerrar menú',
		mobileQuickTools: 'Herramientas',
		mobileAppearance: 'Apariencia e Idioma',
		aiAutoSaveLibraryNote: 'ℹ️ Todo el contenido generado por IA — salga bien o mal — se guarda automáticamente en la Biblioteca de la app (carpeta Creaciones IA) para que puedas acceder cuando quieras.'
	}
};
