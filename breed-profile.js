(function () {
  'use strict';

  const API_BASE = (window.BREED_CONFIG && window.BREED_CONFIG.API_BASE_URL) || '';
  const trigger = document.getElementById('breed-profile-trigger');
  if (!trigger) return;

  const state = {
    name: localStorage.getItem('breed_profile_name') || 'Renato',
    theme: localStorage.getItem('breed_theme') || 'dark',
    authenticated: false,
    busy: false
  };

  const panel = document.createElement('section');
  panel.className = 'breed-profile-overlay breed-profile-menu-mode';
  panel.id = 'breed-profile-overlay';
  panel.hidden = true;
  panel.innerHTML =
    '<div class="breed-profile-panel" role="dialog" aria-label="Menu da conta">' +
      '<div class="breed-profile-menu-list" id="breed-profile-menu-list">' +
        '<button type="button" data-profile-view="profile"><span>◉</span><span><strong>Meu perfil</strong><small>Nome de usuário</small></span></button>' +
        '<button type="button" data-profile-view="appearance"><span>◐</span><span><strong>Aparência</strong><small>Tema claro ou escuro</small></span></button>' +
        '<button type="button" data-profile-view="security"><span>⌑</span><span><strong>Security</strong><small>Área privada</small></span></button>' +
      '</div><main class="breed-profile-content" id="breed-profile-content" hidden></main>' +
    '</div>';
  document.body.appendChild(panel);

  const content = panel.querySelector('#breed-profile-content');
  const menuList = panel.querySelector('#breed-profile-menu-list');

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function view(name) {
    menuList.hidden = true; content.hidden = false;
    if (name === 'profile') {
      content.innerHTML =
        '<div class="breed-profile-avatar">R</div><p class="breed-profile-muted">Perfil local deste navegador.</p>' +
        '<label class="breed-profile-label" for="breed-profile-name">Nome de usuário</label>' +
        '<input class="breed-profile-input" id="breed-profile-name" maxlength="32" value="' + escapeHtml(state.name) + '">' +
        '<button class="breed-profile-primary" id="breed-profile-save" type="button">Salvar nome</button>' +
        '<p class="breed-profile-feedback" id="breed-profile-feedback" role="status"></p>';
      content.querySelector('#breed-profile-save').addEventListener('click', () => {
        const value = content.querySelector('#breed-profile-name').value.trim().replace(/\s+/g, ' ').slice(0,32);
        if (!value) { content.querySelector('#breed-profile-feedback').textContent = 'Digite um nome válido.'; return; }
        state.name = value;
        localStorage.setItem('breed_profile_name', value);
        content.querySelector('#breed-profile-feedback').textContent = 'Nome salvo neste navegador.';
      });
    } else if (name === 'appearance') {
      content.innerHTML =
        '<h3>Aparência</h3><p class="breed-profile-muted">Escolha a preferência visual deste navegador.</p>' +
        '<div class="breed-profile-choice"><button type="button" data-theme="dark">Escuro</button><button type="button" data-theme="light">Claro</button></div>' +
        '<p class="breed-profile-feedback" id="breed-profile-feedback"></p>';
      content.querySelectorAll('[data-theme]').forEach(button => button.addEventListener('click', () => {
        state.theme = button.dataset.theme;
        localStorage.setItem('breed_theme', state.theme);
        document.documentElement.dataset.breedTheme = state.theme;
        content.querySelector('#breed-profile-feedback').textContent = 'Preferência salva. (Ajustes completos de cores serão aplicados na próxima etapa.)';
      }));
    } else if (name === 'security') {
      content.innerHTML = '<p class="breed-profile-muted">Verificando sua sessão...</p>';
      checkSession().then(active => {
        state.authenticated = active;
        renderSecurity();
      });
    }
  }

  async function checkSession() {
    try {
      const response = await fetch(API_BASE + '/api/security/session', { credentials: 'include', headers: { accept: 'application/json' } });
      if (!response.ok) return false;
      const data = await response.json();
      return data.authenticated === true;
    } catch (_) { return false; }
  }

  function renderSecurity(message) {
    if (state.authenticated) {
      content.innerHTML =
        '<div class="breed-security-app">' +
          '<div class="breed-security-brand"><span class="breed-security-mark">B</span><div><small>AMBIENTE PROTEGIDO</small><h2>BREED <b>SEARCH</b></h2></div></div>' +
          '<p class="breed-security-intro">Sua área de pesquisa privada. Digite um termo para abrir os resultados no site de origem.</p>' +
          '<form id="breed-private-search" class="breed-security-search">' +
            '<label for="breed-private-query">O que você quer pesquisar?</label>' +
            '<div class="breed-security-search-row"><input id="breed-private-query" type="search" maxlength="120" placeholder="Digite sua pesquisa..." required autocomplete="off"><button type="submit">BUSCAR ↗</button></div>' +
          '</form>' +
          '<div class="breed-security-status-grid">' +
            '<div class="breed-security-status"><span class="breed-security-status-dot is-pending"></span><div><strong>AdBlock</strong><small>Integração em desenvolvimento</small></div></div>' +
            '<div class="breed-security-status"><span class="breed-security-status-dot is-pending"></span><div><strong>VPN</strong><small>Conexão ainda não integrada</small></div></div>' +
          '</div>' +
          '<p class="breed-security-disclaimer">A pesquisa abre o Erome em uma nova aba. A navegação ainda não está sendo filtrada por um bloqueador nem roteada por VPN.</p>' +
          '<button type="button" class="breed-profile-secondary" id="breed-security-logout">Sair da sessão</button>' +
          '<p class="breed-profile-feedback" id="breed-security-feedback" role="status">' + escapeHtml(message || '') + '</p>' +
        '</div>';
      content.querySelector('#breed-private-search').addEventListener('submit', event => {
        event.preventDefault();
        const query = content.querySelector('#breed-private-query').value.trim();
        if (!query) return;
        const destination = 'https://www.erome.com/search?q=' + encodeURIComponent(query);
        window.open(destination, '_blank', 'noopener,noreferrer');
      });
      content.querySelector('#breed-security-logout').addEventListener('click', async () => {
        try {
          await fetch(API_BASE + '/api/security/logout', { method: 'POST', credentials: 'include' });
        } catch (_) {}
        state.authenticated = false;
        renderSecurity('Sessão encerrada.');
      });
    } else {
      content.innerHTML =
        '<div class="breed-profile-lock">⌑</div><h3>Área protegida</h3>' +
        '<p class="breed-profile-muted">Digite a senha que você criou para entrar no Security.</p>' +
        '<form id="breed-security-form" class="breed-profile-form">' +
          '<label class="breed-profile-label" for="breed-security-password">Senha do Security</label>' +
          '<input class="breed-profile-input" id="breed-security-password" type="password" autocomplete="current-password" required maxlength="1024">' +
          '<button class="breed-profile-primary" id="breed-security-submit" type="submit">Entrar</button>' +
        '</form><p class="breed-profile-feedback" id="breed-security-feedback" role="status">' + escapeHtml(message || '') + '</p>';
      content.querySelector('#breed-security-form').addEventListener('submit', async event => {
        event.preventDefault();
        if (state.busy) return;
        state.busy = true;
        const button = content.querySelector('#breed-security-submit');
        const feedback = content.querySelector('#breed-security-feedback');
        button.disabled = true;
        button.textContent = 'Verificando...';
        try {
          const response = await fetch(API_BASE + '/api/security/login', {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ password: content.querySelector('#breed-security-password').value })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !data.ok) throw new Error(data.error || 'Não foi possível entrar.');
          state.authenticated = await checkSession();
          if (!state.authenticated) throw new Error('O navegador não confirmou a sessão. Verifique as configurações de cookies.');
          renderSecurity();
        } catch (error) {
          feedback.textContent = error.message || 'Falha ao entrar.';
          button.disabled = false;
          button.textContent = 'Entrar';
        } finally {
          state.busy = false;
        }
      });
    }
  }

  trigger.addEventListener('click', () => {
    panel.hidden = false;
    menuList.hidden = false;
    content.hidden = true;
  });
  panel.addEventListener('click', event => {
    if (event.target.closest('[data-profile-close]')) panel.hidden = true;
    const button = event.target.closest('[data-profile-view]');
    if (button) view(button.dataset.profileView);
  });
  document.addEventListener('click', event => { if (!panel.hidden && !panel.contains(event.target) && event.target !== trigger) { panel.hidden = true; menuList.hidden = false; content.hidden = true; } });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) { panel.hidden = true; menuList.hidden = false; content.hidden = true; }
  });

  if (state.theme === 'light') document.documentElement.dataset.breedTheme = 'light';
  trigger.title = 'Meu perfil';
  trigger.setAttribute('aria-label', 'Abrir menu do perfil');
})();