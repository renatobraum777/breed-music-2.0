(() => {
  'use strict';
  const base = (window.BREED_CONFIG?.API_BASE_URL || '').replace(/\/$/, '');
  const wanted = new Set(['vmz','m4rkim','basara','mhrap','tk-raps','enygma','henrique-mendonca','aine-rap']);
  const esc = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let artistData = [];
  function artistCard(a) {
    const avatar = a.avatarUrl
      ? '<img class="geek-channel-avatar" loading="lazy" src="'+esc(a.avatarUrl)+'" alt="Foto oficial do canal '+esc(a.name)+'">'
      : '<div class="geek-channel-avatar geek-channel-placeholder">'+esc((a.name||'?').slice(0,2).toUpperCase())+'</div>';
    const banner = a.bannerUrl ? ' style="background-image:url(\''+esc(a.bannerUrl)+'\')"' : '';
    const count = Array.isArray(a.tracks) ? a.tracks.length : 0;
    const status = a.catalogStatus === 'channel_not_found' ? 'Canal oficial pendente de identificação' : count+' músicas identificadas no YouTube';
    const href = a.channelUrl || '#';
    return '<article class="geek-channel-card"><div class="geek-channel-banner"'+banner+'></div>'+avatar+'<strong class="geek-channel-name">'+esc(a.name)+'</strong><span class="geek-channel-meta">'+esc(status)+'</span><a class="geek-channel-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="Abrir canal oficial de '+esc(a.name)+'"></a></article>';
  }
  function enhanceHome() {
    const view = document.querySelector('#app-view');
    if (!view) return;
    const hero = view.querySelector('.hero');
    if (hero) {
      const heading = hero.querySelector('h2');
      if (heading && heading.dataset.geekTitle !== '1') {
        heading.innerHTML = 'SEU UNIVERSO<br><span>GEEK</span>';
        heading.dataset.geekTitle = '1';
      }
      const kicker = hero.querySelector('.hero-kicker');
      if (kicker) kicker.textContent = '♛ ANIME · GAMES · RAP GEEK';
    }
    if (!artistData.length || view.querySelector('.geek-channel-section')) return;
    const panel = document.createElement('section');
    panel.className = 'section-block geek-channel-section';
    panel.innerHTML = '<div class="geek-featured-heading"><h2>Artistas oficiais</h2><p>Fotos e banners obtidos dos canais do YouTube.</p></div><div class="geek-channel-grid">'+artistData.map(artistCard).join('')+'</div>';
    const stats = view.querySelector('.home-stats');
    if (stats) stats.insertAdjacentElement('afterend', panel);
    else if (hero) hero.insertAdjacentElement('afterend', panel);
  }
  async function loadArtists() {
    if (!base) return;
    try {
      const response = await fetch(base+'/api/geek-catalog',{headers:{Accept:'application/json'}});
      if (!response.ok) throw new Error('API '+response.status);
      const payload = await response.json();
      const all = Array.isArray(payload.artists) ? payload.artists : [];
      artistData = all.filter(a => wanted.has(a.slug)).map(a => ({
        ...a,
        name: a.channelTitle || a.name,
        channelUrl: a.channelUrl || (a.handle ? 'https://www.youtube.com/@'+a.handle : '')
      }));
      enhanceHome();
    } catch (error) {
      console.warn('BREED: não foi possível carregar perfis oficiais:', error);
    }
  }
  const root = document.querySelector('#app-view');
  if (root) new MutationObserver(() => enhanceHome()).observe(root,{childList:true,subtree:true});
  document.addEventListener('pointerover', event => {
    const button = event.target.closest('[data-action="play"][data-audio-url]');
    if (!button) return;
    const url = button.dataset.audioUrl;
    if (!url) return;
    window.__breedAudioWarmers = window.__breedAudioWarmers || Object.create(null);
    if (window.__breedAudioWarmers[url]) return;
    const warm = new Audio();
    warm.preload = 'auto';
    warm.src = url;
    window.__breedAudioWarmers[url] = warm;
  }, {passive:true});
  loadArtists();
})();
