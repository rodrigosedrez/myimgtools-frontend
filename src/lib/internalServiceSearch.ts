export interface SearchableInternalService {
	id: string;
	title: string;
	subtitle: string;
	icon: string;
	accent: string;
	credits?: number;
	keywords: string[];
	action: () => void;
}

export interface InternalServiceSearchHit<T extends SearchableInternalService> {
	item: T;
	score: number;
	matchType: 'exact' | 'association' | 'fuzzy';
}

/**
 * Normaliza texto removendo acentos, pontuacao e convertendo para minusculas.
 */
export function normalizeSearchText(input: string): string {
	return (input || '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

/**
 * Distancia de Damerau-Levenshtein (tolera trocas de letras adjacentes, omissoes,
 * insercoes e substituicoes como "remvoer", "flier", "tumbneil", "xopee", "konverter").
 */
export function damerauLevenshtein(a: string, b: string): number {
	const la = a.length;
	const lb = b.length;
	if (la === 0) return lb;
	if (lb === 0) return la;

	const d: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
	for (let i = 0; i <= la; i++) d[i][0] = i;
	for (let j = 0; j <= lb; j++) d[0][j] = j;

	for (let i = 1; i <= la; i++) {
		for (let j = 1; j <= lb; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let val = Math.min(
				d[i - 1][j] + 1, // delecao
				d[i][j - 1] + 1, // insercao
				d[i - 1][j - 1] + cost // substituicao
			);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				val = Math.min(val, d[i - 2][j - 2] + 1); // transposicao adjacente
			}
			d[i][j] = val;
		}
	}
	return d[la][lb];
}

function maxAllowedDistance(tokenLen: number): number {
	if (tokenLen <= 2) return 0;
	if (tokenLen <= 4) return 1;
	if (tokenLen <= 8) return 2;
	return 3;
}

/**
 * Busca inteligente exclusiva para servicos internos do SaaS:
 * combina correspondencia direta, associacao semantica (sinonimos/intencoes em PT/EN/ES)
 * e tolerancia a caracteres incorretos (fuzzy Damerau-Levenshtein).
 */
export function searchInternalServices<T extends SearchableInternalService>(
	rawQuery: string,
	services: T[]
): InternalServiceSearchHit<T>[] {
	const normQuery = normalizeSearchText(rawQuery);
	if (!normQuery) return [];

	const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2);
	if (queryTokens.length === 0) return [];

	const hits: InternalServiceSearchHit<T>[] = [];

	for (const svc of services) {
		const normTitle = normalizeSearchText(svc.title);
		const normSub = normalizeSearchText(svc.subtitle);
		const normKeywords = svc.keywords.map(normalizeSearchText).filter(Boolean);

		const titleWords = normTitle.split(' ').filter(Boolean);
		const subWords = normSub.split(' ').filter(Boolean);
		const kwWords = normKeywords.flatMap((k) => k.split(' ')).filter(Boolean);

		let totalScore = 0;
		let matchedTokens = 0;
		let bestKind: 'exact' | 'association' | 'fuzzy' = 'fuzzy';

		// Bonus se a frase inteira bater diretamente no titulo, subtitulo ou palavra-chave composta
		if (normTitle.includes(normQuery)) {
			totalScore += 140;
			bestKind = 'exact';
		} else if (normSub.includes(normQuery)) {
			totalScore += 105;
			bestKind = 'exact';
		} else if (normKeywords.some((k) => k.includes(normQuery) || (normQuery.length >= 4 && normQuery.includes(k) && k.length >= 4))) {
			totalScore += 110;
			bestKind = 'association';
		}

		for (const token of queryTokens) {
			let tokenBest = 0;
			let tokenKind: 'exact' | 'association' | 'fuzzy' = 'fuzzy';

			// 1. Match direto / prefixo no titulo ou subtitulo
			if (titleWords.some((w) => w === token || w.startsWith(token))) {
				tokenBest = 80;
				tokenKind = 'exact';
			} else if (subWords.some((w) => w === token || w.startsWith(token))) {
				tokenBest = 62;
				tokenKind = 'exact';
			}

			// 2. Match por associacao (palavras-chave / sinonimos / intencoes)
			if (tokenBest < 72 && kwWords.some((w) => w === token || (token.length >= 3 && w.startsWith(token)))) {
				tokenBest = 72;
				tokenKind = 'association';
			}

			// 3. Match fuzzy por caracteres incorretos (Damerau-Levenshtein)
			if (tokenBest === 0) {
				const allowed = maxAllowedDistance(token.length);
				if (allowed > 0) {
					let bestDist = Infinity;
					let fromTitle = false;

					for (const w of titleWords) {
						if (Math.abs(w.length - token.length) > allowed) continue;
						const dist = damerauLevenshtein(token, w);
						if (dist <= allowed && dist < bestDist) {
							bestDist = dist;
							fromTitle = true;
						}
					}

					for (const w of [...subWords, ...kwWords]) {
						if (Math.abs(w.length - token.length) > allowed) continue;
						const dist = damerauLevenshtein(token, w);
						if (dist <= allowed && dist < bestDist) {
							bestDist = dist;
						}
					}

					if (bestDist <= allowed) {
						tokenBest = (fromTitle ? 58 : 48) - bestDist * 10;
						tokenKind = 'fuzzy';
					}
				}
			}

			if (tokenBest > 0) {
				matchedTokens++;
				totalScore += tokenBest;
				if (tokenKind === 'exact') {
					bestKind = 'exact';
				} else if (tokenKind === 'association' && bestKind !== 'exact') {
					bestKind = 'association';
				}
			}
		}

		// Exige cobertura minima para evitar falsos positivos em buscas fora do escopo do SaaS
		const coverage = matchedTokens / queryTokens.length;
		if (totalScore >= 36 && (coverage >= 0.5 || totalScore >= 100)) {
			hits.push({
				item: svc,
				score: totalScore + Math.round(coverage * 30),
				matchType: bestKind
			});
		}
	}

	return hits.sort((a, b) => b.score - a.score).slice(0, 8);
}
