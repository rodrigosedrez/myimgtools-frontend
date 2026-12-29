/**
 * Reordena um array de camadas que é exibido em ordem INVERTIDA (Frente -> Fundo),
 * movendo o item `sourceId` para a posição visual ocupada por `targetId`.
 */
export function reorderLayersById<T extends { id: string }>(
	layers: T[],
	sourceId: string,
	targetId: string
): T[] {
	if (!sourceId || !targetId || sourceId === targetId) return layers;
	const fromIdx = layers.findIndex((l) => l.id === sourceId);
	const toIdx = layers.findIndex((l) => l.id === targetId);
	if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return layers;

	const copy = [...layers];
	const [moved] = copy.splice(fromIdx, 1);
	copy.splice(toIdx, 0, moved);
	return copy;
}

/**
 * Encontra o `data-layer-drag-id` sob o ponteiro (funciona em mouse e toque mobile).
 */
export function findDragTargetLayerId(clientX: number, clientY: number): string | null {
	if (typeof document === 'undefined') return null;
	const els = document.elementsFromPoint(clientX, clientY);
	for (const el of els) {
		const row = (el as HTMLElement).closest?.('[data-layer-drag-id]') as HTMLElement | null;
		if (row?.dataset?.layerDragId) {
			return row.dataset.layerDragId;
		}
	}
	return null;
}
