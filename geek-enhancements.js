
(() => {
  'use strict';

  const base = (window.BREED_CONFIG?.API_BASE_URL || '').replace(/\/$/, '');

  function normalizeKey(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  // Unihap, Uni Hap e uni-hap são identificados como o mesmo artista.
  const wanted = new Set([
    'vmz',
    'm4rkim',
    'basara',
    'mhrap',
    'tkraps',
    'enygma',
    'henriquemendonca',
    'anirap',
    'unihap'
  ]);

  const canonicalNames = {
    vmz: 'VMZ',
    m4rkim: 'M4rkim',
    basara: 'Basara',
    mhrap: 'MHRAP',
    tkraps: 'TK RAPS',
    enygma: 'Enygma',
    henriquemendonca: 'Henrique Mendonça',
    anirap: 'AniRap',
    unihap: 'Unihap'
  };

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);

  let artistData = [];

  const luffyImage = 'https://pnganime.com/web/image-thumbnails/82/504-lg.png';
  const ichigoImage = 'https://www.vhv.rs/dpng/d/420-4207068_bleach-pngs-hd-ichigo-kurosaki-transparent-png.png';

  function safeHttpsUrl(value) {
    if (!value) return '';

    try {
      const url = new URL(String(value), window.location.href);
      return url.protocol === 'https:' ? url.href : '';
    } catch {
      return '';
    }
  }

  function safeChannelUrl(value, handle) {
    let candidate = safeHttpsUrl(value);

    if (!candidate && handle) {
      const cleanHandle = String(handle).trim().replace(/^@+/, '');

      if (cleanHandle) {
        candidate = safeHttpsUrl(
          'https://www.youtube.com/@' + encodeURIComponent(cleanHandle)
        );
      }
    }

    if (!candidate) return '';

    try {
      const hostname = new URL(candidate).hostname.toLowerCase();

      return hostname === 'youtube.com' ||
        hostname.endsWith('.youtube.com')
        ? candidate
        : '';
    } catch {
      return '';
    }
  }

  function artistKeys(artist) {
    const channelUrl = String(artist?.channelUrl || '');
    const channelHandle =
      channelUrl.match(/youtube\.com\/@([^/?#]+)/i)?.[1] || '';

    return [
      artist?.slug,
      artist?.name,
      artist?.channelTitle,
      artist?.handle,
      channelHandle
    ].map(normalizeKey).filter(Boolean);
  }

  function cleanTracks(tracks) {
    const seen = new Set();
    const result = [];

    for (const track of Array.isArray(tracks) ? tracks : []) {
      const title = String(track?.title || '').trim();
      const key = normalizeKey(title);

      if (!title || !key || seen.has(key)) continue;

      seen.add(key);

      result.push({
        title,
        date: String(track?.date || '').trim(),
        anime: String(track?.anime || '').trim()
      });
    }

    return result;
  }

  function normalizeArtists(records) {
    const merged = new Map();

    for (const artist of Array.isArray(records) ? records : []) {
      const key = artistKeys(artist).find(candidate => wanted.has(candidate));

      if (!key) continue;

      const incoming = {
        key,
        name: canonicalNames[key] ||
          String(artist.name || artist.channelTitle || 'Artista').trim(),
        catalogStatus: artist.catalogStatus || '',
        channelUrl: safeChannelUrl(artist.channelUrl, artist.handle),
        avatarUrl: safeHttpsUrl(artist.avatarUrl),
        tracks: cleanTracks(artist.tracks)
      };

      const existing = merged.get(key);

      if (!existing) {
        merged.set(key, incoming);
        continue;
      }

      existing.tracks = cleanTracks([
        ...existing.tracks,
        ...incoming.tracks
      ]);

      existing.channelUrl = existing.channelUrl || incoming.channelUrl;
      existing.avatarUrl = existing.avatarUrl || incoming.avatarUrl;

      if (
        existing.catalogStatus === 'channel_not_found' &&
        incoming.catalogStatus !== 'channel_not_found'
      ) {
        existing.catalogStatus = incoming.catalogStatus;
      }
    }

    return [...merged.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
  }

  function artistCard(artist) {
    const avatar = artist.avatarUrl
      ? '<img class="geek-channel-avatar" loading="lazy" src="' +
        esc(artist.avatarUrl) +
        '" alt="Imagem do artista ' +
        esc(artist.name) +
        '">'
      : '<div class="geek-channel-avatar geek-channel-placeholder">' +
        esc(artist.name.slice(0, 2).toUpperCase()) +
        '</div>';

    const count = artist.tracks.length;

    const status = artist.catalogStatus === 'channel_not_found'
      ? 'Canal oficial pendente de identificação'
      : count +
        (count === 1
          ? ' música identificada'
          : ' músicas identificadas');

    const channelLink = artist.channelUrl
      ? '<a class="geek-channel-link" href="' +
        esc(artist.channelUrl) +
        '" target="_blank" rel="noopener noreferrer" aria-label="Conferir canal oficial de ' +
        esc(artist.name) +
        '">Conferir canal oficial</a>'
      : '<span class="geek-channel-meta">Canal ainda não confirmado</span>';

    return '<article class="geek-channel-card">' +
      '<div class="geek-channel-banner" aria-hidden="true"></div>' +
      avatar +
      '<strong class="geek-channel-name">' +
      esc(artist.name) +
      '</strong>' +
      '<span class="geek-channel-meta">' +
      esc(status) +
      '</span>' +
      channelLink +
      '</article>';
  }

  function renderTrackMetadata(artist) {
    if (!artist.tracks.length) return '';

    const tracks = artist.tracks.slice(0, 20).map(track => {
      const extra = [track.anime, track.date].filter(Boolean).join(' · ');

      return '<li class="geek-metadata-track">' +
        '<span class="geek-metadata-note" aria-hidden="true">♪</span>' +
        '<span><strong>' +
        esc(track.title) +
        '</strong>' +
        (extra ? '<small>' + esc(extra) + '</small>' : '') +
        '</span></li>';
    }).join('');

    return '<details class="geek-youtube-artist geek-metadata-artist">' +
      '<summary><span class="geek-youtube-artist-head"><strong>' +
      esc(artist.name) +
      '</strong><span>' +
      artist.tracks.length +
      ' faixa(s) identificada(s) · conferir informações</span></span></summary>' +
      '<ul class="geek-metadata-track-list">' +
      tracks +
      '</ul>' +
      '</details>';
  }

  function renderCatalogMetadata() {
    const groups = artistData
      .map(renderTrackMetadata)
      .filter(Boolean)
      .join('');

    if (!groups) return '';

    return '<section class="section-block geek-metadata-library">' +
      '<div class="geek-featured-heading"><div>' +
      '<h2>Músicas identificadas</h2>' +
      '<p>Informações encontradas nos canais dos artistas para conferência do catálogo. A reprodução só fica disponível quando o áudio autorizado estiver cadastrado no BREED MUSIC.</p>' +
      '</div></div>' +
      groups +
      '</section>';
  }

  function setTextIfChanged(element, text) {
    if (element && element.textContent !== text) {
      element.textContent = text;
    }
  }

  function enhanceHome() {
    const view = document.querySelector('#app-view');

    if (!view) return;

    const hero = view.querySelector('.hero');

    if (hero) {
      hero.classList.add('geek-hero');

      const heading = hero.querySelector('h2');

      if (heading && heading.dataset.geekTitle !== '1') {
        heading.innerHTML = 'SEU UNIVERSO.<br><span>SUA TRILHA.</span>';
        heading.dataset.geekTitle = '1';
      }

      setTextIfChanged(
        hero.querySelector('.hero-kicker'),
        '✦ ANIME · GAMES · RAP GEEK · MULTIVERSO'
      );

      setTextIfChanged(
        hero.querySelector('.hero-copy p'),
        'As histórias que marcaram você agora têm trilha sonora. Explore artistas, descubra músicas e entre em universos que nunca ficam em silêncio.'
      );

      const stage = hero.querySelector('.mascot-stage');

      if (stage && stage.dataset.geekMascots !== '1') {
        stage.innerHTML =
          '<div class="geek-mascot-glow"></div>' +
          '<div class="geek-mascots">' +
          '<img class="geek-character geek-character-luffy" src="' +
          esc(luffyImage) +
          '" alt="Luffy em Gear 5" fetchpriority="high">' +
          '<img class="geek-character geek-character-ichigo" src="' +
          esc(ichigoImage) +
          '" alt="Ichigo Kurosaki de Bleach" fetchpriority="high">' +
          '</div>';

        stage.dataset.geekMascots = '1';
      }
    }

    const brand = document.querySelector('.brand-mark');

    if (brand && !brand.querySelector('.brand-anime-face')) {
      brand.innerHTML =
        '<svg class="brand-anime-face" viewBox="0 0 64 64" aria-label="Rosto de personagem de anime">' +
        '<path d="M8 27 6 8l15 10L28 3l8 15L53 7l-2 21 8-5-5 25-13 10H24L9 47Z" fill="#a855f7" stroke="#ead6ff" stroke-width="2"/>' +
        '<path d="M17 26q15-12 30 0l-3 22q-4 9-12 9t-12-9Z" fill="#e9bcae" stroke="#261236" stroke-width="2"/>' +
        '<path d="m17 32 11 2-5 4-7-2m31-4-11 2 5 4 7-2" fill="#fff" stroke="#261236" stroke-width="2"/>' +
        '<path d="M27 47q5 4 10 0" fill="none" stroke="#743d55" stroke-width="2"/>' +
        '</svg>';
    }

    if (!artistData.length) return;

    if (!view.querySelector('.geek-channel-section')) {
      const panel = document.createElement('section');

      panel.className = 'section-block geek-channel-section';

      panel.innerHTML =
        '<div class="geek-featured-heading"><div>' +
        '<h2>Artistas oficiais</h2>' +
        '<p>Perfis identificados para conferência dos canais e do catálogo.</p>' +
        '</div></div>' +
        '<div class="geek-channel-grid">' +
        artistData.map(artistCard).join('') +
        '</div>';

      const stats = view.querySelector('.home-stats');

      if (stats) {
        stats.insertAdjacentElement('afterend', panel);
      } else if (hero) {
        hero.insertAdjacentElement('afterend', panel);
      } else {
        view.appendChild(panel);
      }
    }

    if (!view.querySelector('.geek-metadata-library')) {
      const metadataHtml = renderCatalogMetadata();

      if (metadataHtml) {
        const wrapper = document.createElement('div');

        wrapper.innerHTML = metadataHtml;

        const section = wrapper.firstElementChild;
        const artists = view.querySelector('.geek-channel-section');

        if (artists && section) {
          artists.insertAdjacentElement('afterend', section);
        } else if (hero && section) {
          hero.insertAdjacentElement('afterend', section);
        } else if (section) {
          view.appendChild(section);
        }
      }
    }
  }

  async function loadArtists() {
    if (!base) return;

    try {
      const response = await fetch(base + '/api/geek-catalog', {
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        throw new Error('API ' + response.status);
      }

      const payload = await response.json();

      artistData = normalizeArtists(payload.artists);

      enhanceHome();
    } catch (error) {
      console.warn(
        'BREED: não foi possível carregar os dados dos artistas:',
        error
      );
    }
  }

  // Remove o painel antigo de vídeo, caso ainda exista no HTML.
  // O player de áudio principal permanece sob controle do app.js.
  document.querySelector('#breed-yt-dock')?.remove();

  const root = document.querySelector('#app-view');

  if (root && 'MutationObserver' in window) {
    let updateQueued = false;

    const observer = new MutationObserver(() => {
      if (updateQueued) return;

      updateQueued = true;

      window.requestAnimationFrame(() => {
        updateQueued = false;
        enhanceHome();
      });
    });

    observer.observe(root, {
      childList: true,
      subtree: true
    });
  }

  loadArtists();
})();
