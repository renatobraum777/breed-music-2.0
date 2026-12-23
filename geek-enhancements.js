(() => {
  'use strict';

  /*
   * BREED MUSIC 2.0
   *
   * Este arquivo cuida somente de:
   * - Personalização visual da página inicial;
   * - Identificação de artistas;
   * - Exibição de metadados do catálogo;
   * - Links para conferência de canais oficiais.
   *
   * Ele NÃO reproduz vídeos nem áudios.
   * A reprodução de áudio autorizado pertence ao app.js,
   * utilizando os arquivos cadastrados no Supabase.
   */

  function getApiBase() {
    const configuredBase = window.BREED_CONFIG?.API_BASE_URL;

    if (!configuredBase) return '';

    try {
      const url = new URL(configuredBase);

      if (url.protocol !== 'https:') return '';

      return url.href.replace(/\/+$/, '');
    } catch {
      return '';
    }
  }

  const base = getApiBase();

  function normalizeKey(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  /*
   * Alguns nomes podem chegar com grafias antigas
   * nos metadados da API.
   *
   * Os aliases servem apenas para identificar o artista.
   * O nome exibido sempre será o nome canônico.
   */

  const keyAliases = {
    marquin: 'm4rkim',
    rickmendonca: 'henriquemendonca'
  };

  function canonicalKey(value) {
    const key = normalizeKey(value);

    return keyAliases[key] || key;
  }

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

  const luffyImage =
    'https://pnganime.com/web/image-thumbnails/82/504-lg.png';

  const ichigoImage =
    'https://www.vhv.rs/dpng/d/420-4207068_bleach-pngs-hd-ichigo-kurosaki-transparent-png.png';


  // --------------------------------------------------
  // VALIDAÇÃO DE ENDEREÇOS
  // --------------------------------------------------

  function safeHttpsUrl(value) {
    if (!value) return '';

    try {
      const url = new URL(String(value), window.location.href);

      if (url.protocol !== 'https:') return '';

      if (url.username || url.password) return '';

      return url.href;
    } catch {
      return '';
    }
  }

  function safeChannelUrl(value, handle) {
    let candidate = safeHttpsUrl(value);

    if (!candidate && handle) {
      const cleanHandle = String(handle)
        .trim()
        .replace(/^@+/, '');

      if (cleanHandle) {
        candidate = safeHttpsUrl(
          'https://www.youtube.com/@' +
          encodeURIComponent(cleanHandle)
        );
      }
    }

    if (!candidate) return '';

    try {
      const url = new URL(candidate);
      const hostname = url.hostname.toLowerCase();

      const validHost =
        hostname === 'youtube.com' ||
        hostname.endsWith('.youtube.com');

      if (!validHost) return '';

      /*
       * Aceita somente endereços de canais.
       * Não transforma links de vídeos em links de artistas.
       */

      const validChannelPath =
        /^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)(?:\/(?:videos|shorts|streams|featured))?\/?$/i;

      if (!validChannelPath.test(url.pathname)) {
        return '';
      }

      return url.href;
    } catch {
      return '';
    }
  }


  // --------------------------------------------------
  // IDENTIFICAÇÃO DE ARTISTAS
  // --------------------------------------------------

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
    ]
      .map(canonicalKey)
      .filter(Boolean);
  }

  function trackArtistKey(track) {
    const candidates = [
      track?.artistSlug,
      track?.artist,
      track?.artistName,
      track?.channelTitle
    ];

    return candidates
      .map(canonicalKey)
      .find(key => wanted.has(key)) || '';
  }


  // --------------------------------------------------
  // LIMPEZA DOS METADADOS DAS MÚSICAS
  // --------------------------------------------------

  function cleanTracks(tracks) {
    const seen = new Set();
    const result = [];

    for (const track of Array.isArray(tracks) ? tracks : []) {
      if (!track || typeof track !== 'object') continue;

      const title = String(
        track.title || track.name || ''
      ).trim();

      const date = String(
        track.date ||
        track.releaseDate ||
        track.publishedAt ||
        ''
      ).trim();

      const anime = String(
        track.anime ||
        track.series ||
        ''
      ).trim();

      const titleKey = normalizeKey(title);

      if (!title || !titleKey) continue;

      /*
       * A identificação considera título, data e anime.
       * Assim, versões diferentes de uma música não são
       * descartadas simplesmente por terem títulos iguais.
       */

      const duplicateKey = [
        titleKey,
        normalizeKey(date),
        normalizeKey(anime)
      ].join('|');

      if (seen.has(duplicateKey)) continue;

      seen.add(duplicateKey);

      result.push({
        title,
        date,
        anime
      });
    }

    return result;
  }


  // --------------------------------------------------
  // ORGANIZAÇÃO DO CATÁLOGO
  // --------------------------------------------------

  function normalizeArtists(records, globalTracks = []) {
    const merged = new Map();
    const tracksByArtist = new Map();

    /*
     * Algumas respostas da API podem trazer as músicas
     * dentro de cada artista. Outras podem trazer uma
     * lista geral de músicas.
     *
     * Este tratamento aceita os dois formatos.
     */

    for (
      const track of Array.isArray(globalTracks)
        ? globalTracks
        : []
    ) {
      const key = trackArtistKey(track);

      if (!key) continue;

      if (!tracksByArtist.has(key)) {
        tracksByArtist.set(key, []);
      }

      tracksByArtist.get(key).push(track);
    }

    for (const artist of Array.isArray(records) ? records : []) {
      if (!artist || typeof artist !== 'object') continue;

      const key = artistKeys(artist)
        .find(candidate => wanted.has(candidate));

      if (!key) continue;

      const nestedTracks = Array.isArray(artist.tracks)
        ? artist.tracks
        : Array.isArray(artist.songs)
          ? artist.songs
          : [];

      const incoming = {
        key,

        name: canonicalNames[key] ||
          String(
            artist.name ||
            artist.channelTitle ||
            'Artista'
          ).trim(),

        catalogStatus: String(
          artist.catalogStatus || ''
        ),

        channelUrl: safeChannelUrl(
          artist.channelUrl || artist.url,
          artist.handle
        ),

        avatarUrl: safeHttpsUrl(
          artist.avatarUrl ||
          artist.thumbnail ||
          artist.image
        ),

        tracks: cleanTracks([
          ...nestedTracks,
          ...(tracksByArtist.get(key) || [])
        ])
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

      existing.channelUrl =
        existing.channelUrl || incoming.channelUrl;

      existing.avatarUrl =
        existing.avatarUrl || incoming.avatarUrl;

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


  // --------------------------------------------------
  // CARDS DE ARTISTAS
  // --------------------------------------------------

  function artistCard(artist) {
    const initials = artist.name
      .slice(0, 2)
      .toUpperCase();

    const avatar = artist.avatarUrl
      ? (
        '<img' +
        ' class="geek-channel-avatar"' +
        ' data-geek-avatar="1"' +
        ' data-fallback-initials="' + esc(initials) + '"' +
        ' data-fallback-name="' + esc(artist.name) + '"' +
        ' loading="lazy"' +
        ' src="' + esc(artist.avatarUrl) + '"' +
        ' alt="Imagem do artista ' + esc(artist.name) + '">' 
      )
      : (
        '<div class="geek-channel-avatar geek-channel-placeholder">' +
        esc(initials) +
        '</div>'
      );

    const count = artist.tracks.length;

    let status;

    if (artist.catalogStatus === 'channel_not_found') {
      status = 'Canal oficial pendente de identificação';
    } else if (count === 0) {
      status = 'Nenhuma faixa identificada até o momento';
    } else {
      status = count +
        (count === 1
          ? ' música identificada'
          : ' músicas identificadas');
    }

    const channelLink = artist.channelUrl
      ? (
        '<a class="geek-channel-link"' +
        ' href="' + esc(artist.channelUrl) + '"' +
        ' target="_blank"' +
        ' rel="noopener noreferrer"' +
        ' aria-label="Conferir canal oficial de ' +
        esc(artist.name) +
        '">' +
        'Conferir canal oficial' +
        '</a>'
      )
      : (
        '<span class="geek-channel-meta">' +
        'Canal ainda não confirmado' +
        '</span>'
      );

    return (
      '<article class="geek-channel-card">' +

        '<div class="geek-channel-banner" aria-hidden="true"></div>' +

        avatar +

        '<strong class="geek-channel-name">' +
        esc(artist.name) +
        '</strong>' +

        '<span class="geek-channel-meta">' +
        esc(status) +
        '</span>' +

        channelLink +

      '</article>'
    );
  }


  // --------------------------------------------------
  // METADADOS DAS MÚSICAS
  // --------------------------------------------------

  function renderTrackMetadata(artist) {
    if (!artist.tracks.length) return '';

    const visibleTracks = artist.tracks.slice(0, 20);

    const tracks = visibleTracks.map(track => {
      const extra = [
        track.anime,
        track.date
      ]
        .filter(Boolean)
        .join(' · ');

      return (
        '<li class="geek-metadata-track">' +

          '<span class="geek-metadata-note" aria-hidden="true">♪</span>' +

          '<span>' +

            '<strong>' +
            esc(track.title) +
            '</strong>' +

            (
              extra
                ? '<small>' + esc(extra) + '</small>'
                : ''
            ) +

          '</span>' +

        '</li>'
      );
    }).join('');

    /*
     * A classe geek-youtube-artist é mantida somente
     * para preservar os estilos existentes no CSS.
     *
     * Ela não cria nem controla nenhum player.
     */

    return (
      '<details class="geek-youtube-artist geek-metadata-artist">' +

        '<summary>' +

          '<span class="geek-youtube-artist-head">' +

            '<strong>' +
            esc(artist.name) +
            '</strong>' +

            '<span>' +
            artist.tracks.length +
            ' faixa(s) identificada(s) · conferir informações' +
            '</span>' +

          '</span>' +

        '</summary>' +

        '<ul class="geek-metadata-track-list">' +
        tracks +
        '</ul>' +

      '</details>'
    );
  }


  function renderCatalogMetadata() {
    const groups = artistData
      .map(renderTrackMetadata)
      .filter(Boolean)
      .join('');

    if (!groups) return '';

    return (
      '<div class="geek-featured-heading">' +

        '<div>' +

          '<h2>Músicas identificadas</h2>' +

          '<p>' +
          'Referências encontradas nos canais dos artistas para conferência do catálogo. ' +
          'Esta lista apresenta somente metadados. A reprodução depende de um arquivo ' +
          'de áudio autorizado e publicado no armazenamento do BREED MUSIC.' +
          '</p>' +

        '</div>' +

      '</div>' +

      groups
    );
  }


  // --------------------------------------------------
  // ELEMENTOS VISUAIS
  // --------------------------------------------------

  function setTextIfChanged(element, text) {
    if (element && element.textContent !== text) {
      element.textContent = text;
    }
  }

  function enhanceHero(hero) {
    if (!hero) return;

    hero.classList.add('geek-hero');

    const heading = hero.querySelector('h2');

    if (heading && heading.dataset.geekTitle !== '1') {
      heading.innerHTML =
        'SEU UNIVERSO.<br><span>SUA TRILHA.</span>';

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

          '<img' +
          ' class="geek-character geek-character-luffy"' +
          ' src="' + esc(luffyImage) + '"' +
          ' alt="Luffy em Gear 5"' +
          ' fetchpriority="high">' +

          '<img' +
          ' class="geek-character geek-character-ichigo"' +
          ' src="' + esc(ichigoImage) + '"' +
          ' alt="Ichigo Kurosaki de Bleach"' +
          ' fetchpriority="high">' +

        '</div>';

      stage.dataset.geekMascots = '1';
    }
  }


  // --------------------------------------------------
  // PROTEÇÃO PARA IMAGENS DOS ARTISTAS
  // --------------------------------------------------

  function attachAvatarFallbacks(section) {
    if (!section) return;

    const images = section.querySelectorAll(
      'img[data-geek-avatar="1"]'
    );

    images.forEach(img => {
      if (img.dataset.fallbackReady === '1') return;

      img.dataset.fallbackReady = '1';

      img.addEventListener('error', () => {
        const fallback = document.createElement('div');

        fallback.className =
          'geek-channel-avatar geek-channel-placeholder';

        fallback.textContent =
          img.dataset.fallbackInitials || 'BM';

        fallback.setAttribute(
          'aria-label',
          'Imagem indisponível para ' +
          (img.dataset.fallbackName || 'artista')
        );

        img.replaceWith(fallback);
      }, { once: true });
    });
  }


  // --------------------------------------------------
  // CRIAÇÃO E ATUALIZAÇÃO DAS SEÇÕES
  // --------------------------------------------------

  function sectionSignature(value) {
    return JSON.stringify(value);
  }

  function ensureHomeSection({
    view,
    className,
    content,
    signature,
    insertAfter
  }) {
    let section = view.querySelector('.' + className);

    if (!section) {
      section = document.createElement('section');

      section.className = 'section-block ' + className;
      section.innerHTML = content;

      if (insertAfter && insertAfter.parentNode) {
        insertAfter.insertAdjacentElement(
          'afterend',
          section
        );
      } else {
        view.appendChild(section);
      }

      section.dataset.geekSignature = signature;

      attachAvatarFallbacks(section);

      return section;
    }

    /*
     * Evita reconstruir o HTML sem necessidade.
     * Isso também impede ciclos de atualização no
     * MutationObserver.
     */

    if (section.dataset.geekSignature !== signature) {
      section.innerHTML = content;

      section.dataset.geekSignature = signature;

      attachAvatarFallbacks(section);
    }

    return section;
  }


  // --------------------------------------------------
  // PERSONALIZAÇÃO DA PÁGINA INICIAL
  // --------------------------------------------------

  function enhanceHome() {
    const view = document.querySelector('#app-view');

    if (!view) return;

    const hero = view.querySelector('.hero');

    /*
     * As personalizações abaixo pertencem exclusivamente
     * à página inicial.
     *
     * Isso impede que cards de artistas apareçam dentro
     * de páginas de catálogo, administração ou playlists.
     */

    if (!hero) return;

    enhanceHero(hero);

    if (!artistData.length) return;

    const artistMarkup =
      '<div class="geek-featured-heading">' +

        '<div>' +

          '<h2>Artistas oficiais</h2>' +

          '<p>' +
          'Perfis identificados para conferência dos canais e do catálogo.' +
          '</p>' +

        '</div>' +

      '</div>' +

      '<div class="geek-channel-grid">' +
      artistData.map(artistCard).join('') +
      '</div>';

    const artistSignature = sectionSignature(
      artistData.map(artist => ({
        key: artist.key,
        name: artist.name,
        status: artist.catalogStatus,
        channel: artist.channelUrl,
        avatar: artist.avatarUrl,
        tracks: artist.tracks
      }))
    );

    const stats = view.querySelector('.home-stats');

    const artistSection = ensureHomeSection({
      view,
      className: 'geek-channel-section',
      content: artistMarkup,
      signature: artistSignature,
      insertAfter: stats || hero
    });

    const metadataMarkup = renderCatalogMetadata();

    const existingMetadata = view.querySelector(
      '.geek-metadata-library'
    );

    if (metadataMarkup) {
      const metadataSignature = sectionSignature(
        artistData.map(artist => ({
          key: artist.key,
          tracks: artist.tracks
        }))
      );

      ensureHomeSection({
        view,
        className: 'geek-metadata-library',
        content: metadataMarkup,
        signature: metadataSignature,
        insertAfter: artistSection
      });
    } else if (existingMetadata) {
      existingMetadata.remove();
    }
  }


  // --------------------------------------------------
  // CARREGAMENTO DOS ARTISTAS PELA API
  // --------------------------------------------------

  async function loadArtists() {
    if (!base) {
      console.warn(
        'BREED: endereço da API não configurado. ' +
        'As informações dos artistas não foram carregadas.'
      );

      return;
    }

    try {
      const response = await fetch(
        base + '/api/geek-catalog',
        {
          method: 'GET',

          headers: {
            Accept: 'application/json'
          },

          cache: 'no-store',

          credentials: 'omit'
        }
      );

      if (!response.ok) {
        throw new Error(
          'A API respondeu com o status ' + response.status
        );
      }

      const payload = await response.json();

      if (!payload || typeof payload !== 'object') {
        throw new Error('Resposta inválida da API.');
      }

      artistData = normalizeArtists(
        payload.artists,
        payload.tracks
      );

      enhanceHome();

      if (!artistData.length) {
        console.warn(
          'BREED: a API respondeu, mas nenhum dos artistas ' +
          'configurados foi identificado no catálogo.'
        );
      }

    } catch (error) {
      console.warn(
        'BREED: não foi possível carregar os dados dos artistas:',
        error
      );
    }
  }


  // --------------------------------------------------
  // REMOÇÃO DO ANTIGO PAINEL DE VÍDEO
  // --------------------------------------------------

  /*
   * O HTML antigo ainda pode conter o painel de vídeo.
   * Ele não faz parte da arquitetura de reprodução do
   * BREED MUSIC 2.0 e pode ser removido com segurança.
   *
   * O player de áudio principal permanece intacto.
   */

  document.querySelector('#breed-yt-dock')?.remove();


  // --------------------------------------------------
  // ATUALIZAÇÃO AUTOMÁTICA DA PÁGINA INICIAL
  // --------------------------------------------------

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

  /*
   * Atualiza a página inicial caso ela já esteja montada.
   * Quando os artistas chegarem da API, loadArtists()
   * atualizará novamente as seções.
   */

  enhanceHome();

  loadArtists();

})();
