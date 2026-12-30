export type StudioProjectType = 'flyer' | 'social' | 'thumbnail';

export interface SavedStudioProject<TState = unknown> {
	id: string;
	studioType: StudioProjectType;
	userId: string;
	title: string;
	width: number;
	height: number;
	layerCount: number;
	createdAt: string;
	updatedAt: string;
	state: TState;
}

const DB_NAME = 'myimgtools_studio_projects_db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';

function openProjectsDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		if (typeof indexedDB === 'undefined') {
			reject(new Error('IndexedDB indisponível neste navegador.'));
			return;
		}
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(STORE_NAME)) {
				const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
				store.createIndex('by_studio_user', ['studioType', 'userId'], { unique: false });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('Erro ao abrir banco de projetos.'));
	});
}

export function generateStudioProjectId(studioType: StudioProjectType): string {
	return `${studioType}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function listStudioProjects<TState = unknown>(
	studioType: StudioProjectType,
	userId: string
): Promise<SavedStudioProject<TState>[]> {
	try {
		const db = await openProjectsDb();
		return await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readonly');
			const store = tx.objectStore(STORE_NAME);
			const idx = store.index('by_studio_user');
			const req = idx.getAll([studioType, userId || 'guest']);
			req.onsuccess = () => {
				const items = ((req.result as SavedStudioProject<TState>[]) ?? []).filter(
					(p) => !p.id?.startsWith('__autosave__')
				);
				items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
				resolve(items);
			};
			req.onerror = () => reject(req.error ?? new Error('Erro ao listar projetos.'));
		});
	} catch {
		return [];
	}
}

export async function saveStudioProject<TState = unknown>(
	project: SavedStudioProject<TState>,
	maxProjectsLimit?: number
): Promise<SavedStudioProject<TState>> {
	const db = await openProjectsDb();

	if (typeof maxProjectsLimit === 'number' && maxProjectsLimit > 0) {
		const existingAll = await new Promise<SavedStudioProject[]>((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readonly');
			const store = tx.objectStore(STORE_NAME);
			const req = store.getAll();
			req.onsuccess = () => {
				const all = ((req.result as SavedStudioProject[]) ?? []).filter(
					(p) => (p.userId || 'guest') === (project.userId || 'guest') && !p.id?.startsWith('__autosave__')
				);
				resolve(all);
			};
			req.onerror = () => reject(req.error ?? new Error('Erro ao verificar limite de projetos.'));
		});

		const isUpdatingExisting = existingAll.some((p) => p.id === project.id);
		if (!isUpdatingExisting && existingAll.length >= maxProjectsLimit) {
			throw new Error(`PROJECT_LIMIT_REACHED:${existingAll.length}:${maxProjectsLimit}`);
		}
	}

	return await new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, 'readwrite');
		const store = tx.objectStore(STORE_NAME);
		const req = store.put(project);
		req.onsuccess = () => resolve(project);
		req.onerror = () => reject(req.error ?? new Error('Erro ao salvar projeto.'));
	});
}

function autoDraftKey(studioType: StudioProjectType, userId: string): string {
	return `__autosave__${studioType}__${userId || 'guest'}`;
}

function autoDraftDeviceKey(studioType: StudioProjectType): string {
	return `__autosave__${studioType}__device_latest`;
}

export async function saveAutoDraft<TState = unknown>(
	studioType: StudioProjectType,
	userId: string,
	state: TState
): Promise<void> {
	try {
		const db = await openProjectsDb();
		const now = new Date().toISOString();
		const base = {
			studioType,
			userId: userId || 'guest',
			title: '__autosave__',
			width: 0,
			height: 0,
			layerCount: 0,
			createdAt: now,
			updatedAt: now,
			state
		};
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readwrite');
			const store = tx.objectStore(STORE_NAME);
			store.put({ ...base, id: autoDraftKey(studioType, userId) });
			store.put({ ...base, id: autoDraftDeviceKey(studioType) });
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error('Erro ao salvar rascunho automático.'));
		});
	} catch {
		// Ignora falhas silenciosas (ex.: navegação privada ou cota cheia)
	}
}

export async function loadAutoDraft<TState = unknown>(
	studioType: StudioProjectType,
	userId: string,
	maxAgeMs = 8 * 24 * 60 * 60 * 1000
): Promise<TState | null> {
	try {
		const db = await openProjectsDb();
		const readKey = (key: string) =>
			new Promise<SavedStudioProject<TState> | undefined>((resolve, reject) => {
				const tx = db.transaction(STORE_NAME, 'readonly');
				const store = tx.objectStore(STORE_NAME);
				const req = store.get(key);
				req.onsuccess = () => resolve(req.result as SavedStudioProject<TState> | undefined);
				req.onerror = () => reject(req.error ?? new Error('Erro ao carregar rascunho automático.'));
			});

		let record = await readKey(autoDraftKey(studioType, userId));
		if (!record?.state) {
			record = await readKey(autoDraftDeviceKey(studioType));
		}
		if (!record?.state) return null;
		const updatedMs = Date.parse(record.updatedAt || '');
		if (Number.isFinite(updatedMs) && Date.now() - updatedMs > maxAgeMs) {
			return null;
		}
		return record.state;
	} catch {
		return null;
	}
}

export async function clearAutoDraft(studioType: StudioProjectType, userId: string): Promise<void> {
	try {
		await deleteStudioProject(autoDraftKey(studioType, userId));
		await deleteStudioProject(autoDraftDeviceKey(studioType));
	} catch {
		// ignore
	}
}

export async function deleteStudioProject(id: string): Promise<void> {
	const db = await openProjectsDb();
	await new Promise<void>((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, 'readwrite');
		const store = tx.objectStore(STORE_NAME);
		const req = store.delete(id);
		req.onsuccess = () => resolve();
		req.onerror = () => reject(req.error ?? new Error('Erro ao excluir projeto.'));
	});
}

export async function urlToSerializableBlob(url: string | null | undefined): Promise<Blob | null> {
	if (!url) return null;
	try {
		const res = await fetch(url);
		if (!res.ok) return null;
		return await res.blob();
	} catch {
		return null;
	}
}

export function blobToFileSafe(blob: Blob | null | undefined, fileName: string, fallbackMime = 'image/png'): File | null {
	if (!blob) return null;
	if (blob instanceof File) return blob;
	return new File([blob], fileName, { type: blob.type || fallbackMime });
}
