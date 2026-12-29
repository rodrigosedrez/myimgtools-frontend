import { applyToneAdjustmentsToCanvas } from '$lib/imageAdjustments';

export type KitBgMode = 'keep' | 'remove' | 'solid' | 'image';

async function blobToImage(blob: Blob): Promise<HTMLImageElement> {
	const url = URL.createObjectURL(blob);
	try {
		return await new Promise<HTMLImageElement>((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('Falha ao carregar imagem para composição.'));
			img.src = url;
		});
	} finally {
		URL.revokeObjectURL(url);
	}
}

/**
 * Remove suavemente a cor de fundo externa conectada às 4 bordas quando a imagem
 * ainda não possui canal alfa (ex.: WebP/JPEG gerados no kit de e-commerce).
 * Se a imagem já tiver transparência real, preserva o canal alfa intacto.
 */
function ensureForegroundWithAlpha(img: HTMLImageElement): HTMLCanvasElement {
	const w = Math.max(1, img.naturalWidth || img.width);
	const h = Math.max(1, img.naturalHeight || img.height);
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return canvas;

	ctx.drawImage(img, 0, 0, w, h);
	const imgData = ctx.getImageData(0, 0, w, h);
	const data = imgData.data;

	// Verifica se já existe transparência significativa nas bordas
	let transparentBorderPixels = 0;
	const sampleStep = Math.max(1, Math.floor(Math.min(w, h) / 40));
	let totalSamples = 0;
	for (let x = 0; x < w; x += sampleStep) {
		totalSamples += 2;
		if (data[(x) * 4 + 3] < 240) transparentBorderPixels++;
		if (data[((h - 1) * w + x) * 4 + 3] < 240) transparentBorderPixels++;
	}
	if (totalSamples > 0 && transparentBorderPixels / totalSamples > 0.12) {
		return canvas;
	}

	// Amostra a cor média dos 4 cantos (padding de e-commerce)
	const corners = [
		0,
		(w - 1) * 4,
		((h - 1) * w) * 4,
		((h - 1) * w + (w - 1)) * 4
	];
	let bgR = 0;
	let bgG = 0;
	let bgB = 0;
	for (const idx of corners) {
		bgR += data[idx];
		bgG += data[idx + 1];
		bgB += data[idx + 2];
	}
	bgR /= 4;
	bgG /= 4;
	bgB /= 4;

	// Flood-fill a partir das 4 bordas removendo pixels próximos à cor de fundo
	const visited = new Uint8Array(w * h);
	const queue = new Int32Array(w * h);
	let head = 0;
	let tail = 0;
	const hardTol = 28;
	const softTol = 54;

	const colorDist = (pIdx: number): number => {
		const i = pIdx * 4;
		const dr = data[i] - bgR;
		const dg = data[i + 1] - bgG;
		const db = data[i + 2] - bgB;
		return Math.sqrt(dr * dr + dg * dg + db * db);
	};

	const tryEnqueue = (x: number, y: number) => {
		if (x < 0 || y < 0 || x >= w || y >= h) return;
		const p = y * w + x;
		if (visited[p]) return;
		const dist = colorDist(p);
		if (dist <= softTol) {
			visited[p] = 1;
			queue[tail++] = p;
		}
	};

	for (let x = 0; x < w; x++) {
		tryEnqueue(x, 0);
		tryEnqueue(x, h - 1);
	}
	for (let y = 0; y < h; y++) {
		tryEnqueue(0, y);
		tryEnqueue(w - 1, y);
	}

	while (head < tail) {
		const p = queue[head++];
		const dist = colorDist(p);
		const i = p * 4;
		if (dist <= hardTol) {
			data[i + 3] = 0;
		} else {
			const ratio = (dist - hardTol) / (softTol - hardTol);
			data[i + 3] = Math.round(data[i + 3] * Math.max(0, Math.min(1, ratio)));
		}

		// Só propaga vizinhos se o pixel for claramente fundo
		if (dist <= hardTol + 10) {
			const x = p % w;
			const y = (p - x) / w;
			if (x > 0) tryEnqueue(x - 1, y);
			if (x + 1 < w) tryEnqueue(x + 1, y);
			if (y > 0) tryEnqueue(x, y - 1);
			if (y + 1 < h) tryEnqueue(x, y + 1);
		}
	}

	ctx.putImageData(imgData, 0, 0);
	return canvas;
}

export async function compositeKitImageWithBackground(
	sourceBlob: Blob,
	options: {
		mode: KitBgMode;
		solidColor: string;
		bgImage?: HTMLImageElement | null;
		mimeType?: string;
		brightness?: number;
		contrast?: number;
		gamma?: number;
		scalePct?: number;
	}
): Promise<Blob> {
	const brightness = options.brightness ?? 100;
	const contrast = options.contrast ?? 100;
	const gamma = options.gamma ?? 1;
	const scalePct = options.scalePct ?? 100;
	const hasToneOrScale =
		brightness !== 100 || contrast !== 100 || Math.abs(gamma - 1) > 0.005 || scalePct !== 100;

	if ((options.mode === 'keep' || options.mode === 'remove') && !hasToneOrScale) {
		return sourceBlob;
	}

	const img = await blobToImage(sourceBlob);
	const w = Math.max(1, img.naturalWidth || img.width);
	const h = Math.max(1, img.naturalHeight || img.height);

	const out = document.createElement('canvas');
	out.width = w;
	out.height = h;
	const ctx = out.getContext('2d');
	if (!ctx) return sourceBlob;

	if (options.mode === 'solid') {
		ctx.fillStyle = options.solidColor || '#FFFFFF';
		ctx.fillRect(0, 0, w, h);
	} else if (options.mode === 'image' && options.bgImage) {
		const bgW = Math.max(1, options.bgImage.naturalWidth || options.bgImage.width);
		const bgH = Math.max(1, options.bgImage.naturalHeight || options.bgImage.height);
		const scale = Math.max(w / bgW, h / bgH);
		const drawW = bgW * scale;
		const drawH = bgH * scale;
		const dx = (w - drawW) / 2;
		const dy = (h - drawH) / 2;
		ctx.drawImage(options.bgImage, dx, dy, drawW, drawH);
	} else if (options.mode === 'keep') {
		ctx.clearRect(0, 0, w, h);
	} else {
		ctx.clearRect(0, 0, w, h);
	}

	const fgCanvas =
		options.mode === 'solid' || options.mode === 'image'
			? ensureForegroundWithAlpha(img)
			: (() => {
					const c = document.createElement('canvas');
					c.width = w;
					c.height = h;
					const cctx = c.getContext('2d');
					cctx?.drawImage(img, 0, 0, w, h);
					return c;
				})();

	if (brightness !== 100 || contrast !== 100 || Math.abs(gamma - 1) > 0.005) {
		applyToneAdjustmentsToCanvas(fgCanvas, { brightness, contrast, gamma });
	}

	const factor = Math.max(0.4, Math.min(1.5, scalePct / 100));
	const dw = w * factor;
	const dh = h * factor;
	const dx = (w - dw) / 2;
	const dy = (h - dh) / 2;
	ctx.drawImage(fgCanvas, dx, dy, dw, dh);

	const targetMime =
		options.mode === 'remove'
			? 'image/png'
			: options.mimeType && (options.mimeType === 'image/png' || options.mimeType === 'image/webp' || options.mimeType === 'image/jpeg')
				? options.mimeType
				: 'image/png';

	return await new Promise<Blob>((resolve) => {
		out.toBlob((b) => resolve(b ?? sourceBlob), targetMime, 0.94);
	});
}

// --- Construtor ZIP leve (STORE + CRC32) 100% client-side para baixar o kit editado ---
const CRC_TABLE = (() => {
	const t = new Uint32Array(256);
	for (let i = 0; i < 256; i++) {
		let c = i;
		for (let k = 0; k < 8; k++) {
			c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		t[i] = c >>> 0;
	}
	return t;
})();

function crc32(bytes: Uint8Array): number {
	let c = 0xffffffff;
	for (let i = 0; i < bytes.length; i++) {
		c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
	}
	return (c ^ 0xffffffff) >>> 0;
}

export async function buildClientZipBlob(
	entries: Array<{ fileName: string; blob: Blob }>
): Promise<Blob> {
	const encoder = new TextEncoder();
	const localChunks: Uint8Array[] = [];
	const centralChunks: Uint8Array[] = [];
	let offset = 0;

	for (const entry of entries) {
		const nameBytes = encoder.encode(entry.fileName);
		const fileBytes = new Uint8Array(await entry.blob.arrayBuffer());
		const crc = crc32(fileBytes);
		const size = fileBytes.length;

		// Local file header (30 bytes + filename)
		const localHeader = new Uint8Array(30 + nameBytes.length);
		const lv = new DataView(localHeader.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(4, 20, true); // version needed
		lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
		lv.setUint16(8, 0, true); // STORE
		lv.setUint16(10, 0, true);
		lv.setUint16(12, 0, true);
		lv.setUint32(14, crc, true);
		lv.setUint32(18, size, true);
		lv.setUint32(22, size, true);
		lv.setUint16(26, nameBytes.length, true);
		lv.setUint16(28, 0, true);
		localHeader.set(nameBytes, 30);

		localChunks.push(localHeader, fileBytes);

		// Central directory header (46 bytes + filename)
		const centralHeader = new Uint8Array(46 + nameBytes.length);
		const cv = new DataView(centralHeader.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(4, 20, true);
		cv.setUint16(6, 20, true);
		cv.setUint16(8, 0x0800, true);
		cv.setUint16(10, 0, true);
		cv.setUint16(12, 0, true);
		cv.setUint16(14, 0, true);
		cv.setUint32(16, crc, true);
		cv.setUint32(20, size, true);
		cv.setUint32(24, size, true);
		cv.setUint16(28, nameBytes.length, true);
		cv.setUint16(30, 0, true);
		cv.setUint16(32, 0, true);
		cv.setUint16(34, 0, true);
		cv.setUint16(36, 0, true);
		cv.setUint32(38, 0, true);
		cv.setUint32(42, offset, true);
		centralHeader.set(nameBytes, 46);

		centralChunks.push(centralHeader);
		offset += localHeader.length + fileBytes.length;
	}

	let centralSize = 0;
	for (const c of centralChunks) centralSize += c.length;

	const eocd = new Uint8Array(22);
	const ev = new DataView(eocd.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(4, 0, true);
	ev.setUint16(6, 0, true);
	ev.setUint16(8, entries.length, true);
	ev.setUint16(10, entries.length, true);
	ev.setUint32(12, centralSize, true);
	ev.setUint32(16, offset, true);
	ev.setUint16(20, 0, true);

	return new Blob([...localChunks, ...centralChunks, eocd], { type: 'application/zip' });
}
