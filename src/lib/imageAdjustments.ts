export interface ImageToneAdjustments {
	/** 0 a 200 (100 = neutro) */
	brightness: number;
	/** 0 a 200 (100 = neutro) */
	contrast: number;
	/** 0.20 a 3.00 (1.00 = neutro) */
	gamma: number;
}

export function createDefaultToneAdjustments(): ImageToneAdjustments {
	return { brightness: 100, contrast: 100, gamma: 1 };
}

export function isDefaultToneAdjustments(adj?: Partial<ImageToneAdjustments> | null): boolean {
	if (!adj) return true;
	const b = adj.brightness ?? 100;
	const c = adj.contrast ?? 100;
	const g = adj.gamma ?? 1;
	return Math.abs(b - 100) < 0.5 && Math.abs(c - 100) < 0.5 && Math.abs(g - 1) < 0.005;
}

/**
 * Monta a string CSS `filter` combinando brilho, contraste e filtro SVG de gama (quando fornecido).
 */
export function buildToneCssFilter(adj?: Partial<ImageToneAdjustments> | null, gammaFilterId?: string): string {
	if (isDefaultToneAdjustments(adj)) return 'none';
	const b = Math.max(0, Math.min(200, adj?.brightness ?? 100));
	const c = Math.max(0, Math.min(200, adj?.contrast ?? 100));
	const g = Math.max(0.2, Math.min(3, adj?.gamma ?? 1));
	const parts: string[] = [];
	if (Math.abs(b - 100) >= 0.5) parts.push(`brightness(${(b / 100).toFixed(3)})`);
	if (Math.abs(c - 100) >= 0.5) parts.push(`contrast(${(c / 100).toFixed(3)})`);
	if (gammaFilterId && Math.abs(g - 1) >= 0.005) parts.push(`url(#${gammaFilterId})`);
	return parts.length > 0 ? parts.join(' ') : 'none';
}

/**
 * Pré-calcula uma LUT de 256 entradas para aplicar Brilho, Contraste e Gama em O(N) preservando Alpha.
 */
export function buildToneLut(adj: ImageToneAdjustments): Uint8ClampedArray {
	const lut = new Uint8ClampedArray(256);
	const bFactor = Math.max(0, Math.min(200, adj.brightness)) / 100;
	const cFactor = Math.max(0, Math.min(200, adj.contrast)) / 100;
	const safeGamma = Math.max(0.2, Math.min(3, adj.gamma));
	const invGamma = 1 / safeGamma;

	for (let i = 0; i < 256; i++) {
		let v = (i / 255) * bFactor;
		v = (v - 0.5) * cFactor + 0.5;
		if (v <= 0) {
			lut[i] = 0;
		} else if (v >= 1) {
			lut[i] = 255;
		} else {
			lut[i] = Math.round(Math.pow(v, invGamma) * 255);
		}
	}
	return lut;
}

/**
 * Aplica Brilho, Contraste e Gama diretamente nos pixels de um Canvas 2D (preservando transparência).
 */
export function applyToneAdjustmentsToCanvas(
	canvas: HTMLCanvasElement,
	adj?: Partial<ImageToneAdjustments> | null
): void {
	if (isDefaultToneAdjustments(adj)) return;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx || canvas.width <= 0 || canvas.height <= 0) return;

	const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
	const data = imgData.data;
	const lut = buildToneLut({
		brightness: adj?.brightness ?? 100,
		contrast: adj?.contrast ?? 100,
		gamma: adj?.gamma ?? 1
	});

	for (let i = 0; i < data.length; i += 4) {
		if (data[i + 3] === 0) continue;
		data[i] = lut[data[i]];
		data[i + 1] = lut[data[i + 1]];
		data[i + 2] = lut[data[i + 2]];
	}

	ctx.putImageData(imgData, 0, 0);
}

/**
 * Gera um canvas temporário a partir de uma imagem já com Brilho, Contraste e Gama aplicados
 * (ideal para desenhar camadas individuais com ajustes independentes dentro de um canvas composto).
 */
export function createAdjustedImageCanvas(
	img: HTMLImageElement | HTMLCanvasElement,
	adj?: Partial<ImageToneAdjustments> | null
): HTMLImageElement | HTMLCanvasElement {
	if (isDefaultToneAdjustments(adj)) return img;
	const w = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
	const h = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
	if (!w || !h) return img;

	const off = document.createElement('canvas');
	off.width = w;
	off.height = h;
	const ctx = off.getContext('2d', { willReadFrequently: true });
	if (!ctx) return img;
	ctx.drawImage(img, 0, 0, w, h);
	applyToneAdjustmentsToCanvas(off, adj);
	return off;
}

/**
 * Aplica Brilho, Contraste e Gama em um `File` de imagem e devolve um novo `File` PNG/WebP pronto para envio.
 */
export async function applyToneAdjustmentsToFile(
	file: File,
	adj?: Partial<ImageToneAdjustments> | null
): Promise<File> {
	if (isDefaultToneAdjustments(adj)) return file;
	const url = URL.createObjectURL(file);
	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = () => reject(new Error('Falha ao carregar imagem para ajuste de cor.'));
			el.src = url;
		});
		const canvas = document.createElement('canvas');
		canvas.width = img.naturalWidth || img.width;
		canvas.height = img.naturalHeight || img.height;
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return file;
		ctx.drawImage(img, 0, 0);
		applyToneAdjustmentsToCanvas(canvas, adj);

		const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.95));
		if (!blob) return file;
		return new File([blob], file.name, { type: mime });
	} finally {
		URL.revokeObjectURL(url);
	}
}
