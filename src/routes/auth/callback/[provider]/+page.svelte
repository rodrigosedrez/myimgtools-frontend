<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api, toUserSafeError, type MergeAccountSummary } from '$lib/api';
	import { buildLocalizedUrl, localeToUrlSlug } from '$lib/i18n';
	import { appState } from '$lib/stores.svelte';

	let status = $state<'loading' | 'merge_choice' | 'merging' | 'error'>('loading');
	let errorText = $state<string>('');

	// Estado quando duas contas com assinatura recorrente ativa são detectadas
	let mergeToken = $state<string | null>(null);
	let mergeActiveToken = $state<string | null>(null);
	let currentAccount = $state<MergeAccountSummary | null>(null);
	let otherAccount = $state<MergeAccountSummary | null>(null);
	let selectedPrimaryId = $state<string>('');

	onMount(async () => {
		const providerParam = (page.params.provider ?? '').toLowerCase();
		if (providerParam !== 'facebook' && providerParam !== 'google') {
			status = 'error';
			errorText = appState.L(
				'Provedor de autenticação inválido.',
				'Invalid authentication provider.',
				'Proveedor de autenticación inválido.'
			);
			return;
		}

		const params = new URLSearchParams(window.location.search);
		const oauthError = params.get('error_description') || params.get('error');
		if (oauthError) {
			status = 'error';
			errorText = appState.L(
				`Autenticação cancelada ou recusada: ${oauthError}`,
				`Authentication cancelled or denied: ${oauthError}`,
				`Autenticación cancelada o rechazada: ${oauthError}`
			);
			return;
		}

		const code = params.get('code');
		if (!code) {
			status = 'error';
			errorText = appState.L(
				'Código de autorização não encontrado na URL.',
				'Authorization code not found in URL.',
				'Código de autorización no encontrado en la URL.'
			);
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
				const linkRes = await api.linkSocialAccount(activeToken, providerParam, code, redirectUri);

				// Duas contas com assinatura recorrente ativa: solicita escolha de qual conta permanece principal
				if (linkRes.requiresMergeChoice && linkRes.mergeToken && linkRes.currentAccount && linkRes.otherAccount) {
					mergeToken = linkRes.mergeToken;
					mergeActiveToken = activeToken;
					currentAccount = linkRes.currentAccount;
					otherAccount = linkRes.otherAccount;
					selectedPrimaryId = linkRes.currentAccount.id;
					status = 'merge_choice';
					return;
				}

				if (linkRes.access_token) {
					await appState.setSessionToken(linkRes.access_token);
				} else {
					await appState.refreshUserSession();
				}
				if (linkRes.message) {
					sessionStorage.setItem('myimgtools:account_notice', linkRes.message);
				}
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

	async function confirmMerge() {
		if (!mergeActiveToken || !mergeToken || !selectedPrimaryId) return;
		status = 'merging';
		errorText = '';
		try {
			const res = await api.confirmSocialAccountMerge(mergeActiveToken, mergeToken, selectedPrimaryId);
			if (res.access_token) {
				await appState.setSessionToken(res.access_token);
			} else {
				await appState.refreshUserSession();
			}
			if (res.message) {
				sessionStorage.setItem('myimgtools:account_notice', res.message);
			}
			const langSlug = localeToUrlSlug(appState.locale);
			await goto(buildLocalizedUrl(langSlug, 'conta'), { replaceState: true });
		} catch (err) {
			status = 'error';
			errorText = toUserSafeError(err, appState.locale);
		}
	}

	async function cancelMerge() {
		const langSlug = localeToUrlSlug(appState.locale);
		await goto(buildLocalizedUrl(langSlug, 'conta'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{appState.L('Autenticação | MyImgTools', 'Authentication | MyImgTools', 'Autenticación | MyImgTools')}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="oauth-callback-shell">
	<div class="oauth-callback-card" class:merge-wide={status === 'merge_choice'}>
		<img src="/brand-app-icon.png" alt="MyImgTools" class="cb-logo" />
		{#if status === 'loading' || status === 'merging'}
			<h2>
				{status === 'merging'
					? appState.L('Mesclando suas contas...', 'Merging your accounts...', 'Fusionando tus cuentas...')
					: appState.L('Conectando sua conta...', 'Connecting your account...', 'Conectando tu cuenta...')}
			</h2>
			<p class="cb-muted">
				{appState.L(
					'Validando autenticação com segurança no servidor.',
					'Securely validating authentication on the server.',
					'Validando la autenticación de forma segura en el servidor.'
				)}
			</p>
			<div class="cb-spinner"></div>
		{:else if status === 'merge_choice' && currentAccount && otherAccount}
			<h2>
				🔀 {appState.L(
					'Duas contas com assinatura ativa encontradas',
					'Two accounts with active subscriptions found',
					'Se encontraron dos cuentas con suscripción activa'
				)}
			</h2>
			<p class="cb-warn-box">
				{appState.L(
					'Escolha qual conta permanecerá como principal. Ela manterá a assinatura recorrente, e todos os créditos restantes, itens da biblioteca e conexões sociais da conta encerrada serão transferidos automaticamente para a conta escolhida.',
					'Choose which account will remain as your primary account. It will keep the recurring subscription, and all remaining credits, library items, and social logins from the closed account will be transferred automatically.',
					'Elige qué cuenta quedará como principal. Mantendrá la suscripción recurrente, y todos los créditos restantes, elementos de la biblioteca y conexiones sociales de la cuenta cerrada se transferirán automáticamente.'
				)}
			</p>

			<div class="merge-options-grid">
				{#each [
					{ acc: currentAccount, tag: appState.L('Conta atual (logada)', 'Current account (signed in)', 'Cuenta actual (conectada)') },
					{ acc: otherAccount, tag: appState.L('Conta encontrada', 'Found account', 'Cuenta encontrada') }
				] as opt}
					<label class="merge-option-card" class:selected={selectedPrimaryId === opt.acc.id}>
						<input
							type="radio"
							name="primaryAccount"
							value={opt.acc.id}
							bind:group={selectedPrimaryId}
						/>
						<div class="merge-opt-body">
							<div class="merge-opt-head">
								<strong>{opt.acc.username}</strong>
								<span class="merge-plan-badge">⭐ {opt.acc.planTier}</span>
							</div>
							<span class="merge-opt-tag">{opt.tag}</span>
							<span class="merge-opt-email">{opt.acc.email}</span>
							<div class="merge-opt-credits">
								🪙 <strong>{opt.acc.creditBalance}</strong> {appState.L('créditos', 'credits', 'créditos')}
							</div>
						</div>
					</label>
				{/each}
			</div>

			<p class="cb-muted" style="font-size: 0.82rem;">
				{appState.L(
					`Saldo combinado após a mesclagem: ${currentAccount.creditBalance + otherAccount.creditBalance} créditos.`,
					`Combined balance after merge: ${currentAccount.creditBalance + otherAccount.creditBalance} credits.`,
					`Saldo combinado tras la fusión: ${currentAccount.creditBalance + otherAccount.creditBalance} créditos.`
				)}
			</p>

			<div class="merge-actions">
				<button type="button" class="cb-btn-secondary" onclick={cancelMerge}>
					{appState.L('Cancelar', 'Cancel', 'Cancelar')}
				</button>
				<button type="button" class="cb-btn" onclick={confirmMerge}>
					✅ {appState.L('Confirmar Mesclagem', 'Confirm Merge', 'Confirmar Fusión')}
				</button>
			</div>
		{:else}
			<h2>{appState.L('Não foi possível concluir o login social', 'Could not complete social login', 'No se pudo completar el inicio de sesión social')}</h2>
			<p class="cb-err">{errorText}</p>
			<a href="/ptbr/inicio" class="cb-btn">← {appState.L('Voltar para a tela de login', 'Back to login', 'Volver al inicio de sesión')}</a>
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
		max-width: 460px;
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

	.oauth-callback-card.merge-wide {
		max-width: 600px;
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

	.cb-warn-box {
		font-size: 0.86rem;
		line-height: 1.5;
		text-align: left;
		padding: 0.85rem 1rem;
		border-radius: 12px;
		background: rgba(245, 158, 11, 0.12);
		border: 1px solid rgba(245, 158, 11, 0.4);
		color: #fde68a;
		margin: 0;
	}

	.merge-options-grid {
		width: 100%;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
		gap: 0.75rem;
		text-align: left;
	}

	.merge-option-card {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		padding: 0.9rem;
		border-radius: 14px;
		border: 2px solid var(--border, #1f2937);
		background: rgba(255, 255, 255, 0.03);
		cursor: pointer;
		transition: border-color 0.15s ease, background 0.15s ease;
	}

	.merge-option-card.selected {
		border-color: #4f46e5;
		background: rgba(79, 70, 229, 0.14);
	}

	.merge-opt-body {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		flex: 1;
	}

	.merge-opt-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
	}

	.merge-plan-badge {
		font-size: 0.72rem;
		padding: 0.12rem 0.45rem;
		border-radius: 999px;
		background: rgba(16, 185, 129, 0.18);
		color: #6ee7b7;
		font-weight: 700;
	}

	.merge-opt-tag {
		font-size: 0.74rem;
		color: #93c5fd;
		font-weight: 600;
	}

	.merge-opt-email {
		font-size: 0.8rem;
		color: #94a3b8;
		word-break: break-all;
	}

	.merge-opt-credits {
		margin-top: 0.2rem;
		font-size: 0.84rem;
		color: #f8fafc;
	}

	.merge-actions {
		display: flex;
		gap: 0.75rem;
		width: 100%;
		justify-content: flex-end;
		margin-top: 0.35rem;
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
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.65rem 1.2rem;
		border-radius: 10px;
		border: none;
		background: linear-gradient(135deg, #4f46e5, #06b6d4);
		color: #ffffff;
		text-decoration: none;
		font-weight: 700;
		font-size: 0.88rem;
		cursor: pointer;
	}

	.cb-btn-secondary {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.65rem 1.1rem;
		border-radius: 10px;
		border: 1px solid var(--border, #334155);
		background: transparent;
		color: #cbd5e1;
		font-weight: 600;
		font-size: 0.86rem;
		cursor: pointer;
	}

	@keyframes cbSpin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
