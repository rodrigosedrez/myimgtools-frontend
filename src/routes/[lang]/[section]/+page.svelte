<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import StudioApp, { type SectionSlug } from '$lib/StudioApp.svelte';
	import {
		buildLocalizedUrl,
		localeToUrlSlug,
		localizedSlugToSection,
		sectionToLocalizedSlug,
		urlSlugToLocale,
		type UrlLangSlug
	} from '$lib/i18n';

	let langSlug = $derived.by<UrlLangSlug>(() => {
		const parsed = urlSlugToLocale(page.params.lang);
		return parsed ? localeToUrlSlug(parsed) : 'ptbr';
	});

	let section = $derived.by<SectionSlug>(() => localizedSlugToSection(page.params.section));

	// Canonicaliza automaticamente se a URL usar slug de outro idioma (ex: /eng/recorte -> /eng/cut)
	$effect(() => {
		const expectedSlug = sectionToLocalizedSlug(section, langSlug);
		const rawSlug = (page.params.section ?? '').toLowerCase();
		if (rawSlug && rawSlug !== expectedSlug) {
			void goto(buildLocalizedUrl(langSlug, section), { replaceState: true });
		}
	});
</script>

<StudioApp {langSlug} {section} />
