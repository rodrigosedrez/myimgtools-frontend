import { buildLocalizedUrl, type SectionKey, type SupportedLocale, type UrlLangSlug } from './i18n';

export const SITE_ORIGIN = 'https://myimgtools.net';
export const SITE_NAME = 'MyImgTools';
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/brand-app-icon.png`;

export interface SeoMetadata {
	title: string;
	description: string;
	keywords: string;
	canonicalUrl: string;
	robots: string;
	ogLocale: string;
	ogLocaleAlternates: string[];
	hreflangs: { lang: string; href: string }[];
	jsonLd: Record<string, unknown>[];
}

const PRIVATE_SECTIONS: Set<SectionKey> = new Set(['conta', 'biblioteca', 'configuracoes']);

const SECTION_SEO: Record<
	SupportedLocale,
	Record<SectionKey, { title: string; description: string; keywords: string; breadcrumb: string }>
> = {
	'pt-BR': {
		inicio: {
			title: 'MyImgTools — Estúdio Online de Imagens, E-commerce, Thumbnails & Flyers com IA',
			description:
				'Converta formatos de imagem (PNG, JPG, WebP, AVIF, ICO), prepare fotos para e-commerce, remova fundos com IA e crie thumbnails e flyers editáveis em camadas.',
			keywords:
				'editor de imagens online, converter imagem webp avif ico, remover fundo ia, fotos e-commerce mercado livre shopee, criar thumbnail, criar flyer ia',
			breadcrumb: 'Início'
		},
		formatos: {
			title: 'Conversor de Formatos de Imagem (PNG, JPG, WebP, AVIF, ICO) | MyImgTools',
			description:
				'Converta imagens em segundos para PNG, JPG, WebP, AVIF, BMP, GIF, TIFF, TGA e .ICO multi-resolução ou gere lotes compactados em ZIP com qualidade ajustável.',
			keywords: 'conversor de imagem online, converter png para webp, converter para ico, avif, lote zip',
			breadcrumb: 'Troca de Formato'
		},
		ecommerce: {
			title: 'Editor de Fotos para E-commerce (Mercado Livre, Shopee, Amazon) | MyImgTools',
			description:
				'Prepare fotos de produtos nos tamanhos oficiais de Mercado Livre, Shopee, Amazon e outros marketplaces com redimensionamento inteligente e fundo contextual.',
			keywords: 'fotos para ecommerce, tamanho imagem mercado livre, foto produto shopee, fotos amazon',
			breadcrumb: 'E-commerce'
		},
		recorte: {
			title: 'Editor de Recorte de Imagens 4 Bordas com Réguas | MyImgTools',
			description:
				'Recorte imagens com precisão milimétrica simultaneamente nos 4 lados com réguas interativas, regra dos terços e redimensionamento opcional.',
			keywords: 'cortar imagem online, recortar foto com precisão, editor de recorte, redimensionar imagem',
			breadcrumb: 'Recorte'
		},
		'ia-studio': {
			title: 'IA Studio — Remover Fundo Transparente e Cenários com IA | MyImgTools',
			description:
				'Remova o fundo de fotos deixando transparência real para logos e produtos, ou gere novos cenários contextuais profissionais usando inteligência artificial.',
			keywords: 'remover fundo imagem transparente, fundo png transparente, criar cenário produto ia',
			breadcrumb: 'IA Studio'
		},
		thumbnails: {
			title: 'Criador de Thumbnails em Camadas com IA (YouTube, Reels, 1:1) | MyImgTools',
			description:
				'Crie thumbnails chamativas para YouTube, Reels e Shorts separadas em camadas editáveis com IA, textos estilizados e extração rápida de capa de vídeo.',
			keywords: 'criar thumbnail youtube ia, capa de video, thumbnail reels shorts, editor de camadas',
			breadcrumb: 'Thumbnails'
		},
		flyers: {
			title: 'Criador de Flyers e Cartazes em Camadas com IA | MyImgTools',
			description:
				'Descreva seu flyer promocional e receba fundo, imagens, selos e textos em camadas independentes com 12 fontes profissionais prontas para editar e baixar.',
			keywords: 'criar flyer online ia, criador de cartaz promocional, panfleto digital editável, design com ia',
			breadcrumb: 'Flyers'
		},
		'social-midia': {
			title: 'Estúdio Social Mídia com IA (Posts, Áudio, Música e Vídeo Curto) | MyImgTools',
			description:
				'Crie posts, Reels e vídeos curtos em camadas com locução por IA, troca de voz, músicas gratuitas e edição de tempo por trilha.',
			keywords: 'criar post social media ia, audio ia texto, video curto ia, editor reels tiktok online',
			breadcrumb: 'Social Mídia'
		},
		biblioteca: {
			title: 'Minha Biblioteca de Projetos | MyImgTools',
			description: 'Acesse suas imagens salvas, kits de e-commerce e criações prontas para reutilizar.',
			keywords: 'biblioteca de imagens, meus projetos',
			breadcrumb: 'Biblioteca'
		},
		presets: {
			title: 'Formatos de Portais | MyImgTools',
			description: 'Especificações de formatos e dimensões para marketplaces.',
			keywords: 'formatos e-commerce',
			breadcrumb: 'Formatos'
		},
		planos: {
			title: 'Planos e Créditos Regionais | MyImgTools',
			description:
				'Conheça os planos Free, Pro e pacotes de créditos com preços regionais adaptados para Brasil, Estados Unidos e América Latina.',
			keywords: 'planos myimgtools, créditos edição imagem ia, assinatura estúdio imagens',
			breadcrumb: 'Planos'
		},
		conta: {
			title: 'Minha Conta e Extrato | MyImgTools',
			description: 'Gerencie sua conta, senha, conexões sociais e histórico de créditos.',
			keywords: 'conta myimgtools, extrato de créditos',
			breadcrumb: 'Conta'
		},
		privacidade: {
			title: 'Política de Privacidade (LGPD) | MyImgTools',
			description: 'Saiba como o MyImgTools protege seus dados pessoais, arquivos processados, cookies e direitos previstos na LGPD.',
			keywords: 'política de privacidade myimgtools, lgpd, proteção de dados',
			breadcrumb: 'Privacidade'
		},
		termos: {
			title: 'Termos de Uso | MyImgTools',
			description: 'Consulte os Termos de Uso, regras de créditos, assinaturas, propriedade intelectual e retenção de arquivos do MyImgTools.',
			keywords: 'termos de uso myimgtools, condições de serviço',
			breadcrumb: 'Termos de Uso'
		},
		faq: {
			title: 'Perguntas Frequentes (FAQ) | MyImgTools',
			description: 'Tire dúvidas sobre créditos, formatos de e-commerce, remoção de fundo com IA, planos, cancelamento e retenção de arquivos.',
			keywords: 'faq myimgtools, dúvidas frequentes, ajuda edição de imagem ia',
			breadcrumb: 'FAQ'
		},
		contato: {
			title: 'Contato e Suporte | MyImgTools',
			description: 'Entre em contato com a equipe do MyImgTools para suporte técnico, dúvidas sobre planos, parcerias ou privacidade.',
			keywords: 'contato myimgtools, suporte técnico',
			breadcrumb: 'Contato'
		},
		configuracoes: {
			title: 'Configurações do Administrador | MyImgTools',
			description: 'Painel restrito de administração do MyImgTools.',
			keywords: 'admin',
			breadcrumb: 'Configurações'
		}
	},
	'en-US': {
		inicio: {
			title: 'MyImgTools — Online AI Image Studio for E-Commerce, Thumbnails & Flyers',
			description:
				'Convert image formats (PNG, JPG, WebP, AVIF, ICO), prepare marketplace product photos, remove backgrounds with AI, and design layered thumbnails and flyers.',
			keywords:
				'online image studio, image format converter, ai background remover, ecommerce product photos, youtube thumbnail maker, ai flyer maker',
			breadcrumb: 'Home'
		},
		formatos: {
			title: 'Image Format Converter (PNG, JPG, WebP, AVIF, ICO) | MyImgTools',
			description:
				'Convert images fast into PNG, JPG, WebP, AVIF, BMP, GIF, TIFF, TGA and multi-size .ICO icons, or export multi-format ZIP bundles in one click.',
			keywords: 'image converter online, png to webp, convert to ico, avif converter, batch image zip',
			breadcrumb: 'Formats'
		},
		ecommerce: {
			title: 'E-Commerce Product Photo Studio (Amazon, Shopify, Etsy) | MyImgTools',
			description:
				'Resize, position and optimize product photos to official Amazon, Shopify, eBay and Etsy dimensions with automatic contextual background fill.',
			keywords: 'ecommerce image resizer, amazon product photos, shopify image optimizer, marketplace photo kit',
			breadcrumb: 'E-Commerce'
		},
		recorte: {
			title: 'Precision 4-Edge Image Crop Editor with Rulers | MyImgTools',
			description:
				'Trim images simultaneously from Left, Right, Top and Bottom with interactive pixel rulers, rule-of-thirds overlay and optional resizing.',
			keywords: 'crop image online, precision image trim, 4-edge crop tool, resize photo',
			breadcrumb: 'Cut'
		},
		'ia-studio': {
			title: 'AI Studio — Transparent Background Remover & AI Scenes | MyImgTools',
			description:
				'Remove backgrounds with true alpha transparency for logos and products, or generate studio-grade contextual backgrounds using AI.',
			keywords: 'remove background transparent png, ai product background, studio scene generator',
			breadcrumb: 'AI Studio'
		},
		thumbnails: {
			title: 'AI Layered Thumbnail Maker (YouTube 16:9, Reels 9:16, 1:1) | MyImgTools',
			description:
				'Design high-CTR thumbnails factored into editable AI layers with styled typography, background cutout and fast video frame extraction.',
			keywords: 'ai thumbnail maker, youtube thumbnail editor, reels cover creator, video frame extractor',
			breadcrumb: 'Thumbnails'
		},
		flyers: {
			title: 'AI Layered Flyer & Poster Maker | MyImgTools',
			description:
				'Describe your promotional flyer and get separate editable layers for backgrounds, visuals, badges and headlines with 12 professional fonts.',
			keywords: 'ai flyer maker, online poster creator, layered flyer editor, promotional design ai',
			breadcrumb: 'Flyers'
		},
		'social-midia': {
			title: 'AI Social Media Studio (Posts, Voiceover, Music & Short Video) | MyImgTools',
			description:
				'Create layered social posts, Reels and short videos with AI text-to-speech, voice changer, royalty-free music and multi-track timing.',
			keywords: 'social media studio ai, ai voiceover, short video generator ai, reels tiktok editor',
			breadcrumb: 'Social Media'
		},
		biblioteca: {
			title: 'My Project Library | MyImgTools',
			description: 'Manage your generated images, e-commerce bundles and reusable assets.',
			keywords: 'image library, my projects',
			breadcrumb: 'Library'
		},
		presets: {
			title: 'Portal Formats | MyImgTools',
			description: 'Official marketplace image specifications.',
			keywords: 'ecommerce formats',
			breadcrumb: 'Formats'
		},
		planos: {
			title: 'Plans & Regional Pricing | MyImgTools',
			description:
				'Compare Free, Paid priority plans and credit packs with localized pricing for US, Brazil and Latin America.',
			keywords: 'myimgtools pricing, ai image credits, design studio plans',
			breadcrumb: 'Plans'
		},
		conta: {
			title: 'Account & Usage | MyImgTools',
			description: 'Manage your account security, linked logins and credit history.',
			keywords: 'account settings, credit history',
			breadcrumb: 'Account'
		},
		privacidade: {
			title: 'Privacy Policy (GDPR / CCPA) | MyImgTools',
			description: 'Learn how MyImgTools protects your personal data, uploaded media, cookies and privacy rights under GDPR and CCPA.',
			keywords: 'myimgtools privacy policy, gdpr, ccpa, data protection',
			breadcrumb: 'Privacy Policy'
		},
		termos: {
			title: 'Terms of Service | MyImgTools',
			description: 'Review MyImgTools Terms of Service, credit usage, subscriptions, intellectual property and library retention policies.',
			keywords: 'myimgtools terms of service, user agreement',
			breadcrumb: 'Terms of Service'
		},
		faq: {
			title: 'Frequently Asked Questions (FAQ) | MyImgTools',
			description: 'Find answers about credits, e-commerce photo packs, AI background removal, billing plans and file retention.',
			keywords: 'myimgtools faq, help center, ai image studio questions',
			breadcrumb: 'FAQ'
		},
		contato: {
			title: 'Contact & Support | MyImgTools',
			description: 'Reach the MyImgTools team for technical support, billing inquiries, partnerships or privacy requests.',
			keywords: 'contact myimgtools, customer support',
			breadcrumb: 'Contact'
		},
		configuracoes: {
			title: 'Admin Settings | MyImgTools',
			description: 'Restricted MyImgTools administrator panel.',
			keywords: 'admin',
			breadcrumb: 'Settings'
		}
	},
	'es-419': {
		inicio: {
			title: 'MyImgTools — Estudio Online de Imágenes, E-commerce, Miniaturas y Flyers con IA',
			description:
				'Convierte formatos de imagen (PNG, JPG, WebP, AVIF, ICO), prepara fotos para e-commerce, quita fondos con IA y crea miniaturas y flyers en capas.',
			keywords:
				'editor de imágenes online, convertir imagen webp avif ico, quitar fondo ia, fotos ecommerce mercado libre, crear miniatura, crear flyer ia',
			breadcrumb: 'Inicio'
		},
		formatos: {
			title: 'Conversor de Formatos de Imagen (PNG, JPG, WebP, AVIF, ICO) | MyImgTools',
			description:
				'Convierte imágenes al instante a PNG, JPG, WebP, AVIF, BMP, GIF, TIFF, TGA e .ICO multitamaño o genera lotes ZIP con calidad ajustable.',
			keywords: 'conversor de imágenes online, convertir png a webp, convertir a ico, avif, lote zip',
			breadcrumb: 'Formatos'
		},
		ecommerce: {
			title: 'Editor de Fotos para E-commerce (Mercado Libre, Amazon, Shopee) | MyImgTools',
			description:
				'Prepara fotos de productos en las medidas oficiales de Mercado Libre, Amazon, Linio y Shopify con redimensionado inteligente y fondo contextual.',
			keywords: 'fotos para ecommerce, tamaño imagen mercado libre, fotos productos amazon, kit ecommerce',
			breadcrumb: 'E-commerce'
		},
		recorte: {
			title: 'Editor de Recorte de Imágenes 4 Bordes con Reglas | MyImgTools',
			description:
				'Recorta imágenes con precisión simultáneamente en los 4 bordes con reglas interactivas, regla de tercios y redimensionado opcional.',
			keywords: 'recortar imagen online, cortar foto con precisión, editor de recorte',
			breadcrumb: 'Recorte'
		},
		'ia-studio': {
			title: 'Estudio IA — Quitar Fondo Transparente y Escenarios con IA | MyImgTools',
			description:
				'Elimina el fondo dejando transparencia real para logos y productos, o genera nuevos escenarios profesionales con inteligencia artificial.',
			keywords: 'quitar fondo imagen transparente, fondo png transparente, generar fondo producto ia',
			breadcrumb: 'Estudio IA'
		},
		thumbnails: {
			title: 'Creador de Miniaturas en Capas con IA (YouTube, Reels, 1:1) | MyImgTools',
			description:
				'Crea miniaturas llamativas para YouTube, Reels y Shorts separadas en capas editables con IA, textos estilizados y extracción de fotogramas.',
			keywords: 'crear miniatura youtube ia, portada de video, miniaturas reels shorts',
			breadcrumb: 'Miniaturas'
		},
		flyers: {
			title: 'Creador de Flyers y Carteles en Capas con IA | MyImgTools',
			description:
				'Describe tu flyer promocional y obtén fondo, imágenes, insignias y textos en capas editables con 12 fuentes profesionales listas para descargar.',
			keywords: 'crear flyer online ia, creador de carteles, volante digital editable, diseño con ia',
			breadcrumb: 'Flyers'
		},
		'social-midia': {
			title: 'Estudio de Redes Sociales con IA (Posts, Audio, Música y Video Corto) | MyImgTools',
			description:
				'Crea posts, Reels y videos cortos en capas con voz por IA, cambio de voz, música libre de derechos y control de tiempo por pista.',
			keywords: 'crear post redes sociales ia, audio ia texto, video corto ia, editor reels tiktok',
			breadcrumb: 'Redes Sociales'
		},
		biblioteca: {
			title: 'Mi Biblioteca de Proyectos | MyImgTools',
			description: 'Accede a tus imágenes guardadas, kits de e-commerce y recursos reutilizables.',
			keywords: 'biblioteca de imágenes, mis proyectos',
			breadcrumb: 'Biblioteca'
		},
		presets: {
			title: 'Formatos de Portales | MyImgTools',
			description: 'Especificaciones oficiales de formatos para marketplaces.',
			keywords: 'formatos ecommerce',
			breadcrumb: 'Formatos'
		},
		planos: {
			title: 'Planes y Créditos Regionales | MyImgTools',
			description:
				'Conoce los planes Free, Paid y paquetes de créditos con precios regionales adaptados para Latinoamérica, Brasil y Estados Unidos.',
			keywords: 'planes myimgtools, créditos edición imagen ia, precios estudio imágenes',
			breadcrumb: 'Planes'
		},
		conta: {
			title: 'Mi Cuenta y Extracto | MyImgTools',
			description: 'Administra tu cuenta, contraseña, accesos sociales e historial de créditos.',
			keywords: 'cuenta myimgtools, historial de créditos',
			breadcrumb: 'Cuenta'
		},
		privacidade: {
			title: 'Política de Privacidad | MyImgTools',
			description: 'Conoce cómo MyImgTools protege tus datos personales, archivos procesados, cookies y derechos de privacidad en Latinoamérica y España.',
			keywords: 'política de privacidad myimgtools, protección de datos',
			breadcrumb: 'Privacidad'
		},
		termos: {
			title: 'Términos de Uso | MyImgTools',
			description: 'Consulta los Términos de Uso, reglas de créditos, suscripciones, propiedad intelectual y retención de archivos en MyImgTools.',
			keywords: 'términos de uso myimgtools, condiciones del servicio',
			breadcrumb: 'Términos de Uso'
		},
		faq: {
			title: 'Preguntas Frecuentes (FAQ) | MyImgTools',
			description: 'Resuelve dudas sobre créditos, packs de fotos para e-commerce, eliminación de fondo con IA, planes y conservación de archivos.',
			keywords: 'faq myimgtools, preguntas frecuentes, ayuda estudio ia',
			breadcrumb: 'FAQ'
		},
		contato: {
			title: 'Contacto y Soporte | MyImgTools',
			description: 'Comunícate con el equipo de MyImgTools para soporte técnico, consultas sobre planes, alianzas o privacidad.',
			keywords: 'contacto myimgtools, soporte técnico',
			breadcrumb: 'Contacto'
		},
		configuracoes: {
			title: 'Configuración de Administrador | MyImgTools',
			description: 'Panel restringido de administración de MyImgTools.',
			keywords: 'admin',
			breadcrumb: 'Configuración'
		}
	}
};

function localeToOgLocale(locale: SupportedLocale): string {
	switch (locale) {
		case 'pt-BR':
			return 'pt_BR';
		case 'es-419':
			return 'es_LA';
		default:
			return 'en_US';
	}
}

export function buildSeoMetadata(
	locale: SupportedLocale,
	langSlug: UrlLangSlug,
	section: SectionKey
): SeoMetadata {
	const entry = SECTION_SEO[locale]?.[section] ?? SECTION_SEO['pt-BR'].inicio;
	const homeEntry = SECTION_SEO[locale]?.inicio ?? SECTION_SEO['pt-BR'].inicio;

	const canonicalPath = buildLocalizedUrl(langSlug, section);
	const canonicalUrl = `${SITE_ORIGIN}${canonicalPath}`;
	const isPrivate = PRIVATE_SECTIONS.has(section);

	const hreflangs = isPrivate
		? []
		: [
				{ lang: 'pt-BR', href: `${SITE_ORIGIN}${buildLocalizedUrl('ptbr', section)}` },
				{ lang: 'en-US', href: `${SITE_ORIGIN}${buildLocalizedUrl('eng', section)}` },
				{ lang: 'es-419', href: `${SITE_ORIGIN}${buildLocalizedUrl('esp', section)}` },
				{ lang: 'x-default', href: `${SITE_ORIGIN}${buildLocalizedUrl('eng', section)}` }
			];

	const ogLocale = localeToOgLocale(locale);
	const ogLocaleAlternates = ['pt_BR', 'en_US', 'es_LA'].filter((l) => l !== ogLocale);

	const breadcrumbItems: Record<string, unknown>[] = [
		{
			'@type': 'ListItem',
			position: 1,
			name: homeEntry.breadcrumb,
			item: `${SITE_ORIGIN}${buildLocalizedUrl(langSlug, 'inicio')}`
		}
	];

	if (section !== 'inicio') {
		breadcrumbItems.push({
			'@type': 'ListItem',
			position: 2,
			name: entry.breadcrumb,
			item: canonicalUrl
		});
	}

	const jsonLd: Record<string, unknown>[] = [
		{
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			name: SITE_NAME,
			url: SITE_ORIGIN,
			inLanguage: ['pt-BR', 'en-US', 'es-419'],
			description: entry.description
		},
		{
			'@context': 'https://schema.org',
			'@type': 'SoftwareApplication',
			name: SITE_NAME,
			applicationCategory: 'DesignApplication',
			operatingSystem: 'Web',
			url: canonicalUrl,
			image: DEFAULT_OG_IMAGE,
			inLanguage: locale,
			description: entry.description,
			offers: {
				'@type': 'Offer',
				price: '0',
				priceCurrency: locale === 'pt-BR' ? 'BRL' : 'USD'
			}
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: breadcrumbItems
		}
	];

	return {
		title: entry.title,
		description: entry.description,
		keywords: entry.keywords,
		canonicalUrl,
		robots: isPrivate
			? 'noindex, nofollow'
			: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
		ogLocale,
		ogLocaleAlternates,
		hreflangs,
		jsonLd
	};
}
