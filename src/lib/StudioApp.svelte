<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { fly, fade, scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import {
		api,
		toUserSafeError,
		type PlatformPresetItem,
		type PlatformSummaryResponse,
		type ProcessedPreviewItem,
		type ProcessedPreviewResult,
		type UserProfile,
		type MergeAccountSummary
	} from '$lib/api';
	import ImageDropzone from '$lib/components/ImageDropzone.svelte';
	import GimpImageEditor from '$lib/components/GimpImageEditor.svelte';
	import CentralLayerStudio from '$lib/components/CentralLayerStudio.svelte';
	import ProtectedPreviewCanvas from '$lib/components/ProtectedPreviewCanvas.svelte';
	import EcommerceCanvasEditor from '$lib/components/EcommerceCanvasEditor.svelte';
	import UserLibraryView from '$lib/components/UserLibraryView.svelte';
	import FlyerStudioEditor from '$lib/components/FlyerStudioEditor.svelte';
	import SocialMediaStudioEditor from '$lib/components/SocialMediaStudioEditor.svelte';
	import AutoGrowPromptBox from '$lib/components/AutoGrowPromptBox.svelte';
	import PrivacyPolicyView from '$lib/components/PrivacyPolicyView.svelte';
	import PublicLegalAndSupportView from '$lib/components/PublicLegalAndSupportView.svelte';
	import AdminSettingsPanel from '$lib/components/AdminSettingsPanel.svelte';
	import OutOfCreditsModal from '$lib/components/OutOfCreditsModal.svelte';
	import ColorPalettePicker from '$lib/components/ColorPalettePicker.svelte';
	import ToneAdjustmentsPanel from '$lib/components/ToneAdjustmentsPanel.svelte';
	import {
		buildClientZipBlob,
		compositeKitImageWithBackground,
		type KitBgMode
	} from '$lib/kitBackgroundCompositor';
	import {
		searchInternalServices,
		type SearchableInternalService
	} from '$lib/internalServiceSearch';
	import { resolveBrowserSafePreview } from '$lib/localThumbnailCache';
	import {
		filterPortalsByRegion,
		getPortalRegionalMeta,
		getRegionLabel,
		type EcommerceRegionFilter
	} from '$lib/ecommerceRegions';
	import {
		buildLocalizedUrl,
		localeToUrlSlug,
		urlSlugToLocale,
		type SectionKey,
		type SupportedLocale,
		type UrlLangSlug
	} from '$lib/i18n';
	import { buildSeoMetadata, DEFAULT_OG_IMAGE, SITE_NAME } from '$lib/seo';
	import {
		appState,
		AI_CYCLE_CREDIT_COST,
		AI_EDITS_PER_CYCLE,
		CONVERTER_EDITS_PER_CYCLE,
		getMultiFilesConverterCreditCost,
		NORMAL_CYCLE_CREDIT_COST,
		NORMAL_EDITS_PER_CYCLE,
		PROJECT_EDITS_PER_CREDIT,
		type BrandTheme
	} from '$lib/stores.svelte';

	export type SectionSlug = SectionKey;

	let {
		langSlug = 'ptbr',
		section = 'inicio'
	}: {
		langSlug: UrlLangSlug;
		section: SectionSlug;
	} = $props();

	let sidebarExpanded = $state(true);
	let mobileMenuOpen = $state(false);
	let createLauncherOpen = $state(false);
	let langMenuOpen = $state(false);
	let quickPaletteOpen = $state(false);
	let quickPaletteQuery = $state('');
	let searchQuery = $state('');
	let categoryFilter = $state<'all' | 'converter' | 'ecommerce' | 'crop' | 'ai' | 'video'>('all');

	// Sincroniza o idioma da aplicação sempre que o segmento /ptbr, /eng ou /esp na URL mudar
	$effect(() => {
		const targetLocale = urlSlugToLocale(langSlug);
		if (targetLocale && appState.locale !== targetLocale) {
			void appState.setLocale(targetLocale, false);
		}
	});

	// --- Auth Landing Screen state ---
	let authMode = $state<'login' | 'register'>('login');
	let mobileAuthExpanded = $state(false);
	let mobileThumbHeaderExpanded = $state(false);
	let currentThumbFormatLabel = $state('YouTube 16:9');
	let socialProviders = $state<{
		devMode: boolean;
		google: { enabled: boolean; liveOAuth: boolean; authorizeUrl: string | null };
		facebook: { enabled: boolean; liveOAuth: boolean; authorizeUrl: string | null };
	} | null>(null);

	let socialModalProvider = $state<'google' | 'facebook' | null>(null);
	let socialEmail = $state('');
	let socialDisplayName = $state('');

	let loginIdentifier = $state('');
	let loginPassword = $state('');
	let regUsername = $state('');
	let regEmail = $state('');
	let regPassword = $state('');
	let regConfirmPassword = $state('');
	let adminKeyInput = $state('');

	let busy = $state(false);
	let statusMessage = $state<string | null>(null);
	let errorMessage = $state<string | null>(null);
	let previewResult = $state<ProcessedPreviewResult | null>(null);
	let activePreviewItem = $state<ProcessedPreviewItem | null>(null);
	let selectedPackFileNames = $state<string[]>([]);
	let packZipFiltering = $state(false);

	function getVariationGroupKey(item: ProcessedPreviewItem): string | null {
		if (item.variationGroupKey) return item.variationGroupKey;
		const fn = item.fileName || '';
		const match = fn.match(/^(.*)_(Top|Middle|Bottom|Left|Center|Right)_(\d+x\d+)/i);
		if (match) return `fallback:${match[1]}:${match[3]}`;
		return null;
	}

	function isSelectablePackVariation(item: ProcessedPreviewItem): boolean {
		const gk = getVariationGroupKey(item);
		if (!gk) return false;
		// Somente grupos que realmente receberam 3 variações são selecionáveis
		const groupCount = (previewResult?.gallery ?? []).filter((g) => getVariationGroupKey(g) === gk).length;
		return groupCount >= 3;
	}

	let hasSelectableVariationsInGallery = $derived(
		Boolean(previewResult?.zipDownload && (previewResult?.gallery ?? []).some(isSelectablePackVariation))
	);

	function togglePackItemSelection(fileName: string) {
		if (selectedPackFileNames.includes(fileName)) {
			selectedPackFileNames = selectedPackFileNames.filter((n) => n !== fileName);
		} else {
			selectedPackFileNames = [...selectedPackFileNames, fileName];
		}
	}
	let previewFineTuneActive = $state(false);
	let previewFineTuneFile = $state<File | null>(null);
	let previewShowTransparent = $state(false);
	let previewFineTuneExporter = $state<(() => Promise<File>) | null>(null);
	let lastJson = $state<unknown>(null);

	// --- Editor de Fundo na Tela de Resultado do Kit E-commerce + Expansão Mobile das Miniaturas ---
	let kitBgMode = $state<KitBgMode>('keep');
	let kitBgSolidColor = $state('#FFFFFF');
	let kitBgCustomImg = $state<HTMLImageElement | null>(null);
	let kitBgCustomName = $state<string | null>(null);
	let kitBgCustomInput: HTMLInputElement | null = $state(null);
	let kitOriginalGallery = $state<ProcessedPreviewItem[]>([]);
	let kitCutoutByFile = $state<Record<string, Blob>>({});
	let kitBgBusy = $state(false);
	let kitBgRemovingAi = $state(false);
	let ecomRemovingBg = $state(false);
	let ecomOriginalFile = $state<File | null>(null);
	let ecomCutoutFile = $state<File | null>(null);
	let ecomUsingCutout = $state(false);
	let kitBgModified = $state(false);
	let kitBrightness = $state(100);
	let kitContrast = $state(100);
	let kitGamma = $state(1);
	let kitScalePct = $state(100);
	let kitToneDebounceTimer: ReturnType<typeof setTimeout> | null = null;
	let mobilePreviewThumbsOpen = $state(false);

	let isPaidOrAdminUser = $derived(
		appState.user?.planTier === 'Paid' ||
		appState.user?.planTier === 'Admin' ||
		Boolean(appState.user?.isAdmin)
	);

	function resetKitBgEditorState(gallery: ProcessedPreviewItem[] = []) {
		kitBgMode = 'keep';
		kitBgSolidColor = '#FFFFFF';
		kitBgCustomImg = null;
		kitBgCustomName = null;
		kitOriginalGallery = gallery.map((g) => ({ ...g }));
		kitCutoutByFile = {};
		kitBgBusy = false;
		kitBgRemovingAi = false;
		kitBgModified = false;
		kitBrightness = 100;
		kitContrast = 100;
		kitGamma = 1;
		kitScalePct = 100;
		if (kitToneDebounceTimer) {
			clearTimeout(kitToneDebounceTimer);
			kitToneDebounceTimer = null;
		}
		mobilePreviewThumbsOpen = false;
	}

	function scheduleKitToneRecompose() {
		if (!previewResult || section !== 'ecommerce' || kitOriginalGallery.length === 0) return;
		if (kitToneDebounceTimer) clearTimeout(kitToneDebounceTimer);
		kitToneDebounceTimer = setTimeout(() => {
			void applyKitBackgroundToAll(kitBgMode, kitBgSolidColor, kitBgCustomImg);
		}, 180);
	}

	function resetKitAdjustments() {
		kitBrightness = 100;
		kitContrast = 100;
		kitGamma = 1;
		kitScalePct = 100;
		void applyKitBackgroundToAll('keep', '#FFFFFF', null);
	}

	async function applyKitBackgroundToAll(
		mode: KitBgMode,
		solidColor = kitBgSolidColor,
		bgImg: HTMLImageElement | null = kitBgCustomImg
	) {
		if (!previewResult || kitOriginalGallery.length === 0) return;
		kitBgMode = mode;
		kitBgSolidColor = solidColor;
		kitBgBusy = true;
		errorMessage = null;
		try {
			const updatedGallery: ProcessedPreviewItem[] = [];
			for (const orig of kitOriginalGallery) {
				const cutoutBlob = kitCutoutByFile[orig.fileName];
				const baseSource = cutoutBlob ?? orig.blob;
				const hasToneOrScale =
					kitBrightness !== 100 ||
					kitContrast !== 100 ||
					Math.abs(kitGamma - 1) > 0.005 ||
					kitScalePct !== 100;
				let nextBlob: Blob;
				if ((mode === 'keep' || mode === 'remove') && !hasToneOrScale) {
					nextBlob = baseSource;
				} else {
					nextBlob = await compositeKitImageWithBackground(baseSource, {
						mode,
						solidColor,
						bgImage: bgImg,
						mimeType: orig.contentType || 'image/png',
						brightness: kitBrightness,
						contrast: kitContrast,
						gamma: kitGamma,
						scalePct: kitScalePct
					});
				}
				const nextUrl = URL.createObjectURL(nextBlob);
				updatedGallery.push({
					...orig,
					blob: nextBlob,
					blobUrl: nextUrl,
					sizeBytes: nextBlob.size
				});
			}

			const activeName = activePreviewItem?.fileName;
			const nextActive = updatedGallery.find((it) => it.fileName === activeName) ?? updatedGallery[0] ?? null;
			const nextPrimary =
				updatedGallery.find((it) => it.fileName === previewResult?.primary?.fileName) ??
				updatedGallery[0] ??
				previewResult.primary;

			previewResult = {
				...previewResult,
				primary: nextPrimary,
				gallery: updatedGallery
			};
			activePreviewItem = nextActive;
			kitBgModified =
				mode !== 'keep' ||
				Object.keys(kitCutoutByFile).length > 0 ||
				kitBrightness !== 100 ||
				kitContrast !== 100 ||
				Math.abs(kitGamma - 1) > 0.005 ||
				kitScalePct !== 100;
			if (mode === 'solid' || mode === 'image') {
				previewShowTransparent = false;
			}
		} catch (e) {
			errorMessage = toUserSafeError(e, appState.locale);
		} finally {
			kitBgBusy = false;
		}
	}

	async function handleEcomFirstScreenRemoveBgPro() {
		if (!ecomFile) return;
		if (!isPaidOrAdminUser) {
			errorMessage = appState.L(
				'🔒 A remoção de fundo com IA no E-commerce é exclusiva do Plano Pro. Faça upgrade em Planos para liberar este recurso.',
				'🔒 AI background removal in E-commerce is exclusive to the Pro Plan. Upgrade in Plans to unlock it.',
				'🔒 La eliminación de fondo con IA en E-commerce es exclusiva del Plan Pro. Mejora tu plan para desbloquearlo.'
			);
			return;
		}
		const token = requireToken();
		ecomRemovingBg = true;
		errorMessage = null;
		try {
			const sourceForCutout = ecomOriginalFile ?? ecomFile;
			const res = await api.removeBackgroundAi(token, sourceForCutout);
			const cutoutBlob = res.primary?.blob;
			if (!cutoutBlob) {
				throw new Error(
					appState.L(
						'Não foi possível remover o fundo da imagem selecionada.',
						'Could not remove background from selected image.',
						'No se pudo quitar el fondo de la imagen seleccionada.'
					)
				);
			}
			const baseName = sourceForCutout.name.replace(/\.[^.]+$/, '');
			const cutout = new File([cutoutBlob], `${baseName}_sem_fundo.png`, {
				type: cutoutBlob.type || 'image/png'
			});
			ecomOriginalFile = sourceForCutout;
			ecomCutoutFile = cutout;
			ecomUsingCutout = true;
			ecomFile = cutout;
			statusMessage = appState.L(
				'Fundo removido com IA! Use o botão ao lado para alternar entre a versão original e sem fundo.',
				'Background removed with AI! Use the button next to it to toggle between original and cutout versions.',
				'¡Fondo eliminado con IA! Usa el botón al lado para alternar entre la versión original y sin fondo.'
			);
		} catch (e) {
			errorMessage = toUserSafeError(e, appState.locale);
		} finally {
			ecomRemovingBg = false;
		}
	}

	function toggleEcomCutoutVersion() {
		if (!ecomOriginalFile || !ecomCutoutFile) return;
		ecomUsingCutout = !ecomUsingCutout;
		ecomFile = ecomUsingCutout ? ecomCutoutFile : ecomOriginalFile;
	}

	async function handleKitRemoveBackgroundPro() {
		if (!activePreviewItem || !previewResult) return;
		if (!isPaidOrAdminUser) {
			errorMessage = appState.L(
				'🔒 A remoção de fundo com IA no kit E-commerce é exclusiva do Plano Pro. Faça upgrade em Planos para liberar este recurso.',
				'🔒 AI background removal inside the E-commerce kit is exclusive to the Pro Plan. Upgrade in Plans to unlock it.',
				'🔒 La eliminación de fondo con IA en el kit de E-commerce es exclusiva del Plan Pro. Mejora tu plan para desbloquearlo.'
			);
			return;
		}
		const token = requireToken();
		kitBgRemovingAi = true;
		errorMessage = null;
		try {
			const targetItem = activePreviewItem;
			const origItem = kitOriginalGallery.find((it) => it.fileName === targetItem.fileName) ?? targetItem;
			const srcFile = new File([origItem.blob], origItem.fileName, {
				type: origItem.contentType || 'image/png'
			});
			const res = await api.removeBackgroundAi(token, srcFile);
			const cutoutBlob = res.primary?.blob;
			if (!cutoutBlob) {
				throw new Error(appState.L('Não foi possível remover o fundo da imagem selecionada.', 'Could not remove background from selected image.', 'No se pudo quitar el fondo de la imagen seleccionada.'));
			}
			kitCutoutByFile = { ...kitCutoutByFile, [targetItem.fileName]: cutoutBlob };
			kitBgModified = true;
			if (kitBgMode === 'solid' || kitBgMode === 'image') {
				await applyKitBackgroundToAll(kitBgMode, kitBgSolidColor, kitBgCustomImg);
			} else {
				kitBgMode = 'remove';
				previewShowTransparent = true;
				await applyKitBackgroundToAll('remove', kitBgSolidColor, kitBgCustomImg);
			}
			statusMessage = appState.L(
				`Fundo removido com IA em "${targetItem.fileName}"!`,
				`Background removed with AI on "${targetItem.fileName}"!`,
				`¡Fondo eliminado con IA en "${targetItem.fileName}"!`
			);
		} catch (e) {
			errorMessage = toUserSafeError(e, appState.locale);
		} finally {
			kitBgRemovingAi = false;
		}
	}

	async function handleKitUploadBgFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		if (!f) return;
		try {
			const safe = await resolveBrowserSafePreview(f, { maxDim: 2048 });
			const url = safe?.url ?? URL.createObjectURL(f);
			const img = await new Promise<HTMLImageElement>((resolve, reject) => {
				const el = new Image();
				el.onload = () => resolve(el);
				el.onerror = () => reject(new Error('Imagem de fundo inválida.'));
				el.src = url;
			});
			kitBgCustomImg = img;
			kitBgCustomName = f.name;
			await applyKitBackgroundToAll('image', kitBgSolidColor, img);
		} catch (err) {
			errorMessage = toUserSafeError(err, appState.locale);
		} finally {
			input.value = '';
		}
	}

	// Limpa a tela de pré-visualização ao trocar de seção no menu lateral
	$effect(() => {
		const _s = section;
		previewResult = null;
		activePreviewItem = null;
	});

	// --- Instância Global do Editor GIMP (utilizável em qualquer campo de imagem) ---
	let editorModalFile = $state<File | null>(null);
	let editorModalCallback: ((edited: File) => void) | null = null;

	function openGlobalEditor(file: File, onEdited: (edited: File) => void) {
		editorModalFile = file;
		editorModalCallback = onEdited;
	}

	function handleGlobalEditorApply(edited: File) {
		editorModalCallback?.(edited);
		editorModalFile = null;
		editorModalCallback = null;
		statusMessage = `Imagem editada no Editor (${edited.name}) aplicada ao campo!`;
	}

	// --- Sub-menus internos repaginados (IA Studio & Thumbnails) ---
	let aiSubTab = $state<'remove-bg' | 'contextual'>('remove-bg');
	let thumbSubTab = $state<'studio' | 'extract'>('studio');
	let ecomCustomSize = $state(false);
	let videoTargetW = $state(1280);
	let videoTargetH = $state(720);

	// --- Admin state ---
	let adminUsers = $state<UserProfile[]>([]);
	let adminGrantAmount = $state(100);

	// --- Converter ---
	const MAX_MULTI_CONV_FILES = 30;
	let convFile = $state<File | null>(null);
	let convBatchFile = $state<File | null>(null);
	let convBatchFormats = $state<string[]>(['webp', 'png', 'jpg', 'ico']);
	let convMultiFiles = $state<File[]>([]);
	let convMultiFormat = $state('webp');
	let convMultiQuality = $state(88);
	let convMultiLimitWarning = $state<string | null>(null);
	let convMultiDragging = $state(false);
	let convMultiInputEl = $state<HTMLInputElement | null>(null);
	let convFormat = $state('webp');
	let convQuality = $state(88);
	let convIcoSizes = $state('16,32,48,64,128,256');
	let formatosMode = $state<'single' | 'batch' | 'multi-files' | null>(null);
	let aiStudioMode = $state<'remove-bg' | 'contextual' | null>(null);

	function addMultiConvFiles(incoming: FileList | File[] | null) {
		if (!incoming) return;
		const arr = Array.from(incoming).filter((f) => f.size > 0);
		if (arr.length === 0) return;

		const existingKeys = new Set(convMultiFiles.map((f) => `${f.name}:${f.size}:${f.lastModified}`));
		const merged = [...convMultiFiles];
		let exceeded = false;

		for (const file of arr) {
			const key = `${file.name}:${file.size}:${file.lastModified}`;
			if (existingKeys.has(key)) continue;
			if (merged.length >= MAX_MULTI_CONV_FILES) {
				exceeded = true;
				break;
			}
			merged.push(file);
			existingKeys.add(key);
		}

		convMultiFiles = merged;
		convMultiLimitWarning = exceeded
			? appState.L(
					`Limite máximo de ${MAX_MULTI_CONV_FILES} arquivos por vez atingido. Apenas os ${MAX_MULTI_CONV_FILES} primeiros foram mantidos.`,
					`Maximum limit of ${MAX_MULTI_CONV_FILES} files at once reached. Only the first ${MAX_MULTI_CONV_FILES} were kept.`,
					`Se alcanzó el límite máximo de ${MAX_MULTI_CONV_FILES} archivos a la vez. Solo se mantuvieron los primeros ${MAX_MULTI_CONV_FILES}.`
				)
			: null;
	}

	function removeMultiConvFile(index: number) {
		convMultiFiles = convMultiFiles.filter((_, idx) => idx !== index);
		if (convMultiFiles.length < MAX_MULTI_CONV_FILES) {
			convMultiLimitWarning = null;
		}
	}

	function clearMultiConvFiles() {
		convMultiFiles = [];
		convMultiLimitWarning = null;
	}

	// --- E-Commerce dinâmico (modelo PresetsCatalogApi/wwwroot) ---
	let ecomSummary = $state<PlatformSummaryResponse | null>(null);
	let ecomSelectedPortal = $state<string>('');
	let ecomPortalPresets = $state<PlatformPresetItem[]>([]);
	let ecomPortalCache = $state<string>('');
	let ecomSelectedPreset = $state<PlatformPresetItem | null>(null);
	let ecomLoadingPortals = $state(false);
	let ecomFile = $state<File | null>(null);
	let ecomPlatform = $state('MercadoLivre');
	let ecomWidth = $state(1200);
	let ecomHeight = $state(1200);
	let ecomFormat = $state('webp');
	let ecomQuality = $state(88);
	let ecomRegionFilter = $state<EcommerceRegionFilter>('BR');
	let ecomRegionManuallyChanged = $state(false);
	let ecomDropdownOpen = $state(true);
	let ecomShowFormatsModal = $state(false);
	let ecomComposeExporter = $state<(() => Promise<File>) | null>(null);
	let videoFile = $state<File | null>(null);
	let videoTime = $state(1);

	let regionalEcomPortals = $derived(
		filterPortalsByRegion(ecomSummary?.platforms ?? [], ecomRegionFilter)
	);

	let activeEcomPortalMeta = $derived(
		ecomSelectedPortal ? getPortalRegionalMeta(ecomSelectedPortal) : null
	);

	let activeEcomTargetDims = $derived.by(() => {
		if (ecomCustomSize) return { width: ecomWidth, height: ecomHeight };
		if (ecomSelectedPreset) {
			return {
				width: ecomSelectedPreset.targetDimensions.width,
				height: ecomSelectedPreset.targetDimensions.height
			};
		}
		const mainPreset =
			ecomPortalPresets.find((p) => p.imageType === 'ProductMain') ?? ecomPortalPresets[0];
		return mainPreset
			? { width: mainPreset.targetDimensions.width, height: mainPreset.targetDimensions.height }
			: { width: 1000, height: 1000 };
	});

	// Sincroniza o filtro regional de E-commerce com a localidade/idioma ativo
	$effect(() => {
		if (!ecomRegionManuallyChanged) {
			ecomRegionFilter = appState.region;
		}
	});

	// Garante que o portal selecionado pertence à região filtrada
	$effect(() => {
		if (!ecomCustomSize && regionalEcomPortals.length > 0) {
			const stillVisible = regionalEcomPortals.some((p) => p.portalName === ecomSelectedPortal);
			if (!stillVisible && appState.token) {
				void selectEcommercePortal(regionalEcomPortals[0].portalName);
			}
		}
	});

	async function getPreparedEcommerceFile(): Promise<File> {
		if (!ecomFile) throw new Error('Selecione uma imagem primeiro.');
		if (ecomComposeExporter) {
			return await ecomComposeExporter();
		}
		return ecomFile;
	}

	// Guarda não-reativa para evitar loop infinito no $effect quando o banco ainda não tem presets
	let ecomPortalsFetchInFlight = false;
	let ecomPortalsLastAttemptAt = 0;

	async function loadEcommercePortals(forceReload = false) {
		const activeToken = appState.token;
		if (!activeToken || ecomPortalsFetchInFlight) return;
		if (!forceReload && ecomSummary && ecomSummary.platforms.length > 0) return;
		if (!forceReload && Date.now() - ecomPortalsLastAttemptAt < 15000) return;

		ecomPortalsFetchInFlight = true;
		ecomPortalsLastAttemptAt = Date.now();
		ecomLoadingPortals = true;
		try {
			let summary: PlatformSummaryResponse | null = null;

			// Até 3 tentativas com try/catch para obter os formatos salvos
			for (let attempt = 1; attempt <= 3; attempt++) {
				try {
					const res = await api.getPlatformPresetsSummary(activeToken);
					summary = res;
					if (res.platforms.length > 0) break;
				} catch (err) {
					if (attempt === 3) {
						errorMessage = toUserSafeError(err, appState.locale);
					}
				}
				if (attempt < 3) {
					await new Promise((r) => setTimeout(r, 800 * attempt));
				}
			}

			// Se após 3 tentativas ainda não houver formatos, aciona a PresetsCatalogApi uma única vez
			if (!summary || summary.platforms.length === 0) {
				try {
					await api.syncPresetsFromCatalog(activeToken);
					summary = await api.getPlatformPresetsSummary(activeToken);
				} catch (err) {
					errorMessage = toUserSafeError(err, appState.locale);
				}
			}

			if (summary) {
				ecomSummary = summary;
				const visible = filterPortalsByRegion(summary.platforms, ecomRegionFilter);
				const pool = visible.length > 0 ? visible : summary.platforms;
				if (pool.length > 0) {
					const target =
						pool.find((p) => p.portalName === ecomSelectedPortal)?.portalName ??
						pool[0].portalName;
					await selectEcommercePortal(target);
				}
			}
		} finally {
			ecomLoadingPortals = false;
			ecomPortalsFetchInFlight = false;
		}
	}

	async function selectEcommercePortal(portalName: string) {
		if (!appState.token) return;
		ecomSelectedPortal = portalName;
		ecomCustomSize = false;
		ecomSelectedPreset = null;
		if (typeof window !== 'undefined' && window.innerWidth <= 900) {
			ecomDropdownOpen = false;
		}
		try {
			const res = await api.getPresetsByPortal(appState.token, portalName);
			ecomPortalPresets = res.items;
			ecomPortalCache = res.cacheHeader;
		} catch (err) {
			errorMessage = toUserSafeError(err, appState.locale);
		}
	}

	// Carrega automaticamente os portais da MainApi ao abrir a seção E-commerce (sem loop reativo)
	$effect(() => {
		const isEcom = section === 'ecommerce';
		const hasToken = Boolean(appState.token);
		if (isEcom && hasToken) {
			void loadEcommercePortals(false);
		}
	});

	// --- GIMP 4-Edge Crop ---
	let cropFile = $state<File | null>(null);

	// --- AI Studio ---
	let aiFile = $state<File | null>(null);
	let aiPrompt = $state('');
	let mergeBaseFile = $state<File | null>(null);
	let mergeOverlayFile = $state<File | null>(null);
	let mergeTitle = $state('OFERTA');

	// --- Perfil do Usuário (Alterar/Gerar Senha + Vincular Google/Facebook + Extrato) ---
	let profileCurrentPassword = $state('');
	let profileNewPassword = $state('');
	let profileShowPassword = $state(false);
	let profileDevLinkProvider = $state<'google' | 'facebook' | null>(null);
	let profileDevLinkEmail = $state('');
	let pendingMergeState = $state<{
		mergeToken: string;
		currentAccount: MergeAccountSummary;
		otherAccount: MergeAccountSummary;
		selectedPrimaryId: string;
	} | null>(null);

	// Exclusão permanente de conta (Perfil do Usuário)
	let deleteAccountOpen = $state(false);
	let deleteAccountConfirmText = $state('');
	let deleteAccountPassword = $state('');
	let deleteAccountBusy = $state(false);
	let deleteAccountError = $state<string | null>(null);

	// Sistema de Código Promocional (Influenciadores)
	let regPromoCode = $state('');
	let profilePromoCode = $state('');
	let promoBusy = $state(false);
	let promoError = $state<string | null>(null);
	let promoSuccess = $state<string | null>(null);
	let promoStatus = $state<{
		hasRedeemed: boolean;
		redeemedCode: string | null;
		promotionalCredits: number;
		redeemedAtUtc: string | null;
		isEligible: boolean;
		ineligibleReason: string | null;
	} | null>(null);

	$effect(() => {
		if (typeof window !== 'undefined') {
			const params = new URLSearchParams(window.location.search);
			const urlPromo = params.get('promo')?.trim();
			if (urlPromo && !regPromoCode) {
				regPromoCode = urlPromo.toUpperCase();
				if (!appState.token) {
					authMode = 'register';
				}
			}
		}
	});

	$effect(() => {
		const tok = appState.token;
		if (!tok) {
			promoStatus = null;
			return;
		}
		void api
			.getMyPromoStatus(tok)
			.then((st) => {
				promoStatus = st;
			})
			.catch(() => {});
	});

	async function handleRedeemPromoInProfile(e: SubmitEvent) {
		e.preventDefault();
		if (!appState.token || promoBusy) return;
		const code = profilePromoCode.trim();
		if (code.length < 3) {
			promoError = appState.L('Informe um código promocional válido.', 'Enter a valid promo code.', 'Ingresa un código promocional válido.');
			return;
		}
		promoBusy = true;
		promoError = null;
		promoSuccess = null;
		try {
			const localIp = await api.detectClientLocalIp();
			const res = await api.redeemMyPromoCode(appState.token, code, localIp);
			profilePromoCode = '';
			promoSuccess = res.message;
			await appState.refreshUserAndCredits();
			promoStatus = await api.getMyPromoStatus(appState.token);
		} catch (err) {
			promoError = toUserSafeError(err, appState.locale);
		} finally {
			promoBusy = false;
		}
	}

	async function handleDeleteOwnAccount(e: SubmitEvent) {
		e.preventDefault();
		if (!appState.token || deleteAccountBusy) return;
		const expectedWord = appState.L('EXCLUIR', 'DELETE', 'ELIMINAR');
		const typed = deleteAccountConfirmText.trim().toUpperCase();
		if (typed !== 'EXCLUIR' && typed !== 'DELETE' && typed !== 'ELIMINAR') {
			deleteAccountError = appState.L(
				`Digite ${expectedWord} para confirmar a exclusão definitiva.`,
				`Type ${expectedWord} to confirm permanent deletion.`,
				`Escribe ${expectedWord} para confirmar la eliminación permanente.`
			);
			return;
		}
		deleteAccountBusy = true;
		deleteAccountError = null;
		try {
			await api.deleteOwnAccount(
				appState.token,
				typed,
				deleteAccountPassword.trim() || null
			);
			deleteAccountOpen = false;
			deleteAccountConfirmText = '';
			deleteAccountPassword = '';
			appState.logout();
			statusMessage = appState.L(
				'Sua conta foi excluída permanentemente.',
				'Your account has been permanently deleted.',
				'Tu cuenta ha sido eliminada permanentemente.'
			);
		} catch (err) {
			deleteAccountError = toUserSafeError(err, appState.locale);
		} finally {
			deleteAccountBusy = false;
		}
	}

	let totalCreditsSpent = $derived(
		appState.creditsSummary?.totalCreditsSpent ??
			(appState.creditsSummary?.recentTransactions ?? [])
				.filter((t) => t.amount < 0)
				.reduce((acc, t) => acc + Math.abs(t.amount), 0)
	);

	let totalCreditsReceived = $derived(
		appState.creditsSummary?.totalCreditsReceived ??
			(appState.creditsSummary?.recentTransactions ?? [])
				.filter((t) => t.amount > 0)
				.reduce((acc, t) => acc + t.amount, 0)
	);

	function generateStrongPassword32() {
		const bytes = new Uint8Array(16);
		crypto.getRandomValues(bytes);
		const hex32 = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
		profileNewPassword = hex32;
		profileShowPassword = true;
		if (navigator.clipboard) {
			void navigator.clipboard.writeText(hex32).catch(() => {});
		}
		statusMessage = 'Senha aleatória de 32 caracteres gerada e copiada! Clique em Salvar Nova Senha para aplicar.';
	}

	async function handleSaveProfilePassword(e: SubmitEvent) {
		e.preventDefault();
		await runAction(async () => {
			const token = requireToken();
			if (profileNewPassword.trim().length < 8) {
				throw new Error('A nova senha deve ter pelo menos 8 caracteres.');
			}
			const res = await api.changeMyPassword(
				token,
				profileNewPassword.trim(),
				profileCurrentPassword.trim() || undefined
			);
			profileCurrentPassword = '';
			profileNewPassword = '';
			statusMessage = res.message || 'Senha atualizada com sucesso!';
		});
	}

	async function handleStartSocialLink(provider: 'google' | 'facebook') {
		clearOutput();
		if (!socialProviders) {
			try {
				socialProviders = await api.getSocialProviders();
			} catch {
				errorMessage = appState.L(
					'Não foi possível conectar ao servidor de autenticação. Tente novamente.',
					'Could not connect to the authentication server. Please try again.',
					'No se pudo conectar al servidor de autenticación. Inténtalo de nuevo.'
				);
				return;
			}
		}
		const cfg = socialProviders?.[provider];
		if (cfg?.liveOAuth && cfg.authorizeUrl) {
			sessionStorage.setItem('myimgtools:social_link_mode', '1');
			localStorage.setItem('myimgtools:social_link_mode', '1');
			const sep = cfg.authorizeUrl.includes('?') ? '&' : '?';
			window.location.href = `${cfg.authorizeUrl}${sep}state=link`;
			return;
		}
		if (!socialProviders?.devMode) {
			errorMessage = appState.L(
				`Integração com ${provider === 'google' ? 'Google' : 'Facebook'} indisponível no momento.`,
				`${provider === 'google' ? 'Google' : 'Facebook'} integration is currently unavailable.`,
				`La integración con ${provider === 'google' ? 'Google' : 'Facebook'} no está disponible en este momento.`
			);
			return;
		}
		profileDevLinkProvider = provider;
		profileDevLinkEmail = appState.user?.email || `usuario.${provider}@email.com`;
	}

	async function confirmProfileDevLink(e: SubmitEvent) {
		e.preventDefault();
		if (!profileDevLinkProvider) return;
		const prov = profileDevLinkProvider;
		await runAction(async () => {
			const token = requireToken();
			const res = await api.devLinkSocialAccount(token, prov, profileDevLinkEmail);
			if (res.requiresMergeChoice && res.mergeToken && res.currentAccount && res.otherAccount) {
				pendingMergeState = {
					mergeToken: res.mergeToken,
					currentAccount: res.currentAccount,
					otherAccount: res.otherAccount,
					selectedPrimaryId: res.currentAccount.id
				};
				profileDevLinkProvider = null;
				return;
			}
			if (res.access_token) {
				await appState.setSessionToken(res.access_token);
			} else {
				await appState.refreshUserSession();
			}
			profileDevLinkProvider = null;
			statusMessage = res.message;
		});
	}

	async function confirmProfilePendingMerge() {
		if (!pendingMergeState) return;
		const state = pendingMergeState;
		await runAction(async () => {
			const token = requireToken();
			const res = await api.confirmSocialAccountMerge(token, state.mergeToken, state.selectedPrimaryId);
			pendingMergeState = null;
			if (res.access_token) {
				await appState.setSessionToken(res.access_token);
			} else {
				await appState.refreshUserSession();
			}
			statusMessage = res.message;
		});
	}

	async function handleUnlinkSocial(provider: 'google' | 'facebook') {
		await runAction(async () => {
			const token = requireToken();
			await api.unlinkSocialAccount(token, provider);
			await appState.refreshUserSession();
			statusMessage = `Conta ${provider.toUpperCase()} desvinculada do seu perfil.`;
		});
	}

	// --- Presets ---
	let presetsCache = $state<string>('');
	let presetsList = $state<unknown[]>([]);

	interface ToolTile extends SearchableInternalService {
		category: 'converter' | 'ecommerce' | 'crop' | 'ai' | 'video' | 'social' | 'account';
	}

	let quickTools = $derived<ToolTile[]>([
		{
			id: 'conv-webp',
			category: 'converter',
			title: appState.t.primaryActionConverter,
			subtitle: 'WebP · AVIF · PNG · JPG · GIF · TIFF',
			icon: '🔄',
			accent: 'tile-indigo',
			credits: 1,
			keywords: [
				'converter', 'conversor', 'formato', 'formatos', 'trocar formato', 'mudar extensao', 'extensao',
				'webp', 'avif', 'png', 'jpg', 'jpeg', 'gif', 'bmp', 'tiff', 'tga', 'transformar imagem', 'comprimir', 'leve',
				'convert', 'format', 'change format', 'cambiar formato', 'convertir'
			],
			action: () => {
				formatosMode = 'single';
				convFormat = 'webp';
				navigateTo('formatos', true);
			}
		},
		{
			id: 'conv-ico',
			category: 'converter',
			title: appState.L('Ícone Windows .ICO', 'Windows .ICO Icon', 'Ícono Windows .ICO'),
			subtitle: appState.L('16px até 256px multi-size', '16px to 256px multi-size', '16px a 256px multitamaño'),
			icon: '🪟',
			accent: 'tile-cyan',
			credits: 1,
			keywords: [
				'ico', 'icone', 'favicon', 'windows', 'icone site', 'icone app', 'icon', 'icono'
			],
			action: () => {
				formatosMode = 'single';
				convFormat = 'ico';
				navigateTo('formatos', true);
			}
		},
		{
			id: 'conv-zip',
			category: 'converter',
			title: appState.L('Pacote Multi-Formato (ZIP)', 'Multi-Format Bundle (ZIP)', 'Paquete Multiformato (ZIP)'),
			subtitle: appState.L('Múltiplos formatos em 1 ZIP', 'Multiple formats in 1 ZIP', 'Múltiples formatos en 1 ZIP'),
			icon: '📦',
			accent: 'tile-blue',
			credits: 1,
			keywords: [
				'zip', 'lote', 'pacote', 'varios formatos', 'multi formato', 'multiformato', 'batch', 'bundle', 'compactado'
			],
			action: () => {
				formatosMode = 'batch';
				navigateTo('formatos', true);
			}
		},
		{
			id: 'conv-multi-files',
			category: 'converter',
			title: appState.L('Múltiplos Arquivos para 1 Formato (ZIP)', 'Multiple Files to 1 Format (ZIP)', 'Múltiples Archivos a 1 Formato (ZIP)'),
			subtitle: appState.L('Até 30 imagens convertidas em 1 ZIP', 'Up to 30 images converted into 1 ZIP', 'Hasta 30 imágenes convertidas en 1 ZIP'),
			icon: '🗂️',
			accent: 'tile-cyan',
			credits: 1,
			keywords: [
				'multiplos arquivos', 'varias imagens', '30 arquivos', 'lote', 'massa', 'zip', 'converter varias',
				'multiple files', 'bulk convert', 'batch files', 'multiples archivos', 'varias imagenes'
			],
			action: () => {
				formatosMode = 'multi-files';
				navigateTo('formatos', true);
			}
		},
		{
			id: 'ecom-ml',
			category: 'ecommerce',
			title: appState.L('E-commerce · Mercado Livre', 'E-commerce · Mercado Libre', 'E-commerce · Mercado Libre'),
			subtitle: appState.L('Miniatura WebP + pacote ZIP para anúncios', 'WebP thumbnail + ZIP bundle for listings', 'Miniatura WebP + paquete ZIP para anuncios'),
			icon: '🛒',
			accent: 'tile-amber',
			credits: 1,
			keywords: [
				'ecommerce', 'e-commerce', 'mercado livre', 'mercadolivre', 'mercadolibre', 'ml', 'anuncio',
				'produto', 'loja', 'marketplace', 'catalogo', 'vender', 'vendas', 'foto produto', 'store', 'shop', 'tienda'
			],
			action: () => {
				applyEcommercePreset('MercadoLivre', 1200, 1200);
				navigateTo('ecommerce');
			}
		},
		{
			id: 'ecom-shopee',
			category: 'ecommerce',
			title: appState.L('E-commerce · Shopee & Amazon', 'E-commerce · Shopee & Amazon', 'E-commerce · Shopee y Amazon'),
			subtitle: appState.L('Formatos oficiais de marketplaces atualizados semanalmente', 'Official marketplace formats updated weekly', 'Formatos oficiales de marketplaces actualizados semanalmente'),
			icon: '🛍️',
			accent: 'tile-coral',
			credits: 1,
			keywords: [
				'shopee', 'amazon', 'magalu', 'shein', 'aliexpress', 'olx', 'ifood', 'marketplace',
				'ecommerce', 'catalogo', 'produto', 'anuncio', 'foto produto', 'zoom hd', 'loja virtual'
			],
			action: () => {
				applyEcommercePreset('Shopee', 1024, 1024);
				navigateTo('ecommerce');
			}
		},
		{
			id: 'crop-editor',
			category: 'crop',
			title: appState.t.primaryActionCrop,
			subtitle: appState.L('Corte nos 4 lados + redimensionar', '4-edge trim + optional resize', 'Recorte 4 bordes + redimensionar'),
			icon: '✂️',
			accent: 'tile-violet',
			credits: 1,
			keywords: [
				'recorte', 'cortar', 'recortar', 'redimensionar', 'tamanho', 'largura', 'altura', 'quadrado',
				'ajustar', 'girar', 'editor', 'crop', 'resize', 'trim', 'rotate', 'cortar imagen'
			],
			action: () => navigateTo('recorte')
		},
		{
			id: 'ai-bg',
			category: 'ai',
			title: appState.t.removeBgLocal,
			subtitle: appState.L('Recorte automático de fundo transparente com IA', 'Automatic transparent background cutout with AI', 'Recorte automático de fondo transparente con IA'),
			icon: '✨',
			accent: 'tile-pink',
			credits: 2,
			keywords: [
				'remover fundo', 'tirar fundo', 'apagar fundo', 'sem fundo', 'transparente', 'recortar pessoa',
				'recortar produto', 'png transparente', 'fundo branco', 'ia', 'remove background', 'cutout',
				'erase background', 'quitar fondo', 'borrar fondo', 'sin fondo'
			],
			action: () => {
				aiStudioMode = 'remove-bg';
				navigateTo('ia-studio');
			}
		},
		{
			id: 'ai-context',
			category: 'ai',
			title: appState.L('Criar Cenário com IA', 'Create Scene with AI', 'Crear Escenario con IA'),
			subtitle: appState.L('Recorte + cenário de estúdio sob medida com IA', 'Cutout + custom studio scene with AI', 'Recorte + escenario de estudio a medida con IA'),
			icon: '🎨',
			accent: 'tile-indigo',
			credits: appState.getServiceCreditCost('ai.contextual_background_local', 5),
			keywords: [
				'cenario', 'criar cenario', 'fundo contextual', 'mudar fundo', 'trocar fundo', 'estudio',
				'ambientar', 'gerar fundo', 'scene', 'background scene', 'studio background', 'escenario', 'cambiar fondo'
			],
			action: () => {
				aiStudioMode = 'contextual';
				navigateTo('ia-studio');
			}
		},
		{
			id: 'vid-thumb',
			category: 'video',
			title: appState.L('Thumbnails & Vídeo', 'Thumbnails & Video', 'Miniaturas y Video'),
			subtitle: appState.L('Camadas com IA + capa de vídeo para YouTube', 'AI layers + YouTube video cover', 'Capas con IA + portada de video para YouTube'),
			icon: '🎬',
			accent: 'tile-cyan',
			credits: 2,
			keywords: [
				'thumbnail', 'thumbnails', 'thumb', 'tumb', 'miniatura', 'capa', 'capa video', 'youtube',
				'video', 'frame', 'portada', 'cover', 'camadas'
			],
			action: () => navigateTo('thumbnails')
		},
		{
			id: 'flyers-studio',
			category: 'ai',
			title: appState.L('Flyers & Cartazes com IA', 'AI Flyers & Posters', 'Flyers y Carteles con IA'),
			subtitle: appState.L('Camadas editáveis + galeria + textos personalizados', 'Editable layers + gallery + custom typography', 'Capas editables + galería + textos personalizados'),
			icon: '📰',
			accent: 'tile-coral',
			credits: 2,
			keywords: [
				'flyer', 'flyers', 'flier', 'panfleto', 'cartaz', 'poster', 'banner', 'arte', 'promocao',
				'divulgacao', 'folheto', 'anuncio', 'convite', 'cardapio', 'cartel', 'volante', 'camadas'
			],
			action: () => navigateTo('flyers')
		},
		{
			id: 'social-media-studio',
			category: 'social',
			title: appState.L('Social Mídia Studio', 'Social Media Studio', 'Estudio Social Media'),
			subtitle: appState.L('Posts, narração por voz IA, músicas livres e vídeo curto', 'Posts, AI voice narration, free music & short video', 'Posts, narración por voz IA, música libre y video corto'),
			icon: '📱',
			accent: 'tile-violet',
			credits: 2,
			keywords: [
				'social midia', 'social media', 'redes sociais', 'instagram', 'tiktok', 'reels', 'shorts',
				'story', 'stories', 'post', 'narracao', 'narrador', 'voz', 'audio', 'locucao', 'tts', 'fala',
				'musica', 'trilha', 'gravar', 'microfone', 'camera', 'video curto', 'voice', 'music', 'narracion'
			],
			action: () => navigateTo('social-midia')
		},
		{
			id: 'user-library',
			category: 'account',
			title: appState.t.railLibrary,
			subtitle: appState.L('Seus arquivos salvos, criações IA e player de mídia', 'Your saved files, AI creations & media player', 'Tus archivos guardados, creaciones IA y reproductor'),
			icon: '📚',
			accent: 'tile-emerald',
			keywords: [
				'biblioteca', 'meus arquivos', 'salvos', 'historico', 'criacoes ia', 'downloads', 'baixar',
				'player', 'ouvir audio', 'library', 'saved files', 'archivos', 'guardados'
			],
			action: () => navigateTo('biblioteca')
		},
		{
			id: 'plans-billing',
			category: 'account',
			title: appState.t.railPlans,
			subtitle: appState.L('Assinatura Pro, pacotes de créditos e tabela de custos', 'Pro subscription, credit packs & cost table', 'Suscripción Pro, paquetes de créditos y tabla de costos'),
			icon: '👑',
			accent: 'tile-amber',
			keywords: [
				'planos', 'plano', 'pro', 'pago', 'assinatura', 'creditos', 'comprar', 'preco', 'valor',
				'tabela', 'custos', 'pagar', 'upgrade', 'stripe', 'plans', 'pricing', 'credits', 'precios', 'suscripcion'
			],
			action: () => navigateTo('planos')
		},
		{
			id: 'user-account',
			category: 'account',
			title: appState.t.railAccount,
			subtitle: appState.L('Perfil, senha, conexões Google/Facebook e extrato', 'Profile, password, Google/Facebook links & statement', 'Perfil, contraseña, conexiones Google/Facebook y extracto'),
			icon: '👤',
			accent: 'tile-blue',
			keywords: [
				'conta', 'minha conta', 'perfil', 'senha', 'alterar senha', 'google', 'facebook', 'conectar',
				'mesclar', 'extrato', 'saldo', 'account', 'profile', 'password', 'cuenta', 'contrasena'
			],
			action: () => navigateTo('conta')
		}
	]);

	let homeSearchHits = $derived(searchInternalServices(searchQuery, quickTools));

	let passwordScore = $derived.by(() => {
		const p = regPassword;
		if (!p) return 0;
		let s = 0;
		if (p.length >= 8) s++;
		if (/[A-Z]/.test(p)) s++;
		if (/[0-9]/.test(p)) s++;
		if (/[^A-Za-z0-9]/.test(p)) s++;
		return s;
	});

	let currentLangLabel = $derived(
		langSlug === 'ptbr' ? '🇧🇷 PT-BR' : langSlug === 'esp' ? '🌎 ESP' : '🇺🇸 ENG'
	);

	onMount(async () => {
		try {
			const notice = sessionStorage.getItem('myimgtools:account_notice');
			if (notice) {
				sessionStorage.removeItem('myimgtools:account_notice');
				statusMessage = notice;
			}
		} catch {
			// ignora indisponibilidade de sessionStorage
		}
		try {
			socialProviders = await api.getSocialProviders();
		} catch {
			// ignora se offline
		}

		// Retorno automático do Checkout de pagamento (?checkout=success&session_id=cs_...)
		try {
			const params = new URLSearchParams(window.location.search);
			const checkoutStatus = params.get('checkout');
			const sessionId = params.get('session_id');
			if (checkoutStatus === 'success' && sessionId) {
				const activeToken = appState.token || localStorage.getItem('myimgtools:access_token');
				if (activeToken) {
					const conf = await api.confirmStripeCheckoutSession(activeToken, sessionId);
					await appState.refreshUserSession();
					if (conf.confirmed) {
						statusMessage = appState.L(
							`Pagamento confirmado com sucesso! Seu saldo atual é de ${conf.creditBalance} créditos (Plano ${conf.planTier}).`,
							`Payment confirmed successfully! Your current balance is ${conf.creditBalance} credits (${conf.planTier} Plan).`,
							`¡Pago confirmado con éxito! Tu saldo actual es de ${conf.creditBalance} créditos (Plan ${conf.planTier}).`
						);
					}
				}
				window.history.replaceState({}, '', window.location.pathname);
			} else if (checkoutStatus === 'cancel') {
				errorMessage = appState.L(
					'Checkout cancelado. Nenhuma cobrança foi realizada.',
					'Checkout cancelled. No charge was made.',
					'Pago cancelado. No se realizó ningún cargo.'
				);
				window.history.replaceState({}, '', window.location.pathname);
			}
		} catch {
			// ignora falha silenciosa ao ler retorno
		}
	});

	// --- Navegação e reset de estado por aba ---
	let tabResetNonce = $state(0);
	let lastVisitedSection: SectionSlug | null = null;
	let skipNextSectionModeReset = false;

	// --- Barra de carregamento interna no botão (ex.: Troca de Formato sem desfoque) ---
	let buttonLoadProgress = $state(0);
	let buttonLoadTimer: ReturnType<typeof setInterval> | null = null;

	function startButtonLoadProgress() {
		if (buttonLoadTimer) {
			clearInterval(buttonLoadTimer);
			buttonLoadTimer = null;
		}
		buttonLoadProgress = 6;
		buttonLoadTimer = setInterval(() => {
			if (buttonLoadProgress < 45) {
				buttonLoadProgress = Math.min(45, buttonLoadProgress + 3);
			} else if (buttonLoadProgress < 78) {
				buttonLoadProgress = Math.min(78, buttonLoadProgress + 2);
			} else if (buttonLoadProgress < 94) {
				buttonLoadProgress = Math.min(94, buttonLoadProgress + 1);
			}
		}, 680);
	}

	function stopButtonLoadProgress() {
		if (buttonLoadTimer) {
			clearInterval(buttonLoadTimer);
			buttonLoadTimer = null;
		}
		buttonLoadProgress = 100;
		setTimeout(() => {
			if (!busy) buttonLoadProgress = 0;
		}, 220);
	}

	function resetSectionToInitialState(targetSection: SectionSlug, preservePresetMode = false) {
		mobileMenuOpen = false;
		langMenuOpen = false;
		errorMessage = null;
		statusMessage = null;
		convMultiLimitWarning = null;
		previewFineTuneActive = false;
		previewFineTuneFile = null;
		previewFineTuneExporter = null;
		previewResult = null;
		activePreviewItem = null;
		ecomShowFormatsModal = false;
		createLauncherOpen = false;
		quickPaletteOpen = false;

		if (!preservePresetMode) {
			formatosMode = null;
			aiStudioMode = null;
			thumbSubTab = 'studio';
		}
		if (targetSection === 'inicio') {
			searchQuery = '';
		}
		tabResetNonce += 1;
	}

	$effect(() => {
		const current = section;
		if (lastVisitedSection !== null && lastVisitedSection !== current) {
			const preserve = skipNextSectionModeReset;
			skipNextSectionModeReset = false;
			resetSectionToInitialState(current, preserve);
		}
		lastVisitedSection = current;
	});

	function navigateTo(nextSection: SectionSlug, preservePresetMode = false) {
		mobileMenuOpen = false;
		langMenuOpen = false;
		if (preservePresetMode) {
			skipNextSectionModeReset = true;
		}
		if (nextSection === section) {
			resetSectionToInitialState(nextSection, preservePresetMode);
			return;
		}
		void goto(buildLocalizedUrl(langSlug, nextSection));
	}

	// Trava de idioma: ativa somente para usuários não-admin que já assinaram Pro ou compraram créditos
	let isLanguageLockedForUser = $derived(
		Boolean(
			appState.token &&
			appState.user &&
			!appState.user.isAdmin &&
			(appState.user.planTier === 'Paid' || Boolean(appState.user.creditRegionLocale))
		)
	);

	async function changeLanguage(newLocale: SupportedLocale) {
		langMenuOpen = false;
		// Usuários que já pagaram Pro ou compraram créditos ficam travados no idioma da compra (Admin é sempre livre)
		if (isLanguageLockedForUser && appState.user) {
			const locked = (appState.user.creditRegionLocale || appState.user.preferredLocale || appState.locale) as SupportedLocale;
			if (newLocale !== locked) {
				return;
			}
		}
		const nextSlug = localeToUrlSlug(newLocale);
		await appState.setLocale(newLocale, true);
		await goto(buildLocalizedUrl(nextSlug, section), { replaceState: false });
	}

	// Mantém no idioma da compra apenas usuários não-admin que já pagaram Pro ou compraram créditos
	$effect(() => {
		if (!isLanguageLockedForUser || !appState.user) return;
		const allowedLocale = (appState.user.creditRegionLocale || appState.user.preferredLocale) as SupportedLocale | undefined;
		if (!allowedLocale || allowedLocale === appState.locale) return;
		const allowedSlug = localeToUrlSlug(allowedLocale);
		if (langSlug !== allowedSlug) {
			void appState.setLocale(allowedLocale, false);
			void goto(buildLocalizedUrl(allowedSlug, section), { replaceState: true });
		}
	});

	function clearOutput() {
		errorMessage = null;
		statusMessage = null;
	}

	function switchAuthMode(next: 'login' | 'register') {
		clearOutput();
		authMode = next;
	}

	function toggleBatchFormat(fmt: string) {
		if (convBatchFormats.includes(fmt)) {
			if (convBatchFormats.length > 1) {
				convBatchFormats = convBatchFormats.filter((f) => f !== fmt);
			}
		} else {
			convBatchFormats = [...convBatchFormats, fmt];
		}
	}

	async function saveResultToLibraryAsync(result: ProcessedPreviewResult) {
		const token = appState.token;
		if (!token) return;
		try {
			const meta = (result.rawMeta ?? {}) as Record<string, unknown>;
			const zipKey = typeof meta.zipArchiveStorageKey === 'string' ? meta.zipArchiveStorageKey : null;

			// Regra específica de E-commerce: salvar SOMENTE o ZIP e uma miniatura da imagem enviada pelo usuário
			if (section === 'ecommerce' && zipKey && result.zipDownload) {
				let userThumbKey = '';
				if (ecomFile) {
					const safeThumb = await resolveBrowserSafePreview(ecomFile, { maxDim: 360, token });
					if (safeThumb?.blob) {
						const thumbFile = new File(
							[safeThumb.blob],
							`thumb_${ecomFile.name.replace(/\.[^.]+$/, '')}.webp`,
							{ type: safeThumb.mimeType || 'image/webp' }
						);
						const uploaded = await api.uploadLibraryImage(token, thumbFile, { skipLibraryRecord: true });
						userThumbKey = uploaded.storageKey || '';
					}
				}
				if (!userThumbKey) {
					const outputs = Array.isArray(meta.outputs) ? (meta.outputs as Array<Record<string, unknown>>) : [];
					userThumbKey =
						String(outputs[0]?.thumbnailStorageKey || outputs[0]?.storageKey || zipKey);
				}

				const portalLabel =
					activeEcomPortalMeta?.labels[appState.locale] ?? (ecomSelectedPortal || 'E-commerce');
				await api.saveLibraryItem(token, {
					category: 'ecommerce',
					folderName: 'E-commerce',
					subFolder: portalLabel,
					title: `${portalLabel} — ${ecomFile?.name ?? result.zipDownload.fileName}`,
					operationType: 'ecommerce-kit-zip',
					changeDetails: `${result.title} · ${result.subtitle}`,
					sourceService: 'media',
					thumbnailStorageKey: userThumbKey,
					assetStorageKey: zipKey,
					assetFileName: result.zipDownload.fileName,
					assetContentType: 'application/zip',
					isEcommerceKit: true,
					width: result.primary?.width ?? null,
					height: result.primary?.height ?? null
				});
				return;
			}

			// Conversão de múltiplos arquivos para 1 formato (ZIP final)
			if (
				section === 'formatos' &&
				result.multiFilesSummary &&
				result.zipDownload &&
				typeof meta.zipArchiveStorageKey === 'string' &&
				meta.zipArchiveStorageKey
			) {
				await api.saveLibraryItem(token, {
					category: 'formatos',
					folderName: 'Formatos',
					subFolder: String(meta.targetFormat || 'ZIP').toUpperCase(),
					title: result.zipDownload.fileName,
					operationType: 'converter-multi-files-zip',
					changeDetails: `${result.title} · ${result.subtitle}`,
					sourceService: 'converter',
					thumbnailStorageKey: meta.zipArchiveStorageKey,
					assetStorageKey: meta.zipArchiveStorageKey,
					assetFileName: result.zipDownload.fileName,
					assetContentType: 'application/zip',
					isEcommerceKit: false,
					width: null,
					height: null
				});
				return;
			}

			// Demais operações (Formatos, Recorte, Estúdio IA, Thumbnails)
			const directKey =
				(typeof meta.storageKey === 'string' && meta.storageKey) ||
				(Array.isArray(meta.outputs) && typeof (meta.outputs[0] as Record<string, unknown>)?.storageKey === 'string'
					? String((meta.outputs[0] as Record<string, unknown>).storageKey)
					: null);

			let sourceService =
				section === 'formatos'
					? 'converter'
					: section === 'ia-studio'
						? 'ai'
						: 'media';

			let assetKey = directKey;
			let thumbKey = directKey;

			// Se a imagem foi renderizada no canvas local (ex: Thumbnail em Camadas), sobe para o storage da biblioteca
			if (!assetKey && result.primary?.blob) {
				const upFile = new File([result.primary.blob], result.primary.fileName, {
					type: result.primary.contentType || 'image/png'
				});
				const uploaded = await api.uploadLibraryImage(token, upFile, { skipLibraryRecord: true });
				if (uploaded.storageKey) {
					assetKey = uploaded.storageKey;
					thumbKey = uploaded.storageKey;
					sourceService = 'library';
				}
			}

			if (!assetKey) return;

			const folderMap: Record<string, { folder: string; sub: string }> = {
				formatos: { folder: 'Formatos', sub: result.primary?.format?.toUpperCase() || 'Conversão' },
				ecommerce: { folder: 'E-commerce', sub: ecomSelectedPortal || 'Personalizado' },
				recorte: { folder: 'Recortes', sub: 'Editor 4 Bordas' },
				'ia-studio': { folder: 'Estúdio IA', sub: 'Manipulação IA' },
				thumbnails: { folder: 'Thumbnails', sub: 'Camadas IA' }
			};
			const mapped = folderMap[section] ?? { folder: 'Projetos', sub: 'Geral' };

			await api.saveLibraryItem(token, {
				category: section,
				folderName: mapped.folder,
				subFolder: mapped.sub,
				title: result.primary?.fileName || result.title,
				operationType: section,
				changeDetails: `${result.title} · ${result.subtitle}`,
				sourceService,
				thumbnailStorageKey: thumbKey || assetKey,
				assetStorageKey: assetKey,
				assetFileName: result.primary?.fileName || 'imagem.png',
				assetContentType: result.primary?.contentType || 'image/png',
				isEcommerceKit: false,
				width: result.primary?.width ?? null,
				height: result.primary?.height ?? null
			});
		} catch {
			// Salvamento na biblioteca é best-effort para nunca interromper o fluxo principal
		}
	}

	async function showPreview(
		result: ProcessedPreviewResult,
		countModification = true,
		customCreditCost?: number
	) {
		let chargeNotice = '';
		if (countModification) {
			const kind =
				section === 'ia-studio' || section === 'thumbnails'
					? 'ai'
					: section === 'formatos'
						? 'converter'
						: 'normal';
			const charge = await appState.registerProjectModification(
				result.title,
				kind,
				undefined,
				customCreditCost
			);
			chargeNotice = ` · ${charge.notice}`;
		}
		previewResult = result;
		activePreviewItem = result.primary;
		resetKitBgEditorState(result.gallery ?? []);
		lastJson = result.rawMeta;
		statusMessage = section === 'formatos' ? null : `${result.title}${chargeNotice}`;
		void saveResultToLibraryAsync(result);
	}

	async function triggerProtectedDownload(blob: Blob, fileName: string) {
		if (section === 'formatos') {
			try {
				await appState.chargeConverterOnDownload(fileName);
			} catch (e) {
				errorMessage = toUserSafeError(e);
				return;
			}
		}
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = fileName;
		a.style.display = 'none';
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		setTimeout(() => URL.revokeObjectURL(url), 1500);
	}

	async function triggerProtectedZipDownload(zipUrl: string, fileName: string) {
		const rawZipKey = (previewResult?.rawMeta as { zipArchiveStorageKey?: string } | undefined)?.zipArchiveStorageKey;
		const gallery = previewResult?.gallery ?? [];

		const computeFinalGalleryItems = (): ProcessedPreviewItem[] => {
			if (selectedPackFileNames.length === 0) return gallery;
			const finalItems: ProcessedPreviewItem[] = [];
			const grouped = new Map<string, ProcessedPreviewItem[]>();
			for (const item of gallery) {
				if (!isSelectablePackVariation(item)) {
					finalItems.push(item);
				} else {
					const gk = getVariationGroupKey(item)!;
					const list = grouped.get(gk) ?? [];
					list.push(item);
					grouped.set(gk, list);
				}
			}
			for (const [, groupItems] of grouped.entries()) {
				const pickedInGroup = groupItems.filter((it) => selectedPackFileNames.includes(it.fileName));
				if (pickedInGroup.length > 0) {
					for (const p of pickedInGroup) finalItems.push(p);
				} else {
					for (const all of groupItems) finalItems.push(all);
				}
			}
			return finalItems;
		};

		if (kitBgModified && gallery.length > 0) {
			packZipFiltering = true;
			try {
				const chosen = computeFinalGalleryItems();
				const zipBlob = await buildClientZipBlob(
					chosen.map((it) => ({ fileName: it.fileName, blob: it.blob }))
				);
				const outName = fileName.replace(/\.zip$/i, '') + `_${chosen.length}_arquivos.zip`;
				await triggerProtectedDownload(zipBlob, outName);
				return;
			} finally {
				packZipFiltering = false;
			}
		}

		if (selectedPackFileNames.length > 0 && rawZipKey && appState.token && gallery.length > 0) {
			packZipFiltering = true;
			try {
				const uniqueFinal = Array.from(new Set(computeFinalGalleryItems().map((it) => it.fileName)));
				const filteredName = fileName.replace(/\.zip$/i, '') + `_${uniqueFinal.length}_arquivos.zip`;
				const filteredBlob = await api.filterEcommerceBundleZip(
					appState.token,
					rawZipKey,
					uniqueFinal,
					filteredName
				);
				await triggerProtectedDownload(filteredBlob, filteredName);
				return;
			} finally {
				packZipFiltering = false;
			}
		}
		const res = await fetch(zipUrl);
		const blob = await res.blob();
		await triggerProtectedDownload(blob, fileName);
	}

	function backToEditor() {
		previewFineTuneActive = false;
		previewFineTuneFile = null;
		previewFineTuneExporter = null;
		previewResult = null;
		activePreviewItem = null;
		selectedPackFileNames = [];
		resetKitBgEditorState([]);
		statusMessage = null;
	}

	function openPostProcessFineTune() {
		if (!activePreviewItem) return;
		previewFineTuneFile = new File([activePreviewItem.blob], activePreviewItem.fileName, {
			type: activePreviewItem.contentType || 'image/png'
		});
		previewFineTuneActive = true;
	}

	async function applyPostProcessFineTune() {
		if (!previewFineTuneExporter || !activePreviewItem || !previewResult) return;
		const adjustedFile = await previewFineTuneExporter();
		const newBlobUrl = URL.createObjectURL(adjustedFile);
		const updatedItem: ProcessedPreviewItem = {
			...activePreviewItem,
			blob: adjustedFile,
			blobUrl: newBlobUrl,
			fileName: adjustedFile.name,
			contentType: adjustedFile.type || 'image/png'
		};

		const updatedGallery = previewResult.gallery.map((g) =>
			g.fileName === activePreviewItem?.fileName ? updatedItem : g
		);
		previewResult = {
			...previewResult,
			primary:
				previewResult.primary?.fileName === activePreviewItem.fileName
					? updatedItem
					: previewResult.primary,
			gallery: updatedGallery
		};
		activePreviewItem = updatedItem;
		previewFineTuneActive = false;
		previewFineTuneFile = null;
		statusMessage = `Ajuste fino aplicado em "${updatedItem.fileName}" — pronto para baixar!`;
	}

	function sendPreviewToGimpEditor() {
		const item = activePreviewItem ?? previewResult?.primary;
		if (!item) return;
		const editedSource = new File([item.blob], item.fileName, { type: item.contentType || 'image/png' });
		openGlobalEditor(editedSource, (newFile) => {
			if (section === 'formatos') convFile = newFile;
			else if (section === 'ecommerce') ecomFile = newFile;
			else if (section === 'recorte') cropFile = newFile;
			else if (section === 'ia-studio') aiFile = newFile;
			else if (section === 'thumbnails') mergeBaseFile = newFile;
			previewResult = null;
			activePreviewItem = null;
		});
	}

	function setResult(res: unknown, okMsg: string) {
		lastJson = res;
		statusMessage = okMsg;
	}

	async function runAction(
		fn: () => Promise<void>,
		options?: string | { useOverlay?: boolean; loadingLabel?: string }
	) {
		clearOutput();
		busy = true;
		const useOverlay = typeof options === 'string' ? true : (options?.useOverlay ?? true);
		const loadingLabel = typeof options === 'string' ? options : options?.loadingLabel;

		if (useOverlay) {
			appState.startGlobalLoading(loadingLabel);
		} else {
			startButtonLoadProgress();
		}

		try {
			await fn();
		} catch (err) {
			errorMessage = toUserSafeError(err, appState.locale);
		} finally {
			busy = false;
			if (useOverlay) {
				appState.stopGlobalLoading();
			} else {
				stopButtonLoadProgress();
			}
		}
	}

	function requireToken(): string {
		if (!appState.token) {
			throw new Error(appState.t.authRequiredBanner);
		}
		return appState.token;
	}

	function applyEcommercePreset(platform: string, w: number, h: number) {
		ecomPlatform = platform;
		ecomWidth = w;
		ecomHeight = h;
		ecomCustomSize = platform === 'Custom';
	}

	function localizedServiceName(item: { namePtBr: string; nameEnUs: string; nameEs419: string }) {
		if (appState.locale === 'en-US') return item.nameEnUs;
		if (appState.locale === 'es-419') return item.nameEs419;
		return item.namePtBr;
	}

	function localizedExecutionMode(raw: string): string {
		if (appState.locale === 'pt-BR') return raw;
		const r = (raw || '').toLowerCase();
		if (r.includes('8 alterações')) return appState.L(raw, 'Standard (up to 8 edits/cycle)', 'Estándar (hasta 8 cambios/ciclo)');
		if (r.includes('16 a 30')) return appState.L(raw, 'Batch 16–30 files (2 tries or download = 4 credits)', 'Lote 16–30 archivos (2 intentos o descarga = 4 créditos)');
		if (r.includes('até 15')) return appState.L(raw, 'Batch up to 15 files (2 tries or download = 2 credits)', 'Lote hasta 15 archivos (2 intentos o descarga = 2 créditos)');
		if (r.includes('2 tentativas')) return appState.L(raw, 'Standard (up to 2 tries or download = 1 credit)', 'Estándar (hasta 2 intentos o descarga = 1 crédito)');
		if (r.includes('5 créditos por geração')) return appState.L(raw, 'Google Gemini AI (5 credits/generation)', 'IA Google Gemini (5 créditos/generación)');
		if (r.includes('2 créditos')) return appState.L(raw, 'AI per use (2 credits)', 'IA por uso (2 créditos)');
		if (r.includes('1 crédito')) return appState.L(raw, 'Standard (1 credit)', 'Estándar (1 crédito)');
		if (r.includes('4 alterações')) return appState.L(raw, 'AI (up to 4 edits/cycle)', 'IA (hasta 4 cambios/ciclo)');
		if (r.includes('ia / vídeo')) return appState.L(raw, 'AI / Video', 'IA / Video');
		if (r.includes('estúdio pro') || r.includes('plano pago')) return appState.L(raw, 'Paid Plan (Pro Studio)', 'Plan Pago (Estudio Pro)');
		if (r.includes('gratuito')) return appState.L(raw, 'Free', 'Gratis');
		return raw;
	}

	function formatPaymentMethods(methods: string[] | undefined): string {
		if (!methods || methods.length === 0) return appState.L('Cartão', 'Card', 'Tarjeta');
		return methods
			.map((m) => {
				const low = m.trim().toLowerCase();
				if (low === 'card') return appState.L('Cartão', 'Card', 'Tarjeta');
				if (low === 'pix') return 'Pix';
				return m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();
			})
			.join(' / ');
	}

	function formatTxType(type: string): string {
		const map: Record<string, [string, string, string]> = {
			Consumption: ['Uso de Serviço', 'Service Usage', 'Uso de Servicio'],
			AdminAdjustment: ['Ajuste Administrativo', 'Admin Adjustment', 'Ajuste Administrativo'],
			Purchase: ['Compra de Créditos', 'Credit Purchase', 'Compra de Créditos'],
			Subscription: ['Assinatura Mensal', 'Monthly Subscription', 'Suscripción Mensual'],
			InitialGrant: ['Bônus Inicial', 'Welcome Credits', 'Créditos Iniciales'],
			Bonus: ['Bônus', 'Bonus', 'Bono'],
			Refund: ['Estorno', 'Refund', 'Reembolso']
		};
		const hit = map[type];
		return hit ? appState.L(hit[0], hit[1], hit[2]) : type;
	}

	function cleanLedgerDescription(reason: string | null | undefined): string {
		const raw = (reason || '').trim();
		if (!raw) return appState.L('Movimentação de créditos', 'Credit transaction', 'Movimiento de créditos');
		// Remove nomes de arquivos (ex: foto_123.png, video.mp4, pack.zip) para manter o extrato limpo e legível
		const cleaned = raw
			.replace(/\b[\w\-. ()]+\.(png|jpe?g|webp|avif|gif|bmp|tiff?|tga|ico|svg|mp4|webm|mov|mp3|wav|ogg|m4a|zip|pdf)\b/gi, '')
			.replace(/\(\s*\)/g, '')
			.replace(/[\s·\-—:]+$/g, '')
			.replace(/\s{2,}/g, ' ')
			.trim();
		return cleaned || appState.L('Uso de ferramenta', 'Tool usage', 'Uso de herramienta');
	}

	async function handleSecureLogin(e: SubmitEvent) {
		e.preventDefault();
		await runAction(async () => {
			const res = await api.loginDirect(loginIdentifier, loginPassword);
			await appState.setSessionToken(res.access_token);
			await goto(buildLocalizedUrl(langSlug, 'inicio'));
		});
	}

	async function handleSecureRegister(e: SubmitEvent) {
		e.preventDefault();
		await runAction(async () => {
			if (regPassword.length < 8) {
				throw new Error('Use uma senha segura com pelo menos 8 caracteres.');
			}
			if (regPassword !== regConfirmPassword) {
				throw new Error('As senhas digitadas não coincidem.');
			}
			await api.registerUser(regUsername, regEmail, regPassword, appState.locale);
			const res = await api.loginDirect(regUsername, regPassword);
			await appState.setSessionToken(res.access_token);
			await appState.setColorScheme(appState.colorScheme);
			let promoNote = '';
			if (regPromoCode.trim().length >= 3) {
				try {
					const localIp = await api.detectClientLocalIp();
					const promoRes = await api.redeemMyPromoCode(res.access_token, regPromoCode.trim(), localIp);
					await appState.refreshUserAndCredits();
					promoStatus = await api.getMyPromoStatus(res.access_token);
					promoNote = ` · 🎁 +${promoRes.promotionalCredits} ${appState.L('créditos promocionais', 'promotional credits', 'créditos promocionales')} (${promoRes.code})!`;
					regPromoCode = '';
				} catch (pErr) {
					promoNote = ` · ⚠️ ${toUserSafeError(pErr, appState.locale)}`;
				}
			}
			await goto(buildLocalizedUrl(langSlug, 'inicio'));
			statusMessage = appState.L(
				`Conta segura criada com ${appState.freePlanInitialCredits} créditos iniciais${promoNote}`,
				`Secure account created with ${appState.freePlanInitialCredits} starter credits${promoNote}`,
				`Cuenta segura creada con ${appState.freePlanInitialCredits} créditos iniciales${promoNote}`
			);
		});
	}

	function handleSocialAuth(provider: 'google' | 'facebook') {
		clearOutput();
		const cfg = socialProviders?.[provider];
		if (cfg?.liveOAuth && cfg.authorizeUrl) {
			window.location.href = cfg.authorizeUrl;
			return;
		}
		socialModalProvider = provider;
		socialEmail = provider === 'google' ? 'usuario.google@gmail.com' : 'usuario.facebook@fb.com';
		socialDisplayName = provider === 'google' ? 'Google Tester' : 'Facebook Tester';
	}

	async function confirmSocialDevLogin(e: SubmitEvent) {
		e.preventDefault();
		if (!socialModalProvider) return;
		const provider = socialModalProvider;
		await runAction(async () => {
			const res = await api.loginSocialDev(provider, socialEmail, socialDisplayName);
			await appState.setSessionToken(res.access_token);
			await appState.setColorScheme(appState.colorScheme);
			socialModalProvider = null;
			await goto(buildLocalizedUrl(langSlug, 'inicio'));
			statusMessage = `Autenticado via ${provider.toUpperCase()} (${appState.user?.email ?? socialEmail})!`;
		});
	}

	function userInitials(username?: string) {
		if (!username) return '';
		return username.slice(0, 2).toUpperCase();
	}

	// ===== SEO DINÂMICO (GOOGLE + BING) =====
	let seoMeta = $derived(buildSeoMetadata(appState.locale, langSlug, section));

	$effect(() => {
		if (typeof document !== 'undefined') {
			document.documentElement.lang = appState.locale;
		}
	});

	// ===== UX: BREADCRUMB, ATALHOS DE TECLADO (Ctrl+K / Escape) & PALETA RÁPIDA =====
	let currentSectionLabel = $derived.by(() => {
		switch (section) {
			case 'inicio':
				return appState.t.railHome;
			case 'formatos':
				return appState.t.railFormat;
			case 'ecommerce':
				return appState.t.railEcommerce;
			case 'recorte':
				return appState.t.railCrop;
			case 'ia-studio':
				return appState.t.railAi;
			case 'thumbnails':
				return appState.t.railThumbnails;
			case 'flyers':
				return appState.t.railFlyers;
			case 'social-midia':
				return appState.t.railSocialMedia;
			case 'biblioteca':
				return appState.t.railLibrary;
			case 'planos':
				return appState.t.railBilling;
			case 'conta':
				return appState.t.railAccount;
			case 'privacidade':
				return appState.t.railPrivacy;
			default:
				return appState.t.railHome;
		}
	});

	let quickPaletteItems = $derived.by(() => {
		const base: { id: string; icon: string; label: string; hint: string; run: () => void }[] = [
			{ id: 'inicio', icon: '🏠', label: appState.t.railHome, hint: appState.L('Página inicial', 'Home page', 'Página de inicio'), run: () => navigateTo('inicio') },
			{ id: 'formatos', icon: '🔄', label: appState.t.tabConverter, hint: 'PNG, JPG, WebP, AVIF, ICO', run: () => navigateTo('formatos') },
			{ id: 'ecommerce', icon: '🛒', label: appState.t.railEcommerce, hint: 'Amazon, Shopify, Mercado Libre, Shopee', run: () => navigateTo('ecommerce') },
			{ id: 'recorte', icon: '✂️', label: appState.t.railCrop, hint: appState.L('Recorte 4 bordas com réguas', '4-edge crop with rulers', 'Recorte 4 bordes con reglas'), run: () => navigateTo('recorte') },
			{ id: 'ia-studio', icon: '✨', label: appState.t.railAi, hint: appState.L('Remover fundo e cenários IA', 'Background removal & AI scenes', 'Quitar fondo y escenarios IA'), run: () => navigateTo('ia-studio') },
			{ id: 'thumbnails', icon: '🎬', label: appState.t.railThumbnails, hint: appState.L('Camadas IA + capa de vídeo', 'AI layers + video cover', 'Capas IA + portada de video'), run: () => navigateTo('thumbnails') },
			{ id: 'flyers', icon: '📰', label: appState.t.railFlyers, hint: appState.L('Flyers e cartazes em camadas', 'Layered flyers & posters', 'Flyers y carteles en capas'), run: () => navigateTo('flyers') },
			{ id: 'social-midia', icon: '📱', label: appState.t.railSocialMedia, hint: appState.L('Posts, Reels, vídeos curtos e áudios com IA', 'Posts, Reels, short videos & AI audio', 'Posts, Reels, videos cortos y audios con IA'), run: () => navigateTo('social-midia') },
			{ id: 'biblioteca', icon: '📚', label: appState.t.railLibrary, hint: appState.L('Seus arquivos e projetos salvos', 'Your saved files and projects', 'Tus archivos y proyectos guardados'), run: () => navigateTo('biblioteca') },
			{ id: 'planos', icon: '💳', label: appState.t.railBilling, hint: appState.L('Planos e pacotes de créditos', 'Plans & credit packs', 'Planes y paquetes de créditos'), run: () => navigateTo('planos') },
			{ id: 'conta', icon: '👤', label: appState.t.railAccount, hint: appState.L('Perfil, senha e extrato', 'Profile, password & ledger', 'Perfil, contraseña y extracto'), run: () => navigateTo('conta') },
			{ id: 'privacidade', icon: '🛡️', label: appState.t.railPrivacy, hint: appState.L('Política de Privacidade (LGPD / GDPR / CCPA)', 'Privacy Policy (CCPA / GDPR / LGPD)', 'Política de Privacidad (ARCO / RGPD)'), run: () => navigateTo('privacidade') },
			{
				id: 'theme',
				icon: appState.colorScheme === 'dark' ? '☀️' : '🌙',
				label: appState.colorScheme === 'dark' ? appState.t.themeLight : appState.t.themeDark,
				hint: appState.L('Alternar tema claro/escuro', 'Toggle light/dark theme', 'Cambiar tema claro/oscuro'),
				run: () => appState.toggleColorScheme()
			}
		];
		const q = quickPaletteQuery.trim().toLowerCase();
		if (!q) return base;
		return base.filter((i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q));
	});

	function handleGlobalKeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
			if (!appState.token) return;
			e.preventDefault();
			quickPaletteOpen = !quickPaletteOpen;
			quickPaletteQuery = '';
			return;
		}
		if (e.key === 'Escape') {
			quickPaletteOpen = false;
			createLauncherOpen = false;
			langMenuOpen = false;
			mobileMenuOpen = false;
		}
	}
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<svelte:head>
	<title>{seoMeta.title}</title>
	<meta name="description" content={seoMeta.description} />
	<meta name="keywords" content={seoMeta.keywords} />
	<meta name="robots" content={seoMeta.robots} />
	<meta name="googlebot" content={seoMeta.robots} />
	<meta name="bingbot" content={seoMeta.robots} />
	<link rel="canonical" href={seoMeta.canonicalUrl} />
	{#each seoMeta.hreflangs as hl (hl.lang)}
		<link rel="alternate" hreflang={hl.lang} href={hl.href} />
	{/each}
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:title" content={seoMeta.title} />
	<meta property="og:description" content={seoMeta.description} />
	<meta property="og:url" content={seoMeta.canonicalUrl} />
	<meta property="og:image" content={DEFAULT_OG_IMAGE} />
	<meta property="og:locale" content={seoMeta.ogLocale} />
	{#each seoMeta.ogLocaleAlternates as altLoc (altLoc)}
		<meta property="og:locale:alternate" content={altLoc} />
	{/each}
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={seoMeta.title} />
	<meta name="twitter:description" content={seoMeta.description} />
	<meta name="twitter:image" content={DEFAULT_OG_IMAGE} />
	{#each seoMeta.jsonLd as schema, idx (idx)}
		{@html `<script type="application/ld+json">${JSON.stringify(schema)}</script>`}
	{/each}
</svelte:head>

<a class="skip-to-content" href="#main-content">Pular para o conteúdo principal</a>

{#if !appState.token}
	<!-- =========================================================================
	     PÁGINA INICIAL DE LOGIN E CADASTRO (Google, Facebook, Login Seguro)
	     ========================================================================= -->
	<div class="auth-page" in:fade={{ duration: 220 }}>
		<header class="auth-topbar">
			<div class="brand">
				<img src="/brand-app-icon.png" alt="MyImgTools" class="brand-icon-img" />
				<div>
					<div class="brand-name">MyImgTools</div>
					<div class="brand-sub">{appState.t.brandTagline}</div>
				</div>
			</div>

			<div class="topbar-controls">
				<nav class="public-top-nav" aria-label="Links públicos">
					<a class="public-nav-link" class:active={section === 'planos'} href={buildLocalizedUrl(langSlug, 'planos')}>
						💳 {appState.L('Planos', 'Plans', 'Planes')}
					</a>
					<a class="public-nav-link" class:active={section === 'faq'} href={buildLocalizedUrl(langSlug, 'faq')}>
						FAQ
					</a>
					<a class="public-nav-link" class:active={section === 'privacidade'} href={buildLocalizedUrl(langSlug, 'privacidade')}>
						{appState.t.railPrivacy}
					</a>
					{#if section === 'privacidade' || section === 'termos' || section === 'faq' || section === 'contato' || section === 'planos'}
						<a class="btn btn-primary" style="padding: 0.35rem 0.75rem; font-size: 0.8rem;" href={buildLocalizedUrl(langSlug, 'inicio')}>
							🔐 {appState.t.signIn}
						</a>
					{/if}
				</nav>

				<!-- Botão dedicado de Linguagem com menu /ptbr, /eng, /esp -->
				<div class="lang-dropdown">
					<button type="button" class="lang-btn" onclick={() => (langMenuOpen = !langMenuOpen)}>
						🌐 {currentLangLabel} ▾
					</button>
					{#if langMenuOpen}
						<div class="lang-popover card">
							<button type="button" class:active={langSlug === 'ptbr'} onclick={() => changeLanguage('pt-BR')}>
								🇧🇷 Português (BR) <span class="mono">/ptbr</span>
							</button>
							<button type="button" class:active={langSlug === 'eng'} onclick={() => changeLanguage('en-US')}>
								🇺🇸 English (US) <span class="mono">/eng</span>
							</button>
							<button type="button" class:active={langSlug === 'esp'} onclick={() => changeLanguage('es-419')}>
								🌎 Español (LatAm) <span class="mono">/esp</span>
							</button>
						</div>
					{/if}
				</div>

				<select
					class="compact-select"
					aria-label="Brand Palette"
					value={appState.brandTheme}
					onchange={(e) => appState.setBrandTheme((e.currentTarget as HTMLSelectElement).value as BrandTheme)}
				>
					<option value="indigo-cyan">Indigo & Cyan</option>
					<option value="emerald-graphite">Emerald & Graphite</option>
					<option value="violet-coral">Violet & Coral</option>
				</select>

				<button class="btn" onclick={() => appState.toggleColorScheme()}>
					{appState.colorScheme === 'dark' ? '☀️ ' + appState.t.themeLight : '🌙 ' + appState.t.themeDark}
				</button>
			</div>
		</header>

		{#if section === 'privacidade'}
			<main id="main-content" class="public-page-container">
				<PrivacyPolicyView />
			</main>
		{:else if section === 'termos' || section === 'faq' || section === 'contato'}
			<main id="main-content" class="public-page-container">
				<PublicLegalAndSupportView mode={section} />
			</main>
		{:else if section === 'planos'}
			<main id="main-content" class="public-page-container">
				<div class="card">
					<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem;">
						<div>
							<h2>💳 {appState.t.regionalOffersTitle}</h2>
							<p class="muted">
								{appState.L('Região', 'Region', 'Región')}: {appState.region} · {appState.L('Moeda', 'Currency', 'Moneda')}: {appState.catalog?.currency ?? '...'} · {appState.L('Pagamento seguro via Stripe', 'Secure payment via Stripe', 'Pago seguro vía Stripe')}
							</p>
						</div>
						<a class="btn btn-primary" href={buildLocalizedUrl(langSlug, 'inicio')}>
							🔐 {appState.L('Criar Conta Grátis', 'Create Free Account', 'Crear Cuenta Gratis')}
						</a>
					</div>

					{#if appState.catalog}
						<div class="plans-grid-balanced" style="margin-top: 1rem;">
							<div class="offer-card">
								<div class="badge">🆓 {appState.L('Plano Gratuito', 'Free Plan', 'Plan Gratuito')}</div>
								<h3 style="margin-top: 0.6rem;">{appState.L('Plano Free', 'Free Plan', 'Plan Gratis')}</h3>
								<div class="offer-price">{appState.L('R$ 0', '$0', '$0')}</div>
								<p class="muted" style="font-size: 0.84rem;">
									{appState.L(
										`${appState.freePlanInitialCredits} créditos iniciais + biblioteca com até 4 itens por 30 dias + troca de formatos, e-commerce e elementos grátis.`,
										`${appState.freePlanInitialCredits} starter credits + library up to 4 items for 30 days + format conversion, e-commerce and free elements.`,
										`${appState.freePlanInitialCredits} créditos iniciales + biblioteca de hasta 4 archivos por 30 días + formatos, e-commerce y elementos gratis.`
									)}
								</p>
								<a class="btn btn-secondary full" href={buildLocalizedUrl(langSlug, 'inicio')}>
									🚀 {appState.L('Começar Grátis', 'Start Free', 'Empezar Gratis')}
								</a>
							</div>
							{#each appState.catalog.offers as offer}
								{@const isAnnualBr = offer.code === 'paid_annual_br'}
								{@const isPaidOffer = offer.offerType === 'Subscription' || isAnnualBr}
								<div class="offer-card {isPaidOffer ? 'offer-featured' : ''}">
									<div class="badge {isPaidOffer ? 'badge-paid' : ''}">
										{#if isAnnualBr}
											🔥 25% OFF · Pix ou Cartão (365 dias)
										{:else if offer.offerType === 'Subscription'}
											{appState.L('⭐ Assinatura Prioritária (30 dias)', '⭐ Priority Subscription (30 days)', '⭐ Suscripción Prioritaria (30 días)')}
										{:else}
											{appState.L('🪙 Pacote de Créditos', '🪙 Credit Pack', '🪙 Paquete de Créditos')}
										{/if}
									</div>
									<h3 style="margin-top: 0.6rem;">{offer.name}</h3>
									<div class="offer-price">{offer.formattedPrice}</div>
									{#if isAnnualBr}
										<div class="muted" style="font-size: 0.78rem; margin-top: -0.25rem; margin-bottom: 0.45rem;">
											Equivalente a R$ {(offer.displayAmount / 12).toFixed(2).replace('.', ',')}/mês · Acesso Pro por 1 ano
										</div>
									{/if}
									<p class="muted" style="font-size: 0.84rem;">{offer.description}</p>
									<div class="muted" style="font-size: 0.78rem; margin-bottom: 0.85rem;">
										{appState.L('Métodos', 'Methods', 'Métodos')}: {formatPaymentMethods(offer.supportedPaymentMethods)}
									</div>
									<a class="btn btn-primary full" href={buildLocalizedUrl(langSlug, 'inicio')}>
										{isAnnualBr
											? '🔥 Assinar Pro Anual (Pix / Cartão)'
											: offer.offerType === 'Subscription'
												? appState.t.checkoutStripeBtn
												: appState.t.buyCreditsBtn}
									</a>
								</div>
							{/each}
						</div>

						<h3 style="margin-top: 1.5rem;">📊 {appState.t.serviceCostsTitle}</h3>
						<div class="table-wrap">
							<table>
								<thead>
									<tr>
										<th>{appState.L('Operação', 'Operation', 'Operación')}</th>
										<th class="nowrap-col">{appState.t.credits}</th>
										<th>{appState.L('Execução', 'Execution', 'Ejecución')}</th>
									</tr>
								</thead>
								<tbody>
									{#each appState.catalog.serviceCosts as cost}
										<tr>
											<td>{localizedServiceName(cost)}</td>
											<td class="nowrap-col"><span class="badge badge-paid">🪙 {cost.creditsCost}</span></td>
											<td class="muted">{localizedExecutionMode(cost.executionMode)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>
			</main>
		{:else}
		<div class="auth-grid" id="main-content">
			<div class="mobile-auth-toggle-wrap">
				<button
					type="button"
					class="btn btn-primary mobile-auth-toggle-btn"
					aria-expanded={mobileAuthExpanded}
					onclick={() => (mobileAuthExpanded = !mobileAuthExpanded)}
				>
					<span>🔐 {appState.L('Login', 'Login', 'Login')}</span>
					<span class="mobile-auth-chevron">{mobileAuthExpanded ? '▴' : '▾'}</span>
				</button>
			</div>

			<section class="auth-showcase card">
				<div class="showcase-hero">
					<img src="/brand-app-icon.png" alt="MyImgTools App Icon" class="showcase-icon" />
					<span class="badge badge-ok">🌍 /{langSlug} · {appState.locale} ({appState.region})</span>
				</div>
				<h1>{appState.t.heroTitle}</h1>
				<p class="muted" style="margin-top: 0.65rem; line-height: 1.55;">{appState.t.heroSubtitle}</p>

				<div class="showcase-features">
					<a class="feature-item feature-item-link" href={buildLocalizedUrl(langSlug, 'ecommerce')}>
						<span class="feature-dot">🛒</span>
						<div>
							<strong>{appState.L('E-commerce', 'E-Commerce', 'E-commerce')}</strong>
							<div class="muted">
								{appState.L(
									'Prepare fotos de produtos para Mercado Livre, Shopee, Amazon e outros marketplaces com 3 variações automáticas de banner e capa vertical.',
									'Prepare product photos for Amazon, Shopify, Shopee, and marketplaces with automatic 3-variation banners and vertical covers.',
									'Prepara fotos de productos para Mercado Libre, Shopee, Amazon y marketplaces con 3 variaciones automáticas de banner y portada vertical.'
								)}
							</div>
						</div>
					</a>
					<a class="feature-item feature-item-link" href={buildLocalizedUrl(langSlug, 'thumbnails')}>
						<span class="feature-dot">🎬</span>
						<div>
							<strong>{appState.L('Thumbnails', 'Thumbnails', 'Miniaturas')}</strong>
							<div class="muted">
								{appState.L(
									'Crie capas chamativas em camadas para YouTube, Reels e Shorts com textos estilizados, elementos transparentes e recorte IA.',
									'Design high-CTR layered thumbnails for YouTube, Reels, and Shorts with styled typography, transparent elements, and AI cutout.',
									'Crea miniaturas llamativas en capas para YouTube, Reels y Shorts con textos estilizados, elementos transparentes y recorte IA.'
								)}
							</div>
						</div>
					</a>
					<a class="feature-item feature-item-link" href={buildLocalizedUrl(langSlug, 'social-midia')}>
						<span class="feature-dot">📱</span>
						<div>
							<strong>{appState.L('Social Mídia', 'Social Media', 'Redes Sociales')}</strong>
							<div class="muted">
								{appState.L(
									'Monte posts, Reels e vídeos curtos em camadas com narração por IA, troca de narrador, músicas livres e linha do tempo.',
									'Build layered social posts, Reels, and short videos with AI voiceover, voice switching, royalty-free music, and multi-track timeline.',
									'Crea posts, Reels y videos cortos en capas con narración por IA, cambio de voz, música libre y línea de tiempo.'
								)}
							</div>
						</div>
					</a>
				</div>

				<div class="row-gap" style="margin-top: 1rem; flex-wrap: wrap;">
					<a class="btn btn-secondary" href={buildLocalizedUrl(langSlug, 'planos')}>
						💳 {appState.L('Ver Planos e Preços', 'View Plans & Pricing', 'Ver Planes y Precios')}
					</a>
					<a class="btn" href={buildLocalizedUrl(langSlug, 'faq')}>
						❓ FAQ
					</a>
				</div>
			</section>

			<section class="auth-card card" class:mobile-auth-expanded={mobileAuthExpanded}>
				<div class="auth-switcher" role="tablist">
					<div class="switcher-pill" class:is-register={authMode === 'register'}></div>
					<button
						type="button"
						role="tab"
						aria-selected={authMode === 'login'}
						class:active={authMode === 'login'}
						onclick={() => switchAuthMode('login')}
					>
						{appState.t.signIn}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={authMode === 'register'}
						class:active={authMode === 'register'}
						onclick={() => switchAuthMode('register')}
					>
						{appState.t.signUp}
					</button>
				</div>

				<div class="social-buttons">
					<button type="button" class="btn social-btn" onclick={() => handleSocialAuth('google')}>
						<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
							<path
								fill="#4285F4"
								d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"
							/>
							<path
								fill="#34A853"
								d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
							/>
							<path
								fill="#FBBC05"
								d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
							/>
							<path
								fill="#EA4335"
								d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
							/>
						</svg>
						{appState.t.continueWithGoogle}
					</button>

					<button type="button" class="btn social-btn" onclick={() => handleSocialAuth('facebook')}>
						<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
							<path
								fill="#1877F2"
								d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.7 4.53-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z"
							/>
						</svg>
						{appState.t.continueWithFacebook}
					</button>
				</div>

				<div class="divider"><span>{appState.t.orSecureLogin}</span></div>

				{#if errorMessage}
					<div class="banner-err" style="margin-bottom: 0.85rem;">⚠️ {errorMessage}</div>
				{/if}
				{#if statusMessage}
					<div class="banner-ok" style="margin-bottom: 0.85rem;">✅ {statusMessage}</div>
				{/if}

				<div class="auth-form-stage">
					{#key authMode}
						{#if authMode === 'login'}
							<form
								class="auth-form"
								onsubmit={handleSecureLogin}
								in:fly={{ x: -24, duration: 240, easing: cubicOut }}
							>
								<h2>{appState.t.secureLoginTitle}</h2>
								<div class="field">
									<label for="auth-id">{appState.t.identifierLabel}</label>
									<input
										id="auth-id"
										type="text"
										required
										autocomplete="username"
										placeholder="usuario ou nome@email.com"
										bind:value={loginIdentifier}
									/>
								</div>
								<div class="field">
									<label for="auth-pass">{appState.t.password}</label>
									<input
										id="auth-pass"
										type="password"
										required
										autocomplete="current-password"
										bind:value={loginPassword}
									/>
								</div>
								<button type="submit" class="btn btn-primary full" disabled={busy}>
									{busy ? appState.t.processing : '🔐 ' + appState.t.signIn}
								</button>

								<button type="button" class="link-switch" onclick={() => switchAuthMode('register')}>
									{appState.t.switchToRegister}
								</button>
							</form>
						{:else}
							<form
								class="auth-form"
								onsubmit={handleSecureRegister}
								in:fly={{ x: 24, duration: 240, easing: cubicOut }}
							>
								<h2>
									{appState.L(
										`Criar conta segura (${appState.freePlanInitialCredits} créditos grátis)`,
										`Create secure account (${appState.freePlanInitialCredits} free credits)`,
										`Crear cuenta segura (${appState.freePlanInitialCredits} créditos gratis)`
									)}
								</h2>
								<div class="field">
									<label for="reg-u">{appState.t.username}</label>
									<input id="reg-u" type="text" required minlength="3" autocomplete="username" bind:value={regUsername} />
								</div>
								<div class="field">
									<label for="reg-e">{appState.t.email}</label>
									<input id="reg-e" type="email" required autocomplete="email" bind:value={regEmail} />
								</div>
								<div class="field">
									<label for="reg-p">{appState.t.password}</label>
									<input
										id="reg-p"
										type="password"
										required
										minlength="8"
										autocomplete="new-password"
										bind:value={regPassword}
									/>
									<div class="strength-bar">
										<div class="strength-fill s-{passwordScore}" style="width: {passwordScore * 25}%;"></div>
									</div>
									<div class="muted" style="font-size: 0.75rem;">
										{appState.t.passwordStrength}:
										<strong>
											{passwordScore <= 1 ? appState.t.weak : passwordScore <= 3 ? appState.t.medium : appState.t.strong}
										</strong>
										(8+ chars, A-Z, 0-9, !@#)
									</div>
								</div>
								<div class="field">
									<label for="reg-c">{appState.t.confirmPassword}</label>
									<input
										id="reg-c"
										type="password"
										required
										autocomplete="new-password"
										bind:value={regConfirmPassword}
									/>
								</div>
								<div class="field">
									<label for="reg-promo">
										🎁 {appState.L('Código Promocional (opcional)', 'Promo Code (optional)', 'Código Promocional (opcional)')}
									</label>
									<input
										id="reg-promo"
										type="text"
										maxlength="40"
										autocomplete="off"
										placeholder={appState.L('Ex: INFLUENCER50', 'e.g. INFLUENCER50', 'Ej: INFLUENCER50')}
										bind:value={regPromoCode}
									/>
								</div>

								<button type="submit" class="btn btn-primary full" disabled={busy}>
									{busy ? appState.t.processing : '🛡️ ' + appState.t.registerBtn}
								</button>

								<button type="button" class="link-switch" onclick={() => switchAuthMode('login')}>
									{appState.t.switchToLogin}
								</button>
							</form>
						{/if}
					{/key}
				</div>
			</section>
		</div>
		{/if}

		<footer class="global-footer">
			<span>© 2026 MyImgTools</span>
			<nav class="global-footer-links" aria-label="Rodapé">
				<a href={buildLocalizedUrl(langSlug, 'planos')}>{appState.L('Planos', 'Plans', 'Planes')}</a>
				<a href={buildLocalizedUrl(langSlug, 'privacidade')}>{appState.t.railPrivacy}</a>
				<a href={buildLocalizedUrl(langSlug, 'termos')}>{appState.L('Termos de Uso', 'Terms of Service', 'Términos de Uso')}</a>
				<a href={buildLocalizedUrl(langSlug, 'faq')}>FAQ</a>
				<a href={buildLocalizedUrl(langSlug, 'contato')}>{appState.L('Contato', 'Contact', 'Contacto')}</a>
			</nav>
		</footer>

		{#if socialModalProvider}
			<div class="modal-backdrop" transition:fade={{ duration: 150 }} role="dialog" aria-modal="true">
				<form class="modal-card card" onsubmit={confirmSocialDevLogin} in:scale={{ start: 0.94, duration: 180 }}>
					<div class="row-between" style="margin-bottom: 0.75rem;">
						<h3>
							{socialModalProvider === 'google' ? '🔵 Google' : '📘 Facebook'} — {appState.t.socialModalTitle}
						</h3>
						<button type="button" class="icon-btn" onclick={() => (socialModalProvider = null)}>✕</button>
					</div>
					<p class="muted" style="margin-bottom: 1rem;">{appState.t.socialModalHint}</p>

					<div class="field">
						<label for="soc-name">Nome da conta</label>
						<input id="soc-name" type="text" required bind:value={socialDisplayName} />
					</div>
					<div class="field">
						<label for="soc-email">E-mail ({socialModalProvider})</label>
						<input id="soc-email" type="email" required bind:value={socialEmail} />
					</div>

					<div class="row-gap" style="justify-content: flex-end; margin-top: 1rem;">
						<button type="button" class="btn" onclick={() => (socialModalProvider = null)}>Cancelar</button>
						<button type="submit" class="btn btn-primary" disabled={busy}>
							{busy ? appState.t.processing : appState.t.socialContinueBtn}
						</button>
					</div>
				</form>
			</div>
		{/if}
	</div>
{:else}
	<!-- =========================================================================
	     PORTAL DESKTOP ESTILO CANVA (SEM FILA PARA USUÁRIOS + ROTAS /{lang}/{btn})
	     ========================================================================= -->
	<div class="canva-shell" class:sidebar-expanded={sidebarExpanded} in:fade={{ duration: 200 }}>
		<!-- BACKDROP MOBILE PARA FECHAR O MENU AO TOCAR FORA -->
		{#if mobileMenuOpen}
			<button
				type="button"
				class="mobile-drawer-backdrop"
				aria-label="Fechar menu lateral"
				onclick={() => (mobileMenuOpen = false)}
			></button>
		{/if}

		<!-- MENU LATERAL ESQUERDO COMPLETO (CADA BOTÃO COM SUA PRÓPRIA URL) -->
		<aside class="canva-sidebar" class:open={mobileMenuOpen} aria-label="Menu principal">
			<div class="rail-top">
				<button
					type="button"
					class="rail-toggle-btn desktop-only"
					aria-label={sidebarExpanded ? 'Recolher menu lateral' : 'Expandir menu completo'}
					aria-expanded={sidebarExpanded}
					title={sidebarExpanded ? 'Modo barra de ícones' : 'Expandir menu completo'}
					onclick={() => (sidebarExpanded = !sidebarExpanded)}
				>
					☰
				</button>

				<a
					class="brand-rail-btn"
					href={buildLocalizedUrl(langSlug, 'inicio')}
					title="MyImgTools — Início"
					onclick={() => resetSectionToInitialState('inicio')}
				>
					<img src="/brand-app-icon.png" alt="MyImgTools" class="brand-icon-img" />
					<div class="brand-text" class:mobile-force-show={true} class:desktop-hidden={!sidebarExpanded}>
						<span class="brand-name">MyImgTools</span>
						<span class="brand-sub">Studio</span>
					</div>
				</a>

				<button
					type="button"
					class="rail-toggle-btn mobile-only mobile-drawer-close"
					aria-label={appState.t.mobileCloseMenu}
					onclick={() => (mobileMenuOpen = false)}
				>
					✕
				</button>
			</div>

			<!-- Botão primário "+ Criar" -> Abre lançador visual com ícones grandes -->
			<button
				type="button"
				class="create-fab"
				title={appState.t.railCreate}
				aria-label={appState.t.railCreate}
				aria-haspopup="dialog"
				aria-expanded={createLauncherOpen}
				onclick={() => {
					mobileMenuOpen = false;
					createLauncherOpen = true;
				}}
			>
				<span class="fab-plus">+</span>
				<span class="fab-label" class:desktop-hidden={!sidebarExpanded}>{appState.t.railCreate}</span>
				{#if !sidebarExpanded}
					<span class="rail-mini-label desktop-only">{appState.t.railCreate}</span>
				{/if}
			</button>

			<!-- Navegação real por URL com tooltips e aria-current -->
			<nav class="canva-nav" aria-label="Ferramentas do Estúdio">
				<a
					class="rail-item"
					class:active={section === 'inicio'}
					aria-current={section === 'inicio' ? 'page' : undefined}
					title={appState.t.railHome}
					aria-label={appState.t.railHome}
					href={buildLocalizedUrl(langSlug, 'inicio')}
					onclick={() => resetSectionToInitialState('inicio')}
				>
					<span class="rail-ico" aria-hidden="true">🏠</span>
					<span class="rail-label">{appState.t.railHome}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'biblioteca'}
					aria-current={section === 'biblioteca' ? 'page' : undefined}
					title={appState.t.railLibrary}
					aria-label={appState.t.railLibrary}
					href={buildLocalizedUrl(langSlug, 'biblioteca')}
					onclick={() => resetSectionToInitialState('biblioteca')}
				>
					<span class="rail-ico" aria-hidden="true">📚</span>
					<span class="rail-label">{appState.t.railLibrary}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'formatos'}
					aria-current={section === 'formatos' ? 'page' : undefined}
					title={appState.t.railFormat}
					aria-label={appState.t.railFormat}
					href={buildLocalizedUrl(langSlug, 'formatos')}
					onclick={() => resetSectionToInitialState('formatos')}
				>
					<span class="rail-ico" aria-hidden="true">🔄</span>
					<span class="rail-label">{appState.t.railFormat}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'ecommerce'}
					aria-current={section === 'ecommerce' ? 'page' : undefined}
					title={appState.t.railEcommerce}
					aria-label={appState.t.railEcommerce}
					href={buildLocalizedUrl(langSlug, 'ecommerce')}
					onclick={() => resetSectionToInitialState('ecommerce')}
				>
					<span class="rail-ico" aria-hidden="true">🛒</span>
					<span class="rail-label">{appState.t.railEcommerce}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'recorte'}
					aria-current={section === 'recorte' ? 'page' : undefined}
					title={appState.t.railCrop}
					aria-label={appState.t.railCrop}
					href={buildLocalizedUrl(langSlug, 'recorte')}
					onclick={() => resetSectionToInitialState('recorte')}
				>
					<span class="rail-ico" aria-hidden="true">✂️</span>
					<span class="rail-label">{appState.t.railCrop}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'ia-studio'}
					aria-current={section === 'ia-studio' ? 'page' : undefined}
					title={appState.t.railAi}
					aria-label={appState.t.railAi}
					href={buildLocalizedUrl(langSlug, 'ia-studio')}
					onclick={() => resetSectionToInitialState('ia-studio')}
				>
					<span class="rail-ico" aria-hidden="true">✨</span>
					<span class="rail-label">{appState.t.railAi}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'thumbnails'}
					aria-current={section === 'thumbnails' ? 'page' : undefined}
					title={appState.t.railThumbnails}
					aria-label={appState.t.railThumbnails}
					href={buildLocalizedUrl(langSlug, 'thumbnails')}
					onclick={() => resetSectionToInitialState('thumbnails')}
				>
					<span class="rail-ico" aria-hidden="true">🎬</span>
					<span class="rail-label">{appState.t.railThumbnails}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'flyers'}
					aria-current={section === 'flyers' ? 'page' : undefined}
					title={appState.t.railFlyers}
					aria-label={appState.t.railFlyers}
					href={buildLocalizedUrl(langSlug, 'flyers')}
					onclick={() => resetSectionToInitialState('flyers')}
				>
					<span class="rail-ico" aria-hidden="true">📰</span>
					<span class="rail-label">{appState.t.railFlyers}</span>
				</a>
				<a
					class="rail-item"
					class:active={section === 'social-midia'}
					aria-current={section === 'social-midia' ? 'page' : undefined}
					title={appState.t.railSocialMedia}
					aria-label={appState.t.railSocialMedia}
					href={buildLocalizedUrl(langSlug, 'social-midia')}
					onclick={() => resetSectionToInitialState('social-midia')}
				>
					<span class="rail-ico" aria-hidden="true">📱</span>
					<span class="rail-label">{appState.t.railSocialMedia}</span>
				</a>

				<div class="rail-sep" role="separator"></div>

				<a
					class="rail-item"
					class:active={section === 'planos'}
					aria-current={section === 'planos' ? 'page' : undefined}
					title={appState.t.railBilling}
					aria-label={appState.t.railBilling}
					href={buildLocalizedUrl(langSlug, 'planos')}
					onclick={() => resetSectionToInitialState('planos')}
				>
					<span class="rail-ico" aria-hidden="true">💳</span>
					<span class="rail-label">{appState.t.railBilling}</span>
				</a>
			</nav>

			<!-- Extras exclusivos no Drawer Mobile (paleta e contadores) -->
			<div class="mobile-drawer-extras">
				{#if appState.user}
					<div class="mobile-drawer-stats">
						<span class="badge">{appState.isCreditLocaleLocked ? '🔒' : '🪙'} {appState.effectiveCreditBalance} {appState.t.credits}</span>
						<span class="badge">🔄 {appState.converterEditCount}/{CONVERTER_EDITS_PER_CYCLE}</span>
						<span class="badge">⚙️ {appState.projectEditCount}/{NORMAL_EDITS_PER_CYCLE}</span>
						<span class="badge">✨ {appState.projectAiEditCount}/{AI_EDITS_PER_CYCLE}</span>
					</div>
				{/if}

				<label class="mobile-drawer-field">
					<span>{appState.t.mobileAppearance}</span>
					<select
						aria-label="Brand Palette"
						value={appState.brandTheme}
						onchange={(e) => appState.setBrandTheme((e.currentTarget as HTMLSelectElement).value as BrandTheme)}
					>
						<option value="indigo-cyan">Indigo & Cyan</option>
						<option value="emerald-graphite">Emerald & Graphite</option>
						<option value="violet-coral">Violet & Coral</option>
					</select>
				</label>
			</div>

			<!-- Rodapé do menu lateral -->
			<div class="rail-bottom">
				{#if appState.user?.isAdmin}
					<a
						class="rail-item"
						class:active={section === 'configuracoes'}
						aria-current={section === 'configuracoes' ? 'page' : undefined}
						href={buildLocalizedUrl(langSlug, 'configuracoes')}
						title={appState.L('Configurações (Admin)', 'Admin Settings', 'Configuración (Admin)')}
						onclick={() => (mobileMenuOpen = false)}
					>
						<span class="rail-ico">⚙️</span>
						<span class="rail-label">{appState.L('Configurações', 'Settings', 'Configuración')}</span>
					</a>
				{/if}

				<button
					class="rail-item"
					onclick={() => appState.toggleColorScheme()}
					title={appState.t.themeLinkedHint}
				>
					<span class="rail-ico">{appState.colorScheme === 'dark' ? '☀️' : '🌙'}</span>
					<span class="rail-label">
						{appState.colorScheme === 'dark' ? appState.t.themeLight : appState.t.themeDark}
					</span>
				</button>

				<a
					class="rail-user-btn"
					class:active={section === 'conta'}
					href={buildLocalizedUrl(langSlug, 'conta')}
					onclick={() => (mobileMenuOpen = false)}
				>
					<span class="canva-avatar">{userInitials(appState.user?.username)}</span>
					{#if appState.user}
						<div class="rail-user-info" class:desktop-hidden={!sidebarExpanded}>
							<strong>{appState.user.username}</strong>
							<span>{appState.user.planTier} · {appState.isCreditLocaleLocked ? '🔒' : '🪙'} {appState.effectiveCreditBalance}</span>
						</div>
					{/if}
				</a>

				<button class="rail-item" onclick={() => appState.logout()} title={appState.t.signOut}>
					<span class="rail-ico">🚪</span>
					<span class="rail-label">{appState.t.signOut}</span>
				</button>

				<a
					class="rail-privacy-link"
					class:active={section === 'privacidade'}
					aria-current={section === 'privacidade' ? 'page' : undefined}
					href={buildLocalizedUrl(langSlug, 'privacidade')}
					title={appState.t.railPrivacy}
					onclick={() => (mobileMenuOpen = false)}
				>
					<span aria-hidden="true">🛡️</span>
					<span>{appState.t.railPrivacy}</span>
				</a>
			</div>
		</aside>

		<!-- PALCO PRINCIPAL ARREDONDADO (ESTILO CANVA) -->
		<div class="canva-stage">
			{#if appState.isCreditLocaleLocked && appState.user?.creditRegionLocale}
				<div class="credit-locale-lock-banner" role="alert">
					<span>🔒 {appState.getCreditLocaleLockMessage()}</span>
					<button
						type="button"
						class="btn btn-primary btn-sm"
						onclick={() => void changeLanguage(appState.user!.creditRegionLocale as SupportedLocale)}
					>
						{appState.L(
							`Voltar para ${appState.creditLockedLanguageLabel}`,
							`Switch to ${appState.creditLockedLanguageLabel}`,
							`Volver a ${appState.creditLockedLanguageLabel}`
						)}
					</button>
				</div>
			{/if}
			<header class="canva-hero">
				<div class="hero-top-row">
					<div class="row-gap hero-left-group">
						<button
							type="button"
							class="btn mobile-only mobile-menu-trigger"
							aria-label={appState.t.mobileMenuLabel}
							aria-expanded={mobileMenuOpen}
							onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
						>
							☰
						</button>
						<span class="mobile-only mobile-page-title">{currentSectionLabel}</span>
					</div>

					<!-- Canto Direito Superior: Paleta + BOTÃO DE LINGUAGEM + ASSINE PAID -->
					<div class="topbar-controls">
						<select
							class="compact-select desktop-only"
							aria-label="Brand Palette"
							value={appState.brandTheme}
							onchange={(e) => appState.setBrandTheme((e.currentTarget as HTMLSelectElement).value as BrandTheme)}
						>
							<option value="indigo-cyan">Indigo & Cyan</option>
							<option value="emerald-graphite">Emerald & Graphite</option>
							<option value="violet-coral">Violet & Coral</option>
						</select>

						<!-- Botão dedicado de Linguagem (liberado para Admin e usuários Free que ainda não pagaram Pro nem compraram créditos) -->
						{#if !isLanguageLockedForUser}
							<div class="lang-dropdown">
								<button type="button" class="lang-btn" onclick={() => (langMenuOpen = !langMenuOpen)}>
									🌐 {currentLangLabel} ▾
								</button>
								{#if langMenuOpen}
									<div class="lang-popover card">
										<button type="button" class:active={langSlug === 'ptbr'} onclick={() => changeLanguage('pt-BR')}>
											🇧🇷 Português (BR) <span class="mono">/ptbr</span>
										</button>
										<button type="button" class:active={langSlug === 'eng'} onclick={() => changeLanguage('en-US')}>
											🇺🇸 English (US) <span class="mono">/eng</span>
										</button>
										<button type="button" class:active={langSlug === 'esp'} onclick={() => changeLanguage('es-419')}>
											🌎 Español (LatAm) <span class="mono">/esp</span>
										</button>
									</div>
								{/if}
							</div>
						{/if}

						{#if appState.user?.planTier !== 'Paid' && appState.user?.planTier !== 'Admin'}
							<a class="upgrade-pill" href={buildLocalizedUrl(langSlug, 'planos')}>
								👑 {appState.t.upgradePaidCta}
							</a>
						{/if}
					</div>
				</div>

				{#if section === 'inicio'}
					<div class="hero-center hero-home-centered">
						<h1 class="canva-title">{appState.t.canvaHeadline}</h1>
						<p class="hero-home-subtitle">
							{appState.L(
								'Digite o que você precisa fazer na plataforma (mesmo com erros de digitação ou por associação).',
								'Type what you want to do on the platform (even with typos or by association).',
								'Escribe lo que necesitas hacer en la plataforma (incluso con errores de escritura o por asociación).'
							)}
						</p>

						<div class="home-search-wrapper">
							<div class="canva-search">
								<span class="search-ico">🔍</span>
								<input
									type="search"
									placeholder={appState.L(
										'Buscar ferramenta ou serviço...',
										'Search tool or service...',
										'Buscar herramienta o servicio...'
									)}
									bind:value={searchQuery}
									onkeydown={(e) => {
										if (e.key === 'Enter' && homeSearchHits.length > 0) {
											e.preventDefault();
											const top = homeSearchHits[0].item;
											searchQuery = '';
											top.action();
										}
									}}
								/>
								{#if searchQuery.trim()}
									<button
										type="button"
										class="search-clear-btn"
										aria-label={appState.L('Limpar busca', 'Clear search', 'Limpiar búsqueda')}
										onclick={() => (searchQuery = '')}
									>
										✕
									</button>
								{/if}
							</div>

							{#if searchQuery.trim().length > 0}
								<div class="home-smart-results" role="listbox">
									{#if homeSearchHits.length > 0}
										<div class="home-smart-header">
											<span>
												✨ {appState.L(
													'Serviços internos encontrados',
													'Internal platform services found',
													'Servicios internos encontrados'
												)}
											</span>
											<small class="muted">
												{appState.L('Enter para abrir o primeiro', 'Press Enter to open top match', 'Enter para abrir el primero')}
											</small>
										</div>
										{#each homeSearchHits as hit (hit.item.id)}
											<button
												type="button"
												class="home-smart-item"
												onclick={() => {
													searchQuery = '';
													hit.item.action();
												}}
											>
												<span class="home-smart-ico">{hit.item.icon}</span>
												<div class="home-smart-text">
													<strong>{hit.item.title}</strong>
													<span>{hit.item.subtitle}</span>
												</div>
												<div class="home-smart-meta">
													{#if hit.matchType === 'fuzzy'}
														<span class="smart-tag smart-tag-fuzzy">
															{appState.L('Correção automática', 'Typo match', 'Corrección automática')}
														</span>
													{:else if hit.matchType === 'association'}
														<span class="smart-tag smart-tag-assoc">
															{appState.L('Por associação', 'By association', 'Por asociación')}
														</span>
													{/if}
													{#if hit.item.credits}
														<span class="smart-credits">🪙 {hit.item.credits} {appState.t.credits}</span>
													{/if}
												</div>
											</button>
										{/each}
									{:else}
										<div class="home-smart-empty">
											<strong>
												{appState.L(
													'Nenhum serviço interno encontrado para essa busca.',
													'No internal service found for that search.',
													'No se encontró ningún servicio interno para esa búsqueda.'
												)}
											</strong>
											<p>
												{appState.L(
													'Esta busca funciona exclusivamente para serviços internos do portal (como remover fundo, flyers, social mídia, thumbnails, e-commerce, troca de formato, recorte, biblioteca e conta).',
													'This search works exclusively for internal platform services (such as background removal, flyers, social media, thumbnails, e-commerce, format converter, crop, library, and account).',
													'Esta búsqueda funciona exclusivamente para servicios internos del portal (como quitar fondo, flyers, social media, miniaturas, e-commerce, cambio de formato, recorte, biblioteca y cuenta).'
												)}
											</p>
										</div>
									{/if}
								</div>
							{/if}
						</div>

						<div class="home-spotlight-grid" aria-label={appState.L('Principais estúdios', 'Featured studios', 'Estudios destacados')}>
							<button
								type="button"
								class="home-spotlight-btn"
								onclick={() => navigateTo('ecommerce')}
							>
								<span class="home-spotlight-ico">🛒</span>
								<strong class="home-spotlight-title">{appState.L('E-commerce', 'E-Commerce', 'E-commerce')}</strong>
								<span class="home-spotlight-desc">
									{appState.L(
										'Gere kits de fotos para marketplaces com fundo editável e 3 variações automáticas de banner e capa vertical.',
										'Generate marketplace photo kits with editable backgrounds and automatic 3-variation banners & vertical covers.',
										'Genera kits de fotos para marketplaces con fondo editable y 3 variaciones automáticas de banner y portada vertical.'
									)}
								</span>
							</button>

							<button
								type="button"
								class="home-spotlight-btn"
								onclick={() => navigateTo('thumbnails')}
							>
								<span class="home-spotlight-ico">🎬</span>
								<strong class="home-spotlight-title">{appState.L('Thumbnails', 'Thumbnails', 'Miniaturas')}</strong>
								<span class="home-spotlight-desc">
									{appState.L(
										'Crie capas chamativas em camadas para YouTube, Reels e Shorts com textos estilizados, elementos e recorte IA.',
										'Design high-CTR layered covers for YouTube, Reels, and Shorts with styled typography, elements, and AI cutout.',
										'Crea portadas llamativas en capas para YouTube, Reels y Shorts con textos estilizados, elementos y recorte IA.'
									)}
								</span>
							</button>

							<button
								type="button"
								class="home-spotlight-btn"
								onclick={() => navigateTo('social-midia')}
							>
								<span class="home-spotlight-ico">📱</span>
								<strong class="home-spotlight-title">{appState.L('Social Mídia', 'Social Media', 'Redes Sociales')}</strong>
								<span class="home-spotlight-desc">
									{appState.L(
										'Monte posts e vídeos curtos em camadas com narração por IA, troca de narrador, músicas livres e linha do tempo.',
										'Create layered social posts and short videos with AI voiceover, voice switching, free music, and timeline.',
										'Crea posts y videos cortos en capas con narración por IA, cambio de voz, música gratis y línea de tiempo.'
									)}
								</span>
							</button>
						</div>
					</div>
				{/if}
			</header>

			<main id="main-content" class="stage-body" tabindex="-1">
				{#if errorMessage}
					<div class="banner-err" role="alert" aria-live="assertive">⚠️ {errorMessage}</div>
				{/if}
				{#if statusMessage}
					<div class="banner-ok" role="status" aria-live="polite">✅ {statusMessage}</div>
				{/if}

				<!-- TELA DEDICADA DE PRÉ-VISUALIZAÇÃO COM TRANSIÇÃO E BOTÃO DE RETORNO -->
				{#if previewResult}
					<section class="preview-view card" in:fly={{ x: 28, duration: 240, easing: cubicOut }}>
						<div class="preview-header">
							<div class="row-gap">
								<button type="button" class="btn" onclick={backToEditor}>
									{appState.t.backToEditor}
								</button>
								<div>
									<h2>🖼️ {previewResult.title}</h2>
									<div class="muted">{previewResult.subtitle}</div>
								</div>
							</div>

							<div class="row-gap">
								{#if section !== 'ecommerce' && activePreviewItem && activePreviewItem.contentType.startsWith('image/') && !previewFineTuneActive}
									<button type="button" class="btn" onclick={sendPreviewToGimpEditor}>
										{appState.t.reopenInEditor}
									</button>
								{/if}
								{#if previewResult.zipDownload}
									<button
										type="button"
										class="btn btn-primary desktop-only-zip-btn"
										disabled={packZipFiltering}
										onclick={() =>
											previewResult?.zipDownload &&
											void triggerProtectedZipDownload(
												previewResult.zipDownload.blobUrl,
												previewResult.zipDownload.fileName
											)}
									>
										{#if packZipFiltering}
											⏳ {appState.L('Montando ZIP...', 'Building ZIP...', 'Creando ZIP...')}
										{:else}
											⬇️ {appState.L('Baixar Arquivo ZIP', 'Download ZIP File', 'Descargar Archivo ZIP')}
										{/if}
									</button>
								{:else if activePreviewItem}
									<button
										type="button"
										class="btn btn-primary"
										onclick={() =>
											activePreviewItem &&
											void triggerProtectedDownload(activePreviewItem.blob, activePreviewItem.fileName)}
									>
										⬇️ {appState.t.downloadResult}
									</button>
								{/if}
							</div>
						</div>

						{#if activePreviewItem}
							<div class="preview-meta-bar">
								{#if activePreviewItem.width && activePreviewItem.height}
									<span class="badge mono">{activePreviewItem.width} × {activePreviewItem.height} px</span>
								{/if}
								{#if activePreviewItem.format}
									<span class="badge mono">{activePreviewItem.format.toUpperCase()}</span>
								{/if}
								{#if activePreviewItem.sizeBytes}
									<span class="badge mono">{(activePreviewItem.sizeBytes / 1024).toFixed(1)} KB</span>
								{/if}
								{#if previewResult.elapsedMs}
									<span class="badge mono">⚡ {previewResult.elapsedMs} ms</span>
								{/if}
								{#if activePreviewItem.storedInR2}
									<span class="badge badge-ok">☁️ Salvo na Nuvem</span>
								{/if}
								<span class="badge">{appState.t.protectedPreviewNotice}</span>
							</div>

							{#if previewFineTuneActive && previewFineTuneFile}
								<div class="post-finetune-wrap">
									<EcommerceCanvasEditor
										file={previewFineTuneFile}
										targetWidth={activePreviewItem.width || activeEcomTargetDims.width}
										targetHeight={activePreviewItem.height || activeEcomTargetDims.height}
										portalDisplayName={activePreviewItem.format || ecomSelectedPortal || 'E-commerce'}
										onRegisterExporter={(fn) => (previewFineTuneExporter = fn)}
									/>
									<div class="row-gap" style="justify-content: flex-end; margin-top: 0.75rem;">
										<button
											type="button"
											class="btn"
											onclick={() => {
												previewFineTuneActive = false;
												previewFineTuneFile = null;
											}}
										>
											{appState.t.ecomCancelFineTuneBtn}
										</button>
										<button type="button" class="btn btn-primary" onclick={applyPostProcessFineTune}>
											{appState.t.ecomApplyFineTuneBtn}
										</button>
									</div>
								</div>
							{:else}
								{#if section === 'ecommerce' && previewResult.gallery.length > 0}
									<div class="kit-bg-editor-bar">
										<div class="kit-bg-editor-head">
											<strong>🎨 {appState.L('Editor de Fundo do Kit (pré-visualizado em todas as imagens)', 'Kit Background Editor (previewed across all images)', 'Editor de Fondo del Kit (previsualizado en todas las imágenes)')}</strong>
											{#if kitBgBusy || kitBgRemovingAi}
												<span class="badge mono">⏳ {appState.L('Aplicando...', 'Applying...', 'Aplicando...')}</span>
											{/if}
										</div>

										<div class="kit-bg-editor-actions">
											<button
												type="button"
												class="btn {kitBgMode === 'keep' ? 'btn-primary' : 'btn-secondary'}"
												disabled={kitBgBusy || kitBgRemovingAi}
												onclick={() => void applyKitBackgroundToAll('keep')}
											>
												🖼️ {appState.L('Manter Fundo', 'Keep Background', 'Mantener Fondo')}
											</button>

											<button
												type="button"
												class="btn {kitBgMode === 'remove' ? 'btn-primary' : 'btn-secondary'}"
												class:btn-loading={kitBgRemovingAi}
												disabled={kitBgBusy || kitBgRemovingAi}
												onclick={() => void handleKitRemoveBackgroundPro()}
											>
												✂️ {appState.L('Remover Fundo com IA', 'Remove Background (AI)', 'Quitar Fondo con IA')}
												{#if !isPaidOrAdminUser}
													<span class="badge badge-paid" style="margin-left: 0.3rem; font-size: 0.66rem;">👑 PRO</span>
												{/if}
											</button>

											<button
												type="button"
												class="btn {kitBgMode === 'solid' ? 'btn-primary' : 'btn-secondary'}"
												disabled={kitBgBusy || kitBgRemovingAi}
												onclick={() => void applyKitBackgroundToAll('solid', kitBgSolidColor)}
											>
												🎨 {appState.L('Fundo Sólido', 'Solid Color', 'Fondo Sólido')}
											</button>

											<button
												type="button"
												class="btn {kitBgMode === 'image' ? 'btn-primary' : 'btn-secondary'}"
												disabled={kitBgBusy || kitBgRemovingAi}
												onclick={() => kitBgCustomInput?.click()}
											>
												📤 {appState.L('Carregar Fundo', 'Upload Background', 'Cargar Fondo')}
											</button>
											<input
												bind:this={kitBgCustomInput}
												type="file"
												accept="image/*"
												style="display: none;"
												onchange={(e) => void handleKitUploadBgFile(e)}
											/>
										</div>

										{#if kitBgMode === 'solid'}
											<div class="kit-bg-solid-row">
												<ColorPalettePicker
													value={kitBgSolidColor}
													onSelect={(hex) => void applyKitBackgroundToAll('solid', hex)}
												/>
											</div>
										{:else if kitBgMode === 'image' && kitBgCustomName}
											<div class="muted" style="font-size: 0.76rem;">
												✅ {appState.L('Fundo carregado:', 'Background loaded:', 'Fondo cargado:')} <strong>{kitBgCustomName}</strong>
											</div>
										{/if}

										<div
											class="kit-tone-controls"
											oninput={scheduleKitToneRecompose}
											onchange={scheduleKitToneRecompose}
										>
											<ToneAdjustmentsPanel
												bind:brightness={kitBrightness}
												bind:contrast={kitContrast}
												bind:gamma={kitGamma}
												compact
											/>
											<div class="kit-scale-row">
												<label for="kit-scale-slider">
													🔍 {appState.t.ecomScaleLabel}: <strong>{kitScalePct}%</strong>
												</label>
												<input
													id="kit-scale-slider"
													type="range"
													min="50"
													max="140"
													bind:value={kitScalePct}
												/>
												<button
													type="button"
													class="btn"
													disabled={kitBgBusy || kitBgRemovingAi}
													onclick={resetKitAdjustments}
												>
													↺ {appState.t.ecomResetBtn}
												</button>
											</div>
										</div>
									</div>
								{/if}

								{#if activePreviewItem.contentType.startsWith('image/') || activePreviewItem.fileName.endsWith('.ico')}
									<div class="transparent-toggle-bar">
										<label class="transparent-toggle-label">
											<input type="checkbox" bind:checked={previewShowTransparent} />
											<span>
												{appState.L(
													'Ver fundo transparente',
													'Show transparent background',
													'Ver fondo transparente'
												)}
											</span>
										</label>
									</div>
								{/if}
								<div
									class="preview-canvas"
									class:checkerboard={previewShowTransparent}
									class:white-stage-bg={!previewShowTransparent}
									oncontextmenu={(e) => e.preventDefault()}
									ondragstart={(e) => e.preventDefault()}
								>
									{#if activePreviewItem.contentType.startsWith('image/') || activePreviewItem.fileName.endsWith('.ico')}
										<ProtectedPreviewCanvas
											blob={activePreviewItem.blob}
											alt={activePreviewItem.fileName}
											maxHeight={480}
										/>
									{:else if activePreviewItem.contentType.startsWith('video/') || activePreviewItem.fileName.endsWith('.mp4') || activePreviewItem.fileName.endsWith('.webm')}
										<video
											class="preview-video-player"
											src={activePreviewItem.blobUrl}
											controls
											controlslist="nodownload noplaybackrate"
											disablepictureinpicture
											oncontextmenu={(e) => e.preventDefault()}
										>
											<track kind="captions" />
										</video>
									{:else}
										<div class="muted">{appState.L('Arquivo pronto para download:', 'File ready for download:', 'Archivo listo para descargar:')} {activePreviewItem.fileName}</div>
									{/if}
								</div>
							{/if}
						{/if}

						{#if previewResult.multiFilesSummary && previewResult.multiFilesSummary.length > 0}
							<div class="preview-meta-bar">
								<span class="badge mono">📦 {previewResult.multiFilesSummary.length} {appState.L('arquivos no ZIP', 'files in ZIP', 'archivos en el ZIP')}</span>
								{#if previewResult.zipDownload?.sizeBytes}
									<span class="badge mono">{(previewResult.zipDownload.sizeBytes / 1024).toFixed(1)} KB</span>
								{/if}
								{#if previewResult.elapsedMs}
									<span class="badge mono">⚡ {previewResult.elapsedMs} ms</span>
								{/if}
							</div>

							<div class="multi-result-list">
								{#each previewResult.multiFilesSummary as item, idx}
									<div class="multi-result-row">
										<span class="multi-result-idx mono">{idx + 1}.</span>
										<div class="multi-result-names">
											<strong>{item.outputFileName}</strong>
											<span class="muted">
												{item.outputWidth} × {item.outputHeight} px · {(item.outputSizeBytes / 1024).toFixed(1)} KB
											</span>
										</div>
										<span class="badge mono">.{item.targetFormat.toUpperCase()}</span>
									</div>
								{/each}
							</div>
						{/if}

						{#if previewResult.gallery.length > 1}
							<div class="preview-thumbs-wrap" class:mobile-open={mobilePreviewThumbsOpen}>
								<button
									type="button"
									class="mobile-thumbs-toggle-btn"
									aria-expanded={mobilePreviewThumbsOpen}
									onclick={() => (mobilePreviewThumbsOpen = !mobilePreviewThumbsOpen)}
								>
									<span>🖼️ {appState.L('Miniaturas da Pré-visualização', 'Preview Thumbnails', 'Miniaturas de Vista Previa')} ({previewResult.gallery.length})</span>
									<span>{mobilePreviewThumbsOpen ? '▴' : '▾'}</span>
								</button>
								<div class="preview-thumbs-collapsible">
							{#if hasSelectableVariationsInGallery}
								<div class="pack-select-bar">
									<span>
										☑️ {appState.L(
											'Clique nas variações de Banner ou Capa de Vídeo/Vertical para escolher quais deseja baixar (formatos padrão já vão inclusos; se não selecionar nenhuma variação, todas serão baixadas).',
											'Click Banner or Video Cover/Vertical variations to pick which ones to download (standard formats are always included; if no variation is selected, all will be downloaded).',
											'Haz clic en las variaciones de Banner o Portada/Vertical para elegir cuáles descargar (los formatos estándar siempre se incluyen; si no seleccionas ninguna, se descargarán todas).'
										)}
									</span>
									{#if selectedPackFileNames.length > 0}
										<div class="pack-select-actions">
											<span class="badge badge-ok">{selectedPackFileNames.length} {appState.L('variação(ões) selecionada(s)', 'variation(s) selected', 'variación(es) seleccionada(s)')}</span>
											<button
												type="button"
												class="btn"
												style="padding: 0.25rem 0.55rem; font-size: 0.74rem;"
												onclick={() => (selectedPackFileNames = [])}
											>
												{appState.L('Limpar seleção', 'Clear selection', 'Limpiar selección')}
											</button>
										</div>
									{/if}
								</div>
							{/if}
							<div
								class="preview-gallery"
								oncontextmenu={(e) => e.preventDefault()}
								ondragstart={(e) => e.preventDefault()}
							>
								{#each previewResult.gallery as item}
									{@const isSelectable = Boolean(previewResult.zipDownload) && isSelectablePackVariation(item)}
									{@const isPicked = isSelectable && selectedPackFileNames.includes(item.fileName)}
									<button
										type="button"
										class="gallery-thumb"
										class:active={activePreviewItem?.fileName === item.fileName}
										class:pack-picked={isPicked}
										onclick={() => {
											previewFineTuneActive = false;
											previewFineTuneFile = null;
											activePreviewItem = item;
											if (isSelectable) {
												togglePackItemSelection(item.fileName);
											}
										}}
									>
										{#if isSelectable}
											<span class="pack-check-badge" class:checked={isPicked} aria-hidden="true">
												{isPicked ? '✓' : ''}
											</span>
										{:else if hasSelectableVariationsInGallery}
											<span class="pack-fixed-badge" title={appState.L('Sempre incluso no pack', 'Always included in pack', 'Siempre incluido en el pack')}>📌</span>
										{/if}
										<ProtectedPreviewCanvas blob={item.blob} alt={item.fileName} compact={true} />
										<span class="mono">{item.format?.toUpperCase() || item.fileName}</span>
									</button>
								{/each}
							</div>
								</div>
							</div>
						{/if}

						{#if previewResult.zipDownload}
							<div class="mobile-bottom-zip-bar">
								<button
									type="button"
									class="btn btn-primary full"
									style="padding: 0.9rem;"
									disabled={packZipFiltering}
									onclick={() =>
										previewResult?.zipDownload &&
										void triggerProtectedZipDownload(
											previewResult.zipDownload.blobUrl,
											previewResult.zipDownload.fileName
										)}
								>
									{#if packZipFiltering}
										⏳ {appState.L('Montando ZIP...', 'Building ZIP...', 'Creando ZIP...')}
									{:else}
										⬇️ {appState.L('Baixar Arquivo ZIP', 'Download ZIP File', 'Descargar Archivo ZIP')}
									{/if}
								</button>
							</div>
						{/if}
					</section>
				{:else}
					<!-- 0. INÍCIO (/{lang}/inicio) — Busca centralizada exclusiva para serviços internos (sem ícones de atalho) -->

				<!-- 1. FORMATOS (/{lang}/formatos) — SELETOR INICIAL EM 3 ELEMENTOS + BOTÃO DE RETORNO -->
				{#if section === 'formatos'}
					{#if formatosMode === null}
						<div class="card">
							<h2>🔄 {appState.t.tabConverter}</h2>
							<p class="muted" style="margin-top: 0.35rem;">
								{appState.L(
									'Escolha abaixo o modo de conversão ideal: uma imagem para um formato, uma imagem em vários formatos (ZIP) ou até 30 imagens convertidas para um único formato (ZIP).',
									'Choose your conversion mode below: one image to one format, one image into multiple formats (ZIP), or up to 30 images converted to a single format (ZIP).',
									'Elige abajo el modo de conversión ideal: una imagen a un formato, una imagen en varios formatos (ZIP) o hasta 30 imágenes convertidas a un solo formato (ZIP).'
								)}
							</p>

							<div class="mode-selector-grid mode-selector-grid-3">
								<button type="button" class="mode-selector-card" onclick={() => (formatosMode = 'single')}>
									<span class="mode-selector-ico">🔄</span>
									<span class="mode-selector-title">{appState.t.primaryActionConverter}</span>
									<span class="mode-selector-desc">
										{appState.L(
											'Converta rapidamente uma imagem entre WebP, AVIF, PNG, JPG, BMP, GIF, TIFF, TGA e ícones Windows .ICO.',
											'Quickly convert one image between WebP, AVIF, PNG, JPG, BMP, GIF, TIFF, TGA and Windows .ICO icons.',
											'Convierte rápidamente una imagen entre WebP, AVIF, PNG, JPG, BMP, GIF, TIFF, TGA e íconos Windows .ICO.'
										)}
									</span>
									<span class="mode-selector-badge">
										{appState.L('Abrir conversor individual →', 'Open single converter →', 'Abrir conversor individual →')}
									</span>
								</button>

								<button type="button" class="mode-selector-card" onclick={() => (formatosMode = 'multi-files')}>
									<span class="mode-selector-ico">🗂️</span>
									<span class="mode-selector-title">
										{appState.L('Múltiplos Arquivos para 1 Formato (ZIP)', 'Multiple Files to 1 Format (ZIP)', 'Múltiples Archivos a 1 Formato (ZIP)')}
									</span>
									<span class="mode-selector-desc">
										{appState.L(
											'Envie até 30 imagens por vez, escolha um único formato de saída e receba tudo convertido em um arquivo ZIP final (até 15 arquivos: 2 créditos · até 30 arquivos: 4 créditos).',
											'Upload up to 30 images at once, choose a single output format, and receive everything converted in one final ZIP file (up to 15 files: 2 credits · up to 30 files: 4 credits).',
											'Sube hasta 30 imágenes a la vez, elige un único formato de salida y recibe todo convertido en un archivo ZIP final (hasta 15 archivos: 2 créditos · hasta 30 archivos: 4 créditos).'
										)}
									</span>
									<span class="mode-selector-badge">
										{appState.L('Converter até 30 arquivos →', 'Convert up to 30 files →', 'Convertir hasta 30 archivos →')}
									</span>
								</button>

								<button type="button" class="mode-selector-card" onclick={() => (formatosMode = 'batch')}>
									<span class="mode-selector-ico">📦</span>
									<span class="mode-selector-title">
										{appState.L('Pacote Multi-Formato (ZIP)', 'Multi-Format Bundle (ZIP)', 'Paquete Multiformato (ZIP)')}
									</span>
									<span class="mode-selector-desc">
										{appState.L(
											'Envie uma imagem e gere simultaneamente vários formatos em um único arquivo ZIP pronto para download.',
											'Upload one image and generate multiple formats simultaneously in a single ready-to-download ZIP file.',
											'Sube una imagen y genera simultáneamente varios formatos en un único archivo ZIP listo para descargar.'
										)}
									</span>
									<span class="mode-selector-badge">
										{appState.L('Abrir pacote ZIP →', 'Open ZIP bundle →', 'Abrir paquete ZIP →')}
									</span>
								</button>
							</div>
						</div>
					{:else if formatosMode === 'single'}
						<div class="card">
							<div class="row-between" style="margin-bottom: 0.85rem; flex-wrap: wrap; gap: 0.5rem;">
								<button type="button" class="btn btn-secondary" onclick={() => (formatosMode = null)}>
									← {appState.L('Voltar às opções', 'Back to options', 'Volver a las opciones')}
								</button>
							</div>

							<h2>🔄 {appState.t.primaryActionConverter}</h2>
							<p class="muted" style="margin-bottom: 1rem;">
								{appState.L(
									'Converta entre WebP, AVIF, PNG, JPG, BMP, GIF, TIFF, TGA e ícones Windows .ICO.',
									'Convert between WebP, AVIF, PNG, JPG, BMP, GIF, TIFF, TGA and Windows .ICO icons.',
									'Convierte entre WebP, AVIF, PNG, JPG, BMP, GIF, TIFF, TGA e íconos Windows .ICO.'
								)}
							</p>

							<div class="field">
								<ImageDropzone
									bind:file={convFile}
									label={appState.t.dropzoneDefaultLabel}
									hint={appState.t.dropzoneDefaultHint}
									onOpenEditor={(f) => openGlobalEditor(f, (edited) => (convFile = edited))}
								/>
							</div>

							<div class="grid-2">
								<div class="field">
									<label for="conv-fmt">{appState.t.targetFormat}</label>
									<select id="conv-fmt" bind:value={convFormat}>
										<option value="webp">WebP ({appState.L('Leve para Web', 'Lightweight for Web', 'Ligero para Web')})</option>
										<option value="avif">AVIF ({appState.L('Máxima compressão', 'Maximum compression', 'Máxima compresión')})</option>
										<option value="png">PNG ({appState.L('Transparência', 'Transparency', 'Transparencia')})</option>
										<option value="jpg">JPG ({appState.L('Compatibilidade', 'Compatibility', 'Compatibilidad')})</option>
										<option value="ico">.ICO ({appState.L('Ícone Windows Multi-size', 'Windows Multi-size Icon', 'Ícono Windows Multitamaño')})</option>
										<option value="bmp">BMP</option>
										<option value="gif">GIF</option>
										<option value="tiff">TIFF</option>
										<option value="tga">TGA</option>
									</select>
								</div>
								<div class="field">
									<label for="conv-q">{appState.t.quality}: <strong>{convQuality}%</strong></label>
									<input id="conv-q" type="range" min="10" max="100" bind:value={convQuality} />
								</div>
							</div>

							{#if convFormat === 'ico'}
								<div class="field">
									<label for="ico-sizes">{appState.L('Tamanhos inclusos no .ICO (px)', 'Sizes included in .ICO (px)', 'Tamaños incluidos en .ICO (px)')}</label>
									<input id="ico-sizes" type="text" bind:value={convIcoSizes} />
								</div>
							{/if}

							<button
								class="btn btn-primary full"
								class:btn-loading={busy}
								style={busy ? `--btn-progress: ${buttonLoadProgress}%` : ''}
								disabled={busy || !convFile}
								onclick={() =>
									runAction(
										async () => {
											const token = requireToken();
											const res = await api.convertImage(
												token,
												convFile!,
												convFormat,
												convQuality,
												convFormat === 'ico' ? convIcoSizes : undefined
											);
											await showPreview(res);
										},
										{ useOverlay: false }
									)}
							>
								{busy ? appState.t.processing : appState.t.convertNow}
							</button>
						</div>
					{:else if formatosMode === 'batch'}
						<div class="card">
							<div class="row-between" style="margin-bottom: 0.85rem; flex-wrap: wrap; gap: 0.5rem;">
								<button type="button" class="btn btn-secondary" onclick={() => (formatosMode = null)}>
									← {appState.L('Voltar às opções', 'Back to options', 'Volver a las opciones')}
								</button>
							</div>

							<h2>📦 {appState.L('Pacote Multi-Formato (ZIP)', 'Multi-Format Bundle (ZIP)', 'Paquete Multiformato (ZIP)')}</h2>
							<p class="muted" style="margin-bottom: 1rem;">
								{appState.L(
									'Envie uma imagem e gere simultaneamente vários formatos em um único arquivo ZIP pronto para download.',
									'Upload one image and generate multiple formats simultaneously in a single ready-to-download ZIP file.',
									'Sube una imagen y genera simultáneamente varios formatos en un único archivo ZIP listo para descargar.'
								)}
							</p>

							<div class="field">
								<ImageDropzone
									bind:file={convBatchFile}
									label={appState.L('Arraste uma imagem para converter em vários formatos', 'Drag an image to convert into multiple formats', 'Arrastra una imagen para convertir en varios formatos')}
									hint={appState.L('Gera todos os formatos marcados abaixo + pacote ZIP', 'Generates all checked formats below + ZIP bundle', 'Genera todos los formatos marcados abajo + paquete ZIP')}
									onOpenEditor={(f) => openGlobalEditor(f, (edited) => (convBatchFile = edited))}
								/>
							</div>

							<div class="format-pills" style="margin-bottom: 0.9rem;">
								{#each ['webp', 'png', 'jpg', 'avif', 'ico', 'bmp', 'gif'] as f}
									<button
										type="button"
										class="cat-pill"
										class:active={convBatchFormats.includes(f)}
										onclick={() => toggleBatchFormat(f)}
									>
										.{f.toUpperCase()}
									</button>
								{/each}
							</div>

							<button
								class="btn btn-primary full"
								class:btn-loading={busy}
								style={busy ? `--btn-progress: ${buttonLoadProgress}%` : ''}
								disabled={busy || !convBatchFile}
								onclick={() =>
									runAction(
										async () => {
											const token = requireToken();
											const res = await api.convertBatchZip(
												token,
												convBatchFile!,
												convBatchFormats.join(','),
												convQuality,
												convIcoSizes
											);
											await showPreview(res);
										},
										{ useOverlay: false }
									)}
							>
								{busy ? appState.t.processing : appState.t.convertBatchZip}
							</button>
						</div>
					{:else}
						<div class="card">
							<div class="row-between" style="margin-bottom: 0.85rem; flex-wrap: wrap; gap: 0.5rem;">
								<button type="button" class="btn btn-secondary" onclick={() => (formatosMode = null)}>
									← {appState.L('Voltar às opções', 'Back to options', 'Volver a las opciones')}
								</button>
								<div class="row-gap">
									<span class="badge mono">
										{convMultiFiles.length} / {MAX_MULTI_CONV_FILES} {appState.L('arquivos', 'files', 'archivos')}
									</span>
									<span class="badge">
										🪙 {convMultiFiles.length > 0 ? getMultiFilesConverterCreditCost(convMultiFiles.length) : 2} {appState.t.credits}
									</span>
								</div>
							</div>

							<h2>🗂️ {appState.L('Múltiplos Arquivos para 1 Formato (ZIP)', 'Multiple Files to 1 Format (ZIP)', 'Múltiples Archivos a 1 Formato (ZIP)')}</h2>
							<p class="muted" style="margin-bottom: 1rem;">
								{appState.L(
									'Selecione ou arraste até 30 imagens por vez. Todas serão convertidas diretamente para o formato escolhido e empacotadas em um arquivo ZIP final. Custo: até 15 arquivos = 2 créditos · de 16 a 30 arquivos = 4 créditos.',
									'Select or drag up to 30 images at once. All files will be converted directly to the chosen format and packed into a single final ZIP archive. Cost: up to 15 files = 2 credits · 16 to 30 files = 4 credits.',
									'Selecciona o arrastra hasta 30 imágenes a la vez. Todas se convertirán directamente al formato elegido y se empaquetarán en un archivo ZIP final. Costo: hasta 15 archivos = 2 créditos · de 16 a 30 archivos = 4 créditos.'
								)}
							</p>

							<div class="field">
								<input
									bind:this={convMultiInputEl}
									type="file"
									accept="image/*"
									multiple
									style="display: none;"
									onchange={(e) => {
										const input = e.currentTarget as HTMLInputElement;
										addMultiConvFiles(input.files);
										input.value = '';
									}}
								/>

								<div
									class="multi-dropzone"
									class:dragging={convMultiDragging}
									role="button"
									tabindex="0"
									ondragover={(e) => {
										e.preventDefault();
										convMultiDragging = true;
									}}
									ondragleave={() => (convMultiDragging = false)}
									ondrop={(e) => {
										e.preventDefault();
										convMultiDragging = false;
										addMultiConvFiles(e.dataTransfer?.files ?? null);
									}}
									onclick={() => convMultiInputEl?.click()}
									onkeydown={(e) => {
										if (e.key === 'Enter' || e.key === ' ') {
											e.preventDefault();
											convMultiInputEl?.click();
										}
									}}
								>
									<span class="multi-dz-ico">🗂️</span>
									<strong>
										{appState.L(
											'Clique ou arraste até 30 imagens aqui',
											'Click or drag up to 30 images here',
											'Haz clic o arrastra hasta 30 imágenes aquí'
										)}
									</strong>
									<span class="muted">
										{appState.L(
											'PNG, JPG, WebP, GIF, BMP, TIFF, AVIF · Limite máximo de 30 arquivos por lote',
											'PNG, JPG, WebP, GIF, BMP, TIFF, AVIF · Maximum limit of 30 files per batch',
											'PNG, JPG, WebP, GIF, BMP, TIFF, AVIF · Límite máximo de 30 archivos por lote'
										)}
									</span>
								</div>

								{#if convMultiLimitWarning}
									<div class="banner-err" style="margin-top: 0.6rem;">⚠️ {convMultiLimitWarning}</div>
								{/if}

								{#if convMultiFiles.length > 0}
									<div class="multi-files-box">
										<div class="row-between" style="margin-bottom: 0.5rem; gap: 0.5rem; flex-wrap: wrap;">
											<span class="muted">
												{convMultiFiles.length} {appState.L('arquivo(s) pronto(s)', 'file(s) ready', 'archivo(s) listo(s)')}
											</span>
											<div class="row-gap">
												{#if convMultiFiles.length < MAX_MULTI_CONV_FILES}
													<button type="button" class="btn btn-secondary" onclick={() => convMultiInputEl?.click()}>
														+ {appState.L('Adicionar mais', 'Add more', 'Agregar más')}
													</button>
												{/if}
												<button type="button" class="btn" onclick={clearMultiConvFiles}>
													{appState.L('Limpar lista', 'Clear list', 'Limpiar lista')}
												</button>
											</div>
										</div>
										<div class="multi-files-list">
											{#each convMultiFiles as f, idx (`${f.name}-${f.size}-${f.lastModified}-${idx}`)}
												<div class="multi-file-chip">
													<span class="multi-file-idx mono">{idx + 1}.</span>
													<div class="multi-file-meta">
														<strong>{f.name}</strong>
														<span class="muted">{(f.size / 1024).toFixed(1)} KB</span>
													</div>
													<button
														type="button"
														class="multi-file-remove"
														aria-label={appState.L('Remover arquivo', 'Remove file', 'Quitar archivo')}
														onclick={() => removeMultiConvFile(idx)}
													>
														✕
													</button>
												</div>
											{/each}
										</div>
									</div>
								{/if}
							</div>

							<div class="grid-2">
								<div class="field">
									<label for="conv-multi-fmt">{appState.t.targetFormat}</label>
									<select id="conv-multi-fmt" bind:value={convMultiFormat}>
										<option value="webp">WebP ({appState.L('Leve para Web', 'Lightweight for Web', 'Ligero para Web')})</option>
										<option value="avif">AVIF ({appState.L('Máxima compressão', 'Maximum compression', 'Máxima compresión')})</option>
										<option value="png">PNG ({appState.L('Transparência', 'Transparency', 'Transparencia')})</option>
										<option value="jpg">JPG ({appState.L('Compatibilidade', 'Compatibility', 'Compatibilidad')})</option>
										<option value="ico">.ICO ({appState.L('Ícone Windows Multi-size', 'Windows Multi-size Icon', 'Ícono Windows Multitamaño')})</option>
										<option value="bmp">BMP</option>
										<option value="gif">GIF</option>
										<option value="tiff">TIFF</option>
										<option value="tga">TGA</option>
									</select>
								</div>
								<div class="field">
									<label for="conv-multi-q">{appState.t.quality}: <strong>{convMultiQuality}%</strong></label>
									<input id="conv-multi-q" type="range" min="10" max="100" bind:value={convMultiQuality} />
								</div>
							</div>

							{#if convMultiFormat === 'ico'}
								<div class="field">
									<label for="conv-multi-ico-sizes">{appState.L('Tamanhos inclusos no .ICO (px)', 'Sizes included in .ICO (px)', 'Tamaños incluidos en .ICO (px)')}</label>
									<input id="conv-multi-ico-sizes" type="text" bind:value={convIcoSizes} />
								</div>
							{/if}

							<button
								class="btn btn-primary full"
								class:btn-loading={busy}
								style={busy ? `--btn-progress: ${buttonLoadProgress}%` : ''}
								disabled={busy || convMultiFiles.length === 0}
								onclick={() =>
									runAction(
										async () => {
											const token = requireToken();
											const res = await api.convertMultiFilesZip(
												token,
												convMultiFiles,
												convMultiFormat,
												convMultiQuality,
												convMultiFormat === 'ico' ? convIcoSizes : undefined
											);
											await showPreview(res, true, getMultiFilesConverterCreditCost(convMultiFiles.length));
										},
										{ useOverlay: false }
									)}
							>
								{busy
									? appState.t.processing
									: appState.L(
											`Converter ${convMultiFiles.length || ''} arquivo(s) para .${convMultiFormat.toUpperCase()} (ZIP)`.replace(/\s+/g, ' ').trim(),
											`Convert ${convMultiFiles.length || ''} file(s) to .${convMultiFormat.toUpperCase()} (ZIP)`.replace(/\s+/g, ' ').trim(),
											`Convertir ${convMultiFiles.length || ''} archivo(s) a .${convMultiFormat.toUpperCase()} (ZIP)`.replace(/\s+/g, ' ').trim()
										)}
							</button>
						</div>
					{/if}
				{/if}

				<!-- 2. E-COMMERCE REGIONAL COM MENU LATERAL DROPDOWN & EDITOR VISUAL (/{lang}/ecommerce) -->
				{#if section === 'ecommerce'}
					<div class="ecom-workspace-grid">
						<!-- PEQUENO MENU LATERAL ESQUERDO (REGIÃO + DROPDOWN DE PORTAIS) -->
						<aside class="card ecom-sidebar">
							<div class="ecom-side-block">
								<label class="ecom-side-label" for="ecom-region-select">
									🌎 {appState.t.ecomRegionTitle}
								</label>
								<select
									id="ecom-region-select"
									class="ecom-region-select"
									value={ecomRegionFilter}
									onchange={(e) => {
										ecomRegionManuallyChanged = true;
										ecomRegionFilter = (e.currentTarget as HTMLSelectElement).value as EcommerceRegionFilter;
									}}
								>
									<option value="BR">{getRegionLabel('BR', appState.locale)}</option>
									<option value="US">{getRegionLabel('US', appState.locale)}</option>
									<option value="LATAM">{getRegionLabel('LATAM', appState.locale)}</option>
									<option value="ALL">{getRegionLabel('ALL', appState.locale)}</option>
								</select>
							</div>

							<!-- MENU DROPDOWN DE PORTAIS FILTRADOS PELA REGIÃO -->
							<div class="ecom-side-block">
								<button
									type="button"
									class="ecom-dropdown-trigger"
									onclick={() => (ecomDropdownOpen = !ecomDropdownOpen)}
								>
									<span class="ecom-dropdown-trigger-labels">
										<span>🏪 {appState.t.ecomPortalsMenuTitle} ({regionalEcomPortals.length})</span>
										<small class="ecom-dropdown-selected-mobile">
											{#if ecomCustomSize}
												⚙️ {appState.t.ecomCustomSize}
											{:else}
												{activeEcomPortalMeta?.icon ?? '🏪'} {(activeEcomPortalMeta?.labels[appState.locale] ?? ecomSelectedPortal) || appState.t.primaryActionEcommerce}
											{/if}
										</small>
									</span>
									<span>{ecomDropdownOpen ? '▴' : '▾'}</span>
								</button>

								{#if ecomDropdownOpen}
									<div class="ecom-dropdown-list">
										{#if regionalEcomPortals.length > 0}
											{#each regionalEcomPortals as p}
												{@const meta = getPortalRegionalMeta(p.portalName, p.platform)}
												{@const isSelected = !ecomCustomSize && ecomSelectedPortal === p.portalName}
												<button
													type="button"
													class="ecom-portal-item"
													class:active={isSelected}
													onclick={() => selectEcommercePortal(p.portalName)}
												>
													<div class="ecom-portal-row">
														<span class="ecom-portal-ico">{meta.icon}</span>
														<div class="ecom-portal-text">
															<strong>{meta.labels[appState.locale]}</strong>
															<small>{meta.countries[appState.locale]}</small>
														</div>
														<span class="badge mono">{p.count}</span>
													</div>
												</button>
											{/each}
										{:else}
											<div class="muted" style="font-size: 0.8rem; padding: 0.5rem;">
												{appState.t.ecomNoPortalsInRegion}
											</div>
										{/if}

										<button
											type="button"
											class="ecom-portal-item"
											class:active={ecomCustomSize}
											onclick={() => {
												ecomCustomSize = true;
												ecomSelectedPreset = null;
												if (typeof window !== 'undefined' && window.innerWidth <= 900) {
													ecomDropdownOpen = false;
												}
											}}
										>
											<div class="ecom-portal-row">
												<span class="ecom-portal-ico">⚙️</span>
												<div class="ecom-portal-text">
													<strong>{appState.t.ecomCustomSize}</strong>
													<small>{ecomWidth} × {ecomHeight} px</small>
												</div>
											</div>
										</button>
									</div>
								{/if}
							</div>

							<!-- BOTÃO SECUNDÁRIO PARA ABRIR FORMATOS FORA DA PRIMEIRA PÁGINA -->
							<div class="ecom-side-actions">
								<button
									type="button"
									class="btn full"
									onclick={() => (ecomShowFormatsModal = true)}
								>
									{appState.t.ecomViewFormatsBtn}
									{#if !ecomCustomSize}
										({ecomPortalPresets.length})
									{/if}
								</button>
							</div>
						</aside>

						<!-- ÁREA PRINCIPAL: SELEÇÃO DE IMAGEM + EDITOR DE POSIÇÃO/TAMANHO + FUNDO CONTEXTUAL -->
						<section class="card ecom-main">
							<div class="row-between" style="margin-bottom: 0.85rem; flex-wrap: wrap; gap: 0.6rem;">
								<div>
									<h2>
										{ecomCustomSize
											? `⚙️ ${appState.t.ecomCustomSize}`
											: `${activeEcomPortalMeta?.icon ?? '🏪'} ${(activeEcomPortalMeta?.labels[appState.locale] ?? ecomSelectedPortal) || appState.t.primaryActionEcommerce}`}
									</h2>
									<p class="muted" style="font-size: 0.84rem;">
										{appState.t.ecomProductImageHint}
									</p>
								</div>
								<div class="row-gap">
									{#if !ecomCustomSize && activeEcomPortalMeta}
										<span class="badge">{activeEcomPortalMeta.countries[appState.locale]}</span>
									{/if}
									{#if ecomSelectedPreset}
										<span class="badge badge-ok">
											{ecomSelectedPreset.name} ({ecomSelectedPreset.targetDimensions.width}×{ecomSelectedPreset.targetDimensions.height})
										</span>
									{/if}
								</div>
							</div>

							{#if !ecomFile}
								<div class="field">
									<ImageDropzone
										bind:file={ecomFile}
										label={appState.t.dropzoneDefaultLabel}
										hint={appState.t.dropzoneDefaultHint}
										allowGimpEditor={false}
									/>
								</div>
							{:else}
								<div class="row-gap" style="margin-bottom: 0.65rem; flex-wrap: wrap;">
									<button
										type="button"
										class="btn btn-secondary"
										class:btn-loading={ecomRemovingBg}
										disabled={busy || ecomRemovingBg}
										onclick={() => void handleEcomFirstScreenRemoveBgPro()}
									>
										{ecomRemovingBg
											? `⏳ ${appState.L('Removendo fundo com IA...', 'Removing background with AI...', 'Quitando fondo con IA...')}`
											: `✂️ ${appState.L('Remover Fundo', 'Remove Background', 'Quitar Fondo')}`}
										{#if !isPaidOrAdminUser}
											<span class="badge badge-paid" style="margin-left: 0.3rem; font-size: 0.66rem;">👑 PRO</span>
										{/if}
									</button>
									{#if ecomOriginalFile && ecomCutoutFile}
										<button
											type="button"
											class="btn {ecomUsingCutout ? 'btn-primary' : 'btn-secondary'}"
											disabled={busy || ecomRemovingBg}
											onclick={toggleEcomCutoutVersion}
										>
											🔄 {ecomUsingCutout
												? appState.L('Sem Fundo (IA) · Ver Original', 'Cutout (AI) · View Original', 'Sin Fondo (IA) · Ver Original')
												: appState.L('Original · Ver Sem Fundo (IA)', 'Original · View Cutout (AI)', 'Original · Ver Sin Fondo (IA)')}
										</button>
									{/if}
								</div>
								<div class="field">
									<EcommerceCanvasEditor
										file={ecomFile}
										targetWidth={activeEcomTargetDims.width}
										targetHeight={activeEcomTargetDims.height}
										portalDisplayName={ecomCustomSize
											? appState.t.ecomCustomSize
											: activeEcomPortalMeta?.labels[appState.locale] ?? ecomSelectedPortal}
										onRegisterExporter={(fn) => (ecomComposeExporter = fn)}
										onChangeFile={() => {
											ecomFile = null;
											ecomOriginalFile = null;
											ecomCutoutFile = null;
											ecomUsingCutout = false;
											ecomComposeExporter = null;
										}}
										onOpenCropEditor={(f) => openGlobalEditor(f, (edited) => (ecomFile = edited))}
									/>
								</div>
							{/if}

							{#if ecomCustomSize}
								<button
									class="btn btn-primary full"
									style="padding: 0.9rem;"
									disabled={busy || !ecomFile}
									onclick={() =>
										runAction(async () => {
											const token = requireToken();
											const prepared = await getPreparedEcommerceFile();
											const res = await api.processEcommerceImage(token, prepared, {
												width: ecomWidth,
												height: ecomHeight,
												format: ecomFormat,
												quality: ecomQuality,
												platform: appState.t.ecomCustomSize
											});
											await showPreview(res);
										})}
								>
									{busy
										? appState.t.processing
										: `${appState.t.ecomGenerateSingle} (${ecomWidth}×${ecomHeight} · ${ecomFormat.toUpperCase()})`}
								</button>
							{:else if ecomSelectedPreset}
								<button
									class="btn btn-primary full"
									style="padding: 0.9rem;"
									disabled={busy || !ecomFile}
									onclick={() =>
										runAction(async () => {
											const token = requireToken();
											const pr = ecomSelectedPreset!;
											const prepared = await getPreparedEcommerceFile();
											const res = await api.processEcommerceImage(token, prepared, {
												width: pr.targetDimensions.width,
												height: pr.targetDimensions.height,
												format: pr.outputFormat,
												quality: pr.quality,
												platform: pr.name
											});
											await showPreview(res);
										})}
								>
									{busy
										? appState.t.processing
										: `${appState.t.ecomGenerateSingle}: ${ecomSelectedPreset.name} (${ecomSelectedPreset.targetDimensions.width}×${ecomSelectedPreset.targetDimensions.height})`}
								</button>
							{:else}
								<button
									class="btn btn-primary full"
									style="padding: 0.9rem;"
									disabled={busy || !ecomFile || !ecomSelectedPortal}
									onclick={() =>
										runAction(async () => {
											const token = requireToken();
											const prepared = await getPreparedEcommerceFile();
											const res = await api.processEcommercePortal(token, prepared, ecomSelectedPortal);
											await showPreview(res);
										})}
								>
									{busy
										? appState.t.processing
										: `${appState.t.ecomGenerateFullKit} · ${activeEcomPortalMeta?.labels[appState.locale] ?? ecomSelectedPortal} (${ecomPortalPresets.length})`}
								</button>
							{/if}
						</section>
					</div>

					<!-- MODAL SECUNDÁRIO DE FORMATOS (FORA DA PRIMEIRA PÁGINA DO E-COMMERCE) -->
					{#if ecomShowFormatsModal}
						<div class="modal-backdrop" role="presentation" onclick={() => (ecomShowFormatsModal = false)}>
							<div
								class="card ecom-formats-modal"
								role="dialog"
								aria-modal="true"
								tabindex="-1"
								onclick={(e) => e.stopPropagation()}
								onkeydown={(e) => {
									if (e.key === 'Escape') ecomShowFormatsModal = false;
								}}
							>
								<div class="row-between" style="margin-bottom: 0.85rem;">
									<div>
										<h3>📐 {appState.t.ecomFormatsModalTitle}</h3>
										<span class="muted" style="font-size: 0.82rem;">
											{ecomCustomSize
												? appState.t.ecomCustomSize
												: activeEcomPortalMeta?.labels[appState.locale] ?? ecomSelectedPortal}
										</span>
									</div>
									<button type="button" class="btn btn-secondary" onclick={() => (ecomShowFormatsModal = false)}>
										{appState.t.ecomHideFormatsBtn}
									</button>
								</div>

								{#if !ecomCustomSize}
									<div class="official-formats-notice">
										<span>🏛️</span>
										<p>
											{appState.L(
												'Para sua tranquilidade e máxima conformidade, todas as especificações de dimensões e formatos exibidas abaixo são obtidas diretamente das páginas oficiais de cada plataforma de e-commerce e passam por atualização semanal automática.',
												'For your peace of mind and full compliance, all dimension and format specifications listed below are sourced directly from each e-commerce platform’s official documentation and are automatically updated on a weekly basis.',
												'Para su tranquilidad y máximo cumplimiento, todas las especificaciones de dimensiones y formatos mostradas a continuación se obtienen directamente de las páginas oficiales de cada plataforma de e-commerce y se actualizan automáticamente cada semana.'
											)}
										</p>
									</div>
								{/if}

								{#if ecomCustomSize}
									<div class="grid-2">
										<div class="field">
											<label for="ecom-w">{appState.t.width}</label>
											<input id="ecom-w" type="number" min="100" bind:value={ecomWidth} />
										</div>
										<div class="field">
											<label for="ecom-h">{appState.t.height}</label>
											<input id="ecom-h" type="number" min="100" bind:value={ecomHeight} />
										</div>
									</div>
									<div class="format-pills" style="margin-bottom: 0.85rem;">
										{#each ['webp', 'jpg', 'png', 'avif'] as f}
											<button
												type="button"
												class="cat-pill"
												class:active={ecomFormat === f}
												onclick={() => (ecomFormat = f)}
											>
												.{f.toUpperCase()}
											</button>
										{/each}
									</div>
									<div class="field">
										<label for="ecom-q">{appState.t.quality}: <strong>{ecomQuality}%</strong></label>
										<input id="ecom-q" type="range" min="60" max="100" bind:value={ecomQuality} />
									</div>
								{:else}
									{#if ecomSelectedPreset}
										<div style="margin-bottom: 0.65rem;">
											<button
												type="button"
												class="btn"
												onclick={() => {
													ecomSelectedPreset = null;
													ecomShowFormatsModal = false;
												}}
											>
												📦 {appState.t.ecomGenerateFullKit} ({ecomPortalPresets.length})
											</button>
										</div>
									{/if}
									<div class="portal-presets-list">
										{#if ecomPortalPresets.length}
											{#each ecomPortalPresets as pr}
												<button
													type="button"
													class="preset-spec-card"
													class:active={ecomSelectedPreset?.id === pr.id}
													onclick={() => {
														ecomSelectedPreset = ecomSelectedPreset?.id === pr.id ? null : pr;
														ecomShowFormatsModal = false;
													}}
												>
													<div class="row-between full">
														<strong>{pr.name}</strong>
														<span class="badge badge-ok">{pr.imageType}</span>
													</div>
													<div class="spec-meta mono">
														<span>{pr.targetDimensions.width} × {pr.targetDimensions.height} px</span>
														<span>{pr.outputFormat}</span>
														<span>Q{pr.quality}%</span>
													</div>
													{#if pr.formattingSummaryText || pr.formattingDescription}
														<div class="spec-desc">{pr.formattingSummaryText || pr.formattingDescription}</div>
													{/if}
												</button>
											{/each}
										{:else}
											<div class="muted">{appState.t.ecomNoPortalsInRegion}</div>
										{/if}
									</div>
								{/if}
							</div>
						</div>
					{/if}
				{/if}

				<!-- 3. RECORTE COM RÉGUAS DO EDITOR & MARCAÇÕES MANUAIS (/{lang}/recorte) -->
				{#if section === 'recorte'}
					<div class="card">
						<div class="row-between" style="margin-bottom: 1rem;">
							<div>
								<h2>✂️ {appState.t.primaryActionCrop}</h2>
								<p class="muted">
									{appState.L(
										'Use as réguas do Editor, arraste as alças na imagem ou digite as marcações manuais em pixels.',
										'Use the editor rulers, drag the handles on the image, or enter exact pixel crop values.',
										'Usa las reglas del editor, arrastra los bordes en la imagen o ingresa los valores exactos en píxeles.'
									)}
								</p>
							</div>
							{#if cropFile}
								<button class="btn" onclick={() => (cropFile = null)}>
									🔄 {appState.L('Trocar Imagem', 'Change Image', 'Cambiar Imagen')}
								</button>
							{/if}
						</div>

						{#if !cropFile}
							<ImageDropzone
								bind:file={cropFile}
								allowGimpEditor={false}
								label={appState.L(
									'Arraste a imagem que deseja recortar ou clique para selecionar',
									'Drag the image you want to crop or click to select',
									'Arrastra la imagen que deseas recortar o haz clic para seleccionar'
								)}
								hint={appState.L(
									'Abre automaticamente no Editor com réguas em pixels e marcações manuais',
									'Opens automatically in the Editor with pixel rulers and manual crop inputs',
									'Se abre automáticamente en el Editor con reglas en píxeles y recorte manual'
								)}
							/>
						{:else}
							<GimpImageEditor
								file={cropFile}
								mode="inline"
								{busy}
								onApplyServerCrop={(opts) =>
									runAction(async () => {
										const token = requireToken();
										const res = await api.cropGimp4Edges(token, opts.adjustedFile ?? cropFile!, opts);
										await showPreview(res);
									})}
							/>
						{/if}
					</div>
				{/if}

				<!-- 4. IA STUDIO — SELETOR INICIAL ENTRE REMOVER FUNDO E CRIAR CENÁRIO COM IA (/{lang}/ia-studio) -->
				{#if section === 'ia-studio'}
					<div class="card">
						{#if aiStudioMode === null}
							<h2>✨ {appState.L('Estúdio de Edição com IA', 'AI Editing Studio with AI', 'Estudio de Edición con IA')}</h2>
							<p class="muted" style="margin-top: 0.35rem;">
								{appState.L(
									'Selecione o tipo de edição com IA que deseja realizar antes de enviar sua imagem.',
									'Choose the AI editing workflow you want to perform before uploading your image.',
									'Selecciona el tipo de edición con IA que deseas realizar antes de subir tu imagen.'
								)}
							</p>

							<div class="mode-selector-grid">
								<button type="button" class="mode-selector-card" onclick={() => (aiStudioMode = 'remove-bg')}>
									<span class="mode-selector-ico">🪄</span>
									<span class="mode-selector-title">
										{appState.L('Remover Fundo com IA', 'Remove Background with AI', 'Quitar Fondo con IA')}
									</span>
									<span class="mode-selector-desc">
										{appState.L(
											'Recorte automático de alta precisão deixando o fundo 100% transparente (PNG Alpha=0) pronto para logos e produtos.',
											'High-precision automatic cutout leaving a 100% transparent background (PNG Alpha=0) ready for logos and products.',
											'Recorte automático de alta precisión dejando el fondo 100% transparente (PNG Alpha=0) listo para logos y productos.'
										)}
									</span>
									<span class="mode-selector-badge">
										{appState.L('Selecionar e enviar imagem →', 'Select and upload image →', 'Seleccionar y subir imagen →')}
									</span>
								</button>

								<button type="button" class="mode-selector-card" onclick={() => (aiStudioMode = 'contextual')}>
									<span class="mode-selector-ico">🎨</span>
									<span class="mode-selector-title">
										{appState.L('Criar Cenário com IA', 'Create Scene with AI', 'Crear Escenario con IA')}
									</span>
									<span class="mode-selector-desc">
										{appState.L(
											'Recorta seu objeto ou pessoa e gera um cenário profissional sob medida com iluminação realista usando IA.',
											'Cuts out your product or subject and generates a custom professional scene with realistic lighting using AI.',
											'Recorta tu producto o persona y genera un escenario profesional a medida con iluminación realista usando IA.'
										)}
									</span>
									<span class="mode-selector-badge">
										{appState.L('Selecionar e enviar imagem →', 'Select and upload image →', 'Seleccionar y subir imagen →')}
									</span>
								</button>
							</div>
						{:else}
							<div class="row-between" style="margin-bottom: 1rem; flex-wrap: wrap; gap: 0.6rem;">
								<div class="row-gap">
									<button type="button" class="btn btn-secondary" onclick={() => (aiStudioMode = null)}>
										← {appState.L('Voltar às opções', 'Back to options', 'Volver a las opciones')}
									</button>
									<div>
										<h2>
											{aiStudioMode === 'remove-bg'
												? '🪄 ' + appState.L('Remover Fundo com IA', 'Remove Background with AI', 'Quitar Fondo con IA')
												: '🎨 ' + appState.L('Criar Cenário com IA', 'Create Scene with AI', 'Crear Escenario con IA')}
										</h2>
									</div>
								</div>
							</div>

							<div class="field">
								<ImageDropzone
									bind:file={aiFile}
									label={appState.L('Arraste a foto do objeto ou pessoa aqui', 'Drag the object or person photo here', 'Arrastra la foto del objeto o persona aquí')}
									hint={appState.L('Recorte automático inteligente com fundo 100% transparente', 'Smart automatic cutout with 100% transparent background', 'Recorte automático inteligente con fondo 100% transparente')}
									onOpenEditor={(f) => openGlobalEditor(f, (edited) => (aiFile = edited))}
								/>
							</div>

							{#if aiStudioMode === 'remove-bg'}
								<div class="sub-panel">
									<p class="muted" style="margin-bottom: 0.85rem;">
										{appState.L(
											'Remove o fundo deixando 100% transparente (canal Alpha=0) pronto para virar logo, selo ou foto de catálogo.',
											'Removes the background leaving true 100% transparency (Alpha=0) ready for logos, badges or product catalogs.',
											'Elimina el fondo dejando 100% de transparencia real (Alpha=0) listo para logos, sellos o fotos de catálogo.'
										)}
									</p>
									<button
										class="btn btn-primary full"
										disabled={busy || !aiFile}
										onclick={() =>
											runAction(async () => {
												const token = requireToken();
												const res = await api.removeBackgroundAi(token, aiFile!);
												await showPreview(res);
											})}
									>
										{busy ? appState.t.processing : '🪄 ' + appState.L('Remover Fundo com IA', 'Remove Background with AI', 'Quitar Fondo con IA')}
									</button>
									<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>
								</div>
							{:else}
								<div class="sub-panel">
									<div class="preset-chips">
										<button
											type="button"
											class="cat-pill"
											onclick={() => (aiPrompt = appState.L('Estúdio minimalista branco com iluminação suave e sombra natural', 'Minimalist white studio with soft lighting and natural shadow', 'Estudio minimalista blanco con iluminación suave y sombra natural'))}
										>
											🤍 {appState.L('Estúdio Minimalista', 'Minimalist Studio', 'Estudio Minimalista')}
										</button>
										<button
											type="button"
											class="cat-pill"
											onclick={() => (aiPrompt = appState.L('Mesa de madeira rústica aquecida por luz natural da manhã', 'Rustic wooden table warmed by natural morning sunlight', 'Mesa de madera rústica iluminada por luz natural de la mañana'))}
										>
											🪵 {appState.L('Mesa de Madeira', 'Wooden Table', 'Mesa de Madera')}
										</button>
										<button
											type="button"
											class="cat-pill"
											onclick={() => (aiPrompt = appState.L('Bancada de mármore branco de luxo com reflexo suave dourado', 'Luxury white marble countertop with soft golden reflection', 'Encimera de mármol blanco de lujo con suave reflejo dorado'))}
										>
											💎 {appState.L('Mármore Luxo', 'Luxury Marble', 'Mármol Lujo')}
										</button>
										<button
											type="button"
											class="cat-pill"
											onclick={() => (aiPrompt = appState.L('Cenário futurista com luzes neon índigo e ciano desfocadas', 'Futuristic studio backdrop with blurred indigo and cyan neon lights', 'Escenario futurista con luces neón índigo y cian desenfocadas'))}
										>
											⚡ Neon Studio
										</button>
									</div>

									<div class="field">
										<label for="ai-prompt">{appState.t.contextPromptLabel}</label>
										<AutoGrowPromptBox
											id="ai-prompt"
											compact
											minRows={2}
											placeholder={appState.t.contextPromptLabel}
											bind:value={aiPrompt}
										/>
									</div>

									<button
										class="btn btn-primary full"
										disabled={busy || !aiFile}
										onclick={() =>
											runAction(async () => {
												const token = requireToken();
												const res = await api.contextualBackgroundAi(token, aiFile!, aiPrompt);
												await showPreview(res);
											})}
									>
										{busy ? appState.t.processing : '🎨 ' + appState.t.generateContextualBg}
									</button>
									<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>
								</div>
							{/if}
						{/if}
					</div>
				{/if}

				<!-- 5. THUMBNAILS — ESTÚDIO CENTRAL DE CAMADAS COM IA + EXTRAIR CAPA (/{lang}/thumbnails) -->
				{#if section === 'thumbnails'}
					<div class="card">
						<button
							type="button"
							class="btn btn-primary mobile-thumb-bar-btn"
							aria-expanded={mobileThumbHeaderExpanded}
							onclick={() => (mobileThumbHeaderExpanded = !mobileThumbHeaderExpanded)}
						>
							<span class="mobile-thumb-bar-left">
								<span>🎬 {appState.L('Thumbnails', 'Thumbnails', 'Miniaturas')}</span>
								<span class="mobile-thumb-format-pill">
									{thumbSubTab === 'studio' ? currentThumbFormatLabel : `${videoTargetW}×${videoTargetH}`}
								</span>
							</span>
							<span>{mobileThumbHeaderExpanded ? '▴' : '▾'}</span>
						</button>
						<div class="row-between thumb-header-collapsible" class:mobile-expanded={mobileThumbHeaderExpanded} style="margin-bottom: 1rem;">
							<div>
								<h2>🎬 {appState.L('Estúdio Central de Thumbnails & Camadas com IA', 'Central Thumbnail & Layers Studio with AI', 'Estudio Central de Miniaturas y Capas con IA')}</h2>
								<p class="muted">
									{appState.L(
										'Crie thumbnails com IA fatoradas em camadas editáveis (até 10 imagens com remoção de fundo + 4 textos estilo Reels) ou extraia frames de vídeo.',
										'Create AI thumbnails factored into editable layers (up to 10 images with background removal + 4 Reels-style texts) or extract video frames.',
										'Crea miniaturas con IA separadas en capas editables (hasta 10 imágenes sin fondo + 4 textos estilo Reels) o extrae fotogramas de video.'
									)}
								</p>
							</div>
							<div class="sub-nav-pills">
								<button
									type="button"
									class="sub-pill"
									class:active={thumbSubTab === 'studio'}
									onclick={() => (thumbSubTab = 'studio')}
								>
									✨ {appState.L('Estúdio de Camadas (IA + Reels)', 'Layers Studio (AI + Reels)', 'Estudio de Capas (IA + Reels)')}
								</button>
								<button
									type="button"
									class="sub-pill"
									class:active={thumbSubTab === 'extract'}
									onclick={() => (thumbSubTab = 'extract')}
								>
									📸 {appState.t.extractVideoThumb}
								</button>
							</div>
						</div>

						{#if thumbSubTab === 'studio'}
							{#key tabResetNonce}
								<CentralLayerStudio
									token={appState.token}
									locale={appState.locale}
									mobileHeaderExpanded={mobileThumbHeaderExpanded}
									onOpenGimpEditor={(f, cb) => openGlobalEditor(f, cb)}
									onRenderPreview={(res) => void showPreview(res, false)}
									onFormatChange={(lbl) => (currentThumbFormatLabel = lbl)}
								/>
							{/key}
						{:else}
							<div class="field">
								<ImageDropzone
									accept="video/*"
									allowGimpEditor={false}
									bind:file={videoFile}
									label="Arraste seu vídeo (MP4, MOV, WebM) ou clique para selecionar"
									hint="Extração rápida de frame em alta definição"
								/>
							</div>

							<div class="ecom-options-bar" style="margin-bottom: 1rem;">
								<div class="format-pills">
									<button
										type="button"
										class="cat-pill"
										class:active={videoTargetW === 1280 && videoTargetH === 720}
										onclick={() => {
											videoTargetW = 1280;
											videoTargetH = 720;
										}}
									>
										YouTube HD (1280×720)
									</button>
									<button
										type="button"
										class="cat-pill"
										class:active={videoTargetW === 1920 && videoTargetH === 1080}
										onclick={() => {
											videoTargetW = 1920;
											videoTargetH = 1080;
										}}
									>
										Full HD (1920×1080)
									</button>
									<button
										type="button"
										class="cat-pill"
										class:active={videoTargetW === 1080 && videoTargetH === 1920}
										onclick={() => {
											videoTargetW = 1080;
											videoTargetH = 1920;
										}}
									>
										Reels / Shorts (1080×1920)
									</button>
								</div>

								<div class="quality-inline">
									<label for="vid-sec">Momento do vídeo: <strong>{videoTime}s</strong></label>
									<input id="vid-sec" type="number" min="0" step="0.5" bind:value={videoTime} />
								</div>
							</div>

							<button
								class="btn btn-primary full"
								disabled={busy || !videoFile}
								onclick={() =>
									runAction(async () => {
										const token = requireToken();
										const res = await api.extractVideoThumbnail(token, videoFile!, videoTime, videoTargetW, videoTargetH);
										await showPreview(res);
									})}
							>
								{busy ? appState.t.processing : '📸 Extrair Capa do Vídeo Agora'}
							</button>
						{/if}
					</div>
				{/if}

				<!-- 4.5 BIBLIOTECA DO USUÁRIO (ÁRVORE + VISUALIZADOR LATERAL) (/{lang}/biblioteca) -->
				{#if section === 'biblioteca'}
					<UserLibraryView
						token={appState.token}
						onUpgradeClick={() => navigateTo('planos')}
						onReuseImageInSection={(targetSection, reusedFile) => {
							if (targetSection === 'ecommerce') ecomFile = reusedFile;
							else if (targetSection === 'recorte') cropFile = reusedFile;
							else if (targetSection === 'ia-studio') aiFile = reusedFile;
							else if (targetSection === 'formatos') convFile = reusedFile;
							statusMessage = `"${reusedFile.name}" carregado da biblioteca no editor!`;
							navigateTo(targetSection);
						}}
					/>
				{/if}

				<!-- 5.5 FLYERS — ESTÚDIO AVANÇADO DE FLYERS & CARTAZES EM CAMADAS (/{lang}/flyers) -->
				{#if section === 'flyers'}
					<div class="card">
						<div class="row-between" style="margin-bottom: 1rem;">
							<div>
								<h2>📰 {appState.L('Estúdio de Flyers', 'Flyers Studio', 'Estudio de Flyers')}</h2>
								<p class="muted">
									{appState.L(
										'Crie seu flyer com auxílio de IA separando tudo em camadas para facilitar o processo.',
										'Create your flyer with AI assistance, separating everything into layers to make the process easier.',
										'Crea tu flyer con ayuda de IA separando todo en capas para facilitar el proceso.'
									)}
								</p>
							</div>
						</div>
						{#key tabResetNonce}
							<FlyerStudioEditor
								token={appState.token}
								locale={appState.locale}
								onRenderPreview={(res) => void showPreview(res, false)}
							/>
						{/key}
					</div>
				{/if}

				<!-- 5.6 SOCIAL MÍDIA — POSTS, VÍDEO CURTO COM IA, ÁUDIO E MÚSICAS EM CAMADAS (/{lang}/social-midia) -->
				{#if section === 'social-midia'}
					<div class="card">
						{#key tabResetNonce}
							<SocialMediaStudioEditor
								token={appState.token}
								locale={appState.locale}
								onRenderPreview={(res) => void showPreview(res, false)}
							/>
						{/key}
					</div>
				{/if}

				<!-- 6. PLANOS E ASSINATURAS (/{lang}/planos) -->
				{#if section === 'planos'}
					<div class="card">
						<div class="row-between">
							<div>
								<h2>💳 {appState.t.regionalOffersTitle}</h2>
								<p class="muted">
									{appState.L('Região', 'Region', 'Región')}: {appState.region} · {appState.L('Moeda', 'Currency', 'Moneda')}: {appState.catalog?.currency ?? '...'} · {appState.L('Pagamento seguro', 'Secure payment', 'Pago seguro')}
								</p>
							</div>
							<button class="btn" onclick={() => appState.loadCatalog()}>
								🔄 {appState.L('Atualizar Catálogo', 'Refresh Catalog', 'Actualizar Catálogo')}
							</button>
						</div>

						{#if appState.user?.planTier === 'Paid' && appState.user?.planExpiresAtUtc}
							{@const expDate = new Date(appState.user.planExpiresAtUtc)}
							{@const daysLeft = Math.max(0, Math.ceil((expDate.getTime() - Date.now()) / 86400000))}
							<div class="banner-ok" style="margin-bottom: 1rem;">
								⏳ {appState.L(
									`Seu Plano Pro está ativo até ${expDate.toLocaleDateString('pt-BR')} (${daysLeft} dia(s) restante(s)).`,
									`Your Pro Plan is active until ${expDate.toLocaleDateString('en-US')} (${daysLeft} day(s) remaining).`,
									`Tu Plan Pro está activo hasta el ${expDate.toLocaleDateString('es-ES')} (${daysLeft} día(s) restante(s)).`
								)}
							</div>
						{/if}

						{#if appState.catalog}
							<div class="plans-grid-balanced" style="margin-top: 1rem;">
								<div class="offer-card">
									<div class="badge">🆓 {appState.L('Plano Gratuito', 'Free Plan', 'Plan Gratuito')}</div>
									<h3 style="margin-top: 0.6rem;">{appState.L('Plano Free', 'Free Plan', 'Plan Gratis')}</h3>
									<div class="offer-price">{appState.L('R$ 0', '$0', '$0')}</div>
									<p class="muted" style="font-size: 0.84rem;">
										{appState.L(
											`${appState.freePlanInitialCredits} créditos iniciais + biblioteca com até 4 itens por 30 dias + troca de formatos, e-commerce e elementos grátis.`,
											`${appState.freePlanInitialCredits} starter credits + library up to 4 items for 30 days + format conversion, e-commerce and free elements.`,
											`${appState.freePlanInitialCredits} créditos iniciales + biblioteca de hasta 4 archivos por 30 días + formatos, e-commerce y elementos gratis.`
										)}
									</p>
									<div class="muted" style="font-size: 0.78rem; margin-bottom: 0.85rem;">
										{appState.L('Incluído em todas as contas novas', 'Included on all new accounts', 'Incluido en todas las cuentas nuevas')}
									</div>
									<button class="btn btn-secondary full" disabled>
										{appState.user?.planTier === 'Free'
											? '✅ ' + appState.L('Seu Plano Atual', 'Your Current Plan', 'Tu Plan Actual')
											: '🆓 ' + appState.L('Plano Inicial', 'Starter Plan', 'Plan Inicial')}
									</button>
								</div>
								{#each appState.catalog.offers as offer}
									{@const isAnnualBr = offer.code === 'paid_annual_br'}
									{@const isPaidOffer = offer.offerType === 'Subscription' || isAnnualBr}
									<div class="offer-card {isPaidOffer ? 'offer-featured' : ''}">
										<div class="badge {isPaidOffer ? 'badge-paid' : ''}">
											{#if isAnnualBr}
												🔥 25% OFF · Pix ou Cartão (365 dias)
											{:else if offer.offerType === 'Subscription'}
												{appState.L('⭐ Assinatura Prioritária (30 dias)', '⭐ Priority Subscription (30 days)', '⭐ Suscripción Prioritaria (30 días)')}
											{:else}
												{appState.L('🪙 Pacote de Créditos', '🪙 Credit Pack', '🪙 Paquete de Créditos')}
											{/if}
										</div>
										<h3 style="margin-top: 0.6rem;">{offer.name}</h3>
										<div class="offer-price">{offer.formattedPrice}</div>
										{#if isAnnualBr}
											<div class="muted" style="font-size: 0.78rem; margin-top: -0.25rem; margin-bottom: 0.45rem;">
												Equivalente a R$ {(offer.displayAmount / 12).toFixed(2).replace('.', ',')}/mês · Acesso Pro por 1 ano
											</div>
										{/if}
										<p class="muted" style="font-size: 0.84rem;">{offer.description}</p>
										<div class="muted" style="font-size: 0.78rem; margin-bottom: 0.85rem;">
											{appState.L('Métodos', 'Methods', 'Métodos')}: {formatPaymentMethods(offer.supportedPaymentMethods)}
										</div>
										<button
											class="btn btn-primary full"
											disabled={busy}
											onclick={() =>
												runAction(async () => {
													const token = requireToken();
													const basePlanUrl = `${window.location.origin}${buildLocalizedUrl(langSlug, 'planos')}`;
													const successUrl = `${basePlanUrl}?checkout=success&session_id={CHECKOUT_SESSION_ID}`;
													const cancelUrl = `${basePlanUrl}?checkout=cancel`;
													const checkout = await api.createStripeCheckout(
														token,
														offer.code,
														appState.region,
														successUrl,
														cancelUrl
													);
													if (checkout.checkoutUrl) {
														window.location.href = checkout.checkoutUrl;
													}
												})}
										>
											{isAnnualBr
												? '🔥 Assinar Pro Anual (Pix / Cartão)'
												: offer.offerType === 'Subscription'
													? appState.t.checkoutStripeBtn
													: appState.t.buyCreditsBtn}
										</button>
									</div>
								{/each}
							</div>

							<h3 style="margin-top: 1.5rem;">📊 {appState.t.serviceCostsTitle}</h3>
							<div class="table-wrap">
								<table>
									<thead>
										<tr>
											<th>{appState.L('Operação', 'Operation', 'Operación')}</th>
											<th class="nowrap-col">{appState.t.credits}</th>
											<th>{appState.L('Execução', 'Execution', 'Ejecución')}</th>
										</tr>
									</thead>
									<tbody>
										{#each appState.catalog.serviceCosts as cost}
											<tr>
												<td>{localizedServiceName(cost)}</td>
												<td class="nowrap-col"><span class="badge badge-paid">🪙 {cost.creditsCost}</span></td>
												<td class="muted">{localizedExecutionMode(cost.executionMode)}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>

							<h3 style="margin-top: 1.5rem;">🤖 {appState.L('Motores de IA utilizados na plataforma', 'AI Engines powering the platform', 'Motores de IA utilizados en la plataforma')}</h3>
							<div class="table-wrap">
								<table>
									<thead>
										<tr>
											<th>{appState.L('Motor / Provedor', 'Engine / Provider', 'Motor / Proveedor')}</th>
											<th>{appState.L('Finalidade', 'Purpose', 'Finalidad')}</th>
											<th class="nowrap-col">{appState.t.credits}</th>
										</tr>
									</thead>
									<tbody>
										<tr>
											<td><strong>Google Gemini Image</strong></td>
											<td class="muted">{appState.L('Geração de fundos, cenários, elementos e camadas com IA', 'AI background, scene, element & layer generation', 'Generación de fondos, escenarios, elementos y capas con IA')}</td>
											<td class="nowrap-col"><span class="badge badge-paid">🪙 5</span></td>
										</tr>
										<tr>
											<td><strong>BiRefNet Neural Cutout</strong></td>
											<td class="muted">{appState.L('Remoção de fundo com transparência real', 'Transparent background removal', 'Eliminación de fondo transparente')}</td>
											<td class="nowrap-col"><span class="badge badge-paid">🪙 2</span></td>
										</tr>
										<tr>
											<td><strong>ElevenLabs Neural TTS</strong></td>
											<td class="muted">{appState.L('Narração realista e troca de narrador em Social Mídia', 'Realistic narration & narrator swap in Social Media', 'Narración realista y cambio de narrador en Social Media')}</td>
											<td class="nowrap-col"><span class="badge badge-paid">🪙 5 / 10</span></td>
										</tr>
										<tr>
											<td><strong>Pixabay + Freesound + Jamendo</strong></td>
											<td class="muted">{appState.L('Vetores transparentes, molduras e trilhas musicais livres', 'Transparent vectors, frames & royalty-free music', 'Vectores transparentes, marcos y música libre')}</td>
											<td class="nowrap-col"><span class="badge">🆓 0</span></td>
										</tr>
									</tbody>
								</table>
							</div>
						{/if}
					</div>
				{/if}

				<!-- 7. PERFIL DO USUÁRIO, SENHA, LOGIN SOCIAL (GOOGLE + FACEBOOK) & EXTRATO (/{lang}/conta) -->
				{#if section === 'conta' && appState.user}
					<div class="profile-grid">
						<!-- CABEÇALHO DO PERFIL + RESUMO DE CRÉDITOS E GASTOS -->
						<section class="card">
							<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem;">
								<div class="row-gap">
									<div class="profile-avatar-lg">{userInitials(appState.user.username)}</div>
									<div>
										<h2>👤 {appState.user.username}</h2>
										<p class="muted" style="font-size: 0.85rem;">
											{appState.user.email} · {appState.t.plan}: <strong>{appState.user.planTier}</strong>
										</p>
									</div>
								</div>
								<div class="row-gap">
									<button class="btn" onclick={() => appState.refreshUserSession()}>
										🔄 {appState.L('Atualizar Perfil', 'Refresh Profile', 'Actualizar Perfil')}
									</button>
								</div>
							</div>

							<div class="profile-kpi-grid">
								<div class="profile-kpi">
									<span class="muted">{appState.L('Saldo Atual', 'Current Balance', 'Saldo Actual')}</span>
									<strong>{appState.isCreditLocaleLocked ? '🔒' : '🪙'} {appState.effectiveCreditBalance} {appState.t.credits}</strong>
								</div>
								<div class="profile-kpi">
									<span class="muted">{appState.L('Total de Créditos Gastos', 'Total Credits Spent', 'Total de Créditos Gastados')}</span>
									<strong style="color: #f97316;">− {totalCreditsSpent} {appState.t.credits}</strong>
								</div>
								<div class="profile-kpi">
									<span class="muted">{appState.L('Total Recebido', 'Total Received', 'Total Recibido')}</span>
									<strong style="color: #10b981;">+ {totalCreditsReceived} {appState.t.credits}</strong>
								</div>
								<div class="profile-kpi">
									<span class="muted">{appState.L('Filtros Ativos', 'Active Try Filters', 'Filtros Activos')}</span>
									<strong style="font-size: 0.9rem;">{appState.L('8x Local (1 crédito) · 4x IA (2 créditos)', '8x Standard (1 credit) · 4x AI (2 credits)', '8x Estándar (1 crédito) · 4x IA (2 créditos)')}</strong>
								</div>
							</div>
						</section>

						<!-- DUAS COLUNAS: SENHA SEGURA + CONEXÕES GOOGLE E FACEBOOK -->
						<div class="grid-2">
							<!-- ALTERAR OU GERAR NOVA SENHA -->
							<section class="card">
								<h3>🔐 {appState.L('Senha de Acesso', 'Account Password', 'Contraseña de Acceso')}</h3>
								<p class="muted" style="font-size: 0.82rem; margin-bottom: 0.85rem;">
									{appState.L(
										'Altere sua senha ou gere uma senha aleatória forte de 32 caracteres para entrar com usuário/e-mail.',
										'Update your password or generate a strong 32-character random password to sign in with username/email.',
										'Cambia tu contraseña o genera una contraseña aleatoria segura de 32 caracteres para entrar con usuario/correo.'
									)}
								</p>
								<form onsubmit={handleSaveProfilePassword}>
									<div class="field">
										<label for="prof-curr-pass">{appState.L('Senha atual (opcional se entrou via Google/Facebook)', 'Current password (optional if signed in via Google/Facebook)', 'Contraseña actual (opcional si entraste con Google/Facebook)')}</label>
										<input
											id="prof-curr-pass"
											type="password"
											autocomplete="current-password"
											bind:value={profileCurrentPassword}
										/>
									</div>
									<div class="field">
										<label for="prof-new-pass">{appState.L('Nova senha (mín. 8 caracteres)', 'New password (min. 8 characters)', 'Nueva contraseña (mín. 8 caracteres)')}</label>
										<div class="pass-input-wrap">
											<input
												id="prof-new-pass"
												type={profileShowPassword ? 'text' : 'password'}
												required
												minlength="8"
												autocomplete="new-password"
												bind:value={profileNewPassword}
											/>
											<button
												type="button"
												class="btn pass-eye-btn"
												onclick={() => (profileShowPassword = !profileShowPassword)}
												title={appState.L('Mostrar/ocultar senha', 'Show/hide password', 'Mostrar/ocultar contraseña')}
											>
												{profileShowPassword ? '🙈' : '👁️'}
											</button>
										</div>
									</div>
									<div class="row-gap" style="flex-wrap: wrap;">
										<button type="button" class="btn btn-accent" onclick={generateStrongPassword32}>
											🎲 {appState.L('Gerar Senha Forte (32 chars)', 'Generate Strong Password (32 chars)', 'Generar Contraseña Fuerte (32 chars)')}
										</button>
										<button type="submit" class="btn btn-primary" disabled={busy || !profileNewPassword}>
											{busy ? appState.t.processing : '💾 ' + appState.L('Salvar Nova Senha', 'Save New Password', 'Guardar Nueva Contraseña')}
										</button>
									</div>
								</form>
							</section>

							<!-- CONECTAR GOOGLE E FACEBOOK AO MESMO USUÁRIO -->
							<section class="card">
								<h3>🔗 {appState.L('Contas Conectadas (Google + Facebook)', 'Connected Accounts (Google + Facebook)', 'Cuentas Conectadas (Google + Facebook)')}</h3>
								<p class="muted" style="font-size: 0.82rem; margin-bottom: 0.85rem;">
									{appState.L(
										'Conecte tanto sua conta do Google quanto do Facebook ao mesmo usuário para entrar por qualquer uma delas.',
										'Connect both your Google and Facebook accounts to the same user so you can sign in with either.',
										'Conecta tu cuenta de Google y de Facebook al mismo usuario para iniciar sesión con cualquiera de ellas.'
									)}
								</p>

								<div class="social-link-list">
									<div class="social-link-row">
										<div>
											<strong>🔵 Google</strong>
											<div class="muted" style="font-size: 0.78rem;">
												{appState.user.googleConnected
													? `✅ ${appState.L('Conectado', 'Connected', 'Conectado')}: ${appState.user.googleEmail}`
													: `⚪ ${appState.L('Não conectado', 'Not connected', 'No conectado')}`}
											</div>
										</div>
										<div class="row-gap">
											{#if appState.user.googleConnected}
												<button type="button" class="btn" onclick={() => handleUnlinkSocial('google')}>
													{appState.L('Desconectar', 'Disconnect', 'Desconectar')}
												</button>
											{:else}
												<button type="button" class="btn btn-primary" onclick={() => handleStartSocialLink('google')}>
													{appState.L('Conectar Google', 'Connect Google', 'Conectar Google')}
												</button>
											{/if}
										</div>
									</div>

									<div class="social-link-row">
										<div>
											<strong>📘 Facebook</strong>
											<div class="muted" style="font-size: 0.78rem;">
												{appState.user.facebookConnected
													? `✅ ${appState.L('Conectado', 'Connected', 'Conectado')}: ${appState.user.facebookEmail}`
													: `⚪ ${appState.L('Não conectado', 'Not connected', 'No conectado')}`}
											</div>
										</div>
										<div class="row-gap">
											{#if appState.user.facebookConnected}
												<button type="button" class="btn" onclick={() => handleUnlinkSocial('facebook')}>
													{appState.L('Desconectar', 'Disconnect', 'Desconectar')}
												</button>
											{:else}
												<button type="button" class="btn btn-primary" onclick={() => handleStartSocialLink('facebook')}>
													{appState.L('Conectar Facebook', 'Connect Facebook', 'Conectar Facebook')}
												</button>
											{/if}
										</div>
									</div>
								</div>

								{#if profileDevLinkProvider}
									<form onsubmit={confirmProfileDevLink} style="margin-top: 0.85rem;">
										<div class="field">
											<label for="dev-link-email">{appState.L('E-mail para vincular', 'Email to link', 'Correo para vincular')} ({profileDevLinkProvider})</label>
											<div class="row-gap">
												<input id="dev-link-email" type="email" required bind:value={profileDevLinkEmail} />
												<button type="submit" class="btn btn-primary">{appState.L('Vincular', 'Link', 'Vincular')}</button>
												<button type="button" class="btn" onclick={() => (profileDevLinkProvider = null)}>✕</button>
											</div>
										</div>
									</form>
								{/if}

								{#if pendingMergeState}
									<div style="margin-top: 1rem; padding: 1rem; border-radius: 12px; border: 1px solid rgba(245, 158, 11, 0.5); background: rgba(245, 158, 11, 0.08);">
										<h4 style="margin: 0 0 0.5rem 0;">
											🔀 {appState.L('Duas contas com assinatura ativa encontradas', 'Two accounts with active subscriptions found', 'Se encontraron dos cuentas con suscripción activa')}
										</h4>
										<p class="muted" style="font-size: 0.84rem; margin: 0 0 0.75rem 0; line-height: 1.45;">
											{appState.L(
												'Escolha qual conta ficará como principal para manter a assinatura recorrente. Todos os créditos restantes e arquivos da conta encerrada serão transferidos para a conta escolhida.',
												'Choose which account will remain as your primary account for the recurring subscription. All remaining credits and files from the closed account will be transferred.',
												'Elige qué cuenta quedará como principal para mantener la suscripción recurrente. Todos los créditos restantes y archivos de la cuenta cerrada se transferirán.'
											)}
										</p>
										<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.65rem; margin-bottom: 0.75rem;">
											{#each [
												{ acc: pendingMergeState.currentAccount, label: appState.L('Conta atual', 'Current account', 'Cuenta actual') },
												{ acc: pendingMergeState.otherAccount, label: appState.L('Conta encontrada', 'Found account', 'Cuenta encontrada') }
											] as opt}
												<label style="display: flex; gap: 0.55rem; align-items: flex-start; padding: 0.75rem; border-radius: 10px; border: 2px solid {pendingMergeState.selectedPrimaryId === opt.acc.id ? 'var(--brand-primary)' : 'var(--border)'}; cursor: pointer;">
													<input type="radio" name="devMergePrimary" value={opt.acc.id} bind:group={pendingMergeState.selectedPrimaryId} />
													<div style="display: flex; flex-direction: column; gap: 0.15rem; font-size: 0.82rem;">
														<strong>{opt.acc.username} ({opt.acc.planTier})</strong>
														<span class="muted">{opt.label} · {opt.acc.email}</span>
														<span>🪙 <strong>{opt.acc.creditBalance}</strong> {appState.L('créditos', 'credits', 'créditos')}</span>
													</div>
												</label>
											{/each}
										</div>
										<div class="row-gap" style="justify-content: flex-end;">
											<button type="button" class="btn" onclick={() => (pendingMergeState = null)}>
												{appState.L('Cancelar', 'Cancel', 'Cancelar')}
											</button>
											<button type="button" class="btn btn-primary" onclick={confirmProfilePendingMerge}>
												✅ {appState.L('Confirmar Mesclagem', 'Confirm Merge', 'Confirmar Fusión')}
											</button>
										</div>
									</div>
								{/if}
							</section>
						</div>

						<!-- CÓDIGO PROMOCIONAL / CRÉDITOS PROMOCIONAIS -->
						<section class="card">
							<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem; margin-bottom: 0.5rem;">
								<div>
									<h3>🎁 {appState.L('Créditos Promocionais', 'Promotional Credits', 'Créditos Promocionales')}</h3>
									<p class="muted" style="font-size: 0.83rem; margin: 0.2rem 0 0;">
										{appState.L(
											'Recebeu um código de influenciador? Resgate aqui seus créditos promocionais (válido 1 vez por conta/IP antes da primeira compra ou assinatura).',
											'Have an influencer promo code? Redeem your promotional credits here (valid once per account/IP before your first purchase or subscription).',
											'¿Tienes un código de influencer? Canjea aquí tus créditos promocionales (válido 1 vez por cuenta/IP antes de tu primera compra o suscripción).'
										)}
									</p>
								</div>
								{#if promoStatus?.hasRedeemed}
									<span class="badge badge-ok" style="font-size: 0.84rem; padding: 0.35rem 0.75rem;">
										🎁 +{promoStatus.promotionalCredits} {appState.L('Créditos Promocionais', 'Promotional Credits', 'Créditos Promocionales')} ({promoStatus.redeemedCode})
									</span>
								{/if}
							</div>

							{#if promoError}
								<div class="banner-err" style="margin: 0.5rem 0;">⚠️ {promoError}</div>
							{/if}
							{#if promoSuccess}
								<div class="banner-ok" style="margin: 0.5rem 0;">✅ {promoSuccess}</div>
							{/if}

							{#if promoStatus?.hasRedeemed}
								<p class="muted" style="font-size: 0.82rem; margin: 0.4rem 0 0;">
									{appState.L(
										`Código promocional ${promoStatus.redeemedCode} já resgatado nesta conta.`,
										`Promo code ${promoStatus.redeemedCode} has already been redeemed on this account.`,
										`El código promocional ${promoStatus.redeemedCode} ya fue canjeado en esta cuenta.`
									)}
								</p>
							{:else if promoStatus && !promoStatus.isEligible}
								<p class="muted" style="font-size: 0.82rem; margin: 0.4rem 0 0;">
									ℹ️ {promoStatus.ineligibleReason || appState.L('Códigos promocionais são válidos apenas para contas sem compras ou planos contratados.', 'Promo codes are only valid for accounts without previous purchases or plans.', 'Los códigos promocionales solo son válidos para cuentas sin compras ni planes contratados.')}
								</p>
							{:else}
								<form onsubmit={handleRedeemPromoInProfile} style="display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; margin-top: 0.65rem;">
									<input
										type="text"
										maxlength="40"
										required
										bind:value={profilePromoCode}
										placeholder={appState.L('Digite o código promocional...', 'Enter promo code...', 'Ingresa el código promocional...')}
										style="flex: 1; min-width: 200px; text-transform: uppercase;"
									/>
									<button type="submit" class="btn btn-primary" disabled={promoBusy}>
										🎁 {promoBusy
											? appState.L('Validando...', 'Validating...', 'Validando...')
											: appState.L('Resgatar Código', 'Redeem Code', 'Canjear Código')}
									</button>
								</form>
							{/if}
						</section>

						<!-- EXTRATO COMPLETO DE TRANSAÇÕES E EM QUE OS CRÉDITOS FORAM GASTOS -->
						<section class="card">
							<div class="row-between" style="margin-bottom: 0.75rem;">
								<div>
									<h3>🧾 {appState.t.creditLedgerTitle}</h3>
									<p class="muted" style="font-size: 0.82rem;">
										{appState.L(
											'Veja todas as movimentações com o portal, quantos créditos gastou e exatamente em qual serviço.',
											'View all portal transactions, how many credits you spent, and the exact service used.',
											'Consulta todos tus movimientos en el portal, cuántos créditos gastaste y exactamente en qué servicio.'
										)}
									</p>
								</div>
							</div>

							{#if appState.creditsSummary?.recentTransactions?.length}
								<div class="table-wrap ledger-desktop-table">
									<table>
										<thead>
											<tr>
												<th>{appState.L('Data / Hora', 'Date / Time', 'Fecha / Hora')}</th>
												<th>{appState.L('Tipo', 'Type', 'Tipo')}</th>
												<th>{appState.t.credits}</th>
												<th>{appState.L('Saldo Após', 'Balance After', 'Saldo Después')}</th>
												<th>{appState.L('Em que gastou / Descrição', 'Service / Description', 'En qué gastó / Descripción')}</th>
											</tr>
										</thead>
										<tbody>
											{#each appState.creditsSummary.recentTransactions as tx}
												<tr>
													<td class="mono" style="font-size: 0.78rem;">
														{new Date(tx.createdAtUtc).toLocaleString(appState.locale)}
													</td>
													<td>{formatTxType(tx.type)}</td>
													<td>
														<strong style="color: {tx.amount < 0 ? '#f97316' : '#10b981'};">
															{tx.amount > 0 ? `+${tx.amount} ${appState.t.credits}` : `${tx.amount} ${appState.t.credits}`}
														</strong>
													</td>
													<td>🪙 {tx.balanceAfter}</td>
													<td>{cleanLedgerDescription(tx.reason)}</td>
												</tr>
											{/each}
										</tbody>
									</table>
								</div>

								<div class="ledger-mobile-list">
									{#each appState.creditsSummary.recentTransactions as tx}
										<div class="ledger-mobile-card">
											<div class="ledger-mobile-top">
												<span class="ledger-mobile-type">{formatTxType(tx.type)}</span>
												<strong class="ledger-mobile-amt" style="color: {tx.amount < 0 ? '#f97316' : '#10b981'};">
													{tx.amount > 0 ? `+${tx.amount}` : `${tx.amount}`} {appState.t.credits}
												</strong>
											</div>
											<div class="ledger-mobile-desc">{cleanLedgerDescription(tx.reason)}</div>
											<div class="ledger-mobile-meta">
												<span class="mono">{new Date(tx.createdAtUtc).toLocaleString(appState.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
												<span>{appState.L('Saldo', 'Balance', 'Saldo')}: 🪙 {tx.balanceAfter}</span>
											</div>
										</div>
									{/each}
								</div>
							{:else}
								<p class="muted">{appState.L('Nenhuma transação registrada ainda.', 'No transactions recorded yet.', 'Aún no hay transacciones registradas.')}</p>
							{/if}
						</section>

						<!-- ZONA DE PERIGO: EXCLUSÃO DEFINITIVA DA CONTA -->
						{#if !appState.user.isAdmin}
							<section class="card danger-zone-card">
								<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem;">
									<div>
										<h3 style="color: #ef4444; margin-bottom: 0.25rem;">
											🗑️ {appState.L('Excluir Minha Conta', 'Delete My Account', 'Eliminar Mi Cuenta')}
										</h3>
										<p class="muted" style="font-size: 0.84rem; margin: 0;">
											{appState.L(
												'Remove permanentemente sua conta, créditos restantes, histórico de transações e arquivos salvos na biblioteca. Esta ação não pode ser desfeita.',
												'Permanently removes your account, remaining credits, transaction history, and saved library files. This action cannot be undone.',
												'Elimina permanentemente tu cuenta, créditos restantes, historial de transacciones y archivos guardados en la biblioteca. Esta acción no se puede deshacer.'
											)}
										</p>
									</div>
									{#if !deleteAccountOpen}
										<button
											type="button"
											class="btn danger-outline-btn"
											onclick={() => {
												deleteAccountOpen = true;
												deleteAccountError = null;
												deleteAccountConfirmText = '';
												deleteAccountPassword = '';
											}}
										>
											🗑️ {appState.L('Excluir conta...', 'Delete account...', 'Eliminar cuenta...')}
										</button>
									{/if}
								</div>

								{#if deleteAccountOpen}
									<form class="delete-account-form" onsubmit={handleDeleteOwnAccount}>
										{#if deleteAccountError}
											<div class="banner-err">⚠️ {deleteAccountError}</div>
										{/if}
										<div class="grid-2" style="gap: 0.75rem;">
											<div class="field">
												<label for="delete-confirm-word">
													{appState.L(
														'Digite EXCLUIR para confirmar *',
														'Type DELETE to confirm *',
														'Escribe ELIMINAR para confirmar *'
													)}
												</label>
												<input
													id="delete-confirm-word"
													bind:value={deleteAccountConfirmText}
													required
													autocomplete="off"
													placeholder={appState.L('EXCLUIR', 'DELETE', 'ELIMINAR')}
												/>
											</div>
											<div class="field">
												<label for="delete-account-pass">
													{appState.L(
														'Senha atual (opcional para login Google/Facebook)',
														'Current password (optional for Google/Facebook login)',
														'Contraseña actual (opcional para inicio con Google/Facebook)'
													)}
												</label>
												<input
													id="delete-account-pass"
													type="password"
													bind:value={deleteAccountPassword}
													autocomplete="current-password"
												/>
											</div>
										</div>
										<div class="row-gap" style="justify-content: flex-end; margin-top: 0.75rem;">
											<button
												type="button"
												class="btn"
												disabled={deleteAccountBusy}
												onclick={() => {
													deleteAccountOpen = false;
													deleteAccountError = null;
												}}
											>
												{appState.L('Cancelar', 'Cancel', 'Cancelar')}
											</button>
											<button type="submit" class="btn danger-solid-btn" disabled={deleteAccountBusy}>
												{deleteAccountBusy
													? appState.L('Excluindo...', 'Deleting...', 'Eliminando...')
													: appState.L('Confirmar Exclusão Permanente', 'Confirm Permanent Deletion', 'Confirmar Eliminación Permanente')}
											</button>
										</div>
									</form>
								{/if}
							</section>
						{/if}
					</div>
				{/if}

				{#if section === 'privacidade'}
					<PrivacyPolicyView />
				{/if}

				{#if section === 'termos' || section === 'faq' || section === 'contato'}
					<PublicLegalAndSupportView mode={section} />
				{/if}

				{#if section === 'configuracoes'}
					{#if appState.user?.isAdmin}
						<AdminSettingsPanel token={appState.token} />
					{:else}
						<section class="card" style="max-width:560px; margin:2rem auto; text-align:center;">
							<h3>🔒 {appState.L('Acesso restrito ao Administrador', 'Administrator Access Only', 'Acceso restringido al Administrador')}</h3>
							<p class="muted" style="margin:0.5rem 0 1rem;">
								{appState.L('Você não tem permissão para visualizar ou alterar as configurações do portal.', 'You do not have permission to view or edit portal settings.', 'No tienes permiso para ver o editar la configuración del portal.')}
							</p>
							<button type="button" class="btn btn-primary" onclick={() => navigateSection('inicio')}>
								← {appState.L('Voltar ao Início', 'Back to Home', 'Volver al Inicio')}
							</button>
						</section>
					{/if}
				{/if}

				<!-- FECHA O ELSE DO PREVIEW VIEW -->
				{/if}

				<footer class="global-footer">
					<span>© 2026 MyImgTools</span>
					<nav class="global-footer-links" aria-label="Rodapé">
						<a href={buildLocalizedUrl(langSlug, 'planos')}>{appState.L('Planos', 'Plans', 'Planes')}</a>
						<a href={buildLocalizedUrl(langSlug, 'privacidade')}>{appState.t.railPrivacy}</a>
						<a href={buildLocalizedUrl(langSlug, 'termos')}>{appState.L('Termos de Uso', 'Terms of Service', 'Términos de Uso')}</a>
						<a href={buildLocalizedUrl(langSlug, 'faq')}>FAQ</a>
						<a href={buildLocalizedUrl(langSlug, 'contato')}>{appState.L('Contato', 'Contact', 'Contacto')}</a>
					</nav>
				</footer>
			</main>
		</div>

		<!-- MODAL DE CRÉDITOS ESGOTADOS (PRO -> PACOTES DE CRÉDITOS | FREE -> SEJA PRO) -->
		<OutOfCreditsModal />

		<!-- POPUP GLOBAL COM DESFOQUE NO FUNDO E BARRA DE LOAD (ETAPAS FINAIS PARA DOWNLOAD) -->
		{#if appState.globalLoadingActive}
			<div class="global-load-backdrop" role="alertdialog" aria-modal="true" aria-live="polite" transition:fade={{ duration: 150 }}>
				<div class="global-load-modal">
					<span class="global-load-ico" aria-hidden="true">⚡</span>
					<h3 class="global-load-title">{appState.globalLoadingLabel}</h3>
					<p class="global-load-sub">{appState.globalLoadingSublabel}</p>
					<div class="global-load-bar-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={appState.globalLoadingProgress}>
						<div class="global-load-bar-fill" style="width: {appState.globalLoadingProgress}%;"></div>
					</div>
					<span class="global-load-pct">{appState.globalLoadingProgress}%</span>
				</div>
			</div>
		{/if}

		<!-- MODAL "+ CRIAR" COM ÍCONES GRANDES (THUMBNAILS, FLYER, SOCIAL MÍDIA, E-COMMERCE) -->
		{#if createLauncherOpen}
			<div
				class="modal-backdrop"
				transition:fade={{ duration: 150 }}
				role="dialog"
				aria-modal="true"
				aria-label={appState.t.railCreate}
				onclick={(e) => {
					if (e.target === e.currentTarget) createLauncherOpen = false;
				}}
			>
				<div class="create-launcher-card card" in:scale={{ start: 0.94, duration: 170 }}>
					<div class="row-between" style="margin-bottom: 1rem;">
						<div>
							<h2 style="margin: 0;">✨ {appState.L('O que você deseja criar hoje?', 'What would you like to create today?', '¿Qué deseas crear hoy?')}</h2>
							<p class="muted" style="margin: 0.2rem 0 0; font-size: 0.86rem;">
								{appState.L(
									'Escolha um estúdio criativo para começar seu projeto agora mesmo.',
									'Choose a creative studio to start your project right away.',
									'Elige un estudio creativo para comenzar tu proyecto ahora mismo.'
								)}
							</p>
						</div>
						<button type="button" class="icon-btn" aria-label={appState.L('Fechar', 'Close', 'Cerrar')} onclick={() => (createLauncherOpen = false)}>✕</button>
					</div>

					<div class="create-launcher-grid">
						<a
							class="create-tile"
							href={buildLocalizedUrl(langSlug, 'thumbnails')}
							onclick={() => (createLauncherOpen = false)}
						>
							<span class="create-tile-icon" aria-hidden="true">🎬</span>
							<strong>{appState.t.railThumbnails}</strong>
							<small>{appState.L('Capas de YouTube, Reels e vídeos com IA', 'YouTube, Reels & video covers with AI', 'Portadas de YouTube, Reels y videos con IA')}</small>
						</a>

						<a
							class="create-tile"
							href={buildLocalizedUrl(langSlug, 'flyers')}
							onclick={() => (createLauncherOpen = false)}
						>
							<span class="create-tile-icon" aria-hidden="true">📰</span>
							<strong>{appState.t.railFlyers}</strong>
							<small>{appState.L('Cartazes, panfletos e ofertas em camadas com IA', 'Layered posters, flyers & promos with AI', 'Carteles, flyers y ofertas en capas con IA')}</small>
						</a>

						<a
							class="create-tile create-tile-featured"
							href={buildLocalizedUrl(langSlug, 'social-midia')}
							onclick={() => (createLauncherOpen = false)}
						>
							<span class="create-tile-icon" aria-hidden="true">📱</span>
							<strong>{appState.t.railSocialMedia}</strong>
							<small>{appState.L('Posts, Reels, áudio/voz com IA, música e vídeo curto', 'Posts, Reels, AI audio/voice, music & short video', 'Posts, Reels, audio/voz con IA, música y video corto')}</small>
						</a>

						<a
							class="create-tile"
							href={buildLocalizedUrl(langSlug, 'ecommerce')}
							onclick={() => (createLauncherOpen = false)}
						>
							<span class="create-tile-icon" aria-hidden="true">🛒</span>
							<strong>{appState.t.railEcommerce}</strong>
							<small>{appState.L('Fotos prontas para Amazon, Shopee, Mercado Livre e mais', 'Ready photos for Amazon, Shopee, Mercado Libre & more', 'Fotos listas para Amazon, Shopee, Mercado Libre y más')}</small>
						</a>
					</div>
				</div>
			</div>
		{/if}

		<!-- PALETA DE COMANDOS RÁPIDOS (Ctrl+K) -->
		{#if quickPaletteOpen}
			<div
				class="modal-backdrop"
				transition:fade={{ duration: 140 }}
				role="dialog"
				aria-modal="true"
				aria-label="Acesso rápido de ferramentas"
				onclick={(e) => {
					if (e.target === e.currentTarget) quickPaletteOpen = false;
				}}
			>
				<div class="cmd-palette card">
					<div class="cmd-head">
						<span aria-hidden="true">🔍</span>
						<!-- svelte-ignore a11y_autofocus -->
						<input
							type="search"
							autofocus
							placeholder={appState.L('Digite o nome da ferramenta...', 'Type the tool name...', 'Escribe el nombre de la herramienta...')}
							bind:value={quickPaletteQuery}
							onkeydown={(e) => {
								if (e.key === 'Enter' && quickPaletteItems[0]) {
									quickPaletteItems[0].run();
									quickPaletteOpen = false;
								}
							}}
						/>
						<button type="button" class="btn" onclick={() => (quickPaletteOpen = false)} aria-label="Fechar">
							ESC
						</button>
					</div>
					<div class="cmd-list" role="listbox">
						{#each quickPaletteItems as item (item.id)}
							<button
								type="button"
								class="cmd-item"
								role="option"
								aria-selected="false"
								onclick={() => {
									item.run();
									quickPaletteOpen = false;
								}}
							>
								<span class="cmd-ico" aria-hidden="true">{item.icon}</span>
								<div class="cmd-txt">
									<strong>{item.label}</strong>
									<small>{item.hint}</small>
								</div>
							</button>
						{:else}
							<p class="muted" style="padding: 1rem; text-align: center;">Nenhuma ferramenta encontrada.</p>
						{/each}
					</div>
				</div>
			</div>
		{/if}

		<!-- INSTÂNCIA GLOBAL DO EDITOR (MODAL ACESSÍVEL DE QUALQUER CAMPO DE IMAGEM) -->
		{#if editorModalFile}
			<div class="modal-backdrop" transition:fade={{ duration: 150 }} role="dialog" aria-modal="true">
				<GimpImageEditor
					file={editorModalFile}
					mode="modal"
					onApplyLocalFile={handleGlobalEditorApply}
					onClose={() => {
						editorModalFile = null;
						editorModalCallback = null;
					}}
				/>
			</div>
		{/if}
	</div>
{/if}

<style>
	.public-top-nav {
		display: inline-flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.public-nav-link {
		font-size: 0.84rem;
		font-weight: 700;
		color: var(--text-muted);
		text-decoration: none;
		white-space: nowrap;
	}
	.public-nav-link:hover,
	.public-nav-link.active {
		color: var(--brand-primary);
	}
	.public-page-container {
		max-width: 1120px;
		width: 100%;
		margin: 1.25rem auto;
		padding: 0 1rem;
	}
	.plans-grid-balanced {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
		gap: 1rem;
	}
	.nowrap-col {
		white-space: nowrap;
		word-break: keep-all;
	}
	.pass-input-wrap {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-wrap: nowrap;
	}
	.pass-input-wrap input {
		flex: 1;
		min-width: 0;
	}
	.pass-eye-btn {
		flex-shrink: 0;
		white-space: nowrap;
	}
	.social-link-row :global(.btn) {
		white-space: nowrap;
		word-break: keep-all;
		flex-shrink: 0;
	}
	.transparent-toggle-bar {
		display: flex;
		justify-content: flex-end;
		margin-bottom: 0.45rem;
	}
	.transparent-toggle-label {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--text-muted);
		cursor: pointer;
		user-select: none;
	}
	.transparent-toggle-label input[type='checkbox'] {
		width: 15px;
		height: 15px;
		margin: 0;
		cursor: pointer;
	}
	.white-stage-bg {
		background: #ffffff !important;
	}
	.global-footer {
		margin-top: 2rem;
		padding: 1rem 1.25rem;
		border-top: 1px solid var(--border);
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
		font-size: 0.82rem;
		color: var(--text-muted);
	}
	.global-footer-links {
		display: flex;
		align-items: center;
		gap: 1rem;
		flex-wrap: wrap;
	}
	.global-footer-links a {
		color: var(--text-muted);
		text-decoration: none;
		font-weight: 600;
		white-space: nowrap;
	}
	.global-footer-links a:hover {
		color: var(--brand-primary);
		text-decoration: underline;
	}
	/* ===== ESTILOS REPAGINADOS (E-COMMERCE CATÁLOGO, IA STUDIO, THUMBNAILS) ===== */
	.ecom-catalog-wrap {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.ecom-metrics-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
		gap: 0.75rem;
	}

	.metric-box {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.95rem 1.05rem;
	}

	.metric-box strong {
		font-family: var(--font-display);
		font-size: 1.45rem;
		font-weight: 800;
	}

	.portal-presets-list {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		max-height: 410px;
		overflow-y: auto;
		padding-right: 0.25rem;
	}

	.preset-spec-card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.35rem;
		padding: 0.8rem 0.9rem;
		border-radius: 12px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
		transition: border-color 0.14s ease, transform 0.12s ease;
	}

	.preset-spec-card:hover {
		border-color: var(--brand-primary);
		transform: translateY(-1px);
	}

	.preset-spec-card.active {
		border-color: var(--brand-accent);
		background: color-mix(in srgb, var(--brand-primary) 15%, var(--surface));
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand-primary) 28%, transparent);
	}

	.spec-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.55rem;
		font-size: 0.76rem;
		color: var(--brand-accent);
		font-weight: 600;
	}

	.spec-desc {
		font-size: 0.78rem;
		color: var(--text-muted);
		line-height: 1.35;
	}

	.marketplace-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		gap: 0.65rem;
	}

	.mkt-card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.2rem;
		padding: 0.85rem 0.95rem;
		border-radius: 14px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
		transition: transform 0.14s ease, border-color 0.15s ease, box-shadow 0.15s ease;
	}

	.mkt-card:hover {
		transform: translateY(-2px);
		border-color: var(--brand-primary);
	}

	.mkt-card.active {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface));
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand-primary) 30%, transparent);
	}

	.mkt-ico {
		font-size: 1.3rem;
		margin-bottom: 0.15rem;
	}

	.mkt-card strong {
		font-family: var(--font-display);
		font-size: 0.9rem;
	}

	.mkt-card span {
		font-size: 0.74rem;
		color: var(--text-muted);
	}

	.ecom-options-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.85rem;
		padding: 0.85rem 1rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}

	.format-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.quality-inline {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		font-size: 0.84rem;
		min-width: 210px;
	}

	.sub-nav-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		background: var(--surface-2);
		padding: 4px;
		border-radius: 12px;
		border: 1px solid var(--border);
	}

	.sub-pill {
		border: none;
		background: transparent;
		color: var(--text-muted);
		padding: 0.5rem 0.9rem;
		border-radius: 9px;
		font-weight: 700;
		font-size: 0.84rem;
		transition: background 0.15s ease, color 0.15s ease;
	}

	.sub-pill.active {
		background: var(--brand-gradient);
		color: #ffffff;
	}

	.sub-panel {
		margin-top: 0.5rem;
	}

	/* ===== TELA DEDICADA DE PRÉ-VISUALIZAÇÃO COM TRANSIÇÃO ===== */
	.preview-view {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.preview-header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.85rem;
		padding-bottom: 0.9rem;
		border-bottom: 1px solid var(--border);
		min-width: 0;
		max-width: 100%;
	}

	.preview-header > *,
	.preview-header .row-gap > * {
		min-width: 0;
		max-width: 100%;
	}

	.preview-header h2,
	.preview-header .muted,
	.preview-header .btn {
		overflow-wrap: anywhere;
		word-break: break-word;
		white-space: normal;
		line-height: 1.35;
	}

	.preview-meta-bar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.preview-canvas {
		min-height: 360px;
		max-height: 540px;
		border-radius: 16px;
		border: 1px solid var(--border);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.25rem;
		overflow: hidden;
	}

	.preview-hero-img {
		max-width: 100%;
		max-height: 490px;
		object-fit: contain;
		border-radius: 10px;
		box-shadow: 0 12px 30px rgba(0, 0, 0, 0.25);
	}

	.preview-gallery {
		display: flex;
		flex-wrap: wrap;
		gap: 0.65rem;
	}

	.kit-bg-editor-bar {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding: 0.85rem 1rem;
		border-radius: 14px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		margin-bottom: 0.75rem;
	}

	.kit-bg-editor-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
		font-size: 0.86rem;
	}

	.kit-bg-editor-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.kit-bg-solid-row {
		padding-top: 0.25rem;
	}

	.kit-tone-controls {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--border);
	}

	.kit-scale-row {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		flex-wrap: wrap;
		font-size: 0.8rem;
	}

	.kit-scale-row input[type='range'] {
		flex: 1;
		min-width: 140px;
	}

	.ecom-dropdown-trigger-labels {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.15rem;
		text-align: left;
	}

	.ecom-dropdown-selected-mobile {
		display: none;
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--brand-primary);
	}

	.mobile-thumbs-toggle-btn,
	.mobile-bottom-zip-bar {
		display: none;
	}

	@media (max-width: 900px) {
		.ecom-dropdown-selected-mobile {
			display: block;
		}
		.desktop-only-zip-btn {
			display: none !important;
		}
		.mobile-bottom-zip-bar {
			display: block;
			margin-top: 1rem;
			padding-top: 0.75rem;
			border-top: 1px solid var(--border);
		}
		.mobile-thumbs-toggle-btn {
			display: flex;
			align-items: center;
			justify-content: space-between;
			width: 100%;
			padding: 0.78rem 1rem;
			border-radius: 12px;
			border: 1.5px solid var(--border);
			background: var(--surface-2);
			color: var(--text);
			font-weight: 700;
			font-size: 0.88rem;
			margin-top: 0.75rem;
		}
		.preview-thumbs-wrap .preview-thumbs-collapsible {
			display: none;
			margin-top: 0.65rem;
		}
		.preview-thumbs-wrap.mobile-open .preview-thumbs-collapsible {
			display: block;
		}
	}

	.gallery-thumb {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.35rem;
		padding: 0.45rem;
		border-radius: 12px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 0.74rem;
		font-weight: 700;
	}

	.gallery-thumb.active {
		border-color: var(--brand-primary);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand-primary) 35%, transparent);
	}

	.gallery-thumb img {
		width: 72px;
		height: 72px;
		object-fit: contain;
		border-radius: 8px;
		background: var(--surface);
	}

	.tech-details {
		margin-top: 0.25rem;
	}

	.tech-details summary {
		cursor: pointer;
		font-size: 0.8rem;
		font-weight: 600;
	}
	/* ===== BOTÃO DE LINGUAGEM DEDICADO ===== */
	.lang-dropdown {
		position: relative;
	}

	.lang-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		border-radius: 999px;
		padding: 0.48rem 0.9rem;
		font-weight: 700;
		font-size: 0.82rem;
		box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
	}

	.lang-btn:hover {
		border-color: var(--brand-primary);
	}

	.lang-popover {
		position: absolute;
		right: 0;
		top: calc(100% + 8px);
		min-width: 225px;
		padding: 0.45rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		z-index: 90;
	}

	.lang-popover button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		border: none;
		background: transparent;
		color: var(--text);
		padding: 0.55rem 0.7rem;
		border-radius: 9px;
		font-size: 0.84rem;
		font-weight: 600;
		text-align: left;
	}

	.lang-popover button:hover {
		background: var(--surface-2);
	}

	.lang-popover button.active {
		background: color-mix(in srgb, var(--brand-primary) 18%, var(--surface));
		color: var(--brand-primary);
	}

	/* ===== ÍCONE OFICIAL ===== */
	.brand-icon-img {
		width: 36px;
		height: 36px;
		border-radius: 10px;
		object-fit: cover;
		flex-shrink: 0;
		box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);
	}

	.showcase-icon {
		width: 68px;
		height: 68px;
		border-radius: 18px;
		object-fit: cover;
		box-shadow: 0 10px 26px rgba(79, 70, 229, 0.38);
	}

	/* ===== AUTH LANDING PAGE + MODAL SOCIAL ===== */
	.auth-page {
		min-height: 100vh;
		max-width: 1160px;
		margin: 0 auto;
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.auth-topbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.8rem 1rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}

	.auth-grid {
		display: grid;
		grid-template-columns: 1.1fr 0.9fr;
		gap: 1.5rem;
		align-items: stretch;
	}

	.auth-showcase {
		display: flex;
		flex-direction: column;
		justify-content: center;
		padding: 2rem;
	}

	.showcase-hero {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1.25rem;
	}

	.showcase-features {
		margin-top: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.feature-item {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		padding: 0.75rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}

	.feature-item-link {
		text-decoration: none;
		color: inherit;
		transition: border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
	}

	.feature-item-link:hover {
		border-color: var(--brand-primary);
		transform: translateY(-1px);
		box-shadow: 0 6px 18px rgba(79, 70, 229, 0.14);
	}

	.home-spotlight-grid {
		width: 100%;
		max-width: 920px;
		margin: 1.35rem auto 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 1rem;
	}

	.home-spotlight-btn {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		text-align: left;
		gap: 0.45rem;
		padding: 1.25rem 1.3rem;
		border-radius: 16px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
	}

	.home-spotlight-btn:hover {
		transform: translateY(-3px);
		border-color: var(--brand-primary);
		box-shadow: 0 10px 26px rgba(79, 70, 229, 0.18);
		background: color-mix(in srgb, var(--brand-primary) 7%, var(--surface));
	}

	.home-spotlight-ico {
		font-size: 1.85rem;
		line-height: 1;
		margin-bottom: 0.15rem;
	}

	.home-spotlight-title {
		font-family: var(--font-display);
		font-size: 1.12rem;
		font-weight: 800;
		color: var(--text);
	}

	.home-spotlight-desc {
		font-size: 0.84rem;
		line-height: 1.45;
		color: var(--text-muted);
	}

	@media (max-width: 780px) {
		.home-spotlight-grid {
			grid-template-columns: 1fr;
			gap: 0.75rem;
		}
		.home-spotlight-btn {
			padding: 1rem 1.1rem;
		}
	}

	.danger-zone-card {
		border: 1px solid rgba(239, 68, 68, 0.45);
		background: rgba(239, 68, 68, 0.04);
	}

	.delete-account-form {
		margin-top: 1rem;
		padding-top: 1rem;
		border-top: 1px dashed rgba(239, 68, 68, 0.35);
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.danger-outline-btn {
		border: 1px solid rgba(239, 68, 68, 0.6);
		color: #ef4444;
		background: transparent;
	}

	.danger-outline-btn:hover:not(:disabled) {
		background: rgba(239, 68, 68, 0.12);
	}

	.danger-solid-btn {
		background: #dc2626;
		border-color: #dc2626;
		color: #ffffff;
	}

	.danger-solid-btn:hover:not(:disabled) {
		background: #b91c1c;
	}

	.ledger-mobile-list {
		display: none;
	}

	@media (max-width: 720px) {
		.ledger-desktop-table {
			display: none;
		}
		.ledger-mobile-list {
			display: flex;
			flex-direction: column;
			gap: 0.55rem;
		}
		.ledger-mobile-card {
			padding: 0.7rem 0.8rem;
			border-radius: 12px;
			border: 1px solid var(--border);
			background: var(--surface-2);
			display: flex;
			flex-direction: column;
			gap: 0.3rem;
		}
		.ledger-mobile-top {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 0.5rem;
		}
		.ledger-mobile-type {
			font-size: 0.74rem;
			font-weight: 700;
			color: var(--text-muted);
			text-transform: uppercase;
			letter-spacing: 0.03em;
		}
		.ledger-mobile-amt {
			font-size: 0.86rem;
			white-space: nowrap;
		}
		.ledger-mobile-desc {
			font-size: 0.82rem;
			line-height: 1.35;
			color: var(--text);
			word-break: break-word;
		}
		.ledger-mobile-meta {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 0.5rem;
			font-size: 0.72rem;
			color: var(--text-muted);
			padding-top: 0.2rem;
			border-top: 1px dashed var(--border);
		}
	}

	.feature-dot {
		font-size: 1.2rem;
	}

	.auth-card {
		padding: 1.75rem;
		display: flex;
		flex-direction: column;
	}

	.auth-switcher {
		position: relative;
		display: grid;
		grid-template-columns: 1fr 1fr;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 4px;
		margin-bottom: 1.15rem;
	}

	.switcher-pill {
		position: absolute;
		top: 4px;
		left: 4px;
		width: calc(50% - 4px);
		height: calc(100% - 8px);
		background: var(--brand-gradient);
		border-radius: 9px;
		transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.switcher-pill.is-register {
		transform: translateX(100%);
	}

	.auth-switcher button {
		position: relative;
		z-index: 1;
		border: none;
		background: transparent;
		color: var(--text-muted);
		padding: 0.6rem;
		font-weight: 700;
		font-size: 0.9rem;
	}

	.auth-switcher button.active {
		color: #ffffff;
	}

	.social-buttons {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.65rem;
	}

	.social-btn {
		background: var(--surface-2);
		font-size: 0.84rem;
		padding: 0.65rem 0.75rem;
	}

	.divider {
		display: flex;
		align-items: center;
		margin: 1rem 0;
		color: var(--text-muted);
		font-size: 0.78rem;
	}

	.divider::before,
	.divider::after {
		content: '';
		flex: 1;
		border-bottom: 1px solid var(--border);
	}

	.divider span {
		padding: 0 0.75rem;
	}

	.auth-form-stage {
		overflow: hidden;
	}

	.auth-form h2 {
		font-size: 1.15rem;
		margin-bottom: 0.95rem;
	}

	.strength-bar {
		height: 6px;
		background: var(--surface-2);
		border-radius: 999px;
		overflow: hidden;
		margin-top: 0.25rem;
	}

	.strength-fill {
		height: 100%;
		transition: width 0.2s ease, background-color 0.2s ease;
	}

	.strength-fill.s-1 {
		background: #ef4444;
	}
	.strength-fill.s-2,
	.strength-fill.s-3 {
		background: #f59e0b;
	}
	.strength-fill.s-4 {
		background: #10b981;
	}

	.link-switch {
		margin-top: 0.9rem;
		width: 100%;
		border: none;
		background: transparent;
		color: var(--brand-accent);
		font-weight: 600;
		font-size: 0.86rem;
	}

	.modal-backdrop {
		position: fixed;
		inset: 0;
		background: rgba(5, 8, 20, 0.65);
		backdrop-filter: blur(4px);
		display: grid;
		place-items: center;
		z-index: 100;
		padding: 1rem;
	}

	.modal-card {
		width: 100%;
		max-width: 440px;
	}

	/* ===== LAYOUT DESKTOP ESTILO CANVA ===== */
	.canva-shell {
		display: grid;
		grid-template-columns: 88px 1fr;
		min-height: 100vh;
		background: color-mix(in srgb, var(--brand-primary) 7%, var(--bg));
		transition: grid-template-columns 0.22s ease;
	}

	.canva-shell.sidebar-expanded {
		grid-template-columns: 236px 1fr;
	}

	.canva-sidebar {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		padding: 0.85rem 0.65rem;
		gap: 0.65rem;
		position: sticky;
		top: 0;
		height: 100vh;
		overflow-y: auto;
		overflow-x: hidden;
		scrollbar-width: none;
		-ms-overflow-style: none;
	}

	.canva-sidebar::-webkit-scrollbar {
		display: none;
	}

	.rail-top {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		justify-content: center;
	}

	.canva-shell.sidebar-expanded .rail-top {
		justify-content: flex-start;
		padding: 0 0.25rem;
	}

	.rail-toggle-btn {
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		border-radius: 10px;
		width: 36px;
		height: 36px;
		font-size: 1rem;
		flex-shrink: 0;
	}

	.brand-rail-btn {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		text-decoration: none;
		color: var(--text);
	}

	.canva-shell:not(.sidebar-expanded) .brand-rail-btn {
		display: none;
	}

	.brand-text {
		display: flex;
		flex-direction: column;
		line-height: 1.1;
	}

	.create-fab {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		text-decoration: none;
		color: var(--text);
		padding: 0.25rem;
	}

	.canva-shell.sidebar-expanded .create-fab {
		flex-direction: row;
		background: var(--brand-gradient);
		color: #ffffff;
		border-radius: 12px;
		padding: 0.65rem 1rem;
		gap: 0.55rem;
		font-weight: 700;
		box-shadow: 0 8px 20px rgba(79, 70, 229, 0.34);
	}

	.fab-plus {
		width: 42px;
		height: 42px;
		border-radius: 999px;
		background: var(--brand-gradient);
		color: #ffffff;
		font-size: 1.5rem;
		line-height: 1;
		display: grid;
		place-items: center;
		box-shadow: 0 6px 16px rgba(79, 70, 229, 0.36);
	}

	.canva-shell.sidebar-expanded .fab-plus {
		width: auto;
		height: auto;
		background: transparent;
		box-shadow: none;
		font-size: 1.25rem;
	}

	.rail-mini-label {
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--text-muted);
	}

	.canva-nav {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		flex: 1;
	}

	.rail-item {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.22rem;
		padding: 0.5rem 0.35rem;
		border-radius: 12px;
		border: none;
		background: transparent;
		color: var(--text-muted);
		font-weight: 600;
		text-decoration: none;
		transition: background 0.15s ease, color 0.15s ease;
	}

	.canva-shell.sidebar-expanded .rail-item {
		flex-direction: row;
		justify-content: flex-start;
		gap: 0.75rem;
		padding: 0.62rem 0.85rem;
	}

	.rail-item:hover {
		background: color-mix(in srgb, var(--brand-primary) 12%, transparent);
		color: var(--text);
	}

	.rail-item.active {
		background: color-mix(in srgb, var(--brand-primary) 18%, var(--surface));
		color: var(--brand-primary);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--brand-primary) 35%, transparent);
	}

	.rail-ico {
		font-size: 1.15rem;
		line-height: 1;
	}

	.rail-label {
		font-size: 0.69rem;
	}

	.canva-shell.sidebar-expanded .rail-label {
		font-size: 0.88rem;
	}

	.rail-sep {
		height: 1px;
		background: var(--border);
		margin: 0.35rem 0.5rem;
	}

	.rail-bottom {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		border-top: 1px solid var(--border);
		padding-top: 0.65rem;
	}

	.rail-privacy-link {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.28rem;
		margin-top: 0.2rem;
		padding: 0.25rem 0.35rem;
		border-radius: 8px;
		font-size: 0.64rem;
		font-weight: 600;
		color: var(--text-muted);
		text-decoration: none;
		opacity: 0.8;
		transition: opacity 0.15s ease, color 0.15s ease, background 0.15s ease;
	}
	.rail-privacy-link:hover,
	.rail-privacy-link.active {
		opacity: 1;
		color: var(--brand-accent);
		background: color-mix(in srgb, var(--brand-primary) 12%, transparent);
	}

	.rail-user-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.65rem;
		padding: 0.45rem;
		border-radius: 12px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--text);
		text-decoration: none;
	}

	.canva-shell.sidebar-expanded .rail-user-btn {
		justify-content: flex-start;
		background: var(--surface);
		border-color: var(--border);
	}

	.rail-user-btn.active {
		border-color: var(--brand-primary);
	}

	.canva-avatar {
		width: 36px;
		height: 36px;
		border-radius: 999px;
		background: #10b981;
		color: #ffffff;
		font-weight: 800;
		font-size: 0.82rem;
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}

	.rail-user-info {
		display: flex;
		flex-direction: column;
		font-size: 0.78rem;
		min-width: 0;
	}

	.rail-user-info span {
		color: var(--text-muted);
		font-size: 0.72rem;
	}

	/* ===== MODO BARRA DE ÍCONES EXCLUSIVO DESKTOP (GLOW-UP + SEM SCROLLBAR + TEXTO NO HOVER) ===== */
	@media (min-width: 901px) {
		.canva-shell:not(.sidebar-expanded) {
			grid-template-columns: 92px 1fr;
		}

		.canva-shell:not(.sidebar-expanded) .canva-sidebar {
			width: 92px;
			padding: 0.9rem 0.45rem;
			gap: 0.55rem;
			overflow-x: hidden;
			overflow-y: auto;
			scrollbar-width: none;
			-ms-overflow-style: none;
			background: linear-gradient(
				180deg,
				color-mix(in srgb, var(--brand-primary) 10%, var(--surface)) 0%,
				color-mix(in srgb, var(--brand-accent) 6%, var(--bg)) 100%
			);
			border-right: 1px solid color-mix(in srgb, var(--brand-primary) 24%, var(--border));
			box-shadow: inset -1px 0 18px color-mix(in srgb, var(--brand-primary) 8%, transparent);
		}

		.canva-shell:not(.sidebar-expanded) .canva-sidebar::-webkit-scrollbar {
			display: none;
		}

		.canva-shell:not(.sidebar-expanded) .rail-toggle-btn {
			width: 44px;
			height: 44px;
			border-radius: 14px;
			font-size: 1.2rem;
			transition: transform 0.2s ease, box-shadow 0.22s ease, border-color 0.2s ease;
		}

		.canva-shell:not(.sidebar-expanded) .rail-toggle-btn:hover {
			transform: scale(1.06);
			border-color: color-mix(in srgb, var(--brand-accent) 60%, var(--border));
			box-shadow: 0 0 16px color-mix(in srgb, var(--brand-primary) 40%, transparent);
		}

		/* Corrige visual do botão "+ Criar" no modo barra de ícones */
		.canva-shell:not(.sidebar-expanded) .create-fab {
			border: none;
			background: transparent;
			box-shadow: none;
			width: 100%;
			padding: 0.2rem 0;
			gap: 0;
			cursor: pointer;
			outline: none;
		}

		.canva-shell:not(.sidebar-expanded) .fab-plus {
			width: 50px;
			height: 50px;
			border-radius: 16px;
			font-size: 1.75rem;
			font-weight: 700;
			background: var(--brand-gradient);
			color: #ffffff;
			box-shadow:
				0 6px 18px color-mix(in srgb, var(--brand-primary) 45%, transparent),
				0 0 12px color-mix(in srgb, var(--brand-accent) 28%, transparent);
			transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease;
		}

		.canva-shell:not(.sidebar-expanded) .create-fab:hover .fab-plus,
		.canva-shell:not(.sidebar-expanded) .create-fab:focus-visible .fab-plus {
			transform: scale(1.1) translateY(-1px);
			box-shadow:
				0 0 24px color-mix(in srgb, var(--brand-primary) 75%, transparent),
				0 0 12px color-mix(in srgb, var(--brand-accent) 60%, transparent);
		}

		.canva-shell:not(.sidebar-expanded) .rail-mini-label {
			display: block;
			max-height: 0;
			opacity: 0;
			overflow: hidden;
			margin-top: 0;
			font-size: 0.68rem;
			font-weight: 700;
			color: var(--brand-accent);
			text-align: center;
			white-space: nowrap;
			transform: translateY(-3px);
			transition: max-height 0.2s ease, opacity 0.2s ease, margin-top 0.2s ease, transform 0.2s ease;
		}

		.canva-shell:not(.sidebar-expanded) .create-fab:hover .rail-mini-label,
		.canva-shell:not(.sidebar-expanded) .create-fab:focus-visible .rail-mini-label {
			max-height: 18px;
			opacity: 1;
			margin-top: 0.26rem;
			transform: translateY(0);
		}

		.canva-shell:not(.sidebar-expanded) .canva-nav {
			align-items: center;
			gap: 0.32rem;
		}

		.canva-shell:not(.sidebar-expanded) .rail-item {
			width: 72px;
			min-height: 48px;
			padding: 0.45rem 0.25rem;
			gap: 0;
			border-radius: 16px;
			position: relative;
			transition:
				background 0.2s ease,
				color 0.2s ease,
				box-shadow 0.24s ease,
				transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
		}

		.canva-shell:not(.sidebar-expanded) .rail-ico {
			font-size: 1.52rem;
			line-height: 1;
			transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), filter 0.22s ease;
		}

		/* Oculta texto dos ícones por padrão no modo barra de ícones desktop; revela no hover */
		.canva-shell:not(.sidebar-expanded) .rail-label {
			max-height: 0;
			max-width: 72px;
			opacity: 0;
			overflow: hidden;
			margin-top: 0;
			font-size: 0.66rem;
			font-weight: 700;
			line-height: 1.15;
			text-align: center;
			white-space: nowrap;
			text-overflow: ellipsis;
			transform: translateY(-3px);
			transition: max-height 0.2s ease, opacity 0.2s ease, margin-top 0.2s ease, transform 0.2s ease;
		}

		.canva-shell:not(.sidebar-expanded) .rail-item:hover,
		.canva-shell:not(.sidebar-expanded) .rail-item:focus-visible {
			background: color-mix(in srgb, var(--brand-primary) 20%, var(--surface));
			color: var(--text);
			transform: translateY(-1px);
			box-shadow:
				0 0 20px color-mix(in srgb, var(--brand-primary) 45%, transparent),
				inset 0 0 0 1px color-mix(in srgb, var(--brand-accent) 55%, transparent);
		}

		.canva-shell:not(.sidebar-expanded) .rail-item:hover .rail-ico,
		.canva-shell:not(.sidebar-expanded) .rail-item:focus-visible .rail-ico {
			transform: scale(1.14);
			filter: drop-shadow(0 0 8px color-mix(in srgb, var(--brand-accent) 75%, transparent));
		}

		.canva-shell:not(.sidebar-expanded) .rail-item:hover .rail-label,
		.canva-shell:not(.sidebar-expanded) .rail-item:focus-visible .rail-label {
			max-height: 18px;
			opacity: 1;
			margin-top: 0.24rem;
			transform: translateY(0);
		}

		.canva-shell:not(.sidebar-expanded) .rail-item.active {
			background: color-mix(in srgb, var(--brand-primary) 24%, var(--surface));
			color: var(--brand-accent);
			box-shadow:
				0 0 18px color-mix(in srgb, var(--brand-primary) 42%, transparent),
				inset 0 0 0 1.5px color-mix(in srgb, var(--brand-accent) 55%, transparent);
		}

		.canva-shell:not(.sidebar-expanded) .rail-item.active .rail-ico {
			filter: drop-shadow(0 0 6px color-mix(in srgb, var(--brand-primary) 70%, transparent));
		}

		.canva-shell:not(.sidebar-expanded) .rail-sep {
			width: 48px;
			margin: 0.3rem auto;
		}

		.canva-shell:not(.sidebar-expanded) .rail-bottom {
			align-items: center;
			gap: 0.3rem;
		}

		.canva-shell:not(.sidebar-expanded) .rail-user-btn {
			padding: 0.35rem;
			border-radius: 16px;
			transition: transform 0.2s ease, box-shadow 0.22s ease;
		}

		.canva-shell:not(.sidebar-expanded) .rail-user-btn:hover {
			transform: scale(1.08);
			box-shadow: 0 0 18px color-mix(in srgb, var(--brand-primary) 45%, transparent);
		}

		.canva-shell:not(.sidebar-expanded) .canva-avatar {
			width: 42px;
			height: 42px;
			font-size: 0.9rem;
		}

		.canva-shell:not(.sidebar-expanded) .rail-privacy-link {
			flex-direction: column;
			width: 72px;
			padding: 0.35rem 0.2rem;
			gap: 0;
			border-radius: 12px;
			font-size: 1.15rem;
		}

		.canva-shell:not(.sidebar-expanded) .rail-privacy-link span:last-child {
			max-height: 0;
			opacity: 0;
			overflow: hidden;
			font-size: 0.6rem;
			white-space: nowrap;
			transition: max-height 0.2s ease, opacity 0.2s ease, margin-top 0.2s ease;
		}

		.canva-shell:not(.sidebar-expanded) .rail-privacy-link:hover {
			box-shadow: 0 0 14px color-mix(in srgb, var(--brand-primary) 38%, transparent);
		}

		.canva-shell:not(.sidebar-expanded) .rail-privacy-link:hover span:last-child {
			max-height: 16px;
			opacity: 1;
			margin-top: 0.18rem;
		}
	}

	.canva-stage {
		margin: 0.65rem 0.65rem 0.65rem 0;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 20px;
		box-shadow: var(--shadow);
		overflow: hidden;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.canva-hero {
		padding: 1rem 1.5rem 1.5rem;
		background: linear-gradient(
			115deg,
			color-mix(in srgb, var(--brand-accent) 22%, var(--surface)) 0%,
			color-mix(in srgb, var(--brand-primary) 12%, var(--surface)) 50%,
			color-mix(in srgb, var(--brand-primary) 26%, var(--surface)) 100%
		);
		border-bottom: 1px solid var(--border);
	}

	.hero-top-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.upgrade-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		text-decoration: none;
		border: 1px solid rgba(245, 158, 11, 0.45);
		background: var(--surface);
		color: var(--text);
		border-radius: 999px;
		padding: 0.48rem 0.95rem;
		font-weight: 700;
		font-size: 0.82rem;
		box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
	}

	.hero-center {
		max-width: 780px;
		margin: 1.25rem auto 0.25rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.9rem;
	}
	.hero-home-centered {
		min-height: calc(100vh - 180px);
		justify-content: center;
		margin: 0 auto;
		padding: 1.5rem 0.75rem 3rem;
	}
	.hero-home-subtitle {
		margin: 0;
		max-width: 560px;
		font-size: 0.92rem;
		color: var(--text-muted);
		line-height: 1.5;
	}
	.home-search-wrapper {
		width: 100%;
		max-width: 640px;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 0.65rem;
	}
	.search-clear-btn {
		border: none;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		font-size: 0.9rem;
		padding: 0.25rem 0.4rem;
		border-radius: 6px;
	}
	.search-clear-btn:hover {
		color: var(--text);
		background: var(--surface-2);
	}
	.home-smart-results {
		width: 100%;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 16px;
		box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18);
		overflow: hidden;
		text-align: left;
		display: flex;
		flex-direction: column;
	}
	.home-smart-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.6rem 0.95rem;
		font-size: 0.76rem;
		font-weight: 700;
		color: var(--text-muted);
		background: var(--surface-2);
		border-bottom: 1px solid var(--border);
	}
	.home-smart-item {
		width: 100%;
		border: none;
		border-bottom: 1px solid var(--border);
		background: transparent;
		color: var(--text);
		padding: 0.78rem 0.95rem;
		display: flex;
		align-items: center;
		gap: 0.8rem;
		cursor: pointer;
		text-align: left;
		transition: background 0.14s ease;
	}
	.home-smart-item:last-child {
		border-bottom: none;
	}
	.home-smart-item:hover {
		background: color-mix(in srgb, var(--brand-primary) 12%, var(--surface));
	}
	.home-smart-ico {
		width: 38px;
		height: 38px;
		border-radius: 10px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 1.2rem;
		flex-shrink: 0;
	}
	.home-smart-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.14rem;
	}
	.home-smart-text strong {
		font-size: 0.9rem;
		color: var(--text);
	}
	.home-smart-text span {
		font-size: 0.78rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.home-smart-meta {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.25rem;
		flex-shrink: 0;
	}
	.smart-tag {
		font-size: 0.68rem;
		font-weight: 700;
		padding: 0.14rem 0.48rem;
		border-radius: 999px;
	}
	.smart-tag-fuzzy {
		background: rgba(245, 158, 11, 0.16);
		color: #f59e0b;
	}
	.smart-tag-assoc {
		background: rgba(99, 102, 241, 0.16);
		color: var(--brand-primary);
	}
	.smart-credits {
		font-size: 0.72rem;
		color: var(--text-muted);
		font-weight: 600;
	}
	.home-smart-empty {
		padding: 1.15rem 1rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.home-smart-empty strong {
		font-size: 0.9rem;
		color: var(--text);
	}
	.home-smart-empty p {
		margin: 0;
		font-size: 0.8rem;
		color: var(--text-muted);
		line-height: 1.45;
	}

	.canva-title {
		font-size: clamp(1.75rem, 3.2vw, 2.5rem);
		font-weight: 800;
		letter-spacing: -0.03em;
		background: var(--brand-gradient);
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
	}

	.hero-mode-pills {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		justify-content: center;
	}

	.mode-pill {
		text-decoration: none;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-muted);
		border-radius: 999px;
		padding: 0.42rem 0.95rem;
		font-weight: 600;
		font-size: 0.84rem;
	}

	.mode-pill.active {
		border-color: var(--brand-primary);
		color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 12%, var(--surface));
	}

	.canva-search {
		width: 100%;
		max-width: 640px;
		display: flex;
		align-items: center;
		background: var(--surface);
		border: 1.5px solid color-mix(in srgb, var(--brand-primary) 45%, var(--border));
		border-radius: 14px;
		padding: 0.2rem 0.85rem;
		box-shadow: 0 8px 24px rgba(15, 23, 42, 0.09);
	}

	.canva-search input {
		border: none;
		background: transparent;
		box-shadow: none;
		padding: 0.65rem 0.5rem;
		font-size: 0.95rem;
	}
	.canva-search input::-webkit-search-cancel-button,
	.canva-search input::-webkit-search-decoration {
		-webkit-appearance: none;
		appearance: none;
		display: none;
	}
	:global(a.btn) {
		text-decoration: none;
	}

	.search-ico {
		font-size: 1rem;
		opacity: 0.7;
	}

	.category-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		justify-content: center;
	}

	.cat-pill {
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-muted);
		border-radius: 999px;
		padding: 0.38rem 0.85rem;
		font-size: 0.8rem;
		font-weight: 600;
	}

	.cat-pill.active {
		background: var(--brand-gradient);
		color: #ffffff;
		border-color: transparent;
	}

	.stage-body {
		padding: 1.4rem 1.6rem 2.5rem;
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
	}

	.section-heading {
		font-size: 1.18rem;
		margin-bottom: 0.85rem;
	}

	.canva-tiles-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 0.85rem;
	}

	.canva-tile {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 1rem 1.05rem;
		border-radius: 14px;
		border: 1px solid var(--border);
		color: var(--text);
		text-align: left;
		transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
	}

	.canva-tile:hover {
		transform: translateY(-2px);
		border-color: var(--brand-primary);
		box-shadow: 0 10px 22px rgba(79, 70, 229, 0.16);
	}

	.tile-indigo {
		background: color-mix(in srgb, #4f46e5 14%, var(--surface));
	}
	.tile-cyan {
		background: color-mix(in srgb, #06b6d4 15%, var(--surface));
	}
	.tile-blue {
		background: color-mix(in srgb, #3b82f6 14%, var(--surface));
	}
	.tile-amber {
		background: color-mix(in srgb, #f59e0b 15%, var(--surface));
	}
	.tile-coral {
		background: color-mix(in srgb, #ff5a5f 14%, var(--surface));
	}
	.tile-emerald {
		background: color-mix(in srgb, #10b981 14%, var(--surface));
	}
	.tile-violet {
		background: color-mix(in srgb, #7c3aed 15%, var(--surface));
	}
	.tile-pink {
		background: color-mix(in srgb, #ec4899 14%, var(--surface));
	}

	.canva-tile-text {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.canva-tile-text strong {
		font-family: var(--font-display);
		font-size: 0.94rem;
	}

	.canva-tile-text span {
		font-size: 0.76rem;
		color: var(--text-muted);
	}

	.credit-tag {
		font-style: normal;
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--brand-primary);
		margin-top: 0.15rem;
	}

	.canva-tile-badge {
		width: 48px;
		height: 48px;
		border-radius: 12px;
		background: var(--surface);
		border: 1px solid var(--border);
		display: grid;
		place-items: center;
		font-size: 1.45rem;
		flex-shrink: 0;
		box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 0.65rem;
	}

	.brand-name {
		font-family: var(--font-display);
		font-weight: 800;
		font-size: 1.05rem;
	}

	.brand-sub {
		font-size: 0.72rem;
		color: var(--text-muted);
	}

	.topbar-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}

	.ecom-workspace-grid {
		display: grid;
		grid-template-columns: 280px minmax(0, 1fr);
		gap: 1rem;
		align-items: start;
	}

	.ecom-sidebar {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		padding: 1rem;
		position: sticky;
		top: 0.75rem;
	}

	.ecom-side-block {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.ecom-side-label {
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.ecom-region-select {
		width: 100%;
		padding: 0.55rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-weight: 600;
		font-size: 0.86rem;
	}

	.ecom-dropdown-trigger {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.6rem 0.75rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-weight: 700;
		font-size: 0.84rem;
		cursor: pointer;
	}

	.ecom-dropdown-list {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		max-height: 360px;
		overflow-y: auto;
		padding-right: 2px;
	}

	.ecom-portal-item {
		width: 100%;
		text-align: left;
		padding: 0.58rem 0.65rem;
		border-radius: 11px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		transition: border-color 0.14s ease, background 0.14s ease;
	}

	.ecom-portal-item:hover {
		border-color: var(--brand-primary);
	}

	.ecom-portal-item.active {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 14%, var(--surface));
	}

	.ecom-portal-row {
		display: flex;
		align-items: center;
		gap: 0.55rem;
	}

	.ecom-portal-ico {
		font-size: 1.15rem;
		flex-shrink: 0;
	}

	.ecom-portal-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.ecom-portal-text strong {
		font-size: 0.84rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ecom-portal-text small {
		font-size: 0.72rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ecom-side-actions {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--border);
	}

	.ecom-side-mini-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}

	.ecom-main {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.ecom-formats-modal {
		width: 100%;
		max-width: 640px;
		max-height: 82vh;
		overflow-y: auto;
		padding: 1.25rem;
	}

	.official-formats-notice {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		padding: 0.75rem 0.9rem;
		margin-bottom: 0.9rem;
		border-radius: 12px;
		background: color-mix(in srgb, var(--brand-secondary) 14%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-secondary) 45%, var(--border));
		font-size: 0.82rem;
		line-height: 1.48;
		color: var(--text);
	}

	.official-formats-notice p {
		margin: 0;
	}

	@media (max-width: 900px) {
		.ecom-workspace-grid {
			grid-template-columns: 1fr;
		}
		.ecom-sidebar {
			position: static;
		}
	}

	.user-profile-pill {
		text-decoration: none;
		color: var(--text);
		border-color: color-mix(in srgb, var(--brand-primary) 50%, var(--border));
		font-weight: 700;
		cursor: pointer;
	}

	.user-profile-pill:hover {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface));
	}

	.profile-grid {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.profile-avatar-lg {
		width: 52px;
		height: 52px;
		border-radius: 16px;
		background: var(--brand-gradient);
		color: #ffffff;
		font-weight: 800;
		font-size: 1.15rem;
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}

	.profile-kpi-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 0.75rem;
	}

	.profile-kpi {
		padding: 0.75rem 0.9rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.profile-kpi strong {
		font-size: 1.15rem;
	}

	.social-link-list {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.social-link-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.7rem 0.85rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}

	.btn-project-reset {
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-muted);
		border-radius: 999px;
		padding: 0.28rem 0.65rem;
		font-size: 0.74rem;
		font-weight: 600;
		cursor: pointer;
		transition: border-color 0.14s ease, color 0.14s ease;
	}

	.btn-project-reset:hover {
		border-color: var(--brand-primary);
		color: var(--text);
	}

	.compact-select {
		width: auto;
		padding: 0.42rem 0.65rem;
		font-size: 0.8rem;
	}

	.icon-btn {
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		border-radius: 8px;
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin-bottom: 0.8rem;
	}

	.field label {
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--text-muted);
	}

	.full {
		width: 100%;
	}

	.muted {
		color: var(--text-muted);
		font-size: 0.86rem;
	}

	.row-between {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
	}

	.row-gap {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}

	.preset-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		margin: 0.75rem 0;
	}

	.banner-err,
	.banner-ok {
		padding: 0.75rem 1rem;
		border-radius: 10px;
		font-size: 0.88rem;
		font-weight: 500;
	}

	.banner-err {
		background: rgba(239, 68, 68, 0.14);
		border: 1px solid rgba(239, 68, 68, 0.4);
	}

	.banner-ok {
		background: rgba(16, 185, 129, 0.14);
		border: 1px solid rgba(16, 185, 129, 0.4);
	}

	.crop-preview-box,
	.result-stage {
		margin-top: 0.85rem;
		min-height: 220px;
		border-radius: 12px;
		border: 1px dashed var(--border);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.75rem;
		overflow: hidden;
	}

	.preview-img {
		max-width: 100%;
		max-height: 360px;
		object-fit: contain;
		border-radius: 8px;
	}

	.offer-card {
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 1rem;
		display: flex;
		flex-direction: column;
	}

	.offer-featured {
		border-color: var(--brand-primary);
		box-shadow: 0 0 0 1px var(--brand-primary);
	}

	.offer-price {
		font-family: var(--font-display);
		font-size: 1.55rem;
		font-weight: 800;
		margin: 0.35rem 0;
		background: var(--brand-gradient);
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
	}

	.table-wrap {
		overflow-x: auto;
		margin-top: 0.75rem;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.85rem;
	}

	th,
	td {
		text-align: left;
		padding: 0.6rem 0.75rem;
		border-bottom: 1px solid var(--border);
	}

	th {
		color: var(--text-muted);
		font-weight: 600;
	}

	.ux-breadcrumb {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.82rem;
		color: var(--text-muted);
		padding: 0.28rem 0.65rem;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}

	.ux-breadcrumb a {
		color: var(--text-muted);
		font-weight: 600;
	}

	.ux-breadcrumb a:hover {
		color: var(--text);
	}

	.ux-breadcrumb strong {
		color: var(--text);
		font-weight: 700;
	}

	.quick-cmd-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.34rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		transition: border-color 0.16s ease, transform 0.15s ease;
	}

	.quick-cmd-btn:hover {
		border-color: var(--brand-primary);
		transform: translateY(-1px);
	}

	.quick-cmd-btn kbd {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		padding: 0.1rem 0.35rem;
		border-radius: 5px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-muted);
	}

	.cmd-palette {
		width: min(560px, 94vw);
		padding: 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.cmd-head {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding-bottom: 0.55rem;
		border-bottom: 1px solid var(--border);
	}

	.cmd-head input {
		flex: 1;
		border: none;
		background: transparent;
		font-size: 0.95rem;
		padding: 0.35rem;
	}

	.cmd-head input:focus {
		outline: none;
	}

	.cmd-list {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		max-height: 55vh;
		overflow-y: auto;
	}

	.cmd-item {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		text-align: left;
		padding: 0.65rem 0.8rem;
		border-radius: 10px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}

	.cmd-item:hover,
	.cmd-item:focus-visible {
		background: var(--surface-2);
		border-color: var(--brand-primary);
	}

	.cmd-ico {
		font-size: 1.2rem;
		width: 28px;
		text-align: center;
	}

	.cmd-txt {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.cmd-txt small {
		color: var(--text-muted);
		font-size: 0.78rem;
	}

	.mobile-drawer-backdrop {
		display: none;
	}

	.mobile-drawer-extras {
		display: none;
	}

	.mobile-only {
		display: none;
	}

	.mobile-auth-toggle-wrap,
	.mobile-thumb-bar-btn {
		display: none;
	}

	.desktop-hidden {
		display: none;
	}

	.mobile-credits-pill {
		text-decoration: none;
		color: var(--text);
		white-space: nowrap;
	}

	@media (max-width: 900px) {
		.desktop-only {
			display: none !important;
		}
		.mobile-auth-toggle-wrap,
	.mobile-thumb-bar-btn {
		display: none;
	}

	.desktop-hidden {
			display: flex;
		}
		.auth-grid {
			grid-template-columns: 1fr;
			gap: 0.9rem;
		}
		.mobile-auth-toggle-wrap {
			display: flex;
			order: 1;
		}
		.mobile-auth-toggle-btn {
			width: 100%;
			justify-content: space-between;
			padding: 0.78rem 1.05rem;
			font-size: 0.98rem;
			font-weight: 700;
			border-radius: 14px;
		}
		.mobile-auth-chevron {
			font-size: 0.95rem;
			opacity: 0.9;
		}
		.auth-card {
			order: 2;
			display: none;
			padding: 1.25rem;
		}
		.auth-card.mobile-auth-expanded {
			display: flex;
		}
		.auth-showcase {
			order: 3;
			padding: 1.25rem;
		}
		.auth-showcase h1 {
			font-size: 1.28rem;
			line-height: 1.3;
		}
		.canva-shell,
		.canva-shell.sidebar-expanded {
			grid-template-columns: 1fr;
			overflow-x: clip;
		}
		.mobile-drawer-backdrop {
			display: block;
			position: fixed;
			inset: 0;
			z-index: 55;
			background: rgba(2, 6, 23, 0.62);
			backdrop-filter: blur(2px);
			border: none;
			cursor: pointer;
		}
		.canva-sidebar {
			position: fixed;
			top: 0;
			bottom: 0;
			left: 0;
			width: min(82vw, 300px);
			height: 100dvh;
			max-height: 100dvh;
			overflow-y: auto;
			-webkit-overflow-scrolling: touch;
			background: var(--surface);
			border-right: 1px solid var(--border);
			z-index: 60;
			padding: 0.9rem 0.75rem calc(1.25rem + env(safe-area-inset-bottom));
			transform: translateX(-105%);
			transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
			align-items: stretch;
			gap: 0.65rem;
		}
		.canva-sidebar.open {
			transform: translateX(0);
			box-shadow: 12px 0 36px rgba(0, 0, 0, 0.45);
		}
		.canva-sidebar .rail-top {
			flex-direction: row;
			justify-content: space-between;
			align-items: center;
			gap: 0.75rem;
			width: 100%;
			padding: 0 0 0.55rem 0;
			border-bottom: 1px solid var(--border);
		}
		.canva-sidebar .brand-rail-btn {
			flex-direction: row;
			gap: 0.6rem;
			margin-right: auto;
		}
		.mobile-drawer-close {
			width: 36px;
			height: 36px;
			min-width: 36px;
			padding: 0;
			margin-left: auto;
			margin-right: 0;
			flex-shrink: 0;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			border-radius: 10px;
			font-size: 1rem;
			line-height: 1;
			text-align: center;
		}
		.canva-sidebar .create-fab {
			width: 100%;
			flex-direction: row;
			justify-content: center;
			gap: 0.5rem;
			min-height: 44px;
			padding: 0.55rem 0.9rem;
			border-radius: 12px;
		}
		.canva-sidebar .canva-nav {
			width: 100%;
			gap: 0.25rem;
		}
		.canva-sidebar .rail-item {
			flex-direction: row;
			justify-content: flex-start;
			align-items: center;
			width: 100%;
			min-height: 46px;
			padding: 0.65rem 0.85rem;
			gap: 0.75rem;
			border-radius: 12px;
			text-align: left;
		}
		.canva-sidebar .rail-label {
			font-size: 0.92rem;
			font-weight: 600;
			max-width: none;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.canva-sidebar .rail-user-btn {
			flex-direction: row;
			justify-content: flex-start;
			width: 100%;
			padding: 0.6rem 0.75rem;
			gap: 0.7rem;
		}
		.mobile-drawer-extras {
			display: flex;
			flex-direction: column;
			gap: 0.6rem;
			padding: 0.75rem 0;
			margin-top: 0.25rem;
			border-top: 1px solid var(--border);
			border-bottom: 1px solid var(--border);
		}
		.mobile-drawer-stats {
			display: flex;
			flex-wrap: wrap;
			gap: 0.35rem;
		}
		.mobile-drawer-field {
			display: flex;
			flex-direction: column;
			gap: 0.3rem;
			font-size: 0.76rem;
			font-weight: 700;
			color: var(--text-muted);
		}
		.canva-stage {
			margin: 0;
			border-radius: 0;
			border: none;
			min-width: 0;
			overflow-x: clip;
			padding-bottom: calc(1rem + env(safe-area-inset-bottom));
		}
		.canva-hero {
			padding: 0.65rem 0.75rem;
			position: sticky;
			top: 0;
			z-index: 40;
			background: color-mix(in srgb, var(--surface) 94%, transparent);
			backdrop-filter: blur(12px);
			border-bottom: 1px solid var(--border);
		}
		.hero-top-row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 0.45rem;
			flex-wrap: nowrap;
		}
		.hero-left-group {
			min-width: 0;
			flex: 1;
			flex-wrap: nowrap;
			gap: 0.45rem;
		}
		.mobile-menu-trigger {
			min-width: 42px;
			min-height: 42px;
			padding: 0;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			font-size: 1.15rem;
			flex-shrink: 0;
		}
		.mobile-page-title {
			font-weight: 800;
			font-size: 0.95rem;
			color: var(--text);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.auth-topbar {
			justify-content: center;
			padding: 0.75rem 0.8rem;
			gap: 0.6rem;
		}
		.auth-topbar .brand {
			width: 100%;
			justify-content: center;
		}
		.auth-topbar .topbar-controls {
			width: 100%;
			flex-shrink: 1;
			justify-content: center;
			flex-wrap: wrap;
			gap: 0.45rem;
		}
		.auth-topbar .public-top-nav {
			width: 100%;
			justify-content: center;
			flex-wrap: wrap;
		}
		.auth-topbar .compact-select,
		.auth-topbar .lang-btn,
		.auth-topbar .btn {
			max-width: 100%;
		}
		.mobile-thumb-bar-btn {
			display: flex;
			width: 100%;
			align-items: center;
			justify-content: space-between;
			gap: 0.5rem;
			padding: 0.7rem 0.95rem;
			font-size: 0.92rem;
			font-weight: 700;
			border-radius: 12px;
			margin-bottom: 0.75rem;
		}
		.mobile-thumb-bar-left {
			display: inline-flex;
			align-items: center;
			gap: 0.45rem;
			flex-wrap: wrap;
			text-align: left;
		}
		.mobile-thumb-format-pill {
			font-size: 0.74rem;
			font-weight: 600;
			padding: 0.14rem 0.5rem;
			border-radius: 999px;
			background: rgba(255, 255, 255, 0.2);
			border: 1px solid rgba(255, 255, 255, 0.35);
		}
		.thumb-header-collapsible {
			display: none;
		}
		.thumb-header-collapsible.mobile-expanded {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 0.75rem;
		}
		.topbar-controls {
			gap: 0.35rem;
			flex-shrink: 1;
			flex-wrap: wrap;
			justify-content: center;
		}
		.lang-btn {
			padding: 0.42rem 0.55rem;
			font-size: 0.78rem;
			min-height: 38px;
		}
		.upgrade-pill {
			padding: 0.42rem 0.65rem;
			font-size: 0.76rem;
			min-height: 38px;
			white-space: nowrap;
		}
		.stage-content,
		.stage-body {
			padding: 0.5rem 0.45rem;
			min-width: 0;
			max-width: 100%;
		}
		.hero-center {
			padding: 0.85rem 0.25rem 0.4rem;
		}
		.canva-title {
			font-size: 1.4rem;
		}
		.hero-mode-pills,
		.category-pills {
			flex-wrap: nowrap;
			overflow-x: auto;
			-webkit-overflow-scrolling: touch;
			justify-content: flex-start;
			padding-bottom: 0.25rem;
		}
		.hero-mode-pills > *,
		.category-pills > * {
			flex-shrink: 0;
		}
		.mobile-only {
			display: inline-flex;
		}
		.hide-sm {
			display: none;
		}
	}

	/* ===== MODAL "+ CRIAR" COM ÍCONES GRANDES ===== */
	.create-launcher-card {
		width: min(740px, 94vw);
		max-height: 90vh;
		overflow-y: auto;
		padding: 1.5rem;
	}
	.create-launcher-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.9rem;
	}
	.create-tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.45rem;
		padding: 1.5rem 1.1rem;
		border-radius: 18px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-decoration: none;
		transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
	}
	.create-tile:hover {
		transform: translateY(-3px);
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		box-shadow: 0 14px 32px rgba(0, 0, 0, 0.22);
	}
	.create-tile-featured {
		border-color: color-mix(in srgb, var(--brand-accent) 55%, var(--border));
	}
	.create-tile-icon {
		font-size: 3.4rem;
		line-height: 1;
		margin-bottom: 0.2rem;
		filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.25));
	}
	.create-tile strong {
		font-size: 1.12rem;
		letter-spacing: -0.01em;
	}
	.create-tile small {
		font-size: 0.8rem;
		color: var(--text-muted);
		line-height: 1.35;
		max-width: 240px;
	}
	.preview-video-player {
		width: 100%;
		max-width: 720px;
		max-height: 520px;
		border-radius: 12px;
		background: #000;
		box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
	}
	.multi-dropzone {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.35rem;
		padding: 1.5rem 1rem;
		border: 2px dashed var(--border);
		border-radius: 14px;
		background: var(--input-bg);
		cursor: pointer;
		transition: border-color 0.16s ease, background 0.16s ease;
	}
	.multi-dropzone:hover,
	.multi-dropzone.dragging {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--input-bg));
	}
	.multi-dz-ico {
		font-size: 2rem;
		line-height: 1;
	}
	.multi-files-box {
		margin-top: 0.85rem;
		padding: 0.85rem;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	.multi-files-list,
	.multi-result-list {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		max-height: 320px;
		overflow-y: auto;
	}
	.multi-file-chip,
	.multi-result-row {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		padding: 0.55rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface);
		min-width: 0;
	}
	.multi-file-idx,
	.multi-result-idx {
		font-size: 0.78rem;
		color: var(--text-muted);
		flex-shrink: 0;
		padding-top: 0.12rem;
	}
	.multi-file-meta,
	.multi-result-names {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		flex: 1;
		min-width: 0;
	}
	.multi-file-meta strong,
	.multi-result-names strong {
		font-size: 0.85rem;
		line-height: 1.3;
		overflow-wrap: anywhere;
		word-break: break-word;
		white-space: normal;
	}
	.multi-file-remove {
		border: 1px solid var(--border);
		background: transparent;
		color: var(--text-muted);
		border-radius: 8px;
		padding: 0.2rem 0.5rem;
		font-size: 0.78rem;
		flex-shrink: 0;
	}
	.multi-file-remove:hover {
		border-color: var(--danger);
		color: var(--danger);
	}
	.pack-select-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.55rem 0.75rem;
		border-radius: 12px;
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 30%, var(--border));
		font-size: 0.78rem;
		color: var(--text);
		margin-top: 0.55rem;
	}
	.pack-select-actions {
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}
	.gallery-thumb {
		position: relative;
	}
	.gallery-thumb.pack-picked {
		border-color: var(--brand-accent) !important;
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand-accent) 45%, transparent);
		background: color-mix(in srgb, var(--brand-primary) 14%, var(--surface-2));
	}
	.pack-check-badge {
		position: absolute;
		top: 6px;
		right: 6px;
		width: 22px;
		height: 22px;
		border-radius: 999px;
		border: 2px solid color-mix(in srgb, var(--text-muted) 65%, transparent);
		background: rgba(11, 15, 25, 0.72);
		color: #ffffff;
		font-size: 0.75rem;
		font-weight: 800;
		display: grid;
		place-items: center;
		z-index: 4;
		pointer-events: none;
	}
	.pack-check-badge.checked {
		border-color: var(--brand-accent);
		background: var(--brand-gradient);
		box-shadow: 0 2px 8px rgba(6, 182, 212, 0.45);
	}
	.pack-fixed-badge {
		position: absolute;
		top: 6px;
		right: 6px;
		font-size: 0.72rem;
		padding: 1px 4px;
		border-radius: 6px;
		background: rgba(11, 15, 25, 0.65);
		z-index: 4;
		pointer-events: none;
	}
	@media (max-width: 600px) {
		.create-launcher-grid {
			grid-template-columns: 1fr;
		}
		.create-tile {
			padding: 1.2rem 1rem;
		}
		.create-tile-icon {
			font-size: 2.8rem;
		}
	}
	.credit-locale-lock-banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
		padding: 0.7rem 1rem;
		margin: 0.6rem 1rem 0;
		border-radius: 12px;
		border: 1px solid rgba(245, 158, 11, 0.5);
		background: rgba(245, 158, 11, 0.14);
		color: var(--text);
		font-size: 0.85rem;
		font-weight: 500;
	}
</style>
