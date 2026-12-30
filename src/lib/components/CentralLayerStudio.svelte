<script lang="ts">
	import { onMount } from 'svelte';
	import { api, toUserSafeError, type ProcessedPreviewResult, type ThumbnailLayerPlan } from '$lib/api';
	import { UNIVERSAL_IMAGE_ACCEPT, resolveBrowserSafePreview } from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';
	import ToneAdjustmentsPanel from '$lib/components/ToneAdjustmentsPanel.svelte';
	import LibraryImagePickerModal from '$lib/components/LibraryImagePickerModal.svelte';
	import StockGalleryModal from '$lib/components/StockGalleryModal.svelte';
	import ImageAndElementsModal, { type ImageElementsTab } from '$lib/components/ImageAndElementsModal.svelte';
	import SavedProjectsModal from '$lib/components/SavedProjectsModal.svelte';
	import AutoGrowPromptBox from '$lib/components/AutoGrowPromptBox.svelte';
	import FrameLayersPanel from '$lib/components/FrameLayersPanel.svelte';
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
	import { buildToneCssFilter, createAdjustedImageCanvas } from '$lib/imageAdjustments';
	import {
		applyCenterSnap,
		beginPinchGesture,
		createDoubleTapDetector,
		createIdlePinchSession,
		updatePinchGesture,
		type PinchSession
	} from '$lib/mobileGestures';

	type ReelsPreset = 'impact' | 'pill' | 'translucent' | 'neon' | 'classic';

	interface StudioImageLayer {
		id: string;
		kind: 'image';
		name: string;
		promptHint?: string;
		file: File | null;
		originalFile: File | null;
		cutoutFile?: File | null;
		imgUrl: string | null;
		originalImgUrl: string | null;
		cutoutImgUrl?: string | null;
		bgRemoved: boolean;
		removingBg: boolean;
		x: number; // % (0..100)
		y: number; // % (0..100)
		scale: number; // % (20..220)
		rotation: number; // deg
		opacity: number; // 10..100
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

	interface StudioTextLayer {
		id: string;
		kind: 'text';
		name: string;
		text: string;
		preset: ReelsPreset;
		fontFamily: string;
		fontSize: number;
		color: string;
		bgColor: string;
		strokeColor: string;
		uppercase: boolean;
		x: number; // %
		y: number; // %
		rotation: number;
		cornerRadius: number;
		cornerStyle?: CornerStyle;
		visible: boolean;
	}

	type StudioLayer = StudioImageLayer | StudioTextLayer;

	let {
		token,
		locale = 'pt-BR',
		mobileHeaderExpanded = true,
		onOpenGimpEditor,
		onRenderPreview,
		onFormatChange
	}: {
		token: string | null;
		locale?: string;
		mobileHeaderExpanded?: boolean;
		onOpenGimpEditor?: (file: File, onEdited: (edited: File) => void) => void;
		onRenderPreview?: (result: ProcessedPreviewResult) => void;
		onFormatChange?: (label: string) => void;
	} = $props();

	// Canvas dimensions & layout mode
	let canvasW = $state(1280);
	let canvasH = $state(720);
	let stageOrientation = $derived<'landscape' | 'portrait' | 'square'>(
		canvasW > canvasH ? 'landscape' : canvasW < canvasH ? 'portrait' : 'square'
	);

	let currentFormatLabel = $derived.by(() => {
		if (canvasW === 1280 && canvasH === 720) return 'YouTube 16:9';
		if (canvasW === 1080 && canvasH === 1920) return 'Reels 9:16';
		if (canvasW === 1080 && canvasH === 1080) return '1:1';
		return `${canvasW}×${canvasH}`;
	});

	$effect(() => {
		onFormatChange?.(currentFormatLabel);
	});

	// AI Prompt dialog (sem texto prévio de exemplo)
	let aiPrompt = $state('');
	let planningAi = $state(false);
	let lastPlan = $state<ThumbnailLayerPlan | null>(null);
	let studioError = $state<string | null>(null);
	let studioInfo = $state<string | null>(null);

	// Background layer (sem texto prévio de exemplo)
	let bgImageUrl = $state<string | null>(null);
	let bgGradient = $state('linear-gradient(135deg, #0b0f19 0%, #4f46e5 55%, #06b6d4 100%)');
	let bgPromptLabel = $state('');
	let bgSearchPrompt = $state('');
	let bgBrightness = $state(100);
	let bgContrast = $state(100);
	let bgGamma = $state(1);
	let generatingBg = $state(false);
	let generatingLayerId = $state<string | null>(null);
	let autoCutoutAiSubject = $state(true);
	let aiQualityTier = $state<'draft' | 'pro'>('draft');
	let isPaidPlan = $derived(appState.user?.planTier === 'Paid' || Boolean(appState.user?.isAdmin));
	let stockGalleryTarget = $state<'background' | 'new-image' | string | null>(null);
	let libraryPickerTarget = $state<'background' | string | null>(null);

	// Editable foreground layers (order: index 0 = bottom, last index = front)
	let layers = $state<StudioLayer[]>([
		{
			id: 'txt_init',
			kind: 'text',
			name: appState.L('Texto Principal', 'Main Text', 'Texto Principal'),
			text: appState.L('Seu texto aqui', 'Your text here', 'Tu texto aquí'),
			preset: 'impact',
			fontFamily: 'Plus Jakarta Sans',
			fontSize: 74,
			color: '#FFFFFF',
			bgColor: '#4F46E5',
			strokeColor: '#0B0F19',
			uppercase: true,
			x: 50,
			y: 80,
			rotation: 0,
			visible: true
		}
	]);

	let selectedId = $state<string>('txt_init');
	let layersPanelOpen = $state(false);
	let dragReorderId = $state<string | null>(null);
	let dragOverLayerId = $state<string | null>(null);
	let stageEl: HTMLDivElement | null = $state(null);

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

	// Interação direta no palco: mover, redimensionar pelos 4 cantos e girar pela alça superior
	type StageInteractionMode = 'move' | 'resize' | 'rotate' | null;
	let interactionMode = $state<StageInteractionMode>(null);
	let activeLayerId = $state<string | null>(null);
	let dragStartX = 0;
	let dragStartY = 0;
	let dragOrigX = 50;
	let dragOrigY = 50;
	let dragOrigSize = 68;
	let dragCenterClientX = 0;
	let dragCenterClientY = 0;
	let dragStartDist = 1;
	let dragStartAngle = 0;
	let dragOrigRotation = 0;

	let imageCount = $derived(layers.filter((l) => l.kind === 'image').length);
	let textCount = $derived(layers.filter((l) => l.kind === 'text').length);
	let selectedLayer = $derived(layers.find((l) => l.id === selectedId) ?? null);

	const REELS_COLORS = ['#FFFFFF', '#0B0F19', '#FACC15', '#FF5A5F', '#4F46E5', '#06B6D4', '#10B981', '#F97316'];
	const BG_GRADIENTS = [
		{ name: 'Indigo & Cyan', css: 'linear-gradient(135deg, #0b0f19 0%, #4f46e5 55%, #06b6d4 100%)' },
		{ name: 'Explosão', css: 'radial-gradient(circle at 50% 52%, #ffb703 0%, #ff4500 42%, #1a0604 100%)' },
		{ name: 'Neon Studio', css: 'linear-gradient(135deg, #140f2d 0%, #7c3aed 50%, #ff5a5f 100%)' },
		{ name: 'Esmeralda', css: 'linear-gradient(135deg, #0f172a 0%, #10b981 65%, #34d399 100%)' }
	];

	function uid(prefix: string) {
		return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
	}

	/**
	 * Troca o formato do palco (16:9, Reels 9:16, 1:1) de forma fluida e
	 * reorganiza automaticamente todas as camadas já existentes no contexto
	 * para manter enquadramento equilibrado sem cortes.
	 */
	function switchCanvasRatio(newW: number, newH: number) {
		if (canvasW === newW && canvasH === newH) return;
		canvasW = newW;
		canvasH = newH;

		const mode: 'landscape' | 'portrait' | 'square' =
			newW > newH ? 'landscape' : newW < newH ? 'portrait' : 'square';

		const imgLayers = layers.filter((l): l is StudioImageLayer => l.kind === 'image');
		const txtLayers = layers.filter((l): l is StudioTextLayer => l.kind === 'text');

		if (mode === 'portrait') {
			const slots =
				imgLayers.length === 1
					? [{ x: 50, y: 50, s: 72 }]
					: imgLayers.length === 2
						? [
								{ x: 50, y: 34, s: 56 },
								{ x: 50, y: 63, s: 56 }
							]
						: [
								{ x: 50, y: 27, s: 46 },
								{ x: 34, y: 55, s: 46 },
								{ x: 66, y: 55, s: 46 }
							];

			imgLayers.forEach((l, i) => {
				const slot = slots[i] ?? { x: 50, y: 50, s: 55 };
				l.x = slot.x;
				l.y = slot.y;
				l.scale = slot.s;
			});

			txtLayers.forEach((l, i) => {
				l.x = 50;
				l.y = i === 0 ? 82 : 14;
				l.fontSize = Math.min(l.fontSize, i === 0 ? 52 : 38);
			});
		} else if (mode === 'square') {
			const slots =
				imgLayers.length === 1
					? [{ x: 50, y: 50, s: 76 }]
					: imgLayers.length === 2
						? [
								{ x: 32, y: 52, s: 58 },
								{ x: 68, y: 52, s: 58 }
							]
						: [
								{ x: 25, y: 54, s: 48 },
								{ x: 50, y: 44, s: 50 },
								{ x: 75, y: 54, s: 48 }
							];

			imgLayers.forEach((l, i) => {
				const slot = slots[i] ?? { x: 50, y: 50, s: 60 };
				l.x = slot.x;
				l.y = slot.y;
				l.scale = slot.s;
			});

			txtLayers.forEach((l, i) => {
				l.x = 50;
				l.y = i === 0 ? 83 : 15;
				l.fontSize = Math.min(Math.max(l.fontSize, 44), i === 0 ? 64 : 44);
			});
		} else {
			const slots =
				imgLayers.length === 1
					? [{ x: 50, y: 52, s: 78 }]
					: imgLayers.length === 2
						? [
								{ x: 28, y: 55, s: 68 },
								{ x: 72, y: 55, s: 68 }
							]
						: [
								{ x: 22, y: 55, s: 58 },
								{ x: 50, y: 52, s: 60 },
								{ x: 78, y: 55, s: 58 }
							];

			imgLayers.forEach((l, i) => {
				const slot = slots[i] ?? { x: 50, y: 55, s: 68 };
				l.x = slot.x;
				l.y = slot.y;
				l.scale = slot.s;
			});

			txtLayers.forEach((l, i) => {
				l.x = 50;
				l.y = i === 0 ? 80 : 18;
				l.fontSize = i === 0 ? Math.max(l.fontSize, 66) : Math.min(l.fontSize, 48);
			});
		}

		layers = [...layers];
	}

	async function handleGenerateAiLayers() {
		studioError = null;
		studioInfo = null;
		if (!token) {
			studioError = 'Faça login para usar o gerador de camadas com IA.';
			return;
		}
		if (!aiPrompt.trim()) {
			studioError = 'Descreva a thumbnail desejada na caixa de diálogo da IA.';
			return;
		}

		planningAi = true;
		try {
			const plan = await api.planAiThumbnailLayers(token, aiPrompt, canvasW, canvasH, locale);
			lastPlan = plan;

			// 1. Camada de Fundo gerada pela IA
			bgImageUrl = plan.background.blobUrl ?? null;
			bgPromptLabel = plan.background.prompt;
			bgSearchPrompt = plan.background.prompt;

			// 2. Fatora em novas camadas editáveis (até 3 imagens + até 2 textos)
			const nextLayers: StudioLayer[] = [];

			for (const subj of plan.subjects.slice(0, 3)) {
				nextLayers.push({
					id: subj.id || uid('img'),
					kind: 'image',
					name: subj.label,
					promptHint: subj.prompt,
					file: null,
					originalFile: null,
					imgUrl: null,
					originalImgUrl: null,
					bgRemoved: false,
					removingBg: false,
					x: subj.suggestedXPercent,
					y: subj.suggestedYPercent,
					scale: subj.suggestedScalePercent,
					rotation: 0,
					opacity: 100,
					flipX: false,
					visible: true,
					brightness: 100,
					contrast: 100,
					gamma: 1
				});
			}

			for (const t of plan.texts.slice(0, 2)) {
				nextLayers.push({
					id: t.id || uid('txt'),
					kind: 'text',
					name: `Texto: ${t.text.slice(0, 18)}`,
					text: t.text,
					preset: t.reelsStylePreset || 'impact',
					fontFamily: 'Plus Jakarta Sans',
					fontSize: t.fontSize || 74,
					color: t.textColorHex || '#FFFFFF',
					bgColor: t.backgroundColorHex || '#DC2626',
					strokeColor: t.strokeColorHex || '#0B0F19',
					uppercase: t.uppercase ?? true,
					x: t.xPercent ?? 50,
					y: t.yPercent ?? 80,
					rotation: 0,
					visible: true
				});
			}

			layers = nextLayers;
			selectedId = nextLayers[0]?.id ?? 'background';
			await appState.registerProjectModification('Thumbnail IA em camadas', 'ai', 'plan');
			studioInfo = `IA fatorou em ${plan.subjects.length} camada(s) de personagem/imagem + ${plan.texts.length} texto(s) + fundo (${plan.engineUsed})`;
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			planningAi = false;
		}
	}

	let imageModalOpen = $state(false);
	let imageModalTab = $state<ImageElementsTab>('local');
	let imageModalTarget = $state<'canvas' | 'frame'>('canvas');
	let editingFrameId = $state<string | null>(null);
	let selectedFrameChildId = $state<string | null>(null);
	let editingFrameLayer = $derived(
		editingFrameId
			? (layers.find((l): l is StudioImageLayer => l.id === editingFrameId && l.kind === 'image') ?? null)
			: null
	);
	let currentProjectId = $state<string>(generateStudioProjectId('thumbnail'));
	let projectTitle = $state<string>('Minha Thumbnail');
	let savedProjects = $state<SavedStudioProject<any>[]>([]);
	let savedProjectsModalOpen = $state(false);
	let savingProject = $state(false);

	async function refreshSavedProjects() {
		savedProjects = await listStudioProjects('thumbnail', appState.user?.id || 'guest');
	}

	$effect(() => {
		const _uid = appState.user?.id || 'guest';
		void refreshSavedProjects();
	});

	function handleStartNewThumbnailProject() {
		currentProjectId = generateStudioProjectId('thumbnail');
		projectTitle = appState.L('Nova Thumbnail', 'New Thumbnail', 'Nueva Miniatura');
		bgImageUrl = null;
		bgBrightness = 100;
		bgContrast = 100;
		bgGamma = 1;
		layers = [];
		selectedId = 'background';
		studioError = null;
		void clearAutoDraft('thumbnail', appState.user?.id || 'guest');
		studioInfo = appState.L(
			'Novo projeto de thumbnail iniciado!',
			'New thumbnail project started!',
			'¡Nuevo proyecto de miniatura iniciado!'
		);
	}

	let autoDraftReady = false;
	let autoDraftTimer: ReturnType<typeof setTimeout> | null = null;
	let autoDraftSaving = false;

	async function persistThumbnailAutoDraft() {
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
								frameChildren: serializeFrameChildren(l.frameChildren, `th_auto_${idx}`, frameChildBlobs),
								imageBlob: l.file ? l.file : await urlToSerializableBlob(l.imgUrl),
								originalBlob: l.originalFile ? l.originalFile : null,
								cutoutBlob: l.cutoutFile ? l.cutoutFile : null,
								fileName: l.file?.name || `${l.name}.png`
							}
						: { ...l }
				)
			);
			await saveAutoDraft('thumbnail', appState.user?.id || 'guest', {
				projectId: currentProjectId,
				projectTitle,
				selectedId,
				canvasW,
				canvasH,
				bgGradient,
				bgBlob,
				bgBrightness,
				bgContrast,
				bgGamma,
				frameChildBlobs,
				layers: serializedLayers
			});
		} catch {
			// ignora falha silenciosa de rascunho automático
		} finally {
			autoDraftSaving = false;
		}
	}

	$effect(() => {
		const _sig = JSON.stringify({
			t: projectTitle,
			sel: selectedId,
			w: canvasW,
			h: canvasH,
			bg: bgGradient,
			bgu: Boolean(bgImageUrl),
			bb: bgBrightness,
			bc: bgContrast,
			bgm: bgGamma,
			ls: layers.map((l) =>
				l.kind === 'image'
					? [l.id, l.x, l.y, l.scale, l.rotation, l.opacity, l.visible, l.brightness, l.contrast, l.gamma, l.cornerRadius, l.cornerStyle, Boolean(l.imgUrl), Boolean(l.usingCutout), l.frameChildren?.length || 0]
					: [l.id, l.text, l.x, l.y, l.fontSize, l.color, l.bgColor, l.rotation, l.visible, l.uppercase, l.cornerRadius, l.cornerStyle]
			)
		});
		if (!autoDraftReady) return;
		if (autoDraftTimer) clearTimeout(autoDraftTimer);
		autoDraftTimer = setTimeout(() => {
			void persistThumbnailAutoDraft();
		}, 400);
	});

	onMount(() => {
		let active = true;
		void (async () => {
			try {
				const st = await loadAutoDraft<any>('thumbnail', appState.user?.id || 'guest');
				if (active && st && Array.isArray(st.layers)) {
					if (st.projectId) currentProjectId = st.projectId;
					if (st.projectTitle) projectTitle = st.projectTitle;
					if (st.canvasW) canvasW = st.canvasW;
					if (st.canvasH) canvasH = st.canvasH;
					if (st.bgGradient) bgGradient = st.bgGradient;
					bgImageUrl = st.bgBlob ? URL.createObjectURL(st.bgBlob) : null;
					bgBrightness = st.bgBrightness ?? 100;
					bgContrast = st.bgContrast ?? 100;
					bgGamma = st.bgGamma ?? 1;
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
						return { ...l, cornerRadius: l.cornerRadius ?? 25 };
					});
					selectedId = st.selectedId || layers[0]?.id || 'txt_init';
				}
			} finally {
				autoDraftReady = true;
			}
		})();

		const onVis = () => {
			if (document.visibilityState === 'hidden') void persistThumbnailAutoDraft();
		};
		const onHide = () => {
			void persistThumbnailAutoDraft();
		};
		document.addEventListener('visibilitychange', onVis);
		window.addEventListener('pagehide', onHide);
		window.addEventListener('blur', onHide);
		return () => {
			active = false;
			if (autoDraftTimer) clearTimeout(autoDraftTimer);
			void persistThumbnailAutoDraft();
			document.removeEventListener('visibilitychange', onVis);
			window.removeEventListener('pagehide', onHide);
			window.removeEventListener('blur', onHide);
		};
	});

	async function handleSaveThumbnailProject() {
		savingProject = true;
		studioError = null;
		try {
			const safeTitle = projectTitle.trim() || appState.L('Projeto Thumbnail', 'Thumbnail Project', 'Proyecto Miniatura');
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
								frameChildren: serializeFrameChildren(l.frameChildren, `th_${idx}`, frameChildBlobs),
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
				studioType: 'thumbnail',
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

	async function handleLoadThumbnailProject(proj: SavedStudioProject<any>) {
		studioError = null;
		const st = proj.state || {};
		currentProjectId = proj.id;
		projectTitle = proj.title;
		canvasW = st.canvasW || proj.width || 1280;
		canvasH = st.canvasH || proj.height || 720;
		bgGradient = st.bgGradient || bgGradient;
		bgImageUrl = st.bgBlob ? URL.createObjectURL(st.bgBlob) : null;
		bgBrightness = st.bgBrightness ?? 100;
		bgContrast = st.bgContrast ?? 100;
		bgGamma = st.bgGamma ?? 1;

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
			return { ...l, cornerRadius: l.cornerRadius ?? 25 };
		});

		selectedId = layers[0]?.id ?? 'background';
		studioInfo = appState.L(
			`Projeto "${proj.title}" carregado!`,
			`Project "${proj.title}" loaded!`,
			`¡Proyecto "${proj.title}" cargado!`
		);
	}

	async function handleDeleteSavedThumbnailProject(id: string) {
		await deleteStudioProject(id);
		await refreshSavedProjects();
	}

	function openImageModal(tab: ImageElementsTab, target: 'canvas' | 'frame' = 'canvas') {
		imageModalTab = tab;
		imageModalTarget = target;
		imageModalOpen = true;
	}

	async function addImageLayer(file?: File, skipAutoCutout = false, isFrame = false) {
		if (imageCount >= 10) {
			studioError = appState.L(
				'Limite máximo de 10 imagens/elementos atingido.',
				'Maximum limit of 10 images/elements reached.',
				'Se alcanzó el límite máximo de 10 imágenes/elementos.'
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
		const xPositions = [30, 70, 50];
		const newLayer: StudioImageLayer = {
			id: uid('img'),
			kind: 'image',
			name: file ? file.name.replace(/\.[^.]+$/, '').slice(0, 22) : `Imagem ${idx}`,
			file: file ?? null,
			originalFile: file ?? null,
			imgUrl: url,
			originalImgUrl: url,
			bgRemoved: skipAutoCutout && autoCutoutAiSubject,
			removingBg: false,
			x: xPositions[idx - 1] ?? 50,
			y: 55,
			scale: 68,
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
		if (file && autoCutoutAiSubject && !skipAutoCutout && token) {
			const added = layers.find((l): l is StudioImageLayer => l.id === newLayer.id && l.kind === 'image');
			if (added) void toggleRemoveLayerBackground(added);
		}
	}

	function addTextLayer() {
		if (textCount >= 4) {
			studioError = appState.L(
				'Limite máximo de 4 textos por projeto atingido.',
				'Maximum limit of 4 text layers per project reached.',
				'Se alcanzó el límite máximo de 4 textos por proyecto.'
			);
			return;
		}
		studioError = null;
		const idx = textCount + 1;
		const newLayer: StudioTextLayer = {
			id: uid('txt'),
			kind: 'text',
			name: `Texto ${idx}`,
			text: appState.L('Seu texto aqui', 'Your text here', 'Tu texto aquí'),
			preset: idx === 1 ? 'impact' : 'pill',
			fontFamily: 'Plus Jakarta Sans',
			fontSize: idx === 1 ? 74 : 46,
			color: '#FFFFFF',
			bgColor: idx === 1 ? '#DC2626' : '#4F46E5',
			strokeColor: '#0B0F19',
			uppercase: true,
			x: 50,
			y: idx === 1 ? 80 : 18,
			rotation: 0,
			cornerRadius: 25,
			visible: true
		};
		layers = [...layers, newLayer];
		selectedId = newLayer.id;
		if (isFrame) {
			editingFrameId = newLayer.id;
		}
	}

	async function onReplaceLayerFile(layer: StudioImageLayer, file: File | null, skipAutoCutout = false) {
		if (!file) return;
		const safe = await resolveBrowserSafePreview(file, { maxDim: 1600, token });
		const url = safe?.url ?? URL.createObjectURL(file);
		layer.file = file;
		layer.originalFile = file;
		layer.imgUrl = url;
		layer.originalImgUrl = url;
		layer.bgRemoved = skipAutoCutout && autoCutoutAiSubject;
		if (layer.name.startsWith('Imagem') || layer.promptHint) {
			layer.name = file.name.replace(/\.[^.]+$/, '').slice(0, 22);
		}
		if (autoCutoutAiSubject && !skipAutoCutout && token) {
			await toggleRemoveLayerBackground(layer);
		}
	}

	async function onUploadBackgroundFile(file: File | null) {
		if (!file) return;
		const safe = await resolveBrowserSafePreview(file, { maxDim: 1920, token });
		bgImageUrl = safe?.url ?? URL.createObjectURL(file);
		bgPromptLabel = file.name;
	}

	function openTopGallery() {
		if (selectedLayer?.kind === 'image') {
			stockGalleryTarget = selectedLayer.id;
		} else if (selectedId === 'background') {
			stockGalleryTarget = 'background';
		} else if (imageCount < 3) {
			stockGalleryTarget = 'new-image';
		} else {
			stockGalleryTarget = 'background';
		}
	}

	async function handleStockGallerySelected(file: File, meta: { backgroundRemoved: boolean }) {
		const target = stockGalleryTarget;
		if (target === 'background') {
			await onUploadBackgroundFile(file);
		} else if (target === 'new-image') {
			await addImageLayer(file, meta.backgroundRemoved);
		} else if (target) {
			const layer = layers.find((l): l is StudioImageLayer => l.id === target && l.kind === 'image');
			if (layer) await onReplaceLayerFile(layer, file, meta.backgroundRemoved);
		}
	}

	async function generateBackgroundWithAi(customPrompt?: string) {
		studioError = null;
		studioInfo = null;
		const query = (customPrompt ?? bgSearchPrompt).trim();
		if (!query) {
			studioError = 'Digite a cena desejada para o fundo.';
			return;
		}
		if (!token) {
			studioError = 'Faça login para gerar cenas com IA.';
			return;
		}
		bgSearchPrompt = query;
		generatingBg = true;
		try {
			const res = await api.generateAiLayerImage(token, {
				prompt: query,
				layerType: 'background',
				width: canvasW,
				height: canvasH,
				removeBackground: false,
				qualityTier: isPaidPlan ? aiQualityTier : 'draft'
			});
			bgImageUrl = res.blobUrl;
			bgPromptLabel = query;
			await appState.registerProjectModification('Cena de fundo IA', 'ai', 'background');
			studioInfo = `Cena de fundo gerada (${res.providerUsed})`;
			if (res.storageKey) {
				void api.saveLibraryItem(token, {
					category: 'thumbnails',
					folderName: 'Thumbnails',
					subFolder: 'Cenas IA',
					title: query.slice(0, 60),
					operationType: 'ai-background',
					changeDetails: `Fundo gerado com IA (${res.providerUsed}) · ${res.width}×${res.height} px`,
					sourceService: 'ai',
					thumbnailStorageKey: res.storageKey,
					assetStorageKey: res.storageKey,
					assetFileName: res.fileName,
					assetContentType: res.contentType,
					width: res.width,
					height: res.height
				}).catch(() => {});
			}
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			generatingBg = false;
		}
	}

	async function generateSubjectLayerWithAi(layer: StudioImageLayer) {
		studioError = null;
		studioInfo = null;
		const query = (layer.promptHint || layer.name || '').trim();
		if (!query) {
			studioError = 'Descreva o personagem ou objeto que deseja gerar/pesquisar para esta camada.';
			return;
		}
		if (!token) {
			studioError = 'Faça login para gerar imagens com IA.';
			return;
		}
		generatingLayerId = layer.id;
		try {
			const res = await api.generateAiLayerImage(token, {
				prompt: query,
				layerType: 'subject',
				width: 768,
				height: 768,
				removeBackground: autoCutoutAiSubject,
				qualityTier: isPaidPlan ? aiQualityTier : 'draft'
			});
			const generatedFile = new File([res.blob], res.fileName, { type: res.contentType });
			layer.file = generatedFile;
			layer.originalFile = generatedFile;
			layer.imgUrl = res.blobUrl;
			layer.originalImgUrl = res.blobUrl;
			layer.bgRemoved = res.backgroundRemoved;
			await appState.registerProjectModification(`Camada IA: ${layer.name}`, 'ai', layer.id);
			studioInfo = `Imagem gerada para "${layer.name}" (${res.providerUsed})`;
			if (res.storageKey) {
				void api.saveLibraryItem(token, {
					category: 'thumbnails',
					folderName: 'Thumbnails',
					subFolder: 'Personagens IA',
					title: layer.name,
					operationType: 'ai-subject',
					changeDetails: `Camada IA (${res.providerUsed})${res.backgroundRemoved ? ' · Fundo removido' : ''}`,
					sourceService: 'ai',
					thumbnailStorageKey: res.storageKey,
					assetStorageKey: res.storageKey,
					assetFileName: res.fileName,
					assetContentType: res.contentType,
					width: res.width,
					height: res.height
				}).catch(() => {});
			}
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			generatingLayerId = null;
		}
	}

	async function toggleRemoveLayerBackground(layer: StudioImageLayer) {
		studioError = null;
		const srcFile = layer.originalFile ?? layer.file;
		if (!srcFile) {
			studioError = 'Envie uma imagem para esta camada antes de remover o fundo.';
			return;
		}
		if (!layer.originalFile) {
			layer.originalFile = srcFile;
			layer.originalImgUrl = layer.imgUrl;
		}
		if (!token) {
			studioError = 'Faça login para remover o fundo com IA.';
			return;
		}

		layer.removingBg = true;
		try {
			const res = await api.removeBackgroundAi(token, srcFile);
			if (res.primary) {
				const transparentFile = new File([res.primary.blob], res.primary.fileName, {
					type: res.primary.contentType || 'image/png'
				});
				layer.cutoutFile = transparentFile;
				layer.cutoutImgUrl = res.primary.blobUrl;
				layer.file = transparentFile;
				layer.imgUrl = res.primary.blobUrl;
				layer.bgRemoved = true;
				await appState.registerProjectModification(`Remoção de fundo: ${layer.name}`, 'ai', layer.id, 2);
				studioInfo = appState.L(
					`Fundo removido com transparência real em "${layer.name}"! Use a caixa de seleção para alternar entre a versão sem fundo e a original.`,
					`Background removed on "${layer.name}"! Use the checkbox to toggle between cutout and original versions.`,
					`¡Fondo eliminado en "${layer.name}"! Usa la casilla para alternar entre la versión sin fondo y la original.`
				);
			}
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			layer.removingBg = false;
		}
	}

	function setThumbLayerBgVersion(layer: StudioImageLayer, useCutout: boolean) {
		if (useCutout && layer.cutoutFile && layer.cutoutImgUrl) {
			layer.file = layer.cutoutFile;
			layer.imgUrl = layer.cutoutImgUrl;
			layer.bgRemoved = true;
		} else if (!useCutout && layer.originalFile && layer.originalImgUrl) {
			layer.file = layer.originalFile;
			layer.imgUrl = layer.originalImgUrl;
			layer.bgRemoved = false;
		}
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

	function deleteLayer(id: string) {
		layers = layers.filter((l) => l.id !== id);
		if (selectedId === id) selectedId = layers[layers.length - 1]?.id ?? 'background';
	}

	let pinchSession: PinchSession = createIdlePinchSession();
	let snapCenterX = $state(false);
	let snapCenterY = $state(false);
	const detectDoubleTap = createDoubleTapDetector(300);

	function startDragLayer(layer: StudioLayer, e: PointerEvent) {
		if (pinchSession.active) return;
		e.stopPropagation();
		selectedId = layer.id;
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
		const target = layers.find((l) => l.id === selectedId) ?? layers[layers.length - 1];
		if (!target) return;
		selectedId = target.id;
		const s = beginPinchGesture(e, {
			x: target.x,
			y: target.y,
			size: target.kind === 'image' ? target.scale : target.fontSize,
			rotation: target.rotation,
			minSize: target.kind === 'image' ? 20 : 18,
			maxSize: target.kind === 'image' ? 220 : 150,
			allowRotate: true
		});
		if (s) pinchSession = s;
	}

	function onTouchMoveStage(e: TouchEvent) {
		if (!pinchSession.active || e.touches.length < 2) return;
		const upd = updatePinchGesture(e, pinchSession, stageEl);
		if (!upd) return;
		const target = layers.find((l) => l.id === selectedId);
		if (!target) return;
		target.x = upd.x;
		target.y = upd.y;
		target.rotation = upd.rotation;
		if (target.kind === 'image') target.scale = upd.size;
		else target.fontSize = upd.size;
	}

	function onTouchEndStage(e: TouchEvent) {
		if (e.touches.length < 2 && pinchSession.active) {
			pinchSession = createIdlePinchSession();
		}
	}

	function startResizeLayer(layer: StudioLayer, e: PointerEvent) {
		e.stopPropagation();
		e.preventDefault();
		if (!stageEl) return;
		selectedId = layer.id;
		interactionMode = 'resize';
		activeLayerId = layer.id;
		const rect = stageEl.getBoundingClientRect();
		dragCenterClientX = rect.left + (layer.x / 100) * rect.width;
		dragCenterClientY = rect.top + (layer.y / 100) * rect.height;
		dragStartDist = Math.max(16, Math.hypot(e.clientX - dragCenterClientX, e.clientY - dragCenterClientY));
		dragOrigSize = layer.kind === 'image' ? layer.scale : layer.fontSize;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function startRotateLayer(layer: StudioLayer, e: PointerEvent) {
		e.stopPropagation();
		e.preventDefault();
		if (!stageEl) return;
		selectedId = layer.id;
		interactionMode = 'rotate';
		activeLayerId = layer.id;
		const rect = stageEl.getBoundingClientRect();
		dragCenterClientX = rect.left + (layer.x / 100) * rect.width;
		dragCenterClientY = rect.top + (layer.y / 100) * rect.height;
		dragStartAngle = Math.atan2(e.clientY - dragCenterClientY, e.clientX - dragCenterClientX);
		dragOrigRotation = layer.rotation;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function onPointerMoveStage(e: PointerEvent) {
		if (!interactionMode || !activeLayerId || !stageEl) return;
		const layer = layers.find((l) => l.id === activeLayerId);
		if (!layer) return;

		if (interactionMode === 'move') {
			const rect = stageEl.getBoundingClientRect();
			const dxPct = ((e.clientX - dragStartX) / rect.width) * 100;
			const dyPct = ((e.clientY - dragStartY) / rect.height) * 100;
			const rawX = Math.max(0, Math.min(100, dragOrigX + dxPct));
			const rawY = Math.max(0, Math.min(100, dragOrigY + dyPct));
			const snapped = applyCenterSnap(rawX, rawY);
			layer.x = snapped.x;
			layer.y = snapped.y;
			snapCenterX = snapped.snappedX;
			snapCenterY = snapped.snappedY;
		} else if (interactionMode === 'resize') {
			const currDist = Math.max(12, Math.hypot(e.clientX - dragCenterClientX, e.clientY - dragCenterClientY));
			const factor = currDist / dragStartDist;
			if (layer.kind === 'image') {
				layer.scale = Math.round(Math.max(20, Math.min(220, dragOrigSize * factor)));
			} else {
				layer.fontSize = Math.round(Math.max(18, Math.min(150, dragOrigSize * factor)));
			}
		} else if (interactionMode === 'rotate') {
			const currAngle = Math.atan2(e.clientY - dragCenterClientY, e.clientX - dragCenterClientX);
			const deltaDeg = ((currAngle - dragStartAngle) * 180) / Math.PI;
			layer.rotation = Math.round(dragOrigRotation + deltaDeg);
		}
	}

	function endDragLayer() {
		interactionMode = null;
		activeLayerId = null;
		snapCenterX = false;
		snapCenterY = false;
	}

	async function loadImgElement(src: string): Promise<HTMLImageElement> {
		return new Promise((resolve, reject) => {
			const im = new Image();
			im.crossOrigin = 'anonymous';
			im.onload = () => resolve(im);
			im.onerror = reject;
			im.src = src;
		});
	}

	async function renderFinalComposition() {
		studioError = null;
		const canvas = document.createElement('canvas');
		canvas.width = canvasW;
		canvas.height = canvasH;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		// 1. Desenha camada de fundo
		if (bgImageUrl) {
			try {
				const bgImg = await loadImgElement(bgImageUrl);
				const adjBg = createAdjustedImageCanvas(bgImg, {
					brightness: bgBrightness,
					contrast: bgContrast,
					gamma: bgGamma
				});
				ctx.drawImage(adjBg, 0, 0, canvasW, canvasH);
			} catch {
				ctx.fillStyle = '#0B0F19';
				ctx.fillRect(0, 0, canvasW, canvasH);
			}
		} else {
			const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
			grad.addColorStop(0, '#0B0F19');
			grad.addColorStop(0.55, '#4F46E5');
			grad.addColorStop(1, '#06B6D4');
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, canvasW, canvasH);
		}

		// 2. Desenha camadas na ordem Z exata (0 = trás -> N = frente)
		for (const layer of layers) {
			if (!layer.visible) continue;
			ctx.save();
			const cx = (layer.x / 100) * canvasW;
			const cy = (layer.y / 100) * canvasH;
			ctx.translate(cx, cy);
			ctx.rotate((layer.rotation * Math.PI) / 180);

			if (layer.kind === 'image' && layer.imgUrl) {
				try {
					const im = await loadImgElement(layer.imgUrl);
					const adjIm = createAdjustedImageCanvas(im, {
						brightness: layer.brightness,
						contrast: layer.contrast,
						gamma: layer.gamma
					});
					const baseMax = Math.min(canvasW, canvasH) * 0.72;
					const ratio = Math.min(baseMax / im.naturalWidth, baseMax / im.naturalHeight);
					const drawW = im.naturalWidth * ratio * (layer.scale / 100);
					const drawH = im.naturalHeight * ratio * (layer.scale / 100);
					ctx.globalAlpha = layer.opacity / 100;
					if (layer.flipX) ctx.scale(-1, 1);
					if (layer.isFrame && layer.frameChildren?.length) {
						await drawClippedFrameChildren(ctx, drawW, drawH, layer.frameChildren, loadImgElement);
					}
					const imgCr = layer.cornerRadius ?? 0;
					if (imgCr > 0) {
						ctx.save();
						traceCornerPath(ctx, -drawW / 2, -drawH / 2, drawW, drawH, layer.cornerStyle, imgCr);
						ctx.clip();
						ctx.drawImage(adjIm, -drawW / 2, -drawH / 2, drawW, drawH);
						ctx.restore();
					} else {
						ctx.drawImage(adjIm, -drawW / 2, -drawH / 2, drawW, drawH);
					}
				} catch {
					// ignora imagem inválida
				}
			} else if (layer.kind === 'text' && layer.text.trim()) {
				const content = layer.uppercase ? layer.text.toUpperCase() : layer.text;
				const fSize = Math.round((layer.fontSize / 720) * canvasH);
				ctx.font = `800 ${fSize}px "${layer.fontFamily}", sans-serif`;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';

				const metrics = ctx.measureText(content);
				const padX = fSize * 0.42;
				const padY = fSize * 0.24;
				const boxW = metrics.width + padX * 2;
				const boxH = fSize + padY * 2;

				if (layer.preset === 'pill' || layer.preset === 'translucent') {
					const tcr = Math.max(0, Math.min(100, layer.cornerRadius ?? 25));
					ctx.save();
					ctx.fillStyle = layer.bgColor;
					ctx.globalAlpha = layer.preset === 'translucent' ? 0.65 : 1;
					traceCornerPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, layer.cornerStyle, tcr);
					ctx.fill();
					ctx.restore();
				}

				if (layer.preset === 'neon') {
					ctx.shadowColor = layer.bgColor;
					ctx.shadowBlur = fSize * 0.45;
				} else {
					ctx.shadowColor = 'rgba(0,0,0,0.65)';
					ctx.shadowBlur = fSize * 0.22;
					ctx.shadowOffsetY = fSize * 0.08;
				}

				if (layer.preset === 'impact' || layer.preset === 'classic') {
					ctx.lineWidth = Math.max(4, fSize * 0.12);
					ctx.strokeStyle = layer.strokeColor;
					ctx.lineJoin = 'round';
					ctx.strokeText(content, 0, 0);
				}

				ctx.fillStyle = layer.color;
				ctx.fillText(content, 0, 0);
			}

			ctx.restore();
		}

		const blob: Blob | null = await new Promise((resolve) => {
			appState.startGlobalLoading(
				appState.L('Finalizando sua Thumbnail...', 'Finalizing your Thumbnail...', 'Finalizando tu Miniatura...')
			);
			canvas.toBlob((b) => {
				appState.stopGlobalLoading();
				resolve(b);
			}, 'image/png', 0.96);
		});
		if (!blob) return;

		const blobUrl = URL.createObjectURL(blob);
		const fileName = `myimgtools_thumbnail_${canvasW}x${canvasH}.png`;
		const item = {
			fileName,
			contentType: 'image/png',
			blobUrl,
			blob,
			width: canvasW,
			height: canvasH,
			sizeBytes: blob.size,
			format: 'PNG'
		};

		onRenderPreview?.({
			title: appState.L(
				'Thumbnail em Camadas Pronta',
				'Layered Thumbnail Ready',
				'Miniatura en Capas Lista'
			),
			subtitle: `${canvasW} × ${canvasH} px · ${layers.length + 1} ${appState.L('camadas', 'layers', 'capas')} · ${(blob.size / 1024).toFixed(1)} KB`,
			primary: item,
			gallery: [item],
			zipDownload: null,
			rawMeta: {
				canvas: { width: canvasW, height: canvasH },
				aiPlan: lastPlan,
				layers: layers.map((l, idx) => ({ zIndex: idx + 1, kind: l.kind, name: l.name, visible: l.visible }))
			}
		});
	}
</script>

<svelte:window onpointerup={endDragLayer} />

<div class="central-studio">
	<!-- BOX DE PROJETOS DE THUMBNAIL (ADICIONAR NOVO, TÍTULO EDITÁVEL, SALVAR E CARREGAR EXISTENTE) -->
	<section class="thumb-projects-bar card" class:mobile-collapsed={!mobileHeaderExpanded}>
		<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem;">
			<div class="thumb-project-title-wrap">
				<label for="thumb-project-title" class="thumb-proj-label">
					📁 {appState.L('Projeto de Thumbnail', 'Thumbnail Project', 'Proyecto de Miniatura')}
				</label>
				<input
					id="thumb-project-title"
					type="text"
					class="thumb-proj-input"
					bind:value={projectTitle}
					placeholder={appState.L('Digite o título do projeto...', 'Enter project title...', 'Escribe el título del proyecto...')}
				/>
			</div>

			<div class="row-gap" style="flex-wrap: wrap;">
				<button type="button" class="btn btn-secondary" onclick={handleStartNewThumbnailProject}>
					➕ {appState.L('Novo Projeto', 'New Project', 'Nuevo Proyecto')}
				</button>
				<button
					type="button"
					class="btn btn-secondary"
					class:btn-loading={savingProject}
					disabled={savingProject}
					onclick={() => void handleSaveThumbnailProject()}
				>
					💾 {savingProject ? appState.L('Salvando...', 'Saving...', 'Guardando...') : appState.L('Salvar', 'Save', 'Guardar')}
				</button>
				<button
					type="button"
					class="btn"
					style="border: 1.5px dashed var(--brand-accent);"
					onclick={() => {
						void refreshSavedProjects();
						savedProjectsModalOpen = true;
					}}
				>
					📂 {appState.L('Carregar Projeto', 'Load Project', 'Cargar Proyecto')} ({savedProjects.length})
				</button>
			</div>
		</div>

		<div class="row-between" style="flex-wrap: wrap; gap: 0.5rem; margin-top: 0.65rem;">
			<span class="muted" style="font-size: 0.78rem;">
				{appState.L('Formato da Thumbnail:', 'Thumbnail Aspect Ratio:', 'Formato de la Miniatura:')}
			</span>
			<div class="ratio-group">
				<button
					type="button"
					class="cat-pill"
					class:active={canvasW === 1280 && canvasH === 720}
					onclick={() => switchCanvasRatio(1280, 720)}
				>
					YouTube 16:9
				</button>
				<button
					type="button"
					class="cat-pill"
					class:active={canvasW === 1080 && canvasH === 1920}
					onclick={() => switchCanvasRatio(1080, 1920)}
				>
					Reels 9:16
				</button>
				<button
					type="button"
					class="cat-pill"
					class:active={canvasW === 1080 && canvasH === 1080}
					onclick={() => switchCanvasRatio(1080, 1080)}
				>
					1:1
				</button>
			</div>
		</div>
	</section>

	{#if studioError}
		<div class="banner-err">⚠️ {studioError}</div>
	{/if}
	{#if studioInfo}
		<div class="banner-ok">✅ {studioInfo}</div>
	{/if}

	<!-- 2. WORKSPACE PRINCIPAL: MENU LATERAL DE CAMADAS/FERRAMENTAS + PALCO INTERATIVO -->
	<div class="studio-grid">
		<!-- PEQUENO MENU LATERAL CONTEXTUAL (CAMADAS + FERRAMENTAS DA CAMADA SELECIONADA) -->
		<aside class="studio-sidebar card">
			{#if editingFrameLayer}
				<FrameLayersPanel
					frameName={editingFrameLayer.name}
					bind:children={editingFrameLayer.frameChildren}
					bind:selectedChildId={selectedFrameChildId}
					onExit={() => (editingFrameId = null)}
					onOpenAddElement={() => openImageModal('elements', 'frame')}
				/>
			{:else}
			<!-- Box "Criar novo" com contorno para elementos que vão para as camadas -->
			<div class="create-new-box">
				<div class="create-new-label">{appState.L('Criar novo', 'Create new', 'Crear nuevo')}</div>
				<div class="quick-add-row">
					<button type="button" class="btn btn-secondary add-btn" disabled={imageCount >= 10} onclick={() => openImageModal('local', 'canvas')}>
						🖼️ + {appState.L('Imagem', 'Image', 'Imagen')} ({imageCount}/10)
					</button>
					<button type="button" class="btn btn-secondary add-btn" disabled={textCount >= 4} onclick={addTextLayer}>
						🔤 + {appState.L('Texto', 'Text', 'Texto')} ({textCount}/4)
					</button>
				</div>
			</div>

			<!-- LISTA DE CAMADAS EXPANSÍVEL COM ARRASTAR (MOUSE & TOQUE MOBILE) -->
			<div class="sidebar-block">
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
					<div class="layers-list">
						{#each [...layers].reverse() as layer, revIdx}
							{@const realIdx = layers.length - 1 - revIdx}
							<div
								class="layer-row"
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
									class="layer-select-btn"
									onclick={() => {
										selectedId = layer.id;
										if (layer.kind === 'image' && layer.isFrame) editingFrameId = layer.id;
									}}
								>
									<span class="layer-ico">{layer.kind === 'image' ? '🖼️' : '🔤'}</span>
									<span class="layer-name">{layer.name}{layer.kind === 'image' && layer.isFrame ? ` (${layer.frameChildren?.length ?? 0})` : ''}</span>
								</button>
								<div class="layer-mini-actions">
									<button
										type="button"
										title={appState.L('Mover para frente', 'Bring forward', 'Traer al frente')}
										disabled={realIdx === layers.length - 1}
										onclick={() => moveLayerOrder(layer.id, 1)}
									>
										↑
									</button>
									<button
										type="button"
										title={appState.L('Mover para trás', 'Send backward', 'Enviar atrás')}
										disabled={realIdx === 0}
										onclick={() => moveLayerOrder(layer.id, -1)}
									>
										↓
									</button>
									<button type="button" title={appState.L('Visibilidade', 'Visibility', 'Visibilidad')} onclick={() => (layer.visible = !layer.visible)}>
										{layer.visible ? '👁️' : '🚫'}
									</button>
									<button type="button" title={appState.t.layerDeleteTooltip} onclick={() => deleteLayer(layer.id)}>✕</button>
								</div>
							</div>
						{/each}

						<!-- Camada de Fundo fixa na base -->
						<div class="layer-row" class:selected={selectedId === 'background'}>
							<button type="button" class="layer-select-btn" onclick={() => (selectedId = 'background')}>
								<span class="layer-ico">🌄</span>
								<span class="layer-name">{appState.L('Fundo (Base)', 'Background (Base)', 'Fondo (Base)')}</span>
							</button>
						</div>
					</div>
				{/if}
			</div>

			<!-- INSPETOR CONTEXTUAL DA CAMADA CLICADA -->
			<div class="sidebar-block inspector">
				{#if selectedLayer?.kind === 'image'}
					<div class="block-title">🖼️ {appState.L('Editar Imagem', 'Edit Image', 'Editar Imagen')}</div>

					{#if selectedLayer.originalFile || selectedLayer.file || selectedLayer.imgUrl}
						<div style="display:flex; flex-direction:column; gap:0.45rem; margin-bottom: 0.65rem;">
							<button
								type="button"
								class="btn btn-secondary full"
								class:btn-loading={selectedLayer.removingBg}
								disabled={selectedLayer.removingBg}
								onclick={() => void toggleRemoveLayerBackground(selectedLayer)}
							>
								{selectedLayer.removingBg
									? `⏳ ${appState.L('Removendo fundo com IA...', 'Removing background with AI...', 'Quitando fondo con IA...')}`
									: `✂️ ${appState.L('Remover Fundo com IA', 'Remove Background with AI', 'Quitar Fondo con IA')}`}
							</button>

							{#if selectedLayer.cutoutFile && selectedLayer.originalFile}
								<label class="check-row" style="font-size: 0.8rem; font-weight: 600;">
									<input
										type="checkbox"
										checked={selectedLayer.bgRemoved}
										style="width:auto;"
										onchange={(e) => setThumbLayerBgVersion(selectedLayer, (e.currentTarget as HTMLInputElement).checked)}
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
						</div>
					{:else}
						<div class="row-gap" style="margin-bottom: 0.5rem;">
							<label class="btn full" style="text-align: center; cursor: pointer;">
								{appState.t.localShortBtn}
								<input
									type="file"
									accept={UNIVERSAL_IMAGE_ACCEPT}
									class="hidden-file"
									onchange={(e) => {
										void onReplaceLayerFile(selectedLayer, (e.currentTarget as HTMLInputElement).files?.[0] ?? null);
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
						<div style="display:flex; flex-direction:column; gap:0.35rem; margin: 0.45rem 0;">
							<button type="button" class="btn btn-secondary full" onclick={() => (editingFrameId = selectedLayer.id)}>
								📂 {appState.L('Editar Camadas da Moldura', 'Edit Frame Layers', 'Editar Capas del Marco')} ({selectedLayer.frameChildren?.length ?? 0})
							</button>
						</div>
					{/if}

					{#if selectedLayer.file && onOpenGimpEditor}
						<div class="row-gap" style="margin-bottom: 0.65rem;">
							<button
								type="button"
								class="btn full"
								onclick={() =>
									onOpenGimpEditor(selectedLayer.file!, (edited) => {
										selectedLayer.file = edited;
										selectedLayer.imgUrl = URL.createObjectURL(edited);
									})}
							>
								✂️ {appState.L('Recortar no Editor', 'Crop in Editor', 'Recortar en el Editor')}
							</button>
						</div>
					{/if}

					<div class="align-row">
						<button type="button" class="mini-pill" onclick={() => (selectedLayer.x = 24)}>⬅️ {appState.L('Esq', 'Left', 'Izq')}</button>
						<button type="button" class="mini-pill" onclick={() => (selectedLayer.x = 50)}>↔️ {appState.L('Centro', 'Center', 'Centro')}</button>
						<button type="button" class="mini-pill" onclick={() => (selectedLayer.x = 76)}>➡️ {appState.L('Dir', 'Right', 'Der')}</button>
						<button type="button" class="mini-pill" onclick={() => (selectedLayer.flipX = !selectedLayer.flipX)}>
							⇄ {appState.L('Espelhar', 'Flip', 'Voltear')}
						</button>
					</div>

					<div class="slider-field">
						<label>{appState.L('Tamanho', 'Size', 'Tamaño')}: <strong>{selectedLayer.scale}%</strong></label>
						<input type="range" min="20" max="200" bind:value={selectedLayer.scale} />
					</div>
					<div class="slider-field">
						<label>{appState.L('Rotação', 'Rotation', 'Rotación')}: <strong>{selectedLayer.rotation}°</strong></label>
						<input type="range" min="-180" max="180" bind:value={selectedLayer.rotation} />
					</div>

					<div class="field" style="margin-top: 0.4rem;">
						<label>{appState.L('Estilo de Suavização', 'Corner Style', 'Estilo de Esquinas')}</label>
						<select
							value={selectedLayer.cornerStyle ?? 'rounded'}
							onchange={(e) => (selectedLayer.cornerStyle = (e.currentTarget as HTMLSelectElement).value as CornerStyle)}
						>
							{#each CORNER_STYLE_OPTIONS as opt}
								<option value={opt.id}>{appState.L(opt.labelPt, opt.labelEn, opt.labelEs)}</option>
							{/each}
						</select>
					</div>
					<div class="slider-field">
						<label>{appState.L('Suavização de Cantos', 'Corner Smoothness', 'Suavizado de Esquinas')}: <strong>{selectedLayer.cornerRadius ?? 0}%</strong></label>
						<input type="range" min="0" max="100" bind:value={selectedLayer.cornerRadius} />
					</div>
					<div class="slider-field">
						<label>{appState.L('Opacidade', 'Opacity', 'Opacidad')}: <strong>{selectedLayer.opacity}%</strong></label>
						<input type="range" min="15" max="100" bind:value={selectedLayer.opacity} />
					</div>

					<div style="margin-top: 0.55rem;">
						<ToneAdjustmentsPanel
							bind:brightness={selectedLayer.brightness}
							bind:contrast={selectedLayer.contrast}
							bind:gamma={selectedLayer.gamma}
							compact
						/>
					</div>

					<button
						type="button"
						class="btn full"
						style="margin-top: 0.6rem; border-color: var(--danger); color: var(--danger);"
						onclick={() => deleteLayer(selectedLayer.id)}
					>
						🗑️ {appState.L('Excluir esta camada', 'Delete this layer', 'Eliminar esta capa')}
					</button>
				{:else if selectedLayer?.kind === 'text'}
					<div class="block-title">🔤 {appState.L('Texto Estilo Reels', 'Reels-Style Text', 'Texto Estilo Reels')}</div>

					<div class="field">
						<label>{appState.L('Conteúdo do Texto', 'Text Content', 'Contenido del Texto')}</label>
						<input type="text" bind:value={selectedLayer.text} />
					</div>

					<!-- Presets estilo Instagram Reels -->
					<div class="reels-presets">
						{#each [
							{ id: 'impact', label: appState.L('Impacto', 'Impact', 'Impacto') },
							{ id: 'pill', label: appState.L('Tarja', 'Pill', 'Etiqueta') },
							{ id: 'translucent', label: appState.L('Translúcido', 'Translucent', 'Translúcido') },
							{ id: 'neon', label: 'Neon' },
							{ id: 'classic', label: appState.L('Clássico', 'Classic', 'Clásico') }
						] as p}
							<button
								type="button"
								class="mini-pill"
								class:active={selectedLayer.preset === p.id}
								onclick={() => (selectedLayer.preset = p.id as ReelsPreset)}
							>
								{p.label}
							</button>
						{/each}
					</div>

					<div class="field" style="margin-top: 0.5rem;">
						<label>{appState.L('Fonte', 'Font', 'Fuente')}</label>
						<select bind:value={selectedLayer.fontFamily}>
							<option value="Plus Jakarta Sans">Plus Jakarta Sans ({appState.L('Moderno', 'Modern', 'Moderno')})</option>
							<option value="Impact">Impact (YouTube / Reels)</option>
							<option value="Inter">Inter ({appState.L('Limpo', 'Clean', 'Limpio')})</option>
							<option value="Georgia">Georgia (Editorial)</option>
							<option value="JetBrains Mono">JetBrains Mono (Tech)</option>
						</select>
					</div>

					<div class="slider-field">
						<label>{appState.L('Tamanho', 'Size', 'Tamaño')}: <strong>{selectedLayer.fontSize}px</strong></label>
						<input type="range" min="24" max="130" bind:value={selectedLayer.fontSize} />
					</div>

					<div class="slider-field">
						<label>{appState.L('Rotação', 'Rotation', 'Rotación')}: <strong>{selectedLayer.rotation}°</strong></label>
						<input type="range" min="-180" max="180" bind:value={selectedLayer.rotation} />
					</div>

					<div class="field" style="margin-top: 0.4rem;">
						<label>{appState.L('Estilo de Suavização', 'Corner Style', 'Estilo de Esquinas')}</label>
						<select
							value={selectedLayer.cornerStyle ?? 'rounded'}
							onchange={(e) => (selectedLayer.cornerStyle = (e.currentTarget as HTMLSelectElement).value as CornerStyle)}
						>
							{#each CORNER_STYLE_OPTIONS as opt}
								<option value={opt.id}>{appState.L(opt.labelPt, opt.labelEn, opt.labelEs)}</option>
							{/each}
						</select>
					</div>
					<div class="slider-field">
						<label>{appState.L('Suavização de Cantos', 'Corner Smoothness', 'Suavizado de Esquinas')}: <strong>{selectedLayer.cornerRadius ?? 25}%</strong></label>
						<input type="range" min="0" max="100" bind:value={selectedLayer.cornerRadius} />
					</div>

					<button
						type="button"
						class="btn full"
						style="margin: 0.45rem 0; border-color: var(--danger); color: var(--danger);"
						onclick={() => deleteLayer(selectedLayer.id)}
					>
						🗑️ {appState.L('Excluir este texto', 'Delete this text', 'Eliminar este texto')}
					</button>

					<div class="color-swatches">
						<span class="muted" style="font-size: 0.74rem;">{appState.L('Cor do texto:', 'Text color:', 'Color del texto:')}</span>
						<ColorPalettePicker bind:value={selectedLayer.color} />
					</div>

					<div class="color-swatches" style="margin-top: 0.45rem;">
						<span class="muted" style="font-size: 0.74rem;">{appState.L('Cor da tarja / brilho:', 'Highlight / glow color:', 'Color de etiqueta / brillo:')}</span>
						<ColorPalettePicker bind:value={selectedLayer.bgColor} allowTransparent />
					</div>

					<div class="thumb-check-stack-row">
						<label class="thumb-check-stack">
							<input type="checkbox" bind:checked={selectedLayer.uppercase} />
							<span>{appState.L('MAIÚSCULAS', 'UPPERCASE', 'MAYÚSCULAS')}</span>
						</label>
					</div>
				{:else if selectedId === 'background'}
					<div class="block-title">🌄 {appState.L('Camada de Fundo (Cena IA)', 'Background Layer (AI Scene)', 'Capa de Fondo (Escena IA)')}</div>

					<!-- Pesquisa / Geração direta de cena realista com IA -->
					<div class="ai-layer-box">
						<div class="field" style="margin-bottom: 0.45rem;">
							<label>🔍 {appState.L('Pesquisar / Gerar Cena com IA', 'Search / Generate AI Scene', 'Buscar / Generar Escena con IA')}</label>
							<AutoGrowPromptBox
								compact
								minRows={2}
								placeholder={appState.L('Descreva o cenário de fundo desejado com detalhes...', 'Describe the desired background scene in detail...', 'Describe el escenario de fondo deseado con detalle...')}
								bind:value={bgSearchPrompt}
							/>
						</div>
						<button
							type="button"
							class="btn btn-secondary full"
							class:btn-loading={generatingBg}
							disabled={generatingBg}
							onclick={() => generateBackgroundWithAi()}
						>
							{generatingBg
								? appState.L('Gerando cena com IA...', 'Generating scene with AI...', 'Generando escena con IA...')
								: appState.L('✨ Gerar Cena de Fundo com IA', '✨ Generate Background Scene with AI', '✨ Generar Escena de Fondo con IA')}
						</button>
						<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>

						<div class="reels-presets" style="margin-top: 0.5rem; margin-bottom: 0;">
							{#each [
								{ l: appState.L('💥 Explosão', '💥 Explosion', '💥 Explosión'), p: 'Cinematic fiery explosion with dramatic sparks and smoke' },
								{ l: appState.L('🏟️ Estádio', '🏟️ Stadium', '🏟️ Estadio'), p: 'Packed football stadium at night with bright floodlights' },
								{ l: '🌃 Cyberpunk', p: 'Futuristic cyberpunk city at night with indigo and cyan neon lights' },
								{ l: appState.L('🍕 Pizzaria', '🍕 Pizzeria', '🍕 Pizzería'), p: 'Artisanal Italian pizzeria kitchen with glowing wood-fired oven' }
							] as scene}
								<button
									type="button"
									class="mini-pill"
									disabled={generatingBg}
									onclick={() => generateBackgroundWithAi(scene.p)}
								>
									{scene.l}
								</button>
							{/each}
						</div>
					</div>

					<label class="btn full" style="margin-bottom: 0.65rem;">
						📤 {appState.L('Enviar Foto de Fundo do Computador', 'Upload Background Photo from Device', 'Subir Foto de Fondo desde tu Equipo')}
						<input
							type="file"
							accept={UNIVERSAL_IMAGE_ACCEPT}
							class="hidden-file"
							onchange={(e) => onUploadBackgroundFile((e.currentTarget as HTMLInputElement).files?.[0] ?? null)}
						/>
					</label>

					<div class="row-gap" style="margin-bottom: 0.55rem;">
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
						<button
							type="button"
							class="btn full"
							style="margin-top: 0.45rem; border-color: var(--danger); color: var(--danger);"
							onclick={() => (bgImageUrl = null)}
						>
							🗑️ {appState.L('Apagar Fundo', 'Clear Background', 'Borrar Fondo')}
						</button>
						<div style="margin: 0.55rem 0;">
							<ToneAdjustmentsPanel
								bind:brightness={bgBrightness}
								bind:contrast={bgContrast}
								bind:gamma={bgGamma}
								title={appState.L('Luz & Cor do Fundo', 'Background Light & Color', 'Luz y Color del Fondo')}
								compact
							/>
						</div>
					{/if}

					<details class="muted" style="font-size: 0.78rem;">
						<summary style="cursor: pointer; margin-bottom: 0.45rem;">{appState.L('Gradientes rápidos (opcional)', 'Quick gradients (optional)', 'Degradados rápidos (opcional)')}</summary>
						<div class="grad-grid">
							{#each BG_GRADIENTS as g}
								<button
									type="button"
									class="grad-btn"
									style="background:{g.css};"
									onclick={() => {
										bgImageUrl = null;
										bgGradient = g.css;
										bgPromptLabel = g.name;
									}}
								>
									{g.name}
								</button>
							{/each}
						</div>
					</details>
				{/if}
			</div>
			{/if}
		</aside>

		<!-- PALCO INTERATIVO (CANVAS WYSIWYG ARRASTÁVEL) -->
		<section class="studio-stage-wrap card">
			<div class="row-between" style="margin-bottom: 0.75rem;">
				<span class="badge mono">{canvasW} × {canvasH} px · {appState.L('Clique e arraste qualquer camada', 'Click and drag any layer', 'Haz clic y arrastra cualquier capa')}</span>
				<button type="button" class="btn btn-primary desktop-only-finalize-btn" onclick={renderFinalComposition}>
					🖼️ {appState.L('Finalizar & Pré-visualizar', 'Finish & Preview', 'Finalizar y Previsualizar')}
				</button>
			</div>

			<div class="mobile-gesture-hint">
				🤏 {appState.L('Pinça: tamanho', 'Pinch: resize', 'Pellizco: tamaño')} · 🔄 {appState.L('2 dedos: girar', '2 fingers: rotate', '2 dedos: rotar')} · ✋ {appState.L('Arraste: mover', 'Drag: move', 'Arrastra: mover')} · 👆2× {appState.L('Centralizar', 'Center', 'Centrar')}
			</div>
			<div class="stage-viewport">
				<div
					bind:this={stageEl}
					class="layer-stage ratio-{stageOrientation}"
					style="aspect-ratio: {canvasW} / {canvasH}; --stage-ratio: {canvasW / canvasH}; background: {bgImageUrl ? '#0b0f19' : bgGradient};"
					role="application"
					aria-label="Palco de Camadas"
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
						<filter id="thumb-bg-gamma" color-interpolation-filters="sRGB">
							<feComponentTransfer>
								<feFuncR type="gamma" amplitude="1" exponent={1 / Math.max(0.2, bgGamma)} offset="0" />
								<feFuncG type="gamma" amplitude="1" exponent={1 / Math.max(0.2, bgGamma)} offset="0" />
								<feFuncB type="gamma" amplitude="1" exponent={1 / Math.max(0.2, bgGamma)} offset="0" />
							</feComponentTransfer>
						</filter>
						{#each layers as l (l.id)}
							{#if l.kind === 'image'}
								<filter id="thumb-gamma-{l.id}" color-interpolation-filters="sRGB">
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

				{#if bgImageUrl}
					<img
						src={bgImageUrl}
						alt="Background"
						class="stage-bg-img"
						style="filter: {buildToneCssFilter({ brightness: bgBrightness, contrast: bgContrast, gamma: bgGamma }, 'thumb-bg-gamma')};"
						draggable="false"
					/>
				{/if}

				{#each layers as layer, layerIdx (layer.id)}
					{#if layer.visible}
						{#if layer.kind === 'image'}
							<div
								class="stage-item stage-image-item"
								class:selected={selectedId === layer.id}
								class:is-interacting={interactionMode !== null && activeLayerId === layer.id}
								style="left:{layer.x}%; top:{layer.y}%; z-index: {10 + layerIdx}; transform: translate(-50%, -50%) rotate({layer.rotation}deg) scale({layer.scale / 100}); opacity: {layer.opacity / 100};"
								role="button"
								tabindex="0"
								onpointerdown={(e) => startDragLayer(layer, e)}
								onclick={(e) => e.stopPropagation()}
							>
								{#if layer.imgUrl}
									<div class="thumb-frame-shell">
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
															style="left:{fc.x}%; top:{fc.y}%; color:{fc.color || '#FFFFFF'}; font-family:'{fc.fontFamily || 'Plus Jakarta Sans'}',sans-serif; font-size: clamp(10px, {(fc.fontSize ?? 16) * 0.14}vw, 32px); opacity:{(fc.opacity ?? 100) / 100}; transform: translate(-50%,-50%) rotate({fc.rotation ?? 0}deg) scale({(fc.scale ?? 100) / 100});"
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
											class="layer-img-el"
											class:flip-x={layer.flipX}
											style="position: relative; z-index: 2; {buildCornerCss(layer.cornerStyle, layer.cornerRadius)} filter: {buildToneCssFilter({ brightness: layer.brightness, contrast: layer.contrast, gamma: layer.gamma }, `thumb-gamma-${layer.id}`)};"
											draggable="false"
										/>
									</div>
								{:else}
									<div class="placeholder-slot">
										<span>🖼️</span>
										<strong>{layer.name}</strong>
										<small>{layer.promptHint || 'Gere com IA ou suba uma foto no menu lateral'}</small>
									</div>
								{/if}

								{#if selectedId === layer.id}
									<div class="box-top-actions">
										<button
											type="button"
											class="box-rotate"
											title={appState.t.layerRotateTooltip}
											aria-label={appState.t.layerRotateTooltip}
											onpointerdown={(e) => startRotateLayer(layer, e)}
										>
											↻
										</button>
										<button
											type="button"
											class="box-delete"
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
									<div class="box-handle nw" title="Redimensionar" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
									<div class="box-handle ne" title="Redimensionar" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
									<div class="box-handle sw" title="Redimensionar" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
									<div class="box-handle se" title="Redimensionar" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
								{/if}
							</div>
						{:else}
							{@const thumbCr = layer.cornerRadius ?? 25}
							<div
								class="stage-item stage-text-item preset-{layer.preset}"
								class:selected={selectedId === layer.id}
								class:is-interacting={interactionMode !== null && activeLayerId === layer.id}
								style="left:{layer.x}%; top:{layer.y}%; z-index: {10 + layerIdx}; transform: translate(-50%, -50%) rotate({layer.rotation}deg); font-family: '{layer.fontFamily}', sans-serif; font-size: clamp(16px, {layer.fontSize / 16}vw, {layer.fontSize * 0.72}px); color: {layer.color}; --pill-bg: {layer.bgColor}; --stroke-c: {layer.strokeColor}; {buildCornerCss(layer.cornerStyle, thumbCr)}"
								role="button"
								tabindex="0"
								onpointerdown={(e) => startDragLayer(layer, e)}
								onclick={(e) => e.stopPropagation()}
							>
								{layer.uppercase ? layer.text.toUpperCase() : layer.text}

								{#if selectedId === layer.id}
									<div class="box-top-actions">
										<button
											type="button"
											class="box-rotate"
											title={appState.t.layerRotateTooltip}
											aria-label={appState.t.layerRotateTooltip}
											onpointerdown={(e) => startRotateLayer(layer, e)}
										>
											↻
										</button>
										<button
											type="button"
											class="box-delete"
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
									<div class="box-handle nw" title="Redimensionar texto" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
									<div class="box-handle ne" title="Redimensionar texto" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
									<div class="box-handle sw" title="Redimensionar texto" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
									<div class="box-handle se" title="Redimensionar texto" onpointerdown={(e) => startResizeLayer(layer, e)}></div>
								{/if}
							</div>
						{/if}
					{/if}
				{/each}
				</div>
			</div>
		</section>
	</div>

	<div class="mobile-bottom-finalize-bar">
		<button type="button" class="btn btn-primary full" style="padding: 0.9rem;" onclick={renderFinalComposition}>
			🖼️ {appState.L('Finalizar & Pré-visualizar', 'Finish & Preview', 'Finalizar y Previsualizar')}
		</button>
	</div>
</div>

<StockGalleryModal
	open={stockGalleryTarget !== null}
	{token}
	bind:removeBackground={autoCutoutAiSubject}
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
				void onUploadBackgroundFile(picked);
			} else if (target) {
				const layer = layers.find((l): l is StudioImageLayer => l.id === target && l.kind === 'image');
				if (layer) void onReplaceLayerFile(layer, picked);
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

<SavedProjectsModal
	bind:open={savedProjectsModalOpen}
	title={appState.L('Projetos Salvos — Thumbnails', 'Saved Projects — Thumbnails', 'Proyectos Guardados — Miniaturas')}
	projects={savedProjects}
	onLoad={handleLoadThumbnailProject}
	onDelete={handleDeleteSavedThumbnailProject}
/>

<style>
	.thumb-check-stack-row {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		margin-top: 0.55rem;
	}
	.thumb-check-stack {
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
	.thumb-check-stack input[type='checkbox'] {
		width: 16px;
		height: 16px;
		margin: 0;
		cursor: pointer;
	}
	.thumb-frame-shell {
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
	.thumb-projects-bar {
		padding: 0.95rem 1.1rem;
	}
	.thumb-project-title-wrap {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex: 1;
		min-width: 220px;
		flex-wrap: wrap;
	}
	.thumb-proj-label {
		font-size: 0.86rem;
		font-weight: 800;
		white-space: nowrap;
	}
	.thumb-proj-input {
		flex: 1;
		min-width: 180px;
		max-width: 340px;
		padding: 0.45rem 0.72rem;
		font-size: 0.86rem;
		font-weight: 700;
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
	.central-studio {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		min-width: 0;
		max-width: 100%;
		container-type: inline-size;
		container-name: central-studio;
	}

	.hidden-file {
		display: none;
	}

	.prompt-input-row {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.quality-select {
		width: fit-content;
		max-width: 100%;
		min-width: 210px;
		font-weight: 700;
	}

	.ratio-group {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.studio-grid {
		display: grid;
		grid-template-columns: 315px 1fr;
		gap: 1rem;
		align-items: start;
	}

	.studio-sidebar {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		padding: 0.95rem;
	}

	.quick-add-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}

	.add-btn {
		font-size: 0.78rem;
		padding: 0.5rem 0.55rem;
		text-align: center;
	}

	.add-btn.disabled {
		opacity: 0.5;
		pointer-events: none;
	}

	.sidebar-block {
		border-top: 1px solid var(--border);
		padding-top: 0.75rem;
	}

	.block-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.84rem;
		margin-bottom: 0.55rem;
	}

	.layers-list {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.layer-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem;
		padding: 0.32rem 0.45rem;
		border-radius: 9px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}

	.layer-row.selected {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface));
	}

	.layer-select-btn {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		border: none;
		background: transparent;
		color: var(--text);
		font-size: 0.8rem;
		font-weight: 600;
		text-align: left;
		padding: 0.15rem 0;
	}

	.layer-name {
		white-space: normal;
		overflow-wrap: anywhere;
		word-break: break-word;
		line-height: 1.28;
		text-align: left;
		min-width: 0;
	}

	.layer-mini-actions {
		display: flex;
		gap: 2px;
	}

	.layer-mini-actions button {
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		border-radius: 6px;
		width: 24px;
		height: 24px;
		font-size: 0.72rem;
		display: grid;
		place-items: center;
	}

	.layer-mini-actions button:disabled {
		opacity: 0.35;
	}

	.hint-chip {
		font-size: 0.75rem;
		padding: 0.45rem 0.6rem;
		border-radius: 8px;
		background: color-mix(in srgb, var(--brand-accent) 14%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--brand-accent) 40%, transparent);
		margin-bottom: 0.6rem;
	}

	.align-row,
	.reels-presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin-bottom: 0.55rem;
	}

	.mini-pill {
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		border-radius: 8px;
		padding: 0.3rem 0.55rem;
		font-size: 0.74rem;
		font-weight: 600;
	}

	.mini-pill.active {
		background: var(--brand-gradient);
		color: #ffffff;
		border-color: transparent;
	}

	.slider-field {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		margin-bottom: 0.5rem;
		font-size: 0.78rem;
	}

	.swatch-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-top: 0.25rem;
	}

	.swatch {
		width: 24px;
		height: 24px;
		border-radius: 999px;
		border: 2px solid var(--border);
	}

	.swatch.active {
		border-color: var(--brand-accent);
		transform: scale(1.15);
	}

	.check-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.8rem;
		font-weight: 600;
	}

	.grad-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}

	.grad-btn {
		border: 1px solid rgba(255, 255, 255, 0.2);
		color: #ffffff;
		border-radius: 10px;
		padding: 0.55rem 0.4rem;
		font-size: 0.74rem;
		font-weight: 700;
		text-shadow: 0 1px 4px rgba(0, 0, 0, 0.65);
	}

	/* PALCO INTERATIVO FLUIDO (16:9, REELS 9:16, 1:1 — OBEDECE SEMPRE ÀS LATERAIS) */
	.studio-stage-wrap {
		padding: 0.85rem;
		min-width: 0;
		max-width: 100%;
		overflow: hidden;
	}

	.stage-viewport {
		width: 100%;
		max-width: 100%;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.6rem;
		border-radius: 16px;
		background: color-mix(in srgb, var(--surface-2) 85%, transparent);
		border: 1px dashed var(--border);
		overflow: hidden;
	}

	.layer-stage {
		position: relative;
		width: min(100%, calc(var(--stage-max-h, 62dvh) * var(--stage-ratio, 1.777)));
		max-width: 100%;
		height: auto;
		border-radius: 14px;
		overflow: hidden;
		border: 1px solid var(--border);
		box-shadow: 0 18px 42px rgba(0, 0, 0, 0.34);
		user-select: none;
		touch-action: pan-y;
		transition:
			width 0.32s cubic-bezier(0.22, 1, 0.36, 1),
			aspect-ratio 0.32s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.layer-stage.ratio-landscape {
		width: min(100%, 780px);
	}

	.layer-stage.ratio-portrait {
		--stage-max-h: min(580px, 64dvh);
	}

	.layer-stage.ratio-square {
		--stage-max-h: min(490px, 62dvh);
	}

	.stage-bg-img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}

	.stage-item {
		position: absolute;
		cursor: grab;
		padding: 4px;
		border-radius: 8px;
		border: 2px solid transparent;
		transition:
			left 0.36s cubic-bezier(0.22, 1, 0.36, 1),
			top 0.36s cubic-bezier(0.22, 1, 0.36, 1),
			transform 0.36s cubic-bezier(0.22, 1, 0.36, 1),
			font-size 0.3s ease;
	}

	.stage-item.is-interacting {
		transition: none;
	}

	.stage-item:active {
		cursor: grabbing;
	}

	.stage-item.selected {
		border-color: #06b6d4;
		box-shadow: 0 0 0 2px rgba(6, 182, 212, 0.35);
	}

	/* Alças de redimensionamento e rotação no contorno (estilo GIMP / Canva) */
	.box-handle {
		position: absolute;
		width: 14px;
		height: 14px;
		border-radius: 4px;
		background: #ffffff;
		border: 2.5px solid #4f46e5;
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
		z-index: 10;
	}

	.box-handle.nw {
		top: -8px;
		left: -8px;
		cursor: nwse-resize;
	}
	.box-handle.ne {
		top: -8px;
		right: -8px;
		cursor: nesw-resize;
	}
	.box-handle.sw {
		bottom: -8px;
		left: -8px;
		cursor: nesw-resize;
	}
	.box-handle.se {
		bottom: -8px;
		right: -8px;
		cursor: nwse-resize;
	}

	.box-top-actions {
		position: absolute;
		top: -36px;
		left: 50%;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 6px;
		z-index: 12;
	}

	.box-rotate,
	.box-delete {
		width: 26px;
		height: 26px;
		padding: 0;
		border-radius: 999px;
		color: #ffffff;
		border: 2px solid #ffffff;
		font-size: 13px;
		font-weight: 800;
		display: grid;
		place-items: center;
		box-shadow: 0 3px 8px rgba(0, 0, 0, 0.4);
	}

	.box-rotate {
		background: #4f46e5;
		cursor: grab;
	}

	.box-delete {
		background: #dc2626;
		cursor: pointer;
		font-size: 12px;
	}

	.box-delete:hover {
		background: #b91c1c;
		transform: scale(1.08);
	}

	.ai-layer-box {
		padding: 0.65rem;
		border-radius: 10px;
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 32%, var(--border));
		margin-bottom: 0.65rem;
	}

	.layer-img-el {
		display: block;
		max-width: 320px;
		max-height: 300px;
		object-fit: contain;
		pointer-events: none;
	}

	.layer-img-el.flip-x {
		transform: scaleX(-1);
	}

	.placeholder-slot {
		width: 190px;
		padding: 0.9rem;
		border-radius: 12px;
		border: 2px dashed rgba(255, 255, 255, 0.7);
		background: rgba(11, 15, 25, 0.68);
		color: #ffffff;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		font-size: 0.82rem;
	}

	.placeholder-slot small {
		font-size: 0.7rem;
		opacity: 0.85;
	}

	.stage-text-item {
		font-weight: 800;
		white-space: nowrap;
		line-height: 1.1;
		text-align: center;
		padding: 0.2em 0.45em;
	}

	.stage-text-item.preset-impact {
		-webkit-text-stroke: 2px var(--stroke-c);
		text-shadow: 0 6px 16px rgba(0, 0, 0, 0.72);
	}

	.stage-text-item.preset-pill {
		background: var(--pill-bg);
		border-radius: 14px;
		box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
	}

	.stage-text-item.preset-translucent {
		background: color-mix(in srgb, var(--pill-bg) 62%, transparent);
		backdrop-filter: blur(6px);
		border-radius: 14px;
	}

	.stage-text-item.preset-neon {
		text-shadow: 0 0 12px var(--pill-bg), 0 0 28px var(--pill-bg);
	}

	.stage-text-item.preset-classic {
		text-shadow: 0 3px 10px rgba(0, 0, 0, 0.75);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
		margin-bottom: 0.55rem;
	}

	.field label {
		font-size: 0.76rem;
		font-weight: 600;
		color: var(--text-muted);
	}

	.full {
		width: 100%;
	}

	.row-between {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.65rem;
	}

	.row-gap {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.cat-pill {
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text-muted);
		border-radius: 999px;
		padding: 0.34rem 0.75rem;
		font-size: 0.76rem;
		font-weight: 600;
	}

	.cat-pill.active {
		background: var(--brand-gradient);
		color: #ffffff;
		border-color: transparent;
	}

	.banner-err,
	.banner-ok {
		padding: 0.65rem 0.9rem;
		border-radius: 10px;
		font-size: 0.85rem;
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

	@container central-studio (max-width: 820px) {
		.studio-grid {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.75rem;
		}
		.studio-stage-wrap {
			order: -1;
			padding: 0.45rem;
		}
		.stage-viewport {
			padding: 0.3rem;
			border-radius: 12px;
		}
		.layer-stage.ratio-portrait,
		.layer-stage.ratio-square {
			--stage-max-h: 54dvh;
		}
		.studio-sidebar {
			width: 100%;
			max-width: 100%;
			min-width: 0;
		}
	}

	@media (max-width: 1180px) {
		.studio-grid {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.75rem;
		}
		.studio-stage-wrap {
			order: -1;
			padding: 0.45rem;
		}
		.stage-viewport {
			padding: 0.3rem;
		}
		.layer-stage.ratio-portrait,
		.layer-stage.ratio-square {
			--stage-max-h: 54dvh;
		}
		.quality-select {
			width: 100%;
		}
		.ratio-group {
			flex-wrap: nowrap;
			overflow-x: auto;
			-webkit-overflow-scrolling: touch;
			max-width: 100%;
			padding-bottom: 0.2rem;
		}
		.ratio-group > * {
			flex-shrink: 0;
		}
		.layer-stage,
		.stage-item,
		.box-handle {
			touch-action: none;
			user-select: none;
			-webkit-user-select: none;
		}
		.box-handle {
			width: 24px;
			height: 24px;
		}
	}
	.layer-stage {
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
	@media (max-width: 900px), (pointer: coarse) {
		.mobile-gesture-hint {
			display: block;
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
	.layer-row.is-dragging-row {
		opacity: 0.55;
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
	}
	.layer-row.drag-over-row {
		border-color: var(--brand-accent);
		box-shadow: 0 -2px 0 0 var(--brand-accent);
	}
	.mobile-bottom-finalize-bar {
		display: none;
	}
	@media (max-width: 900px) {
		.thumb-projects-bar.mobile-collapsed {
			display: none;
		}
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
