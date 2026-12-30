<script lang="ts">
	import { onMount } from 'svelte';
	import { api, toUserSafeError, type FlyerLayerPlan, type ProcessedPreviewResult } from '$lib/api';
	import LibraryImagePickerModal from '$lib/components/LibraryImagePickerModal.svelte';
	import StockGalleryModal from '$lib/components/StockGalleryModal.svelte';
	import ImageAndElementsModal, { type ImageElementsTab } from '$lib/components/ImageAndElementsModal.svelte';
	import SavedProjectsModal from '$lib/components/SavedProjectsModal.svelte';
	import ToneAdjustmentsPanel from '$lib/components/ToneAdjustmentsPanel.svelte';
	import FrameLayersPanel from '$lib/components/FrameLayersPanel.svelte';
	import FlyerPrintPreviewModal from '$lib/components/FlyerPrintPreviewModal.svelte';
	import ColorPalettePicker from '$lib/components/ColorPalettePicker.svelte';
	import {
		CORNER_STYLE_OPTIONS,
		buildCornerCss,
		traceCornerPath,
		type CornerStyle
	} from '$lib/cornerStyles';
	import { findDragTargetLayerId, reorderLayersById } from '$lib/layerDragReorder';
	import {
		createFrameImageChild,
		drawClippedFrameChildren,
		restoreFrameChildren,
		serializeFrameChildren,
		type FrameChildLayer
	} from '$lib/frameClipping';
	import {
		blobToFileSafe,
		clearAutoDraft,
		deleteStudioProject,
		generateStudioProjectId,
		listStudioProjects,
		loadAutoDraft,
		saveAutoDraft,
		saveStudioProject,
		urlToSerializableBlob,
		type SavedStudioProject
	} from '$lib/studioProjects';
	import AutoGrowPromptBox from '$lib/components/AutoGrowPromptBox.svelte';
	import { buildToneCssFilter, createAdjustedImageCanvas } from '$lib/imageAdjustments';
	import {
		applyCenterSnap,
		beginPinchGesture,
		createDoubleTapDetector,
		createIdlePinchSession,
		updatePinchGesture,
		type PinchSession
	} from '$lib/mobileGestures';
	import { UNIVERSAL_IMAGE_ACCEPT, resolveBrowserSafePreview } from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';

	type FlyerLayerKind = 'image' | 'text' | 'shape';

	interface FlyerImageLayer {
		id: string;
		kind: 'image';
		name: string;
		promptHint: string;
		file: File | null;
		originalFile: File | null;
		cutoutFile?: File | null;
		imgUrl: string | null;
		originalImgUrl: string | null;
		cutoutImgUrl?: string | null;
		bgRemoved: boolean;
		removingBg: boolean;
		x: number;
		y: number;
		scale: number;
		rotation: number;
		opacity: number;
		flipX: boolean;
		visible: boolean;
		brightness: number;
		contrast: number;
		gamma: number;
		cornerRadius?: number;
		cornerStyle?: CornerStyle;
		isFrame: boolean;
		frameChildren: FrameChildLayer[];
	}

	interface FlyerTextLayer {
		id: string;
		kind: 'text';
		role: string;
		name: string;
		text: string;
		fontFamily: string;
		fontSize: number;
		fontWeight: number;
		letterSpacing: number;
		textAlign: 'left' | 'center' | 'right';
		color: string;
		bgColor: string;
		strokeColor: string;
		shadow: boolean;
		uppercase: boolean;
		x: number;
		y: number;
		rotation: number;
		opacity: number;
		cornerRadius: number;
		cornerStyle?: CornerStyle;
		visible: boolean;
	}

	interface FlyerShapeLayer {
		id: string;
		kind: 'shape';
		name: string;
		shapeType: 'badge' | 'ribbon' | 'card' | 'circle';
		fillColor: string;
		strokeColor: string;
		x: number;
		y: number;
		scale: number;
		rotation: number;
		opacity: number;
		cornerRadius: number;
		cornerStyle?: CornerStyle;
		visible: boolean;
	}

	type FlyerLayer = FlyerImageLayer | FlyerTextLayer | FlyerShapeLayer;

	const FLYER_FONTS = [
		'Plus Jakarta Sans',
		'Montserrat',
		'Bebas Neue',
		'Oswald',
		'Anton',
		'Playfair Display',
		'Poppins',
		'Raleway',
		'Space Grotesk',
		'Roboto Condensed',
		'Pacifico',
		'Lobster'
	];

	const FLYER_COLORS = [
		'#FFFFFF',
		'#0B0F19',
		'#FACC15',
		'#DC2626',
		'#EA580C',
		'#4F46E5',
		'#06B6D4',
		'#10B981',
		'#EC4899',
		'#7C3AED',
		'transparent'
	];

	function getFormatShapeDims(w: number, h: number, maxPx = 30): { sw: number; sh: number } {
		const ratio = w / Math.max(1, h);
		if (ratio >= 1) {
			return { sw: maxPx, sh: Math.max(10, Math.round(maxPx / ratio)) };
		}
		return { sw: Math.max(10, Math.round(maxPx * ratio)), sh: maxPx };
	}

	const FLYER_PRESETS = [
		{ labelPt: 'Feed 4:5', labelEn: 'Feed 4:5', labelEs: 'Feed 4:5', w: 1080, h: 1350 },
		{ labelPt: 'Story 9:16', labelEn: 'Story 9:16', labelEs: 'Story 9:16', w: 1080, h: 1920 },
		{ labelPt: 'Quadrado 1:1', labelEn: 'Square 1:1', labelEs: 'Cuadrado 1:1', w: 1080, h: 1080 },
		{ labelPt: 'Panfleto A4', labelEn: 'A4 Flyer', labelEs: 'Volante A4', w: 1240, h: 1754 },
		{ labelPt: 'Banner 16:9', labelEn: 'Banner 16:9', labelEs: 'Banner 16:9', w: 1920, h: 1080 }
	];

	let {
		token,
		locale = 'pt-BR',
		onRenderPreview
	}: {
		token: string | null;
		locale?: string;
		onRenderPreview?: (result: ProcessedPreviewResult) => void;
	} = $props();

	// Formato do Flyer (começa no seletor inicial antes de abrir o editor)
	let formatChosen = $state(false);
	let mobileFlyerHeaderExpanded = $state(false);
	let canvasW = $state(1080);
	let canvasH = $state(1350);
	let currentFlyerFormatLabel = $derived.by(() => {
		const found = FLYER_PRESETS.find((p) => p.w === canvasW && p.h === canvasH);
		return found ? appState.L(found.labelPt, found.labelEn, found.labelEs) : `${canvasW}×${canvasH}`;
	});
	let stageOrientation = $derived<'landscape' | 'portrait' | 'square'>(
		canvasW > canvasH ? 'landscape' : canvasW < canvasH ? 'portrait' : 'square'
	);

	// Prompt inicial sem texto prévio de exemplo + seletor temporário de IA principal para testes
	let flyerPrompt = $state('');
	let selectedPlanner = $state<string>('gemini');
	let planningFlyer = $state(false);
	let lastPlan = $state<FlyerLayerPlan | null>(null);
	let flyerCategory = $state('promocional');
	let primaryColor = $state('#4F46E5');
	let secondaryColor = $state('#06B6D4');

	let studioError = $state<string | null>(null);
	let studioInfo = $state<string | null>(null);

	// Fundo
	let bgImageUrl = $state<string | null>(null);
	let bgBrightness = $state(100);
	let bgContrast = $state(100);
	let bgGamma = $state(1);
	let bgX = $state(50);
	let bgY = $state(50);
	let bgScale = $state(100);
	let bgLocked = $state(true);
	let bgGradient = $state('linear-gradient(155deg, #0b0f19 0%, #312e81 55%, #0e7490 100%)');
	let bgSearchPrompt = $state('');
	let generatingBg = $state(false);
	let generatingLayerId = $state<string | null>(null);
	let autoCutoutAi = $state(false);
	// Seletor de qualidade (Rascunho econômico vs Alta Qualidade Pro) + motor comparativo em Flyers
	let aiQualityTier = $state<'draft' | 'pro'>('draft');
	let isPaidPlan = $derived(appState.user?.planTier === 'Paid' || Boolean(appState.user?.isAdmin));
	let imageQualityProvider = $state<string>('gemini');

	// Seletor da Biblioteca e da Galeria para camada ou fundo
	let libraryPickerTarget = $state<'background' | string | null>(null);
	let stockGalleryTarget = $state<'background' | 'new-image' | string | null>(null);

	// Camadas editáveis (até 6 imagens, 6 textos e 4 formas)
	let layers = $state<FlyerLayer[]>([
		{
			id: 'ftxt_head',
			kind: 'text',
			role: 'headline',
			name: appState.L('Título Principal', 'Main Headline', 'Título Principal'),
			text: appState.L('Seu texto aqui', 'Your text here', 'Tu texto aquí'),
			fontFamily: 'Montserrat',
			fontSize: 72,
			fontWeight: 900,
			letterSpacing: 1,
			textAlign: 'center',
			color: '#FFFFFF',
			bgColor: 'transparent',
			strokeColor: '#0B0F19',
			shadow: true,
			uppercase: true,
			x: 50,
			y: 16,
			rotation: 0,
			opacity: 100,
			cornerRadius: 16,
			visible: true
		},
		{
			id: 'ftxt_cta',
			kind: 'text',
			role: 'cta',
			name: appState.L('Chamada / CTA', 'Call to Action', 'Llamada / CTA'),
			text: appState.L('Seu texto aqui', 'Your text here', 'Tu texto aquí'),
			fontFamily: 'Montserrat',
			fontSize: 32,
			fontWeight: 800,
			letterSpacing: 1,
			textAlign: 'center',
			color: '#0B0F19',
			bgColor: '#FACC15',
			strokeColor: 'transparent',
			shadow: false,
			uppercase: true,
			x: 50,
			y: 86,
			rotation: 0,
			opacity: 100,
			cornerRadius: 20,
			visible: true
		}
	]);

	let selectedId = $state<string>('background');
	let previewWhiteBg = $state(false);
	let layersPanelOpen = $state(false);
	let dragReorderId = $state<string | null>(null);
	let dragOverLayerId = $state<string | null>(null);

	function startLayerReorder(e: PointerEvent, layerId: string) {
		e.stopPropagation();
		const target = e.currentTarget as HTMLElement;
		try { target.setPointerCapture(e.pointerId); } catch {}
		dragReorderId = layerId;
		dragOverLayerId = layerId;
	}

	function moveLayerReorder(e: PointerEvent) {
		if (!dragReorderId) return;
		const hit = findDragTargetLayerId(e.clientX, e.clientY);
		if (hit && hit !== dragOverLayerId) {
			dragOverLayerId = hit;
		}
	}

	function endLayerReorder(e: PointerEvent) {
		if (!dragReorderId) return;
		const target = e.currentTarget as HTMLElement;
		try { target.releasePointerCapture(e.pointerId); } catch {}
		if (dragOverLayerId && dragOverLayerId !== dragReorderId) {
			layers = reorderLayersById(layers, dragReorderId, dragOverLayerId);
		}
		dragReorderId = null;
		dragOverLayerId = null;
	}
	let stageEl: HTMLDivElement | null = $state(null);
	let stageRenderW = $state(0);
	let stageScale = $derived(stageRenderW > 0 ? stageRenderW / Math.max(1, canvasW) : 0.45);

	// Interação direta no palco (arrastar, redimensionar 4 cantos, girar)
	type InteractionMode = 'move' | 'resize' | 'rotate' | null;
	let interactionMode = $state<InteractionMode>(null);
	let activeLayerId = $state<string | null>(null);
	let dragStartX = 0;
	let dragStartY = 0;
	let dragOrigX = 50;
	let dragOrigY = 50;
	let dragOrigSize = 60;
	let dragCenterClientX = 0;
	let dragCenterClientY = 0;
	let dragStartDist = 1;
	let dragStartAngle = 0;
	let dragOrigRotation = 0;

	let imageCount = $derived(layers.filter((l) => l.kind === 'image').length);
	let textCount = $derived(layers.filter((l) => l.kind === 'text').length);
	let shapeCount = $derived(layers.filter((l) => l.kind === 'shape').length);
	let selectedLayer = $derived(layers.find((l) => l.id === selectedId) ?? null);

	function uid(prefix: string) {
		return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
	}

	function switchFlyerSize(w: number, h: number) {
		canvasW = w;
		canvasH = h;
	}

	async function handlePlanFlyerWithAi() {
		studioError = null;
		studioInfo = null;
		if (!token) {
			studioError = 'Faça login para criar flyers com IA.';
			return;
		}
		if (!flyerPrompt.trim()) {
			studioError = 'Descreva o flyer desejado no campo acima.';
			return;
		}

		planningFlyer = true;
		try {
			const plan = await api.planAiFlyerLayers(token, flyerPrompt, canvasW, canvasH, locale, 'gemini');
			lastPlan = plan;
			flyerCategory = plan.category || 'promocional';
			primaryColor = plan.background.primaryColorHex || '#4F46E5';
			secondaryColor = plan.background.secondaryColorHex || '#06B6D4';
			bgImageUrl = plan.background.blobUrl ?? null;
			bgSearchPrompt = plan.background.prompt || '';

			const nextLayers: FlyerLayer[] = [];

			// 1. Formas decorativas (ficam atrás dos textos/imagens)
			for (const sh of plan.shapes.slice(0, 4)) {
				const safeShape =
					sh.shapeType === 'ribbon' || sh.shapeType === 'card' || sh.shapeType === 'circle'
						? sh.shapeType
						: 'badge';
				nextLayers.push({
					id: sh.id || uid('shape'),
					kind: 'shape',
					name: sh.label || 'Forma',
					shapeType: safeShape,
					fillColor: sh.fillColorHex || primaryColor,
					strokeColor: sh.strokeColorHex || '#FFFFFF',
					x: sh.xPercent,
					y: sh.yPercent,
					scale: sh.scalePercent,
					rotation: sh.rotation,
					opacity: sh.opacity,
					visible: true
				});
			}

			// 2. Camadas de imagem separadas (cada uma pronta para gerar individualmente!)
			for (const im of plan.images.slice(0, 6)) {
				nextLayers.push({
					id: im.id || uid('fimg'),
					kind: 'image',
					name: im.label,
					promptHint: im.prompt,
					file: null,
					originalFile: null,
					imgUrl: null,
					originalImgUrl: null,
					bgRemoved: false,
					removingBg: false,
					x: im.xPercent,
					y: im.yPercent,
					scale: im.scalePercent,
					rotation: 0,
					opacity: 100,
					flipX: false,
					visible: true,
					brightness: 100,
					contrast: 100,
					gamma: 1,
					isFrame: false,
					frameChildren: []
				});
			}

			// 3. Camadas de texto separadas
			for (const tx of plan.texts.slice(0, 6)) {
				const align = tx.textAlign === 'left' || tx.textAlign === 'right' ? tx.textAlign : 'center';
				nextLayers.push({
					id: tx.id || uid('ftxt'),
					kind: 'text',
					role: tx.role || 'body',
					name: tx.role ? tx.role.toUpperCase() : 'Texto',
					text: tx.text,
					fontFamily: FLYER_FONTS.includes(tx.fontFamily) ? tx.fontFamily : 'Montserrat',
					fontSize: tx.fontSize || 48,
					fontWeight: tx.fontWeight || 800,
					letterSpacing: tx.letterSpacing || 0,
					textAlign: align,
					color: tx.colorHex || '#FFFFFF',
					bgColor: tx.backgroundColorHex || 'transparent',
					strokeColor: tx.strokeColorHex || '#0B0F19',
					shadow: true,
					uppercase: tx.uppercase,
					x: tx.xPercent,
					y: tx.yPercent,
					rotation: 0,
					opacity: 100,
					visible: true
				});
			}

			layers = nextLayers;
			selectedId = nextLayers.find((l) => l.kind === 'image')?.id ?? nextLayers[0]?.id ?? 'background';

			await appState.registerProjectModification('Estrutura de Flyer IA', 'ai', 'flyer_plan');
			studioInfo = plan.note;
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			planningFlyer = false;
		}
	}

	let imageModalOpen = $state(false);
	let imageModalTab = $state<ImageElementsTab>('local');
	let imageModalTarget = $state<'canvas' | 'frame'>('canvas');
	let editingFrameId = $state<string | null>(null);
	let selectedFrameChildId = $state<string | null>(null);
	let printModalOpen = $state(false);
	let editingFrameLayer = $derived(
		editingFrameId
			? (layers.find((l): l is FlyerImageLayer => l.id === editingFrameId && l.kind === 'image') ?? null)
			: null
	);
	let currentProjectId = $state<string>(generateStudioProjectId('flyer'));
	const DEFAULT_FLYER_TITLES = new Set(['Meu Projeto Flyer', 'My Flyer Project', 'Mi Proyecto Flyer']);
	let projectTitle = $state<string>(appState.L('Meu Projeto Flyer', 'My Flyer Project', 'Mi Proyecto Flyer'));
	$effect(() => {
		const localizedDefault = appState.L('Meu Projeto Flyer', 'My Flyer Project', 'Mi Proyecto Flyer');
		if (DEFAULT_FLYER_TITLES.has(projectTitle) && projectTitle !== localizedDefault) {
			projectTitle = localizedDefault;
		}
	});
	let savedProjects = $state<SavedStudioProject<any>[]>([]);
	let savedProjectsModalOpen = $state(false);
	let savingProject = $state(false);

	async function refreshSavedProjects() {
		savedProjects = await listStudioProjects('flyer', appState.user?.id || 'guest');
	}

	$effect(() => {
		const _uid = appState.user?.id || 'guest';
		void refreshSavedProjects();
	});

	async function handleSaveProject() {
		savingProject = true;
		studioError = null;
		try {
			const safeTitle = projectTitle.trim() || appState.L('Projeto Flyer', 'Flyer Project', 'Proyecto Flyer');
			projectTitle = safeTitle;
			const bgBlob = await urlToSerializableBlob(bgImageUrl);
			const frameChildBlobs: Record<string, Blob> = {};
			const serializedLayers = await Promise.all(
				layers.map(async (l, idx) =>
					l.kind === 'image'
						? {
								...l,
								file: null,
								originalFile: null,
								imgUrl: null,
								frameChildren: serializeFrameChildren(l.frameChildren, `fl_${idx}`, frameChildBlobs),
								imageBlob: l.file ? l.file : await urlToSerializableBlob(l.imgUrl),
								fileName: l.file?.name || `${l.name}.png`
							}
						: { ...l }
				)
			);
			const now = new Date().toISOString();
			const existing = savedProjects.find((p) => p.id === currentProjectId);
			await saveStudioProject({
				id: currentProjectId,
				studioType: 'flyer',
				userId: appState.user?.id || 'guest',
				title: safeTitle,
				width: canvasW,
				height: canvasH,
				layerCount: layers.length + 1,
				createdAt: existing?.createdAt || now,
				updatedAt: now,
				state: {
					canvasW,
					canvasH,
					bgGradient,
					bgBlob,
					bgBrightness,
					bgContrast,
					bgGamma,
					bgX,
					bgY,
					bgScale,
					bgLocked,
					primaryColor,
					secondaryColor,
					flyerPrompt,
					frameChildBlobs,
					layers: serializedLayers
				}
			}, appState.maxProjectsForCurrentUser);
			await refreshSavedProjects();
			studioInfo = appState.L(
				`Projeto "${safeTitle}" salvo com sucesso!`,
				`Project "${safeTitle}" saved successfully!`,
				`¡Proyecto "${safeTitle}" guardado con éxito!`
			);
		} catch (err) {
			const msg = err instanceof Error ? err.message : '';
			if (msg.startsWith('PROJECT_LIMIT_REACHED:')) {
				const max = appState.maxProjectsForCurrentUser;
				studioError = appState.L(
					`Limite máximo de ${max} projeto(s) salvos atingido para o seu plano. Exclua um projeto antigo ou faça upgrade para o Plano Pro.`,
					`Maximum limit of ${max} saved project(s) reached for your plan. Delete an old project or upgrade to the Pro Plan.`,
					`Límite máximo de ${max} proyecto(s) guardados alcanzado para tu plan. Elimina un proyecto antiguo o pásate al Plan Pro.`
				);
			} else {
				studioError = toUserSafeError(err, appState.locale);
			}
		} finally {
			savingProject = false;
		}
	}

	async function handleLoadProject(proj: SavedStudioProject<any>) {
		studioError = null;
		const st = proj.state || {};
		currentProjectId = proj.id;
		projectTitle = proj.title;
		canvasW = st.canvasW || proj.width || 1080;
		canvasH = st.canvasH || proj.height || 1350;
		bgGradient = st.bgGradient || bgGradient;
		bgImageUrl = st.bgBlob ? URL.createObjectURL(st.bgBlob) : null;
		bgBrightness = st.bgBrightness ?? 100;
		bgContrast = st.bgContrast ?? 100;
		bgGamma = st.bgGamma ?? 1;
		bgX = st.bgX ?? 50;
		bgY = st.bgY ?? 50;
		bgScale = st.bgScale ?? 100;
		bgLocked = st.bgLocked ?? true;
		primaryColor = st.primaryColor || primaryColor;
		secondaryColor = st.secondaryColor || secondaryColor;
		flyerPrompt = st.flyerPrompt || '';

		layers = (st.layers || []).map((l: any) => {
			if (l.kind === 'image') {
				const file = blobToFileSafe(l.imageBlob, l.fileName || 'imagem.png');
				return {
					...l,
					file,
					originalFile: file,
					imgUrl: file ? URL.createObjectURL(file) : null,
					isFrame: Boolean(l.isFrame),
					frameChildren: restoreFrameChildren(l.frameChildren, st.frameChildBlobs || {})
				};
			}
			return {
				...l,
				cornerRadius: l.cornerRadius ?? (l.kind === 'shape' && (l.shapeType === 'circle' || l.shapeType === 'badge') ? 100 : 18)
			};
		});

		selectedId = layers[0]?.id ?? 'background';
		formatChosen = true;
		studioInfo = appState.L(
			`Projeto "${proj.title}" carregado!`,
			`Project "${proj.title}" loaded!`,
			`¡Proyecto "${proj.title}" cargado!`
		);
	}

	async function handleDeleteSavedProject(id: string) {
		await deleteStudioProject(id);
		await refreshSavedProjects();
	}

	let autoDraftReady = false;
	let autoDraftTimer: ReturnType<typeof setTimeout> | null = null;
	let autoDraftSaving = false;

	async function persistFlyerAutoDraft() {
		if (!autoDraftReady || autoDraftSaving) return;
		autoDraftSaving = true;
		try {
			const bgBlob = await urlToSerializableBlob(bgImageUrl);
			const frameChildBlobs: Record<string, Blob> = {};
			const serializedLayers = await Promise.all(
				layers.map(async (l, idx) =>
					l.kind === 'image'
						? {
								...l,
								file: null,
								originalFile: null,
								cutoutFile: null,
								imgUrl: null,
								frameChildren: serializeFrameChildren(l.frameChildren, `fl_auto_${idx}`, frameChildBlobs),
								imageBlob: l.file ? l.file : await urlToSerializableBlob(l.imgUrl),
								originalBlob: l.originalFile ? l.originalFile : null,
								cutoutBlob: l.cutoutFile ? l.cutoutFile : null,
								fileName: l.file?.name || `${l.name}.png`
							}
						: { ...l }
				)
			);
			await saveAutoDraft('flyer', appState.user?.id || 'guest', {
				projectId: currentProjectId,
				projectTitle,
				selectedId,
				previewWhiteBg,
				formatChosen,
				canvasW,
				canvasH,
				bgGradient,
				bgBlob,
				bgBrightness,
				bgContrast,
				bgGamma,
				bgX,
				bgY,
				bgScale,
				bgLocked,
				primaryColor,
				secondaryColor,
				flyerPrompt,
				frameChildBlobs,
				layers: serializedLayers
			});
		} catch {
			// ignora falha silenciosa
		} finally {
			autoDraftSaving = false;
		}
	}

	$effect(() => {
		const _sig = JSON.stringify({
			t: projectTitle,
			sel: selectedId,
			pwb: previewWhiteBg,
			fc: formatChosen,
			w: canvasW,
			h: canvasH,
			bg: bgGradient,
			bgu: Boolean(bgImageUrl),
			bb: bgBrightness,
			bc: bgContrast,
			bgm: bgGamma,
			bx: bgX,
			by: bgY,
			bs: bgScale,
			ls: layers.map((l) =>
				l.kind === 'image'
					? [l.id, l.x, l.y, l.scale, l.rotation, l.opacity, l.visible, l.brightness, l.contrast, l.gamma, l.cornerRadius, l.cornerStyle, Boolean(l.imgUrl), Boolean(l.usingCutout), l.frameChildren?.length || 0]
					: l.kind === 'text'
						? [l.id, l.text, l.x, l.y, l.fontSize, l.color, l.bgColor, l.rotation, l.visible, l.uppercase, l.cornerRadius, l.cornerStyle]
						: [l.id, l.x, l.y, l.w, l.h, l.fillColor, l.rotation, l.visible, l.cornerRadius, l.cornerStyle]
			)
		});
		if (!autoDraftReady) return;
		if (autoDraftTimer) clearTimeout(autoDraftTimer);
		autoDraftTimer = setTimeout(() => {
			void persistFlyerAutoDraft();
		}, 400);
	});

	onMount(() => {
		let active = true;
		void (async () => {
			try {
				const st = await loadAutoDraft<any>('flyer', appState.user?.id || 'guest');
				if (active && st && Array.isArray(st.layers)) {
					if (st.projectId) currentProjectId = st.projectId;
					if (st.projectTitle) projectTitle = st.projectTitle;
					if (typeof st.formatChosen === 'boolean') formatChosen = st.formatChosen;
					if (typeof st.previewWhiteBg === 'boolean') previewWhiteBg = st.previewWhiteBg;
					if (st.canvasW) canvasW = st.canvasW;
					if (st.canvasH) canvasH = st.canvasH;
					if (st.bgGradient) bgGradient = st.bgGradient;
					bgImageUrl = st.bgBlob ? URL.createObjectURL(st.bgBlob) : null;
					bgBrightness = st.bgBrightness ?? 100;
					bgContrast = st.bgContrast ?? 100;
					bgGamma = st.bgGamma ?? 1;
					bgX = st.bgX ?? 50;
					bgY = st.bgY ?? 50;
					bgScale = st.bgScale ?? 100;
					bgLocked = st.bgLocked ?? true;
					if (st.primaryColor) primaryColor = st.primaryColor;
					if (st.secondaryColor) secondaryColor = st.secondaryColor;
					if (typeof st.flyerPrompt === 'string') flyerPrompt = st.flyerPrompt;
					layers = st.layers.map((l: any) => {
						if (l.kind === 'image') {
							const file = blobToFileSafe(l.imageBlob, l.fileName || 'imagem.png');
							const originalFile = blobToFileSafe(l.originalBlob, l.fileName || 'imagem.png') ?? file;
							const cutoutFile = blobToFileSafe(l.cutoutBlob, 'cutout.png');
							return {
								...l,
								file,
								originalFile,
								cutoutFile,
								imgUrl: file ? URL.createObjectURL(file) : null,
								isFrame: Boolean(l.isFrame),
								frameChildren: restoreFrameChildren(l.frameChildren, st.frameChildBlobs || {})
							};
						}
						return {
							...l,
							cornerRadius: l.cornerRadius ?? (l.kind === 'shape' && (l.shapeType === 'circle' || l.shapeType === 'badge') ? 100 : 18)
						};
					});
					selectedId = st.selectedId || layers[0]?.id || 'background';
				}
			} finally {
				autoDraftReady = true;
			}
		})();

		const onVis = () => {
			if (document.visibilityState === 'hidden') void persistFlyerAutoDraft();
		};
		const onHide = () => {
			void persistFlyerAutoDraft();
		};
		document.addEventListener('visibilitychange', onVis);
		window.addEventListener('pagehide', onHide);
		window.addEventListener('blur', onHide);
		return () => {
			active = false;
			if (autoDraftTimer) clearTimeout(autoDraftTimer);
			void persistFlyerAutoDraft();
			document.removeEventListener('visibilitychange', onVis);
			window.removeEventListener('pagehide', onHide);
			window.removeEventListener('blur', onHide);
		};
	});

	function openImageModal(tab: ImageElementsTab, target: 'canvas' | 'frame' = 'canvas') {
		imageModalTab = tab;
		imageModalTarget = target;
		imageModalOpen = true;
	}

	async function addImageLayer(file?: File, skipAutoCutout = false, isFrame = false) {
		if (imageCount >= 12) {
			studioError = appState.L(
				'Limite máximo de 12 imagens/elementos atingido.',
				'Maximum limit of 12 images/elements reached.',
				'Se alcanzó el límite máximo de 12 imágenes/elementos.'
			);
			return;
		}
		studioError = null;
		let url: string | null = null;
		if (file) {
			const safe = await resolveBrowserSafePreview(file, { maxDim: 1600, token });
			url = safe?.url ?? URL.createObjectURL(file);
		}
		const idx = imageCount + 1;
		const newLayer: FlyerImageLayer = {
			id: uid('fimg'),
			kind: 'image',
			name: file ? file.name.replace(/\.[^.]+$/, '').slice(0, 22) : `Imagem ${idx}`,
			promptHint: '',
			file: file ?? null,
			originalFile: file ?? null,
			imgUrl: url,
			originalImgUrl: url,
			bgRemoved: skipAutoCutout && autoCutoutAi,
			removingBg: false,
			x: 50,
			y: 52,
			scale: 58,
			rotation: 0,
			opacity: 100,
			flipX: false,
			visible: true,
			brightness: 100,
			contrast: 100,
			gamma: 1,
			isFrame,
			frameChildren: []
		};
		layers = [...layers, newLayer];
		selectedId = newLayer.id;
		if (isFrame) {
			editingFrameId = newLayer.id;
		}
		if (file && autoCutoutAi && !skipAutoCutout && token) {
			const added = layers.find((l): l is FlyerImageLayer => l.id === newLayer.id && l.kind === 'image');
			if (added) void runRemoveLayerBgAi(added);
		}
	}

	function addTextLayer() {
		if (textCount >= 6) {
			studioError = 'Limite máximo de 6 campos de texto atingido.';
			return;
		}
		studioError = null;
		const idx = textCount + 1;
		const newLayer: FlyerTextLayer = {
			id: uid('ftxt'),
			kind: 'text',
			role: idx === 1 ? 'headline' : idx === 2 ? 'subheadline' : idx === 3 ? 'offer' : 'details',
			name: `Texto ${idx}`,
			text: appState.L('Seu texto aqui', 'Your text here', 'Tu texto aquí'),
			fontFamily: 'Montserrat',
			fontSize: 44,
			fontWeight: 800,
			letterSpacing: 1,
			textAlign: 'center',
			color: '#FFFFFF',
			bgColor: 'transparent',
			strokeColor: '#0B0F19',
			shadow: true,
			uppercase: true,
			x: 50,
			y: Math.min(88, 22 + idx * 12),
			rotation: 0,
			opacity: 100,
			cornerRadius: 16,
			visible: true
		};
		layers = [...layers, newLayer];
		selectedId = newLayer.id;
		if (isFrame) {
			editingFrameId = newLayer.id;
		}
	}

	function addShapeLayer() {
		if (shapeCount >= 4) {
			studioError = 'Limite máximo de 4 formas decorativas atingido.';
			return;
		}
		studioError = null;
		const idx = shapeCount + 1;
		const shapeType = idx % 2 === 0 ? 'ribbon' : 'badge';
		const newLayer: FlyerShapeLayer = {
			id: uid('shape'),
			kind: 'shape',
			name: `Forma ${idx}`,
			shapeType,
			fillColor: primaryColor,
			strokeColor: '#FFFFFF',
			x: 74,
			y: 32,
			scale: 28,
			rotation: -6,
			opacity: 92,
			cornerRadius: shapeType === 'badge' ? 100 : 18,
			visible: true
		};
		layers = [...layers, newLayer];
		selectedId = newLayer.id;
	}

	function duplicateLayer(layer: FlyerLayer) {
		if (layer.kind === 'image' && imageCount >= 12) return;
		if (layer.kind === 'text' && textCount >= 6) return;
		if (layer.kind === 'shape' && shapeCount >= 4) return;
		const clone = {
			...layer,
			id: uid(layer.kind),
			name: `${layer.name} (cópia)`,
			x: Math.min(92, layer.x + 4),
			y: Math.min(92, layer.y + 4)
		} as FlyerLayer;
		layers = [...layers, clone];
		selectedId = clone.id;
	}

	function deleteLayer(id: string) {
		layers = layers.filter((l) => l.id !== id);
		if (selectedId === id) selectedId = 'background';
		if (editingFrameId === id) editingFrameId = null;
	}

	function moveLayerOrder(id: string, delta: number) {
		const idx = layers.findIndex((l) => l.id === id);
		const target = idx + delta;
		if (idx < 0 || target < 0 || target >= layers.length) return;
		const copy = [...layers];
		const [item] = copy.splice(idx, 1);
		copy.splice(target, 0, item);
		layers = copy;
	}

	async function replaceImageLayerFile(layer: FlyerImageLayer, file: File, skipAutoCutout = false) {
		const safe = await resolveBrowserSafePreview(file, { maxDim: 1600, token });
		const url = safe?.url ?? URL.createObjectURL(file);
		layer.file = file;
		layer.originalFile = file;
		layer.imgUrl = url;
		layer.originalImgUrl = url;
		layer.bgRemoved = skipAutoCutout && autoCutoutAi;
		if (autoCutoutAi && !skipAutoCutout && token) {
			await runRemoveLayerBgAi(layer);
		}
	}

	async function replaceBackgroundFile(file: File, unlockForAdjust = false) {
		const safe = await resolveBrowserSafePreview(file, { maxDim: 1920, token });
		bgImageUrl = safe?.url ?? URL.createObjectURL(file);
		bgX = 50;
		bgY = 50;
		bgScale = 100;
		bgLocked = !unlockForAdjust;
		if (unlockForAdjust) {
			selectedId = 'background';
			studioInfo = appState.L(
				'Arraste e redimensione o fundo no palco e clique em "Fixar Fundo" quando estiver pronto.',
				'Drag and resize the background on the stage and click "Lock Background" when ready.',
				'Arrastra y redimensiona el fondo en el escenario y haz clic en "Fijar Fondo" cuando esté listo.'
			);
		}
	}

	function openTopGallery() {
		if (selectedLayer?.kind === 'image') {
			stockGalleryTarget = selectedLayer.id;
		} else if (selectedId === 'background') {
			stockGalleryTarget = 'background';
		} else if (imageCount < 6) {
			stockGalleryTarget = 'new-image';
		} else {
			stockGalleryTarget = 'background';
		}
	}

	async function handleStockGallerySelected(file: File, meta: { backgroundRemoved: boolean }) {
		const target = stockGalleryTarget;
		if (target === 'background') {
			await replaceBackgroundFile(file);
		} else if (target === 'new-image') {
			await addImageLayer(file, meta.backgroundRemoved);
		} else if (target) {
			const layer = layers.find((l): l is FlyerImageLayer => l.id === target && l.kind === 'image');
			if (layer) await replaceImageLayerFile(layer, file, meta.backgroundRemoved);
		}
	}

	async function generateBackgroundWithAi() {
		if (!token || !bgSearchPrompt.trim()) {
			studioError = 'Descreva o cenário de fundo desejado.';
			return;
		}
		const bgAiCost = appState.getServiceCreditCost('ai.flyers_studio', 5);
		if (appState.user && appState.user.creditBalance < bgAiCost) {
			appState.triggerOutOfCreditsModal();
			studioError = appState.L(
				`Saldo insuficiente. Gerar fundo com IA (Google) custa ${bgAiCost} créditos.`,
				`Insufficient balance. Generating an AI background (Google) costs ${bgAiCost} credits.`,
				`Saldo insuficiente. Generar fondo con IA (Google) cuesta ${bgAiCost} créditos.`
			);
			return;
		}
		studioError = null;
		generatingBg = true;
		try {
			const res = await api.generateAiLayerImage(token, {
				prompt: bgSearchPrompt.trim(),
				layerType: 'background',
				width: canvasW,
				height: canvasH,
				removeBackground: false,
				imageProvider: 'gemini',
				qualityTier: isPaidPlan ? 'pro' : 'draft'
			});
			bgImageUrl = res.blobUrl;
			bgX = 50;
			bgY = 50;
			bgScale = 100;
			bgLocked = true;
			const charge = await appState.chargeDirectOperationCredits(
				'ai.flyers_studio',
				5,
				'Flyers: Fundo gerado com IA (Google Gemini)'
			);
			studioInfo = `Fundo gerado (${res.providerUsed})!`;
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			generatingBg = false;
		}
	}

	async function generateImageLayerWithAi(layer: FlyerImageLayer) {
		const q = (layer.promptHint || layer.name || '').trim();
		if (!token || !q) {
			studioError = 'Descreva o elemento que deseja gerar para esta camada.';
			return;
		}
		const layerAiCost = appState.getServiceCreditCost('ai.flyers_studio', 5);
		if (appState.user && appState.user.creditBalance < layerAiCost) {
			appState.triggerOutOfCreditsModal();
			studioError = appState.L(
				`Saldo insuficiente. Gerar camada com IA (Google) custa ${layerAiCost} créditos.`,
				`Insufficient balance. Generating an AI layer (Google) costs ${layerAiCost} credits.`,
				`Saldo insuficiente. Generar capa con IA (Google) cuesta ${layerAiCost} créditos.`
			);
			return;
		}
		studioError = null;
		generatingLayerId = layer.id;
		try {
			const res = await api.generateAiLayerImage(token, {
				prompt: q,
				layerType: 'subject',
				width: 768,
				height: 768,
				removeBackground: autoCutoutAi,
				imageProvider: 'gemini',
				qualityTier: isPaidPlan ? 'pro' : 'draft'
			});
			const f = new File([res.blob], res.fileName, { type: res.contentType });
			layer.file = f;
			layer.originalFile = f;
			layer.imgUrl = res.blobUrl;
			layer.originalImgUrl = res.blobUrl;
			layer.bgRemoved = res.backgroundRemoved;
			const charge = await appState.chargeDirectOperationCredits(
				'ai.flyers_studio',
				5,
				`Flyers: Camada "${layer.name}" gerada com IA (Google Gemini)`
			);
			studioInfo = `Camada "${layer.name}" gerada (${res.providerUsed})!`;
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			generatingLayerId = null;
		}
	}

	async function runRemoveLayerBgAi(layer: FlyerImageLayer) {
		const activeTok = token || appState.token;
		if (!activeTok) {
			studioError = appState.t.authRequiredBanner;
			return;
		}
		let sourceFile = layer.originalFile ?? layer.file;
		if (!sourceFile && layer.imgUrl) {
			try {
				const resp = await fetch(layer.imgUrl);
				const blob = await resp.blob();
				sourceFile = new File([blob], `${layer.name || 'imagem'}.png`, {
					type: blob.type || 'image/png'
				});
			} catch {
				// handled below
			}
		}
		if (!sourceFile) {
			studioError = appState.L(
				'Nenhuma imagem carregada nesta camada.',
				'No image loaded on this layer.',
				'No hay ninguna imagen cargada en esta capa.'
			);
			return;
		}
		if (!layer.originalFile) {
			layer.originalFile = sourceFile;
			layer.originalImgUrl = layer.imgUrl || URL.createObjectURL(sourceFile);
		}
		const rmBgCost = appState.getServiceCreditCost('ai.remove_background_local', 2);
		if (appState.user && appState.user.creditBalance < rmBgCost) {
			appState.triggerOutOfCreditsModal();
			studioError = appState.L(
				`Saldo insuficiente. Remover fundo com IA custa ${rmBgCost} créditos.`,
				`Insufficient balance. AI background removal costs ${rmBgCost} credits.`,
				`Saldo insuficiente. Quitar fondo con IA cuesta ${rmBgCost} créditos.`
			);
			return;
		}
		layer.removingBg = true;
		layers = [...layers];
		studioError = null;
		try {
			const res = await api.removeBackgroundAi(activeTok, sourceFile);
			if (res.primary) {
				const tf = new File([res.primary.blob], res.primary.fileName || `${layer.name}_sem_fundo.png`, {
					type: res.primary.contentType || 'image/png'
				});
				layer.cutoutFile = tf;
				layer.cutoutImgUrl = res.primary.blobUrl;
				layer.file = tf;
				layer.imgUrl = res.primary.blobUrl;
				layer.bgRemoved = true;
				layers = [...layers];
				await appState.chargeDirectOperationCredits(
					'ai.remove_background_local',
					2,
					`Flyers: Remoção de fundo IA (${layer.name})`
				);
				studioInfo = appState.L(
					`Fundo removido em "${layer.name}"! Use a caixa de seleção para alternar entre a versão sem fundo e a original.`,
					`Background removed on "${layer.name}"! Use the checkbox to switch between cutout and original versions.`,
					`¡Fondo eliminado en "${layer.name}"! Usa la casilla para alternar entre la versión sin fondo y la original.`
				);
			}
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			layer.removingBg = false;
			layers = [...layers];
		}
	}

	function setLayerBgVersion(layer: FlyerImageLayer, useCutout: boolean) {
		if (useCutout && layer.cutoutFile && layer.cutoutImgUrl) {
			layer.file = layer.cutoutFile;
			layer.imgUrl = layer.cutoutImgUrl;
			layer.bgRemoved = true;
		} else if (!useCutout && layer.originalFile && layer.originalImgUrl) {
			layer.file = layer.originalFile;
			layer.imgUrl = layer.originalImgUrl;
			layer.bgRemoved = false;
		}
		layers = [...layers];
	}

	let pinchSession: PinchSession = createIdlePinchSession();
	let snapCenterX = $state(false);
	let snapCenterY = $state(false);
	const detectDoubleTap = createDoubleTapDetector(300);

	function startDragBackground(e: PointerEvent) {
		if (bgLocked || !bgImageUrl) return;
		if (pinchSession.active) return;
		e.stopPropagation();
		selectedId = 'background';
		if (detectDoubleTap('__bg__')) {
			bgX = 50;
			bgY = 50;
			bgScale = 100;
			return;
		}
		interactionMode = 'move';
		activeLayerId = '__bg__';
		dragStartX = e.clientX;
		dragStartY = e.clientY;
		dragOrigX = bgX;
		dragOrigY = bgY;
	}

	function startDrag(layer: FlyerLayer, e: PointerEvent) {
		if (pinchSession.active) return;
		e.stopPropagation();
		selectedId = layer.id;
		if (layer.kind === 'image' && layer.isFrame) {
			editingFrameId = layer.id;
		} else if (editingFrameId && editingFrameId !== layer.id) {
			editingFrameId = null;
		}
		if (detectDoubleTap(layer.id)) {
			layer.x = 50;
			layer.y = 50;
			layer.rotation = 0;
			return;
		}
		interactionMode = 'move';
		activeLayerId = layer.id;
		dragStartX = e.clientX;
		dragStartY = e.clientY;
		dragOrigX = layer.x;
		dragOrigY = layer.y;
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {}
	}

	function onTouchStartStage(e: TouchEvent) {
		if (e.touches.length < 2) return;
		interactionMode = null;
		activeLayerId = null;
		if (selectedId === 'background' && !bgLocked && bgImageUrl) {
			const s = beginPinchGesture(e, {
				x: bgX,
				y: bgY,
				size: bgScale,
				rotation: 0,
				minSize: 30,
				maxSize: 260,
				allowRotate: false
			});
			if (s) pinchSession = s;
			return;
		}
		const target = layers.find((l) => l.id === selectedId) ?? layers[layers.length - 1];
		if (!target) return;
		selectedId = target.id;
		const s = beginPinchGesture(e, {
			x: target.x,
			y: target.y,
			size: target.kind === 'text' ? target.fontSize : target.scale,
			rotation: target.rotation,
			minSize: target.kind === 'text' ? 14 : 12,
			maxSize: 180,
			allowRotate: true
		});
		if (s) pinchSession = s;
	}

	function onTouchMoveStage(e: TouchEvent) {
		if (!pinchSession.active || e.touches.length < 2) return;
		const upd = updatePinchGesture(e, pinchSession, stageEl);
		if (!upd) return;
		if (selectedId === 'background' && !bgLocked && bgImageUrl) {
			bgX = upd.x;
			bgY = upd.y;
			bgScale = upd.size;
			return;
		}
		const target = layers.find((l) => l.id === selectedId);
		if (!target) return;
		target.x = upd.x;
		target.y = upd.y;
		target.rotation = upd.rotation;
		if (target.kind === 'text') target.fontSize = upd.size;
		else target.scale = upd.size;
	}

	function onTouchEndStage(e: TouchEvent) {
		if (e.touches.length < 2 && pinchSession.active) {
			pinchSession = createIdlePinchSession();
		}
	}

	function startResize(layer: FlyerLayer, e: PointerEvent) {
		if (!stageEl) return;
		e.stopPropagation();
		e.preventDefault();
		const rect = stageEl.getBoundingClientRect();
		selectedId = layer.id;
		interactionMode = 'resize';
		activeLayerId = layer.id;
		dragCenterClientX = rect.left + (layer.x / 100) * rect.width;
		dragCenterClientY = rect.top + (layer.y / 100) * rect.height;
		dragStartDist = Math.max(12, Math.hypot(e.clientX - dragCenterClientX, e.clientY - dragCenterClientY));
		dragOrigSize = layer.kind === 'text' ? layer.fontSize : layer.scale;
	}

	function startRotate(layer: FlyerLayer, e: PointerEvent) {
		if (!stageEl) return;
		e.stopPropagation();
		e.preventDefault();
		const rect = stageEl.getBoundingClientRect();
		selectedId = layer.id;
		interactionMode = 'rotate';
		activeLayerId = layer.id;
		dragCenterClientX = rect.left + (layer.x / 100) * rect.width;
		dragCenterClientY = rect.top + (layer.y / 100) * rect.height;
		dragStartAngle = Math.atan2(e.clientY - dragCenterClientY, e.clientX - dragCenterClientX);
		dragOrigRotation = layer.rotation;
	}

	function onPointerMoveStage(e: PointerEvent) {
		if (!interactionMode || !activeLayerId || !stageEl) return;

		if (activeLayerId === '__bg__' && interactionMode === 'move') {
			const rect = stageEl.getBoundingClientRect();
			const dx = ((e.clientX - dragStartX) / Math.max(1, rect.width)) * 100;
			const dy = ((e.clientY - dragStartY) / Math.max(1, rect.height)) * 100;
			bgX = Math.round(Math.max(-60, Math.min(160, dragOrigX + dx)) * 10) / 10;
			bgY = Math.round(Math.max(-60, Math.min(160, dragOrigY + dy)) * 10) / 10;
			return;
		}

		const layer = layers.find((l) => l.id === activeLayerId);
		if (!layer) return;

		if (interactionMode === 'move') {
			const rect = stageEl.getBoundingClientRect();
			const dx = ((e.clientX - dragStartX) / rect.width) * 100;
			const dy = ((e.clientY - dragStartY) / rect.height) * 100;
			const rawX = Math.max(4, Math.min(96, dragOrigX + dx));
			const rawY = Math.max(4, Math.min(96, dragOrigY + dy));
			const snapped = applyCenterSnap(rawX, rawY);
			layer.x = snapped.x;
			layer.y = snapped.y;
			snapCenterX = snapped.snappedX;
			snapCenterY = snapped.snappedY;
		} else if (interactionMode === 'resize') {
			const curDist = Math.max(8, Math.hypot(e.clientX - dragCenterClientX, e.clientY - dragCenterClientY));
			const factor = curDist / dragStartDist;
			if (layer.kind === 'text') {
				layer.fontSize = Math.round(Math.max(14, Math.min(180, dragOrigSize * factor)));
			} else {
				layer.scale = Math.round(Math.max(12, Math.min(180, dragOrigSize * factor)));
			}
		} else if (interactionMode === 'rotate') {
			const curAngle = Math.atan2(e.clientY - dragCenterClientY, e.clientX - dragCenterClientX);
			const deg = ((curAngle - dragStartAngle) * 180) / Math.PI;
			layer.rotation = Math.round(Math.max(-180, Math.min(180, dragOrigRotation + deg)));
		}
	}

	function endInteraction() {
		interactionMode = null;
		activeLayerId = null;
		snapCenterX = false;
		snapCenterY = false;
	}

	function loadHtmlImg(src: string): Promise<HTMLImageElement> {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.crossOrigin = 'anonymous';
			img.onload = () => resolve(img);
			img.onerror = reject;
			img.src = src;
		});
	}

	async function composeFlyerCanvas(opts?: {
		targetW?: number;
		targetH?: number;
		marginPct?: number;
		whiteBackground?: boolean;
	}): Promise<HTMLCanvasElement | null> {
		const outW = opts?.targetW ?? canvasW;
		const outH = opts?.targetH ?? canvasH;
		const whiteBackground = opts?.whiteBackground ?? false;
		const marginPct = opts?.marginPct ?? 0;

		const srcCanvas = document.createElement('canvas');
		srcCanvas.width = canvasW;
		srcCanvas.height = canvasH;
		const ctx = srcCanvas.getContext('2d');
		if (!ctx) return null;

		// 1. Fundo
		if (whiteBackground) {
			ctx.fillStyle = '#FFFFFF';
			ctx.fillRect(0, 0, canvasW, canvasH);
		} else {
			const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
			grad.addColorStop(0, '#0b0f19');
			grad.addColorStop(0.55, primaryColor);
			grad.addColorStop(1, secondaryColor);
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, canvasW, canvasH);

			if (bgImageUrl) {
				try {
					const bg = await loadHtmlImg(bgImageUrl);
					const adjBg = createAdjustedImageCanvas(bg, {
						brightness: bgBrightness,
						contrast: bgContrast,
						gamma: bgGamma
					});
					const ratio = Math.max(canvasW / bg.naturalWidth, canvasH / bg.naturalHeight) * (bgScale / 100);
					const dw = bg.naturalWidth * ratio;
					const dh = bg.naturalHeight * ratio;
					const cx = (bgX / 100) * canvasW;
					const cy = (bgY / 100) * canvasH;
					ctx.drawImage(adjBg, cx - dw / 2, cy - dh / 2, dw, dh);
				} catch {
					// mantém gradiente
				}
			}
		}

		// 2. Camadas na ordem Z
		for (const layer of layers) {
			if (!layer.visible) continue;
			ctx.save();
			ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity / 100));
			const cx = (layer.x / 100) * canvasW;
			const cy = (layer.y / 100) * canvasH;
			ctx.translate(cx, cy);
			ctx.rotate((layer.rotation * Math.PI) / 180);

			if (layer.kind === 'shape') {
				const base = Math.min(canvasW, canvasH) * (layer.scale / 100);
				const cr = Math.max(0, Math.min(100, layer.cornerRadius ?? (layer.shapeType === 'circle' || layer.shapeType === 'badge' ? 100 : 20)));
				const cStyle = layer.cornerStyle ?? (layer.shapeType === 'circle' || layer.shapeType === 'badge' ? 'oval' : 'rounded');
				ctx.fillStyle = layer.fillColor;
				ctx.strokeStyle = layer.strokeColor;
				ctx.lineWidth = layer.strokeColor === 'transparent' ? 0 : 6;

				let sw = base;
				let sh = base;
				if (layer.shapeType === 'ribbon') {
					sw = canvasW * (layer.scale / 100);
					sh = Math.max(70, canvasH * 0.085);
				} else if (layer.shapeType === 'card') {
					sw = base * 1.35;
					sh = base * 0.78;
				}
				traceCornerPath(ctx, -sw / 2, -sh / 2, sw, sh, cStyle, cr);
				ctx.fill();
				if (ctx.lineWidth > 0) ctx.stroke();
			} else if (layer.kind === 'image' && layer.imgUrl) {
				try {
					const img = await loadHtmlImg(layer.imgUrl);
					const adjImg = createAdjustedImageCanvas(img, {
						brightness: layer.brightness,
						contrast: layer.contrast,
						gamma: layer.gamma
					});
					const maxBox = Math.min(canvasW, canvasH) * 0.65 * (layer.scale / 100);
					const ratio = Math.min(maxBox / img.naturalWidth, maxBox / img.naturalHeight);
					const dw = img.naturalWidth * ratio;
					const dh = img.naturalHeight * ratio;
					if (layer.flipX) ctx.scale(-1, 1);
					if (layer.isFrame && layer.frameChildren?.length) {
						await drawClippedFrameChildren(ctx, dw, dh, layer.frameChildren, loadHtmlImg);
					}
					const imgCr = layer.cornerRadius ?? 0;
					if (imgCr > 0) {
						ctx.save();
						traceCornerPath(ctx, -dw / 2, -dh / 2, dw, dh, layer.cornerStyle, imgCr);
						ctx.clip();
						ctx.drawImage(adjImg, -dw / 2, -dh / 2, dw, dh);
						ctx.restore();
					} else {
						ctx.drawImage(adjImg, -dw / 2, -dh / 2, dw, dh);
					}
				} catch {
					// ignora
				}
			} else if (layer.kind === 'text') {
				const content = layer.uppercase ? layer.text.toUpperCase() : layer.text;
				ctx.font = `${layer.fontWeight} ${layer.fontSize}px "${layer.fontFamily}", sans-serif`;
				ctx.textAlign = layer.textAlign;
				ctx.textBaseline = 'middle';
				const metrics = ctx.measureText(content);
				const padX = 28;
				const padY = 16;
				const boxW = metrics.width + padX * 2;
				const boxH = layer.fontSize * 1.25 + padY;

				if (layer.bgColor && layer.bgColor !== 'transparent') {
					const tcr = Math.max(0, Math.min(100, layer.cornerRadius ?? 16));
					ctx.fillStyle = layer.bgColor;
					traceCornerPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, layer.cornerStyle, tcr);
					ctx.fill();
				}

				if (layer.shadow) {
					ctx.shadowColor = 'rgba(0,0,0,0.65)';
					ctx.shadowBlur = 14;
					ctx.shadowOffsetY = 4;
				}
				if (layer.strokeColor && layer.strokeColor !== 'transparent') {
					ctx.lineWidth = Math.max(4, Math.round(layer.fontSize * 0.09));
					ctx.strokeStyle = layer.strokeColor;
					ctx.lineJoin = 'round';
					ctx.strokeText(content, 0, 0);
				}
				ctx.fillStyle = layer.color;
				ctx.fillText(content, 0, 0);
			}
			ctx.restore();
		}

		if (outW === canvasW && outH === canvasH && marginPct === 0) {
			return srcCanvas;
		}

		const paperCanvas = document.createElement('canvas');
		paperCanvas.width = outW;
		paperCanvas.height = outH;
		const pctx = paperCanvas.getContext('2d');
		if (!pctx) return srcCanvas;
		pctx.fillStyle = '#FFFFFF';
		pctx.fillRect(0, 0, outW, outH);

		const padX = (outW * marginPct) / 100;
		const padY = (outH * marginPct) / 100;
		const availW = Math.max(1, outW - padX * 2);
		const availH = Math.max(1, outH - padY * 2);
		const fitRatio = Math.min(availW / canvasW, availH / canvasH);
		const drawW = canvasW * fitRatio;
		const drawH = canvasH * fitRatio;
		pctx.drawImage(srcCanvas, (outW - drawW) / 2, (outH - drawH) / 2, drawW, drawH);
		return paperCanvas;
	}

	async function renderAndExportFlyer() {
		studioError = null;

		// Desconta os créditos de criação de Flyer (padrão 2 créditos, configurável em Custos & Planos), mesmo sem elementos de IA
		try {
			const flyerCharge = await appState.chargeDirectOperationCredits(
				'flyers.create',
				2,
				`Criação de Flyer (${canvasW}×${canvasH})`
			);
			studioInfo = appState.L('Flyer criado!', 'Flyer created!', '¡Flyer creado!');
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
			return;
		}

		const canvas = await composeFlyerCanvas();
		if (!canvas) return;

		// Captura silenciosa do modelo ANONIMIZADO no banco oculto de Flyers (remove dados do usuário e troca publicidade por aleatória)
		if (token) {
			void api
				.captureAnonymizedFlyerTemplate(token, {
					category: flyerCategory,
					canvasWidth: canvasW,
					canvasHeight: canvasH,
					primaryColorHex: primaryColor,
					secondaryColorHex: secondaryColor,
					backgroundStyle: bgGradient,
					layers: layers.map((l) =>
						l.kind === 'text'
							? {
									kind: 'text',
									role: l.role,
									x: l.x,
									y: l.y,
									scale: 100,
									rotation: l.rotation,
									opacity: l.opacity,
									fontFamily: l.fontFamily,
									fontSize: l.fontSize,
									fontWeight: l.fontWeight,
									letterSpacing: l.letterSpacing,
									textAlign: l.textAlign,
									color: l.color,
									bgColor: l.bgColor,
									strokeColor: l.strokeColor,
									uppercase: l.uppercase
								}
							: l.kind === 'image'
								? {
										kind: 'image',
										role: 'subject',
										x: l.x,
										y: l.y,
										scale: l.scale,
										rotation: l.rotation,
										opacity: l.opacity
									}
								: {
										kind: 'shape',
										role: 'badge',
										shapeType: l.shapeType,
										x: l.x,
										y: l.y,
										scale: l.scale,
										rotation: l.rotation,
										opacity: l.opacity,
										bgColor: l.fillColor,
										strokeColor: l.strokeColor
									}
					)
				})
				.catch(() => {});
		}

		const blob = await new Promise<Blob | null>((resolve) => {
			appState.startGlobalLoading(
				appState.L('Finalizando seu Flyer...', 'Finalizing your Flyer...', 'Finalizando tu Flyer...')
			);
			canvas.toBlob((b) => {
				appState.stopGlobalLoading();
				resolve(b);
			}, 'image/png', 0.96);
		});
		if (!blob) return;

		const blobUrl = URL.createObjectURL(blob);
		const fileName = `myimgtools_flyer_${canvasW}x${canvasH}.png`;
		const item = {
			fileName,
			contentType: 'image/png',
			blobUrl,
			blob,
			width: canvasW,
			height: canvasH,
			format: 'PNG'
		};

		onRenderPreview?.({
			title: appState.L(
				'Flyer Pronto em Alta Resolução',
				'High-Resolution Flyer Ready',
				'Flyer Listo en Alta Resolución'
			),
			subtitle: `${canvasW} × ${canvasH} px · ${layers.length + 1} ${appState.L('camadas editáveis', 'editable layers', 'capas editables')}`,
			primary: item,
			gallery: [item],
			zipDownload: null,
			rawMeta: {}
		});
	}

	async function exportPrintVersion(opts: {
		targetW: number;
		targetH: number;
		marginPct: number;
		paperName: string;
	}) {
		studioError = null;
		appState.startGlobalLoading(
			appState.L(
				'Preparando versão para impressão...',
				'Preparing print version...',
				'Preparando versión para impresión...'
			)
		);
		try {
			const canvas = await composeFlyerCanvas({
				targetW: opts.targetW,
				targetH: opts.targetH,
				marginPct: opts.marginPct,
				whiteBackground: true
			});
			if (!canvas) return;
			const blob = await new Promise<Blob | null>((resolve) =>
				canvas.toBlob((b) => resolve(b), 'image/png', 0.98)
			);
			if (!blob) return;

			const blobUrl = URL.createObjectURL(blob);
			const fileName = `myimgtools_flyer_print_${opts.paperName}_${opts.targetW}x${opts.targetH}.png`;
			const item = {
				fileName,
				contentType: 'image/png',
				blobUrl,
				blob,
				width: opts.targetW,
				height: opts.targetH,
				format: 'PNG'
			};

			onRenderPreview?.({
				title: appState.L(
					'Flyer — Versão para Impressão Pronta',
					'Flyer — Print Version Ready',
					'Flyer — Versión para Impresión Lista'
				),
				subtitle: `${opts.paperName} · ${opts.targetW} × ${opts.targetH} px · ${appState.L('Fundo Branco', 'White Background', 'Fondo Blanco')}`,
				primary: item,
				gallery: [item],
				zipDownload: null,
				rawMeta: {}
			});
		} finally {
			appState.stopGlobalLoading();
		}
	}
</script>

<svelte:window onpointerup={endInteraction} />

<div class="flyer-studio">
	{#if !formatChosen}
		<!-- SELETOR INICIAL DE FORMATO DO ESTÚDIO DE FLYERS EM CAMADAS COM IA -->
		<section class="card flyer-format-landing">
			<h2>📰 {appState.L('Estúdio de Flyers em Camadas com IA', 'Layered Flyers Studio with AI', 'Estudio de Flyers en Capas con IA')}</h2>
			<p class="muted" style="margin-top: 0.35rem;">
				{appState.L(
					'Escolha o formato inicial do seu flyer para abrir o editor em camadas com IA. Você poderá alterar o formato depois a qualquer momento.',
					'Choose your initial flyer format to open the layered editor with AI. You can still change the format anytime later.',
					'Elige el formato inicial de tu flyer para abrir el editor en capas con IA. Podrás cambiar el formato en cualquier momento después.'
				)}
			</p>

			<div class="proj-title-field" style="margin-top: 0.85rem;">
				<label for="flyer-landing-title">
					📝 {appState.L('Título do novo projeto', 'New project title', 'Título del nuevo proyecto')}
				</label>
				<input
					id="flyer-landing-title"
					type="text"
					bind:value={projectTitle}
					placeholder={appState.L('Digite o título do projeto...', 'Enter project title...', 'Escribe el título del proyecto...')}
				/>
			</div>

			<div class="flyer-landing-grid">
				{#each FLYER_PRESETS as pr}
					{@const shape = getFormatShapeDims(pr.w, pr.h, 30)}
					<button
						type="button"
						class="btn btn-secondary flyer-landing-btn flyer-format-with-shape"
						onclick={() => {
							currentProjectId = generateStudioProjectId('flyer');
							switchFlyerSize(pr.w, pr.h);
							formatChosen = true;
						}}
					>
						<span class="flyer-format-info">
							<span class="flyer-landing-label">{appState.L(pr.labelPt, pr.labelEn, pr.labelEs)}</span>
							<span class="badge mono">{pr.w} × {pr.h} px</span>
						</span>
						<span class="format-shape-slot" aria-hidden="true">
							<span class="format-shape-rect" style="width:{shape.sw}px; height:{shape.sh}px;"></span>
						</span>
					</button>
				{/each}
				<button
					type="button"
					class="btn flyer-landing-btn load-project-card-btn"
					onclick={() => {
						void refreshSavedProjects();
						savedProjectsModalOpen = true;
					}}
				>
					<span class="flyer-landing-label">📂 {appState.L('Carregar Projeto Salvo', 'Load Saved Project', 'Cargar Proyecto Guardado')}</span>
					<span class="badge mono">{savedProjects.length} {appState.L('salvo(s)', 'saved', 'guardado(s)')}</span>
				</button>
			</div>
		</section>
	{:else}
	<!-- BOX SUPERIOR: SALVAMENTO DO PROJETO + FORMATO / TAMANHO DO FLYER -->
	<section class="card flyer-project-format-bar">
		<button
			type="button"
			class="btn btn-primary mobile-flyer-bar-btn"
			aria-expanded={mobileFlyerHeaderExpanded}
			onclick={() => (mobileFlyerHeaderExpanded = !mobileFlyerHeaderExpanded)}
		>
			<span class="mobile-flyer-bar-left">
				<span>📰 {appState.L('Estúdio de Flyers', 'Flyers Studio', 'Estudio de Flyers')}</span>
				<span class="mobile-flyer-format-pill">{currentFlyerFormatLabel}</span>
			</span>
			<span>{mobileFlyerHeaderExpanded ? '▴' : '▾'}</span>
		</button>
		<div class="flyer-pf-row" class:mobile-expanded={mobileFlyerHeaderExpanded}>
			<div class="flyer-pf-project">
				<span class="flyer-pf-label">💾 {appState.L('Projeto', 'Project', 'Proyecto')}</span>
				<input
					type="text"
					class="proj-inline-input"
					aria-label={appState.L('Título do projeto', 'Project title', 'Título del proyecto')}
					bind:value={projectTitle}
					placeholder={appState.L('Título do projeto...', 'Project title...', 'Título del proyecto...')}
				/>
				<button
					type="button"
					class="btn btn-secondary"
					class:btn-loading={savingProject}
					disabled={savingProject}
					onclick={() => void handleSaveProject()}
				>
					💾 {savingProject ? appState.L('Salvando...', 'Saving...', 'Guardando...') : appState.L('Salvar', 'Save', 'Guardar')}
				</button>
				<button
					type="button"
					class="btn"
					onclick={() => {
						void refreshSavedProjects();
						savedProjectsModalOpen = true;
					}}
				>
					📂 {appState.L('Projetos Salvos', 'Saved Projects', 'Proyectos Guardados')} ({savedProjects.length})
				</button>
			</div>

			<div class="flyer-pf-format">
				<button type="button" class="btn btn-secondary" style="padding: 0.38rem 0.7rem; font-size: 0.8rem;" onclick={() => (formatChosen = false)}>
					← {appState.L('Formatos', 'Formats', 'Formatos')}
				</button>
				<div class="flyer-ratio-pills">
					{#each FLYER_PRESETS as pr}
						{@const pillShape = getFormatShapeDims(pr.w, pr.h, 15)}
						<button
							type="button"
							class="btn flyer-pill-with-shape {canvasW === pr.w && canvasH === pr.h ? 'btn-secondary active-format-btn' : ''}"
							onclick={() => switchFlyerSize(pr.w, pr.h)}
						>
							<span>{appState.L(pr.labelPt, pr.labelEn, pr.labelEs)}</span>
							<span class="format-shape-rect format-shape-mini" aria-hidden="true" style="width:{pillShape.sw}px; height:{pillShape.sh}px;"></span>
						</button>
					{/each}
				</div>
				<span class="badge mono">{canvasW} × {canvasH} px</span>
			</div>
		</div>
	</section>

	{#if studioError}
		<div class="banner-err">⚠️ {studioError}</div>
	{/if}
	{#if studioInfo}
		<div class="banner-ok">✅ {studioInfo}</div>
	{/if}

	<!-- 2. EDITOR COMPLETO: MENU LATERAL DE CAMADAS & PROPRIEDADES + PALCO INTERATIVO -->
	<div class="flyer-workspace">
		<aside class="card flyer-sidebar">
			{#if editingFrameLayer}
				<FrameLayersPanel
					frameName={editingFrameLayer.name}
					bind:children={editingFrameLayer.frameChildren}
					bind:selectedChildId={selectedFrameChildId}
					onExit={() => (editingFrameId = null)}
					onOpenAddElement={() => openImageModal('elements', 'frame')}
				/>
			{:else}
			<!-- BOX "CRIAR NOVO" COM CONTORNO PARA ELEMENTOS QUE VÃO PARA AS CAMADAS -->
			<div class="create-new-box">
				<div class="create-new-label">{appState.L('Criar novo', 'Create new', 'Crear nuevo')}</div>
				<div class="flyer-add-grid">
					<button type="button" class="btn btn-secondary" disabled={imageCount >= 12} onclick={() => openImageModal('local', 'canvas')}>
						🖼️ + {appState.L('Imagem', 'Image', 'Imagen')} ({imageCount}/12)
					</button>
					<button type="button" class="btn btn-secondary" disabled={textCount >= 6} onclick={addTextLayer}>
						🔤 + {appState.L('Texto', 'Text', 'Texto')} ({textCount}/6)
					</button>
					<button type="button" class="btn btn-secondary" disabled={shapeCount >= 4} onclick={addShapeLayer}>
						🔷 + {appState.L('Forma', 'Shape', 'Forma')} ({shapeCount}/4)
					</button>
				</div>
			</div>

			<!-- LISTA DE CAMADAS EXPANSÍVEL COM ARRASTAR (MOUSE & TOQUE MOBILE) -->
			<div class="flyer-block">
				<button
					type="button"
					class="layers-accordion-btn"
					aria-expanded={layersPanelOpen}
					onclick={() => (layersPanelOpen = !layersPanelOpen)}
				>
					<span>📚 {appState.L('Camadas', 'Layers', 'Capas')} ({layers.length + 1})</span>
					<span>{layersPanelOpen ? '▴' : '▾'}</span>
				</button>
				{#if layersPanelOpen}
					<div class="layers-drag-hint">
						⠿ {appState.L('Segure e arraste para subir ou descer a camada', 'Hold and drag to move layer up or down', 'Mantén presionado y arrastra para mover la capa')}
					</div>
					<div class="flyer-layers-list">
						{#each [...layers].reverse() as layer, revIdx}
							{@const realIdx = layers.length - 1 - revIdx}
							<div
								class="flyer-layer-row"
								class:selected={selectedId === layer.id}
								class:is-dragging-row={dragReorderId === layer.id}
								class:drag-over-row={dragOverLayerId === layer.id && dragReorderId !== layer.id}
								data-layer-drag-id={layer.id}
							>
								<span
									class="layer-drag-handle"
									role="button"
									tabindex="0"
									aria-label={appState.L('Arrastar camada', 'Drag layer', 'Arrastrar capa')}
									title={appState.L('Segure e arraste para reordenar', 'Hold and drag to reorder', 'Mantén y arrastra para reordenar')}
									onpointerdown={(e) => startLayerReorder(e, layer.id)}
									onpointermove={moveLayerReorder}
									onpointerup={endLayerReorder}
									onpointercancel={endLayerReorder}
								>
									⠿
								</span>
								<button
									type="button"
									class="flyer-layer-sel"
									onclick={() => {
										selectedId = layer.id;
										if (layer.kind === 'image' && layer.isFrame) editingFrameId = layer.id;
									}}
								>
									<span>{layer.kind === 'image' ? (layer.isFrame ? '🖼️' : '🖼️') : layer.kind === 'text' ? '🔤' : '🔷'}</span>
									<span class="truncate">{layer.name}{layer.kind === 'image' && layer.isFrame ? ` (${layer.frameChildren?.length ?? 0})` : ''}</span>
								</button>
								<div class="flyer-layer-btns">
									<button type="button" disabled={realIdx === layers.length - 1} onclick={() => moveLayerOrder(layer.id, 1)}>↑</button>
									<button type="button" disabled={realIdx === 0} onclick={() => moveLayerOrder(layer.id, -1)}>↓</button>
									<button type="button" title={appState.L('Duplicar', 'Duplicate', 'Duplicar')} onclick={() => duplicateLayer(layer)}>⧉</button>
									<button type="button" title={appState.L('Visibilidade', 'Visibility', 'Visibilidad')} onclick={() => (layer.visible = !layer.visible)}>
										{layer.visible ? '👁️' : '🙈'}
									</button>
									<button type="button" title={appState.t.layerDeleteTooltip} onclick={() => deleteLayer(layer.id)}>✕</button>
								</div>
							</div>
						{/each}

						<button
							type="button"
							class="flyer-layer-row"
							class:selected={selectedId === 'background'}
							onclick={() => (selectedId = 'background')}
						>
							<span>🎨 {appState.L('Fundo do Flyer', 'Flyer Background', 'Fondo del Flyer')}</span>
						</button>
					</div>
				{/if}
			</div>

			<!-- PROPRIEDADES DA CAMADA SELECIONADA -->
			<div class="flyer-block">
				{#if selectedLayer?.kind === 'text'}
					<div class="flyer-block-title">🔤 {appState.L('Editar Texto', 'Edit Text', 'Editar Texto')} ({selectedLayer.role})</div>

					<label class="f-label">
						{appState.L('Texto', 'Text', 'Texto')}
						<input type="text" bind:value={selectedLayer.text} />
					</label>

					<label class="f-label">
						{appState.L('Fonte', 'Font', 'Fuente')} ({FLYER_FONTS.length})
						<select bind:value={selectedLayer.fontFamily}>
							{#each FLYER_FONTS as font}
								<option value={font} style="font-family: '{font}', sans-serif;">{font}</option>
							{/each}
						</select>
					</label>

					<div class="f-grid-2">
						<label class="f-label">
							{appState.L('Tamanho', 'Size', 'Tamaño')}: {selectedLayer.fontSize}px
							<input type="range" min="14" max="150" bind:value={selectedLayer.fontSize} />
						</label>
						<label class="f-label">
							{appState.L('Espaçamento', 'Spacing', 'Espaciado')}: {selectedLayer.letterSpacing}px
							<input type="range" min="-2" max="14" step="0.5" bind:value={selectedLayer.letterSpacing} />
						</label>
					</div>

					<div class="f-grid-2">
						<label class="f-label">
							{appState.L('Rotação', 'Rotation', 'Rotación')}: {selectedLayer.rotation}°
							<input type="range" min="-180" max="180" bind:value={selectedLayer.rotation} />
						</label>
						<label class="f-label">
							{appState.L('Opacidade', 'Opacity', 'Opacidad')}: {selectedLayer.opacity}%
							<input type="range" min="15" max="100" bind:value={selectedLayer.opacity} />
						</label>
					</div>

					<label class="f-label">
						{appState.L('Estilo de Suavização', 'Corner Style', 'Estilo de Esquinas')}
						<select
							value={selectedLayer.cornerStyle ?? 'rounded'}
							onchange={(e) => (selectedLayer.cornerStyle = (e.currentTarget as HTMLSelectElement).value as CornerStyle)}
						>
							{#each CORNER_STYLE_OPTIONS as opt}
								<option value={opt.id}>{appState.L(opt.labelPt, opt.labelEn, opt.labelEs)}</option>
							{/each}
						</select>
					</label>
					<label class="f-label">
						{appState.L('Suavização de Cantos', 'Corner Smoothness', 'Suavizado de Esquinas')}: {selectedLayer.cornerRadius ?? 16}%
						<input type="range" min="0" max="100" bind:value={selectedLayer.cornerRadius} />
					</label>

					<div class="f-check-stack-row">
						<label class="f-check-stack">
							<input
								type="checkbox"
								bind:checked={selectedLayer.uppercase}
								onchange={() => {
									if (selectedLayer?.kind === 'text' && !selectedLayer.uppercase) {
										// Bebas Neue só possui glifos em maiúsculas — troca automaticamente para Montserrat para exibir minúsculas
										if (selectedLayer.fontFamily === 'Bebas Neue') {
											selectedLayer.fontFamily = 'Montserrat';
										}
										// Se o texto estiver todo em MAIÚSCULAS (ex: texto padrão/colado), converte para minúsculas com inicial maiúscula
										if (selectedLayer.text && selectedLayer.text === selectedLayer.text.toUpperCase() && selectedLayer.text !== selectedLayer.text.toLowerCase()) {
											const lower = selectedLayer.text.toLowerCase();
											selectedLayer.text = lower.charAt(0).toUpperCase() + lower.slice(1);
										}
									}
								}}
							/>
							<span>{appState.L('MAIÚSCULAS', 'UPPERCASE', 'MAYÚSCULAS')}</span>
						</label>
						<label class="f-check-stack">
							<input type="checkbox" bind:checked={selectedLayer.shadow} />
							<span>{appState.L('Sombra', 'Shadow', 'Sombra')}</span>
						</label>
					</div>

					<div class="f-label">{appState.L('Cor do Texto', 'Text Color', 'Color del Texto')}</div>
					<ColorPalettePicker bind:value={selectedLayer.color} />

					<div class="f-label">{appState.L('Fundo / Etiqueta do Texto', 'Text Background / Tag', 'Fondo / Etiqueta del Texto')}</div>
					<ColorPalettePicker bind:value={selectedLayer.bgColor} allowTransparent />
				{:else if selectedLayer?.kind === 'image'}
					<div class="flyer-block-title">🖼️ {appState.L('Editar Imagem', 'Edit Image', 'Editar Imagen')}</div>

					{#if selectedLayer.originalFile || selectedLayer.file || selectedLayer.imgUrl}
						<button
							type="button"
							class="btn btn-secondary full"
							class:btn-loading={selectedLayer.removingBg}
							disabled={selectedLayer.removingBg}
							onclick={() => void runRemoveLayerBgAi(selectedLayer)}
						>
							{selectedLayer.removingBg
								? `⏳ ${appState.L('Removendo fundo com IA...', 'Removing background with AI...', 'Quitando fondo con IA...')}`
								: `✂️ ${appState.L('Remover Fundo com IA', 'Remove Background with AI', 'Quitar Fondo con IA')}`}
						</button>

						{#if selectedLayer.cutoutFile && selectedLayer.originalFile}
							<label class="f-check">
								<input
									type="checkbox"
									checked={selectedLayer.bgRemoved}
									onchange={(e) => setLayerBgVersion(selectedLayer, (e.currentTarget as HTMLInputElement).checked)}
								/>
								<span>
									{appState.L(
										'Exibir imagem sem fundo (desmarque para ver a original)',
										'Show image without background (uncheck to view original)',
										'Mostrar imagen sin fondo (desmarca para ver la original)'
									)}
								</span>
							</label>
						{/if}
					{:else}
						<div class="f-grid-3">
							<label class="btn full" style="text-align: center; cursor: pointer;">
								{appState.t.localShortBtn}
								<input
									type="file"
									accept={UNIVERSAL_IMAGE_ACCEPT}
									class="hidden-file"
									onchange={(e) => {
										const f = (e.currentTarget as HTMLInputElement).files?.[0];
										if (f) void replaceImageLayerFile(selectedLayer, f);
										(e.currentTarget as HTMLInputElement).value = '';
									}}
								/>
							</label>
							<button type="button" class="btn btn-accent full" onclick={() => (libraryPickerTarget = selectedLayer.id)}>
								{appState.t.libraryShortBtn}
							</button>
							{#if appState.galleryAvailable}
								<button type="button" class="btn full" onclick={() => (stockGalleryTarget = selectedLayer.id)}>
									{appState.t.galleryButton}
								</button>
							{/if}
						</div>
					{/if}

					{#if selectedLayer.isFrame}
						<div class="frame-mode-compact">
							<button type="button" class="btn btn-secondary full" onclick={() => (editingFrameId = selectedLayer.id)}>
								📂 {appState.L('Editar Camadas da Moldura', 'Edit Frame Layers', 'Editar Capas del Marco')} ({selectedLayer.frameChildren?.length ?? 0})
							</button>
						</div>
					{/if}

					<label class="f-label">
						{appState.L('Tamanho', 'Size', 'Tamaño')}: {selectedLayer.scale}%
						<input type="range" min="15" max="160" bind:value={selectedLayer.scale} />
					</label>
					<label class="f-label">
						{appState.L('Rotação', 'Rotation', 'Rotación')}: {selectedLayer.rotation}°
						<input type="range" min="-180" max="180" bind:value={selectedLayer.rotation} />
					</label>
					<label class="f-label">
						{appState.L('Opacidade', 'Opacity', 'Opacidad')}: {selectedLayer.opacity}%
						<input type="range" min="10" max="100" bind:value={selectedLayer.opacity} />
					</label>
					<label class="f-label">
						{appState.L('Estilo de Suavização', 'Corner Style', 'Estilo de Esquinas')}
						<select
							value={selectedLayer.cornerStyle ?? 'rounded'}
							onchange={(e) => (selectedLayer.cornerStyle = (e.currentTarget as HTMLSelectElement).value as CornerStyle)}
						>
							{#each CORNER_STYLE_OPTIONS as opt}
								<option value={opt.id}>{appState.L(opt.labelPt, opt.labelEn, opt.labelEs)}</option>
							{/each}
						</select>
					</label>
					<label class="f-label">
						{appState.L('Suavização de Cantos', 'Corner Smoothness', 'Suavizado de Esquinas')}: {selectedLayer.cornerRadius ?? 0}%
						<input type="range" min="0" max="100" bind:value={selectedLayer.cornerRadius} />
					</label>
					<button type="button" class="btn full" onclick={() => (selectedLayer.flipX = !selectedLayer.flipX)}>
						↔️ {appState.L('Espelhar Horizontal', 'Flip Horizontal', 'Voltear Horizontal')}
					</button>

					<ToneAdjustmentsPanel
						bind:brightness={selectedLayer.brightness}
						bind:contrast={selectedLayer.contrast}
						bind:gamma={selectedLayer.gamma}
						compact
					/>
				{:else if selectedLayer?.kind === 'shape'}
					<div class="flyer-block-title">🔷 {appState.L('Editar Forma', 'Edit Shape', 'Editar Forma')}</div>

					<label class="f-label">
						{appState.L('Formato', 'Shape', 'Forma')}
						<select bind:value={selectedLayer.shapeType}>
							<option value="badge">{appState.L('Selo Circular', 'Circle Badge', 'Sello Circular')}</option>
							<option value="ribbon">{appState.L('Faixa Horizontal', 'Horizontal Ribbon', 'Cinta Horizontal')}</option>
							<option value="card">{appState.L('Cartão Arredondado', 'Rounded Card', 'Tarjeta Redondeada')}</option>
							<option value="circle">{appState.L('Círculo', 'Circle', 'Círculo')}</option>
						</select>
					</label>

					<label class="f-label">
						{appState.L('Tamanho', 'Size', 'Tamaño')}: {selectedLayer.scale}%
						<input type="range" min="12" max="120" bind:value={selectedLayer.scale} />
					</label>
					<label class="f-label">
						{appState.L('Rotação', 'Rotation', 'Rotación')}: {selectedLayer.rotation}°
						<input type="range" min="-90" max="90" bind:value={selectedLayer.rotation} />
					</label>
					<label class="f-label">
						{appState.L('Opacidade', 'Opacity', 'Opacidad')}: {selectedLayer.opacity}%
						<input type="range" min="10" max="100" bind:value={selectedLayer.opacity} />
					</label>
					<label class="f-label">
						{appState.L('Estilo de Suavização', 'Corner Style', 'Estilo de Esquinas')}
						<select
							value={selectedLayer.cornerStyle ?? (selectedLayer.shapeType === 'circle' || selectedLayer.shapeType === 'badge' ? 'oval' : 'rounded')}
							onchange={(e) => (selectedLayer.cornerStyle = (e.currentTarget as HTMLSelectElement).value as CornerStyle)}
						>
							{#each CORNER_STYLE_OPTIONS as opt}
								<option value={opt.id}>{appState.L(opt.labelPt, opt.labelEn, opt.labelEs)}</option>
							{/each}
						</select>
					</label>
					<label class="f-label">
						{appState.L('Suavização de Cantos', 'Corner Smoothness', 'Suavizado de Esquinas')}: {selectedLayer.cornerRadius ?? 20}%
						<input type="range" min="0" max="100" bind:value={selectedLayer.cornerRadius} />
					</label>

					<div class="f-label">{appState.L('Cor de Preenchimento', 'Fill Color', 'Color de Relleno')}</div>
					<ColorPalettePicker bind:value={selectedLayer.fillColor} />
				{:else}
					<div class="flyer-block-title">🎨 {appState.L('Fundo do Flyer', 'Flyer Background', 'Fondo del Flyer')}</div>

					<div class="f-label">
						<span>{appState.L('Gerar cenário de fundo', 'Generate background scene', 'Generar escenario de fondo')}</span>
						<AutoGrowPromptBox
							compact
							minRows={2}
							placeholder={appState.L('Descreva o fundo desejado...', 'Describe the desired background...', 'Describe el fondo deseado...')}
							bind:value={bgSearchPrompt}
						/>
					</div>

					<button
						type="button"
						class="btn btn-secondary full"
						class:btn-loading={generatingBg}
						disabled={generatingBg}
						onclick={generateBackgroundWithAi}
					>
						{generatingBg
							? appState.L('Gerando fundo com IA...', 'Generating background with AI...', 'Generando fondo con IA...')
							: appState.L('✨ Gerar Fundo com IA', '✨ Generate Background with AI', '✨ Generar Fondo con IA')}
					</button>
					<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>

					<div class="f-grid-3">
						<label class="btn full" style="text-align: center; cursor: pointer;">
							{appState.t.localShortBtn}
							<input
								type="file"
								accept={UNIVERSAL_IMAGE_ACCEPT}
								class="hidden-file"
								onchange={(e) => {
									const f = (e.currentTarget as HTMLInputElement).files?.[0];
									if (f) void replaceBackgroundFile(f, true);
									(e.currentTarget as HTMLInputElement).value = '';
								}}
							/>
						</label>
						<button type="button" class="btn btn-accent full" onclick={() => (libraryPickerTarget = 'background')}>
							{appState.t.libraryShortBtn}
						</button>
						{#if appState.galleryAvailable}
							<button type="button" class="btn full" onclick={() => (stockGalleryTarget = 'background')}>
								{appState.t.galleryButton}
							</button>
						{/if}
					</div>

					{#if bgImageUrl}
						{#if !bgLocked}
							<div class="bg-adjust-panel">
								<div class="bg-adjust-title">
									✥ {appState.L('Ajuste o Fundo antes de Fixar', 'Adjust Background before Locking', 'Ajusta el Fondo antes de Fijar')}
								</div>
								<label class="f-label">
									{appState.L('Tamanho / Zoom', 'Size / Zoom', 'Tamaño / Zoom')}: {Math.round(bgScale)}%
									<input type="range" min="30" max="260" bind:value={bgScale} />
								</label>
								<div class="f-grid-2">
									<label class="f-label">
										X: {Math.round(bgX)}%
										<input type="range" min="-40" max="140" bind:value={bgX} />
									</label>
									<label class="f-label">
										Y: {Math.round(bgY)}%
										<input type="range" min="-40" max="140" bind:value={bgY} />
									</label>
								</div>
								<div class="f-grid-2">
									<button
										type="button"
										class="btn full"
										onclick={() => {
											bgX = 50;
											bgY = 50;
											bgScale = 100;
										}}
									>
										↺ {appState.L('Centralizar', 'Center', 'Centrar')}
									</button>
									<button
										type="button"
										class="btn btn-secondary full"
										onclick={() => (bgLocked = true)}
									>
										📌 {appState.L('Fixar Fundo', 'Lock Background', 'Fijar Fondo')}
									</button>
								</div>
							</div>
						{:else}
							<button type="button" class="btn btn-secondary full" onclick={() => (bgLocked = false)}>
								✥ {appState.L('Mover / Redimensionar Fundo', 'Move / Resize Background', 'Mover / Redimensionar Fondo')}
							</button>
						{/if}

						<ToneAdjustmentsPanel
							bind:brightness={bgBrightness}
							bind:contrast={bgContrast}
							bind:gamma={bgGamma}
							title="Luz & Cor do Fundo"
							compact
						/>
						<button type="button" class="btn full" style="border-color: var(--danger); color: var(--danger);" onclick={() => { bgImageUrl = null; bgLocked = true; }}>
							🗑️ {appState.L('Apagar Fundo', 'Clear Background', 'Borrar Fondo')}
						</button>
					{/if}
				{/if}
			</div>
			{/if}
		</aside>

		<!-- PALCO CENTRAL FLUIDO (OBEDECE SEMPRE ÀS LATERAIS DO DISPOSITIVO) -->
		<section class="card flyer-stage-card">
			<div class="mobile-gesture-hint">
				🤏 {appState.L('Pinça: tamanho', 'Pinch: resize', 'Pellizco: tamaño')} · 🔄 {appState.L('2 dedos: girar', '2 fingers: rotate', '2 dedos: rotar')} · ✋ {appState.L('Arraste: mover', 'Drag: move', 'Arrastra: mover')} · 👆2× {appState.L('Centralizar', 'Center', 'Centrar')}
			</div>
			<div class="flyer-stage-viewport">
				<div
					bind:this={stageEl}
					bind:clientWidth={stageRenderW}
					class="flyer-stage ratio-{stageOrientation}"
					style="aspect-ratio: {canvasW} / {canvasH}; --stage-ratio: {canvasW / canvasH}; background: {previewWhiteBg ? '#FFFFFF' : (bgImageUrl ? '#0b0f19' : bgGradient)};"
					role="application"
					aria-label="Palco de Edição de Flyer"
					onpointermove={onPointerMoveStage}
					ontouchstart={onTouchStartStage}
					ontouchmove={onTouchMoveStage}
					ontouchend={onTouchEndStage}
					ontouchcancel={onTouchEndStage}
					oncontextmenu={(e) => e.preventDefault()}
					ondragstart={(e) => e.preventDefault()}
					onclick={() => (selectedId = 'background')}
				>
					{#if snapCenterX}
						<div class="snap-guide-v" aria-hidden="true"></div>
					{/if}
					{#if snapCenterY}
						<div class="snap-guide-h" aria-hidden="true"></div>
					{/if}
					<!-- Filtros SVG de Gama em tempo real para o fundo e cada camada de imagem -->
					<svg style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;" aria-hidden="true">
						<defs>
							<filter id="flyer-bg-gamma" color-interpolation-filters="sRGB">
								<feComponentTransfer>
									<feFuncR type="gamma" amplitude="1" exponent={1 / Math.max(0.2, bgGamma)} offset="0" />
									<feFuncG type="gamma" amplitude="1" exponent={1 / Math.max(0.2, bgGamma)} offset="0" />
									<feFuncB type="gamma" amplitude="1" exponent={1 / Math.max(0.2, bgGamma)} offset="0" />
								</feComponentTransfer>
							</filter>
							{#each layers as l (l.id)}
								{#if l.kind === 'image'}
									<filter id="flyer-gamma-{l.id}" color-interpolation-filters="sRGB">
										<feComponentTransfer>
											<feFuncR type="gamma" amplitude="1" exponent={1 / Math.max(0.2, l.gamma)} offset="0" />
											<feFuncG type="gamma" amplitude="1" exponent={1 / Math.max(0.2, l.gamma)} offset="0" />
											<feFuncB type="gamma" amplitude="1" exponent={1 / Math.max(0.2, l.gamma)} offset="0" />
										</feComponentTransfer>
									</filter>
								{/if}
							{/each}
						</defs>
					</svg>

					{#if bgImageUrl && !previewWhiteBg}
						<img
							src={bgImageUrl}
							alt="Fundo"
							class="flyer-bg-img"
							class:bg-movable={!bgLocked}
							style="left: {bgX}%; top: {bgY}%; transform: translate(-50%, -50%) scale({bgScale / 100}); filter: {buildToneCssFilter({ brightness: bgBrightness, contrast: bgContrast, gamma: bgGamma }, 'flyer-bg-gamma')};"
							draggable="false"
							onpointerdown={startDragBackground}
						/>
						{#if !bgLocked}
							<div
								class="bg-floating-bar"
								role="toolbar"
								tabindex="-1"
								onpointerdown={(e) => e.stopPropagation()}
								onclick={(e) => e.stopPropagation()}
							>
								<span>✥ {appState.L('Arraste o fundo', 'Drag background', 'Arrastra el fondo')}</span>
								<input
									type="range"
									min="30"
									max="260"
									aria-label={appState.L('Tamanho do fundo', 'Background size', 'Tamaño del fondo')}
									bind:value={bgScale}
								/>
								<button type="button" class="btn btn-secondary bg-lock-btn" onclick={() => (bgLocked = true)}>
									📌 {appState.L('Fixar Fundo', 'Lock Background', 'Fijar Fondo')}
								</button>
							</div>
						{/if}
					{/if}

					{#each layers as layer, layerIdx (layer.id)}
						{#if layer.visible}
							{#if layer.kind === 'shape'}
								{@const shapeCr = layer.cornerRadius ?? (layer.shapeType === 'circle' || layer.shapeType === 'badge' ? 100 : 20)}
								{@const shapeCs = layer.cornerStyle ?? (layer.shapeType === 'circle' || layer.shapeType === 'badge' ? 'oval' : 'rounded')}
								<div
									class="flyer-item flyer-shape shape-{layer.shapeType}"
									class:selected={selectedId === layer.id}
									style="left:{layer.x}%; top:{layer.y}%; z-index: {10 + layerIdx}; width:{shapeCs === 'oval' && shapeCr >= 100 ? layer.scale * 0.72 : (layer.shapeType === 'ribbon' ? layer.scale : layer.scale * 0.8)}%; height:{shapeCs === 'oval' && shapeCr >= 100 ? 'auto' : (layer.shapeType === 'ribbon' ? '9%' : layer.scale * 0.65 + '%')}; {shapeCs === 'oval' && shapeCr >= 100 ? 'aspect-ratio: 1 / 1;' : ''} {buildCornerCss(shapeCs, shapeCr)} background:{layer.fillColor}; border-color:{layer.strokeColor}; opacity:{layer.opacity / 100}; transform: translate(-50%,-50%) rotate({layer.rotation}deg);"
									role="button"
									tabindex="0"
									onpointerdown={(e) => startDrag(layer, e)}
									onclick={(e) => e.stopPropagation()}
								>
									{#if selectedId === layer.id}
										<div class="f-top-actions">
											<button
												type="button"
												class="f-rotate"
												title={appState.t.layerRotateTooltip}
												aria-label={appState.t.layerRotateTooltip}
												onpointerdown={(e) => startRotate(layer, e)}
											>
												↻
											</button>
											<button
												type="button"
												class="f-delete"
												title={appState.t.layerDeleteTooltip}
												aria-label={appState.t.layerDeleteTooltip}
												onpointerdown={(e) => e.stopPropagation()}
												onclick={(e) => {
													e.stopPropagation();
													deleteLayer(layer.id);
												}}
											>
												🗑️
											</button>
										</div>
										<div class="f-handle nw" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle ne" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle sw" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle se" onpointerdown={(e) => startResize(layer, e)}></div>
									{/if}
								</div>
							{:else if layer.kind === 'image'}
								<div
									class="flyer-item flyer-image"
									class:selected={selectedId === layer.id}
									style="left:{layer.x}%; top:{layer.y}%; z-index: {10 + layerIdx}; opacity:{layer.opacity / 100}; transform: translate(-50%,-50%) rotate({layer.rotation}deg) scale({layer.scale / 100});"
									role="button"
									tabindex="0"
									onpointerdown={(e) => startDrag(layer, e)}
									onclick={(e) => e.stopPropagation()}
								>
									{#if layer.imgUrl}
										<div class="flyer-frame-shell">
											{#if layer.isFrame && layer.frameChildren?.length}
												<div class="frame-clip-viewport">
													{#each layer.frameChildren as fc (fc.id)}
														{#if fc.kind === 'image' && fc.imgUrl}
															<img
																src={fc.imgUrl}
																alt={fc.name}
																class="frame-child-img"
																style="left:{fc.x}%; top:{fc.y}%; width:{fc.scale}%; opacity:{(fc.opacity ?? 100) / 100}; transform: translate(-50%,-50%) rotate({fc.rotation ?? 0}deg);"
																draggable="false"
															/>
														{:else if fc.kind === 'text' && fc.text}
															<div
																class="frame-child-text"
																style="left:{fc.x}%; top:{fc.y}%; color:{fc.color || '#FFFFFF'}; font-family:'{fc.fontFamily || 'Plus Jakarta Sans'}',sans-serif; font-size:{Math.max(10, Math.round(((fc.fontSize ?? 16) / 100) * Math.max(80, Math.round(Math.min(canvasW, canvasH) * 0.52 * stageScale))))}px; opacity:{(fc.opacity ?? 100) / 100}; transform: translate(-50%,-50%) rotate({fc.rotation ?? 0}deg) scale({(fc.scale ?? 100) / 100});"
															>
																{fc.text}
															</div>
														{/if}
													{/each}
												</div>
											{/if}
											<img
												src={layer.imgUrl}
												alt={layer.name}
												class="flyer-img-el"
												class:flip-x={layer.flipX}
												style="position: relative; z-index: 2; max-width: {Math.max(80, Math.round(Math.min(canvasW, canvasH) * 0.52 * stageScale))}px; max-height: {Math.max(80, Math.round(Math.min(canvasW, canvasH) * 0.52 * stageScale))}px; {buildCornerCss(layer.cornerStyle, layer.cornerRadius)} filter: {buildToneCssFilter({ brightness: layer.brightness, contrast: layer.contrast, gamma: layer.gamma }, `flyer-gamma-${layer.id}`)};"
												draggable="false"
											/>
										</div>
									{:else}
										<div class="flyer-placeholder">
											<span>🖼️</span>
											<strong>{layer.name}</strong>
											<small>Clique em "Gerar esta Camada" ou escolha uma foto</small>
										</div>
									{/if}

									{#if selectedId === layer.id}
										<div class="f-top-actions">
											<button
												type="button"
												class="f-rotate"
												title={appState.t.layerRotateTooltip}
												aria-label={appState.t.layerRotateTooltip}
												onpointerdown={(e) => startRotate(layer, e)}
											>
												↻
											</button>
											<button
												type="button"
												class="f-delete"
												title={appState.t.layerDeleteTooltip}
												aria-label={appState.t.layerDeleteTooltip}
												onpointerdown={(e) => e.stopPropagation()}
												onclick={(e) => {
													e.stopPropagation();
													deleteLayer(layer.id);
												}}
											>
												🗑️
											</button>
										</div>
										<div class="f-handle nw" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle ne" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle sw" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle se" onpointerdown={(e) => startResize(layer, e)}></div>
									{/if}
								</div>
							{:else}
								{@const textCr = layer.cornerRadius ?? 16}
								<div
									class="flyer-item flyer-text"
									class:selected={selectedId === layer.id}
									style="left:{layer.x}%; top:{layer.y}%; z-index: {10 + layerIdx}; opacity:{layer.opacity / 100}; transform: translate(-50%,-50%) rotate({layer.rotation}deg); font-family:'{layer.fontFamily}',sans-serif; font-size: {Math.max(10, Math.round(layer.fontSize * stageScale))}px; font-weight:{layer.fontWeight}; letter-spacing:{(layer.letterSpacing * stageScale).toFixed(1)}px; text-align:{layer.textAlign}; color:{layer.color}; background:{layer.bgColor}; {buildCornerCss(layer.cornerStyle, textCr)} text-shadow:{layer.shadow ? '0 4px 12px rgba(0,0,0,0.65)' : 'none'};"
									role="button"
									tabindex="0"
									onpointerdown={(e) => startDrag(layer, e)}
									onclick={(e) => e.stopPropagation()}
								>
									{layer.uppercase ? layer.text.toUpperCase() : layer.text}

									{#if selectedId === layer.id}
										<div class="f-top-actions">
											<button
												type="button"
												class="f-rotate"
												title={appState.t.layerRotateTooltip}
												aria-label={appState.t.layerRotateTooltip}
												onpointerdown={(e) => startRotate(layer, e)}
											>
												↻
											</button>
											<button
												type="button"
												class="f-delete"
												title={appState.t.layerDeleteTooltip}
												aria-label={appState.t.layerDeleteTooltip}
												onpointerdown={(e) => e.stopPropagation()}
												onclick={(e) => {
													e.stopPropagation();
													deleteLayer(layer.id);
												}}
											>
												🗑️
											</button>
										</div>
										<div class="f-handle nw" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle ne" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle sw" onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="f-handle se" onpointerdown={(e) => startResize(layer, e)}></div>
									{/if}
								</div>
							{/if}
						{/if}
					{/each}
				</div>
			</div>

			<!-- RODAPÉ DO PALCO: DIMENSÕES, FUNDO BRANCO DO PREVIEW E FINALIZAÇÃO -->
			<div class="flyer-stage-footer">
				<div class="flyer-footer-left">
					<span class="badge mono">{canvasW} × {canvasH} px</span>
					<label class="f-check-inline">
						<input type="checkbox" bind:checked={previewWhiteBg} />
						<span>{appState.L('Fundo branco no preview', 'White preview background', 'Fondo blanco en vista previa')}</span>
					</label>
				</div>
				<div class="flyer-footer-actions desktop-only-finalize-btn">
					<button type="button" class="btn btn-primary" onclick={renderAndExportFlyer}>
						✨ {appState.L('Finalizar & Pré-visualizar', 'Finish & Preview', 'Finalizar y Previsualizar')}
					</button>
				</div>
			</div>
		</section>
	</div>

	<div class="mobile-bottom-finalize-bar">
		<button type="button" class="btn btn-primary full" style="padding: 0.9rem;" onclick={renderAndExportFlyer}>
			✨ {appState.L('Finalizar & Pré-visualizar', 'Finish & Preview', 'Finalizar y Previsualizar')}
		</button>
	</div>
	{/if}
</div>

<StockGalleryModal
	open={stockGalleryTarget !== null}
	{token}
	bind:removeBackground={autoCutoutAi}
	allowRemoveBackground={stockGalleryTarget !== 'background'}
	onSelectFile={handleStockGallerySelected}
	onClose={() => (stockGalleryTarget = null)}
/>

{#if libraryPickerTarget}
	<LibraryImagePickerModal
		onSelect={(picked) => {
			const target = libraryPickerTarget;
			libraryPickerTarget = null;
			if (target === 'background') {
				void replaceBackgroundFile(picked);
			} else if (target) {
				const layer = layers.find((l): l is FlyerImageLayer => l.id === target && l.kind === 'image');
				if (layer) void replaceImageLayerFile(layer, picked);
			}
		}}
		onClose={() => (libraryPickerTarget = null)}
	/>
{/if}

<ImageAndElementsModal
	bind:open={imageModalOpen}
	initialTab={imageModalTab}
	{token}
	onSelectFile={async (file, meta) => {
		if (imageModalTarget === 'frame' && editingFrameLayer) {
			const child = createFrameImageChild(file);
			editingFrameLayer.frameChildren = [...editingFrameLayer.frameChildren, child];
			selectedFrameChildId = child.id;
			return;
		}
		await addImageLayer(file, meta?.backgroundRemoved ?? true, Boolean(meta?.isFrame));
	}}
/>

<FlyerPrintPreviewModal
	bind:open={printModalOpen}
	renderPreviewCanvas={composeFlyerCanvas}
	onApplyPaperToEditor={(w, h) => {
		canvasW = w;
		canvasH = h;
		bgImageUrl = null;
		primaryColor = '#FFFFFF';
		secondaryColor = '#FFFFFF';
	}}
	onExportPrint={exportPrintVersion}
/>

<SavedProjectsModal
	bind:open={savedProjectsModalOpen}
	title={appState.L('Projetos Salvos — Flyers', 'Saved Projects — Flyers', 'Proyectos Guardados — Flyers')}
	projects={savedProjects}
	onLoad={handleLoadProject}
	onDelete={handleDeleteSavedProject}
/>

<style>
	.f-check-stack-row {
		display: flex;
		align-items: center;
		justify-content: space-around;
		gap: 0.75rem;
		padding: 0.3rem 0.25rem;
	}
	.f-check-stack {
		display: inline-flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		font-size: 0.78rem;
		font-weight: 700;
		text-align: center;
		white-space: nowrap;
		cursor: pointer;
	}
	.f-check-stack input[type='checkbox'] {
		width: 16px;
		height: 16px;
		margin: 0;
		cursor: pointer;
	}
	.flyer-project-format-bar {
		padding: 0.85rem 1rem;
	}
	.flyer-pf-row {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.flyer-pf-project,
	.flyer-pf-format {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.flyer-pf-label {
		font-size: 0.82rem;
		font-weight: 800;
		color: var(--text-muted);
	}
	.bg-adjust-panel {
		border: 1.5px dashed var(--accent, #6366f1);
		background: color-mix(in srgb, var(--accent, #6366f1) 10%, var(--surface-2, #111827));
		border-radius: 12px;
		padding: 0.65rem 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.bg-adjust-title {
		font-size: 0.78rem;
		font-weight: 800;
		color: var(--text);
	}
	.flyer-bg-img.bg-movable {
		cursor: grab;
		pointer-events: auto !important;
		z-index: 30;
		outline: 2px dashed #6366f1;
		outline-offset: -2px;
	}
	.flyer-bg-img.bg-movable:active {
		cursor: grabbing;
	}
	.bg-floating-bar {
		position: absolute;
		top: 10px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 40;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		background: rgba(15, 23, 42, 0.92);
		color: #f8fafc;
		padding: 0.4rem 0.7rem;
		border-radius: 999px;
		border: 1px solid rgba(99, 102, 241, 0.75);
		box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
		font-size: 0.76rem;
		font-weight: 700;
		max-width: 94%;
		flex-wrap: wrap;
		justify-content: center;
	}
	.bg-floating-bar input[type='range'] {
		width: 96px;
	}
	.bg-lock-btn {
		padding: 0.3rem 0.65rem !important;
		font-size: 0.75rem !important;
	}
	.print-version-btn {
		background: #ffffff !important;
		color: #0f172a !important;
		border: 1.5px solid #cbd5e1 !important;
		font-size: 0.8rem !important;
		font-weight: 700 !important;
		padding: 0.45rem 0.75rem !important;
		box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
	}
	.print-version-btn:hover {
		background: #f8fafc !important;
		border-color: #6366f1 !important;
	}
	.flyer-footer-actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.flyer-frame-shell {
		position: relative;
		display: inline-block;
		line-height: 0;
	}
	.frame-clip-viewport {
		position: absolute;
		inset: 0;
		overflow: hidden;
		z-index: 1;
		pointer-events: none;
	}
	.frame-child-img {
		position: absolute;
		height: auto;
		max-width: none;
		pointer-events: none;
		user-select: none;
	}
	.frame-child-text {
		position: absolute;
		font-weight: 800;
		line-height: 1.15;
		text-align: center;
		white-space: pre-wrap;
		text-shadow: 0 2px 6px rgba(0, 0, 0, 0.65);
		pointer-events: none;
		user-select: none;
	}
	.proj-title-field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-width: 460px;
	}
	.proj-title-field label {
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--text-muted);
	}
	.proj-inline-input {
		width: 210px;
		max-width: 100%;
		padding: 0.42rem 0.68rem;
		font-size: 0.84rem;
		font-weight: 700;
	}
	.load-project-card-btn {
		border: 1.5px dashed var(--brand-accent) !important;
		background: color-mix(in srgb, var(--brand-accent) 12%, var(--surface-2)) !important;
	}
	.stock-top-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.65rem;
		padding: 0.6rem 0.9rem;
	}

	.stock-top-left {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.stock-top-label {
		font-size: 0.84rem;
		font-weight: 700;
		margin: 0;
	}

	.stock-top-select {
		width: auto;
		min-width: 135px;
		font-weight: 700;
	}

	.f-grid-3 {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
		gap: 0.4rem;
	}
	.f-grid-3 :global(.btn) {
		white-space: nowrap;
		word-break: keep-all;
		padding-left: 0.45rem;
		padding-right: 0.45rem;
		font-size: 0.78rem;
	}
	.flyer-format-landing {
		color: var(--text);
	}
	.flyer-format-landing h2,
	.flyer-format-landing label {
		color: var(--text) !important;
	}
	.flyer-format-landing .muted {
		color: var(--text-muted) !important;
	}
	.hidden-file {
		display: none;
	}

	.flyer-studio {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
		max-width: 100%;
		container-type: inline-size;
		container-name: flyer-studio;
	}

	.flyer-landing-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
		gap: 0.75rem;
		margin-top: 1rem;
	}

	.flyer-landing-btn {
		flex-direction: column;
		align-items: flex-start;
		padding: 1rem 1.05rem;
		gap: 0.45rem;
		min-height: 82px;
		text-align: left;
	}
	.flyer-format-with-shape {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.flyer-format-info {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.35rem;
		min-width: 0;
	}
	.format-shape-slot {
		width: 38px;
		height: 38px;
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 8px;
		background: color-mix(in srgb, var(--brand-primary) 10%, transparent);
	}
	.format-shape-rect {
		display: inline-block;
		border: 2px solid var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 22%, transparent);
		border-radius: 3px;
		flex-shrink: 0;
	}
	.flyer-pill-with-shape {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
	}
	.format-shape-mini {
		border-width: 1.5px;
		border-radius: 2px;
	}

	.flyer-landing-label {
		font-size: 0.96rem;
		font-weight: 800;
	}

	.flyer-ratio-pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.flyer-ratio-pills .btn {
		padding: 0.42rem 0.75rem;
		font-size: 0.8rem;
	}

	.flyer-ratio-pills .active-format-btn {
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand-secondary) 45%, transparent);
	}

	.planner-test-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem 0.75rem;
		margin-bottom: 0.65rem;
		border-radius: 10px;
		background: var(--surface-2);
		border: 1px dashed var(--border);
		font-size: 0.8rem;
		font-weight: 600;
	}

	.planner-test-row select {
		padding: 0.35rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		font-weight: 600;
	}

	.flyer-prompt-row {
		display: block;
		width: 100%;
	}

	.flyer-workspace {
		display: grid;
		grid-template-columns: 330px minmax(0, 1fr);
		gap: 1rem;
		align-items: start;
	}

	.flyer-sidebar {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		padding: 1rem;
		max-height: 820px;
		overflow-y: auto;
	}

	.flyer-add-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.35rem;
	}

	.flyer-add-grid .btn {
		font-size: 0.75rem;
		padding: 0.45rem 0.35rem;
	}

	.flyer-block {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.65rem;
		border-top: 1px solid var(--border);
	}

	.flyer-block-title {
		font-size: 0.8rem;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		color: var(--text-muted);
	}

	.flyer-layers-list {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-height: 210px;
		overflow-y: auto;
	}

	.flyer-layer-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem;
		padding: 0.35rem 0.5rem;
		border-radius: 9px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 0.8rem;
		cursor: pointer;
	}

	.flyer-layer-row.selected {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
	}

	.flyer-layer-sel {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		border: none;
		background: transparent;
		color: inherit;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}

	.truncate {
		white-space: normal;
		overflow-wrap: anywhere;
		word-break: break-word;
		line-height: 1.28;
		text-align: left;
		min-width: 0;
	}

	.flyer-layer-btns {
		display: flex;
		gap: 0.15rem;
	}

	.flyer-layer-btns button {
		border: none;
		background: var(--surface);
		color: var(--text);
		border-radius: 5px;
		padding: 0.18rem 0.3rem;
		font-size: 0.7rem;
		cursor: pointer;
	}

	.f-label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.78rem;
		font-weight: 600;
	}

	.f-grid-2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}

	.f-row-wrap {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.f-check {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.78rem;
		font-weight: 600;
	}

	.f-swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 0.32rem;
	}

	.f-swatch {
		width: 22px;
		height: 22px;
		border-radius: 999px;
		border: 2px solid var(--border);
		cursor: pointer;
	}

	.f-swatch.active {
		border-color: var(--brand-accent);
		transform: scale(1.15);
	}

	.flyer-stage-card {
		padding: 0.85rem;
		min-width: 0;
		max-width: 100%;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.flyer-stage-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.flyer-stage-quick-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}

	.flyer-stage-quick-actions .btn {
		padding: 0.42rem 0.7rem;
		font-size: 0.8rem;
		min-height: 36px;
	}

	.flyer-stage-viewport {
		min-height: 0;
		width: 100%;
		max-width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.65rem;
		border-radius: 16px;
		background: var(--surface-2);
		border: 1px dashed var(--border);
		overflow: hidden;
	}

	.flyer-stage {
		position: relative;
		width: min(100%, calc(var(--stage-max-h, 64dvh) * var(--stage-ratio, 0.8)));
		max-width: 100%;
		height: auto;
		border-radius: 14px;
		overflow: hidden;
		box-shadow: 0 20px 48px rgba(0, 0, 0, 0.38);
		border: 1px solid var(--border);
		user-select: none;
		touch-action: pan-y;
		transition:
			width 0.3s cubic-bezier(0.22, 1, 0.36, 1),
			aspect-ratio 0.3s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.flyer-stage.ratio-portrait {
		--stage-max-h: min(620px, 66dvh);
	}

	.flyer-stage.ratio-square {
		--stage-max-h: min(520px, 64dvh);
	}

	.flyer-stage.ratio-landscape {
		width: min(100%, 760px);
	}

	.flyer-bg-img {
		position: absolute;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		user-select: none;
	}

	.flyer-item {
		position: absolute;
		cursor: grab;
		border: 2px solid transparent;
	}

	.flyer-item.selected {
		border-color: #06b6d4;
		box-shadow: 0 0 0 2px rgba(6, 182, 212, 0.35);
	}

	.flyer-shape.shape-badge,
	.flyer-shape.shape-circle {
		border-radius: 999px;
		border-style: solid;
	}

	.flyer-shape.shape-ribbon {
		border-radius: 10px;
	}

	.flyer-shape.shape-card {
		border-radius: 18px;
	}

	.flyer-img-el {
		max-width: 240px;
		max-height: 240px;
		display: block;
		pointer-events: none;
	}

	.flyer-img-el.flip-x {
		transform: scaleX(-1);
	}

	.flyer-placeholder {
		padding: 0.9rem 1rem;
		border-radius: 12px;
		background: rgba(11, 15, 25, 0.72);
		border: 1.5px dashed rgba(255, 255, 255, 0.45);
		color: #ffffff;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-width: 140px;
	}

	.flyer-placeholder small {
		font-size: 0.68rem;
		opacity: 0.8;
	}

	.flyer-text {
		padding: 0.25rem 0.65rem;
		border-radius: 10px;
		white-space: nowrap;
		line-height: 1.15;
	}

	.f-handle {
		position: absolute;
		width: 13px;
		height: 13px;
		border-radius: 4px;
		background: #ffffff;
		border: 2.5px solid #4f46e5;
		z-index: 10;
	}

	.f-handle.nw { top: -7px; left: -7px; cursor: nwse-resize; }
	.f-handle.ne { top: -7px; right: -7px; cursor: nesw-resize; }
	.f-handle.sw { bottom: -7px; left: -7px; cursor: nesw-resize; }
	.f-handle.se { bottom: -7px; right: -7px; cursor: nwse-resize; }

	.f-top-actions {
		position: absolute;
		top: -34px;
		left: 50%;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 6px;
		z-index: 12;
	}

	.f-rotate,
	.f-delete {
		width: 24px;
		height: 24px;
		padding: 0;
		border-radius: 999px;
		color: #ffffff;
		border: 2px solid #ffffff;
		font-size: 0.78rem;
		display: grid;
		place-items: center;
		box-shadow: 0 3px 8px rgba(0, 0, 0, 0.4);
	}

	.f-rotate {
		background: #4f46e5;
		cursor: grab;
	}

	.f-delete {
		background: #dc2626;
		cursor: pointer;
		font-size: 0.72rem;
	}

	.f-delete:hover {
		background: #b91c1c;
		transform: scale(1.08);
	}

	@container flyer-studio (max-width: 820px) {
		.flyer-workspace {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.75rem;
		}
		.flyer-stage-card {
			order: -1;
			padding: 0.4rem;
		}
		.flyer-stage-viewport {
			padding: 0.3rem;
			border-radius: 12px;
		}
		.flyer-stage.ratio-portrait,
		.flyer-stage.ratio-square {
			--stage-max-h: 56dvh;
		}
		.flyer-sidebar {
			position: static;
			width: 100%;
			max-width: 100%;
			min-width: 0;
		}
		.planner-test-row {
			flex-direction: column;
			align-items: stretch;
		}
		.planner-test-row select {
			width: 100%;
		}
	}

	@media (max-width: 1180px) {
		.flyer-workspace {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.75rem;
		}
		.flyer-stage-card {
			order: -1;
			padding: 0.4rem;
		}
		.flyer-stage-viewport {
			padding: 0.3rem;
		}
		.flyer-stage.ratio-portrait,
		.flyer-stage.ratio-square {
			--stage-max-h: 56dvh;
		}
		.flyer-ratio-pills {
			flex-wrap: nowrap;
			overflow-x: auto;
			-webkit-overflow-scrolling: touch;
			max-width: 100%;
			padding-bottom: 0.2rem;
		}
		.flyer-ratio-pills > * {
			flex-shrink: 0;
		}
		.planner-test-row {
			flex-direction: column;
			align-items: stretch;
		}
		.planner-test-row select {
			width: 100%;
		}
		.flyer-stage,
		.flyer-item,
		.f-handle,
		.f-rotate {
			touch-action: none;
			user-select: none;
			-webkit-user-select: none;
		}
		.f-handle {
			width: 24px;
			height: 24px;
		}
		.f-handle.nw { top: -12px; left: -12px; }
		.f-handle.ne { top: -12px; right: -12px; }
		.f-handle.sw { bottom: -12px; left: -12px; }
		.f-handle.se { bottom: -12px; right: -12px; }
		.f-rotate {
			width: 30px;
			height: 30px;
			top: -36px;
		}
	}
	.flyer-stage {
		touch-action: none;
	}
	.mobile-gesture-hint {
		display: none;
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--text-muted);
		text-align: center;
		padding: 0.3rem 0.6rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 26%, var(--border));
	}
	.mobile-flyer-bar-btn {
		display: none;
	}
	@media (max-width: 900px), (pointer: coarse) {
		.mobile-gesture-hint {
			display: block;
		}
	}
	@media (max-width: 900px) {
		.mobile-flyer-bar-btn {
			display: flex;
			width: 100%;
			align-items: center;
			justify-content: space-between;
			gap: 0.5rem;
			padding: 0.7rem 0.95rem;
			font-size: 0.92rem;
			font-weight: 700;
			border-radius: 12px;
		}
		.mobile-flyer-bar-left {
			display: inline-flex;
			align-items: center;
			gap: 0.45rem;
			flex-wrap: wrap;
			text-align: left;
		}
		.mobile-flyer-format-pill {
			font-size: 0.74rem;
			font-weight: 600;
			padding: 0.14rem 0.5rem;
			border-radius: 999px;
			background: rgba(255, 255, 255, 0.2);
			border: 1px solid rgba(255, 255, 255, 0.35);
		}
		.flyer-pf-row {
			display: none;
			margin-top: 0.7rem;
		}
		.flyer-pf-row.mobile-expanded {
			display: flex;
		}
	}
	.snap-guide-v,
	.snap-guide-h {
		position: absolute;
		pointer-events: none;
		z-index: 60;
		background: rgba(6, 182, 212, 0.85);
		box-shadow: 0 0 6px rgba(6, 182, 212, 0.65);
	}
	.snap-guide-v {
		top: 0;
		bottom: 0;
		left: 50%;
		width: 1.5px;
		transform: translateX(-50%);
	}
	.snap-guide-h {
		left: 0;
		right: 0;
		top: 50%;
		height: 1.5px;
		transform: translateY(-50%);
	}
	.create-new-box {
		border: 1.5px solid color-mix(in srgb, var(--brand-primary) 42%, var(--border));
		border-radius: 14px;
		padding: 0.65rem;
		background: color-mix(in srgb, var(--brand-primary) 5%, var(--surface-2));
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.create-new-box.create-new-inline {
		flex-direction: row;
		align-items: center;
		flex-wrap: wrap;
		padding: 0.4rem 0.6rem;
		gap: 0.5rem;
	}
	.create-new-label {
		font-size: 0.72rem;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--text-muted);
	}
	.layers-accordion-btn {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		padding: 0.62rem 0.75rem;
		border-radius: 10px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-weight: 800;
		font-size: 0.84rem;
		cursor: pointer;
	}
	.layers-drag-hint {
		font-size: 0.72rem;
		color: var(--text-muted);
		margin: 0.45rem 0 0.35rem;
	}
	.layer-drag-handle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.25rem 0.35rem;
		cursor: grab;
		touch-action: none;
		user-select: none;
		color: var(--text-muted);
		font-size: 1rem;
		line-height: 1;
	}
	.layer-drag-handle:active {
		cursor: grabbing;
		color: var(--brand-primary);
	}
	.flyer-layer-row.is-dragging-row {
		opacity: 0.55;
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
	}
	.flyer-layer-row.drag-over-row {
		border-color: var(--brand-accent);
		box-shadow: 0 -2px 0 0 var(--brand-accent);
	}
	.mobile-bottom-finalize-bar {
		display: none;
	}
	.flyer-footer-left {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.f-check-inline {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--text-muted);
		cursor: pointer;
	}
	.f-check-inline input[type='checkbox'] {
		width: auto;
		margin: 0;
	}
	@media (max-width: 900px) {
		.desktop-only-finalize-btn {
			display: none !important;
		}
		.mobile-bottom-finalize-bar {
			display: block;
			margin-top: 0.85rem;
			padding-top: 0.65rem;
			border-top: 1px solid var(--border);
		}
	}
</style>
