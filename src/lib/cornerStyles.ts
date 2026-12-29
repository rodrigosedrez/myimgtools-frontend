export type CornerStyle = 'rounded' | 'oval' | 'chamfer' | 'notched' | 'leaf';

export interface CornerStyleOption {
	id: CornerStyle;
	labelPt: string;
	labelEn: string;
	labelEs: string;
}

export const CORNER_STYLE_OPTIONS: CornerStyleOption[] = [
	{
		id: 'rounded',
		labelPt: '▢ Cantos Arredondados',
		labelEn: '▢ Rounded Corners',
		labelEs: '▢ Esquinas Redondeadas'
	},
	{
		id: 'oval',
		labelPt: '⬭ Oval / Elipse',
		labelEn: '⬭ Oval / Ellipse',
		labelEs: '⬭ Ovalado / Elipse'
	},
	{
		id: 'chamfer',
		labelPt: '⬡ Chanfrado (Diagonal)',
		labelEn: '⬡ Chamfered (Bevel)',
		labelEs: '⬡ Biselado (Diagonal)'
	},
	{
		id: 'notched',
		labelPt: '🎫 Recorte Interno (Cupom)',
		labelEn: '🎫 Inner Notch (Ticket)',
		labelEs: '🎫 Recorte Interno (Cupón)'
	},
	{
		id: 'leaf',
		labelPt: '🍃 Folha (Assimétrico)',
		labelEn: '🍃 Leaf (Asymmetric)',
		labelEs: '🍃 Hoja (Asimétrico)'
	}
];

/**
 * Gera propriedades CSS inline (border-radius e/ou clip-path) para pré-visualização ao vivo.
 */
export function buildCornerCss(style: CornerStyle | undefined, radiusPct: number | undefined): string {
	const st: CornerStyle = style ?? 'rounded';
	const pct = Math.max(0, Math.min(100, radiusPct ?? 0));
	if (pct <= 0) return 'border-radius: 0px; clip-path: none;';

	if (st === 'oval') {
		const rx = (pct * 0.5).toFixed(1);
		return `border-radius: ${rx}% / ${rx}%; clip-path: none;`;
	}

	if (st === 'chamfer') {
		const c = (pct * 0.38).toFixed(1);
		return `border-radius: 0px; clip-path: polygon(${c}% 0%, calc(100% - ${c}%) 0%, 100% ${c}%, 100% calc(100% - ${c}%), calc(100% - ${c}%) 100%, ${c}% 100%, 0% calc(100% - ${c}%), 0% ${c}%);`;
	}

	if (st === 'notched') {
		const n = (pct * 0.28).toFixed(1);
		return `border-radius: 0px; clip-path: polygon(${n}% 0%, calc(100% - ${n}%) 0%, calc(100% - ${n}%) ${n}%, 100% ${n}%, 100% calc(100% - ${n}%), calc(100% - ${n}%) calc(100% - ${n}%), calc(100% - ${n}%) 100%, ${n}% 100%, ${n}% calc(100% - ${n}%), 0% calc(100% - ${n}%), 0% ${n}%, ${n}% ${n}%);`;
	}

	if (st === 'leaf') {
		const r = (pct * 0.48).toFixed(1);
		return `border-radius: ${r}% 0% ${r}% 0%; clip-path: none;`;
	}

	// 'rounded' — apenas contornos dos cantos (px proporcional, sem deformar em elipse)
	const px = Math.round(pct * 0.65);
	return `border-radius: ${px}px; clip-path: none;`;
}

/**
 * Traça o caminho geométrico exato no Canvas2D (centrado em [x, y] com largura w e altura h)
 * para exportação fiel à pré-visualização ao vivo.
 */
export function traceCornerPath(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	style: CornerStyle | undefined,
	radiusPct: number | undefined
): void {
	const st: CornerStyle = style ?? 'rounded';
	const pct = Math.max(0, Math.min(100, radiusPct ?? 0));
	const minDim = Math.min(w, h);

	ctx.beginPath();
	if (pct <= 0) {
		ctx.rect(x, y, w, h);
		return;
	}

	if (st === 'oval') {
		if (pct >= 98) {
			ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
			return;
		}
		const rx = (w / 2) * (pct / 100);
		const ry = (h / 2) * (pct / 100);
		ctx.moveTo(x + rx, y);
		ctx.lineTo(x + w - rx, y);
		ctx.quadraticCurveTo(x + w, y, x + w, y + ry);
		ctx.lineTo(x + w, y + h - ry);
		ctx.quadraticCurveTo(x + w, y + h, x + w - rx, y + h);
		ctx.lineTo(x + rx, y + h);
		ctx.quadraticCurveTo(x, y + h, x, y + h - ry);
		ctx.lineTo(x, y + ry);
		ctx.quadraticCurveTo(x, y, x + rx, y);
		ctx.closePath();
		return;
	}

	if (st === 'chamfer') {
		const cx = w * (pct * 0.0038);
		const cy = h * (pct * 0.0038);
		ctx.moveTo(x + cx, y);
		ctx.lineTo(x + w - cx, y);
		ctx.lineTo(x + w, y + cy);
		ctx.lineTo(x + w, y + h - cy);
		ctx.lineTo(x + w - cx, y + h);
		ctx.lineTo(x + cx, y + h);
		ctx.lineTo(x, y + h - cy);
		ctx.lineTo(x, y + cy);
		ctx.closePath();
		return;
	}

	if (st === 'notched') {
		const nx = w * (pct * 0.0028);
		const ny = h * (pct * 0.0028);
		ctx.moveTo(x + nx, y);
		ctx.lineTo(x + w - nx, y);
		ctx.lineTo(x + w - nx, y + ny);
		ctx.lineTo(x + w, y + ny);
		ctx.lineTo(x + w, y + h - ny);
		ctx.lineTo(x + w - nx, y + h - ny);
		ctx.lineTo(x + w - nx, y + h);
		ctx.lineTo(x + nx, y + h);
		ctx.lineTo(x + nx, y + h - ny);
		ctx.lineTo(x, y + h - ny);
		ctx.lineTo(x, y + ny);
		ctx.lineTo(x + nx, y + ny);
		ctx.closePath();
		return;
	}

	if (st === 'leaf') {
		const r = (minDim / 2) * (pct / 100);
		ctx.roundRect(x, y, w, h, [r, 0, r, 0]);
		return;
	}

	// 'rounded'
	const r = (minDim / 2) * (pct / 100);
	ctx.roundRect(x, y, w, h, r);
}
