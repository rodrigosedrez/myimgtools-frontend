<script lang="ts">
	import { onMount } from 'svelte';
	import { api, toUserSafeError, type ProcessedPreviewResult } from '$lib/api';
	import AutoGrowPromptBox from '$lib/components/AutoGrowPromptBox.svelte';
	import ImageAndElementsModal, { type ImageElementsTab } from '$lib/components/ImageAndElementsModal.svelte';
	import SavedProjectsModal from '$lib/components/SavedProjectsModal.svelte';
	import ToneAdjustmentsPanel from '$lib/components/ToneAdjustmentsPanel.svelte';
	import FrameLayersPanel from '$lib/components/FrameLayersPanel.svelte';
	import ColorPalettePicker from '$lib/components/ColorPalettePicker.svelte';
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
	import { UNIVERSAL_IMAGE_ACCEPT, resolveBrowserSafePreview } from '$lib/localThumbnailCache';
	import { appState } from '$lib/stores.svelte';

	interface SocialImageLayer {
		id: string;
		kind: 'image';
		name: string;
		promptHint: string;
		file: File | null;
		imgUrl: string | null;
		x: number;
		y: number;
		scale: number;
		rotation: number;
		opacity: number;
		visible: boolean;
		brightness: number;
		contrast: number;
		gamma: number;
		isFrame: boolean;
		frameChildren: FrameChildLayer[];
	}

	interface SocialTextLayer {
		id: string;
		kind: 'text';
		name: string;
		text: string;
		fontFamily: string;
		fontSize: number;
		color: string;
		bgColor: string;
		uppercase: boolean;
		shadow: boolean;
		x: number;
		y: number;
		rotation: number;
		opacity: number;
		cornerRadius: number;
		visible: boolean;
	}

	interface SocialVideoLayer {
		id: string;
		kind: 'video';
		name: string;
		file: File;
		videoUrl: string;
		durationSec: number;
		startSec: number;
		trimStartSec: number;
		trimEndSec: number;
		volume: number;
		speed: number;
		muted: boolean;
		loop: boolean;
		visible: boolean;
		brightness: number;
		contrast: number;
		gamma: number;
		isFrame: boolean;
		frameChildren: FrameChildLayer[];
	}

	interface SocialAudioLayer {
		id: string;
		kind: 'audio';
		sourceType: 'tts' | 'music' | 'upload';
		name: string;
		scriptText?: string;
		voiceId?: string;
		file: File;
		audioUrl: string;
		durationSec: number;
		startSec: number;
		trimStartSec: number;
		trimEndSec: number;
		volume: number;
		speed: number;
		fadeInSec: number;
		fadeOutSec: number;
		muted: boolean;
	}

	type VisualLayer = SocialImageLayer | SocialTextLayer;

	function getFormatShapeDims(w: number, h: number, maxPx = 30): { sw: number; sh: number } {
		const ratio = w / Math.max(1, h);
		if (ratio >= 1) {
			return { sw: maxPx, sh: Math.max(10, Math.round(maxPx / ratio)) };
		}
		return { sw: Math.max(10, Math.round(maxPx * ratio)), sh: maxPx };
	}

	const SOCIAL_FORMATS = [
		{ id: 'ig-square', label: 'Instagram Post 1:1', w: 1080, h: 1080 },
		{ id: 'ig-portrait', label: 'Instagram Feed 4:5', w: 1080, h: 1350 },
		{ id: 'reels', label: 'Reels / TikTok / Shorts 9:16', w: 1080, h: 1920 },
		{ id: 'yt-land', label: 'YouTube / LinkedIn 16:9', w: 1920, h: 1080 },
		{ id: 'fb-x', label: 'Facebook / X 1.91:1', w: 1200, h: 628 }
	];

	const SOCIAL_FONTS = ['Montserrat', 'Bebas Neue', 'Oswald', 'Poppins', 'Playfair Display', 'Inter'];
	const SOCIAL_COLORS = ['#FFFFFF', '#0B0F19', '#FACC15', '#EF4444', '#4F46E5', '#06B6D4', '#10B981', 'transparent'];

	let {
		token,
		locale = 'pt-BR',
		onRenderPreview
	}: {
		token: string | null;
		locale?: string;
		onRenderPreview?: (result: ProcessedPreviewResult) => void;
	} = $props();

	let formatChosen = $state(false);
	let canvasW = $state(1080);
	let canvasH = $state(1920);
	let stageOrientation = $derived<'landscape' | 'portrait' | 'square'>(
		canvasW > canvasH ? 'landscape' : canvasW < canvasH ? 'portrait' : 'square'
	);

	let totalDurationSec = $state(15);
	let stageRenderW = $state(0);
	let stageScale = $derived(stageRenderW > 0 ? stageRenderW / Math.max(1, canvasW) : 0.35);

	let bgGradient = $state('linear-gradient(155deg, #0b0f19 0%, #312e81 55%, #0e7490 100%)');
	let bgImageUrl = $state<string | null>(null);
	let bgPrompt = $state('');

	let visualLayers = $state<VisualLayer[]>([
		{
			id: 'stxt_1',
			kind: 'text',
			name: 'Headline',
			text: 'NOVIDADE NO AR',
			fontFamily: 'Bebas Neue',
			fontSize: 82,
			color: '#FFFFFF',
			bgColor: 'transparent',
			uppercase: true,
			shadow: true,
			x: 50,
			y: 18,
			rotation: 0,
			opacity: 100,
			cornerRadius: 20,
			visible: true
		}
	]);
	let videoLayer = $state<SocialVideoLayer | null>(null);
	let audioLayers = $state<SocialAudioLayer[]>([]);
	let selectedId = $state<string>('stxt_1');
	let layersPanelOpen = $state(false);
	let dragReorderId = $state<string | null>(null);
	let dragOverLayerId = $state<string | null>(null);

	function startVisualLayerReorder(e: PointerEvent, layerId: string) {
		e.stopPropagation();
		const target = e.currentTarget as HTMLElement;
		try { target.setPointerCapture(e.pointerId); } catch {}
		dragReorderId = layerId;
		dragOverLayerId = layerId;
	}

	function moveVisualLayerReorder(e: PointerEvent) {
		if (!dragReorderId) return;
		const hit = findDragTargetLayerId(e.clientX, e.clientY);
		if (hit && hit !== dragOverLayerId) {
			dragOverLayerId = hit;
		}
	}

	function endVisualLayerReorder(e: PointerEvent) {
		if (!dragReorderId) return;
		const target = e.currentTarget as HTMLElement;
		try { target.releasePointerCapture(e.pointerId); } catch {}
		if (dragOverLayerId && dragOverLayerId !== dragReorderId) {
			visualLayers = reorderLayersById(visualLayers, dragReorderId, dragOverLayerId);
		}
		dragReorderId = null;
		dragOverLayerId = null;
	}

	// Ferramentas IA (Narradores oficiais carregados da base da IA, Vídeo Curto, Fundo)
	interface OfficialNarratorVoice {
		voiceId: string;
		name: string;
		gender: string;
		useCase: string;
		accent: string;
		description: string;
		previewUrl: string;
	}

	let narratorVoices = $state<OfficialNarratorVoice[]>([]);
	let loadingNarrators = $state(false);
	let narratorGenderFilter = $state<'all' | 'female' | 'male' | 'neutral'>('all');
	let previewingVoiceId = $state<string | null>(null);
	let loadingPreviewVoiceId = $state<string | null>(null);
	let voicePreviewAudio: HTMLAudioElement | null = null;
	const localizedVoicePreviewCache = new Map<string, string>();

	// Músicas Free externas (Freesound CC0 + Jamendo + Local fallback)
	interface ExternalMusicItem {
		id: string;
		title: string;
		artist: string;
		provider: string;
		license: string;
		durationSeconds: number;
		previewUrl: string;
		downloadUrl: string;
		mood: string;
	}
	let musicProvider = $state<'auto' | 'freesound' | 'jamendo'>('auto');
	let musicSearchQuery = $state('');
	let externalMusicTracks = $state<ExternalMusicItem[]>([]);
	let searchingMusic = $state(false);
	let musicProvidersStatus = $state<{ freesoundConfigured: boolean; jamendoConfigured: boolean }>({
		freesoundConfigured: false,
		jamendoConfigured: false
	});
	let previewingMusicId = $state<string | null>(null);
	let musicPreviewAudio: HTMLAudioElement | null = null;

	// Pré-escuta de trecho recortado no Editor de Áudio (especialmente músicas > 1 min)
	let previewingTrimSegment = $state(false);
	let trimPreviewAudio: HTMLAudioElement | null = null;
	let trimPreviewTimer: ReturnType<typeof setTimeout> | null = null;

	function formatMmSs(sec: number): string {
		const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
		const m = Math.floor(safe / 60);
		const s = Math.floor(safe % 60);
		const dec = Math.round((safe - Math.floor(safe)) * 10);
		return dec > 0 ? `${m}:${String(s).padStart(2, '0')}.${dec}` : `${m}:${String(s).padStart(2, '0')}`;
	}

	function stopTrimSegmentPreview() {
		if (trimPreviewTimer) {
			clearTimeout(trimPreviewTimer);
			trimPreviewTimer = null;
		}
		if (trimPreviewAudio) {
			trimPreviewAudio.pause();
			trimPreviewAudio = null;
		}
		previewingTrimSegment = false;
	}

	function closeAudioEditorPopup() {
		stopTrimSegmentPreview();
		editingAudioId = null;
	}

	function moveAudioSegmentWindow(layer: SocialAudioLayer, newStart: number) {
		const windowLen = Math.min(layer.durationSec, Math.max(1, totalDurationSec));
		const maxStart = Math.max(0, layer.durationSec - windowLen);
		const clampedStart = Math.round(Math.max(0, Math.min(maxStart, newStart)) * 2) / 2;
		layer.trimStartSec = clampedStart;
		layer.trimEndSec = Math.min(layer.durationSec, Number((clampedStart + windowLen).toFixed(1)));
		audioLayers = [...audioLayers];
	}

	function toggleTrimSegmentPreview(layer: SocialAudioLayer) {
		if (previewingTrimSegment) {
			stopTrimSegmentPreview();
			return;
		}
		stopTrimSegmentPreview();
		const audio = new Audio(layer.audioUrl);
		audio.volume = Math.min(1, Math.max(0, layer.volume / 100));
		audio.playbackRate = Math.min(2, Math.max(0.5, layer.speed || 1));
		trimPreviewAudio = audio;
		previewingTrimSegment = true;

		const start = Math.max(0, layer.trimStartSec);
		const end = Math.max(start + 0.5, Math.min(layer.durationSec, layer.trimEndSec));
		const playMs = Math.max(500, ((end - start) / (layer.speed || 1)) * 1000);

		const startPlayback = () => {
			try {
				audio.currentTime = start;
			} catch {
				// ignore seek error before metadata
			}
			void audio.play().catch(() => stopTrimSegmentPreview());
			trimPreviewTimer = setTimeout(() => stopTrimSegmentPreview(), playMs);
		};

		if (audio.readyState >= 1) {
			startPlayback();
		} else {
			audio.onloadedmetadata = startPlayback;
		}
		audio.onended = () => stopTrimSegmentPreview();
		audio.onerror = () => stopTrimSegmentPreview();
	}

	function stopMusicPreview() {
		if (musicPreviewAudio) {
			musicPreviewAudio.pause();
			musicPreviewAudio = null;
		}
		previewingMusicId = null;
	}

	function toggleMusicPreview(tr: ExternalMusicItem) {
		if (previewingMusicId === tr.id) {
			stopMusicPreview();
			return;
		}
		stopMusicPreview();
		if (!tr.previewUrl) return;
		const audio = new Audio(tr.previewUrl);
		musicPreviewAudio = audio;
		previewingMusicId = tr.id;
		audio.onended = () => (previewingMusicId = null);
		audio.onerror = () => (previewingMusicId = null);
		void audio.play().catch(() => (previewingMusicId = null));
	}

	async function runExternalMusicSearch() {
		if (!token) return;
		searchingMusic = true;
		studioError = null;
		try {
			const res = await api.searchSocialFreeMusic(token, {
				provider: musicProvider,
				query: musicSearchQuery.trim()
			});
			musicProvidersStatus = {
				freesoundConfigured: res.freesoundConfigured,
				jamendoConfigured: res.jamendoConfigured
			};
			externalMusicTracks = res.tracks ?? [];
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			searchingMusic = false;
		}
	}

	async function handleImportExternalMusic(tr: ExternalMusicItem): Promise<boolean> {
		if (!token) return false;
		stopMusicPreview();
		studioError = null;
		loadingMusicId = tr.id;
		try {
			const res = await api.importSocialFreeMusic(token, {
				title: tr.title,
				audioUrl: tr.downloadUrl || tr.previewUrl,
				provider: tr.provider === 'freesound' ? 'Freesound (CC0)' : 'Jamendo',
				maxDurationSeconds: Math.max(totalDurationSec, 30)
			});
			const dur = Math.max(1, res.durationSeconds || tr.durationSeconds || totalDurationSec);
			const track: SocialAudioLayer = {
				id: uid('smus'),
				kind: 'audio',
				sourceType: 'music',
				name: `🎵 ${tr.title.slice(0, 26)}`,
				file: res.file,
				audioUrl: res.blobUrl,
				durationSec: dur,
				startSec: 0,
				trimStartSec: 0,
				trimEndSec: Math.min(dur, totalDurationSec),
				volume: 45,
				speed: 1.0,
				fadeInSec: 0.5,
				fadeOutSec: 1.0,
				muted: false
			};
			audioLayers = [...audioLayers, track];
			selectedId = track.id;
			studioInfo = appState.L('Música adicionada às camadas!', 'Music added to layers!', '¡Música añadida a las capas!');
			return true;
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
			return false;
		} finally {
			loadingMusicId = null;
		}
	}

	let ttsText = $state('');
	let ttsVoice = $state<string>('');
	let ttsSpeed = $state(1.0);
	let generatingTts = $state(false);

	let filteredNarrators = $derived.by(() => {
		if (narratorGenderFilter === 'all') return narratorVoices;
		return narratorVoices.filter((v) => v.gender === narratorGenderFilter);
	});

	async function toggleNarratorPreview(voice: OfficialNarratorVoice, e: MouseEvent) {
		e.stopPropagation();
		if (voicePreviewAudio) {
			voicePreviewAudio.pause();
			voicePreviewAudio = null;
		}
		if (previewingVoiceId === voice.voiceId) {
			previewingVoiceId = null;
			return;
		}

		const currentLocale = appState.locale || 'pt-BR';
		let audioUrl = voice.previewUrl;

		// Para Português e Espanhol, busca amostra real daquela voz no idioma ativo do site (com cache local + servidor/R2)
		if (currentLocale !== 'en-US' && token && voice.voiceId) {
			const cacheKey = `${voice.voiceId}:${currentLocale}`;
			const cachedUrl = localizedVoicePreviewCache.get(cacheKey);
			if (cachedUrl) {
				audioUrl = cachedUrl;
			} else {
				loadingPreviewVoiceId = voice.voiceId;
				try {
					const localizedUrl = await api.getSocialVoicePreviewBlobUrl(token, voice.voiceId, currentLocale);
					if (localizedUrl) {
						localizedVoicePreviewCache.set(cacheKey, localizedUrl);
						audioUrl = localizedUrl;
					}
				} catch {
					// Mantém fallback da URL original caso falhe
				} finally {
					if (loadingPreviewVoiceId === voice.voiceId) loadingPreviewVoiceId = null;
				}
			}
		}

		if (!audioUrl) return;
		const audio = new Audio(audioUrl);
		voicePreviewAudio = audio;
		previewingVoiceId = voice.voiceId;
		audio.onended = () => {
			if (previewingVoiceId === voice.voiceId) previewingVoiceId = null;
		};
		audio.onerror = () => {
			if (previewingVoiceId === voice.voiceId) previewingVoiceId = null;
		};
		void audio.play().catch(() => {
			previewingVoiceId = null;
		});
	}

	function narratorGenderIcon(gender: string) {
		if (gender === 'female') return '👩';
		if (gender === 'male') return '🎙️';
		return '✨';
	}

	function formatVoiceDisplayName(rawName: string): string {
		if (!rawName || appState.locale === 'en-US') return rawName;
		const sepIdx = rawName.indexOf(' - ');
		if (sepIdx === -1) return rawName;
		const baseName = rawName.slice(0, sepIdx).trim();
		const descPart = rawName.slice(sepIdx + 3).trim();
		const dict: Record<string, [string, string]> = {
			'laid-back': ['Descontraído', 'Relajado'],
			'laid back': ['Descontraído', 'Relajado'],
			casual: ['Casual', 'Casual'],
			resonant: ['Ressonante', 'Resonante'],
			warm: ['Acolhedora', 'Cálida'],
			mature: ['Madura', 'Madura'],
			reassuring: ['Tranquilizadora', 'Tranquilizadora'],
			confident: ['Confiante', 'Segura'],
			upbeat: ['Animada', 'Animada'],
			soft: ['Suave', 'Suave'],
			crisp: ['Nítida', 'Nítida'],
			deep: ['Grave', 'Grave'],
			smooth: ['Suave', 'Suave'],
			energetic: ['Energética', 'Enérgica'],
			expressive: ['Expressiva', 'Expresiva'],
			clear: ['Clara', 'Clara'],
			calm: ['Calma', 'Tranquila'],
			friendly: ['Amigável', 'Amigable'],
			bold: ['Marcante', 'Firme'],
			husky: ['Rouca', 'Ronca'],
			raspy: ['Rouca', 'Ronca'],
			gentle: ['Gentil', 'Suave'],
			cheerful: ['Alegre', 'Alegre'],
			serious: ['Séria', 'Seria'],
			bright: ['Brilhante', 'Brillante'],
			steady: ['Firme', 'Firme'],
			young: ['Jovem', 'Joven'],
			articulate: ['Articulada', 'Articulada'],
			classy: ['Elegante', 'Elegante'],
			professional: ['Profissional', 'Profesional'],
			relaxed: ['Relaxada', 'Relajada'],
			witty: ['Espirituosa', 'Ingeniosa'],
			playful: ['Divertida', 'Divertida'],
			sophisticated: ['Sofisticada', 'Sofisticada'],
			authoritative: ['Firme', 'Autoritaria'],
			pleasant: ['Agradável', 'Agradable'],
			soothing: ['Suave', 'Relajante'],
			captivating: ['Envolvente', 'Cautivadora'],
			dynamic: ['Dinâmica', 'Dinámica'],
			lively: ['Vibrante', 'Vibrante'],
			natural: ['Natural', 'Natural'],
			balanced: ['Equilibrada', 'Equilibrada'],
			rich: ['Encorpada', 'Rica'],
			velvety: ['Aveludada', 'Aterciopelada'],
			grounded: ['Equilibrada', 'Serena'],
			trustworthy: ['Confiável', 'Confiable'],
			'middle-aged': ['Meia-idade', 'Mediana edad'],
			old: ['Madura', 'Mayor'],
			sassy: ['Ousada', 'Atrevida'],
			dramatic: ['Dramática', 'Dramática'],
			engaging: ['Envolvente', 'Atractiva'],
			intense: ['Intensa', 'Intensa'],
			sweet: ['Doce', 'Dulce'],
			strong: ['Forte', 'Fuerte'],
			quirky: ['Peculiar', 'Peculiar'],
			husky_voice: ['Rouca', 'Ronca']
		};
		const translated = descPart
			.split(',')
			.map((part) => {
				const trimmed = part.trim();
				const hit = dict[trimmed.toLowerCase()];
				if (!hit) return trimmed;
				return appState.locale === 'es-419' ? hit[1] : hit[0];
			})
			.join(', ');
		return `${baseName} — ${translated}`;
	}

	function formatUseCase(uc: string) {
		const raw = (uc || '').replace(/_/g, ' ').trim().toLowerCase();
		if (!raw) return '';
		const map: Record<string, [string, string, string]> = {
			narration: ['Narração', 'Narration', 'Narración'],
			conversational: ['Conversacional', 'Conversational', 'Conversacional'],
			'social media': ['Redes Sociais', 'Social Media', 'Redes Sociales'],
			entertainment_tv: ['Entretenimento / TV', 'Entertainment / TV', 'Entretenimiento / TV'],
			'entertainment tv': ['Entretenimento / TV', 'Entertainment / TV', 'Entretenimiento / TV'],
			characters: ['Personagens', 'Characters', 'Personajes'],
			'characters animation': ['Animação & Personagens', 'Characters & Animation', 'Animación y Personajes'],
			informative_educational: ['Educativo / Informativo', 'Educational / Informative', 'Educativo / Informativo'],
			'informative educational': ['Educativo / Informativo', 'Educational / Informative', 'Educativo / Informativo'],
			advertisement: ['Publicidade / Comercial', 'Advertisement', 'Publicidad / Comercial'],
			advertising: ['Publicidade / Comercial', 'Advertising', 'Publicidad / Comercial'],
			news: ['Jornalismo / Notícias', 'News', 'Noticias'],
			audiobook: ['Audiolivro', 'Audiobook', 'Audiolibro'],
			narrative_story: ['Narrativa / História', 'Narrative & Story', 'Narrativa / Historia'],
			'narrative story': ['Narrativa / História', 'Narrative & Story', 'Narrativa / Historia'],
			meditation: ['Meditação / Calmo', 'Meditation', 'Meditación'],
			american: ['Inglês (EUA)', 'American', 'Inglés (EE.UU.)'],
			british: ['Inglês (Reino Unido)', 'British', 'Inglés (Reino Unido)'],
			australian: ['Inglês (Austrália)', 'Australian', 'Inglés (Australia)'],
			female: ['Voz Feminina', 'Female Voice', 'Voz Femenina'],
			male: ['Voz Masculina', 'Male Voice', 'Voz Masculina'],
			neutral: ['Voz Neutra', 'Neutral Voice', 'Voz Neutra']
		};
		const hit = map[raw];
		if (hit) return appState.L(hit[0], hit[1], hit[2]);
		return raw.charAt(0).toUpperCase() + raw.slice(1);
	}

	let videoPrompt = $state('');
	let videoGenDuration = $state(5);
	let aiQualityTier = $state<'draft' | 'pro'>('draft');
	let isPaidPlan = $derived(appState.user?.planTier === 'Paid' || Boolean(appState.user?.isAdmin));
	let generatingVideo = $state(false);
	let generatingBg = $state(false);
	let loadingMusicId = $state<string | null>(null);
	let exportingFinal = $state(false);

	let freeTracks = $state<
		Array<{ id: string; titlePt: string; titleEn: string; titleEs: string; mood: string; bpm: number; defaultDurationSeconds: number }>
	>([]);

	// Popups de Edição de Áudio e Vídeo
	let editingAudioId = $state<string | null>(null);
	let editingVideoOpen = $state(false);
	let voiceChangeTarget = $state<string>('');
	let transformingVoice = $state(false);

	// Gravação direta pelo Microfone e Câmera do dispositivo + Menus Popup de Áudio e Vídeo
	let micModalOpen = $state(false);
	let audioMenuTab = $state<'mic' | 'ai' | 'music' | 'upload'>('mic');
	let micRecording = $state(false);
	let micElapsedSec = $state(0);
	let micStream: MediaStream | null = null;
	let micRecorder: MediaRecorder | null = null;
	let micChunks: Blob[] = [];
	let micTimer: ReturnType<typeof setInterval> | null = null;

	let camModalOpen = $state(false);
	let videoMenuTab = $state<'cam' | 'ai' | 'upload'>('cam');
	let camRecording = $state(false);
	let camElapsedSec = $state(0);
	let camFacingMode = $state<'user' | 'environment'>('user');
	let camIncludeAudio = $state(true);
	let camPreviewEl: HTMLVideoElement | null = $state(null);
	let camStream: MediaStream | null = null;
	let camRecorder: MediaRecorder | null = null;
	let camChunks: Blob[] = [];
	let camTimer: ReturnType<typeof setInterval> | null = null;

	const PRO_AUDIO_SHORT_CREDITS = 5;
	const PRO_AUDIO_SHORT_MAX_CHARS = 125;
	const PRO_AUDIO_BLOCK_CHARS = 250;
	const PRO_AUDIO_BLOCK_CREDITS = 10;
	const PRO_VIDEO_CREDITS = 35;

	function calculateAudioAiCredits(text: string | undefined | null): number {
		const len = (text ?? '').trim().length;
		if (len <= PRO_AUDIO_SHORT_MAX_CHARS) return PRO_AUDIO_SHORT_CREDITS;
		return Math.ceil(len / PRO_AUDIO_BLOCK_CHARS) * PRO_AUDIO_BLOCK_CREDITS;
	}

	let ttsEstimatedCredits = $derived(calculateAudioAiCredits(ttsText));
	let editingAudioEstimatedCredits = $derived(calculateAudioAiCredits(editingAudio?.scriptText));

	// Reprodução sincronizada no preview
	let isPlaying = $state(false);
	let playheadSec = $state(0);
	let playTimer: ReturnType<typeof setInterval> | null = null;
	let stageVideoEl: HTMLVideoElement | null = $state(null);
	let audioEls: Record<string, HTMLAudioElement> = {};

	let studioError = $state<string | null>(null);
	let studioInfo = $state<string | null>(null);

	// Arraste de camadas visuais
	let stageEl: HTMLDivElement | null = $state(null);
	let draggingId = $state<string | null>(null);
	let dragStartX = 0;
	let dragStartY = 0;
	let dragOrigX = 50;
	let dragOrigY = 50;

	// Arraste horizontal de clips (áudio/vídeo) na Linha do Tempo
	let draggingClip = $state<{ kind: 'audio' | 'video'; id: string; trackWidth: number; startX: number; origStartSec: number } | null>(null);

	function startTimelineClipDrag(kind: 'audio' | 'video', id: string, origStartSec: number, e: PointerEvent) {
		const target = e.currentTarget as HTMLElement;
		const trackEl = target.closest('.tl-track') as HTMLElement | null;
		if (!trackEl) return;
		e.stopPropagation();
		target.setPointerCapture(e.pointerId);
		draggingClip = {
			kind,
			id,
			trackWidth: Math.max(80, trackEl.getBoundingClientRect().width),
			startX: e.clientX,
			origStartSec
		};
	}

	function moveTimelineClipDrag(e: PointerEvent) {
		if (!draggingClip) return;
		const dx = e.clientX - draggingClip.startX;
		const deltaSec = (dx / draggingClip.trackWidth) * totalDurationSec;
		const snapped = Math.round(Math.max(0, Math.min(totalDurationSec - 0.5, draggingClip.origStartSec + deltaSec)) * 2) / 2;

		if (draggingClip.kind === 'video' && videoLayer) {
			videoLayer.startSec = snapped;
		} else if (draggingClip.kind === 'audio') {
			const aud = audioLayers.find((a) => a.id === draggingClip!.id);
			if (aud) {
				aud.startSec = snapped;
				audioLayers = [...audioLayers];
			}
		}
	}

	function endTimelineClipDrag() {
		draggingClip = null;
	}

	function openAudioEditorPopup(aud: SocialAudioLayer) {
		if (aud.scriptText === undefined) aud.scriptText = '';
		editingAudioId = aud.id;
		if (aud.voiceId) {
			voiceChangeTarget = aud.voiceId;
		} else if (!voiceChangeTarget && narratorVoices.length > 0) {
			voiceChangeTarget = narratorVoices[0].voiceId;
		}
	}

	let timelineRulerMarks = $derived.by(() => {
		const steps = 4;
		const out: Array<{ sec: number; pct: number }> = [];
		for (let i = 0; i <= steps; i++) {
			const pct = (i / steps) * 100;
			const sec = Math.round((totalDurationSec * i) / steps);
			out.push({ sec, pct });
		}
		return out;
	});

	let selectedVisual = $derived(visualLayers.find((l) => l.id === selectedId) ?? null);
	let editingAudio = $derived(audioLayers.find((a) => a.id === editingAudioId) ?? null);

	function uid(prefix: string) {
		return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
	}

	onMount(async () => {
		if (!token) return;
		loadingNarrators = true;
		try {
			const [musicRes, voicesRes] = await Promise.all([
				api.getSocialFreeMusicCatalog(token).catch(() => ({ tracks: [] })),
				api.getSocialVoices(token).catch(() => ({ elevenLabsConfigured: false, voices: [] }))
			]);
			freeTracks = musicRes.tracks ?? [];
			narratorVoices = voicesRes.voices ?? [];
			if (narratorVoices.length > 0) {
				if (!ttsVoice) ttsVoice = narratorVoices[0].voiceId;
				if (!voiceChangeTarget) voiceChangeTarget = narratorVoices[0].voiceId;
			}
		} finally {
			loadingNarrators = false;
		}
	});

	function trackTitle(tr: (typeof freeTracks)[number]) {
		if (appState.locale === 'en-US') return tr.titleEn;
		if (appState.locale === 'es-419') return tr.titleEs;
		return tr.titlePt;
	}

	function switchSize(w: number, h: number) {
		canvasW = w;
		canvasH = h;
	}

	async function addImageLayer(file?: File, isFrame = false) {
		studioError = null;
		let url: string | null = null;
		if (file) {
			const safe = await resolveBrowserSafePreview(file, { maxDim: 1600, token });
			url = safe?.url ?? URL.createObjectURL(file);
		}
		const layer: SocialImageLayer = {
			id: uid('simg'),
			kind: 'image',
			name: file ? file.name.replace(/\.[^.]+$/, '').slice(0, 20) : `Img ${visualLayers.length + 1}`,
			promptHint: '',
			file: file ?? null,
			imgUrl: url,
			x: 50,
			y: 52,
			scale: 60,
			rotation: 0,
			opacity: 100,
			visible: true,
			brightness: 100,
			contrast: 100,
			gamma: 1,
			isFrame,
			frameChildren: []
		};
		visualLayers = [...visualLayers, layer];
		selectedId = layer.id;
		if (isFrame) {
			editingFrameId = layer.id;
		}
	}

	function addTextLayer() {
		const layer: SocialTextLayer = {
			id: uid('stxt'),
			kind: 'text',
			name: `${appState.L('Texto', 'Text', 'Texto')} ${visualLayers.length + 1}`,
			text: appState.L('NOVO TEXTO', 'NEW TEXT', 'NUEVO TEXTO'),
			fontFamily: 'Montserrat',
			fontSize: 56,
			color: '#FFFFFF',
			bgColor: 'transparent',
			uppercase: true,
			shadow: true,
			x: 50,
			y: 78,
			rotation: 0,
			opacity: 100,
			cornerRadius: 20,
			visible: true
		};
		visualLayers = [...visualLayers, layer];
		selectedId = layer.id;
		if (isFrame) {
			editingFrameId = layer.id;
		}
	}

	function deleteVisualLayer(id: string) {
		visualLayers = visualLayers.filter((l) => l.id !== id);
		if (selectedId === id) selectedId = visualLayers[0]?.id ?? 'background';
	}

	async function handleGenerateBgWithAi() {
		if (!token || !bgPrompt.trim()) return;
		studioError = null;
		generatingBg = true;
		try {
			const res = await api.generateAiLayerImage(token, {
				prompt: bgPrompt,
				layerType: 'background',
				width: canvasW,
				height: canvasH,
				removeBackground: false,
				qualityTier: isPaidPlan ? aiQualityTier : 'draft'
			});
			bgImageUrl = res.blobUrl;
			await appState.registerProjectModification('Fundo Social Mídia IA', 'ai', 'social_bg');
			studioInfo = appState.L('Fundo gerado com IA!', 'Background generated with AI!', '¡Fondo generado con IA!');
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			generatingBg = false;
		}
	}

	async function handleGenerateTtsWithAi() {
		if (!token) return;
		if (!isPaidPlan) {
			studioError = appState.L(
				'A geração de Voz com IA de Alta Qualidade é exclusiva do Plano Pago (Pro).',
				'High-Quality AI Voice generation is exclusive to the Paid (Pro) plan.',
				'La generación de Voz con IA de Alta Calidad es exclusiva del Plan Pago (Pro).'
			);
			return;
		}
		if (!ttsText.trim()) {
			studioError = appState.L('Digite o texto para gerar o áudio com IA.', 'Type text to generate audio with AI.', 'Escribe el texto para generar el audio con IA.');
			return;
		}
		const audioCost = calculateAudioAiCredits(ttsText);
		if ((appState.user?.creditBalance ?? 0) < audioCost) {
			studioError = appState.L(
				`Saldo insuficiente: este áudio (${ttsText.trim().length} caracteres) consome ${audioCost} créditos.`,
				`Insufficient balance: this audio (${ttsText.trim().length} chars) costs ${audioCost} credits.`,
				`Saldo insuficiente: este audio (${ttsText.trim().length} caracteres) consume ${audioCost} créditos.`
			);
			return;
		}
		studioError = null;
		generatingTts = true;
		try {
			const res = await api.generateSocialTts(token, {
				text: ttsText,
				voiceProfile: ttsVoice,
				locale,
				speed: ttsSpeed
			});
			const dur = Math.max(1, res.durationSeconds || 5);
			const track: SocialAudioLayer = {
				id: uid('saud'),
				kind: 'audio',
				sourceType: 'tts',
				name: `🎙️ ${ttsText.trim().slice(0, 22)}`,
				scriptText: ttsText.trim(),
				voiceId: ttsVoice,
				file: res.file,
				audioUrl: res.blobUrl,
				durationSec: dur,
				startSec: 0,
				trimStartSec: 0,
				trimEndSec: Math.min(dur, totalDurationSec),
				volume: 100,
				speed: 1.0,
				fadeInSec: 0,
				fadeOutSec: 0.3,
				muted: false
			};
			audioLayers = [...audioLayers, track];
			selectedId = track.id;
			await appState.chargePremiumCredits(audioCost, `Áudio IA Estúdio Pro (${ttsText.trim().length} chars)`, 'social_tts_pro');
			closeMicRecorder();
			studioInfo = appState.L(
				'Áudio de alta qualidade gerado com IA!',
				'High-quality AI audio generated!',
				'¡Audio de alta calidad generado con IA!'
			);
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			generatingTts = false;
		}
	}

	async function handleAddFreeMusic(trackId: string, title: string): Promise<boolean> {
		if (!token) return false;
		studioError = null;
		loadingMusicId = trackId;
		try {
			const res = await api.generateSocialFreeMusic(token, trackId, totalDurationSec);
			const dur = Math.max(1, res.durationSeconds || totalDurationSec);
			const track: SocialAudioLayer = {
				id: uid('smus'),
				kind: 'audio',
				sourceType: 'music',
				name: `🎵 ${title}`,
				file: res.file,
				audioUrl: res.blobUrl,
				durationSec: dur,
				startSec: 0,
				trimStartSec: 0,
				trimEndSec: Math.min(dur, totalDurationSec),
				volume: 45,
				speed: 1.0,
				fadeInSec: 0.5,
				fadeOutSec: 1.0,
				muted: false
			};
			audioLayers = [...audioLayers, track];
			selectedId = track.id;
			studioInfo = appState.L('Música adicionada às camadas!', 'Music added to layers!', '¡Música añadida a las capas!');
			return true;
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
			return false;
		} finally {
			loadingMusicId = null;
		}
	}

	function handleUploadAudio(file: File | null) {
		if (!file) return;
		const url = URL.createObjectURL(file);
		const probe = new Audio(url);
		const finalize = (dur: number) => {
			const safeDur = Number.isFinite(dur) && dur > 0 ? Number(dur.toFixed(1)) : totalDurationSec;
			const track: SocialAudioLayer = {
				id: uid('saud'),
				kind: 'audio',
				sourceType: 'upload',
				name: `🎧 ${file.name.replace(/\.[^.]+$/, '').slice(0, 22)}`,
				file,
				audioUrl: url,
				durationSec: safeDur,
				startSec: 0,
				trimStartSec: 0,
				trimEndSec: Math.min(safeDur, totalDurationSec),
				volume: 85,
				speed: 1.0,
				fadeInSec: 0,
				fadeOutSec: 0.5,
				muted: false
			};
			audioLayers = [...audioLayers, track];
			selectedId = track.id;
			if (safeDur > 60) {
				closeMicRecorder();
				openAudioEditorPopup(track);
				studioInfo = appState.L(
					`Música com ${formatMmSs(safeDur)} detectada (> 1 min). Selecione o trecho de ${totalDurationSec}s que entrará no projeto.`,
					`Audio of ${formatMmSs(safeDur)} detected (> 1 min). Select the ${totalDurationSec}s segment for your project.`,
					`Audio de ${formatMmSs(safeDur)} detectado (> 1 min). Selecciona el tramo de ${totalDurationSec}s para tu proyecto.`
				);
			}
		};
		probe.onloadedmetadata = () => finalize(probe.duration);
		probe.onerror = () => finalize(totalDurationSec);
	}

	async function handleTransformVoiceInPopup(layer: SocialAudioLayer) {
		if (!token) return;
		if (!isPaidPlan) {
			studioError = appState.L(
				'A troca de voz neural com IA é exclusiva do Plano Pago (Pro).',
				'AI neural voice transformation is exclusive to the Paid (Pro) plan.',
				'El cambio de voz neural con IA es exclusivo del Plan Pago (Pro).'
			);
			return;
		}
		const savedScript = (layer.scriptText ?? '').trim();
		const audioCost = calculateAudioAiCredits(savedScript);
		if ((appState.user?.creditBalance ?? 0) < audioCost) {
			studioError = appState.L(
				`Saldo insuficiente: alterar voz com IA consome ${audioCost} créditos.`,
				`Insufficient balance: AI voice change costs ${audioCost} credits.`,
				`Saldo insuficiente: cambiar voz con IA consume ${audioCost} créditos.`
			);
			return;
		}
		studioError = null;
		transformingVoice = true;
		try {
			const res = savedScript
				? await api.generateSocialTts(token, {
						text: savedScript,
						voiceProfile: voiceChangeTarget,
						locale,
						speed: Math.min(1.2, Math.max(0.7, layer.speed || 1.0))
					})
				: await api.transformSocialVoice(token, layer.file, voiceChangeTarget);

			layer.file = res.file;
			layer.audioUrl = res.blobUrl;
			layer.voiceId = voiceChangeTarget;
			if (savedScript) {
				layer.name = `🎙️ ${savedScript.slice(0, 22)}`;
			}
			layer.durationSec = Math.max(1, res.durationSeconds || layer.durationSec);
			layer.trimStartSec = 0;
			layer.trimEndSec = Math.min(layer.durationSec, totalDurationSec);
			audioLayers = [...audioLayers];
			await appState.chargePremiumCredits(audioCost, `Troca de Narrador IA Pro (${savedScript.length || 0} chars)`, 'social_voice_pro');
			studioInfo = appState.L(
				'Narrador atualizado com sucesso!',
				'Narrator updated successfully!',
				'¡Narrador actualizado con éxito!'
			);
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			transformingVoice = false;
		}
	}

	async function handleGenerateShortVideoWithAi() {
		if (!token) return;
		if (!isPaidPlan) {
			studioError = appState.L(
				'A geração de Vídeo Curto com IA Cinema é exclusiva do Plano Pago (Pro).',
				'Cinema AI Short Video generation is exclusive to the Paid (Pro) plan.',
				'La generación de Video Corto con IA Cine es exclusiva del Plan Pago (Pro).'
			);
			return;
		}
		if ((appState.user?.creditBalance ?? 0) < PRO_VIDEO_CREDITS) {
			studioError = appState.L(
				`Saldo insuficiente: gerar vídeo com IA consome ${PRO_VIDEO_CREDITS} créditos.`,
				`Insufficient balance: generating AI video costs ${PRO_VIDEO_CREDITS} credits.`,
				`Saldo insuficiente: generar video con IA consume ${PRO_VIDEO_CREDITS} créditos.`
			);
			return;
		}
		if (!videoPrompt.trim()) {
			studioError = appState.L('Descreva o vídeo curto desejado.', 'Describe the short video you want.', 'Describe el video corto que deseas.');
			return;
		}
		studioError = null;
		generatingVideo = true;
		try {
			const res = await api.generateSocialShortVideo(token, {
				prompt: videoPrompt,
				width: canvasW,
				height: canvasH,
				durationSeconds: videoGenDuration,
				qualityTier: 'pro'
			});
			const dur = Math.max(1, res.durationSeconds || videoGenDuration);
			videoLayer = {
				id: 'svid_main',
				kind: 'video',
				name: `🎬 ${videoPrompt.trim().slice(0, 22)}`,
				file: res.file,
				videoUrl: res.blobUrl,
				durationSec: dur,
				startSec: 0,
				trimStartSec: 0,
				trimEndSec: dur,
				volume: 100,
				speed: 1.0,
				muted: false,
				loop: true,
				visible: true,
				brightness: 100,
				contrast: 100,
				gamma: 1
			};
			if (dur > totalDurationSec) totalDurationSec = Math.min(60, Math.ceil(dur));
			selectedId = 'svid_main';
			await appState.chargePremiumCredits(PRO_VIDEO_CREDITS, 'Vídeo Curto IA Cinema Pro (Social Mídia)', 'social_video_pro');
			closeCameraRecorder();
			studioInfo = appState.L(
				'Vídeo curto cinematográfico gerado com IA!',
				'Cinematic short AI video generated!',
				'¡Video corto cinematográfico generado con IA!'
			);
		} catch (err) {
			studioError = toUserSafeError(err, appState.locale);
		} finally {
			generatingVideo = false;
		}
	}

	function handleUploadVideo(file: File | null) {
		if (!file) return;
		const url = URL.createObjectURL(file);
		const v = document.createElement('video');
		v.preload = 'metadata';
		v.src = url;
		const finalize = (dur: number) => {
			const safeDur = Number.isFinite(dur) && dur > 0 ? Number(dur.toFixed(1)) : totalDurationSec;
			videoLayer = {
				id: 'svid_main',
				kind: 'video',
				name: `🎬 ${file.name.replace(/\.[^.]+$/, '').slice(0, 22)}`,
				file,
				videoUrl: url,
				durationSec: safeDur,
				startSec: 0,
				trimStartSec: 0,
				trimEndSec: Math.min(safeDur, 60),
				volume: 100,
				speed: 1.0,
				muted: false,
				loop: true,
				visible: true,
				brightness: 100,
				contrast: 100,
				gamma: 1
			};
			selectedId = 'svid_main';
		};
		v.onloadedmetadata = () => finalize(v.duration);
		v.onerror = () => finalize(totalDurationSec);
	}

	function formatRecTime(sec: number) {
		const m = Math.floor(sec / 60);
		const s = sec % 60;
		return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
	}

	// ===== MENU POPUP DE ÁUDIO (MICROFONE, IA PRO, MÚSICAS FREE, UPLOAD) =====
	function openAudioMenuPopup(initialTab: 'mic' | 'ai' | 'music' | 'upload' = 'mic') {
		studioError = null;
		audioMenuTab = initialTab;
		micElapsedSec = 0;
		micModalOpen = true;
	}

	async function startMicRecording() {
		studioError = null;
		if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
			studioError = appState.L(
				'Seu navegador não permite acesso ao microfone neste ambiente.',
				'Your browser does not allow microphone access in this environment.',
				'Tu navegador no permite acceso al micrófono en este entorno.'
			);
			return;
		}
		try {
			micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
			const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
				? 'audio/webm;codecs=opus'
				: MediaRecorder.isTypeSupported('audio/mp4')
					? 'audio/mp4'
					: '';
			micChunks = [];
			micRecorder = mime ? new MediaRecorder(micStream, { mimeType: mime }) : new MediaRecorder(micStream);
			micRecorder.ondataavailable = (ev) => {
				if (ev.data.size > 0) micChunks.push(ev.data);
			};
			micRecorder.onstop = () => {
				const outMime = micRecorder?.mimeType || 'audio/webm';
				const ext = outMime.includes('mp4') ? 'm4a' : 'webm';
				const blob = new Blob(micChunks, { type: outMime });
				if (blob.size > 0) {
					const file = new File([blob], `mic_${Date.now()}.${ext}`, { type: outMime });
					const url = URL.createObjectURL(blob);
					const dur = Math.max(1, micElapsedSec || 3);
					const track: SocialAudioLayer = {
						id: uid('smic'),
						kind: 'audio',
						sourceType: 'upload',
						name: `🎤 ${appState.L('Gravação Mic', 'Mic Recording', 'Grabación Mic')} (${dur}s)`,
						file,
						audioUrl: url,
						durationSec: dur,
						startSec: 0,
						trimStartSec: 0,
						trimEndSec: Math.min(dur, totalDurationSec),
						volume: 100,
						speed: 1.0,
						fadeInSec: 0,
						fadeOutSec: 0.2,
						muted: false
					};
					audioLayers = [...audioLayers, track];
					selectedId = track.id;
					if (dur > totalDurationSec) totalDurationSec = Math.min(60, Math.ceil(dur));
					studioInfo = appState.L('Áudio do microfone adicionado às camadas!', 'Microphone audio added to layers!', '¡Audio del micrófono añadido a las capas!');
				}
				closeMicRecorder();
			};
			micRecorder.start(250);
			micRecording = true;
			micElapsedSec = 0;
			micTimer = setInterval(() => {
				micElapsedSec += 1;
				if (micElapsedSec >= 60) stopMicRecording();
			}, 1000);
		} catch {
			studioError = appState.L(
				'Permissão do microfone negada ou dispositivo não encontrado.',
				'Microphone permission denied or device not found.',
				'Permiso de micrófono denegado o dispositivo no encontrado.'
			);
			closeMicRecorder();
		}
	}

	function stopMicRecording() {
		if (micTimer) {
			clearInterval(micTimer);
			micTimer = null;
		}
		if (micRecorder && micRecorder.state !== 'inactive') {
			micRecorder.stop();
		} else {
			closeMicRecorder();
		}
		micRecording = false;
	}

	function closeMicRecorder() {
		stopMusicPreview();
		if (micTimer) {
			clearInterval(micTimer);
			micTimer = null;
		}
		micRecording = false;
		if (micStream) {
			micStream.getTracks().forEach((t) => t.stop());
			micStream = null;
		}
		micRecorder = null;
		micModalOpen = false;
	}

	// ===== GRAVAÇÃO PELA CÂMERA DO DISPOSITIVO =====
	async function startCameraPreview(facing: 'user' | 'environment' = camFacingMode) {
		if (camStream) {
			camStream.getTracks().forEach((t) => t.stop());
			camStream = null;
		}
		try {
			camStream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
				audio: camIncludeAudio
			});
			if (camPreviewEl) {
				camPreviewEl.srcObject = camStream;
				void camPreviewEl.play().catch(() => {});
			}
		} catch {
			studioError = appState.L(
				'Permissão da câmera negada ou nenhuma câmera encontrada.',
				'Camera permission denied or no camera found.',
				'Permiso de cámara denegado o no se encontró cámara.'
			);
			closeCameraRecorder();
		}
	}

	function stopCameraStreamOnly() {
		if (camStream) {
			camStream.getTracks().forEach((t) => t.stop());
			camStream = null;
		}
	}

	async function openVideoMenuPopup(initialTab: 'cam' | 'ai' | 'upload' = 'cam') {
		studioError = null;
		videoMenuTab = initialTab;
		camElapsedSec = 0;
		camModalOpen = true;
		if (initialTab === 'cam') {
			await new Promise((r) => setTimeout(r, 40));
			if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
				await startCameraPreview(camFacingMode);
			}
		}
	}

	async function selectVideoMenuTab(tab: 'cam' | 'ai' | 'upload') {
		if (camRecording) return;
		videoMenuTab = tab;
		if (tab === 'cam') {
			await new Promise((r) => setTimeout(r, 40));
			if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
				await startCameraPreview(camFacingMode);
			}
		} else {
			stopCameraStreamOnly();
		}
	}

	async function flipCameraFacing() {
		if (camRecording) return;
		camFacingMode = camFacingMode === 'user' ? 'environment' : 'user';
		await startCameraPreview(camFacingMode);
	}

	function startCameraRecording() {
		if (!camStream) return;
		const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
			? 'video/webm;codecs=vp9,opus'
			: MediaRecorder.isTypeSupported('video/webm')
				? 'video/webm'
				: MediaRecorder.isTypeSupported('video/mp4')
					? 'video/mp4'
					: '';
		camChunks = [];
		camRecorder = mime ? new MediaRecorder(camStream, { mimeType: mime }) : new MediaRecorder(camStream);
		camRecorder.ondataavailable = (ev) => {
			if (ev.data.size > 0) camChunks.push(ev.data);
		};
		camRecorder.onstop = () => {
			const outMime = camRecorder?.mimeType || 'video/webm';
			const ext = outMime.includes('mp4') ? 'mp4' : 'webm';
			const blob = new Blob(camChunks, { type: outMime });
			if (blob.size > 0) {
				const file = new File([blob], `camera_${Date.now()}.${ext}`, { type: outMime });
				const url = URL.createObjectURL(blob);
				const dur = Math.max(1, camElapsedSec || 4);
				videoLayer = {
					id: 'svid_main',
					kind: 'video',
					name: `📹 ${appState.L('Vídeo Câmera', 'Camera Video', 'Video Cámara')} (${dur}s)`,
					file,
					videoUrl: url,
					durationSec: dur,
					startSec: 0,
					trimStartSec: 0,
					trimEndSec: dur,
					volume: 100,
					speed: 1.0,
					muted: false,
					loop: true,
					visible: true,
					brightness: 100,
					contrast: 100,
					gamma: 1
				};
				if (dur > totalDurationSec) totalDurationSec = Math.min(60, Math.ceil(dur));
				selectedId = 'svid_main';
				studioInfo = appState.L('Vídeo gravado pela câmera adicionado ao palco!', 'Camera video added to stage!', '¡Video grabado por cámara añadido al lienzo!');
			}
			closeCameraRecorder();
		};
		camRecorder.start(250);
		camRecording = true;
		camElapsedSec = 0;
		camTimer = setInterval(() => {
			camElapsedSec += 1;
			if (camElapsedSec >= 60) stopCameraRecording();
		}, 1000);
	}

	function stopCameraRecording() {
		if (camTimer) {
			clearInterval(camTimer);
			camTimer = null;
		}
		if (camRecorder && camRecorder.state !== 'inactive') {
			camRecorder.stop();
		} else {
			closeCameraRecorder();
		}
		camRecording = false;
	}

	function closeCameraRecorder() {
		if (camTimer) {
			clearInterval(camTimer);
			camTimer = null;
		}
		camRecording = false;
		if (camStream) {
			camStream.getTracks().forEach((t) => t.stop());
			camStream = null;
		}
		camRecorder = null;
		camModalOpen = false;
	}

	function togglePlayback() {
		if (isPlaying) {
			stopPlayback();
			return;
		}
		isPlaying = true;
		playheadSec = 0;
		if (stageVideoEl && videoLayer?.visible) {
			stageVideoEl.currentTime = videoLayer.trimStartSec;
			stageVideoEl.playbackRate = videoLayer.speed;
			stageVideoEl.muted = videoLayer.muted;
			stageVideoEl.volume = Math.min(1, videoLayer.volume / 100);
			void stageVideoEl.play().catch(() => {});
		}
		for (const a of audioLayers) {
			const el = audioEls[a.id];
			if (!el) continue;
			el.pause();
			el.currentTime = a.trimStartSec;
			el.playbackRate = a.speed;
			el.muted = a.muted;
			el.volume = Math.min(1, a.volume / 100);
		}
		playTimer = setInterval(() => {
			playheadSec = Number((playheadSec + 0.1).toFixed(1));
			for (const a of audioLayers) {
				const el = audioEls[a.id];
				if (!el || a.muted) continue;
				const activeDur = Math.max(0.2, (a.trimEndSec - a.trimStartSec) / Math.max(0.5, a.speed));
				if (playheadSec >= a.startSec && playheadSec <= a.startSec + activeDur) {
					if (el.paused) {
						el.currentTime = a.trimStartSec + (playheadSec - a.startSec) * a.speed;
						void el.play().catch(() => {});
					}
				} else if (!el.paused) {
					el.pause();
				}
			}
			if (playheadSec >= totalDurationSec) {
				stopPlayback();
			}
		}, 100);
	}

	function stopPlayback() {
		isPlaying = false;
		if (playTimer) {
			clearInterval(playTimer);
			playTimer = null;
		}
		stageVideoEl?.pause();
		for (const el of Object.values(audioEls)) {
			el?.pause();
		}
	}

	let imageModalOpen = $state(false);
	let imageModalTab = $state<ImageElementsTab>('local');
	let imageModalTarget = $state<'canvas' | 'frame'>('canvas');
	let editingFrameId = $state<string | null>(null);
	let selectedFrameChildId = $state<string | null>(null);
	let editingFrameLayer = $derived(
		editingFrameId
			? (visualLayers.find((l): l is SocialImageLayer => l.id === editingFrameId && l.kind === 'image') ?? null)
			: null
	);
	let currentProjectId = $state<string>(generateStudioProjectId('social'));
	let projectTitle = $state<string>('Meu Projeto Social Mídia');
	let savedProjects = $state<SavedStudioProject<any>[]>([]);
	let savedProjectsModalOpen = $state(false);
	let savingProject = $state(false);

	async function refreshSavedProjects() {
		savedProjects = await listStudioProjects('social', appState.user?.id || 'guest');
	}

	$effect(() => {
		const _uid = appState.user?.id || 'guest';
		void refreshSavedProjects();
	});

	async function handleSaveProject() {
		savingProject = true;
		studioError = null;
		try {
			const safeTitle = projectTitle.trim() || appState.L('Projeto Social Mídia', 'Social Media Project', 'Proyecto Social Media');
			projectTitle = safeTitle;
			const bgBlob = await urlToSerializableBlob(bgImageUrl);
			const frameChildBlobs: Record<string, Blob> = {};
			const serializedVisuals = await Promise.all(
				visualLayers.map(async (l, idx) =>
					l.kind === 'image'
						? {
								...l,
								file: null,
								imgUrl: null,
								frameChildren: serializeFrameChildren(l.frameChildren, `sm_${idx}`, frameChildBlobs),
								imageBlob: l.file ? l.file : await urlToSerializableBlob(l.imgUrl),
								fileName: l.file?.name || `${l.name}.png`
							}
						: { ...l }
				)
			);
			const serializedVideo = videoLayer
				? {
						...videoLayer,
						file: null,
						videoUrl: '',
						videoBlob: videoLayer.file ? videoLayer.file : await urlToSerializableBlob(videoLayer.videoUrl),
						fileName: videoLayer.file?.name || `${videoLayer.name}.mp4`
					}
				: null;
			const serializedAudios = await Promise.all(
				audioLayers.map(async (a) => ({
					...a,
					file: null,
					audioUrl: '',
					audioBlob: a.file ? a.file : await urlToSerializableBlob(a.audioUrl),
					fileName: a.file?.name || `${a.name}.mp3`
				}))
			);
			const now = new Date().toISOString();
			const existing = savedProjects.find((p) => p.id === currentProjectId);
			await saveStudioProject({
				id: currentProjectId,
				studioType: 'social',
				userId: appState.user?.id || 'guest',
				title: safeTitle,
				width: canvasW,
				height: canvasH,
				layerCount: visualLayers.length + (videoLayer ? 1 : 0) + audioLayers.length + 1,
				createdAt: existing?.createdAt || now,
				updatedAt: now,
				state: {
					canvasW,
					canvasH,
					totalDurationSec,
					bgGradient,
					bgPrompt,
					bgBlob,
					frameChildBlobs,
					visualLayers: serializedVisuals,
					videoLayer: serializedVideo,
					audioLayers: serializedAudios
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
		stopPlayback();
		studioError = null;
		const st = proj.state || {};
		currentProjectId = proj.id;
		projectTitle = proj.title;
		canvasW = st.canvasW || proj.width || 1080;
		canvasH = st.canvasH || proj.height || 1080;
		totalDurationSec = st.totalDurationSec || 10;
		bgGradient = st.bgGradient || bgGradient;
		bgPrompt = st.bgPrompt || '';
		bgImageUrl = st.bgBlob ? URL.createObjectURL(st.bgBlob) : null;

		visualLayers = (st.visualLayers || []).map((l: any) => {
			if (l.kind === 'image') {
				const file = blobToFileSafe(l.imageBlob, l.fileName || 'imagem.png');
				return {
					...l,
					file,
					imgUrl: file ? URL.createObjectURL(file) : null,
					isFrame: Boolean(l.isFrame),
					frameChildren: restoreFrameChildren(l.frameChildren, st.frameChildBlobs || {})
				};
			}
			return { ...l, cornerRadius: l.cornerRadius ?? 20 };
		});

		if (st.videoLayer && st.videoLayer.videoBlob) {
			const vf = blobToFileSafe(st.videoLayer.videoBlob, st.videoLayer.fileName || 'video.mp4', 'video/mp4');
			videoLayer = vf ? { ...st.videoLayer, file: vf, videoUrl: URL.createObjectURL(vf) } : null;
		} else {
			videoLayer = null;
		}

		audioLayers = (st.audioLayers || [])
			.map((a: any) => {
				const af = blobToFileSafe(a.audioBlob, a.fileName || 'audio.mp3', 'audio/mpeg');
				if (!af) return null;
				return { ...a, file: af, audioUrl: URL.createObjectURL(af) };
			})
			.filter(Boolean);

		selectedId = visualLayers[0]?.id ?? 'background';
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

	async function persistSocialAutoDraft() {
		if (!autoDraftReady || autoDraftSaving) return;
		autoDraftSaving = true;
		try {
			const bgBlob = await urlToSerializableBlob(bgImageUrl);
			const frameChildBlobs: Record<string, Blob> = {};
			const serializedVisuals = await Promise.all(
				visualLayers.map(async (l, idx) =>
					l.kind === 'image'
						? {
								...l,
								file: null,
								imgUrl: null,
								frameChildren: serializeFrameChildren(l.frameChildren, `sm_auto_${idx}`, frameChildBlobs),
								imageBlob: l.file ? l.file : await urlToSerializableBlob(l.imgUrl),
								fileName: l.file?.name || `${l.name}.png`
							}
						: { ...l }
				)
			);
			const serializedVideo = videoLayer
				? {
						...videoLayer,
						file: null,
						videoUrl: '',
						videoBlob: videoLayer.file ? videoLayer.file : await urlToSerializableBlob(videoLayer.videoUrl),
						fileName: videoLayer.file?.name || `${videoLayer.name}.mp4`
					}
				: null;
			const serializedAudios = await Promise.all(
				audioLayers.map(async (a) => ({
					...a,
					file: null,
					audioUrl: '',
					audioBlob: a.file ? a.file : await urlToSerializableBlob(a.audioUrl),
					fileName: a.file?.name || `${a.name}.mp3`
				}))
			);
			await saveAutoDraft('social', appState.user?.id || 'guest', {
				projectId: currentProjectId,
				projectTitle,
				selectedId,
				formatChosen,
				canvasW,
				canvasH,
				totalDurationSec,
				bgGradient,
				bgPrompt,
				bgBlob,
				frameChildBlobs,
				visualLayers: serializedVisuals,
				videoLayer: serializedVideo,
				audioLayers: serializedAudios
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
			fc: formatChosen,
			w: canvasW,
			h: canvasH,
			d: totalDurationSec,
			bg: bgGradient,
			bgu: Boolean(bgImageUrl),
			vl: visualLayers.map((l) =>
				l.kind === 'image'
					? [l.id, l.x, l.y, l.scale, l.rotation, l.opacity, l.visible, l.brightness, l.contrast, l.gamma, Boolean(l.imgUrl), l.frameChildren?.length || 0]
					: [l.id, l.text, l.x, l.y, l.fontSize, l.color, l.bgColor, l.rotation, l.visible, l.cornerRadius]
			),
			vid: videoLayer ? [videoLayer.id, videoLayer.name, videoLayer.visible] : null,
			aud: audioLayers.map((a) => [a.id, a.name, a.volume, a.trimStartSec, a.trimEndSec])
		});
		if (!autoDraftReady) return;
		if (autoDraftTimer) clearTimeout(autoDraftTimer);
		autoDraftTimer = setTimeout(() => {
			void persistSocialAutoDraft();
		}, 400);
	});

	onMount(() => {
		let active = true;
		void (async () => {
			try {
				const st = await loadAutoDraft<any>('social', appState.user?.id || 'guest');
				if (active && st && Array.isArray(st.visualLayers)) {
					if (st.projectId) currentProjectId = st.projectId;
					if (st.projectTitle) projectTitle = st.projectTitle;
					if (typeof st.formatChosen === 'boolean') formatChosen = st.formatChosen;
					if (st.canvasW) canvasW = st.canvasW;
					if (st.canvasH) canvasH = st.canvasH;
					if (st.totalDurationSec) totalDurationSec = st.totalDurationSec;
					if (st.bgGradient) bgGradient = st.bgGradient;
					if (typeof st.bgPrompt === 'string') bgPrompt = st.bgPrompt;
					bgImageUrl = st.bgBlob ? URL.createObjectURL(st.bgBlob) : null;
					visualLayers = st.visualLayers.map((l: any) => {
						if (l.kind === 'image') {
							const file = blobToFileSafe(l.imageBlob, l.fileName || 'imagem.png');
							return {
								...l,
								file,
								imgUrl: file ? URL.createObjectURL(file) : null,
								isFrame: Boolean(l.isFrame),
								frameChildren: restoreFrameChildren(l.frameChildren, st.frameChildBlobs || {})
							};
						}
						return { ...l, cornerRadius: l.cornerRadius ?? 20 };
					});
					if (st.videoLayer && st.videoLayer.videoBlob) {
						const vf = blobToFileSafe(st.videoLayer.videoBlob, st.videoLayer.fileName || 'video.mp4', 'video/mp4');
						videoLayer = vf ? { ...st.videoLayer, file: vf, videoUrl: URL.createObjectURL(vf) } : null;
					}
					if (Array.isArray(st.audioLayers)) {
						audioLayers = st.audioLayers
							.map((a: any) => {
								const af = blobToFileSafe(a.audioBlob, a.fileName || 'audio.mp3', 'audio/mpeg');
								if (!af) return null;
								return { ...a, file: af, audioUrl: URL.createObjectURL(af) };
							})
							.filter(Boolean);
					}
					selectedId = st.selectedId || visualLayers[0]?.id || 'background';
				}
			} finally {
				autoDraftReady = true;
			}
		})();

		const onVis = () => {
			if (document.visibilityState === 'hidden') void persistSocialAutoDraft();
		};
		const onHide = () => {
			void persistSocialAutoDraft();
		};
		document.addEventListener('visibilitychange', onVis);
		window.addEventListener('pagehide', onHide);
		window.addEventListener('blur', onHide);
		return () => {
			active = false;
			if (autoDraftTimer) clearTimeout(autoDraftTimer);
			void persistSocialAutoDraft();
			document.removeEventListener('visibilitychange', onVis);
			window.removeEventListener('pagehide', onHide);
			window.removeEventListener('blur', onHide);
		};
	});
	let interactionMode = $state<'drag' | 'rotate' | 'resize' | null>(null);
	let dragOrigScale = 60;
	let dragOrigFontSize = 48;
	let dragOrigRotation = 0;
	let rotateCenterX = 0;
	let rotateCenterY = 0;
	let rotateStartAngle = 0;

	function openImageModal(tab: ImageElementsTab, target: 'canvas' | 'frame' = 'canvas') {
		imageModalTab = tab;
		imageModalTarget = target;
		imageModalOpen = true;
	}

	function moveVisualLayerOrder(id: string, delta: number) {
		const idx = visualLayers.findIndex((l) => l.id === id);
		if (idx < 0) return;
		const nextIdx = idx + delta;
		if (nextIdx < 0 || nextIdx >= visualLayers.length) return;
		const copy = [...visualLayers];
		const [item] = copy.splice(idx, 1);
		copy.splice(nextIdx, 0, item);
		visualLayers = copy;
	}

	let pinchSession: PinchSession = createIdlePinchSession();
	let snapCenterX = $state(false);
	let snapCenterY = $state(false);
	const detectDoubleTap = createDoubleTapDetector(300);

	function startDrag(layer: VisualLayer, e: PointerEvent) {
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
		draggingId = layer.id;
		interactionMode = 'drag';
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
		draggingId = null;
		interactionMode = null;
		const target = visualLayers.find((l) => l.id === selectedId) ?? visualLayers[visualLayers.length - 1];
		if (!target) return;
		selectedId = target.id;
		const s = beginPinchGesture(e, {
			x: target.x,
			y: target.y,
			size: target.kind === 'image' ? target.scale : target.fontSize,
			rotation: target.rotation,
			minSize: target.kind === 'image' ? 15 : 18,
			maxSize: target.kind === 'image' ? 200 : 160,
			allowRotate: true
		});
		if (s) pinchSession = s;
	}

	function onTouchMoveStage(e: TouchEvent) {
		if (!pinchSession.active || e.touches.length < 2) return;
		const upd = updatePinchGesture(e, pinchSession, stageEl);
		if (!upd) return;
		const target = visualLayers.find((l) => l.id === selectedId);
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

	function startRotate(layer: VisualLayer, e: PointerEvent) {
		e.stopPropagation();
		e.preventDefault();
		if (!stageEl) return;
		const rect = stageEl.getBoundingClientRect();
		rotateCenterX = rect.left + (layer.x / 100) * rect.width;
		rotateCenterY = rect.top + (layer.y / 100) * rect.height;
		rotateStartAngle = Math.atan2(e.clientY - rotateCenterY, e.clientX - rotateCenterX);
		selectedId = layer.id;
		draggingId = layer.id;
		interactionMode = 'rotate';
		dragOrigRotation = layer.rotation;
	}

	function startResize(layer: VisualLayer, e: PointerEvent) {
		e.stopPropagation();
		e.preventDefault();
		selectedId = layer.id;
		draggingId = layer.id;
		interactionMode = 'resize';
		dragStartX = e.clientX;
		dragStartY = e.clientY;
		if (layer.kind === 'image') {
			dragOrigScale = layer.scale;
		} else {
			dragOrigFontSize = layer.fontSize;
		}
	}

	function onPointerMoveStage(e: PointerEvent) {
		if (!draggingId || !interactionMode || !stageEl) return;
		const layer = visualLayers.find((l) => l.id === draggingId);
		if (!layer) return;
		const rect = stageEl.getBoundingClientRect();

		if (interactionMode === 'drag') {
			const dx = ((e.clientX - dragStartX) / Math.max(1, rect.width)) * 100;
			const dy = ((e.clientY - dragStartY) / Math.max(1, rect.height)) * 100;
			const rawX = Math.max(0, Math.min(100, dragOrigX + dx));
			const rawY = Math.max(0, Math.min(100, dragOrigY + dy));
			const snapped = applyCenterSnap(rawX, rawY);
			layer.x = snapped.x;
			layer.y = snapped.y;
			snapCenterX = snapped.snappedX;
			snapCenterY = snapped.snappedY;
		} else if (interactionMode === 'rotate') {
			const curAngle = Math.atan2(e.clientY - rotateCenterY, e.clientX - rotateCenterX);
			const deg = ((curAngle - rotateStartAngle) * 180) / Math.PI;
			let nextDeg = Math.round(dragOrigRotation + deg);
			if (nextDeg > 180) nextDeg -= 360;
			if (nextDeg < -180) nextDeg += 360;
			layer.rotation = Math.max(-180, Math.min(180, nextDeg));
		} else if (interactionMode === 'resize') {
			const deltaPx = e.clientX - dragStartX + (e.clientY - dragStartY);
			if (layer.kind === 'image') {
				layer.scale = Math.max(15, Math.min(200, Math.round(dragOrigScale + deltaPx * 0.35)));
			} else {
				layer.fontSize = Math.max(18, Math.min(160, Math.round(dragOrigFontSize + deltaPx * 0.28)));
			}
		}
	}

	function endDrag() {
		draggingId = null;
		interactionMode = null;
		snapCenterX = false;
		snapCenterY = false;
	}

	function handleStageKeydown(e: KeyboardEvent) {
		if (e.key !== 'Delete' && e.key !== 'Backspace') return;
		const tag = (e.target as HTMLElement | null)?.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
		if (selectedVisual) {
			e.preventDefault();
			deleteVisualLayer(selectedVisual.id);
		}
	}

	function loadHtmlImg(url: string): Promise<HTMLImageElement> {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.crossOrigin = 'anonymous';
			img.onload = () => resolve(img);
			img.onerror = reject;
			img.src = url;
		});
	}

	async function renderOverlayCanvasBlob(includeBackground: boolean): Promise<Blob> {
		const canvas = document.createElement('canvas');
		canvas.width = canvasW;
		canvas.height = canvasH;
		const ctx = canvas.getContext('2d')!;

		if (includeBackground) {
			const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
			grad.addColorStop(0, '#0b0f19');
			grad.addColorStop(0.55, '#312e81');
			grad.addColorStop(1, '#0e7490');
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, canvasW, canvasH);
			if (bgImageUrl) {
				try {
					const bg = await loadHtmlImg(bgImageUrl);
					const scale = Math.max(canvasW / bg.naturalWidth, canvasH / bg.naturalHeight);
					const dw = bg.naturalWidth * scale;
					const dh = bg.naturalHeight * scale;
					ctx.drawImage(bg, (canvasW - dw) / 2, (canvasH - dh) / 2, dw, dh);
				} catch {
					// mantém gradiente
				}
			}
		}

		for (const layer of visualLayers) {
			if (!layer.visible) continue;
			ctx.save();
			ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity / 100));
			ctx.translate((layer.x / 100) * canvasW, (layer.y / 100) * canvasH);
			ctx.rotate((layer.rotation * Math.PI) / 180);

			if (layer.kind === 'image' && layer.imgUrl) {
				try {
					const img = await loadHtmlImg(layer.imgUrl);
					const adj = createAdjustedImageCanvas(img, {
						brightness: layer.brightness,
						contrast: layer.contrast,
						gamma: layer.gamma
					});
					const maxBox = Math.min(canvasW, canvasH) * 0.6 * (layer.scale / 100);
					const r = Math.min(maxBox / img.naturalWidth, maxBox / img.naturalHeight);
					const dw = img.naturalWidth * r;
					const dh = img.naturalHeight * r;
					if (layer.isFrame && layer.frameChildren?.length) {
						await drawClippedFrameChildren(ctx, dw, dh, layer.frameChildren, loadHtmlImg);
					}
					ctx.drawImage(adj, -dw / 2, -dh / 2, dw, dh);
				} catch {
					// ignora
				}
			} else if (layer.kind === 'text') {
				const content = layer.uppercase ? layer.text.toUpperCase() : layer.text;
				ctx.font = `800 ${layer.fontSize}px "${layer.fontFamily}", sans-serif`;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				if (layer.bgColor && layer.bgColor !== 'transparent') {
					const m = ctx.measureText(content);
					const bw = m.width + 44;
					const bh = layer.fontSize * 1.3;
					const scr = Math.max(0, Math.min(100, layer.cornerRadius ?? 20));
					ctx.fillStyle = layer.bgColor;
					ctx.beginPath();
					if (scr >= 99) {
						ctx.ellipse(0, 0, bw / 2, bh / 2, 0, 0, Math.PI * 2);
					} else {
						ctx.roundRect(-bw / 2, -bh / 2, bw, bh, (Math.min(bw, bh) / 2) * (scr / 100));
					}
					ctx.fill();
				}
				if (layer.shadow) {
					ctx.shadowColor = 'rgba(0,0,0,0.65)';
					ctx.shadowBlur = 14;
					ctx.shadowOffsetY = 4;
				}
				ctx.fillStyle = layer.color;
				ctx.fillText(content, 0, 0);
			}
			ctx.restore();
		}

		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar imagem'))), 'image/png')
		);
	}

	async function handleFinishAndPreview() {
		stopPlayback();
		studioError = null;
		const hasMedia = Boolean(videoLayer?.visible) || audioLayers.some((a) => !a.muted);

		if (hasMedia && token) {
			exportingFinal = true;
			appState.startGlobalLoading(
				appState.L('Finalizando sua mídia...', 'Finalizing your media...', 'Finalizando tu contenido...'),
				appState.L(
					'Mixando vídeo, áudio e camadas para gerar o arquivo final.',
					'Mixing video, audio, and layers to build the final file.',
					'Mezclando video, audio y capas para generar el archivo final.'
				)
			);
			try {
				const overlayBlob = await renderOverlayCanvasBlob(!videoLayer?.visible);
				const res = await api.composeSocialPostVideo(token, {
					canvasBlob: overlayBlob,
					videoFile: videoLayer?.visible ? videoLayer.file : null,
					videoSpec: videoLayer?.visible
						? {
								startSec: videoLayer.startSec,
								trimStartSec: videoLayer.trimStartSec,
								trimEndSec: videoLayer.trimEndSec,
								volume: videoLayer.volume / 100,
								speed: videoLayer.speed,
								muted: videoLayer.muted,
								loop: videoLayer.loop
							}
						: null,
					audioTracks: audioLayers
						.filter((a) => !a.muted)
						.map((a) => ({
							file: a.file,
							spec: {
								startSec: a.startSec,
								trimStartSec: a.trimStartSec,
								trimEndSec: a.trimEndSec,
								volume: a.volume / 100,
								speed: a.speed,
								fadeInSec: a.fadeInSec,
								fadeOutSec: a.fadeOutSec,
								muted: a.muted
							}
						})),
					width: canvasW,
					height: canvasH,
					totalDurationSeconds: totalDurationSec
				});
				onRenderPreview?.(res);
			} catch (err) {
				studioError = toUserSafeError(err, appState.locale);
			} finally {
				exportingFinal = false;
				appState.stopGlobalLoading();
			}
			return;
		}

		// Sem áudio/vídeo -> exporta PNG estático em alta resolução
		appState.startGlobalLoading(
			appState.L('Finalizando seu post...', 'Finalizing your post...', 'Finalizando tu publicación...')
		);
		try {
			const blob = await renderOverlayCanvasBlob(true);
			const blobUrl = URL.createObjectURL(blob);
			const item = {
				fileName: `social_post_${canvasW}x${canvasH}.png`,
				contentType: 'image/png',
				blobUrl,
				blob,
				width: canvasW,
				height: canvasH,
				format: 'PNG'
			};
			onRenderPreview?.({
				title: appState.L('Post Social Mídia Pronto', 'Social Media Post Ready', 'Post de Redes Sociales Listo'),
				subtitle: `${canvasW} × ${canvasH} px`,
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

<svelte:window onpointerup={endDrag} onkeydown={handleStageKeydown} />

<!-- Elementos de áudio ocultos para pré-escuta sincronizada -->
{#each audioLayers as a (a.id)}
	<audio bind:this={audioEls[a.id]} src={a.audioUrl} preload="auto" style="display:none;"></audio>
{/each}

<div class="social-studio">
	{#if !formatChosen}
		<!-- SELETOR INICIAL DE TAMANHO DO POST -->
		<section class="card">
			<h2>📱 {appState.L('Estúdio Social Mídia com IA', 'Social Media Studio with AI', 'Estudio de Redes Sociales con IA')}</h2>
			<p class="muted" style="margin-top: 0.35rem;">
				{appState.L(
					'Escolha o tamanho do seu post ou vídeo curto. Você poderá incluir camadas de imagem, texto, vídeo curto com IA, músicas gratuitas e múltiplas faixas de áudio com IA.',
					'Choose your post or short video size. You can combine image, text, short AI video, royalty-free music and multiple AI audio layers.',
					'Elige el tamaño de tu post o video corto. Podrás combinar imagen, texto, video corto con IA, música gratuita y múltiples capas de audio con IA.'
				)}
			</p>
			<div class="proj-title-field" style="margin-top: 0.85rem;">
				<label for="social-landing-title">
					📝 {appState.L('Título do novo projeto', 'New project title', 'Título del nuevo proyecto')}
				</label>
				<input
					id="social-landing-title"
					type="text"
					bind:value={projectTitle}
					placeholder={appState.L('Digite o título do projeto...', 'Enter project title...', 'Escribe el título del proyecto...')}
				/>
			</div>
			<div class="social-format-grid">
				{#each SOCIAL_FORMATS as fmt}
					{@const shape = getFormatShapeDims(fmt.w, fmt.h, 30)}
					<button
						type="button"
						class="btn btn-secondary social-format-btn social-format-with-shape"
						onclick={() => {
							currentProjectId = generateStudioProjectId('social');
							switchSize(fmt.w, fmt.h);
							formatChosen = true;
						}}
					>
						<span class="social-format-info">
							<strong>{fmt.label}</strong>
							<span class="badge mono">{fmt.w} × {fmt.h} px</span>
						</span>
						<span class="format-shape-slot" aria-hidden="true">
							<span class="format-shape-rect" style="width:{shape.sw}px; height:{shape.sh}px;"></span>
						</span>
					</button>
				{/each}
				<button
					type="button"
					class="btn social-format-btn load-project-card-btn"
					onclick={() => {
						void refreshSavedProjects();
						savedProjectsModalOpen = true;
					}}
				>
					<strong>📂 {appState.L('Carregar Projeto Salvo', 'Load Saved Project', 'Cargar Proyecto Guardado')}</strong>
					<span class="badge mono">{savedProjects.length} {appState.L('salvo(s)', 'saved', 'guardado(s)')}</span>
				</button>
			</div>
		</section>
	{:else}
		<!-- CABEÇALHO DO EDITOR SOCIAL MÍDIA -->
		<section class="card social-head-card">
			<div class="row-between" style="flex-wrap: wrap; gap: 0.65rem;">
				<div class="row-gap" style="flex-wrap: wrap; flex: 1; min-width: 0;">
					<button type="button" class="btn btn-secondary" style="padding: 0.38rem 0.7rem; font-size: 0.8rem;" onclick={() => (formatChosen = false)}>
						← {appState.L('Formatos', 'Formats', 'Formatos')}
					</button>
					<h2>📱 {appState.L('Estúdio Social Mídia com IA', 'Social Media Studio with AI', 'Estudio de Redes Sociales con IA')}</h2>
				</div>

				<div class="row-gap" style="flex-wrap: wrap;">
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
				</div>
			</div>

			<div class="social-ratio-row" style="margin-top: 0.55rem;">
				{#each SOCIAL_FORMATS as fmt}
					<button
						type="button"
						class="btn {canvasW === fmt.w && canvasH === fmt.h ? 'btn-secondary active-fmt' : ''}"
						onclick={() => switchSize(fmt.w, fmt.h)}
					>
						{fmt.label}
					</button>
				{/each}
			</div>

			<!-- SELETOR DE TEMPO TOTAL DA MÍDIA -->
			<div class="duration-bar">
				<label class="dur-label">
					⏱️ {appState.L('Tempo total da mídia:', 'Total media duration:', 'Duración total del medio:')}
					<strong>{totalDurationSec}s</strong>
					<input type="range" min="5" max="60" step="1" bind:value={totalDurationSec} style="max-width: 220px;" />
				</label>
				<button type="button" class="btn btn-secondary" onclick={togglePlayback}>
					{isPlaying ? '⏹️ ' + appState.L('Parar', 'Stop', 'Detener') : '▶️ ' + appState.L('Testar Prévia', 'Play Preview', 'Probar Vista Previa')}
					{#if isPlaying} ({playheadSec.toFixed(1)}s){/if}
				</button>
			</div>
		</section>

		{#if studioError}
			<div class="banner-err">⚠️ {studioError}</div>
		{/if}
		{#if studioInfo}
			<div class="banner-ok">✅ {studioInfo}</div>
		{/if}

		<!-- WORKSPACE PRINCIPAL: PAINEL LATERAL DE CAMADAS/MÍDIA + PALCO FLUIDO -->
		<div class="social-workspace">
			<aside class="card social-sidebar">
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
					<div class="social-add-row">
						<button type="button" class="btn btn-secondary" onclick={() => openImageModal('local', 'canvas')}>
							🖼️ + {appState.L('Imagem', 'Image', 'Imagen')}
						</button>
						<button type="button" class="btn btn-secondary" onclick={addTextLayer}>
							🔤 + {appState.L('Texto', 'Text', 'Texto')}
						</button>
						<button type="button" class="btn btn-secondary" onclick={() => void openVideoMenuPopup('cam')}>
							📹 + {appState.L('Vídeo', 'Video', 'Video')}
						</button>
						<button type="button" class="btn btn-secondary" onclick={() => openAudioMenuPopup('mic')}>
							🎙️ + {appState.L('Áudio', 'Audio', 'Audio')}
						</button>
					</div>
				</div>

				<!-- LISTA UNIFICADA DE CAMADAS EXPANSÍVEL COM ARRASTAR (MOUSE & TOQUE MOBILE) -->
				<div class="social-block">
					<button
						type="button"
						class="layers-accordion-btn"
						aria-expanded={layersPanelOpen}
						onclick={() => (layersPanelOpen = !layersPanelOpen)}
					>
						<span>📚 {appState.L('Camadas (Visual, Vídeo & Áudio)', 'Layers (Visual, Video & Audio)', 'Capas (Visual, Video y Audio)')} ({visualLayers.length + (videoLayer ? 1 : 0) + audioLayers.length + 1})</span>
						<span>{layersPanelOpen ? '▴' : '▾'}</span>
					</button>
					{#if layersPanelOpen}
						<div class="layers-drag-hint">
							⠿ {appState.L('Segure e arraste para subir ou descer a camada', 'Hold and drag to move layer up or down', 'Mantén presionado y arrastra para mover la capa')}
						</div>
						<div class="social-layers-list">
							{#each [...visualLayers].reverse() as layer, revIdx}
								{@const realIdx = visualLayers.length - 1 - revIdx}
								<div
									class="social-layer-row"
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
										onpointerdown={(e) => startVisualLayerReorder(e, layer.id)}
										onpointermove={moveVisualLayerReorder}
										onpointerup={endVisualLayerReorder}
										onpointercancel={endVisualLayerReorder}
									>
										⠿
									</span>
									<button
										type="button"
										class="layer-sel"
										onclick={() => {
											selectedId = layer.id;
											if (layer.kind === 'image' && layer.isFrame) editingFrameId = layer.id;
										}}
									>
										<span>{layer.kind === 'image' ? '🖼️' : '🔤'}</span>
										<span class="truncate">{layer.name}{layer.kind === 'image' && layer.isFrame ? ` (${layer.frameChildren?.length ?? 0})` : ''}</span>
									</button>
									<div class="layer-btns">
										<button type="button" title={appState.L('Mover para frente', 'Bring forward', 'Traer al frente')} disabled={realIdx === visualLayers.length - 1} onclick={() => moveVisualLayerOrder(layer.id, 1)}>↑</button>
										<button type="button" title={appState.L('Mover para trás', 'Send backward', 'Enviar atrás')} disabled={realIdx === 0} onclick={() => moveVisualLayerOrder(layer.id, -1)}>↓</button>
										<button type="button" onclick={() => (layer.visible = !layer.visible)}>{layer.visible ? '👁️' : '🙈'}</button>
										<button type="button" title={appState.t.layerDeleteTooltip} onclick={() => deleteVisualLayer(layer.id)}>✕</button>
									</div>
								</div>
							{/each}

							{#if videoLayer}
								<div class="social-layer-row" class:selected={selectedId === videoLayer.id}>
									<button type="button" class="layer-sel" onclick={() => (selectedId = videoLayer!.id)}>
										<span>🎬</span>
										<span class="truncate">{videoLayer.name} ({videoLayer.trimStartSec}s–{videoLayer.trimEndSec}s)</span>
									</button>
									<div class="layer-btns">
										<button type="button" class="mini-edit-btn" title={appState.L('Editar Vídeo', 'Edit Video', 'Editar Video')} onclick={() => (editingVideoOpen = true)}>
											✏️
										</button>
										<button type="button" onclick={() => (videoLayer = null)}>✕</button>
									</div>
								</div>
							{/if}

							{#each audioLayers as aud (aud.id)}
								<div class="social-layer-row audio-row" class:selected={selectedId === aud.id}>
									<button type="button" class="layer-sel" onclick={() => (selectedId = aud.id)}>
										<span>{aud.sourceType === 'music' ? '🎵' : '🎙️'}</span>
										<span class="truncate">{aud.name} ({aud.startSec}s · {Math.round(aud.volume)}%)</span>
									</button>
									<div class="layer-btns">
										<button type="button" class="mini-edit-btn" title={appState.L('Editar Áudio', 'Edit Audio', 'Editar Audio')} onclick={() => openAudioEditorPopup(aud)}>
											🎚️
										</button>
										<button type="button" onclick={() => (audioLayers = audioLayers.filter((x) => x.id !== aud.id))}>✕</button>
									</div>
								</div>
							{/each}

							<button type="button" class="social-layer-row" class:selected={selectedId === 'background'} onclick={() => (selectedId = 'background')}>
								<span>🎨 {appState.L('Fundo do Post', 'Post Background', 'Fondo del Post')}</span>
							</button>
						</div>
					{/if}
				</div>

				<!-- PROPRIEDADES DA CAMADA SELECIONADA -->
				<div class="social-block">
					{#if selectedVisual?.kind === 'text'}
						<div class="social-block-title">🔤 {appState.L('Editar Texto', 'Edit Text', 'Editar Texto')}</div>
						<input type="text" bind:value={selectedVisual.text} />
						<select bind:value={selectedVisual.fontFamily} style="margin-top: 0.4rem;">
							{#each SOCIAL_FONTS as f}<option value={f}>{f}</option>{/each}
						</select>
						<label class="tiny-range" style="margin-top: 0.4rem;">
							{appState.L('Tamanho', 'Size', 'Tamaño')}: {selectedVisual.fontSize}px
							<input type="range" min="18" max="160" bind:value={selectedVisual.fontSize} />
						</label>
						<label class="tiny-range" style="margin-top: 0.35rem;">
							{appState.L('Rotação', 'Rotation', 'Rotación')}: {selectedVisual.rotation}°
							<input type="range" min="-180" max="180" bind:value={selectedVisual.rotation} />
						</label>
						<label class="tiny-range" style="margin-top: 0.35rem;">
							{appState.L('Opacidade', 'Opacity', 'Opacidad')}: {selectedVisual.opacity}%
							<input type="range" min="10" max="100" bind:value={selectedVisual.opacity} />
						</label>
						<label class="tiny-range" style="margin-top: 0.35rem;">
							{appState.L('Suavização de Cantos', 'Corner Smoothness', 'Suavizado de Esquinas')}: {selectedVisual.cornerRadius ?? 20}%
							<input type="range" min="0" max="100" bind:value={selectedVisual.cornerRadius} />
						</label>
						<div style="margin-top: 0.45rem;">
							<ColorPalettePicker bind:value={selectedVisual.color} />
						</div>
						<button
							type="button"
							class="btn full"
							style="margin-top: 0.55rem; border-color: var(--danger); color: var(--danger);"
							onclick={() => deleteVisualLayer(selectedVisual.id)}
						>
							🗑️ {appState.L('Excluir esta camada', 'Delete this layer', 'Eliminar esta capa')}
						</button>
					{:else if selectedVisual?.kind === 'image'}
						<div class="social-block-title">🖼️ {appState.L('Editar Imagem / Elemento', 'Edit Image / Element', 'Editar Imagen / Elemento')}</div>
						<label class="tiny-range">
							{appState.L('Tamanho', 'Size', 'Tamaño')}: {selectedVisual.scale}%
							<input type="range" min="15" max="200" bind:value={selectedVisual.scale} />
						</label>
						<label class="tiny-range" style="margin-top: 0.35rem;">
							{appState.L('Rotação', 'Rotation', 'Rotación')}: {selectedVisual.rotation}°
							<input type="range" min="-180" max="180" bind:value={selectedVisual.rotation} />
						</label>
						<label class="tiny-range" style="margin-top: 0.35rem;">
							{appState.L('Opacidade', 'Opacity', 'Opacidad')}: {selectedVisual.opacity}%
							<input type="range" min="10" max="100" bind:value={selectedVisual.opacity} />
						</label>
						<label class="tiny-range" style="margin-top: 0.35rem;">
							{appState.L('Suavização de Cantos', 'Corner Smoothness', 'Suavizado de Esquinas')}: {selectedVisual.cornerRadius ?? 20}%
							<input type="range" min="0" max="100" bind:value={selectedVisual.cornerRadius} />
						</label>
						<ToneAdjustmentsPanel
							bind:brightness={selectedVisual.brightness}
							bind:contrast={selectedVisual.contrast}
							bind:gamma={selectedVisual.gamma}
							compact
						/>
						<div style="display:flex; flex-direction:column; gap:0.35rem; margin-top: 0.45rem;">
							<label style="display:flex; align-items:center; gap:0.4rem; font-size:0.8rem; font-weight:700; cursor:pointer;">
								<input type="checkbox" bind:checked={selectedVisual.isFrame} style="width:auto;" />
								<span>🖼️ {appState.L('Modo Moldura (recorte interno)', 'Frame Mode (inner clipping)', 'Modo Marco (recorte interno)')}</span>
							</label>
							{#if selectedVisual.isFrame}
								<button type="button" class="btn btn-secondary full" onclick={() => (editingFrameId = selectedVisual.id)}>
									📂 {appState.L('Editar Camadas da Moldura', 'Edit Frame Layers', 'Editar Capas del Marco')} ({selectedVisual.frameChildren?.length ?? 0})
								</button>
							{/if}
						</div>
						<button
							type="button"
							class="btn full"
							style="margin-top: 0.55rem; border-color: var(--danger); color: var(--danger);"
							onclick={() => deleteVisualLayer(selectedVisual.id)}
						>
							🗑️ {appState.L('Excluir esta camada', 'Delete this layer', 'Eliminar esta capa')}
						</button>
					{:else}
						<div class="social-block-title">🎨 {appState.L('Fundo com IA', 'Background with AI', 'Fondo con IA')}</div>
						<AutoGrowPromptBox
							compact
							minRows={2}
							placeholder={appState.L('Descreva o fundo do post...', 'Describe the post background...', 'Describe el fondo del post...')}
							bind:value={bgPrompt}
						/>
						<button type="button" class="btn btn-secondary full" class:btn-loading={generatingBg} style="margin-top: 0.45rem;" disabled={generatingBg} onclick={handleGenerateBgWithAi}>
							{generatingBg ? appState.t.processing : '✨ ' + appState.L('Gerar Fundo com IA', 'Generate Background with AI', 'Generar Fondo con IA')}
						</button>
						{#if bgImageUrl}
							<button
								type="button"
								class="btn full"
								style="margin-top: 0.4rem; border-color: var(--danger); color: var(--danger);"
								onclick={() => (bgImageUrl = null)}
							>
								🗑️ {appState.L('Apagar Fundo', 'Clear Background', 'Borrar Fondo')}
							</button>
						{/if}
						<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>
					{/if}
				</div>
				{/if}

				<!-- BOTÃO PRINCIPAL EXCLUSIVO PARA FINALIZAR (DESKTOP) -->
				<button type="button" class="btn btn-primary full desktop-only-finalize-btn" style="padding: 0.85rem;" disabled={exportingFinal} onclick={handleFinishAndPreview}>
					{exportingFinal
						? appState.t.processing
						: '✨ ' + appState.L('Finalizar & Pré-visualizar', 'Finish & Preview', 'Finalizar y Previsualizar')}
				</button>
			</aside>

			<!-- PALCO CENTRAL + MINI-LINHA DO TEMPO DE ÁUDIO E VÍDEO -->
			<section class="card social-stage-card">
				<div class="mobile-gesture-hint">
					🤏 {appState.L('Pinça: tamanho', 'Pinch: resize', 'Pellizco: tamaño')} · 🔄 {appState.L('2 dedos: girar', '2 fingers: rotate', '2 dedos: rotar')} · ✋ {appState.L('Arraste: mover', 'Drag: move', 'Arrastra: mover')} · 👆2× {appState.L('Centralizar', 'Center', 'Centrar')}
				</div>
				<div class="social-stage-viewport">
					<div
						bind:this={stageEl}
						bind:clientWidth={stageRenderW}
						class="social-stage ratio-{stageOrientation}"
						style="aspect-ratio: {canvasW} / {canvasH}; --stage-ratio: {canvasW / canvasH}; background: {bgImageUrl ? '#0b0f19' : bgGradient};"
						role="application"
						onpointermove={onPointerMoveStage}
						ontouchstart={onTouchStartStage}
						ontouchmove={onTouchMoveStage}
						ontouchend={onTouchEndStage}
						ontouchcancel={onTouchEndStage}
						onclick={() => (selectedId = 'background')}
					>
						{#if snapCenterX}
							<div class="snap-guide-v" aria-hidden="true"></div>
						{/if}
						{#if snapCenterY}
							<div class="snap-guide-h" aria-hidden="true"></div>
						{/if}
						{#if videoLayer?.visible}
							<video
								bind:this={stageVideoEl}
								src={videoLayer.videoUrl}
								class="stage-media-bg"
								loop={videoLayer.loop}
								muted={videoLayer.muted}
								playsinline
								style="filter: brightness({videoLayer.brightness}%) contrast({videoLayer.contrast}%);"
							></video>
						{:else if bgImageUrl}
							<img src={bgImageUrl} alt="Background" class="stage-media-bg" draggable="false" />
						{/if}

						{#each visualLayers as layer, layerIdx (layer.id)}
							{#if layer.visible}
								<div
									class="social-item"
									class:selected={selectedId === layer.id}
									style="left:{layer.x}%; top:{layer.y}%; z-index: {10 + layerIdx}; opacity:{layer.opacity / 100}; transform: translate(-50%,-50%) rotate({layer.rotation}deg);"
									role="button"
									tabindex="0"
									onpointerdown={(e) => startDrag(layer, e)}
									onclick={(e) => e.stopPropagation()}
								>
									{#if layer.kind === 'image' && layer.imgUrl}
										<div class="social-frame-shell">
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
																style="left:{fc.x}%; top:{fc.y}%; color:{fc.color || '#FFFFFF'}; font-family:'{fc.fontFamily || 'Plus Jakarta Sans'}',sans-serif; font-size:{Math.max(10, Math.round(((fc.fontSize ?? 16) / 100) * Math.max(70, Math.round(Math.min(canvasW, canvasH) * 0.5 * (layer.scale / 100) * stageScale))))}px; opacity:{(fc.opacity ?? 100) / 100}; transform: translate(-50%,-50%) rotate({fc.rotation ?? 0}deg) scale({(fc.scale ?? 100) / 100});"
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
												style="position: relative; z-index: 2; max-width: {Math.max(70, Math.round(Math.min(canvasW, canvasH) * 0.5 * (layer.scale / 100) * stageScale))}px; display:block; pointer-events:none; filter: brightness({layer.brightness}%) contrast({layer.contrast}%);"
												draggable="false"
											/>
										</div>
									{:else if layer.kind === 'text'}
										{@const socCr = layer.cornerRadius ?? 20}
										<div
											class="social-text"
											style="font-family:'{layer.fontFamily}',sans-serif; font-size:{Math.max(10, Math.round(layer.fontSize * stageScale))}px; color:{layer.color}; background:{layer.bgColor}; border-radius: {socCr >= 100 ? '50%' : `${(socCr / 2).toFixed(1)}%`}; text-shadow:{layer.shadow ? '0 3px 10px rgba(0,0,0,0.65)' : 'none'};"
										>
											{layer.uppercase ? layer.text.toUpperCase() : layer.text}
										</div>
									{/if}

									{#if selectedId === layer.id}
										<div class="social-top-actions">
											<button
												type="button"
												class="social-box-rotate"
												title={appState.t.layerRotateTooltip}
												aria-label={appState.t.layerRotateTooltip}
												onpointerdown={(e) => startRotate(layer, e)}
											>
												↻
											</button>
											<button
												type="button"
												class="social-box-delete"
												title={appState.t.layerDeleteTooltip}
												aria-label={appState.t.layerDeleteTooltip}
												onpointerdown={(e) => e.stopPropagation()}
												onclick={(e) => {
													e.stopPropagation();
													deleteVisualLayer(layer.id);
												}}
											>
												🗑️
											</button>
										</div>
										<div class="social-box-handle nw" title={appState.L('Redimensionar', 'Resize', 'Redimensionar')} onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="social-box-handle ne" title={appState.L('Redimensionar', 'Resize', 'Redimensionar')} onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="social-box-handle sw" title={appState.L('Redimensionar', 'Resize', 'Redimensionar')} onpointerdown={(e) => startResize(layer, e)}></div>
										<div class="social-box-handle se" title={appState.L('Redimensionar', 'Resize', 'Redimensionar')} onpointerdown={(e) => startResize(layer, e)}></div>
									{/if}
								</div>
							{/if}
						{/each}
					</div>
				</div>

				<!-- LINHA DO TEMPO REMODELADA (RÉGUA DE TEMPO + ARRASTE DE CLIPS + TOOLTIPS + MOBILE) -->
				<div
					class="mini-timeline"
					role="region"
					aria-label={appState.L('Linha do Tempo', 'Timeline', 'Línea de Tiempo')}
					onpointermove={moveTimelineClipDrag}
					onpointerup={endTimelineClipDrag}
					onpointercancel={endTimelineClipDrag}
				>
					<div class="row-between" style="flex-wrap: wrap; gap: 0.4rem;">
						<span class="muted" style="font-size: 0.78rem; font-weight: 800;">
							🎞️ {appState.L('Linha do Tempo — arraste os clips para posicionar o início', 'Timeline — drag clips to set start time', 'Línea de Tiempo — arrastra los clips para fijar el inicio')}
						</span>
						<span class="badge mono">{playheadSec.toFixed(1)}s / {totalDurationSec}s</span>
					</div>

					<!-- RÉGUA DE TEMPO TOTAL DO VÍDEO -->
					<div class="tl-ruler-row">
						<span class="tl-ruler-spacer">{appState.L('Camadas', 'Layers', 'Capas')}</span>
						<div class="tl-ruler">
							{#each timelineRulerMarks as mark}
								<span class="tl-mark" style="left: {mark.pct}%;">{mark.sec}s</span>
							{/each}
							<div class="tl-playhead" style="left: {Math.min(100, (playheadSec / Math.max(1, totalDurationSec)) * 100)}%;"></div>
						</div>
						<span class="tl-ruler-act"></span>
					</div>

					<!-- CAMADAS VISUAIS (IMAGENS E TEXTOS) COM TOOLTIP DO NOME DA CAMADA -->
					{#each visualLayers as vLayer (vLayer.id)}
						<div class="tl-row">
							<span
								class="tl-label truncate"
								title={vLayer.kind === 'text' ? `${vLayer.name}: ${vLayer.text}` : vLayer.name}
							>
								{vLayer.kind === 'image' ? '🖼️' : '🔤'} {vLayer.name}
							</span>
							<div class="tl-track">
								<div
									class="tl-clip tl-visual"
									title={vLayer.kind === 'text' ? `${vLayer.name}: ${vLayer.text}` : vLayer.name}
									style="left: 0%; width: 100%;"
								>
									<span class="tl-clip-txt">{vLayer.kind === 'text' ? vLayer.text : vLayer.name}</span>
								</div>
								<div class="tl-playhead" style="left: {Math.min(100, (playheadSec / Math.max(1, totalDurationSec)) * 100)}%;"></div>
							</div>
							<button type="button" class="btn btn-secondary tl-edit-btn" onclick={() => (selectedId = vLayer.id)}>
								✏️
							</button>
						</div>
					{/each}

					<!-- CAMADA DE VÍDEO (ARRASTÁVEL + TOOLTIP COM NOME DA CAMADA) -->
					{#if videoLayer}
						{@const vidDur = Math.max(0.5, videoLayer.trimEndSec - videoLayer.trimStartSec)}
						<div class="tl-row">
							<span class="tl-label truncate" title={videoLayer.name}>
								🎬 {videoLayer.name}
							</span>
							<div class="tl-track">
								<div
									class="tl-clip tl-video tl-draggable"
									role="slider"
									tabindex="0"
									aria-label={videoLayer.name}
									aria-valuemin={0}
									aria-valuemax={totalDurationSec}
									aria-valuenow={videoLayer.startSec}
									title={`${videoLayer.name} (${videoLayer.startSec}s → ${(videoLayer.startSec + vidDur).toFixed(1)}s)`}
									style="left:{Math.min(95, (videoLayer.startSec / totalDurationSec) * 100)}%; width:{Math.min(100, (vidDur / totalDurationSec) * 100)}%;"
									onpointerdown={(e) => startTimelineClipDrag('video', videoLayer!.id, videoLayer!.startSec, e)}
								>
									<span class="tl-clip-txt">↔ {videoLayer.startSec}s</span>
								</div>
								<div class="tl-playhead" style="left: {Math.min(100, (playheadSec / Math.max(1, totalDurationSec)) * 100)}%;"></div>
							</div>
							<button type="button" class="btn btn-secondary tl-edit-btn" onclick={() => (editingVideoOpen = true)}>
								✏️ {appState.L('Editar', 'Edit', 'Editar')}
							</button>
						</div>
					{/if}

					<!-- CAMADAS DE ÁUDIO (ARRASTÁVEIS PARA COLAGEM SEQUENCIAL + TOOLTIP COM TEXTO DO ÁUDIO) -->
					{#each audioLayers as aud (aud.id)}
						{@const audDur = Math.max(0.5, aud.trimEndSec - aud.trimStartSec)}
						{@const audTooltip = aud.scriptText ? aud.scriptText : aud.name}
						<div class="tl-row">
							<span class="tl-label truncate" title={audTooltip}>
								{aud.name}
							</span>
							<div class="tl-track">
								<div
									class="tl-clip tl-audio tl-draggable"
									class:muted-clip={aud.muted}
									role="slider"
									tabindex="0"
									aria-label={audTooltip}
									aria-valuemin={0}
									aria-valuemax={totalDurationSec}
									aria-valuenow={aud.startSec}
									title={`${audTooltip} (${aud.startSec}s → ${(aud.startSec + audDur).toFixed(1)}s)`}
									style="left:{Math.min(95, (aud.startSec / totalDurationSec) * 100)}%; width:{Math.min(100, (audDur / totalDurationSec) * 100)}%;"
									onpointerdown={(e) => startTimelineClipDrag('audio', aud.id, aud.startSec, e)}
								>
									<span class="tl-clip-txt">↔ {aud.startSec}s</span>
								</div>
								<div class="tl-playhead" style="left: {Math.min(100, (playheadSec / Math.max(1, totalDurationSec)) * 100)}%;"></div>
							</div>
							<button type="button" class="btn btn-secondary tl-edit-btn" onclick={() => openAudioEditorPopup(aud)}>
								🎚️ {appState.L('Editar', 'Edit', 'Editar')}
							</button>
						</div>
					{/each}

					{#if !videoLayer && audioLayers.length === 0}
						<p class="muted" style="font-size: 0.76rem; margin: 0.15rem 0 0;">
							{appState.L(
								'Adicione vídeos ou áudios em "Criar novo" para arrastá-los e montar sua colagem na linha do tempo.',
								'Add videos or audios in "Create new" to drag and arrange them along the timeline.',
								'Añade videos o audios en "Crear nuevo" para arrastrarlos y armar tu mezcla en la línea de tiempo.'
							)}
						</p>
					{/if}
				</div>
			</section>
		</div>

		<div class="mobile-bottom-finalize-bar">
			<button type="button" class="btn btn-primary full" style="padding: 0.9rem;" disabled={exportingFinal} onclick={handleFinishAndPreview}>
				{exportingFinal
					? appState.t.processing
					: '✨ ' + appState.L('Finalizar & Pré-visualizar', 'Finish & Preview', 'Finalizar y Previsualizar')}
			</button>
		</div>
	{/if}
</div>

<!-- SELETOR UNIFICADO DE NARRADORES OFICIAIS (USADO TANTO NO CRIADOR POR TEXTO QUANTO NO EDITOR DE VOZ) -->
{#snippet narratorPicker(selectedVoiceId: string, onSelect: (id: string) => void)}
	<div class="narrator-filter-row">
		<button type="button" class="btn {narratorGenderFilter === 'all' ? 'btn-secondary active-fmt' : ''}" onclick={() => (narratorGenderFilter = 'all')}>
			{appState.L('Todos', 'All', 'Todos')} ({narratorVoices.length})
		</button>
		<button type="button" class="btn {narratorGenderFilter === 'female' ? 'btn-secondary active-fmt' : ''}" onclick={() => (narratorGenderFilter = 'female')}>
			👩 {appState.L('Femininas', 'Female', 'Femeninas')}
		</button>
		<button type="button" class="btn {narratorGenderFilter === 'male' ? 'btn-secondary active-fmt' : ''}" onclick={() => (narratorGenderFilter = 'male')}>
			🎙️ {appState.L('Masculinas', 'Male', 'Masculinas')}
		</button>
		<button type="button" class="btn {narratorGenderFilter === 'neutral' ? 'btn-secondary active-fmt' : ''}" onclick={() => (narratorGenderFilter = 'neutral')}>
			✨ {appState.L('Neutras', 'Neutral', 'Neutras')}
		</button>
	</div>

	{#if loadingNarrators}
		<p class="muted" style="font-size: 0.84rem;">⏳ {appState.L('Carregando narradores oficiais...', 'Loading official narrators...', 'Cargando narradores oficiales...')}</p>
	{:else if filteredNarrators.length === 0}
		<p class="muted" style="font-size: 0.84rem;">{appState.L('Nenhum narrador disponível neste filtro.', 'No narrators available in this filter.', 'No hay narradores disponibles en este filtro.')}</p>
	{:else}
		<div class="voice-grid">
			{#each filteredNarrators as v (v.voiceId)}
				<div
					class="voice-card"
					class:selected={selectedVoiceId === v.voiceId}
					role="button"
					tabindex="0"
					onclick={() => onSelect(v.voiceId)}
					onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(v.voiceId)}
				>
					<span class="voice-ico" aria-hidden="true">{narratorGenderIcon(v.gender)}</span>
					<div class="voice-meta">
						<strong title={formatVoiceDisplayName(v.name)}>{formatVoiceDisplayName(v.name)}</strong>
						<small>{formatUseCase(v.useCase) || formatUseCase(v.accent) || formatUseCase(v.gender)}</small>
					</div>
					{#if v.previewUrl || v.voiceId}
						<button
							type="button"
							class="voice-preview-btn"
							disabled={loadingPreviewVoiceId === v.voiceId}
							title={appState.L('Ouvir amostra real do narrador em Português', 'Listen to narrator sample in English', 'Escuchar muestra del narrador en Español')}
							onclick={(e) => void toggleNarratorPreview(v, e)}
						>
							{loadingPreviewVoiceId === v.voiceId ? '⏳' : previewingVoiceId === v.voiceId ? '⏹️' : '🔊'}
						</button>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
{/snippet}

<!-- POPUP DE EDIÇÃO DE ÁUDIO (MESMO ESTILO DA GALERIA + MESMO SELETOR DE NARRADORES DO CRIADOR) -->
{#if editingAudio}
	<div class="sg-backdrop" role="dialog" aria-modal="true" tabindex="-1" onclick={closeAudioEditorPopup}>
		<div class="sg-modal card" onclick={(e) => e.stopPropagation()}>
			<div class="sg-head">
				<div>
					<h3>🎚️ {appState.L('Editor de Áudio', 'Audio Editor', 'Editor de Audio')} — {editingAudio.name}</h3>
				</div>
				<button type="button" class="btn" onclick={closeAudioEditorPopup} aria-label={appState.t.galleryClose}>
					✕ {appState.t.galleryClose}
				</button>
			</div>

			<div class="sg-body-wrap">
				<audio src={editingAudio.audioUrl} controls controlslist="nodownload" style="width: 100%; margin-bottom: 0.85rem;"></audio>

				{#if editingAudio.durationSec > 60}
					{@const windowLen = Math.min(editingAudio.durationSec, Math.max(1, totalDurationSec))}
					{@const maxWindowStart = Math.max(0, editingAudio.durationSec - windowLen)}
					{@const leftPct = (editingAudio.trimStartSec / Math.max(1, editingAudio.durationSec)) * 100}
					{@const widthPct = Math.max(2, ((editingAudio.trimEndSec - editingAudio.trimStartSec) / Math.max(1, editingAudio.durationSec)) * 100)}
					<div class="long-audio-trim-box">
						<div class="row-between" style="flex-wrap: wrap; gap: 0.45rem; margin-bottom: 0.45rem;">
							<strong>
								✂️ {appState.L(
									`Música longa (${formatMmSs(editingAudio.durationSec)}) — Selecione o trecho para o projeto (${totalDurationSec}s)`,
									`Long track (${formatMmSs(editingAudio.durationSec)}) — Select segment for project (${totalDurationSec}s)`,
									`Pista larga (${formatMmSs(editingAudio.durationSec)}) — Selecciona el tramo para el proyecto (${totalDurationSec}s)`
								)}
							</strong>
							<span class="badge mono">
								{formatMmSs(editingAudio.trimStartSec)} → {formatMmSs(editingAudio.trimEndSec)}
							</span>
						</div>

						<div class="trim-visual-bar" aria-hidden="true">
							<div class="trim-visual-window" style="left: {leftPct}%; width: {widthPct}%;"></div>
						</div>

						<label class="tiny-range" style="margin-top: 0.45rem;">
							{appState.L(
								'Deslize para escolher qual parte da música entra no intervalo do projeto:',
								'Slide to pick which part of the song fits the project interval:',
								'Desliza para elegir qué parte de la música entra en el intervalo del proyecto:'
							)}
							<input
								type="range"
								min="0"
								max={maxWindowStart}
								step="0.5"
								value={editingAudio.trimStartSec}
								oninput={(e) => editingAudio && moveAudioSegmentWindow(editingAudio, Number((e.currentTarget as HTMLInputElement).value))}
							/>
						</label>

						<div class="row-between" style="flex-wrap: wrap; gap: 0.45rem; margin-top: 0.5rem;">
							<div class="row-gap" style="flex-wrap: wrap;">
								<button type="button" class="btn" style="padding: 0.25rem 0.55rem; font-size: 0.74rem;" onclick={() => editingAudio && moveAudioSegmentWindow(editingAudio, 0)}>
									{appState.L('Início', 'Start', 'Inicio')}
								</button>
								<button type="button" class="btn" style="padding: 0.25rem 0.55rem; font-size: 0.74rem;" onclick={() => editingAudio && moveAudioSegmentWindow(editingAudio, maxWindowStart * 0.3)}>
									30%
								</button>
								<button type="button" class="btn" style="padding: 0.25rem 0.55rem; font-size: 0.74rem;" onclick={() => editingAudio && moveAudioSegmentWindow(editingAudio, maxWindowStart * 0.5)}>
									{appState.L('Meio', 'Middle', 'Medio')}
								</button>
								<button type="button" class="btn" style="padding: 0.25rem 0.55rem; font-size: 0.74rem;" onclick={() => editingAudio && moveAudioSegmentWindow(editingAudio, maxWindowStart)}>
									{appState.L('Final', 'End', 'Final')}
								</button>
							</div>
							<button type="button" class="btn btn-secondary" style="padding: 0.35rem 0.75rem; font-size: 0.78rem;" onclick={() => editingAudio && toggleTrimSegmentPreview(editingAudio)}>
								{previewingTrimSegment
									? '⏹️ ' + appState.L('Parar Trecho', 'Stop Segment', 'Detener Tramo')
									: '▶️ ' + appState.L('Ouvir Trecho Selecionado', 'Preview Selected Segment', 'Escuchar Tramo Seleccionado')}
							</button>
						</div>
					</div>
				{/if}

				<div class="f-grid-2">
					<label class="tiny-range">
						{appState.L('Início na linha do tempo (s)', 'Timeline start (s)', 'Inicio en línea de tiempo (s)')}: <strong>{editingAudio.startSec}s</strong>
						<input type="range" min="0" max={Math.max(0, totalDurationSec - 1)} step="0.5" bind:value={editingAudio.startSec} />
					</label>
					<label class="tiny-range">
						{appState.L('Volume', 'Volume', 'Volumen')}: <strong>{editingAudio.volume}%</strong>
						<input type="range" min="0" max="150" step="5" bind:value={editingAudio.volume} />
					</label>
					<label class="tiny-range">
						{appState.L('Corte inicial (s)', 'Trim start (s)', 'Recorte inicial (s)')}: <strong>{editingAudio.trimStartSec}s</strong>
						<input type="range" min="0" max={Math.max(0.5, editingAudio.durationSec - 0.5)} step="0.5" bind:value={editingAudio.trimStartSec} />
					</label>
					<label class="tiny-range">
						{appState.L('Corte final (s)', 'Trim end (s)', 'Recorte final (s)')}: <strong>{editingAudio.trimEndSec}s</strong>
						<input type="range" min={Math.min(editingAudio.durationSec, editingAudio.trimStartSec + 0.5)} max={editingAudio.durationSec} step="0.5" bind:value={editingAudio.trimEndSec} />
					</label>
					<label class="tiny-range">
						{appState.L('Velocidade', 'Speed', 'Velocidad')}: <strong>{editingAudio.speed.toFixed(2)}x</strong>
						<input type="range" min="0.75" max="1.5" step="0.05" bind:value={editingAudio.speed} />
					</label>
					<label class="tiny-range">
						Fade In / Out: <strong>{editingAudio.fadeInSec}s / {editingAudio.fadeOutSec}s</strong>
						<input type="range" min="0" max="3" step="0.2" bind:value={editingAudio.fadeOutSec} />
					</label>
				</div>

				<label class="row-gap" style="margin: 0.65rem 0; font-size: 0.85rem; font-weight: 600;">
					<input type="checkbox" bind:checked={editingAudio.muted} style="width: auto;" />
					{appState.L('Silenciar esta faixa', 'Mute this track', 'Silenciar esta pista')}
				</label>

				<!-- TROCA DE NARRADOR COM IA (TEXTO SALVO EDITÁVEL + MESMO SISTEMA DO CRIADOR) -->
				<div class="voice-change-box">
					<div class="pro-cost-banner" style="margin-bottom: 0.5rem;">
						<div>
							<div>🗣️ {appState.L('Trocar Narrador / Ajustar Texto com IA (Pro)', 'Change Narrator / Fine-Tune Script with AI (Pro)', 'Cambiar Narrador / Ajustar Guion con IA (Pro)')}</div>
							<small class="muted" style="font-size: 0.74rem; display: block; margin-top: 0.15rem;">
								{appState.L(
									'Texto curto (até 125 caracteres): 5 créditos · A cada 250 caracteres: 10 créditos',
									'Short text (up to 125 chars): 5 credits · Every 250 characters: 10 credits',
									'Texto corto (hasta 125 caracteres): 5 créditos · Cada 250 caracteres: 10 créditos'
								)}
							</small>
						</div>
						<span class="badge mono">🪙 {editingAudioEstimatedCredits} {appState.t.credits}</span>
					</div>

					<div style="margin-bottom: 0.55rem;">
						<span class="muted" style="display: block; font-size: 0.76rem; font-weight: 700; margin-bottom: 0.25rem;">
							📝 {appState.L('Texto da narração (salvo para ajuste fino ou troca de narrador):', 'Narration script (saved for fine-tuning or changing narrator):', 'Texto de narración (guardado para ajuste fino o cambio de narrador):')}
						</span>
						<AutoGrowPromptBox
							compact
							minRows={2}
							placeholder={appState.L('Digite ou ajuste o texto da narração para gerar com outro narrador...', 'Type or edit the narration script to generate with another narrator...', 'Escribe o edita el texto de narración para generar con otro narrador...')}
							bind:value={editingAudio.scriptText}
						/>
					</div>

					{@render narratorPicker(voiceChangeTarget, (id) => (voiceChangeTarget = id))}

					{#if !isPaidPlan}
						<p class="muted" style="font-size: 0.82rem; margin: 0.45rem 0 0;">
							🔒 {appState.L(
								'Você pode ouvir as amostras acima, mas a geração e troca de narrador com IA são exclusivas do Plano Pago (Pro).',
								'You can preview the samples above, while AI narration & narrator switching are exclusive to the Paid (Pro) plan.',
								'Puedes escuchar las muestras arriba, pero la generación y cambio de narrador con IA son exclusivos del Plan Pago (Pro).'
							)}
						</p>
					{:else}
						<div style="display: flex; justify-content: flex-end; margin-top: 0.65rem;">
							<button
								type="button"
								class="btn btn-primary"
								disabled={transformingVoice || !voiceChangeTarget}
								onclick={() => editingAudio && handleTransformVoiceInPopup(editingAudio)}
							>
								{transformingVoice
									? appState.t.processing
									: `✨ ${appState.L('Aplicar Narrador com IA', 'Apply Narrator with AI', 'Aplicar Narrador con IA')} (${editingAudioEstimatedCredits} ${appState.t.credits})`}
							</button>
						</div>
					{/if}
					<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>
				</div>
			</div>

			<div class="row-between" style="padding-top: 0.5rem; border-top: 1px solid var(--border);">
				<button
					type="button"
					class="btn"
					onclick={() => {
						audioLayers = audioLayers.filter((x) => x.id !== editingAudio?.id);
						editingAudioId = null;
					}}
				>
					🗑️ {appState.L('Excluir Áudio', 'Delete Audio', 'Eliminar Audio')}
				</button>
				<button type="button" class="btn btn-primary" onclick={closeAudioEditorPopup}>
					✓ {appState.L('Concluir Edição', 'Done', 'Listo')}
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- POPUP DE EDIÇÃO DE VÍDEO (MESMO ESTILO DA GALERIA) -->
{#if editingVideoOpen && videoLayer}
	<div class="sg-backdrop" role="dialog" aria-modal="true" tabindex="-1" onclick={() => (editingVideoOpen = false)}>
		<div class="sg-modal card" onclick={(e) => e.stopPropagation()}>
			<div class="sg-head">
				<div>
					<h3>🎬 {appState.L('Editor de Vídeo', 'Video Editor', 'Editor de Video')} — {videoLayer.name}</h3>
				</div>
				<button type="button" class="btn" onclick={() => (editingVideoOpen = false)} aria-label={appState.t.galleryClose}>
					✕ {appState.t.galleryClose}
				</button>
			</div>

			<video
				src={videoLayer.videoUrl}
				controls
				playsinline
				style="width: 100%; max-height: 240px; border-radius: 10px; background: #000; margin-bottom: 0.85rem; filter: brightness({videoLayer.brightness}%) contrast({videoLayer.contrast}%);"
			></video>

			<div class="f-grid-2">
				<label class="tiny-range">
					{appState.L('Corte inicial (s)', 'Trim start (s)', 'Recorte inicial (s)')}: <strong>{videoLayer.trimStartSec}s</strong>
					<input type="range" min="0" max={Math.max(0.5, videoLayer.durationSec - 0.5)} step="0.5" bind:value={videoLayer.trimStartSec} />
				</label>
				<label class="tiny-range">
					{appState.L('Corte final (s)', 'Trim end (s)', 'Recorte final (s)')}: <strong>{videoLayer.trimEndSec}s</strong>
					<input type="range" min={Math.min(videoLayer.durationSec, videoLayer.trimStartSec + 0.5)} max={videoLayer.durationSec} step="0.5" bind:value={videoLayer.trimEndSec} />
				</label>
				<label class="tiny-range">
					{appState.L('Velocidade', 'Speed', 'Velocidad')}: <strong>{videoLayer.speed.toFixed(2)}x</strong>
					<input type="range" min="0.5" max="2.0" step="0.1" bind:value={videoLayer.speed} />
				</label>
				<label class="tiny-range">
					{appState.L('Volume original', 'Original volume', 'Volumen original')}: <strong>{videoLayer.volume}%</strong>
					<input type="range" min="0" max="150" step="5" bind:value={videoLayer.volume} />
				</label>
			</div>

			<div class="row-gap" style="margin: 0.6rem 0; flex-wrap: wrap;">
				<label class="row-gap" style="font-size: 0.84rem; font-weight: 600;">
					<input type="checkbox" bind:checked={videoLayer.muted} style="width: auto;" />
					{appState.L('Silenciar áudio do vídeo', 'Mute video audio', 'Silenciar audio del video')}
				</label>
				<label class="row-gap" style="font-size: 0.84rem; font-weight: 600;">
					<input type="checkbox" bind:checked={videoLayer.loop} style="width: auto;" />
					{appState.L('Repetir até o fim do post', 'Loop until end of post', 'Repetir hasta el fin del post')}
				</label>
			</div>

			<ToneAdjustmentsPanel bind:brightness={videoLayer.brightness} bind:contrast={videoLayer.contrast} bind:gamma={videoLayer.gamma} compact />

			<div class="row-between" style="margin-top: 0.85rem;">
				<button
					type="button"
					class="btn"
					onclick={() => {
						videoLayer = null;
						editingVideoOpen = false;
					}}
				>
					🗑️ {appState.L('Remover Vídeo', 'Remove Video', 'Eliminar Video')}
				</button>
				<button type="button" class="btn btn-primary" onclick={() => (editingVideoOpen = false)}>
					✓ {appState.L('Concluir Edição', 'Done', 'Listo')}
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- POPUP COMPLETO DE ÁUDIO (MESMO ESTILO DA GALERIA — MICROFONE, 10 VOZES IA PRO, MÚSICAS FREE, UPLOAD) -->
{#if micModalOpen}
	<div class="sg-backdrop" role="dialog" aria-modal="true" onclick={(e) => e.target === e.currentTarget && closeMicRecorder()}>
		<div class="sg-modal card">
			<div class="sg-head">
				<div>
					<h3>🎙️ {appState.L('Adicionar Áudio ao Projeto', 'Add Audio to Project', 'Añadir Audio al Proyecto')}</h3>
				</div>
				<button type="button" class="btn" onclick={closeMicRecorder} aria-label={appState.t.galleryClose}>
					✕ {appState.t.galleryClose}
				</button>
			</div>

			<div class="popup-tabs">
				<button type="button" class="btn {audioMenuTab === 'mic' ? 'btn-secondary active-fmt' : ''}" disabled={micRecording} onclick={() => (audioMenuTab = 'mic')}>
					🎤 {appState.L('Microfone', 'Microphone', 'Micrófono')}
				</button>
				<button type="button" class="btn {audioMenuTab === 'ai' ? 'btn-secondary active-fmt' : ''}" disabled={micRecording} onclick={() => (audioMenuTab = 'ai')}>
					✨ {appState.L('Voz com IA (Pro)', 'AI Voice (Pro)', 'Voz con IA (Pro)')}
				</button>
				<button
					type="button"
					class="btn {audioMenuTab === 'music' ? 'btn-secondary active-fmt' : ''}"
					disabled={micRecording}
					onclick={async () => {
						audioMenuTab = 'music';
						studioError = null;
						if (externalMusicTracks.length === 0) {
							void runExternalMusicSearch();
						}
					}}
				>
					🎵 {appState.L('Músicas Free', 'Free Music', 'Música Free')}
				</button>
				<button type="button" class="btn {audioMenuTab === 'upload' ? 'btn-secondary active-fmt' : ''}" disabled={micRecording} onclick={() => (audioMenuTab = 'upload')}>
					⬆️ {appState.L('Enviar', 'Upload', 'Subir')}
				</button>
			</div>

			<div class="sg-body-wrap">
				{#if studioError}
					<div class="banner-err" style="margin-bottom: 0.65rem;">⚠️ {studioError}</div>
				{/if}
				{#if audioMenuTab === 'mic'}
					<div class="rec-stage">
						<div class="rec-badge" class:recording={micRecording}>
							<span class="rec-dot"></span>
							<span>{micRecording ? 'REC' : appState.L('PRONTO', 'READY', 'LISTO')}</span>
							<strong class="mono">{formatRecTime(micElapsedSec)}</strong>
						</div>
						<p class="muted" style="text-align: center; font-size: 0.88rem; margin: 0;">
							{micRecording
								? appState.L('Gravando sua voz... clique em Parar para adicionar às camadas.', 'Recording your voice... click Stop to add to layers.', 'Grabando tu voz... haz clic en Detener para añadir a las capas.')
								: appState.L('Use o microfone do seu dispositivo para gravar uma narração (até 60s).', 'Use your device microphone to record a voiceover (up to 60s).', 'Usa el micrófono de tu dispositivo para grabar una locución (hasta 60s).')}
						</p>
						<div class="row-gap" style="margin-top: 0.5rem;">
							{#if !micRecording}
								<button type="button" class="btn btn-primary" onclick={startMicRecording}>
									⏺️ {appState.L('Iniciar Gravação', 'Start Recording', 'Iniciar Grabación')}
								</button>
							{:else}
								<button type="button" class="btn btn-danger" onclick={stopMicRecording}>
									⏹️ {appState.L('Parar e Adicionar', 'Stop & Add', 'Detener y Añadir')}
								</button>
							{/if}
						</div>
					</div>
				{:else if audioMenuTab === 'ai'}
					<div class="stack-sm">
						<div class="pro-cost-banner">
							<div>
								<div>⭐ {appState.L('Exclusivo Plano Pago — Narradores Humanos de Estúdio', 'Paid Plan Exclusive — Studio Human Narrators', 'Exclusivo Plan Pago — Narradores Humanos de Estudio')}</div>
								<small class="muted" style="font-size: 0.74rem; display: block; margin-top: 0.15rem;">
									{appState.L(
										'Texto curto (até 125 caracteres): 5 créditos · A cada 250 caracteres: 10 créditos',
										'Short text (up to 125 chars): 5 credits · Every 250 characters: 10 credits',
										'Texto corto (hasta 125 caracteres): 5 créditos · Cada 250 caracteres: 10 créditos'
									)}
								</small>
							</div>
							<span class="badge mono">🪙 {ttsEstimatedCredits} {appState.t.credits} · {ttsText.trim().length} {appState.L('chars', 'chars', 'chars')}</span>
						</div>

						{#if isPaidPlan}
							<AutoGrowPromptBox
								compact
								minRows={3}
								placeholder={appState.L('Digite o roteiro da narração para gerar áudio com IA...', 'Type the narration script to generate audio with AI...', 'Escribe el guion de narración para generar audio con IA...')}
								bind:value={ttsText}
							/>
						{/if}

						{@render narratorPicker(ttsVoice, (id) => (ttsVoice = id))}

						{#if !isPaidPlan}
							<div class="pro-lock-notice">
								🔒 {appState.L(
									'Você pode testar as amostras dos narradores acima! Para gerar suas próprias narrações personalizadas com IA, faça upgrade para o Plano Pago.',
									'You can preview all narrator samples above! To generate custom AI narrations, upgrade to the Paid Plan.',
									'¡Puedes probar las muestras de los narradores arriba! Para generar tus propias narraciones con IA, actualiza al Plan Pago.'
								)}
							</div>
						{:else}
							<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem; margin-top: 0.35rem;">
								<label class="tiny-range" style="min-width: 200px;">
									{appState.L('Velocidade da fala', 'Speech speed', 'Velocidad de habla')}: {ttsSpeed.toFixed(1)}x
									<input type="range" min="0.8" max="1.2" step="0.1" bind:value={ttsSpeed} />
								</label>
								<button type="button" class="btn btn-primary" class:btn-loading={generatingTts} disabled={generatingTts || !ttsVoice} onclick={handleGenerateTtsWithAi}>
									{generatingTts
										? appState.t.processing
										: `✨ ${appState.L('Gerar Narração com IA', 'Generate Narration with AI', 'Generar Narración con IA')}`}
								</button>
							</div>
						{/if}
						<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>
					</div>
				{:else if audioMenuTab === 'music'}
					<div class="stack-sm">
						<!-- Seletor de provedor de API (somente APIs reais: Freesound CC0 e Jamendo) -->
						<div class="row-gap" style="flex-wrap: wrap;">
							<label style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted);">
								{appState.L('Plataforma de áudio:', 'Audio platform:', 'Plataforma de audio:')}
							</label>
							<select
								aria-label={appState.L('Fonte de músicas', 'Music source', 'Fuente de música')}
								bind:value={musicProvider}
								onchange={() => void runExternalMusicSearch()}
								style="max-width: 300px;"
							>
								<option value="auto">🌐 {appState.L('Todas as APIs (Freesound CC0 + Jamendo)', 'All APIs (Freesound CC0 + Jamendo)', 'Todas las APIs (Freesound CC0 + Jamendo)')}</option>
								<option value="freesound">🎼 Freesound (CC0 — Domínio Público){musicProvidersStatus.freesoundConfigured ? ' ✓' : ''}</option>
								<option value="jamendo">🎸 Jamendo (Indie CC){musicProvidersStatus.jamendoConfigured ? ' ✓' : ''}</option>
							</select>
						</div>

						{#if searchingMusic}
							<p class="muted" style="font-size: 0.84rem; text-align: center; padding: 1rem 0;">
								🔍 {appState.L('Consultando opções de música na API...', 'Fetching music options from API...', 'Consultando opciones de música en la API...')}
							</p>
						{:else if externalMusicTracks.length > 0}
							<div class="music-list">
								{#each externalMusicTracks as tr}
									<div class="music-row">
										<div class="row-gap" style="min-width: 0; flex: 1;">
											<button
												type="button"
												class="voice-preview-btn"
												title={appState.L('Ouvir prévia', 'Play preview', 'Escuchar previa')}
												onclick={() => toggleMusicPreview(tr)}
											>
												{previewingMusicId === tr.id ? '⏹️' : '▶️'}
											</button>
											<div style="min-width: 0;">
												<strong style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{tr.title}</strong>
												<small class="muted">
													{tr.provider === 'freesound' ? 'Freesound' : 'Jamendo'} · {tr.artist} · {Math.round(tr.durationSeconds)}s · {tr.license}
												</small>
											</div>
										</div>
										<button
											type="button"
											class="btn btn-secondary"
											style="padding: 0.4rem 0.8rem; font-size: 0.82rem; flex-shrink: 0;"
											disabled={loadingMusicId === tr.id}
											onclick={async () => {
												const added = await handleImportExternalMusic(tr);
												if (added) closeMicRecorder();
											}}
										>
											{loadingMusicId === tr.id ? '...' : '+ ' + appState.L('Usar', 'Use', 'Usar')}
										</button>
									</div>
								{/each}
							</div>
						{:else if (!musicProvidersStatus.freesoundConfigured && (musicProvider === 'freesound' || (musicProvider === 'auto' && !musicProvidersStatus.jamendoConfigured))) || (!musicProvidersStatus.jamendoConfigured && musicProvider === 'jamendo')}
							<div class="pro-lock-notice" style="text-align: center;">
								🔑 {appState.L(
									'A chave desta API de música ainda não foi configurada no servidor. Assim que configurada, as faixas reais da plataforma aparecerão aqui.',
									'This music API key is not configured on the server yet. Once configured, real tracks from this platform will appear here.',
									'La clave de esta API de música aún no está configurada en el servidor. Una vez configurada, las pistas reales aparecerán aquí.'
								)}
							</div>
						{:else}
							<p class="muted" style="font-size: 0.84rem; text-align: center; padding: 1rem 0;">
								{appState.L(
									'Nenhuma música encontrada para essa busca. Tente outro tipo de som ou gênero na caixa acima.',
									'No music found for this search. Try another sound type or genre in the box above.',
									'No se encontró música para esta búsqueda. Prueba otro tipo de sonido o género arriba.'
								)}
							</p>
						{/if}
					</div>
				{:else}
					<div class="rec-stage">
						<label class="btn btn-primary" style="cursor: pointer;">
							🎧 {appState.L('Selecionar Arquivo de Áudio (.mp3, .wav, .m4a)', 'Select Audio File (.mp3, .wav, .m4a)', 'Seleccionar Archivo de Audio (.mp3, .wav, .m4a)')}
							<input
								type="file"
								accept="audio/*"
								class="hidden-file"
								onchange={(e) => {
									const f = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
									if (f) {
										handleUploadAudio(f);
										closeMicRecorder();
									}
									(e.currentTarget as HTMLInputElement).value = '';
								}}
							/>
						</label>
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}

<!-- POPUP COMPLETO DE VÍDEO (MESMO ESTILO DA GALERIA — CÂMERA, VÍDEO IA PRO, UPLOAD) -->
{#if camModalOpen}
	<div class="sg-backdrop" role="dialog" aria-modal="true" onclick={(e) => e.target === e.currentTarget && closeCameraRecorder()}>
		<div class="sg-modal card">
			<div class="sg-head">
				<div>
					<h3>🎬 {appState.L('Adicionar Vídeo ao Projeto', 'Add Video to Project', 'Añadir Video al Proyecto')}</h3>
				</div>
				<button type="button" class="btn" onclick={closeCameraRecorder} aria-label={appState.t.galleryClose}>
					✕ {appState.t.galleryClose}
				</button>
			</div>

			<div class="popup-tabs">
				<button type="button" class="btn {videoMenuTab === 'cam' ? 'btn-secondary active-fmt' : ''}" disabled={camRecording} onclick={() => void selectVideoMenuTab('cam')}>
					📹 {appState.L('Gravar Câmera', 'Record Camera', 'Grabar Cámara')}
				</button>
				<button type="button" class="btn {videoMenuTab === 'ai' ? 'btn-secondary active-fmt' : ''}" disabled={camRecording} onclick={() => void selectVideoMenuTab('ai')}>
					✨ {appState.L('Vídeo com IA (Pro)', 'AI Video (Pro)', 'Video con IA (Pro)')}
				</button>
				<button type="button" class="btn {videoMenuTab === 'upload' ? 'btn-secondary active-fmt' : ''}" disabled={camRecording} onclick={() => void selectVideoMenuTab('upload')}>
					⬆️ {appState.L('Enviar Vídeo', 'Upload Video', 'Subir Video')}
				</button>
			</div>

			<div class="sg-body-wrap">
				{#if videoMenuTab === 'cam'}
					<div class="cam-preview-wrap" style="max-width: 680px; margin: 0 auto;">
						<video bind:this={camPreviewEl} autoplay muted playsinline class="cam-preview-video"></video>
						{#if camRecording}
							<div class="cam-rec-pill">
								<span class="rec-dot"></span> REC {formatRecTime(camElapsedSec)}
							</div>
						{/if}
					</div>
					<div class="row-between" style="flex-wrap: wrap; gap: 0.6rem; margin-top: 0.85rem; max-width: 680px; margin-left: auto; margin-right: auto;">
						<label style="display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.85rem; cursor: pointer;">
							<input
								type="checkbox"
								bind:checked={camIncludeAudio}
								disabled={camRecording}
								onchange={() => void startCameraPreview(camFacingMode)}
							/>
							🎤 {appState.L('Gravar com áudio', 'Record with audio', 'Grabar con audio')}
						</label>
						<div class="row-gap">
							<button type="button" class="btn btn-secondary" disabled={camRecording} onclick={flipCameraFacing}>
								🔄 {appState.L('Alternar Câmera', 'Switch Camera', 'Cambiar Cámara')}
							</button>
							{#if !camRecording}
								<button type="button" class="btn btn-primary" onclick={startCameraRecording}>
									⏺️ {appState.L('Iniciar Gravação', 'Start Recording', 'Iniciar Grabación')}
								</button>
							{:else}
								<button type="button" class="btn btn-danger" onclick={stopCameraRecording}>
									⏹️ {appState.L('Parar e Usar Vídeo', 'Stop & Use Video', 'Detener y Usar Video')}
								</button>
							{/if}
						</div>
					</div>
				{:else if videoMenuTab === 'ai'}
					<div class="stack-sm">
						<div class="pro-cost-banner">
							<span>⭐ {appState.L('Exclusivo Plano Pago (Qualidade Cinema)', 'Paid Plan Exclusive (Cinema Quality)', 'Exclusivo Plan Pago (Calidad Cine)')}</span>
							<span class="badge mono">🪙 {PRO_VIDEO_CREDITS} {appState.t.credits}</span>
						</div>
						{#if !isPaidPlan}
							<p class="muted" style="font-size: 0.86rem; margin: 0.35rem 0;">
								{appState.L(
									'Faça upgrade para o Plano Pago para gerar vídeos cinematográficos com IA. Você pode gravar pela Câmera ou enviar seus próprios vídeos gratuitamente!',
									'Upgrade to the Paid Plan to generate cinematic AI videos. You can still record with your Camera or upload your own videos!',
									'Actualiza al Plan Pago para generar videos cinematográficos con IA. ¡Puedes grabar con tu Cámara o subir tus propios videos gratis!'
								)}
							</p>
						{:else}
							<AutoGrowPromptBox
								compact
								minRows={3}
								placeholder={appState.L('Descreva o vídeo desejado...', 'Describe the video you want...', 'Describe el video que deseas...')}
								bind:value={videoPrompt}
							/>
							<div class="row-between" style="flex-wrap: wrap; gap: 0.75rem; margin-top: 0.35rem;">
								<label class="tiny-range" style="min-width: 200px;">
									{appState.L('Duração do clipe', 'Clip duration', 'Duración del clip')}: {videoGenDuration}s
									<input type="range" min="5" max="10" step="5" bind:value={videoGenDuration} />
								</label>
								<button type="button" class="btn btn-primary" class:btn-loading={generatingVideo} disabled={generatingVideo} onclick={handleGenerateShortVideoWithAi}>
									{generatingVideo
										? appState.t.processing
										: `✨ ${appState.L('Gerar Vídeo Cinema com IA', 'Generate Cinema Video with AI', 'Generar Video Cine con IA')} (${PRO_VIDEO_CREDITS} ${appState.t.credits})`}
								</button>
							</div>
						{/if}
						<p class="ai-library-note">{appState.t.aiAutoSaveLibraryNote}</p>
					</div>
				{:else}
					<div class="rec-stage">
						<label class="btn btn-primary" style="cursor: pointer;">
							🎬 {appState.L('Selecionar Vídeo (.mp4, .webm, .mov)', 'Select Video (.mp4, .webm, .mov)', 'Seleccionar Video (.mp4, .webm, .mov)')}
							<input
								type="file"
								accept="video/mp4,video/webm,video/quicktime"
								class="hidden-file"
								onchange={(e) => {
									const f = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
									if (f) {
										handleUploadVideo(f);
										closeCameraRecorder();
									}
									(e.currentTarget as HTMLInputElement).value = '';
								}}
							/>
						</label>
					</div>
				{/if}
			</div>
		</div>
	</div>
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
		await addImageLayer(file, Boolean(meta?.isFrame));
	}}
/>

<SavedProjectsModal
	bind:open={savedProjectsModalOpen}
	title={appState.L('Projetos Salvos — Social Mídia', 'Saved Projects — Social Media', 'Proyectos Guardados — Social Media')}
	projects={savedProjects}
	onLoad={handleLoadProject}
	onDelete={handleDeleteSavedProject}
/>

<style>
	.social-frame-shell {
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
	.social-top-actions {
		position: absolute;
		top: -34px;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 0.35rem;
		z-index: 25;
	}
	.social-box-rotate,
	.social-box-delete {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 1.5px solid #ffffff;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 0.78rem;
		line-height: 1;
		padding: 0;
		box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35);
	}
	.social-box-rotate {
		background: var(--brand-primary);
		color: #ffffff;
		cursor: grab;
	}
	.social-box-delete {
		background: #ef4444;
		color: #ffffff;
		cursor: pointer;
	}
	.social-box-handle {
		position: absolute;
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: #ffffff;
		border: 2px solid var(--brand-primary);
		z-index: 24;
		cursor: nwse-resize;
	}
	.social-box-handle.nw { top: -6px; left: -6px; }
	.social-box-handle.ne { top: -6px; right: -6px; cursor: nesw-resize; }
	.social-box-handle.sw { bottom: -6px; left: -6px; cursor: nesw-resize; }
	.social-box-handle.se { bottom: -6px; right: -6px; }
	.hidden-file {
		display: none;
	}
	.social-studio {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		min-width: 0;
		max-width: 100%;
		container-type: inline-size;
		container-name: social-studio;
	}
	.social-format-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
		gap: 0.75rem;
		margin-top: 1rem;
	}
	.social-format-btn {
		flex-direction: column;
		align-items: flex-start;
		padding: 1rem;
		gap: 0.4rem;
		min-height: 82px;
	}
	.social-format-with-shape {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		text-align: left;
	}
	.social-format-info {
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
	.social-ratio-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.social-ratio-row .btn {
		padding: 0.38rem 0.68rem;
		font-size: 0.78rem;
	}
	.duration-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.75rem;
		padding-top: 0.65rem;
		border-top: 1px solid var(--border);
	}
	.dur-label {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		flex-wrap: wrap;
		font-size: 0.84rem;
	}
	.social-workspace {
		display: grid;
		grid-template-columns: 350px minmax(0, 1fr);
		gap: 1rem;
		align-items: start;
	}
	.social-sidebar {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		min-width: 0;
	}
	.social-add-row {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.4rem;
	}
	.social-block {
		padding: 0.7rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.social-block-title {
		font-size: 0.8rem;
		font-weight: 800;
	}
	.social-layers-list {
		display: flex;
		flex-direction: column;
		gap: 0.32rem;
	}
	.social-layer-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem;
		padding: 0.4rem 0.55rem;
		border-radius: 9px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text);
		font-size: 0.78rem;
	}
	.social-layer-row.selected {
		border-color: var(--brand-secondary);
		background: color-mix(in srgb, var(--brand-secondary) 14%, var(--surface));
	}
	.social-layer-row.audio-row {
		border-left: 3px solid var(--brand-accent);
	}
	.layer-sel {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		background: transparent;
		border: none;
		color: inherit;
		min-width: 0;
		flex: 1;
		text-align: left;
		padding: 0;
	}
	.layer-btns {
		display: inline-flex;
		gap: 0.25rem;
	}
	.layer-btns button {
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text);
		border-radius: 6px;
		padding: 0.2rem 0.4rem;
		font-size: 0.74rem;
	}
	.music-list {
		display: flex;
		flex-direction: column;
		gap: 0.38rem;
	}
	.music-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem;
		font-size: 0.8rem;
		padding: 0.38rem 0.5rem;
		border-radius: 8px;
		background: var(--surface);
		border: 1px solid var(--border);
	}
	.stack-sm {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.f-grid-2 {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}
	.tiny-range {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		font-size: 0.76rem;
		color: var(--text-muted);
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
	}
	.social-stage-card {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
		max-width: 100%;
		overflow: hidden;
	}
	.social-stage-viewport {
		width: 100%;
		max-width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.55rem;
		border-radius: 16px;
		background: var(--surface-2);
		border: 1px dashed var(--border);
		overflow: hidden;
	}
	.social-stage {
		position: relative;
		width: min(100%, calc(var(--stage-max-h, 62dvh) * var(--stage-ratio, 0.5625)));
		max-width: 100%;
		height: auto;
		border-radius: 14px;
		overflow: hidden;
		border: 1px solid var(--border);
		box-shadow: 0 18px 42px rgba(0, 0, 0, 0.35);
		user-select: none;
		touch-action: pan-y;
	}
	.social-stage.ratio-landscape {
		width: min(100%, 760px);
	}
	.stage-media-bg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}
	.social-item {
		position: absolute;
		cursor: grab;
		touch-action: none;
		border: 2px solid transparent;
		border-radius: 8px;
		padding: 2px 6px;
	}
	.social-item.selected {
		border-color: var(--brand-accent);
	}
	.social-text {
		font-weight: 800;
		white-space: nowrap;
		padding: 0.15rem 0.45rem;
		border-radius: 8px;
	}
	.mini-timeline {
		padding: 0.7rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.tl-row {
		display: grid;
		grid-template-columns: 115px minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.5rem;
	}
	.tl-label {
		font-size: 0.74rem;
		font-weight: 700;
	}
	.tl-track {
		position: relative;
		height: 22px;
		border-radius: 8px;
		background: var(--surface);
		border: 1px solid var(--border);
		overflow: hidden;
	}
	.tl-clip {
		position: absolute;
		top: 2px;
		bottom: 2px;
		border-radius: 6px;
	}
	.tl-video {
		background: var(--brand-primary);
		opacity: 0.85;
	}
	.tl-audio {
		background: var(--brand-accent);
		opacity: 0.85;
	}
	.tl-audio.muted-clip {
		opacity: 0.3;
	}
	.tl-edit-btn {
		padding: 0.25rem 0.55rem;
		font-size: 0.74rem;
		min-height: 28px;
	}
	.modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 90;
		background: rgba(2, 6, 23, 0.72);
		backdrop-filter: blur(4px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
	}
	.media-edit-modal {
		width: 100%;
		max-width: 560px;
		max-height: 88dvh;
		overflow-y: auto;
	}
	.voice-change-box {
		margin-top: 0.65rem;
		padding: 0.7rem;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px dashed var(--border);
	}
	.truncate {
		white-space: normal;
		overflow-wrap: anywhere;
		word-break: break-word;
		line-height: 1.28;
		text-align: left;
		min-width: 0;
	}
	.full {
		width: 100%;
	}
	@container social-studio (max-width: 820px) {
		.social-workspace {
			grid-template-columns: minmax(0, 1fr);
		}
		.social-stage-card {
			order: -1;
			padding: 0.45rem;
		}
		.social-stage {
			--stage-max-h: 54dvh;
		}
		.tl-row {
			grid-template-columns: 82px minmax(0, 1fr) auto;
		}
	}
	@media (max-width: 1180px) {
		.social-workspace {
			grid-template-columns: minmax(0, 1fr);
		}
		.social-stage-card {
			order: -1;
			padding: 0.45rem;
		}
		.social-stage {
			--stage-max-h: 54dvh;
		}
		.social-ratio-row {
			flex-wrap: nowrap;
			overflow-x: auto;
			-webkit-overflow-scrolling: touch;
			max-width: 100%;
		}
		.social-ratio-row > * {
			flex-shrink: 0;
		}
	}

	/* ===== POPUPS DE GRAVAÇÃO (MICROFONE E CÂMERA) ===== */
	.rec-stage {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.9rem;
		padding: 1.4rem 1rem;
		margin-top: 0.75rem;
		border-radius: 14px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.rec-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.55rem 1.1rem;
		border-radius: 999px;
		background: var(--surface);
		border: 1.5px solid var(--border);
		font-size: 1rem;
		font-weight: 800;
	}
	.rec-badge.recording {
		border-color: #ef4444;
		color: #ef4444;
		background: rgba(239, 68, 68, 0.12);
	}
	.rec-dot {
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: #94a3b8;
	}
	.rec-badge.recording .rec-dot,
	.cam-rec-pill .rec-dot {
		background: #ef4444;
		animation: recPulse 1s infinite;
	}
	@keyframes recPulse {
		0%, 100% { opacity: 1; transform: scale(1); }
		50% { opacity: 0.35; transform: scale(0.8); }
	}
	.cam-preview-wrap {
		position: relative;
		width: 100%;
		aspect-ratio: 16 / 9;
		background: #000;
		border-radius: 12px;
		overflow: hidden;
		margin-top: 0.75rem;
		border: 1px solid var(--border);
	}
	.cam-preview-video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.cam-rec-pill {
		position: absolute;
		top: 10px;
		left: 10px;
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.3rem 0.7rem;
		border-radius: 999px;
		background: rgba(0, 0, 0, 0.75);
		color: #fff;
		font-size: 0.78rem;
		font-weight: 800;
	}
	.btn-danger {
		background: #dc2626;
		color: #fff;
		border: 1px solid #ef4444;
	}
	.btn-danger:hover {
		background: #b91c1c;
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
	.popup-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.75rem;
	}
	.popup-tabs .btn {
		padding: 0.42rem 0.72rem;
		font-size: 0.8rem;
	}
	.pro-cost-banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
		padding: 0.55rem 0.75rem;
		border-radius: 10px;
		background: color-mix(in srgb, var(--brand-primary) 12%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 35%, var(--border));
		font-size: 0.8rem;
		font-weight: 700;
	}
	/* ===== MESMO SISTEMA DE POPUP DA GALERIA (StockGalleryModal) ===== */
	.sg-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		background: rgba(2, 6, 23, 0.72);
		backdrop-filter: blur(6px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
	}
	.sg-modal {
		width: min(960px, 96vw);
		max-height: 88vh;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1.1rem;
	}
	.sg-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.sg-head h3 {
		margin: 0;
		font-size: 1.05rem;
	}
	.sg-body-wrap {
		flex: 1;
		overflow-y: auto;
		min-height: 220px;
		padding-right: 0.2rem;
	}
	.voice-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: 0.55rem;
		margin-top: 0.35rem;
	}
	.voice-card {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		text-align: left;
		padding: 0.6rem 0.72rem;
		border-radius: 12px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
		transition: border-color 0.15s ease, background 0.15s ease, transform 0.12s ease;
	}
	.voice-card:hover {
		border-color: var(--brand-primary);
		transform: translateY(-1px);
	}
	.voice-card.selected {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
		box-shadow: 0 0 0 1px var(--brand-primary);
	}
	.voice-ico {
		font-size: 1.4rem;
		line-height: 1;
		flex-shrink: 0;
	}
	.voice-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.voice-meta strong {
		font-size: 0.8rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.voice-meta small {
		font-size: 0.72rem;
		color: var(--text-muted);
	}
	.narrator-filter-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0.35rem 0;
	}
	.narrator-filter-row .btn {
		padding: 0.3rem 0.65rem;
		font-size: 0.76rem;
	}
	.voice-preview-btn {
		margin-left: auto;
		flex-shrink: 0;
		width: 30px;
		height: 30px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 0.85rem;
	}
	.voice-preview-btn:hover {
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 18%, var(--surface));
	}
	.long-audio-trim-box {
		padding: 0.75rem 0.85rem;
		border-radius: 12px;
		background: color-mix(in srgb, var(--brand-primary) 9%, var(--surface-2));
		border: 1px solid color-mix(in srgb, var(--brand-primary) 38%, var(--border));
		margin-bottom: 0.85rem;
		font-size: 0.82rem;
	}
	.trim-visual-bar {
		position: relative;
		width: 100%;
		height: 16px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--border) 60%, var(--surface));
		overflow: hidden;
		border: 1px solid var(--border);
	}
	.trim-visual-window {
		position: absolute;
		top: 0;
		bottom: 0;
		border-radius: 999px;
		background: linear-gradient(90deg, var(--brand-primary), var(--brand-accent));
		box-shadow: 0 0 10px color-mix(in srgb, var(--brand-primary) 45%, transparent);
		transition: left 0.08s linear, width 0.08s linear;
	}
	.pro-lock-notice {
		padding: 0.7rem 0.85rem;
		border-radius: 12px;
		background: color-mix(in srgb, var(--brand-primary) 10%, var(--surface-2));
		border: 1px dashed color-mix(in srgb, var(--brand-primary) 45%, var(--border));
		font-size: 0.84rem;
		color: var(--text);
		margin-top: 0.35rem;
	}
	/* ===== LINHA DO TEMPO REMODELADA (DESKTOP + MOBILE) ===== */
	.mini-timeline {
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
	}
	.tl-ruler-row {
		display: grid;
		grid-template-columns: 115px minmax(0, 1fr) 72px;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.7rem;
		color: var(--text-muted);
	}
	.tl-ruler-spacer {
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.tl-ruler {
		position: relative;
		height: 18px;
		border-bottom: 1px solid var(--border);
	}
	.tl-mark {
		position: absolute;
		top: 0;
		transform: translateX(-50%);
		font-family: monospace;
		font-size: 0.68rem;
	}
	.tl-mark:first-child {
		transform: none;
	}
	.tl-mark:last-child {
		transform: translateX(-100%);
	}
	.tl-playhead {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		background: #ef4444;
		pointer-events: none;
		z-index: 3;
	}
	.tl-visual {
		background: color-mix(in srgb, var(--text-muted) 28%, var(--surface-2));
		border: 1px solid var(--border);
	}
	.tl-draggable {
		cursor: grab;
		touch-action: none;
		user-select: none;
		display: flex;
		align-items: center;
		padding: 0 5px;
		overflow: hidden;
	}
	.tl-draggable:active {
		cursor: grabbing;
		filter: brightness(1.12);
	}
	.tl-clip-txt {
		font-size: 0.66rem;
		font-weight: 800;
		color: #fff;
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		pointer-events: none;
	}
	.social-stage {
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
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
	.social-item,
	.social-box-handle,
	.social-rotate-btn {
		touch-action: none;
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
	@media (max-width: 720px), (pointer: coarse) {
		.social-box-handle {
			width: 24px !important;
			height: 24px !important;
		}
		.social-rotate-btn {
			width: 30px !important;
			height: 30px !important;
		}
	}
	@media (max-width: 720px) {
		.tl-ruler-row,
		.tl-row {
			grid-template-columns: 76px minmax(0, 1fr) auto;
			gap: 0.35rem;
		}
		.mini-timeline {
			display: flex !important;
			visibility: visible !important;
			opacity: 1 !important;
		}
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
	.social-layer-row.is-dragging-row {
		opacity: 0.55;
		border-color: var(--brand-primary);
		background: color-mix(in srgb, var(--brand-primary) 16%, var(--surface-2));
	}
	.social-layer-row.drag-over-row {
		border-color: var(--brand-accent);
		box-shadow: 0 -2px 0 0 var(--brand-accent);
	}
	.mobile-bottom-finalize-bar {
		display: none;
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
