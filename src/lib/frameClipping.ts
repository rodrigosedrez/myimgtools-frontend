export interface FrameChildLayer {
	id: string;
	kind: 'image' | 'text';
	name: string;
	file?: File;
	imgUrl?: string;
	text?: string;
	fontFamily?: string;
	fontSize?: number;
	color?: string;
	x: number; // % relative to frame width (50 = center; can go -50..150 to clip)
	y: number; // % relative to frame height (50 = center; can go -50..150 to clip)
	scale: number; // % relative to frame dimension
	rotation: number; // -180..180 deg
	opacity: number; // 0..100
}

export interface SerializedFrameChild {
	id: string;
	kind: 'image' | 'text';
	name: string;
	blobKey?: string;
	text?: string;
	fontFamily?: string;
	fontSize?: number;
	color?: string;
	x: number;
	y: number;
	scale: number;
	rotation: number;
	opacity: number;
}

export function createFrameTextChild(defaultText = 'TEXTO'): FrameChildLayer {
	return {
		id: `fc_txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
		kind: 'text',
		name: defaultText,
		text: defaultText,
		fontFamily: 'Plus Jakarta Sans',
		fontSize: 16, // % of frame height
		color: '#FFFFFF',
		x: 50,
		y: 50,
		scale: 100,
		rotation: 0,
		opacity: 100
	};
}

export function createFrameImageChild(file: File): FrameChildLayer {
	return {
		id: `fc_img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
		kind: 'image',
		name: file.name,
		file,
		imgUrl: URL.createObjectURL(file),
		x: 50,
		y: 50,
		scale: 100,
		rotation: 0,
		opacity: 100
	};
}

export function serializeFrameChildren(
	children: FrameChildLayer[] | undefined,
	prefix: string,
	blobs: Record<string, Blob>
): SerializedFrameChild[] | undefined {
	if (!children || children.length === 0) return undefined;
	return children.map((c, idx) => {
		let blobKey: string | undefined;
		if (c.kind === 'image' && c.file) {
			blobKey = `${prefix}_fc_${idx}`;
			blobs[blobKey] = c.file;
		}
		return {
			id: c.id,
			kind: c.kind,
			name: c.name,
			blobKey,
			text: c.text,
			fontFamily: c.fontFamily,
			fontSize: c.fontSize,
			color: c.color,
			x: c.x,
			y: c.y,
			scale: c.scale,
			rotation: c.rotation,
			opacity: c.opacity
		};
	});
}

export function restoreFrameChildren(
	raw: SerializedFrameChild[] | undefined,
	blobs: Record<string, Blob>
): FrameChildLayer[] {
	if (!raw || raw.length === 0) return [];
	const out: FrameChildLayer[] = [];
	for (const c of raw) {
		if (c.kind === 'image') {
			const blob = c.blobKey ? blobs[c.blobKey] : undefined;
			if (!blob) continue;
			const file = new File([blob], c.name || 'frame-item.png', {
				type: blob.type || 'image/png'
			});
			out.push({
				id: c.id,
				kind: 'image',
				name: c.name || file.name,
				file,
				imgUrl: URL.createObjectURL(file),
				x: c.x ?? 50,
				y: c.y ?? 50,
				scale: c.scale ?? 100,
				rotation: c.rotation ?? 0,
				opacity: c.opacity ?? 100
			});
		} else {
			out.push({
				id: c.id,
				kind: 'text',
				name: c.name || c.text || 'Texto',
				text: c.text ?? '',
				fontFamily: c.fontFamily || 'Plus Jakarta Sans',
				fontSize: c.fontSize ?? 16,
				color: c.color || '#FFFFFF',
				x: c.x ?? 50,
				y: c.y ?? 50,
				scale: c.scale ?? 100,
				rotation: c.rotation ?? 0,
				opacity: c.opacity ?? 100
			});
		}
	}
	return out;
}

/**
 * Draws all children of a frame element strictly clipped to the frame's outer bounding box
 * (-drawW/2 .. drawW/2, -drawH/2 .. drawH/2). Anything protruding outside becomes transparent.
 * Expects `ctx` to already be translated & rotated to the frame's center.
 */
export async function drawClippedFrameChildren(
	ctx: CanvasRenderingContext2D,
	drawW: number,
	drawH: number,
	children: FrameChildLayer[] | undefined,
	loadImg: (src: string) => Promise<HTMLImageElement>
): Promise<void> {
	if (!children || children.length === 0) return;

	ctx.save();
	ctx.beginPath();
	ctx.rect(-drawW / 2, -drawH / 2, drawW, drawH);
	ctx.clip();

	for (const child of children) {
		ctx.save();
		const cx = -drawW / 2 + (child.x / 100) * drawW;
		const cy = -drawH / 2 + (child.y / 100) * drawH;
		ctx.translate(cx, cy);
		ctx.rotate(((child.rotation ?? 0) * Math.PI) / 180);
		ctx.globalAlpha = Math.max(0, Math.min(1, (child.opacity ?? 100) / 100));

		if (child.kind === 'image' && child.imgUrl) {
			try {
				const img = await loadImg(child.imgUrl);
				const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
				let cw = (drawW * (child.scale ?? 100)) / 100;
				let ch = cw / Math.max(0.01, ratio);
				// Fit nicely if tall image
				if (ch > (drawH * (child.scale ?? 100)) / 100 && ratio < 1) {
					ch = (drawH * (child.scale ?? 100)) / 100;
					cw = ch * ratio;
				}
				ctx.drawImage(img, -cw / 2, -ch / 2, cw, ch);
			} catch {
				// Ignore failed child image
			}
		} else if (child.kind === 'text' && child.text?.trim()) {
			const fontPx = Math.max(
				10,
				Math.round(((child.fontSize ?? 16) / 100) * drawH * ((child.scale ?? 100) / 100))
			);
			const family = child.fontFamily || 'Plus Jakarta Sans';
			ctx.font = `800 ${fontPx}px "${family}", sans-serif`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillStyle = child.color || '#FFFFFF';
			ctx.strokeStyle = 'rgba(0,0,0,0.65)';
			ctx.lineWidth = Math.max(2, fontPx * 0.08);
			ctx.lineJoin = 'round';
			const lines = child.text.split('\n');
			const lineHeight = fontPx * 1.15;
			const startY = -((lines.length - 1) * lineHeight) / 2;
			lines.forEach((line, i) => {
				const ly = startY + i * lineHeight;
				ctx.strokeText(line, 0, ly);
				ctx.fillText(line, 0, ly);
			});
		}

		ctx.restore();
	}

	ctx.restore();
}
