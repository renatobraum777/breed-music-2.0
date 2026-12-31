
(() => {
  'use strict';

  // BREED MUSIC 2.0: o frontend reproduz somente arquivos de áudio publicados
  // no armazenamento do projeto. O YouTube é usado no Worker apenas para
  // descobrir metadados e referências oficiais, nunca como player.

  const EXCLUDED_ARTISTS = new Set([
    'felicia rock'
  ]);

  const CURRENT_YEAR = new Date().getFullYear();
  const MAX_AUDIO_BYTES = 45 * 1024 * 1024;
  const ALLOWED_AUDIO_TYPES = new Set([
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/aac',
    'audio/ogg',
    'audio/wav',
    'audio/x-wav',
    'audio/flac',
    'audio/webm'
  ]);

  const STORE = {
    favorites: 'breed:favorites:v1',
    playlists: 'breed:playlists:v1',
    history: 'breed:history:v1',
    liveSites: 'breed:live-sites:v1'
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const html = (value = '') => String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  const normalize = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  function isExcludedArtist(name) {
    return EXCLUDED_ARTISTS.has(normalize(name));
  }

  function canonicalArtistName(name) {
    const original = String(name || '').trim();
    const normalized = normalize(original);

    const aliases = {
      'm4rkim': 'M4RKIM', 'marquin': 'M4RKIM',
      'anirap': 'Anirap', 'ani rap': 'Anirap',
      'henrique mendonca': 'Henrique Mendonça', 'rick mendonca': 'Henrique Mendonça',
      'sete minutos': '7 MINUTOZ', '7 minutoz': '7 MINUTOZ',
      'fabvl': 'FabVL', 'fable': 'FabVL', 'fab vl': 'FabVL',
      'basara': 'BASARA', 'enygma': 'ENYGMA', 'enigma': 'ENYGMA',
      'neko': 'NEKO', 'chrono': 'Chrono', 'crono': 'Chrono',
      'nova troope': 'Nova Troop', 'nova troop': 'Nova Troop',
      'nova trupe': 'Nova Troop', 'novatroop': 'Nova Troop',
      'lex clash': 'Lex Clash', 'lexclash': 'Lex Clash',
      'jhonald': 'Jhonald', 'johnald': 'Jhonald', 'the johnald': 'Jhonald',
      'darui': 'DAARUI', 'daarui': 'DAARUI',
      'tk raps': 'TK RAPS', 'mhrap': 'MHRAP', 'vmz': 'VMZ',
      'kaito': 'Kaito', 'okabe': 'Okabe', 'blxck': 'BLXCK'
    };

    return aliases[normalized] || original;
  }

  function cleanDisplayTitle(value) {
    return String(value || 'Faixa sem título')
      .replace(/^\s*(?:\d+\s*[-_. ]*)?mp3\s*[-_. ]*/i, '')
      .replace(/\.mp3\b/gi, '')
      .replace(/\bmp3\b/gi, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Faixa sem título';
  }

  const readStore = (key, fallback) => {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  };

  const readArrayStore = (key, fallback) => {
    const value = readStore(key, fallback);
    return Array.isArray(value) ? value : fallback;
  };

  const writeStore = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      toast('Não foi possível salvar neste navegador.');
    }
  };

  const seed = (Array.isArray(window.BREED_SEED) ? window.BREED_SEED : [])
    .filter(t => t && t.id != null && !isExcludedArtist(t.artist))
    .filter(t => normalize(t.artist) !== 'artista a confirmar')
    .map(t => ({
      id: String(t.id),
      title: cleanDisplayTitle(t.title),
      artist: canonicalArtistName(t.artist),
      release_date: t.release_date || null,
      view_count: t.view_count ?? null,
      play_count: Math.max(0, Number(t.play_count) || 0),
      audio_url: t.audio_url || null,
      status: t.status || 'metadata_seed',
      is_new_release: Boolean(t.is_new_release),
      source: t.source || 'seed'
    }));

  const storedPlaylists = readArrayStore(STORE.playlists, [
    { id: 'rap-geek-nerd', name: 'Rap Geek Nerd', trackIds: [] }
  ]);

  const state = {
    page: 'home',
    liveSites: readArrayStore('breed:live-sites:v1', [{ id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/' }, { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/' }]),
    activeLiveSite: 'youtube',
    artist: null,
    playlist: null,
    search: '',
    artistFilter: 'all',
    sort: 'recent',
    catalog: seed,
    artistDirectory: (Array.isArray(window.BREED_ARTISTS) ? window.BREED_ARTISTS : [])
      .filter(a => a && !isExcludedArtist(a.name))
      .map(a => ({
        ...a,
        name: canonicalArtistName(a.name)
      })),
    favorites: readArrayStore(STORE.favorites, []).map(String),
    playlists: storedPlaylists.map((playlist, index) => ({
      id: String(playlist?.id || `pl-restored-${index}`),
      name: String(playlist?.name || 'Playlist sem nome'),
      trackIds: Array.isArray(playlist?.trackIds)
        ? playlist.trackIds.map(String)
        : []
    })),
    history: readArrayStore(STORE.history, []).map(String),
    current: null,
    queue: [],
    shuffle: false,
    repeat: false,
    adminToken: '',
    adminArtists: [],
    adminCandidates: [],
    adminLoading: false,
    adminLyricsDrafts: []
  };

  let adminLyricsTiming = null;

  const audio = new Audio();
  let playbackProgressSeconds = 0, lastPlaybackPosition = null, playEventSent = false, currentPlayEventId = '';
  let localYtdlmReady = false;

  async function ensureLocalYtdlmReady() {
    const healthRequest = new Request('http://127.0.0.1:8787/health', {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      targetAddressSpace: 'loopback'
    });

    const response = await fetch(healthRequest);
    if (!response.ok) {
      throw new Error('A ponte local respondeu HTTP ' + response.status + '.');
    }

    const payload = await response.json().catch(() => null);
    if (payload?.service !== 'ytdlm' || payload?.ok !== true) {
      throw new Error('O serviço local não é uma instância ytdlm válida.');
    }

    localYtdlmReady = true;
    return true;
  }
  function createPlayEventId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,char=>{const r=Math.random()*16|0;return(char==='x'?r:(r&0x3|0x8)).toString(16);});
  }
  async function recordQualifiedPlay(songId,eventId) {
    const base=getApiBase(); if(!base||!songId||!eventId)return;
    try{
      const response=await fetch(`${base}/api/plays`,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({song_id:songId,event_id:eventId}),keepalive:true});
      if(!response.ok)return;
      const payload=await response.json().catch(()=>null);
      const song=state.catalog.find(item=>item.id===String(songId));
      if(song&&Number.isFinite(Number(payload?.play_count))){song.play_count=Number(payload.play_count);if(state.page==='home')render();}
    }catch(error){console.warn('BREED MUSIC: não foi possível registrar esta reprodução.',error);}
  }
  audio.preload = 'metadata';
  audio.volume = 0.8;

  const appView = $('#app-view');

  if (!appView) {
    console.error('BREED MUSIC: elemento #app-view não encontrado.');
    return;
  }

  function toast(message) {
    const region = $('#toast-region');
    if (!region) {
      console.warn('BREED MUSIC:', message);
      return;
    }

    const item = document.createElement('div');
    item.className = 'toast';
    item.textContent = message;
    region.appendChild(item);

    window.setTimeout(() => item.remove(), 4200);
  }

  function getApiBase() {
    return String(window.BREED_CONFIG?.API_BASE_URL || '').replace(/\/$/, '');
  }

  function getArtists() {
    // Mantém também os perfis oficiais sem faixas publicadas, como Jhonald e Okabe.
    const artists = new Map(
      state.artistDirectory
        .filter(profile => profile && profile.name && !isExcludedArtist(profile.name))
        .map(profile => {
          const name = canonicalArtistName(profile.name);
          return [name, { ...profile, name, slug: profile.slug || normalize(name).replace(/\\s+/g, '-'), count: 0 }];
        })
    );

    for (const song of state.catalog) {
      if (isExcludedArtist(song.artist)) continue;

      const name = canonicalArtistName(song.artist);
      const profile = state.artistDirectory.find(
        item => canonicalArtistName(item.name) === name
      );
      const current = artists.get(name) || {
        ...(profile || {}),
        name,
        slug: normalize(name).replace(/\s+/g, '-'),
        count: 0
      };

      current.count += 1;
      artists.set(name, current);
    }

    return [...artists.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
  }

  function prettyViews(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
      return 'Visualizações pendentes';
    }

    return `${Number(value).toLocaleString('pt-BR')} visualizações`;
  }

  function prettyYear(date) {
    if (!date) return 'Ano a confirmar';

    const year = new Date(`${date}T00:00:00Z`).getUTCFullYear();
    return Number.isFinite(year) ? String(year) : 'Ano a confirmar';
  }

  function initials(name) {
    return String(name)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(x => x[0])
      .join('')
      .toUpperCase();
  }

  function artistAvatarMarkup(artist, className = 'artist-avatar-photo') {
    const name = String(artist?.name || 'Artista');
    const avatarUrl = safeExternalUrl(artist?.avatarUrl || artist?.imageUrl);

    if (avatarUrl) {
      return `<img class="${html(className)}" src="${html(avatarUrl)}" alt="Imagem de ${html(name)}" loading="lazy" referrerpolicy="no-referrer">`;
    }

    return `<span class="${html(className)} artist-avatar-fallback" aria-hidden="true">${html(initials(name))}</span>`;
  }

  function hasPlayableAudio(song) {
    if (!song) return false;

    const hasStoredAudio = song.status === 'published' &&
      typeof song.audio_url === 'string' &&
      Boolean(song.audio_url.trim());

    const hasLocalStream = song.status === 'approved' &&
      song.audio_mode === 'local_ytdlm' &&
      /^[A-Za-z0-9_-]{11}$/.test(String(song.source_video_id || ''));

    return hasStoredAudio || hasLocalStream;
  }

  function safeExternalUrl(value) {
    try {
      const url = new URL(String(value || ''));
      return url.protocol === 'https:' ? url.href : '';
    } catch {
      return '';
    }
  }

  function coverMeta(song) {
    const s = normalize(song.title);

    const rules = [
      [/hisoka|vilao|joker|barba negra/, ['theme-crimson', '♠', 'ARTE · PERSONAGEM']],
      [/hitsugaya|gelo|ice|frio|neve/, ['theme-ice', '❄', 'GELO · ANIME']],
      [/zabuza|mist|nevoa|espada|kenpachi|zaraki/, ['theme-mist', '⚔', 'LÂMINA · ANIME']],
      [/hashirama|natureza|folha|jinchuriki/, ['theme-leaf', '🌿', 'NATUREZA · ANIME']],
      [/sasuke|yoruichi|raio|trovao|eletric|killer b/, ['theme-lightning', '⚡', 'ENERGIA · ANIME']],
      [/kokushibo|lua|santuario|demoni|akatsuki|sangue/, ['theme-shadow', '🌑', 'SOMBRIO · ANIME']],
      [/gojo|satoru|dimens|universo|cosmic/, ['theme-cosmic', '∞', 'DIMENSÃO · GEEK']],
      [/one piece|luffy|pirata|mar/, ['theme-flame', '☠', 'AVENTURA · ANIME']]
    ];

    const match = rules.find(([regex]) => regex.test(s));

    if (match) {
      return {
        theme: match[1][0],
        symbol: match[1][1],
        label: match[1][2]
      };
    }

    const defaults = [
      ['theme-shadow', '✦', 'RAP GEEK'],
      ['theme-cosmic', '✦', 'UNIVERSO GEEK'],
      ['theme-flame', '火', 'ENERGIA'],
      ['theme-lightning', '⚡', 'PERSONAGEM'],
      ['theme-mist', '⚔', 'ANIME'],
      ['theme-leaf', '🌿', 'NARRATIVA']
    ];

    const index = [...s].reduce((n, c) => n + c.charCodeAt(0), 0) % defaults.length;
    const d = defaults[index];

    return { theme: d[0], symbol: d[1], label: d[2] };
  }

  function coverArtistMatches(profile, artistName) {
    const wanted = normalize(canonicalArtistName(artistName)).replace(/\s+/g, '');
    if (!wanted) return false;
    const candidates = [
      profile?.name, profile?.channelTitle, profile?.handle, profile?.slug,
      ...(Array.isArray(profile?.aliases) ? profile.aliases : [])
    ];
    return candidates.some(candidate =>
      normalize(canonicalArtistName(candidate)).replace(/\s+/g, '') === wanted
    );
  }

  function coverTitleMatchScore(songTitle, videoTitle) {
    const wanted = normalize(songTitle);
    const candidate = normalize(videoTitle);
    if (!wanted || !candidate) return 0;
    if (wanted === candidate) return 100;
    if (candidate.includes(wanted)) return 98;

    const ignored = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'um', 'uma']);
    const tokens = wanted.split(' ').filter(token => !ignored.has(token));
    const candidateTokens = new Set(candidate.split(' '));
    if (!tokens.length) return 0;
    if (tokens.length === 1) {
      return tokens[0].length >= 4 && candidateTokens.has(tokens[0]) ? 94 : 0;
    }
    const matched = tokens.filter(token => candidateTokens.has(token)).length;
    return matched === tokens.length ? 94 : 0;
  }

  function findMatchingYoutubeTrack(song) {
    let best = null;
    let bestScore = 0;
    let ambiguous = false;
    for (const profile of state.artistDirectory) {
      if (!coverArtistMatches(profile, song?.artist)) continue;
      const tracks = Array.isArray(profile?.youtubeTracks) ? profile.youtubeTracks : [];
      for (const track of tracks) {
        const score = coverTitleMatchScore(song?.title, track?.title);
        if (!score || !safeExternalUrl(track?.thumbnail)) continue;
        if (score > bestScore) {
          best = track;
          bestScore = score;
          ambiguous = false;
        } else if (score === bestScore) {
          ambiguous = true;
        }
      }
    }
    return ambiguous ? null : best;
  }

  function getCoverImage(song) {
    const direct = safeExternalUrl(song?.thumbnail_url || song?.cover_url || song?.artwork_url);
    if (direct) return direct;
    const artist = state.artistDirectory.find(profile => coverArtistMatches(profile, song?.artist));
    const matched = findMatchingYoutubeTrack(song);
    return safeExternalUrl(matched?.thumbnail || artist?.avatarUrl || artist?.bannerUrl);
  }

  const savedArtistPhotos = new Map();

  function cover(song) {
    const c = coverMeta(song);
    const image = getCoverImage(song);

    return `<div class="cover-art ${c.theme}${image ? ' has-cover-image' : ''}" aria-hidden="true">
      ${image ? `<img class="cover-image" src="${html(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <span class="cover-label">${html(c.label)}</span>
      <span class="cover-symbol">${html(c.symbol)}</span>
      <strong>${html(song.title)}</strong>
    </div>`;
  }

  function card(song) {
    const liked = state.favorites.includes(song.id);
    const playable = hasPlayableAudio(song);

    const badge = playable
      ? '<span class="pill good">Áudio disponível</span>'
      : '<span class="pill muted">Pré-cadastro</span>';

    const playButton = playable
      ? `<button class="round-action play-card"
          data-action="play"
          data-id="${html(song.id)}"
          aria-label="Reproduzir ${html(song.title)}">▶</button>`
      : `<button class="round-action play-card"
          disabled
          aria-label="Áudio ainda não publicado"
          title="Áudio ainda não publicado">▶</button>`;

    return `<article class="track-card">
      ${cover(song)}
      <div class="track-meta">
        <div class="track-meta-copy">
          <strong title="${html(song.title)}">${html(song.title)}</strong>
          <small>${html(song.artist)}</small>
        </div>
      </div>
      <div class="track-bottom">
        <span class="track-year">${html(prettyYear(song.release_date))}</span>
        <div class="track-actions">
          <button class="round-action ${liked ? 'is-liked' : ''}"
            data-action="favorite"
            data-id="${html(song.id)}"
            aria-label="${liked ? 'Remover dos' : 'Adicionar aos'} favoritos">
            ${liked ? '♥' : '♡'}
          </button>
          <button class="round-action"
            data-action="add-playlist"
            data-id="${html(song.id)}"
            aria-label="Adicionar à playlist">＋</button>
          ${playButton}
        </div>
      </div>
      <div class="track-bottom">
        <span>${badge}</span>
        <span class="track-year">
          ${song.view_count == null ? '—' : html(prettyViews(song.view_count))}
        </span>
      </div>
    </article>`;
  }

  function artistVisual(name) {
    const n = normalize(name);

    const map = [
      [/7 minutoz/, ['artist-card-sun', '☀', 'RAP GEEK · BR']],
      [/henrique mendonca/, ['artist-card-flame', '☀', 'ÉPICO · ANIME']],
      [/m4rkim/, ['artist-card-cosmic', '∞', 'MULTIVERSO · GEEK']],
      [/basara/, ['artist-card-ninja', '⚔', 'BATALHAS · ANIME']],
      [/mhrap/, ['artist-card-shadow', '✦', 'RAP GEEK · BR']],
      [/tk raps/, ['artist-card-lightning', '⚡', 'RAP GEEK · BR']],
      [/enygma/, ['artist-card-mist', '✧', 'RAP GEEK · BR']],
      [/vmz/, ['artist-card-cosmic', '☄', 'RAP GEEK · BR']],
      [/anirap/, ['artist-card-lightning', '✦', 'RAP GEEK · BR']],
      [/fabvl/, ['artist-card-flame', '🔥', 'NERDCORE']],
      [/blxck/, ['artist-card-shadow', '✦', 'RAP GEEK · BR']],
      [/jhonald/, ['artist-card-mist', '◈', 'RAP GEEK · BR']],
      [/chrono/, ['artist-card-cosmic', '∞', 'ANIME · GAMES']],
      [/neko/, ['artist-card-ninja', '⚔', 'RAP GEEK · BR']],
      [/kaito/, ['artist-card-lightning', '⚡', 'ANIME · GAMES']],
      [/nova ?troop/, ['artist-card-flame', '✧', 'RAP GEEK · BR']],
      [/lex ?clash/, ['artist-card-shadow', '◈', 'GEEK · GAMES']],
      [/daarui/, ['artist-card-mist', '✦', 'RAP GEEK · BR']],
      [/okabe/, ['artist-card-cosmic', '∞', 'RAP GEEK · BR']]
    ];

    return map.find(([re]) => re.test(n))?.[1] ||
      ['artist-card-default', '🎧', 'RAP GEEK'];
  }

  function artistCard(artist) {
    const [theme, symbol, label] = artistVisual(artist.name);
    const status = artist.count
      ? `${artist.count} faixa(s) no catálogo`
      : 'Perfil no catálogo';

    return `<button class="artist-card ${theme}"
      data-action="open-artist"
      data-artist="${html(artist.name)}">
      <span class="artist-cover">
        ${artistAvatarMarkup(artist, 'artist-cover-photo')}
        <span class="artist-cover-overlay"></span>
        <small>${html(label)}</small>
        <b>${html(symbol)}</b>
        <em>${html(artist.name)}</em>
      </span>
      <strong>${html(artist.name)}</strong>
      <small>${html(status)}</small>
    </button>`;
  }

  function sectionHeading(title, subtitle, action = '', page = '') {
    return `<div class="section-heading">
      <div>
        <h2>${html(title)}</h2>
        ${subtitle ? `<p>${html(subtitle)}</p>` : ''}
      </div>
      ${action
        ? `<button class="text-link" data-action="navigate" data-page="${html(page)}">${html(action)} →</button>`
        : ''}
    </div>`;
  }

  function homePage() {
    const artists = getArtists();
    const bestByArtist = new Map();
    [...state.catalog].filter(song=>hasPlayableAudio(song)&&Number(song.play_count)>0)
      .sort((a,b)=>Number(b.play_count)-Number(a.play_count))
      .forEach(song=>{const key=normalize(canonicalArtistName(song.artist));if(!bestByArtist.has(key))bestByArtist.set(key,song);});
    const topTracks=[...bestByArtist.values()];
    const ranking=topTracks.length
      ? `<div class="track-grid row-scroll breed-top-tracks">${topTracks.map(song=>`<div class="breed-top-track">${card(song)}<small>${Number(song.play_count).toLocaleString('pt-BR')} reprodução(ões) no BREED</small></div>`).join('')}</div>`
      : `<div class="empty-state breed-play-count-empty"><strong>O ranking está começando a ser construído</strong>As reproduções só entram na contagem depois de 30 segundos de áudio realmente tocado. Quando os primeiros dados chegarem, cada artista terá sua faixa mais ouvida dentro do catálogo do BREED MUSIC.</div>`;
    return `
      <section class="home-banner" aria-label="Banner principal BREED MUSIC"><img class="home-banner-image" src="assets/brand/home-banner.webp" alt="BREED MUSIC, seu universo geek" fetchpriority="high"></section>
      <div class="home-stats">
        <div class="stat-card"><span class="stat-icon">♫</span><div><strong>${state.catalog.length}</strong><span>faixas identificadas</span></div></div>
        <div class="stat-card"><span class="stat-icon">♙</span><div><strong>${artists.length}</strong><span>artistas identificados</span></div></div>
        <div class="stat-card"><span class="stat-icon">▤</span><div><strong>${state.playlists.length}</strong><span>playlists criadas</span></div></div>
      </div>
      ${window.BREED_MULTIVERSO_RENDER ? window.BREED_MULTIVERSO_RENDER() : ''}
      <section class="section-block breed-most-played-section">
        ${sectionHeading('Mais tocadas no BREED MUSIC','Uma música por artista, escolhida apenas entre as faixas do nosso catálogo e ordenada pelas reproduções registradas no site.')}
        ${ranking}
      </section>
      <section class="section-block breed-home-artists">
        ${sectionHeading('Artistas da comunidade','Deslize para o lado e explore os artistas.')}
        <div class="artist-grid row-scroll breed-artist-strip">${artists.map(artistCard).join('')}</div>
      </section>
      <div class="notice"><span>ⓘ</span><div><strong>Catálogo limpo do BREED MUSIC 2.0.</strong>As músicas só ficam disponíveis para reprodução depois da aprovação e publicação do áudio autorizado.</div></div>`;
  }

  function releaseRow(song) {
    const playable = hasPlayableAudio(song);

    const playButton = playable
      ? `<button class="round-action play-card" data-action="play" data-id="${html(song.id)}" aria-label="Reproduzir ${html(song.title)}">▶</button>`
      : `<button class="round-action play-card" disabled title="Áudio ainda não publicado" aria-label="Áudio ainda não publicado">▶</button>`;

    return `<div class="release-row">
      ${cover(song)}
      <div class="release-copy">
        <strong>${html(song.title)}</strong>
        <span>${html(song.artist)}</span>
      </div>
      <span class="release-date">${html(prettyYear(song.release_date))}</span>
      ${playButton}
    </div>`;
  }

  function catalogPage() {
    const artists = getArtists();
    const filtered = applyFilters(state.catalog);

    const artistOptions = [
      '<option value="all">Todos os artistas</option>',
      ...artists.map(a =>
        `<option value="${html(a.name)}" ${state.artistFilter === a.name ? 'selected' : ''}>${html(a.name)}</option>`
      )
    ].join('');

    const results = filtered.length
      ? `<div class="track-grid">${filtered.map(card).join('')}</div>`
      : `<div class="empty-state"><strong>Nenhuma faixa encontrada</strong>Altere os filtros ou tente outro termo de pesquisa.</div>`;

    return `<div class="page-intro">
        <div>
          <h2>Catálogo musical</h2>
          <p>Encontre faixas por título ou artista, sem filtro artificial por ano.</p>
        </div>
        <div class="page-tools"></div>
      </div>

      <div class="filter-row">
        <input id="catalog-search" class="filter-control" type="search"
          value="${html(state.search)}"
          placeholder="Buscar título ou artista..."
          aria-label="Buscar no catálogo">

        <select id="artist-filter" class="filter-control" aria-label="Filtrar por artista">
          ${artistOptions}
        </select><select id="sort-filter" class="filter-control" aria-label="Ordenar catálogo">
          <option value="recent" ${state.sort === 'recent' ? 'selected' : ''}>Mais recentes</option>
          <option value="plays" ${state.sort === 'plays' ? 'selected' : ''}>Mais tocadas no BREED</option>
          <option value="az" ${state.sort === 'az' ? 'selected' : ''}>A–Z</option>
        </select>
      </div>

      <div class="section-heading">
        <div>
          <h2>Faixas</h2>
          <p>A ordenação por reproduções usa os dados registrados dentro do BREED MUSIC.</p>
        </div>
        <span class="result-count">${filtered.length} resultado(s)</span>
      </div>

      <div class="catalog-results">${results}</div>`;
  }

  function applyFilters(list) {
    let out = [...list].filter(song => !isExcludedArtist(song.artist));

    if (state.search) {
      const q = normalize(state.search);
      out = out.filter(s => normalize(`${s.title} ${s.artist}`).includes(q));
    }

    if (state.artistFilter !== 'all') {
      out = out.filter(s => s.artist === state.artistFilter);
    }
if (state.sort === 'plays') {
      out.sort((a,b) => Number(b.play_count || 0) - Number(a.play_count || 0));
    } else if (state.sort === 'az') {
      out.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
    } else {
      out.sort((a, b) =>
        (b.release_date || '').localeCompare(a.release_date || '')
      );
    }

    return out;
  }

  function artistsPage() {
    const artists = getArtists();

    return `<div class="page-intro">
      <div>
        <h2>Artistas</h2>
        <p>Uma página própria para cada voz do Rap Geek. A lista pode crescer sem reconstruir a plataforma.</p>
      </div>
    </div>
    <div class="artist-grid">${artists.map(artistCard).join('')}</div>`;
  }

  function artistPage(name) {
    const canonicalName = canonicalArtistName(name);
    const songs = state.catalog.filter(
      s => !isExcludedArtist(s.artist) && canonicalArtistName(s.artist) === canonicalName
    );

    const profile = state.artistDirectory.find(
      a => canonicalArtistName(a.name) === canonicalName
    );

    return `<div class="artist-header">
      <div class="artist-page-avatar">${artistAvatarMarkup(profile || { name: canonicalName }, 'artist-page-avatar-image')}</div>
      <div>
        <span class="eyebrow">BIBLIOTECA DO ARTISTA</span>
        <h2>${html(canonicalName)}</h2>
        <p>${html(profile?.description || 'Artista do universo Rap Geek')} · ${songs.length} faixa(s) no catálogo</p>
      </div>
    </div>

    <div class="section-heading">
      <div>
        <h2>Discografia no BREED</h2>
        <p>As músicas serão ordenadas por lançamento quando as datas forem sincronizadas.</p>
      </div>
      <button class="text-link" data-action="navigate" data-page="artists">← Todos os artistas</button>
    </div>

    ${songs.length
      ? `<div class="track-grid">${songs.map(card).join('')}</div>`
      : `<div class="empty-state">
          <strong>Discografia em sincronização</strong>
          Os metadados das faixas serão conferidos antes da publicação. Os arquivos de áudio autorizados serão disponibilizados nesta página.
        </div>`}`;
  }
  function favoritesPage() {
    const tracks = state.catalog.filter(s => state.favorites.includes(s.id));

    return `<div class="page-intro">
      <div>
        <h2>Suas favoritas</h2>
        <p>As faixas que você marcou para encontrar mais rápido.</p>
      </div>
    </div>

    ${tracks.length
      ? `<div class="track-grid">${tracks.map(card).join('')}</div>`
      : `<div class="empty-state">
          <strong>Você ainda não favoritou nenhuma faixa</strong>
          Use o coração nos cartões para montar sua lista.
        </div>`}`;
  }

  function historyPage() {
    const tracks = state.history
      .map(id => state.catalog.find(s => s.id === id))
      .filter(Boolean);

    const unique = [...new Map(tracks.map(s => [s.id, s])).values()];

    return `<div class="page-intro">
      <div>
        <h2>Histórico</h2>
        <p>Faixas que você selecionou neste navegador.</p>
      </div>
      <button class="secondary-button" data-action="clear-history">Limpar histórico</button>
    </div>

    ${unique.length
      ? `<div class="track-grid">${unique.map(card).join('')}</div>`
      : `<div class="empty-state">
          <strong>Seu histórico está vazio</strong>
          As músicas reproduzidas aparecerão aqui.
        </div>`}`;
  }

  function playlistsPage() {
    const builtIn = state.playlists.map(p =>
      `<article class="playlist-card playlist-card-manage">
        <button class="playlist-card-open" data-action="open-playlist" data-id="${html(p.id)}">
          <span class="playlist-card-art">♫</span>
          <strong>${html(p.name)}</strong>
          <span>Playlist pessoal</span>
          <span class="playlist-card-count">${p.trackIds.length} faixa(s)</span>
        </button>
        <button class="playlist-delete" type="button" data-action="delete-playlist" data-id="${html(p.id)}" aria-label="Excluir playlist ${html(p.name)}" title="Excluir playlist">Excluir</button>
      </article>`
    ).join('');

    return `<div class="page-intro">
      <div><h2>Playlists</h2><p>Crie coleções para organizar seu universo musical.</p></div>
      <button class="button-primary" data-action="new-playlist">＋ Criar playlist</button>
    </div>
    <div class="playlist-grid">${builtIn || '<div class="empty-state">Nenhuma playlist criada ainda.</div>'}</div>`;
  }

  function playlistPage(id) {
    const playlist = state.playlists.find(p => p.id === id);
    if (!playlist) return playlistsPage();

    const tracks = playlist.trackIds
      .map(trackId => state.catalog.find(s => s.id === trackId))
      .filter(Boolean);

    return `<div class="page-intro">
      <div>
        <span class="eyebrow">SUA COLEÇÃO</span>
        <h2>${html(playlist.name)}</h2>
        <p>${tracks.length} faixa(s)</p>
      </div>
      <div class="playlist-detail-actions">
        <button class="text-link" data-action="navigate" data-page="playlists">← Playlists</button>
        <button class="playlist-delete" type="button" data-action="delete-playlist" data-id="${html(playlist.id)}">Excluir playlist</button>
      </div>
    </div>

    ${tracks.length
      ? `<div class="track-grid">${tracks.map(card).join('')}</div>`
      : `<div class="empty-state">
          <strong>Esta playlist ainda está vazia</strong>
          Adicione faixas pelo botão + nos cartões do catálogo.
        </div>`}`;
  }

  function adminPage() {
    const base = getApiBase();

    if (!base) {
      return `<section class="admin-panel">
        <div class="section-heading">
          <div>
            <h2>Painel de gestão</h2>
            <p>Configure os canais oficiais, sincronize os lançamentos e publique arquivos de áudio autorizados.</p>
          </div>
        </div>
        <div class="empty-state">
          <strong>API ainda não configurada</strong>
          Defina API_BASE_URL em config.js e publique o Worker e o banco antes de acessar a gestão.
        </div>
      </section>`;
    }

    if (!state.adminToken) {
      return `<section class="admin-panel">
        <div class="admin-heading">
          <span class="eyebrow">ÁREA RESTRITA</span>
          <h2>Gestão do BREED MUSIC</h2>
          <p>Entre com o token administrativo do Worker. O token fica somente na memória desta página e não é salvo no navegador.</p>
        </div>
        <form id="admin-connect-form" class="admin-login">
          <label class="field-label" for="admin-token">Token administrativo</label>
          <input id="admin-token" class="text-field" type="password" autocomplete="off" spellcheck="false" required placeholder="Cole o INGEST_TOKEN">
          <button class="button-primary" type="submit">Conectar painel</button>
        </form>
      </section>`;
    }

    const artistCards = state.adminArtists.map(artist =>
      `<article class="admin-artist-card" data-admin-artist-card="${html(artist.id)}">
        <div class="admin-card-title">
          <strong>${html(artist.name)}</strong>
          <span class="pill ${artist.is_active ? 'good' : 'muted'}">
            ${artist.is_active ? 'Canal ativo' : 'Canal inativo'}
          </span>
        </div>

        <label class="field-label">Canal oficial · URL, @handle ou ID UC</label>
        <input class="text-field" data-channel-input
          value="${html(artist.youtube_channel_url || artist.youtube_channel_id || '')}"
          placeholder="https://youtube.com/@artista">

        <label class="admin-check">
          <input type="checkbox" data-artist-active ${artist.is_active ? 'checked' : ''}>
          Confirmo que este é o canal oficial e que tenho autorização escrita para publicar as faixas deste artista
        </label>

        <label class="admin-check">
          <input type="checkbox" data-artist-auto ${artist.auto_publish ? 'checked' : ''}>
          Aprovar automaticamente as faixas identificadas neste canal, usando a autorização escrita confirmada acima
        </label>

        <small class="admin-muted">
          ${artist.youtube_channel_id ? `ID: ${html(artist.youtube_channel_id)}` : 'Canal ainda não cadastrado'}
          · ${html(artist.audio_permission_status || 'permissão pendente')}
        </small>

        <button class="secondary-button" type="button"
          data-admin-action="save-artist"
          data-artist-id="${html(artist.id)}">Salvar configuração</button>
      </article>`
    ).join('');

    const lyricTracks = state.catalog
      .filter(song => song && song.id && song.status === 'published')
      .sort((a, b) => String(a.title).localeCompare(String(b.title), 'pt-BR'));
    const lyricTrackOptions = lyricTracks.map(song =>
      `<option value="${html(song.id)}">${html(song.title)} · ${html(song.artist)}</option>`
    ).join('');

    const lyricsDraftCards = state.adminLyricsDrafts.map(draft => {
      const song = state.catalog.find(item => String(item.id) === String(draft.song_id));
      const title = song ? song.title + ' · ' + song.artist : 'Faixa ' + draft.song_id;
      const synced = Array.isArray(draft.synced_lines) ? draft.synced_lines : [];
      const syncedPreview = synced.map(item => {
        const time = Math.max(0, Number(item.t) || 0);
        const minutes = Math.floor(time / 60000);
        const seconds = Math.floor((time % 60000) / 1000);
        const millis = Math.floor(time % 1000);
        return '[' + String(minutes).padStart(2, '0') + ':' +
          String(seconds).padStart(2, '0') + '.' + String(millis).padStart(3, '0') +
          '] ' + String(item.line || '');
      }).join('\n');
      const preview = synced.length ? syncedPreview : (draft.lyrics_plain ||
        (draft.fetch_status === 'instrumental' ? 'Faixa marcada como instrumental.' : 'Sem conteúdo de prévia.'));
      const offset = Number.isInteger(Number(draft.offset_ms)) ? Number(draft.offset_ms) : 0;
      const sourceUrl = safeExternalUrl(draft.source_url);
      const sourceLink = sourceUrl
        ? `<a class="admin-source-link" href="${html(sourceUrl)}" target="_blank" rel="noopener noreferrer">Abrir página de origem</a>`
        : '';
      const canSynchronize = draft.fetch_status === 'found' &&
        (Boolean(draft.lyrics_plain) || synced.length > 0);
      const hasAudio = Boolean(song && hasPlayableAudio(song));
      const timingButton = canSynchronize
        ? `<button class="secondary-button" type="button" data-admin-action="open-lyrics-timing" data-song-id="${html(draft.song_id)}" ${hasAudio ? '' : 'disabled title="Esta faixa ainda não tem áudio reproduzível."'}>${synced.length ? 'Ajustar sincronização' : 'Sincronizar linhas com o áudio'}</button>`
        : '';
      return `<article class="admin-lyrics-draft">
        <div class="admin-card-title"><strong>${html(title)}</strong><span class="pill muted">Rascunho</span></div>
        <p class="admin-muted">Fonte: ${html(draft.source_name || 'não informada')} · Ajuste: ${offset > 0 ? '+' : ''}${offset} ms · ${html(draft.updated_at || '')}</p>
        ${sourceLink}
        <pre class="admin-lyrics-preview">${html(preview)}</pre>
        <div class="admin-lyrics-draft-actions">
          ${timingButton}
          <button class="secondary-button" type="button" data-admin-action="verify-lyrics" data-song-id="${html(draft.song_id)}">Confirmar revisão e liberar letra</button>
        </div>
      </article>`;
    }).join('');

    const timingSong = adminLyricsTiming
      ? state.catalog.find(item => String(item.id) === String(adminLyricsTiming.song_id))
      : null;
    const timingAudioUrl = safeExternalUrl(timingSong?.audio_url);
    const formatLyricTimestamp = value => {
      const time = Math.max(0, Math.round(Number(value) || 0));
      const minutes = Math.floor(time / 60000);
      const seconds = Math.floor((time % 60000) / 1000);
      const millis = time % 1000;
      return String(minutes).padStart(2, '0') + ':' +
        String(seconds).padStart(2, '0') + '.' +
        String(millis).padStart(3, '0');
    };
    const timingLinesHtml = adminLyricsTiming
      ? adminLyricsTiming.lines.map((line, index) => `
        <li class="admin-lyrics-timing-row ${line.t == null ? '' : 'is-marked'}" data-admin-lyric-row="${index}">
          <span class="admin-lyrics-timing-text">${html(line.line)}</span>
          <span class="admin-lyrics-timing-time" data-admin-time-label="${index}">${line.t == null ? 'Pendente' : formatLyricTimestamp(line.t)}</span>
          <button class="secondary-button" type="button" data-admin-action="mark-lyrics-line" data-line-index="${index}">${line.t == null ? 'Marcar neste ponto' : 'Marcar novamente'}</button>
        </li>`).join('')
      : '';
    const nextTimingIndex = adminLyricsTiming
      ? adminLyricsTiming.lines.findIndex(line => line.t == null)
      : -1;
    const timingPanel = adminLyricsTiming
      ? `<section class="admin-lyrics-timing">
          <div class="admin-card-title">
            <strong>Sincronizar: ${html(timingSong ? timingSong.title + ' · ' + timingSong.artist : 'Faixa')}</strong>
            <span class="pill muted">${adminLyricsTiming.lines.filter(line => line.t != null).length}/${adminLyricsTiming.lines.length} linhas marcadas</span>
          </div>
          <p class="admin-muted">Reproduza o áudio e marque cada linha no instante em que ela começa. Use “Marcar próxima linha” para seguir a letra em ordem; também é possível corrigir uma linha individual.</p>
          ${timingAudioUrl
            ? `<audio id="admin-lyrics-timing-audio" class="admin-lyrics-timing-audio" controls preload="metadata" src="${html(timingAudioUrl)}"></audio>`
            : '<p class="admin-muted">Esta faixa não possui um áudio reproduzível.</p>'}
          <div class="admin-lyrics-timing-controls">
            <button class="button-primary" type="button" data-admin-action="mark-next-lyrics-line" id="admin-lyrics-mark-next" ${nextTimingIndex < 0 || !timingAudioUrl ? 'disabled' : ''}>
              ${nextTimingIndex < 0 ? 'Todas as linhas marcadas' : 'Marcar próxima linha (' + (nextTimingIndex + 1) + '/' + adminLyricsTiming.lines.length + ')'}
            </button>
            <label class="admin-lyrics-timing-offset">
              <span>Ajuste fino (ms)</span>
              <input id="admin-lyrics-timing-offset" type="number" min="-30000" max="30000" step="1" value="${Number(adminLyricsTiming.offset_ms) || 0}">
            </label>
          </div>
          <ol class="admin-lyrics-timing-list">${timingLinesHtml}</ol>
          <div class="admin-lyrics-timing-footer">
            <button class="secondary-button" type="button" data-admin-action="cancel-lyrics-timing">Cancelar</button>
            <button class="button-primary" type="button" data-admin-action="save-lyrics-timing" ${nextTimingIndex >= 0 ? 'disabled' : ''}>Salvar sincronização como rascunho</button>
          </div>
        </section>`
      : '';

    const candidateCards = state.adminCandidates.map(song => {
      const artist = song.artist?.name || 'Artista';
      const isApproved = song.status === 'approved' && song.rights_approved;
      const isPublished = Boolean(song.audio_object_key);
      const isDiscovered = Boolean(song.source_video_id && song.source_url);
      const isStreamReady = isApproved && isDiscovered &&
        song.artist?.is_active === true &&
        song.artist?.audio_permission_status === 'written_confirmed';
      const sourceUrl = safeExternalUrl(song.source_url);

      return `<article class="admin-song-card">
        <div class="admin-card-title">
          <div>
            <strong>${html(song.title)}</strong>
            <small>${html(artist)} · ${song.release_date ? html(song.release_date) : 'data pendente'}</small>
          </div>
          <span class="pill ${isPublished || isApproved ? 'good' : 'muted'}">
            ${isPublished ? 'Áudio armazenado' : isStreamReady ? 'Aprovada · ponte local' : isApproved ? 'Aprovada · confira autorização' : isDiscovered ? 'Aguardando revisão' : 'Aguardando identificação'}
          </span>
        </div>

        ${sourceUrl
          ? `<a class="admin-source" href="${html(sourceUrl)}" target="_blank" rel="noopener noreferrer">Abrir referência oficial ↗</a>`
          : ''}

        <p class="admin-muted">
          ${song.view_count == null
            ? 'Visualizações não informadas'
            : `${Number(song.view_count).toLocaleString('pt-BR')} visualizações`}
          · ${html(song.artist?.audio_permission_status || 'permissão pendente')}
        </p>

        ${!isPublished && !isApproved && isDiscovered
          ? `<div class="admin-actions">
              <button class="button-primary" type="button" data-admin-action="approve-track" data-song-id="${html(song.id)}">Aprovar faixa</button>
              <button class="secondary-button" type="button" data-admin-action="reject-track" data-song-id="${html(song.id)}">Rejeitar</button>
            </div>`
          : ''}

        ${!isPublished && !isApproved && !isDiscovered
          ? '<p class="admin-muted">Este título inicial ainda não foi associado a uma referência oficial. A sincronização fará essa correspondência antes da revisão.</p>'
          : ''}

        ${isStreamReady && !isPublished
          ? '<p class="admin-muted">Faixa aprovada. O player pode usar a fonte automática disponível. Se preferir, você também pode enviar um MP3 manualmente abaixo.</p>'
          : ''}

        ${isApproved && !isPublished
          ? `<div class="admin-upload">
              <small class="admin-muted">
                Envio manual opcional: use um arquivo de áudio quando a automação não encontrar uma fonte reproduzível para esta música.
              </small>

              <label class="field-label">Arquivo de áudio (MP3 ou outro formato aceito)</label>
              <input class="text-field admin-file" type="file" accept="audio/*" data-audio-file="${html(song.id)}">

              <label class="field-label">Origem do arquivo</label>
              <input class="text-field" data-source-provider="${html(song.id)}" value="Arquivo fornecido pelo usuário">

              <label class="field-label">Referência do ativo (opcional)</label>
              <input class="text-field" data-source-reference="${html(song.id)}" placeholder="Referência interna do ativo">

              <button class="button-primary" type="button" data-admin-action="publish-audio" data-song-id="${html(song.id)}">Enviar áudio manualmente</button>

              <small class="admin-muted">Limite de 45 MB por arquivo. Formatos aceitos: MP3, MP4/AAC, OGG, WAV, FLAC e WebM.</small>
            </div>`
          : ''}
      </article>`;
    }).join('');

    const selectableArtistOptions = state.adminArtists
      .filter(artist => artist.is_active && artist.audio_permission_status === 'written_confirmed')
      .map(artist => '<option value="' + html(artist.id) + '">' + html(artist.name) + '</option>')
      .join('');

    return `<section class="admin-panel">
      <div class="admin-heading">
        <span class="eyebrow">ÁREA RESTRITA</span>
        <h2>Gestão do BREED MUSIC</h2>
        <p>Cadastre os artistas e adicione músicas colando somente o link. O Breed Music busca os dados e usa o player próprio.</p>
      </div>

      <div class="admin-section">
        <div class="section-heading">
          <div>
            <h3>Ativar reprodução neste computador</h3>
            <p>Execute o instalador uma vez no Windows. Ele prepara a ponte local e testa a música Itachi. Depois disso, mantenha o computador ligado e permita o acesso à rede local no Chrome na primeira reprodução.</p>
            <a class="admin-source" href="https://raw.githubusercontent.com/renatobraum777/breed-music-2.0/feat/self-service-catalog-piped-streaming/tools/audio-bridge/Instalar-BREED-Audio-Bridge.bat" target="_blank" rel="noopener noreferrer">Baixar instalador BREED Audio Bridge para Windows ↗</a>
          </div>
        </div>
      </div>

      <form id="admin-add-artist-form" class="admin-add-artist-form admin-onboarding-form">
        <div>
          <label class="field-label" for="new-artist-name">Adicionar artista</label>
          <input id="new-artist-name" class="text-field" maxlength="80" required placeholder="Nome do artista">
        </div>
        <div>
          <label class="field-label" for="new-artist-channel">Canal ou perfil oficial</label>
          <input id="new-artist-channel" class="text-field" required placeholder="Cole o link do canal ou @handle">
        </div>
        <label class="admin-check">
          <input id="new-artist-authorized" type="checkbox">
          Confirmo que tenho autorização escrita para incluir e reproduzir as músicas deste artista.
        </label>
        <label class="admin-check">
          <input id="new-artist-auto" type="checkbox">
          Aprovar automaticamente os próximos lançamentos musicais encontrados nesse canal.
        </label>
        <button class="button-primary" type="submit">Adicionar artista e sincronizar</button>
      </form>

      <form id="admin-add-song-form" class="admin-add-artist-form admin-onboarding-form">
        <div>
          <label class="field-label" for="admin-song-artist">Adicionar música para um artista</label>
          <select id="admin-song-artist" class="text-field" required>
            <option value="">Selecione um artista autorizado</option>
            ${selectableArtistOptions}
          </select>
        </div>
        <div>
          <label class="field-label" for="admin-song-url">Link da música no YouTube</label>
          <input id="admin-song-url" class="text-field" type="url" required placeholder="Cole o link da música aqui">
        </div>
        <label class="admin-check">
          <input id="admin-song-rights" type="checkbox">
          Confirmo que esta música está autorizada para inclusão e reprodução no BREED MUSIC.
        </label>
        <button class="button-primary" type="submit" ${selectableArtistOptions ? '' : 'disabled'}>Adicionar música ao catálogo</button>
        <small class="admin-muted">O site busca título, capa, duração e data automaticamente. Você só precisa colar o link.</small>
      </form>

      <div class="admin-toolbar">
        <button class="secondary-button" type="button" data-admin-action="refresh" ${state.adminLoading ? 'disabled' : ''}>Atualizar dados</button>
        <button class="button-primary" type="button" data-admin-action="sync" ${state.adminLoading ? 'disabled' : ''}>Sincronizar canais agora</button>
        <button class="text-link" type="button" data-admin-action="disconnect">Desconectar</button>
      </div>

      <div class="admin-section">
        <div class="section-heading">
          <div>
            <h3>Canais e autorizações</h3>
            <p>Informe o canal oficial de cada artista. A sincronização encontra os metadados dos lançamentos. Ative apenas artistas para os quais você confirmou a autorização. A sincronização automática encontra novos lançamentos.</p>
          </div>
          <span class="result-count">${state.adminArtists.length} artistas</span>
        </div>
        <div class="admin-artist-grid">
          ${artistCards || '<div class="empty-state">Nenhum artista cadastrado.</div>'}
        </div>
      </div>

      <div class="admin-section">
        <div class="section-heading">
          <div>
            <h3>Fila de publicação</h3>
            <p>Confira as músicas encontradas e veja quais já estão liberadas para o streaming.</p>
          </div>
          <span class="result-count">${state.adminCandidates.length} faixa(s)</span>
        </div>
        <div class="admin-song-list">
          ${candidateCards || '<div class="empty-state"><strong>Nenhum candidato pendente</strong>Cadastre e ative canais oficiais, depois execute a sincronização.</div>'}
        </div>
      </div>

      <div class="admin-section admin-lyrics-editor">
        <div class="section-heading">
          <div>
            <h3>Adicionar ou corrigir letra</h3>
            <p>Informe uma página do Letras.mus.br para o Worker extrair a letra automaticamente. Sem URL, você pode colar texto estático ou LRC. Todo conteúdo entra como rascunho e exige revisão.</p>
          </div>
        </div>
        <form id="admin-lyrics-form" class="admin-lyrics-form">
          <label class="field-label" for="admin-lyrics-song">Faixa publicada</label>
          <select id="admin-lyrics-song" class="text-field" required>
            <option value="">Selecione uma faixa do catálogo</option>
            ${lyricTrackOptions}
          </select>
          <label class="field-label" for="admin-lyrics-format">Formato da letra</label>
          <select id="admin-lyrics-format" class="text-field">
            <option value="lrc">LRC · linhas sincronizadas</option>
            <option value="plain">Texto estático</option>
          </select>
          <label class="field-label" for="admin-lyrics-offset">Ajuste de sincronização do LRC (ms)</label>
          <input id="admin-lyrics-offset" class="text-field" type="number" min="-30000" max="30000" step="1" value="0">
          <small class="admin-muted">Aplica-se somente a linhas com timestamps LRC. Texto extraído de uma página é estático até receber timestamps.</small>
          <label class="field-label" for="admin-lyrics-source-url">Página da letra em Letras.mus.br (opcional)</label>
          <input id="admin-lyrics-source-url" class="text-field" type="url" placeholder="https://www.letras.mus.br/...">
          <small class="admin-muted">Quando a URL estiver preenchida, o Worker fará a leitura automática e ignorará o campo manual abaixo.</small>
          <label class="field-label" for="admin-lyrics-source-name">Fonte / crédito da importação manual</label>
          <input id="admin-lyrics-source-name" class="text-field" type="text" maxlength="120" value="Edição manual BREED MUSIC" placeholder="Ex.: Letras.mus.br">
          <label class="field-label" for="admin-lyrics-content">Conteúdo da letra</label>
          <textarea id="admin-lyrics-content" class="text-field admin-lyrics-textarea" rows="10" placeholder="Use este campo somente quando não informar uma URL. Ex.: [00:12.50] Primeira linha"></textarea>
          <button class="button-primary" type="submit" ${lyricTrackOptions ? '' : 'disabled'}>Importar como rascunho</button>
        </form>
        <div class="admin-lyrics-drafts">
          <h4>Rascunhos aguardando revisão (${state.adminLyricsDrafts.length})</h4>
          ${lyricsDraftCards || '<p class="admin-muted">Nenhum rascunho aguardando revisão.</p>'}
        </div>
        ${timingPanel}
      </div>

      <p class="admin-footnote">
        O catálogo público recebe apenas áudio autorizado e publicado no Supabase Storage. A sincronização coleta metadados; o player reproduz os arquivos armazenados, sem vídeo incorporado.
      </p>
    </section>`;
  }

  function livePage() {
    const sites = state.liveSites;
    const active = sites.find(site => site.id === state.activeLiveSite) || sites[0];
    const tabs = sites.map(site => `
      <div class="live-tab ${site.id === active?.id ? 'is-active' : ''}">
        <button class="live-tab-select" data-live-select="${html(site.id)}" title="Abrir ${html(site.name)}">
          <span class="live-tab-mark">${html(site.name.slice(0,1).toUpperCase())}</span><span>${html(site.name)}</span>
        </button>
        <button class="live-tab-remove" data-live-remove="${html(site.id)}" aria-label="Remover ${html(site.name)}">×</button>
      </div>`).join('');
    const art = [
      ['character-gojo','SATORU GOJO','JUJUTSU KAISEN'],
      ['character-zoro','RORONOA ZORO','ONE PIECE'],
      ['character-denji','DENJI','CHAINSAW MAN'],
      ['character-aizen','SOSUKE AIZEN','BLEACH'],
      ['character-zaraki','KENPACHI','BLEACH']
    ].map(([cls,name,series]) => `<div class="live-character ${cls}"><span>${series}</span><strong>${name}</strong></div>`).join('');
    return `
      <section class="live-world">
        <div class="live-world-rail"><img src="assets/brand/breed-logo.webp" alt="BREED MUSIC"><span>BREED MUSIC</span><i>LIVE</i></div>
        <div class="live-world-main">
          <header class="live-world-header">
            <div><span class="live-world-kicker">ANIME MULTIVERSE · PERSONAL SPACE</span><h2>LIVE <em>UNIVERSE</em></h2><p>Seu portal para outros mundos.</p></div>
            <div class="live-world-stamp"><strong>BM</strong><span>UNIVERSE</span></div>
          </header>
          <div class="live-character-strip">${art}</div>
          <div class="live-browser">
            <div class="live-browser-top">
              <div class="live-browser-heading"><span class="live-status-dot"></span><strong>DIMENSION GATE</strong><small>YOUR DESTINATIONS</small></div>
              <button class="live-add-button" type="button" data-live-add>＋ ADICIONAR SITE</button>
            </div>
            <div class="live-tabs" role="tablist" aria-label="Sites salvos">${tabs}<button class="live-new-tab" type="button" data-live-add aria-label="Adicionar nova aba">＋</button></div>
            ${active ? `
              <div class="live-address-row"><span class="live-lock">⌑</span><span class="live-address">${html(active.url)}</span><a class="live-open-external" href="${html(active.url)}" target="_blank" rel="noopener noreferrer">ABRIR FORA ↗</a></div>
              <div class="live-frame-wrap"><iframe class="live-frame" src="${html(active.url)}" title="${html(active.name)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"></iframe>
                <div class="live-frame-note"><strong>PORTAL BLOQUEADO?</strong><span>Alguns sites não permitem incorporação.</span><a href="${html(active.url)}" target="_blank" rel="noopener noreferrer">ABRIR EM NOVA ABA ↗</a></div>
              </div>` : `
              <div class="live-empty"><span class="live-empty-kanji">＋</span><strong>NENHUM PORTAL ADICIONADO</strong><p>Adicione seu primeiro site para abrir uma nova dimensão.</p><button class="live-add-button" data-live-add>＋ ADICIONAR PRIMEIRO SITE</button></div>`}
          </div>
          <footer class="live-world-footer"><span>BREED MUSIC · LIVE</span><span>KEEP YOUR SOUND ALIVE</span></footer>
        </div>
        <dialog class="live-add-dialog" id="live-add-dialog"><form id="live-add-form">
          <div class="live-dialog-top"><span class="live-kicker">NEW DIMENSION</span><button type="button" data-live-close aria-label="Fechar">×</button></div>
          <h3>Adicionar um portal</h3><p>Escolha o nome e o endereço do site.</p>
          <label for="live-site-name">Nome do site</label><input id="live-site-name" maxlength="28" required placeholder="Ex.: YouTube, ChatGPT, Anime">
          <label for="live-site-url">Endereço do site</label><input id="live-site-url" type="url" required placeholder="https://exemplo.com">
          <div class="live-dialog-actions"><button type="button" class="live-cancel" data-live-close>Cancelar</button><button type="submit" class="live-add-button">SALVAR PORTAL</button></div>
        </form></dialog>
      </section>`;
  }
  function saveLiveSites() { writeStore(STORE.liveSites, state.liveSites); }

  async function adminRequest(path, options = {}) {
    const base = getApiBase();
    if (!base) throw new Error('API_BASE_URL não está configurada.');

    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${state.adminToken}`);

    if (
      options.body &&
      !(options.body instanceof FormData) &&
      !headers.has('Content-Type')
    ) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(`${base}${path}`, {
      ...options,
      headers
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(payload.error || `Falha na API (${response.status}).`);
      error.status = response.status;
      throw error;
    }

    return payload;
  }

  async function importAdminLyrics(event) {
    event.preventDefault();
    const songId = $('#admin-lyrics-song')?.value || '';
    const format = $('#admin-lyrics-format')?.value || 'lrc';
    const content = $('#admin-lyrics-content')?.value.trim() || '';
    const sourceUrl = $('#admin-lyrics-source-url')?.value.trim() || '';
    const manualSourceName = $('#admin-lyrics-source-name')?.value.trim() || 'Edição manual BREED MUSIC';
    const offsetMs = Number($('#admin-lyrics-offset')?.value || 0);
    const song = state.catalog.find(item => String(item.id) === songId);

    if (!song) {
      toast('Selecione uma faixa publicada do catálogo.');
      return;
    }

    try {
      if (sourceUrl) {
        let parsedSource;
        try {
          parsedSource = new URL(sourceUrl);
        } catch {
          toast('Informe uma URL válida do Letras.mus.br.');
          return;
        }
        if (parsedSource.protocol !== 'https:' ||
            !['letras.mus.br', 'www.letras.mus.br'].includes(parsedSource.hostname.toLowerCase())) {
          toast('A leitura automática aceita somente páginas HTTPS de letras.mus.br.');
          return;
        }

        const result = await adminRequest('/api/admin/lyrics/source-read', {
          method: 'POST',
          body: JSON.stringify({ song_id: songId, source_url: parsedSource.toString() })
        });
        if (Number(result.imported) !== 1) {
          if (Number(result.skipped_protected) > 0) {
            throw new Error('Já existe uma letra verificada ou rejeitada para esta faixa. Ela foi preservada, sem sobrescrita.');
          }
          const detail = Array.isArray(result.errors) && result.errors.length
            ? result.errors.map(item => item.error).filter(Boolean).join(' ')
            : 'A página foi lida, mas nenhum rascunho novo foi criado.';
          throw new Error(detail);
        }
        toast('Página lida. A letra foi salva como rascunho; confira o texto e a faixa antes de liberar.');
        await loadAdminData();
        return;
      }

      if (!content) {
        toast('Informe a página do Letras.mus.br ou cole o conteúdo da letra.');
        return;
      }
      if (!Number.isInteger(offsetMs) || offsetMs < -30000 || offsetMs > 30000) {
        toast('O ajuste precisa ser um número inteiro entre -30000 e 30000 ms.');
        return;
      }
      if (format === 'lrc' && !/\[\d{1,2}:\d{2}(?:[.]\d{1,3})?\]/.test(content)) {
        toast('Esse conteúdo não parece estar em formato LRC com marcações de tempo.');
        return;
      }

      await adminRequest('/api/admin/lyrics/import', {
        method: 'POST',
        body: JSON.stringify({
          records: [{
            song_id: songId,
            source_name: manualSourceName,
            attribution: manualSourceName,
            offset_ms: offsetMs,
            language: 'pt',
            ...(format === 'lrc' ? { lyrics_lrc: content } : { lyrics_plain: content })
          }]
        })
      });
      toast('Letra salva como rascunho. Confira a prévia na fila de revisão.');
      await loadAdminData();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar a letra.');
    }
  }

  function stopAdminLyricsTimingAudio() {
    const timingAudio = $('#admin-lyrics-timing-audio');
    if (timingAudio) {
      timingAudio.pause();
      timingAudio.removeAttribute('src');
      timingAudio.load();
    }
  }

  function openAdminLyricsTiming(songId) {
    const draft = state.adminLyricsDrafts.find(item => String(item.song_id) === String(songId));
    const song = state.catalog.find(item => String(item.id) === String(songId));
    if (!draft || !song || !hasPlayableAudio(song)) {
      toast('Esta faixa ainda não tem áudio reproduzível para sincronizar.');
      return;
    }
    const synced = Array.isArray(draft.synced_lines) ? draft.synced_lines : [];
    const lines = synced.length
      ? synced.map(item => ({ t: item.t != null && Number.isSafeInteger(Number(item.t)) ? Number(item.t) : null, line: String(item.line || '') }))
      : String(draft.lyrics_plain || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => ({ t: null, line }));
    if (!lines.length || lines.some(line => !line.line)) {
      toast('Este rascunho não contém linhas de texto para sincronizar.');
      return;
    }
    stopAdminLyricsTimingAudio();
    audio.pause();
    adminLyricsTiming = {
      song_id: String(songId),
      lyrics_plain: draft.lyrics_plain || null,
      source_name: draft.source_name || 'Edição manual BREED MUSIC',
      source_url: draft.source_url || null,
      source_record_id: draft.source_record_id || null,
      attribution: draft.attribution || draft.source_name || 'Edição manual BREED MUSIC',
      language: draft.language || 'pt',
      offset_ms: Number.isInteger(Number(draft.offset_ms)) ? Number(draft.offset_ms) : 0,
      lines
    };
    render();
  }

  function markAdminLyricsLine(index) {
    if (!adminLyricsTiming || !Number.isInteger(index) ||
        index < 0 || index >= adminLyricsTiming.lines.length) return;
    const timingAudio = $('#admin-lyrics-timing-audio');
    if (!timingAudio || timingAudio.readyState < 1 || !Number.isFinite(timingAudio.currentTime)) {
      toast('Aguarde o áudio carregar antes de marcar uma linha.');
      return;
    }
    const line = adminLyricsTiming.lines[index];
    line.t = Math.max(0, Math.round(timingAudio.currentTime * 1000));
    const timeLabel = appView.querySelector('[data-admin-time-label="' + index + '"]');
    if (timeLabel) {
      const minutes = Math.floor(line.t / 60000);
      const seconds = Math.floor((line.t % 60000) / 1000);
      const millis = line.t % 1000;
      timeLabel.textContent = String(minutes).padStart(2, '0') + ':' +
        String(seconds).padStart(2, '0') + '.' + String(millis).padStart(3, '0');
    }
    const row = appView.querySelector('[data-admin-lyric-row="' + index + '"]');
    if (row) {
      row.classList.add('is-marked');
      const button = row.querySelector('[data-admin-action="mark-lyrics-line"]');
      if (button) button.textContent = 'Marcar novamente';
    }
    const nextIndex = adminLyricsTiming.lines.findIndex(item => item.t == null);
    const nextButton = $('#admin-lyrics-mark-next');
    if (nextButton) {
      nextButton.disabled = nextIndex < 0;
      nextButton.textContent = nextIndex < 0
        ? 'Todas as linhas marcadas'
        : 'Marcar próxima linha (' + (nextIndex + 1) + '/' + adminLyricsTiming.lines.length + ')';
    }
    const saveButton = appView.querySelector('[data-admin-action="save-lyrics-timing"]');
    if (saveButton) saveButton.disabled = nextIndex >= 0;
  }

  async function saveAdminLyricsTiming() {
    if (!adminLyricsTiming) return;
    const offsetMs = Number($('#admin-lyrics-timing-offset')?.value || 0);
    if (!Number.isInteger(offsetMs) || offsetMs < -30000 || offsetMs > 30000) {
      toast('O ajuste fino precisa ser um inteiro entre -30000 e 30000 ms.');
      return;
    }
    const lines = adminLyricsTiming.lines;
    if (!lines.length || lines.some(line => !Number.isSafeInteger(line.t) || line.t < 0)) {
      toast('Marque todas as linhas antes de salvar a sincronização.');
      return;
    }
    for (let index = 1; index < lines.length; index++) {
      if (lines[index].t < lines[index - 1].t) {
        toast('Os tempos precisam seguir a ordem das linhas. Corrija as marcações fora de ordem.');
        return;
      }
    }
    const timingAudio = $('#admin-lyrics-timing-audio');
    if (timingAudio && Number.isFinite(timingAudio.duration) &&
        lines.some(line => line.t > Math.ceil(timingAudio.duration * 1000))) {
      toast('Uma das marcações ultrapassa a duração do áudio.');
      return;
    }
    try {
      const result = await adminRequest('/api/admin/lyrics/import', {
        method: 'POST',
        body: JSON.stringify({
          records: [{
            song_id: adminLyricsTiming.song_id,
            lyrics_plain: adminLyricsTiming.lyrics_plain,
            synced_lines: lines.map(line => ({ t: line.t, line: line.line })),
            offset_ms: offsetMs,
            source_name: adminLyricsTiming.source_name,
            source_url: adminLyricsTiming.source_url,
            source_record_id: adminLyricsTiming.source_record_id,
            attribution: adminLyricsTiming.attribution,
            language: adminLyricsTiming.language
          }]
        })
      });
      if (Number(result.imported) !== 1) {
        throw new Error(Number(result.skipped_protected) > 0
          ? 'Este rascunho já foi verificado ou rejeitado e não pode ser sobrescrito.'
          : 'A sincronização não foi salva. Confira a faixa e tente novamente.');
      }
      stopAdminLyricsTimingAudio();
      adminLyricsTiming = null;
      toast('Sincronização salva como rascunho. Confira as linhas antes de liberar.');
      await loadAdminData();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar a sincronização.');
    }
  }

  async function verifyAdminLyrics(songId) {
    if (!songId || !window.confirm('Você conferiu a faixa e o texto? Linhas com timestamps acompanham o áudio; texto sem timestamps será exibido como letra estática. A letra ficará visível no player após a confirmação.')) return;
    try {
      await adminRequest('/api/admin/lyrics/review', {
        method: 'POST',
        body: JSON.stringify({ song_id: songId, review_status: 'verified' })
      });
      clearLyricsLocalCache(songId);
      toast('Letra revisada e liberada para o player.');
      await loadAdminData();
    } catch (error) {
      toast(error.message || 'Não foi possível liberar a letra.');
    }
  }

  async function createArtist(event) {
    event.preventDefault();

    const name = $('#new-artist-name')?.value.trim();
    const channelInput = $('#new-artist-channel')?.value.trim() || '';
    const authorized = Boolean($('#new-artist-authorized')?.checked);
    const autoPublish = Boolean($('#new-artist-auto')?.checked);

    if (!name || !channelInput) {
      toast('Informe o nome e o link do canal oficial.');
      return;
    }
    if (!authorized) {
      toast('Marque a confirmação de autorização para ativar o artista.');
      return;
    }

    try {
      const created = await adminRequest('/api/admin/artists', {
        method: 'POST',
        body: JSON.stringify({
          name: canonicalArtistName(name),
          channel_input: channelInput,
          activate: true,
          auto_publish: autoPublish,
          rights_confirmation: 'confirmed'
        })
      });

      let synced = 0;
      if (created.artist?.id) {
        const syncResult = await adminRequest('/api/admin/artist/sync', {
          method: 'POST',
          body: JSON.stringify({ artist_id: created.artist.id })
        });
        synced = Number(syncResult.candidates) || 0;
      }

      toast('Artista adicionado. ' + synced + ' faixa(s) identificada(s) na primeira sincronização.');
      event.target.reset();
      await Promise.all([loadAdminData(), loadRemoteCatalog()]);
    } catch (error) {
      toast(error.message || 'Não foi possível cadastrar o artista.');
      await loadAdminData();
    }
  }

  async function addManualSong(event) {
    event.preventDefault();

    const artistId = $('#admin-song-artist')?.value || '';
    const videoUrl = $('#admin-song-url')?.value.trim() || '';
    const rightsConfirmed = Boolean($('#admin-song-rights')?.checked);

    if (!artistId || !videoUrl) {
      toast('Selecione o artista e cole o link da música.');
      return;
    }
    if (!rightsConfirmed) {
      toast('Confirme a autorização desta música.');
      return;
    }

    try {
      const result = await adminRequest('/api/admin/songs', {
        method: 'POST',
        body: JSON.stringify({
          artist_id: artistId,
          video_url: videoUrl,
          rights_confirmation: 'confirmed'
        })
      });

      toast('"' + (result.song?.title || 'Música') + '" adicionada ao catálogo.');
      event.target.reset();
      await Promise.all([loadAdminData(), loadRemoteCatalog()]);
    } catch (error) {
      toast(error.message || 'Não foi possível adicionar a música.');
    }
  }

  async function loadAdminData() {
    state.adminLoading = true;

    try {
      const results = await Promise.allSettled([
        adminRequest('/api/admin/artists'),
        adminRequest('/api/admin/candidates'),
        adminRequest('/api/admin/lyrics/drafts')
      ]);
      const [artistsResult, candidatesResult, lyricsResult] = results;
      const failures = results
        .map((result, index) => result.status === 'rejected'
          ? { area: ['artistas', 'músicas pendentes', 'rascunhos de letras'][index], error: result.reason }
          : null)
        .filter(Boolean);

      if (artistsResult.status === 'fulfilled') {
        state.adminArtists = Array.isArray(artistsResult.value) ? artistsResult.value : [];
      }
      if (candidatesResult.status === 'fulfilled') {
        state.adminCandidates = Array.isArray(candidatesResult.value) ? candidatesResult.value : [];
      }
      if (lyricsResult.status === 'fulfilled') {
        state.adminLyricsDrafts = Array.isArray(lyricsResult.value) ? lyricsResult.value : [];
      }

      const unauthorized = failures.some(item =>
        item.error?.status === 401 || /não autorizado/i.test(item.error?.message || '')
      );
      if (unauthorized) {
        state.adminToken = '';
        state.adminArtists = [];
        state.adminCandidates = [];
        state.adminLyricsDrafts = [];
        toast('Sessão administrativa expirada. Conecte-se novamente.');
      } else if (failures.length) {
        toast('Gestão carregada parcialmente. Falha em: ' +
          failures.map(item => item.area).join(', ') + '. Os outros dados continuam disponíveis.');
      }
    } catch (error) {
      toast(error.message || 'Não foi possível carregar a gestão.');
    } finally {
      state.adminLoading = false;
      if (state.page === 'admin') render();
    }
  }

  async function connectAdmin(event) {
    event.preventDefault();

    const token = $('#admin-token')?.value.trim();
    if (!token) return;

    state.adminToken = token;
    await loadAdminData();
  }

  async function saveArtistConfig(button) {
    const cardElement = button.closest('[data-admin-artist-card]');
    const channelInput = cardElement?.querySelector('[data-channel-input]')?.value.trim() || '';
    const isActive = Boolean(cardElement?.querySelector('[data-artist-active]')?.checked);
    const autoPublish = Boolean(cardElement?.querySelector('[data-artist-auto]')?.checked);

    try {
      await adminRequest('/api/admin/artist', {
        method: 'POST',
        body: JSON.stringify({
          artist_id: button.dataset.artistId,
          channel_input: channelInput,
          is_active: isActive,
          auto_publish: autoPublish,
          rights_confirmation: isActive ? 'confirmed' : 'not_confirmed'
        })
      });

      toast(isActive
        ? 'Canal ativado e autorização escrita confirmada.'
        : 'Canal desativado. A autorização voltou ao estado pendente.');
      await loadAdminData();
    } catch (error) {
      toast(error.message);
    }
  }

  async function reviewTrack(songId, decision) {
    try {
      await adminRequest('/api/admin/review', {
        method: 'POST',
        body: JSON.stringify({
          song_id: songId,
          decision,
          rights_approved: decision === 'approve'
        })
      });

      toast(decision === 'approve'
        ? 'Faixa aprovada. O player tentará usar a ponte de áudio local.'
        : 'Faixa rejeitada.');

      await loadAdminData();
    } catch (error) {
      toast(error.message);
    }
  }

  async function publishAudio(songId) {
    const fileInput = appView.querySelector(
      `[data-audio-file="${CSS.escape(songId)}"]`
    );

    const file = fileInput?.files?.[0];

    if (!file) {
      toast('Selecione o arquivo de áudio primeiro.');
      return;
    }

    if (!ALLOWED_AUDIO_TYPES.has(file.type)) {
      toast('Formato não aceito. Use MP3, MP4/AAC, OGG, WAV, FLAC ou WebM.');
      return;
    }

    if (file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
      toast('O arquivo precisa ter conteúdo e respeitar o limite de 45 MB.');
      return;
    }

    const form = new FormData();

    form.append('song_id', songId);
    form.append('file', file);
    form.append('rights_confirmation', 'confirmed');

    form.append(
      'source_provider',
      appView.querySelector(`[data-source-provider="${CSS.escape(songId)}"]`)?.value.trim() ||
      'Entrega autorizada do artista/detentor'
    );

    form.append(
      'source_reference',
      appView.querySelector(`[data-source-reference="${CSS.escape(songId)}"]`)?.value.trim() || ''
    );

    try {
      await adminRequest('/api/admin/ingest', {
        method: 'POST',
        body: form
      });

      toast('Áudio enviado ao Supabase Storage e publicado no catálogo.');
      await Promise.all([
        loadAdminData(),
        loadRemoteCatalog()
      ]);
    } catch (error) {
      toast(error.message);
    }
  }

  function render() {
    if (state.page !== 'admin' && adminLyricsTiming) {
      stopAdminLyricsTimingAudio();
      adminLyricsTiming = null;
    }
    $$('.nav-link').forEach(button => {
      button.classList.toggle('is-active', button.dataset.page === state.page);
    });

    const headings = {
      home: 'Seu universo. Sua trilha sonora.',
      catalog: 'Encontre sua próxima faixa.',
      artists: 'Conheça quem faz o som.',
      playlists: 'Suas músicas, suas coleções.',
      favorites: 'As faixas que você curte.',
      history: 'Continue de onde parou.',
      admin: 'Gestão do catálogo e dos áudios.',
      live: 'Seu navegador pessoal de anime.'
    };

    const heading = $('#page-heading');

    if (heading) {
      heading.textContent =
        state.page === 'artist'
          ? state.artist
          : state.page === 'playlist'
            ? (state.playlists.find(p => p.id === state.playlist)?.name || 'Playlist')
            : (headings[state.page] || 'BREED MUSIC');
    }

    if (state.page === 'home') appView.innerHTML = homePage();
    else if (state.page === 'catalog') appView.innerHTML = catalogPage();
    else if (state.page === 'artists') appView.innerHTML = artistsPage();
    else if (state.page === 'artist') appView.innerHTML = artistPage(state.artist);
    else if (state.page === 'favorites') appView.innerHTML = favoritesPage();
    else if (state.page === 'history') appView.innerHTML = historyPage();
    else if (state.page === 'playlists') appView.innerHTML = playlistsPage();
    else if (state.page === 'playlist') appView.innerHTML = playlistPage(state.playlist);
    else if (state.page === 'admin') appView.innerHTML = adminPage();
    else if (state.page === 'live') appView.innerHTML = livePage();
    else appView.innerHTML = homePage();

    renderSidebarPlaylists();
    updatePlayer();
  }

  function renderSidebarPlaylists() {
    const sidebar = $('#sidebar-playlists');
    if (!sidebar) return;

    sidebar.innerHTML = state.playlists.slice(0, 5).map(p =>
      `<button class="sidebar-playlist" data-action="open-playlist" data-id="${html(p.id)}">
        <span class="playlist-dot">♫</span>
        <span>${html(p.name)}</span>
      </button>`
    ).join('');
  }


  const LYRICS_INITIAL_MESSAGE = 'Selecione uma faixa para visualizar a letra.';
  let lyricsAbortController = null;
  let lyricsAnimationFrame = 0;
  let lyricsState = {
    songId: null, status: 'idle', lines: [], activeIndex: -1,
    plainLyrics: '', offsetMs: 0, autoScrollPaused: false
  };
  const LYRICS_LOCAL_CACHE_PREFIX = 'breed:lyrics:v2:';
  const LYRICS_LOCAL_CACHE_TTL = 60 * 60 * 1000;

  function readLyricsLocalCache(songId) {
    try {
      // Descarta o cache anterior à adoção de ETag e versionamento.
      localStorage.removeItem('breed:lyrics:v1:' + songId);
      const raw = localStorage.getItem(LYRICS_LOCAL_CACHE_PREFIX + songId);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (!entry || !entry.savedAt || Date.now() - entry.savedAt > LYRICS_LOCAL_CACHE_TTL) {
        localStorage.removeItem(LYRICS_LOCAL_CACHE_PREFIX + songId);
        return null;
      }
      return entry.payload ? entry : null;
    } catch {
      return null;
    }
  }

  function writeLyricsLocalCache(songId, payload, etag) {
    try {
      localStorage.setItem(LYRICS_LOCAL_CACHE_PREFIX + songId, JSON.stringify({
        savedAt: Date.now(),
        etag: etag || payload.version_hash || null,
        payload
      }));
    } catch (_) {}
  }

  function clearLyricsLocalCache(songId) {
    try {
      localStorage.removeItem(LYRICS_LOCAL_CACHE_PREFIX + songId);
      localStorage.removeItem('breed:lyrics:v1:' + songId);
    } catch (_) {}
  }

  function normalizeSyncedLines(value, offsetMs = 0) {
    if (!Array.isArray(value)) return [];
    const offset = Number.isInteger(Number(offsetMs)) ? Number(offsetMs) : 0;
    return value
      .filter(item => item && Number.isFinite(Number(item.t)) && typeof item.line === 'string')
      .map(item => ({
        time: Math.max(0, (Number(item.t) + offset) / 1000),
        text: item.line
      }))
      .sort((a, b) => a.time - b.time);
  }

  function showLyricsMessage(message, status) {
    lyricsState.status = status || 'idle';
    lyricsState.lines = [];
    lyricsState.plainLyrics = '';
    lyricsState.activeIndex = -1;
    const statusNode = $('#lyrics-status');
    const linesNode = $('#lyrics-lines');
    if (statusNode) {
      statusNode.textContent = message;
      statusNode.dataset.state = lyricsState.status;
    }
    if (linesNode) linesNode.replaceChildren();
    const resumeButton = $('#lyrics-resume-scroll');
    if (resumeButton) resumeButton.hidden = true;
    const source = $('#lyrics-source');
    if (source) {
      source.hidden = true;
      source.removeAttribute('href');
    }
  }

  function renderLyricsPayload(payload, songId) {
    if (lyricsState.songId !== songId) return;
    const statusNode = $('#lyrics-status');
    const linesNode = $('#lyrics-lines');
    const source = $('#lyrics-source');
    if (!statusNode || !linesNode) return;

    statusNode.dataset.state = 'loading';
    const sourceName = String(payload.source_name || payload.attribution || 'Letras.mus.br');
    const sourceUrl = safeExternalUrl(payload.source_url);
    if (source) {
      source.textContent = 'Fonte: ' + sourceName;
      source.hidden = false;
      if (sourceUrl) source.href = sourceUrl;
      else source.removeAttribute('href');
    }

    linesNode.replaceChildren();
    if (payload.fetch_status === 'instrumental') {
      statusNode.textContent = 'Esta faixa foi identificada como instrumental.';
      lyricsState.status = 'instrumental';
      statusNode.dataset.state = 'instrumental';
      return;
    }
    if (payload.status === 'not_available' || payload.fetch_status !== 'found') {
      statusNode.textContent = 'A letra desta faixa ainda não foi revisada ou disponibilizada.';
      lyricsState.status = 'not_available';
      statusNode.dataset.state = 'unavailable';
      return;
    }

    lyricsState.offsetMs = Number.isInteger(Number(payload.offset_ms)) ? Number(payload.offset_ms) : 0;
    const synced = normalizeSyncedLines(payload.synced_lines, lyricsState.offsetMs);
    const plain = String(payload.lyrics_plain || '').trim();
    if (!synced.length && !plain) {
      statusNode.textContent = 'A letra ainda não está disponível.';
      lyricsState.status = 'not_available';
      statusNode.dataset.state = 'unavailable';
      return;
    }

    lyricsState.status = 'found';
    lyricsState.lines = synced;
    lyricsState.plainLyrics = plain;
    lyricsState.activeIndex = -1;
    statusNode.textContent = synced.length
      ? 'LETRA SINCRONIZADA · ACOMPANHANDO A MÚSICA'
      : 'LETRA · SEM SINCRONIZAÇÃO';
    statusNode.dataset.state = synced.length ? 'synced' : 'plain';

    const textLines = synced.length ? synced.map(line => line.text) : plain.split(/\r?\n/);
    textLines.forEach((text, index) => {
      const node = document.createElement(synced.length ? 'button' : 'p');
      node.className = synced.length ? 'lyric-line' : 'lyric-line lyric-line-static';
      node.dataset.lyricIndex = String(index);
      if (synced.length) {
        node.type = 'button';
        node.dataset.seekTime = String(synced[index].time);
        node.setAttribute('aria-label', 'Ir para ' + text);
      }
      node.textContent = text || '\u00a0';
      linesNode.appendChild(node);
    });
    if (synced.length) {
      updateActiveLyric(true);
      startLyricsAnimation();
    }
  }

  async function loadTrackLyrics(song) {
    if (lyricsAbortController) lyricsAbortController.abort();
    lyricsAbortController = null;
    lyricsState = {
      songId: song ? song.id : null, status: 'loading', lines: [],
      activeIndex: -1, plainLyrics: '', offsetMs: 0, autoScrollPaused: false
    };
    const resumeButton = $('#lyrics-resume-scroll');
    if (resumeButton) resumeButton.hidden = true;

    if (!song) {
      showLyricsMessage(LYRICS_INITIAL_MESSAGE);
      return;
    }

    const cached = readLyricsLocalCache(song.id);
    if (cached) {
      renderLyricsPayload(cached.payload, song.id);
      const statusNode = $('#lyrics-status');
      if (statusNode) statusNode.textContent = 'Letra salva localmente · verificando atualizações...';
    }

    const statusNode = $('#lyrics-status');
    const linesNode = $('#lyrics-lines');
    if (statusNode) {
      statusNode.textContent = cached
        ? 'Letra salva localmente · verificando atualizações...'
        : 'Carregando letra salva no catálogo...';
      statusNode.dataset.state = 'loading';
    }
    if (!cached && linesNode) linesNode.replaceChildren();

    const base = getApiBase();
    if (!base) {
      if (cached) {
        if (statusNode) {
          statusNode.textContent = 'Sem conexão com a API. Exibindo a última versão salva neste navegador.';
          statusNode.dataset.state = 'stale';
        }
      } else {
        showLyricsMessage('A API do BREED MUSIC não está configurada neste ambiente.', 'error');
      }
      return;
    }

    const controller = new AbortController();
    lyricsAbortController = controller;
    try {
      const requestHeaders = { accept: 'application/json' };
      if (cached?.etag) requestHeaders['if-none-match'] = cached.etag;
      const response = await fetch(base + '/api/lyrics/' + encodeURIComponent(song.id), {
        headers: requestHeaders,
        cache: 'no-store',
        signal: controller.signal
      });
      if (controller.signal.aborted || lyricsState.songId !== song.id) return;
      if (response.status === 304 && cached) {
        renderLyricsPayload(cached.payload, song.id);
        return;
      }
      if ([403, 404, 410].includes(response.status)) {
        clearLyricsLocalCache(song.id);
        showLyricsMessage('Esta faixa não está disponível para exibir letras.', 'not_available');
        return;
      }
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'API ' + response.status);
      if (payload && payload.status !== 'not_available' &&
          ['found', 'instrumental'].includes(payload.fetch_status) &&
          payload.review_status === 'verified') {
        writeLyricsLocalCache(song.id, payload, response.headers.get('etag'));
      } else {
        clearLyricsLocalCache(song.id);
      }
      renderLyricsPayload(payload || {}, song.id);
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      console.warn('Falha ao carregar letras do BREED MUSIC:', error);
      if (cached && lyricsState.status === 'found') {
        const statusNode = $('#lyrics-status');
        if (statusNode) {
          statusNode.textContent = 'Sem conexão para atualizar. Exibindo a última versão salva neste navegador.';
          statusNode.dataset.state = 'stale';
        }
      } else {
        showLyricsMessage('Não foi possível carregar a letra agora. A reprodução continua normalmente.', 'error');
      }
    }
  }

  function pauseLyricsAutoScroll() {
    if (lyricsState.status !== 'found' || !lyricsState.lines.length) return;
    lyricsState.autoScrollPaused = true;
    const button = $('#lyrics-resume-scroll');
    if (button) button.hidden = false;
  }

  function resumeLyricsAutoScroll(scrollNow = true) {
    lyricsState.autoScrollPaused = false;
    const button = $('#lyrics-resume-scroll');
    if (button) button.hidden = true;
    if (scrollNow) updateActiveLyric(true);
  }

  function stopLyricsAnimation() {
    if (lyricsAnimationFrame) cancelAnimationFrame(lyricsAnimationFrame);
    lyricsAnimationFrame = 0;
  }

  function startLyricsAnimation() {
    stopLyricsAnimation();
    if (audio.paused || lyricsState.status !== 'found') return;
    const tick = () => {
      if (audio.paused || lyricsState.status !== 'found' || $('#expanded-player')?.hidden) {
        lyricsAnimationFrame = 0;
        return;
      }
      updateActiveLyric(false);
      lyricsAnimationFrame = requestAnimationFrame(tick);
    };
    lyricsAnimationFrame = requestAnimationFrame(tick);
  }

  function updateActiveLyric(forceScroll) {
    if (lyricsState.status !== 'found' || !lyricsState.lines.length) return;
    const time = Number(audio.currentTime) || 0;
    const targetTime = time + 0.04;
    let low = 0;
    let high = lyricsState.lines.length - 1;
    let active = -1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (lyricsState.lines[middle].time <= targetTime) {
        active = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    if (active === lyricsState.activeIndex && !forceScroll) return;
    lyricsState.activeIndex = active;
    const box = $('#lyrics-lines');
    if (!box) return;
    box.querySelectorAll('.lyric-line').forEach((node, index) => {
      const current = index === active;
      node.classList.toggle('is-active', current);
      if (current) node.setAttribute('aria-current', 'true');
      else node.removeAttribute('aria-current');
    });
    if (active >= 0 && !lyricsState.autoScrollPaused) {
      const currentLine = box.querySelector('[data-lyric-index="' + active + '"]');
      if (currentLine && !$('#expanded-player')?.hidden) {
        const top = currentLine.offsetTop - box.offsetTop - box.clientHeight * 0.38;
        box.scrollTo({ top: Math.max(0, top), behavior: forceScroll ? 'auto' : 'smooth' });
      }
    }
  }

  function updateMediaSessionMetadata() {
    if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
    try {
      const current = state.current;
      if (!current || typeof MediaMetadata === 'undefined') {
        navigator.mediaSession.metadata = null;
        return;
      }
      const coverUrl = safeExternalUrl(getCoverImage(current));
      // Metadados simples conforme o planejamento: título, artista e capa.
      // O álbum é omitido intencionalmente.
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        artwork: coverUrl ? [{ src: coverUrl, sizes: '512x512' }] : []
      });
      navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
    } catch (error) {
      console.warn('Media Session metadata indisponível:', error);
    }
  }

  function updateMediaSessionPlaybackState() {
    const session = typeof navigator !== 'undefined' ? navigator.mediaSession : null;
    if (!session) return;
    // Não publicamos posição/linha do tempo: o planejamento aprovado não inclui busca.
    try {
      session.playbackState = audio.paused ? 'paused' : 'playing';
    } catch (_) {}
  }

  function setupMediaSession() {
    const session = typeof navigator !== 'undefined' ? navigator.mediaSession : null;
    if (!session || typeof session.setActionHandler !== 'function') return;

    // A sessão representa exclusivamente o elemento de áudio do player principal.
    // Remove ações de busca caso algum ambiente tenha handlers anteriores registrados.
    ['seekto', 'seekbackward', 'seekforward'].forEach(action => {
      try { session.setActionHandler(action, null); } catch (_) {}
    });

    const handlers = {
      play: () => audio.play().catch(() => toast('Não foi possível retomar a reprodução.')),
      pause: () => audio.pause(),
      previoustrack: () => navigateTrack(-1),
      nexttrack: () => navigateTrack(1)
    };

    Object.entries(handlers).forEach(([action, handler]) => {
      try { session.setActionHandler(action, handler); } catch (_) {
        // Ação indisponível neste navegador: o player interno continua funcionando.
      }
    });
  }

  function updatePlayer() {
    const current = state.current;

    const title = $('#player-title');
    const artist = $('#player-artist');
    const art = $('#player-art');
    const favorite = $('#player-favorite');
    const audioState = $('#audio-state');
    const expandedTitle = $('#expanded-player-title');
    const expandedArtist = $('#expanded-player-artist');
    const expandedCover = $('#expanded-cover');
    const expandedFavorite = $('.expanded-favorite');
    const expandedAudioState = $('#expanded-audio-state');
    const toggle = $('[data-action="toggle-play"]');
    const shuffle = $('[data-action="shuffle"]');
    const repeat = $('[data-action="repeat"]');

    if (title) title.textContent = current?.title || 'Escolha uma música';
    if (artist) artist.textContent = current?.artist || 'BREED MUSIC';
    if (art) {
      const image = current ? getCoverImage(current) : '';
      art.innerHTML = image
        ? `<img src="${html(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : (current ? html(coverMeta(current).symbol) : '♫');
    }

    if (favorite) {
      favorite.textContent = current && state.favorites.includes(current.id) ? '♥' : '♡';
      favorite.classList.toggle(
        'is-liked',
        Boolean(current && state.favorites.includes(current.id))
      );
    }

    if (audioState) {
      audioState.textContent = hasPlayableAudio(current)
        ? (audio.paused ? 'Áudio pronto' : 'Tocando agora')
        : current
          ? 'Aguardando publicação do áudio'
          : 'Catálogo em preparação';
    }

    if (expandedTitle) expandedTitle.textContent = current?.title || 'Escolha uma música';
    if (expandedArtist) expandedArtist.textContent = current?.artist || 'BREED MUSIC';
    if (expandedCover) {
      expandedCover.innerHTML = current
        ? cover(current)
        : '<div class="expanded-cover-empty">♫</div>';
    }
    if (expandedFavorite) {
      expandedFavorite.textContent = current && state.favorites.includes(current.id) ? '♥' : '♡';
      expandedFavorite.classList.toggle('is-liked', Boolean(current && state.favorites.includes(current.id)));
    }
    if (expandedAudioState) {
      expandedAudioState.textContent = hasPlayableAudio(current)
        ? (audio.paused ? 'Áudio pronto' : 'Tocando agora')
        : current
          ? 'Áudio ainda não publicado'
          : 'Escolha uma faixa do catálogo';
    }

    document.querySelectorAll('[data-action="toggle-play"]').forEach(button => {
      button.textContent = audio.paused ? '▶' : 'Ⅱ';
    });
    document.querySelectorAll('[data-action="shuffle"]').forEach(button => {
      button.classList.toggle('is-on', state.shuffle);
    });
    document.querySelectorAll('[data-action="repeat"]').forEach(button => {
      button.classList.toggle('is-on', state.repeat);
    });

    const expandedVolume = $('#expanded-volume');
    if (expandedVolume) expandedVolume.value = String(audio.volume);
    updateMediaSessionMetadata();
  }

  function go(page) {
    if (page !== 'admin' && window.location.hash.toLowerCase() === '#gestao') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    state.page = page;
    state.artist = null;
    state.playlist = null;

    render();

    appView.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openAdminFromHash() {
    if (window.location.hash.toLowerCase() === '#gestao' && state.page !== 'admin') {
      go('admin');
    }
  }

  function toggleFavorite(id) {
    state.favorites = state.favorites.includes(id)
      ? state.favorites.filter(x => x !== id)
      : [...state.favorites, id];

    writeStore(STORE.favorites, state.favorites);
    render();
  }

  function addToPlaylist(id) {
    const song = state.catalog.find(s => s.id === id);
    if (!song) return;

    if (!state.playlists.length) {
      toast('Crie uma playlist primeiro.');
      return;
    }

    const description = $('#playlist-add-track');
    const choices = $('#playlist-choice-list');
    const dialog = $('#playlist-add-dialog');

    if (!description || !choices || !dialog || typeof dialog.showModal !== 'function') {
      toast('Não foi possível abrir as opções de playlist.');
      return;
    }

    description.textContent = `Adicionar “${song.title}” a uma coleção.`;

    choices.innerHTML = state.playlists.map(p =>
      `<button class="playlist-choice" type="button" data-playlist-choice="${html(p.id)}">
        <span class="playlist-dot">♫</span>
        <span>${html(p.name)}</span>
      </button>`
    ).join('');

    dialog.dataset.trackId = id;
    dialog.showModal();
  }

  function openPlaylistDialog() {
    const name = $('#playlist-name');
    const dialog = $('#playlist-dialog');

    if (!name || !dialog || typeof dialog.showModal !== 'function') {
      toast('Não foi possível abrir a criação de playlist.');
      return;
    }

    name.value = '';
    dialog.showModal();
    name.focus();
  }

  function savePlaylist(event) {
    event.preventDefault();
    const dialog = $('#playlist-dialog');
    if (event.submitter?.value === 'cancel') {
      dialog?.close();
      return;
    }

    const name = $('#playlist-name')?.value.trim();
    if (!name) return;

    state.playlists.push({
      id: `pl-${Date.now()}`,
      name,
      trackIds: []
    });

    writeStore(STORE.playlists, state.playlists);

    $('#playlist-dialog')?.close();

    state.page = 'playlists';
    render();
    toast('Playlist criada.');
  }

  function deletePlaylist(id) {
    const playlist = state.playlists.find(item => item.id === String(id));
    if (!playlist) return;
    const confirmed = window.confirm(`Excluir a playlist "${playlist.name}"? As músicas não serão apagadas do catálogo.`);
    if (!confirmed) return;
    state.playlists = state.playlists.filter(item => item.id !== playlist.id);
    writeStore(STORE.playlists, state.playlists);
    if (state.page === 'playlist' && state.playlist === playlist.id) {
      state.page = 'playlists';
      state.playlist = null;
    }
    render();
    toast('Playlist excluída.');
  }

  async function playTrack(id, queue = state.catalog) {
    const song = state.catalog.find(s => s.id === String(id));
    if (!song) return;

    if (!hasPlayableAudio(song)) {
      toast(`“${song.title}” ainda não possui uma fonte de áudio reproduzível.`);
      return;
    }

    let audioSource = song.audio_url;
    const usesLocalYtdlm = song.audio_mode === 'local_ytdlm';

    if (usesLocalYtdlm) {
      try {
        await ensureLocalYtdlmReady();
      } catch (error) {
        localYtdlmReady = false;
        console.warn('BREED MUSIC: ponte local indisponível.', error);
        toast('Inicie o BREED Audio Bridge no Windows e permita o acesso à rede local no Chrome. Depois tente novamente.');
        return;
      }

      audioSource = 'http://127.0.0.1:8787/stream?v=' +
        encodeURIComponent(song.source_video_id) + '&guest=1&smooth=1';
    }

    const validQueue = (Array.isArray(queue) ? queue : [])
      .map(item => typeof item === 'string'
        ? state.catalog.find(s => s.id === item)
        : item)
      .filter(item => item && hasPlayableAudio(item))
      .map(item => item.id);

    state.current = song;
    playbackProgressSeconds = 0;
    lastPlaybackPosition = null;
    playEventSent = false;
    currentPlayEventId = createPlayEventId();
    loadTrackLyrics(song);
    state.queue = validQueue.includes(song.id)
      ? [...new Set(validQueue)]
      : [song.id];

    audio.pause();
    audio.removeAttribute('src');
    if (usesLocalYtdlm) {
      audio.crossOrigin = 'anonymous';
    } else {
      audio.removeAttribute('crossorigin');
    }
    audio.src = audioSource;
    audio.load();

    audio.play()
      .then(() => updatePlayer())
      .catch(error => {
        updatePlayer();
        console.warn('Falha na reprodução do BREED MUSIC:', error);
        toast(usesLocalYtdlm
          ? 'A ponte local não conseguiu transmitir esta música. Confira se ela está disponível para reprodução.'
          : 'Não foi possível reproduzir este arquivo. Verifique se o áudio está disponível.');
      });

    state.history = [
      song.id,
      ...state.history.filter(x => x !== song.id)
    ].slice(0, 80);

    writeStore(STORE.history, state.history);
    updatePlayer();
  }

  function navigateTrack(direction) {
    let queue = state.queue
      .filter(id => state.catalog.some(song => song.id === id && hasPlayableAudio(song)));

    if (!queue.length) {
      queue = state.catalog
        .filter(hasPlayableAudio)
        .map(song => song.id);
    }

    if (!queue.length) {
      toast('Ainda não há outras faixas publicadas para reproduzir.');
      return;
    }

    state.queue = queue;

    const currentIndex = queue.indexOf(state.current?.id);
    let nextIndex;

    if (state.shuffle && queue.length > 1) {
      do {
        nextIndex = Math.floor(Math.random() * queue.length);
      } while (nextIndex === currentIndex);
    } else if (currentIndex < 0) {
      nextIndex = direction >= 0 ? 0 : queue.length - 1;
    } else {
      nextIndex = (currentIndex + direction + queue.length) % queue.length;
    }

    const nextSongId = queue[nextIndex];
    if (nextSongId) playTrack(nextSongId, queue);
  }

  // API interna para recursos adicionais. Mantém o áudio principal sob controle do player existente.
  window.BREED_MUSIC_API = {
    audio,
    getCatalog: () => state.catalog.map(song => ({ ...song })),
    playTrack: (id, queue) => playTrack(id, queue),
    getCurrent: () => state.current ? { ...state.current } : null,
    notify: message => toast(message)
  };

  appView.addEventListener('click', async event => {
    const adminBtn = event.target.closest('[data-admin-action]');

    if (adminBtn) {
      if (adminBtn.disabled) return;

      const adminAction = adminBtn.dataset.adminAction;

      if (adminAction === 'save-artist') {
        await saveArtistConfig(adminBtn);
      } else if (adminAction === 'approve-track') {
        await reviewTrack(adminBtn.dataset.songId, 'approve');
      } else if (adminAction === 'reject-track') {
        await reviewTrack(adminBtn.dataset.songId, 'reject');
      } else if (adminAction === 'publish-audio') {
        await publishAudio(adminBtn.dataset.songId);
      } else if (adminAction === 'verify-lyrics') {
        await verifyAdminLyrics(adminBtn.dataset.songId);
      } else if (adminAction === 'open-lyrics-timing') {
        openAdminLyricsTiming(adminBtn.dataset.songId);
      } else if (adminAction === 'mark-next-lyrics-line') {
        if (adminLyricsTiming) {
          const nextIndex = adminLyricsTiming.lines.findIndex(line => line.t == null);
          if (nextIndex >= 0) markAdminLyricsLine(nextIndex);
        }
      } else if (adminAction === 'mark-lyrics-line') {
        markAdminLyricsLine(Number(adminBtn.dataset.lineIndex));
      } else if (adminAction === 'save-lyrics-timing') {
        await saveAdminLyricsTiming();
      } else if (adminAction === 'cancel-lyrics-timing') {
        stopAdminLyricsTimingAudio();
        adminLyricsTiming = null;
        render();
      } else if (adminAction === 'refresh') {
        await loadAdminData();
      } else if (adminAction === 'sync') {
        try {
          const result = await adminRequest('/api/admin/sync', { method: 'POST' });
          const results = Array.isArray(result.results) ? result.results : [];
          const failed = results.filter(item => item.error).length;

          toast(failed
            ? `Sincronização concluída: ${result.checked || 0} canal(is), ${failed} com erro. Consulte os detalhes no painel do Worker.`
            : `Sincronização concluída: ${result.checked || 0} canal(is) consultado(s).`);

          await loadAdminData();
        } catch (error) {
          toast(error.message);
        }
      } else if (adminAction === 'disconnect') {
        stopAdminLyricsTimingAudio();
        adminLyricsTiming = null;
        state.adminToken = '';
        state.adminArtists = [];
        state.adminCandidates = [];
        state.adminLyricsDrafts = [];
        render();
      }

      return;
    }

    const btn = event.target.closest('[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === 'navigate') {
      go(btn.dataset.page);
    } else if (action === 'play') {
      playTrack(id, applyFilters(state.catalog));
      const expandedPlayer = $('#expanded-player');
      if (expandedPlayer) {
        expandedPlayer.hidden = false;
        document.body.classList.add('expanded-player-open');
        updatePlayer();
      }
    } else if (action === 'favorite') {
      toggleFavorite(id);
    } else if (action === 'toggle-current-favorite' && state.current) {
      toggleFavorite(state.current.id);
    } else if (action === 'add-playlist') {
      addToPlaylist(id);
    } else if (action === 'open-artist') {
      state.artist = canonicalArtistName(btn.dataset.artist);
      state.page = 'artist';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'open-playlist') {
      state.playlist = id;
      state.page = 'playlist';
      render();
    } else if (action === 'clear-history') {
      state.history = [];
      writeStore(STORE.history, []);
      render();
    } else if (action === 'category') {
      state.search = btn.dataset.query || '';
      state.artistFilter = 'all';
      go('catalog');
    }
  });

  document.addEventListener('click', event => {
    const select = event.target.closest('[data-live-select]');
    if (select) { state.activeLiveSite = select.dataset.liveSelect; render(); return; }
    const remove = event.target.closest('[data-live-remove]');
    if (remove) {
      const id = remove.dataset.liveRemove;
      state.liveSites = state.liveSites.filter(site => site.id !== id);
      if (state.activeLiveSite === id) state.activeLiveSite = state.liveSites[0]?.id || null;
      saveLiveSites(); render(); return;
    }
    if (event.target.closest('[data-live-add]')) { $('#live-add-dialog')?.showModal(); return; }
    if (event.target.closest('[data-live-close]')) $('#live-add-dialog')?.close();
  });
  appView.addEventListener('submit', event => {
    if (event.target.id !== 'live-add-form') return;
    event.preventDefault();
    const name = $('#live-site-name')?.value.trim(), rawUrl = $('#live-site-url')?.value.trim();
    let url; try { url = new URL(rawUrl); } catch { toast('Informe um endereço válido.'); return; }
    if (url.protocol !== 'https:') { toast('Por segurança, use endereços HTTPS.'); return; }
    if (!name) return;
    if (state.liveSites.some(site => site.url.replace(/\/$/, '') === url.href.replace(/\/$/, ''))) { toast('Esse site já está nas suas abas.'); return; }
    const id = `site-${Date.now().toString(36)}`;
    state.liveSites.push({ id, name, url: url.href }); state.activeLiveSite = id; saveLiveSites(); render();
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-page]');

    if (
      button &&
      (button.closest('.primary-nav') || button.classList.contains('brand'))
    ) {
      event.preventDefault();
      go(button.dataset.page);
    }

    const choice = event.target.closest('[data-playlist-choice]');

    if (choice) {
      const playlist = state.playlists.find(
        p => p.id === choice.dataset.playlistChoice
      );

      const dialog = $('#playlist-add-dialog');
      const id = dialog?.dataset.trackId;

      if (playlist && id && !playlist.trackIds.includes(id)) {
        playlist.trackIds.push(id);
        writeStore(STORE.playlists, state.playlists);
        toast(`Adicionada à playlist “${playlist.name}”.`);
      }

      dialog?.close();
      render();
    }
  });

  $('#playlist-form')?.addEventListener('submit', savePlaylist);

  const lyricsBox = $('#lyrics-lines');
  lyricsBox?.addEventListener('wheel', pauseLyricsAutoScroll, { passive: true });
  lyricsBox?.addEventListener('touchstart', pauseLyricsAutoScroll, { passive: true });
  lyricsBox?.addEventListener('pointerdown', pauseLyricsAutoScroll);
  lyricsBox?.addEventListener('keydown', event => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
      pauseLyricsAutoScroll();
    }
  });
  lyricsBox?.addEventListener('click', event => {
    const line = event.target.closest('.lyric-line[data-seek-time]');
    if (!line || !lyricsBox.contains(line)) return;
    const seekTime = Number(line.dataset.seekTime);
    if (!Number.isFinite(seekTime)) return;
    const max = Number.isFinite(audio.duration) ? audio.duration : seekTime;
    audio.currentTime = Math.min(max, Math.max(0, seekTime));
    resumeLyricsAutoScroll(false);
    updateActiveLyric(true);
  });
  $('#lyrics-resume-scroll')?.addEventListener('click', () => resumeLyricsAutoScroll(true));

  appView.addEventListener('submit', event => {
    if (event.target.id === 'admin-connect-form') {
      connectAdmin(event);
    } else if (event.target.id === 'admin-add-artist-form') {
      createArtist(event);
    } else if (event.target.id === 'admin-add-song-form') {
      addManualSong(event);
    } else if (event.target.id === 'admin-lyrics-form') {
      importAdminLyrics(event);
    }
  });

  $('#global-search')?.addEventListener('input', event => {
    state.search = event.target.value;
    state.artistFilter = 'all';
    state.artist = null;
    state.playlist = null;

    if (state.page !== 'catalog') state.page = 'catalog';

    render();

    const input = $('#catalog-search');

    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });

  appView.addEventListener('input', event => {
    if (event.target.id !== 'catalog-search') return;

    state.search = event.target.value;

    const next = applyFilters(state.catalog);
    const count = appView.querySelector('.result-count');
    const results = appView.querySelector('.catalog-results');

    if (count) count.textContent = `${next.length} resultado(s)`;

    if (results) {
      results.innerHTML = next.length
        ? `<div class="track-grid">${next.map(card).join('')}</div>`
        : '<div class="empty-state"><strong>Nenhuma faixa encontrada</strong>Altere os filtros ou tente outro termo de pesquisa.</div>';
    }

    const globalSearch = $('#global-search');
    if (globalSearch) globalSearch.value = state.search;
  });

  appView.addEventListener('change', event => {
    if (event.target.id === 'artist-filter') {
      state.artistFilter = event.target.value;
      render();
    }if (event.target.id === 'sort-filter') {
      state.sort = event.target.value;
      render();
    }
  });

  document.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;

    if (action === 'open-expanded-player') {
      const panel = $('#expanded-player');
      if (panel) {
        panel.hidden = false;
        document.body.classList.add('expanded-player-open');
        updatePlayer();
        startLyricsAnimation();
      }
    } else if (action === 'close-expanded-player') {
      const panel = $('#expanded-player');
      if (panel) panel.hidden = true;
      stopLyricsAnimation();
      document.body.classList.remove('expanded-player-open');
    } else if (action === 'new-playlist') {
      openPlaylistDialog();
    } else if (action === 'delete-playlist') {
      deletePlaylist(event.target.closest('[data-action="delete-playlist"]')?.dataset.id);
    } else if (action === 'toggle-current-favorite' && state.current) {
      toggleFavorite(state.current.id);
    } else if (action === 'toggle-play') {
      if (audio.src) {
        if (audio.paused) {
          audio.play().then(updatePlayer).catch(() => {
            toast('Não foi possível retomar a reprodução.');
          });
        } else {
          audio.pause();
        }

        updatePlayer();
      } else if (state.current) {
        toast('Este título ainda não possui um áudio vinculado.');
      } else {
        toast('Escolha uma faixa publicada do catálogo primeiro.');
      }
    } else if (action === 'previous') {
      navigateTrack(-1);
    } else if (action === 'next') {
      navigateTrack(1);
    } else if (action === 'shuffle') {
      state.shuffle = !state.shuffle;
      updatePlayer();
    } else if (action === 'repeat') {
      state.repeat = !state.repeat;
      audio.loop = state.repeat;
      updatePlayer();
    }
  });

  const updateAudioSeek = event => {
    if (audio.duration) {
      audio.currentTime = (Number(event.target.value) / 1000) * audio.duration;
    }
  };
  document.addEventListener('keydown', event => {
    const playerTrack = event.target.closest?.('.player-track[data-action="open-expanded-player"]');
    if (playerTrack && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      const panel = $('#expanded-player');
      if (panel) {
        panel.hidden = false;
        document.body.classList.add('expanded-player-open');
        updatePlayer();
      }
      return;
    }

    if (event.key !== 'Escape') return;
    const panel = $('#expanded-player');
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    document.body.classList.remove('expanded-player-open');
  });

  $('#seek')?.addEventListener('input', updateAudioSeek);
  $('#expanded-seek')?.addEventListener('input', updateAudioSeek);

  const updateAudioVolume = event => {
    audio.volume = Number(event.target.value);
    const compactVolume = $('#volume');
    const expandedVolume = $('#expanded-volume');
    if (compactVolume) compactVolume.value = String(audio.volume);
    if (expandedVolume) expandedVolume.value = String(audio.volume);
  };
  $('#volume')?.addEventListener('input', updateAudioVolume);
  $('#expanded-volume')?.addEventListener('input', updateAudioVolume);

  audio.addEventListener('timeupdate', () => {
    if(!audio.paused&&state.current&&!playEventSent){
      const pos=audio.currentTime;
      if(lastPlaybackPosition!==null){const delta=pos-lastPlaybackPosition;if(delta>0&&delta<=2.5)playbackProgressSeconds+=delta;}
      lastPlaybackPosition=pos;
      if(playbackProgressSeconds>=30){playEventSent=true;void recordQualifiedPlay(state.current.id,currentPlayEventId);}
    }else if(audio.paused)lastPlaybackPosition=null;
    if (!audio.duration) return;

    const seekValue = String(Math.round((audio.currentTime / audio.duration) * 1000));
    const seek = $('#seek');
    const expandedSeek = $('#expanded-seek');
    const currentTime = $('#current-time');
    const duration = $('#duration');
    const expandedCurrentTime = $('#expanded-current-time');
    const expandedDuration = $('#expanded-duration');

    if (seek) seek.value = seekValue;
    if (expandedSeek) expandedSeek.value = seekValue;
    if (currentTime) currentTime.textContent = formatTime(audio.currentTime);
    if (duration) duration.textContent = formatTime(audio.duration);
    if (expandedCurrentTime) expandedCurrentTime.textContent = formatTime(audio.currentTime);
    if (expandedDuration) expandedDuration.textContent = formatTime(audio.duration);
    updateActiveLyric(false);
    updateMediaSessionPlaybackState();
  });

  audio.addEventListener('loadedmetadata', () => {
    const duration = $('#duration');
    const expandedDuration = $('#expanded-duration');
    if (duration) duration.textContent = formatTime(audio.duration);
    if (expandedDuration) expandedDuration.textContent = formatTime(audio.duration);
    updateMediaSessionPlaybackState();
  });

  audio.addEventListener('play', () => {
    lastPlaybackPosition = audio.currentTime;
    updatePlayer();
    updateMediaSessionPlaybackState();
    startLyricsAnimation();
  });
  audio.addEventListener('pause', () => {
    lastPlaybackPosition = null;
    updatePlayer();
    updateMediaSessionPlaybackState();
    stopLyricsAnimation();
  });

  audio.addEventListener('error', () => {
    updatePlayer();

    if (state.current) {
      toast('Não foi possível carregar o arquivo de áudio desta faixa.');
    }
  });

  audio.addEventListener('ended', () => {
    if (state.repeat) return;

    if (state.queue.length > 1) {
      navigateTrack(1);
    } else {
      audio.currentTime = 0;
      updatePlayer();
    }
  });

  setupMediaSession();

  function formatTime(value) {
    if (!Number.isFinite(value)) return '0:00';

    const n = Math.floor(value);
    return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  }

  async function loadRemoteCatalog() {
    const base = getApiBase();

    if (!base) {
      const connection = $('#connection-label');
      if (connection) connection.textContent = 'Prévia local';
      return;
    }

    try {
      const response = await fetch(`${base}/api/catalog`, {
        headers: { 'Accept': 'application/json' }
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const detail = payload?.code ? ` · ${payload.code}` : '';
        throw new Error(`${payload?.error || `API ${response.status}`}${detail}`);
      }

      if (!Array.isArray(payload)) {
        throw new Error('A API retornou um formato de catálogo inválido.');
      }

      const remote = payload
        .filter(record => record && !isExcludedArtist(
          record.artist?.name || record.artist_name || 'Artista'
        ))
        .map((record, index) => ({
          id: String(record.id ?? `live-${index}`),
          title: cleanDisplayTitle(record.title),
          artist: canonicalArtistName(
            record.artist?.name || record.artist_name || 'Artista'
          ),
          release_date: record.release_date || null,
          view_count: record.view_count == null ? null : Number(record.view_count),
          play_count: Math.max(0, Number(record.play_count) || 0),
          audio_url: typeof record.audio_url === 'string' ? record.audio_url : null,
          audio_mode: record.audio_mode === 'local_ytdlm'
            ? 'local_ytdlm'
            : record.audio_mode === 'storage' ? 'storage' : null,
          source_video_id: typeof record.source_video_id === 'string' ? record.source_video_id : null,
          thumbnail_url: safeExternalUrl(record.thumbnail_url || record.cover_url),
          is_new_release: Boolean(record.is_new_release),
          status: record.status || 'metadata_seed',
          artist_image_url: safeExternalUrl(record.artist?.image_url),
          source: 'api'
        }));

      // Carrega imagens oficiais dos canais e miniaturas de referência.
      // O endpoint já existe no Worker; a interface só o consome aqui.
      try {
        const profileResponse = await fetch(`${base}/api/geek-catalog`, {
          headers: { 'Accept': 'application/json' }
        });
        if (profileResponse.ok) {
          const profilePayload = await profileResponse.json();
          if (Array.isArray(profilePayload?.artists)) {
            const profiles = profilePayload.artists.map(profile => ({
              ...profile,
              name: canonicalArtistName(profile.name),
              youtubeTracks: Array.isArray(profile.tracks) ? profile.tracks : []
            }));
            state.artistDirectory = profiles;
          }
        }
      } catch (profileError) {
        console.warn('BREED MUSIC: imagens oficiais de artistas indisponíveis.', profileError);
      }

      const remoteIds = new Set(
        remote.map(song => normalize(`${song.title} ${song.artist}`))
      );

      const localSeed = seed.filter(
        song => !remoteIds.has(normalize(`${song.title} ${song.artist}`))
      );

      state.catalog = [...remote, ...localSeed];

      // Associa miniaturas oficiais somente com artista compatível e título
      // correspondente após normalização de caixa, acentos e pontuação.
      for (const song of state.catalog) {
        if (song.thumbnail_url) continue;
        const matched = findMatchingYoutubeTrack(song);
        const artwork = safeExternalUrl(matched?.thumbnail);
        if (artwork) song.thumbnail_url = artwork;
      }

      // Se o canal não entregar avatar, usa a miniatura de uma faixa publicada
      // como imagem temática do artista, sem substituir um avatar oficial.
      for (const song of remote) {
        if (!song.thumbnail_url) continue;
        const artist = state.artistDirectory.find(
          item => canonicalArtistName(item.name) === canonicalArtistName(song.artist)
        );
        if (artist && !artist.avatarUrl) {
          artist.avatarUrl = song.thumbnail_url;
        }
      }

      const remoteArtists = [
        ...new Set(remote.map(song => canonicalArtistName(song.artist)))
      ];

      for (const name of remoteArtists) {
        const existing = state.artistDirectory.find(
          artist => canonicalArtistName(artist.name) === name
        );

        if (existing) {
          existing.name = name;
        } else {
          state.artistDirectory.push({
            name,
            slug: normalize(name).replace(/\s+/g, '-'),
            verified: false,
            description: 'Artista identificado no catálogo sincronizado.'
          });
        }
      }

      // A foto salva no banco tem prioridade sobre qualquer imagem temporária.
      for (const song of remote) {
        if (!song.artist_image_url) continue;
        savedArtistPhotos.set(song.artist, song.artist_image_url);
        const artist = state.artistDirectory.find(
          item => canonicalArtistName(item.name) === song.artist
        );
        if (artist) artist.avatarUrl = song.artist_image_url;
      }

      const connection = $('#connection-label');
      const mode = $('#mode-chip');

      if (connection) connection.textContent = 'Catálogo online';
      if (mode) mode.textContent = 'ONLINE';

      render();
    } catch (error) {
      const connection = $('#connection-label');
      const mode = $('#mode-chip');

      if (connection) connection.textContent = 'API indisponível';
      if (mode) mode.textContent = 'PRÉVIA';

      console.warn('BREED API não conectada:', error);
      toast('A API não respondeu. O catálogo de demonstração continua disponível.');
    }
  }

  async function loadRemoteArtistProfiles() {
    const base = getApiBase();
    if (!base) return;

    try {
      const response = await fetch(`${base}/api/geek-catalog?v=2`, {
        headers: { 'Accept': 'application/json' }
      });
      if (!response.ok) throw new Error(`API de artistas ${response.status}`);

      const payload = await response.json();
      const profiles = Array.isArray(payload?.artists) ? payload.artists : [];

      for (const profile of profiles) {
        const rawName = profile?.name || profile?.channelTitle || '';
        if (!String(rawName).trim()) continue;

        const name = canonicalArtistName(rawName);
        let local = state.artistDirectory.find(
          item => canonicalArtistName(item.name) === name
        );

        if (!local) {
          local = {
            name,
            slug: normalize(name).replace(/\s+/g, '-'),
            description: 'Artista do catálogo BREED MUSIC.',
            count: 0
          };
          state.artistDirectory.push(local);
        }

        const profileTracks = Array.isArray(profile.tracks) ? profile.tracks : [];
        local.youtubeTracks = profileTracks;
        for (const song of state.catalog) {
          if (song.thumbnail_url || !coverArtistMatches(local, song.artist)) continue;
          const matched = findMatchingYoutubeTrack(song);
          const artwork = safeExternalUrl(matched?.thumbnail);
          if (artwork) song.thumbnail_url = artwork;
        }

        const avatar = safeExternalUrl(profile.avatarUrl || profile.thumbnail);
        const representativeArt = safeExternalUrl(
          profileTracks.find(track => track?.thumbnail)?.thumbnail
        );
        if (savedArtistPhotos.has(name)) {
          local.avatarUrl = savedArtistPhotos.get(name);
        } else if (avatar) {
          local.avatarUrl = avatar;
          local.verified = true;
        } else if (!local.avatarUrl && representativeArt) {
          local.avatarUrl = representativeArt;
        }
        if (!local.description && profile.description) {
          local.description = String(profile.description);
        }
      }

      if (profiles.length) render();
    } catch (error) {
      console.warn('BREED: perfis de artistas indisponíveis:', error);
    }
  }

  // Render inicial antes da chamada de rede: a interface não fica em branco
  // enquanto o Worker consulta o catálogo no Supabase.
  render();
  window.addEventListener('hashchange', openAdminFromHash);
  openAdminFromHash();
  loadRemoteCatalog();
  loadRemoteArtistProfiles();
})();
