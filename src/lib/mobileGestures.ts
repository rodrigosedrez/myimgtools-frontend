/**
 * Engine unificada de Gestos Mobile para os editores visuais do MyImgTools
 * (Flyers, Thumbnails, Social Mídia e E-commerce).
 *
 * Gestos suportados:
 *  - 🤏 Pinça com 2 dedos (Pinch-to-Scale): aumenta/diminui o objeto ou texto selecionado
 *  - 🔄 Giro com 2 dedos (Twist-to-Rotate): rotaciona com snap magnético em 0°, ±90°, ±180°
 *  - ✋ Arraste com 2 dedos (Two-Finger Pan): reposiciona enquanto faz pinça
 *  - 🧲 Snap magnético no centro (50% X/Y) com vibração háptica sutil
 *  - 👆👆 Toque duplo (< 300ms): centraliza e alinha rotação para 0°
 */

export interface GestureTargetState {
	x: number;
	y: number;
	size: number; // scale (%) ou fontSize (px)
	rotation: number; // graus (-180..180)
	minSize?: number;
	maxSize?: number;
	allowRotate?: boolean;
}

export interface PinchUpdate {
	x: number;
	y: number;
	size: number;
	rotation: number;
	snappedAngle: boolean;
}

export interface PinchSession {
	active: boolean;
	startDist: number;
	startAngle: number;
	startMidX: number;
	startMidY: number;
	origX: number;
	origY: number;
	origSize: number;
	origRotation: number;
	minSize: number;
	maxSize: number;
	allowRotate: boolean;
	lastSnappedAngle: number | null;
}

export function triggerHaptic(ms = 10): void {
	try {
		if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
			navigator.vibrate(ms);
		}
	} catch {
		// Ignora em navegadores sem suporte (ex.: iOS Safari)
	}
}

export function createIdlePinchSession(): PinchSession {
	return {
		active: false,
		startDist: 1,
		startAngle: 0,
		startMidX: 0,
		startMidY: 0,
		origX: 50,
		origY: 50,
		origSize: 50,
		origRotation: 0,
		minSize: 12,
		maxSize: 220,
		allowRotate: true,
		lastSnappedAngle: null
	};
}

export function beginPinchGesture(
	e: TouchEvent,
	target: GestureTargetState | null
): PinchSession | null {
	if (!target || e.touches.length < 2) return null;
	e.preventDefault();
	const t0 = e.touches[0];
	const t1 = e.touches[1];
	const dx = t1.clientX - t0.clientX;
	const dy = t1.clientY - t0.clientY;
	return {
		active: true,
		startDist: Math.max(12, Math.hypot(dx, dy)),
		startAngle: Math.atan2(dy, dx),
		startMidX: (t0.clientX + t1.clientX) / 2,
		startMidY: (t0.clientY + t1.clientY) / 2,
		origX: target.x,
		origY: target.y,
		origSize: target.size,
		origRotation: target.rotation,
		minSize: target.minSize ?? 12,
		maxSize: target.maxSize ?? 220,
		allowRotate: target.allowRotate ?? true,
		lastSnappedAngle: null
	};
}

const SNAP_ANGLES = [-180, -90, 0, 90, 180];

export function updatePinchGesture(
	e: TouchEvent,
	session: PinchSession,
	stageEl: HTMLElement | null
): PinchUpdate | null {
	if (!session.active || e.touches.length < 2 || !stageEl) return null;
	e.preventDefault();

	const t0 = e.touches[0];
	const t1 = e.touches[1];
	const dx = t1.clientX - t0.clientX;
	const dy = t1.clientY - t0.clientY;
	const curDist = Math.max(12, Math.hypot(dx, dy));
	const curAngle = Math.atan2(dy, dx);
	const curMidX = (t0.clientX + t1.clientX) / 2;
	const curMidY = (t0.clientY + t1.clientY) / 2;

	// 1. Escala por pinça
	const scaleFactor = curDist / session.startDist;
	const nextSize = Math.round(
		Math.max(session.minSize, Math.min(session.maxSize, session.origSize * scaleFactor))
	);

	// 2. Rotação por 2 dedos com snap magnético em ângulos retos
	let nextRot = session.origRotation;
	let snappedAngle = false;
	if (session.allowRotate) {
		const deltaDeg = ((curAngle - session.startAngle) * 180) / Math.PI;
		let rawRot = session.origRotation + deltaDeg;
		while (rawRot > 180) rawRot -= 360;
		while (rawRot < -180) rawRot += 360;

		const snapMatch = SNAP_ANGLES.find((a) => Math.abs(rawRot - a) <= 4.5);
		if (snapMatch !== undefined) {
			nextRot = snapMatch;
			snappedAngle = true;
			if (session.lastSnappedAngle !== snapMatch) {
				session.lastSnappedAngle = snapMatch;
				triggerHaptic(10);
			}
		} else {
			session.lastSnappedAngle = null;
			nextRot = Math.round(Math.max(-180, Math.min(180, rawRot)));
		}
	}

	// 3. Deslocamento suave do ponto médio dos 2 dedos
	const rect = stageEl.getBoundingClientRect();
	const panDxPct = ((curMidX - session.startMidX) / Math.max(1, rect.width)) * 100;
	const panDyPct = ((curMidY - session.startMidY) / Math.max(1, rect.height)) * 100;
	const nextX = Math.round(Math.max(2, Math.min(98, session.origX + panDxPct)) * 10) / 10;
	const nextY = Math.round(Math.max(2, Math.min(98, session.origY + panDyPct)) * 10) / 10;

	return { x: nextX, y: nextY, size: nextSize, rotation: nextRot, snappedAngle };
}

/**
 * Aplica snap magnético ao centro (50% X / 50% Y) durante o arraste com 1 dedo.
 */
export function applyCenterSnap(
	rawX: number,
	rawY: number,
	threshold = 2.2
): { x: number; y: number; snappedX: boolean; snappedY: boolean } {
	const snappedX = Math.abs(rawX - 50) <= threshold;
	const snappedY = Math.abs(rawY - 50) <= threshold;
	return {
		x: snappedX ? 50 : Math.round(rawX * 10) / 10,
		y: snappedY ? 50 : Math.round(rawY * 10) / 10,
		snappedX,
		snappedY
	};
}

/**
 * Detector simples de toque duplo (< 300ms no mesmo alvo).
 */
export function createDoubleTapDetector(delayMs = 300) {
	let lastId: string | null = null;
	let lastTime = 0;
	return (targetId: string): boolean => {
		const now = Date.now();
		const isDouble = lastId === targetId && now - lastTime <= delayMs;
		if (isDouble) {
			lastId = null;
			lastTime = 0;
			triggerHaptic(14);
			return true;
		}
		lastId = targetId;
		lastTime = now;
		return false;
	};
}
