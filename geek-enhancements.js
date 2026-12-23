(() => {
  'use strict';
  const base = (window.BREED_CONFIG?.API_BASE_URL || '').replace(/\/$/, '');
  const wanted = new Set(['vmz','m4rkim','basara','mhrap','tk-raps','enygma','henrique-mendonca','aine-rap']);
  const esc = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let artistData = [];
  let queue = [];
  let currentIndex = -1;
  let player = null;
  let playerReady = false;
  let pendingVideoId = '';
  let pendingAutoplay = false;
  let repeatTrack = false;
  let shuffleTracks = false;
  let progressTimer = null;
  let currentTrack = null;

  const luffyImage = 'https://pnganime.com/web/image-thumbnails/82/504-lg.png';
  const ichigoImage = 'https://www.vhv.rs/dpng/d/420-4207068_bleach-pngs-hd-ichigo-kurosaki-transparent-png.png';

  function artistCard(a) {
    const avatar = a.avatarUrl
      ? '<img class="geek-channel-avatar" loading="lazy" src="'+esc(a.avatarUrl)+'" alt="Foto oficial do canal '+esc(a.name)+'">'
      : '<div class="geek-channel-avatar geek-channel-placeholder">'+esc((a.name||'?').slice(0,2).toUpperCase())+'</div>';
    const banner = a.bannerUrl ? ' style="background-image:url(\''+esc(a.bannerUrl)+'\')"': '';
    const count = Array.isArray(a.tracks) ? a.tracks.length : 0;
    const status = a.catalogStatus === 'channel_not_found' ? 'Canal oficial pendente de identificação' : count+' músicas identificadas no YouTube';
    const href = a.channelUrl || '#';
    return '<article class="geek-channel-card"><div class="geek-channel-banner"'+banner+'></div>'+avatar+'<strong class="geek-channel-name">'+esc(a.name)+'</strong><span class="geek-channel-meta">'+esc(status)+'</span><a class="geek-channel-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="Abrir canal oficial de '+esc(a.name)+'"></a></article>';
  }

  function trackCard(track) {
    const videoId = String(track.videoId || '');
    const thumb = track.thumbnail || (videoId ? 'https://i.ytimg.com/vi/'+encodeURIComponent(videoId)+'/hqdefault.jpg' : '');
    return '<button class="geek-youtube-track" type="button" data-breed-yt-play="1" data-video-id="'+esc(videoId)+'" data-title="'+esc(track.title)+'" data-artist="'+esc(track.artist)+'" aria-label="Reproduzir '+esc(track.title)+'">'+
      '<span class="geek-youtube-thumb"><img loading="lazy" src="'+esc(thumb)+'" alt=""></span>'+
      '<strong>'+esc(track.title)+'</strong><small>'+esc(track.artist)+' · YouTube</small></button>';
  }

  function renderYoutubeSections() {
    const groups = artistData.map(a => {
      const tracks = (Array.isArray(a.tracks) ? a.tracks : []).filter(t => t.videoId).slice(0,10);
      if (!tracks.length) return '';
      return '<details class="geek-youtube-artist"><summary><span class="geek-youtube-artist-head"><strong>'+esc(a.name)+'</strong><span>'+tracks.length+' faixa(s) · abrir catálogo</span></span></summary><div class="geek-youtube-grid">'+tracks.map(t => trackCard({...t,artist:a.name})).join('')+'</div></details>';
    }).join('');
    return '<section class="section-block geek-youtube-library"><div class="geek-featured-heading"><div><h2>Ouça direto do YouTube</h2><p>Faixas dos canais identificados. Cada artista mostra até 10 músicas nesta página.</p></div></div>'+ (groups || '<div class="empty-state"><strong>Catálogo do YouTube carregando</strong>As músicas aparecem aqui assim que os canais responderem.</div>') +'</section>';
  }

  function ensureDock() {
    const dock = document.querySelector('#breed-yt-dock');
    if (dock) dock.hidden = false;
    return dock;
  }

  function setTrackLabel(track) {
    const title = document.querySelector('#player-title');
    const artist = document.querySelector('#player-artist');
    const art = document.querySelector('#player-art');
    const status = document.querySelector('#audio-state');
    const dockTitle = document.querySelector('#breed-yt-dock-title');
    if (title) title.textContent = track.title || 'YouTube';
    if (artist) artist.textContent = track.artist || 'BREED MUSIC';
    if (art) art.textContent = '▶';
    if (status) status.textContent = 'YouTube · preparando reprodução';
    if (dockTitle) dockTitle.textContent = (track.artist || 'BREED MUSIC')+' · YOUTUBE';
    const play = document.querySelector('[data-action="toggle-play"]');
    if (play) play.textContent = 'Ⅱ';
  }

  function updatePlayingState(state) {
    const status = document.querySelector('#audio-state');
    const play = document.querySelector('[data-action="toggle-play"]');
    if (status) status.textContent = state === 1 ? 'YouTube · reproduzindo' : state === 2 ? 'YouTube · pausado' : 'YouTube · pronto';
    if (play) play.textContent = state === 1 ? 'Ⅱ' : '▶';
  }

  function createPlayer(videoId, autoplay) {
    pendingVideoId = videoId;
    pendingAutoplay = autoplay;
    ensureDock();
    if (player) {
      if (playerReady) {
        if (autoplay) player.loadVideoById(videoId);
        else player.cueVideoById(videoId);
      }
      return;
    }
    if (!window.YT || !window.YT.Player) return;
    player = new window.YT.Player('breed-yt-player', {
      width: '200',
      height: '200',
      videoId,
      playerVars: {autoplay:0, controls:1, rel:0, modestbranding:1, playsinline:1, enablejsapi:1, origin:location.origin},
      events: {
        onReady: event => {
          playerReady = true;
          if (pendingVideoId) {
            if (pendingAutoplay) event.target.loadVideoById(pendingVideoId);
            else event.target.cueVideoById(pendingVideoId);
          }
          if (!progressTimer) progressTimer = window.setInterval(updateProgress, 500);
        },
        onStateChange: event => {
          updatePlayingState(event.data);
          if (event.data === window.YT.PlayerState.ENDED) {
            if (repeatTrack) { player.seekTo(0,true); player.playVideo(); }
            else playNext(1);
          }
        },
        onError: () => {
          const status = document.querySelector('#audio-state');
          if (status) status.textContent = 'YouTube · vídeo indisponível';
        }
      }
    });
  }

  function loadYoutubeApi() {
    if (window.YT && window.YT.Player) return;
    if (document.querySelector('script[data-breed-youtube-api]')) return;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.dataset.breedYoutubeApi = '1';
    document.head.appendChild(script);
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previous === 'function') previous();
      if (pendingVideoId) createPlayer(pendingVideoId,pendingAutoplay);
    };
  }

  function playYoutubeTrack(button) {
    const videoId = button.dataset.videoId;
    if (!videoId) return;
    const track = {videoId,title:button.dataset.title||'Faixa do YouTube',artist:button.dataset.artist||'Artista'};
    currentTrack = track;
    const allButtons = [...document.querySelectorAll('[data-breed-yt-play]')];
    queue = allButtons.map(b => ({videoId:b.dataset.videoId,title:b.dataset.title,artist:b.dataset.artist})).filter(t => t.videoId);
    currentIndex = queue.findIndex(t => t.videoId === videoId);
    setTrackLabel(track);
    createPlayer(videoId,true);
    if (!playerReady) { pendingVideoId = videoId; pendingAutoplay = true; }
    const dock = ensureDock();
    if (dock) dock.scrollIntoView?.({block:'nearest'});
  }

  function playNext(direction) {
    if (!queue.length) return;
    if (shuffleTracks && queue.length > 1) {
      let next = currentIndex;
      while (next === currentIndex) next = Math.floor(Math.random()*queue.length);
      currentIndex = next;
    } else currentIndex = (currentIndex + direction + queue.length) % queue.length;
    const track = queue[currentIndex];
    const btn = [...document.querySelectorAll('[data-breed-yt-play]')].find(b => b.dataset.videoId === track.videoId);
    if (btn) playYoutubeTrack(btn);
  }

  function updateProgress() {
    if (!playerReady || !player || !player.getDuration) return;
    const duration = player.getDuration() || 0;
    const current = player.getCurrentTime() || 0;
    const seek = document.querySelector('#seek');
    const currentTime = document.querySelector('#current-time');
    const durationLabel = document.querySelector('#duration');
    const format = n => Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
    if (duration && seek && document.activeElement !== seek) seek.value = String(Math.round(current/duration*1000));
    if (currentTime) currentTime.textContent = format(current);
    if (durationLabel) durationLabel.textContent = format(duration);
  }

  function enhanceHome() {
    if (currentTrack) {
      setTrackLabel(currentTrack);
      if (playerReady && player) updatePlayingState(player.getPlayerState());
    }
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
      const kicker = hero.querySelector('.hero-kicker');
      if (kicker) kicker.textContent = '✦ ANIME · GAMES · RAP GEEK · MULTIVERSO';
      const copy = hero.querySelector('.hero-copy p');
      if (copy) copy.textContent = 'As histórias que marcaram você agora têm trilha sonora. Explore rap geek, descubra artistas e entre em universos que nunca ficam em silêncio.';
      const stage = hero.querySelector('.mascot-stage');
      if (stage && stage.dataset.geekMascots !== '1') {
        stage.innerHTML = '<div class="geek-mascot-glow"></div><div class="geek-mascots"><img class="geek-character geek-character-luffy" src="'+luffyImage+'" alt="Luffy em Gear 5" fetchpriority="high"><img class="geek-character geek-character-ichigo" src="'+ichigoImage+'" alt="Ichigo Kurosaki de Bleach" fetchpriority="high"></div>';
        stage.dataset.geekMascots = '1';
      }
    }
    const brand = document.querySelector('.brand-mark');
    if (brand && !brand.querySelector('.brand-anime-face')) {
      brand.innerHTML = '<svg class="brand-anime-face" viewBox="0 0 64 64" aria-label="Rosto de personagem de anime"><path d="M8 27 6 8l15 10L28 3l8 15L53 7l-2 21 8-5-5 25-13 10H24L9 47Z" fill="#a855f7" stroke="#ead6ff" stroke-width="2"/><path d="M17 26q15-12 30 0l-3 22q-4 9-12 9t-12-9Z" fill="#e9bcae" stroke="#261236" stroke-width="2"/><path d="m17 32 11 2-5 4-7-2m31-4-11 2 5 4 7-2" fill="#fff" stroke="#261236" stroke-width="2"/><path d="M27 47q5 4 10 0" fill="none" stroke="#743d55" stroke-width="2"/></svg>';
    }
    if (!artistData.length) return;
    if (!view.querySelector('.geek-channel-section')) {
      const panel = document.createElement('section');
      panel.className = 'section-block geek-channel-section';
      panel.innerHTML = '<div class="geek-featured-heading"><div><h2>Artistas oficiais</h2><p>Perfis e imagens identificados nos canais do YouTube.</p></div></div><div class="geek-channel-grid">'+artistData.map(artistCard).join('')+'</div>';
      const stats = view.querySelector('.home-stats');
      if (stats) stats.insertAdjacentElement('afterend',panel);
      else if (hero) hero.insertAdjacentElement('afterend',panel);
    }
    if (!view.querySelector('.geek-youtube-library')) {
      const section = document.createElement('div');
      section.innerHTML = renderYoutubeSections();
      const library = section.firstElementChild;
      const artists = view.querySelector('.geek-channel-section');
      if (artists) artists.insertAdjacentElement('afterend',library);
      else if (hero) hero.insertAdjacentElement('afterend',library);
    }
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
      console.warn('BREED: não foi possível carregar perfis oficiais:',error);
    }
  }

  document.addEventListener('pointerover',event => {
    const button = event.target.closest('[data-breed-yt-play]');
    if (!button) return;
    const videoId = button.dataset.videoId;
    if (!videoId || (playerReady && player && player.getPlayerState?.() === 1)) return;
    pendingVideoId = videoId;
    pendingAutoplay = false;
    loadYoutubeApi();
    if (window.YT && window.YT.Player) createPlayer(videoId,false);
  },{passive:true});

  document.addEventListener('click',event => {
    const track = event.target.closest('[data-breed-yt-play]');
    if (track) {
      event.preventDefault();
      event.stopImmediatePropagation();
      loadYoutubeApi();
      playYoutubeTrack(track);
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (currentIndex < 0 || !player) return;
    if (['toggle-play','previous','next','shuffle','repeat'].includes(action)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (action === 'toggle-play') {
        const state = player.getPlayerState();
        if (state === 1) player.pauseVideo(); else player.playVideo();
      } else if (action === 'previous') playNext(-1);
      else if (action === 'next') playNext(1);
      else if (action === 'shuffle') {
        shuffleTracks = !shuffleTracks;
        event.target.closest('button')?.classList.toggle('is-on',shuffleTracks);
      } else if (action === 'repeat') {
        repeatTrack = !repeatTrack;
        event.target.closest('button')?.classList.toggle('is-on',repeatTrack);
      }
    }
  },true);

  document.addEventListener('input',event => {
    if (currentIndex < 0 || !playerReady || !player) return;
    if (event.target.id === 'seek') {
      const duration = player.getDuration() || 0;
      if (duration) player.seekTo(Number(event.target.value)/1000*duration,true);
    }
    if (event.target.id === 'volume') player.setVolume(Math.round(Number(event.target.value)*100));
  },true);

  window.__breedPlayYouTube = track => {
    if (!track?.youtube_video_id) return;
    currentTrack = {videoId:track.youtube_video_id,title:track.title||'Faixa do YouTube',artist:track.artist||'Artista'};
    setTrackLabel(currentTrack);
    loadYoutubeApi();
    createPlayer(currentTrack.videoId,true);
    if (!playerReady) { pendingVideoId=currentTrack.videoId; pendingAutoplay=true; }
  };

  document.querySelector('#breed-yt-close')?.addEventListener('click',() => {
    if (playerReady && player) player.stopVideo();
    const dock = document.querySelector('#breed-yt-dock');
    if (dock) dock.hidden = true;
  });

  const root = document.querySelector('#app-view');
  if (root) new MutationObserver(() => enhanceHome()).observe(root,{childList:true,subtree:true});
  loadYoutubeApi();
  loadArtists();
})();