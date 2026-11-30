export interface AuthorizePageParams {
  firebaseApiKey: string;
  firebaseProjectId: string;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scope: string;
  cspNonce?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function renderAuthorizePage(params: AuthorizePageParams): string {
  const safeConfig = safeJsonForScript({
    apiKey: params.firebaseApiKey,
    authDomain: `${params.firebaseProjectId}.firebaseapp.com`,
    projectId: params.firebaseProjectId,
  });

  const safeOAuthParams = safeJsonForScript({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: params.codeChallengeMethod,
    scope: params.scope,
  });

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Autorizar Acesso — Louvor App MCP</title>
  <style>
    :root { color-scheme: dark; }
    body {
      margin: 0; font-family: system-ui, -apple-system, sans-serif;
      background: #0f172a; color: #f8fafc;
      min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .card {
      width: 100%; max-width: 400px; background: #1e293b; border: 1px solid #334155;
      border-radius: 16px; padding: 24px; box-shadow: 0 20px 40px rgba(0,0,0,0.4);
    }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { margin: 0 0 18px; color: #94a3b8; font-size: 14px; line-height: 1.5; }
    .badge {
      display: inline-block; background: #312e81; color: #c7d2fe; font-size: 12px;
      padding: 4px 10px; border-radius: 999px; margin-bottom: 12px;
    }
    button {
      width: 100%; padding: 12px 16px; border-radius: 10px; border: 0; font-weight: 600;
      font-size: 14px; cursor: pointer; margin-bottom: 10px;
    }
    .btn-google { background: #ffffff; color: #0f172a; }
    .btn-primary { background: #4f46e5; color: #ffffff; }
    .btn-google:disabled, .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
    input {
      width: 100%; box-sizing: border-box; padding: 10px 12px; margin-bottom: 10px;
      border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #f8fafc;
      font-size: 14px;
    }
    .divider { text-align: center; color: #64748b; font-size: 12px; margin: 12px 0; }
    .error {
      background: #450a0a; border: 1px solid #991b1b; color: #fecaca;
      padding: 10px 12px; border-radius: 8px; font-size: 13px; margin-bottom: 12px; display: none;
    }
  </style>
  <script src="https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/11.10.0/firebase-auth-compat.js"></script>
</head>
<body>
  <div class="card">
    <span class="badge">OAuth 2.1 · Louvor App MCP</span>
    <h1>Conectar ao Gemini</h1>
    <p>Faça login com sua conta do <strong>Ministério de Louvor</strong> para autorizar o acesso do cliente <code>${escapeHtml(params.clientId)}</code>.</p>
    <div id="err" class="error"></div>
    <button id="googleBtn" class="btn-google" type="button">Entrar com Google</button>
    <div class="divider">ou com e-mail e senha</div>
    <form id="emailForm">
      <input id="email" type="email" placeholder="Seu e-mail" required />
      <input id="password" type="password" placeholder="Sua senha" required />
      <button id="emailBtn" class="btn-primary" type="submit">Entrar e Autorizar</button>
    </form>
  </div>
  <script${params.cspNonce ? ` nonce="${escapeHtml(params.cspNonce)}"` : ''}>
    const firebaseConfig = ${safeConfig};
    const oauthParams = ${safeOAuthParams};
    firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth();

    const errBox = document.getElementById('err');
    const googleBtn = document.getElementById('googleBtn');
    const emailBtn = document.getElementById('emailBtn');

    function showError(msg) {
      errBox.textContent = msg;
      errBox.style.display = 'block';
      googleBtn.disabled = false;
      emailBtn.disabled = false;
    }

    async function completeOAuth(user) {
      const idToken = await user.getIdToken();
      const res = await fetch('/oauth/authorize/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...oauthParams, idToken })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao autorizar acesso.');
      }
      window.location.href = data.redirectTo;
    }

    googleBtn.addEventListener('click', async () => {
      errBox.style.display = 'none';
      googleBtn.disabled = true;
      emailBtn.disabled = true;
      try {
        const provider = new firebase.auth.GoogleAuthProvider();
        const result = await auth.signInWithPopup(provider);
        await completeOAuth(result.user);
      } catch (e) {
        showError(e && e.message ? e.message : 'Erro ao autenticar com Google.');
      }
    });

    document.getElementById('emailForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      errBox.style.display = 'none';
      googleBtn.disabled = true;
      emailBtn.disabled = true;
      try {
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;
        const result = await auth.signInWithEmailAndPassword(email, password);
        await completeOAuth(result.user);
      } catch (e) {
        showError(e && e.message ? e.message : 'E-mail ou senha inválidos.');
      }
    });
  </script>
</body>
</html>`;
}
