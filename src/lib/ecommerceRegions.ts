import type { PlatformSummaryItem } from './api';
import type { BillingRegion, SupportedLocale } from './i18n';

export type EcommerceRegionFilter = BillingRegion | 'ALL';

export interface PortalRegionalMeta {
	key: string;
	regions: BillingRegion[];
	icon: string;
	labels: Record<SupportedLocale, string>;
	countries: Record<SupportedLocale, string>;
}

const PORTAL_CATALOG_META: PortalRegionalMeta[] = [
	{
		key: 'magalu',
		regions: ['BR'],
		icon: '💙',
		labels: {
			'pt-BR': 'Magalu Marketplace',
			'en-US': 'Magalu Marketplace (Brazil)',
			'es-419': 'Magalu Marketplace (Brasil)'
		},
		countries: {
			'pt-BR': '🇧🇷 Exclusivo Brasil',
			'en-US': '🇧🇷 Brazil only',
			'es-419': '🇧🇷 Solo Brasil'
		}
	},
	{
		key: 'americanas',
		regions: ['BR'],
		icon: '🔴',
		labels: {
			'pt-BR': 'Americanas',
			'en-US': 'Americanas (Brazil)',
			'es-419': 'Americanas (Brasil)'
		},
		countries: {
			'pt-BR': '🇧🇷 Exclusivo Brasil',
			'en-US': '🇧🇷 Brazil only',
			'es-419': '🇧🇷 Solo Brasil'
		}
	},
	{
		key: 'casasbahia',
		regions: ['BR'],
		icon: '🏬',
		labels: {
			'pt-BR': 'Casas Bahia',
			'en-US': 'Casas Bahia (Brazil)',
			'es-419': 'Casas Bahia (Brasil)'
		},
		countries: {
			'pt-BR': '🇧🇷 Exclusivo Brasil',
			'en-US': '🇧🇷 Brazil only',
			'es-419': '🇧🇷 Solo Brasil'
		}
	},
	{
		key: 'mercadolivre',
		regions: ['BR', 'LATAM'],
		icon: '🤝',
		labels: {
			'pt-BR': 'Mercado Livre',
			'en-US': 'Mercado Libre (LatAm)',
			'es-419': 'Mercado Libre'
		},
		countries: {
			'pt-BR': '🇧🇷 Brasil · 🌎 LatAm',
			'en-US': '🇧🇷 Brazil · 🌎 LatAm',
			'es-419': '🇲🇽 🇦🇷 🇨🇴 🇨🇱 🇵🇪 🇧🇷 LatAm'
		}
	},
	{
		key: 'shopee',
		regions: ['BR', 'LATAM'],
		icon: '🧡',
		labels: {
			'pt-BR': 'Shopee Brasil',
			'en-US': 'Shopee (Brazil & LatAm)',
			'es-419': 'Shopee LatAm'
		},
		countries: {
			'pt-BR': '🇧🇷 Brasil · 🌎 México / Colômbia / Chile',
			'en-US': '🇧🇷 Brazil · 🌎 MX / CO / CL',
			'es-419': '🇲🇽 🇨🇴 🇨🇱 🇧🇷 LatAm'
		}
	},
	{
		key: 'nuvemshop',
		regions: ['BR', 'LATAM'],
		icon: '☁️',
		labels: {
			'pt-BR': 'Nuvemshop',
			'en-US': 'Tiendanube / Nuvemshop',
			'es-419': 'Tiendanube'
		},
		countries: {
			'pt-BR': '🇧🇷 Brasil · 🌎 LatAm',
			'en-US': '🇧🇷 Brazil · 🌎 LatAm',
			'es-419': '🇦🇷 🇲🇽 🇨🇴 🇨🇱 🇧🇷 LatAm'
		}
	},
	{
		key: 'falabella',
		regions: ['LATAM'],
		icon: '🟢',
		labels: {
			'pt-BR': 'Falabella',
			'en-US': 'Falabella (LatAm)',
			'es-419': 'Falabella'
		},
		countries: {
			'pt-BR': '🇨🇱 🇵🇪 🇨🇴 América Hispânica',
			'en-US': '🇨🇱 🇵🇪 🇨🇴 Spanish LatAm',
			'es-419': '🇨🇱 Chile · 🇵🇪 Perú · 🇨🇴 Colombia'
		}
	},
	{
		key: 'walmart',
		regions: ['US', 'LATAM'],
		icon: '⭐',
		labels: {
			'pt-BR': 'Walmart Marketplace',
			'en-US': 'Walmart Marketplace',
			'es-419': 'Walmart Marketplace'
		},
		countries: {
			'pt-BR': '🇺🇸 EUA · 🇲🇽 México',
			'en-US': '🇺🇸 United States · 🇲🇽 Mexico',
			'es-419': '🇺🇸 EE. UU. · 🇲🇽 México'
		}
	},
	{
		key: 'etsy',
		regions: ['US'],
		icon: '🧶',
		labels: {
			'pt-BR': 'Etsy',
			'en-US': 'Etsy',
			'es-419': 'Etsy'
		},
		countries: {
			'pt-BR': '🇺🇸 EUA & Global',
			'en-US': '🇺🇸 United States & Global',
			'es-419': '🇺🇸 EE. UU. y Global'
		}
	},
	{
		key: 'ebay',
		regions: ['US'],
		icon: '🏷️',
		labels: {
			'pt-BR': 'eBay',
			'en-US': 'eBay',
			'es-419': 'eBay'
		},
		countries: {
			'pt-BR': '🇺🇸 EUA & Global',
			'en-US': '🇺🇸 United States & Global',
			'es-419': '🇺🇸 EE. UU. y Global'
		}
	},
	{
		key: 'amazon',
		regions: ['US', 'BR', 'LATAM'],
		icon: '📦',
		labels: {
			'pt-BR': 'Amazon',
			'en-US': 'Amazon',
			'es-419': 'Amazon'
		},
		countries: {
			'pt-BR': '🇺🇸 EUA · 🇧🇷 Brasil · 🇲🇽 México',
			'en-US': '🇺🇸 US · 🇧🇷 Brazil · 🇲🇽 Mexico',
			'es-419': '🇺🇸 EE. UU. · 🇲🇽 México · 🇧🇷 Brasil'
		}
	},
	{
		key: 'shopify',
		regions: ['US', 'BR', 'LATAM'],
		icon: '🛍️',
		labels: {
			'pt-BR': 'Shopify',
			'en-US': 'Shopify',
			'es-419': 'Shopify'
		},
		countries: {
			'pt-BR': '🌎 Global (EUA · Brasil · LatAm)',
			'en-US': '🌎 Global (US · Brazil · LatAm)',
			'es-419': '🌎 Global (EE. UU. · LatAm · Brasil)'
		}
	},
	{
		key: 'woocommerce',
		regions: ['US', 'BR', 'LATAM'],
		icon: '🟣',
		labels: {
			'pt-BR': 'WooCommerce',
			'en-US': 'WooCommerce',
			'es-419': 'WooCommerce'
		},
		countries: {
			'pt-BR': '🌎 Global (WordPress)',
			'en-US': '🌎 Global (WordPress)',
			'es-419': '🌎 Global (WordPress)'
		}
	}
];

function normalizeKey(value: string): string {
	return value
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]/g, '');
}

export function getPortalRegionalMeta(portalName: string, platformCode?: string): PortalRegionalMeta {
	const normPortal = normalizeKey(portalName);
	const normCode = normalizeKey(platformCode || '');

	const matched = PORTAL_CATALOG_META.find(
		(m) => normPortal.includes(m.key) || normCode.includes(m.key)
	);
	if (matched) return matched;

	return {
		key: normPortal || 'global',
		regions: ['US', 'BR', 'LATAM'],
		icon: '🏪',
		labels: {
			'pt-BR': portalName,
			'en-US': portalName,
			'es-419': portalName
		},
		countries: {
			'pt-BR': '🌎 Global',
			'en-US': '🌎 Global',
			'es-419': '🌎 Global'
		}
	};
}

export function filterPortalsByRegion(
	platforms: PlatformSummaryItem[],
	regionFilter: EcommerceRegionFilter
): PlatformSummaryItem[] {
	if (regionFilter === 'ALL') return platforms;
	return platforms.filter((p) => {
		const meta = getPortalRegionalMeta(p.portalName, p.platform);
		return meta.regions.includes(regionFilter);
	});
}

export function getRegionLabel(region: EcommerceRegionFilter, locale: SupportedLocale): string {
	if (region === 'BR') {
		return locale === 'en-US' ? '🇧🇷 Brazil' : '🇧🇷 Brasil';
	}
	if (region === 'US') {
		return locale === 'pt-BR' ? '🇺🇸 Estados Unidos' : locale === 'es-419' ? '🇺🇸 Estados Unidos' : '🇺🇸 United States';
	}
	if (region === 'LATAM') {
		return locale === 'pt-BR' ? '🌎 América Latina (ESP)' : locale === 'es-419' ? '🌎 Latinoamérica' : '🌎 Latin America (ES)';
	}
	return locale === 'pt-BR' ? '🌐 Todos os países' : locale === 'es-419' ? '🌐 Todos los países' : '🌐 All countries';
}
