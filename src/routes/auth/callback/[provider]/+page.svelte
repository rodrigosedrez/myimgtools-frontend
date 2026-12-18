<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api, toUserSafeError } from '$lib/api';
	import { buildLocalizedUrl, localeToUrlSlug } from '$lib/i18n';
	import { appState } from '$lib/stores.svelte';

	let status = $state<'loading' | 'error'>('loading');
	let errorText = $state<string>('');

	onMount(async () => {
		const providerParam = (page.params.provider ?? '').toLowerCase();
		if (providerParam !== 'facebook' && providerParam !== 'google') {
			status = 'error';
			errorText = 'Provedor de autenticação inválido.';
			return;
		}

		const params = new URLSearchParams(window.location.search);
		const oauthError = params.get('error_description') || params.get('error');
		if (oauthError) {
			status = 'error';
			errorText = `Autenticação cancelada ou recusada: ${oauthError}`;
			return;
		}

		const code = params.get('code');
		if (!code) {
			status = 'error';
			errorText = 'Código de autorização não encontrado na URL.';
			return;
		}

		try {
			const redirectUri = `${window.location.origin}/auth/callback/${providerParam}`;
			const stateParam = (params.get('state') ?? '').toLowerCase();
			const isLinkMode =
				stateParam === 'link' ||
				sessionStorage.getItem('myimgtools:social_link_mode') === '1' ||
				localStorage.getItem('myimgtools:social_link_mode') === '1';
			const activeToken = appState.token || localStorage.getItem('myimgtools:access_token');

			if (isLinkMode) {
				sessionStorage.removeItem('myimgtools:social_link_mode');
				localStorage.removeItem('myimgtools:social_link_mode');
				if (!activeToken) {
					status = 'error';
					errorText = appState.L(
						'Sessão não encontrada neste domínio para vincular a conta. Acesse https://myimgtools.net (sem www), faça login e clique em Conectar novamente.',
						'Session not found on this domain to link your account. Open https://myimgtools.net (without www), sign in, and click Connect again.',
						'Sesión no encontrada en este dominio para vincular la cuenta. Abre https://myimgtools.net (sin www), inicia sesión y vuelve a conectar.'
					);
					return;
				}
				await api.linkSocialAccount(activeToken, providerParam, code, redirectUri);
				await appState.refreshUserSession();
				const langSlug = localeToUrlSlug(appState.locale);
				await goto(buildLocalizedUrl(langSlug, 'conta'), { replaceState: true });
				return;
			}

			const tokenRes = await api.completeSocialCallback(providerParam, code, redirectUri);
			await appState.setSessionToken(tokenRes.access_token);
			const langSlug = localeToUrlSlug(appState.locale);
			await goto(buildLocalizedUrl(langSlug, 'inicio'), { replaceState: true });
		} catch (err) {
			status = 'error';
			errorText = toUserSafeError(err, appState.locale);
		}
	});
</script>

<svelte:head>
	<title>Autenticação | MyImgTools</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="oauth-callback-shell">
	<div class="oauth-callback-card">
		<img src="/brand-app-icon.png" alt="MyImgTools" class="cb-logo" />
		{#if status === 'loading'}
			<h2>Conectando sua conta...</h2>
			<p class="cb-muted">Validando autenticação com segurança no servidor.</p>
			<div class="cb-spinner"></div>
		{:else}
			<h2>Não foi possível concluir o login social</h2>
			<p class="cb-err">{errorText}</p>
			<a href="/ptbr/inicio" class="cb-btn">← Voltar para a tela de login</a>
		{/if}
	</div>
</div>

<style>
	.oauth-callback-shell {
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: 1.5rem;
		background: var(--bg, #0b0f19);
		color: var(--text, #f8fafc);
	}

	.oauth-callback-card {
		width: 100%;
		max-width: 440px;
		padding: 2rem;
		border-radius: 20px;
		background: var(--surface, #111827);
		border: 1px solid var(--border, #1f2937);
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.85rem;
		box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
	}

	.cb-logo {
		width: 56px;
		height: 56px;
		border-radius: 14px;
	}

	.cb-muted {
		font-size: 0.9rem;
		color: var(--text-muted, #94a3b8);
		margin: 0;
	}

	.cb-err {
		font-size: 0.9rem;
		color: #f87171;
		margin: 0;
		word-break: break-word;
	}

	.cb-spinner {
		width: 34px;
		height: 34px;
		margin-top: 0.4rem;
		border-radius: 50%;
		border: 3px solid rgba(79, 70, 229, 0.25);
		border-top-color: #4f46e5;
		animation: cbSpin 0.8s linear infinite;
	}

	.cb-btn {
		margin-top: 0.5rem;
		display: inline-flex;
		align-items: center;
		padding: 0.65rem 1.2rem;
		border-radius: 10px;
		background: linear-gradient(135deg, #4f46e5, #06b6d4);
		color: #ffffff;
		text-decoration: none;
		font-weight: 700;
		font-size: 0.88rem;
	}

	@keyframes cbSpin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
