/**
 * Utilitário universal de miniaturas e pré-visualização segura para navegadores.
 *
 * Resolve dois problemas comuns em editores de imagem web:
 * 1. Formatos que o navegador não decodifica nativamente (TIFF, TGA, PBM, QOI, ICO, BMP, HEIC, etc.)
 *    ou arquivos cujo MIME vem vazio no Windows/macOS.
 * 2. Geração de miniaturas em formato universalmente suportado (WebP/PNG) salvas localmente
 *    no computador do usuário via IndexedDB para carregamento instantâneo e sem erros de renderização.
 */

const DB_NAME = 'myimgtools_local_thumbs_v1';
const STORE_NAME = 'thumbnails';
const MAX_CACHED_ENTRIES = 40;
const TOKEN_STORAGE_KEY = 'myimgtools:access_token';
const API_BASE = (
	(import.meta.env.VITE_API_BASE_URL as string | undefined) ||
	(typeof window !== 'undefined' &&
	(window.location.hostname === 'myimgtools.net' || window.location.hostname === 'www.myimgtools.net')
		? 'https://api.myimgtools.net'
		: '')
).replace(/\/+$/, '');

export const UNIVERSAL_IMAGE_EXTENSIONS = [
	'png',
	'jpg',
	'jpeg',
	'jfif',
	'pjpeg',
	'pjp',
	'webp',
	'avif',
	'gif',
	'bmp',
	'dib',
	'ico',
	'cur',
	'svg',
	'tif',
	'tiff',
	'tga',
	'pbm',
	'pgm',
	'ppm',
	'qoi',
	'heic',
	'heif',
	'hif',
	'heics',
	'heifs',
	'psd',
	'jxl',
	'apng',
	'dng',
	'srw',
	'raw',
	'cr2',
	'nef',
	'arw',
	'orf',
	'rw2'
];

export const UNIVERSAL_IMAGE_ACCEPT =
	'image/*,image/heic,image/heif,image/heic-sequence,image/heif-sequence,image/avif,image/webp,image/jxl,image/x-adobe-dng,' +
	UNIVERSAL_IMAGE_EXTENSIONS.map((ext) => `.${ext}`).join(',');

export function isHeicOrHeifFile(file: File | null | undefined): boolean {
	if (!file) return false;
	const ct = (file.type || '').toLowerCase();
	if (
		ct === 'image/heic' ||
		ct === 'image/heif' ||
		ct === 'image/heic-sequence' ||
		ct === 'image/heif-sequence'
	) {
		return true;
	}
	const ext = getFileExtension(file.name);
	return ext === 'heic' || ext === 'heif' || ext === 'hif' || ext === 'heics' || ext === 'heifs';
}

async function decodeHeicInBrowser(file: File): Promise<Blob | null> {
	if (typeof window === 'undefined') return null;
	try {
		const mod = await import('heic2any');
		const heic2anyFn = (mod.default ?? mod) as (opts: {
			blob: Blob;
			toType?: string;
			quality?: number;
		}) => Promise<Blob | Blob[]>;
		const converted = await heic2anyFn({
			blob: file,
			toType: 'image/png',
			quality: 0.94
		});
		const outBlob = Array.isArray(converted) ? converted[0] : converted;
		return outBlob && outBlob.size > 0 ? outBlob : null;
	} catch {
		return null;
	}
}

/**
 * Converte automaticamente formatos especiais de câmeras Samsung Galaxy e Apple iPhone
 * (HEIC, HEIF, HIF, DNG, RAW, JXL, etc.) em um File PNG/WebP universalmente legível
 * pelo navegador e pelo backend. Formatos comuns (JPG, PNG, WebP, GIF) passam direto sem alteração.
 */
export async function normalizeSpecialImageFile(
	file: File,
	token?: string | null
): Promise<File> {
	if (typeof window === 'undefined') return file;
	const ext = getFileExtension(file.name);
	const ct = (file.type || '').toLowerCase();
	const isCommonWeb =
		(ct === 'image/jpeg' || ct === 'image/png' || ct === 'image/webp' || ct === 'image/gif' || ct === 'image/svg+xml') &&
		['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext);

	if (isCommonWeb) return file;

	const baseName = file.name.replace(/\.[^.]+$/, '') || 'imagem';

	// 1. Samsung / Apple HEIC / HEIF / HIF -> decodificação instantânea client-side via heic2any
	if (isHeicOrHeifFile(file)) {
		const pngBlob = await decodeHeicInBrowser(file);
		if (pngBlob) {
			return new File([pngBlob], `${baseName}.png`, {
				type: pngBlob.type || 'image/png',
				lastModified: file.lastModified
			});
		}
	}

	// 2. Testa se o navegador decodifica nativamente (ex: AVIF, BMP, ICO, JFIF)
	const native = await renderBlobToBrowserSafeFormat(file, 4096);
	if (native) {
		// Se já é AVIF/BMP/etc. suportado nativamente mas com extensão/MIME especial, normaliza para PNG/WebP
		const needsNormalization =
			!['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext) || !ct.startsWith('image/');
		if (!needsNormalization) return file;
		const outExt = native.mimeType === 'image/webp' ? 'webp' : 'png';
		return new File([native.blob], `${baseName}.${outExt}`, {
			type: native.mimeType,
			lastModified: file.lastModified
		});
	}

	// 3. Fallback via backend (TIFF, TGA, DNG/RAW suportados)
	const activeToken =
		token ??
		(typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORAGE_KEY) : null);
	if (activeToken) {
		const backendPng = await convertViaBackendToPng(file, activeToken);
		if (backendPng) {
			return new File([backendPng], `${baseName}.png`, {
				type: 'image/png',
				lastModified: file.lastModified
			});
		}
	}

	return file;
}

export function getFileExtension(fileName: string): string {
	const idx = fileName.lastIndexOf('.');
	if (idx < 0 || idx === fileName.length - 1) return '';
	return fileName.slice(idx + 1).toLowerCase();
}

export function isSupportedImageFile(file: File | null | undefined): boolean {
	if (!file) return false;
	if (file.type && file.type.toLowerCase().startsWith('image/')) return true;
	const ext = getFileExtension(file.name);
	return UNIVERSAL_IMAGE_EXTENSIONS.includes(ext);
}

export interface BrowserSafePreview {
	url: string;
	blob: Blob;
	width: number;
	height: number;
	mimeType: string;
	fromCache: boolean;
	convertedViaBackend: boolean;
}

interface CachedThumbRecord {
	key: string;
	blob: Blob;
	width: number;
	height: number;
	mimeType: string;
	convertedViaBackend: boolean;
	updatedAt: number;
}

function buildCacheKey(file: File, maxDim: number): string {
	return `${file.name}::${file.size}::${file.lastModified}::${maxDim}`;
}

function openThumbDb(): Promise<IDBDatabase | null> {
	if (typeof indexedDB === 'undefined') return Promise.resolve(null);
	return new Promise((resolve) => {
		try {
			const req = indexedDB.open(DB_NAME, 1);
			req.onupgradeneeded = () => {
				const db = req.result;
				if (!db.objectStoreNames.contains(STORE_NAME)) {
					db.createObjectStore(STORE_NAME, { keyPath: 'key' });
				}
			};
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
}

async function readFromLocalCache(key: string): Promise<CachedThumbRecord | null> {
	const db = await openThumbDb();
	if (!db) return null;
	return new Promise((resolve) => {
		try {
			const tx = db.transaction(STORE_NAME, 'readonly');
			const req = tx.objectStore(STORE_NAME).get(key);
			req.onsuccess = () => resolve((req.result as CachedThumbRecord | undefined) ?? null);
			req.onerror = () => resolve(null);
		} catch {
			resolve(null);
		} finally {
			db.close();
		}
	});
}

async function writeToLocalCache(record: CachedThumbRecord): Promise<void> {
	const db = await openThumbDb();
	if (!db) return;
	await new Promise<void>((resolve) => {
		try {
			const tx = db.transaction(STORE_NAME, 'readwrite');
			const store = tx.objectStore(STORE_NAME);
			store.put(record);

			// Mantém o cache leve no computador do usuário (máximo MAX_CACHED_ENTRIES itens)
			const allReq = store.getAll();
			allReq.onsuccess = () => {
				const all = (allReq.result as CachedThumbRecord[]) ?? [];
				if (all.length > MAX_CACHED_ENTRIES) {
					all.sort((a, b) => a.updatedAt - b.updatedAt);
					const toDelete = all.slice(0, all.length - MAX_CACHED_ENTRIES);
					for (const old of toDelete) {
						store.delete(old.key);
					}
				}
			};
			tx.oncomplete = () => resolve();
			tx.onerror = () => resolve();
		} catch {
			resolve();
		} finally {
			db.close();
		}
	});
}

async function renderBlobToBrowserSafeFormat(
	source: Blob,
	maxDim: number
): Promise<{ blob: Blob; width: number; height: number; mimeType: string } | null> {
	if (typeof document === 'undefined') return null;

	// 1. Tenta decodificação rápida com createImageBitmap (não bloqueia o DOM)
	if (typeof createImageBitmap === 'function') {
		try {
			const bitmap = await createImageBitmap(source);
			try {
				const result = await drawDrawableToCanvasBlob(bitmap, bitmap.width, bitmap.height, maxDim);
				if (result) return result;
			} finally {
				bitmap.close();
			}
		} catch {
			// Segue para fallback com HTMLImageElement (ex: SVG ou certos ICOs)
		}
	}

	// 2. Fallback via HTMLImageElement
	const tempUrl = URL.createObjectURL(source);
	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = () => reject(new Error('decode failed'));
			el.src = tempUrl;
		});
		const w = img.naturalWidth || img.width || 512;
		const h = img.naturalHeight || img.height || 512;
		return await drawDrawableToCanvasBlob(img, w, h, maxDim);
	} catch {
		return null;
	} finally {
		URL.revokeObjectURL(tempUrl);
	}
}

async function drawDrawableToCanvasBlob(
	drawable: CanvasImageSource,
	naturalW: number,
	naturalH: number,
	maxDim: number
): Promise<{ blob: Blob; width: number; height: number; mimeType: string } | null> {
	if (naturalW <= 0 || naturalH <= 0) return null;

	const ratio = Math.min(1, maxDim / Math.max(naturalW, naturalH));
	const targetW = Math.max(1, Math.round(naturalW * ratio));
	const targetH = Math.max(1, Math.round(naturalH * ratio));

	const canvas = document.createElement('canvas');
	canvas.width = targetW;
	canvas.height = targetH;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	ctx.clearRect(0, 0, targetW, targetH);
	ctx.drawImage(drawable, 0, 0, targetW, targetH);

	// Tenta WebP primeiro (leve e suporta transparência); fallback para PNG
	const webpBlob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob((b) => resolve(b), 'image/webp', 0.9)
	);
	if (webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp') {
		return { blob: webpBlob, width: targetW, height: targetH, mimeType: 'image/webp' };
	}

	const pngBlob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob((b) => resolve(b), 'image/png')
	);
	if (pngBlob && pngBlob.size > 0) {
		return { blob: pngBlob, width: targetW, height: targetH, mimeType: 'image/png' };
	}

	return null;
}

async function convertViaBackendToPng(file: File, token: string): Promise<Blob | null> {
	try {
		const form = new FormData();
		form.append('file', file);
		form.append('targetFormat', 'png');
		form.append('quality', '90');

		const res = await fetch(`${API_BASE}/api/v1/gateway/converter/convert`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${token}` },
			body: form
		});
		if (!res.ok) return null;

		const meta = (await res.json()) as { storageKey?: string };
		if (!meta.storageKey) return null;

		const fileRes = await fetch(
			`${API_BASE}/api/v1/gateway/converter/files/${encodeURI(meta.storageKey)}`,
			{
				headers: { Authorization: `Bearer ${token}` }
			}
		);
		if (!fileRes.ok) return null;
		const blob = await fileRes.blob();
		return blob.size > 0 ? blob : null;
	} catch {
		return null;
	}
}

/**
 * Gera (ou recupera do cache local IndexedDB no computador do usuário) uma miniatura/pré-visualização
 * garantidamente compatível com qualquer navegador (WebP/PNG), mesmo que o arquivo original seja
 * TIFF, TGA, ICO, BMP, PBM, QOI, etc.
 */
export async function resolveBrowserSafePreview(
	file: File,
	opts?: { maxDim?: number; token?: string | null }
): Promise<BrowserSafePreview | null> {
	const maxDim = opts?.maxDim ?? 512;
	const cacheKey = buildCacheKey(file, maxDim);

	// 1. Tenta ler do cache local salvo no computador do usuário (IndexedDB)
	const cached = await readFromLocalCache(cacheKey);
	if (cached && cached.blob && cached.blob.size > 0) {
		return {
			url: URL.createObjectURL(cached.blob),
			blob: cached.blob,
			width: cached.width,
			height: cached.height,
			mimeType: cached.mimeType,
			fromCache: true,
			convertedViaBackend: cached.convertedViaBackend
		};
	}

	// 2. Samsung / Apple HEIC / HEIF / HIF via heic2any no navegador
	if (isHeicOrHeifFile(file)) {
		const heicBlob = await decodeHeicInBrowser(file);
		if (heicBlob) {
			const scaled = (await renderBlobToBrowserSafeFormat(heicBlob, maxDim)) ?? {
				blob: heicBlob,
				width: 0,
				height: 0,
				mimeType: 'image/png'
			};
			await writeToLocalCache({
				key: cacheKey,
				blob: scaled.blob,
				width: scaled.width,
				height: scaled.height,
				mimeType: scaled.mimeType,
				convertedViaBackend: false,
				updatedAt: Date.now()
			});
			return {
				url: URL.createObjectURL(scaled.blob),
				blob: scaled.blob,
				width: scaled.width,
				height: scaled.height,
				mimeType: scaled.mimeType,
				fromCache: false,
				convertedViaBackend: false
			};
		}
	}

	// 3. Tenta decodificação nativa no navegador e normaliza para WebP/PNG
	const nativeDecoded = await renderBlobToBrowserSafeFormat(file, maxDim);
	if (nativeDecoded) {
		await writeToLocalCache({
			key: cacheKey,
			blob: nativeDecoded.blob,
			width: nativeDecoded.width,
			height: nativeDecoded.height,
			mimeType: nativeDecoded.mimeType,
			convertedViaBackend: false,
			updatedAt: Date.now()
		});
		return {
			url: URL.createObjectURL(nativeDecoded.blob),
			blob: nativeDecoded.blob,
			width: nativeDecoded.width,
			height: nativeDecoded.height,
			mimeType: nativeDecoded.mimeType,
			fromCache: false,
			convertedViaBackend: false
		};
	}

	// 3. Formato não decodificável nativamente pelo navegador (ex: TIFF, TGA, PBM, QOI, BMP exótico)
	// Converte via ImageConverterApi para PNG seguro e salva no cache local do usuário
	const activeToken =
		opts?.token ??
		(typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORAGE_KEY) : null);

	if (activeToken) {
		const backendPng = await convertViaBackendToPng(file, activeToken);
		if (backendPng) {
			const scaled = (await renderBlobToBrowserSafeFormat(backendPng, maxDim)) ?? {
				blob: backendPng,
				width: 0,
				height: 0,
				mimeType: 'image/png'
			};
			await writeToLocalCache({
				key: cacheKey,
				blob: scaled.blob,
				width: scaled.width,
				height: scaled.height,
				mimeType: scaled.mimeType,
				convertedViaBackend: true,
				updatedAt: Date.now()
			});
			return {
				url: URL.createObjectURL(scaled.blob),
				blob: scaled.blob,
				width: scaled.width,
				height: scaled.height,
				mimeType: scaled.mimeType,
				fromCache: false,
				convertedViaBackend: true
			};
		}
	}

	return null;
}
