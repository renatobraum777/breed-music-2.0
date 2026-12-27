(() => {
  'use strict';
  const API = 'https://graphql.anilist.co';
  const memoryCache = new Map();
  const voiceLibrary = window.BREED_CHARACTER_VOICE || {};
  let activeSoundtrackAudio = null;
  let activeSoundtrackTracks = [];
  let activeSoundtrackIndex = 0;

  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const query = 'query ($search: String) { Character(search: $search) { id name { full native } image { large } description(asHtml: false) gender age dateOfBirth { year month day } bloodType siteUrl media(perPage: 5, sort: POPULARITY_DESC, type: ANIME) { nodes { title { romaji english } siteUrl } } } }';

  async function fetchAniList(person) {
    const key = person.id;
    if (memoryCache.has(key)) return memoryCache.get(key);
    const promise = fetch(API, {
      method:'POST',
      headers:{'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({query,variables:{search:person.name}})
    }).then(async response => {
      if (!response.ok) throw new Error('AniList respondeu com HTTP ' + response.status);
      const payload = await response.json();
      if (payload.errors?.length) throw new Error(payload.errors[0].message || 'Falha na consulta AniList');
      return payload.data?.Character || null;
    });
    memoryCache.set(key,promise);
    try { return await promise; } catch(error) { memoryCache.delete(key); throw error; }
  }

  function tabButton(id,label,active) {
    return '<button type="button" class="breed-profile-tab' + (active?' is-active':'') + '" data-profile-tab="' + id + '" role="tab" aria-selected="' + (active?'true':'false') + '">' + label + '</button>';
  }
  function infoList(items,empty) {
    const valid = Array.isArray(items) ? items.filter(Boolean) : [];
    return valid.length ? '<ul class="breed-profile-list">' + valid.map(item=>'<li>'+escape(item)+'</li>').join('') + '</ul>' : '<p class="breed-profile-empty">'+empty+'</p>';
  }
  function renderTab(person,tab,ani) {
    if (tab === 'overview') return '<section class="breed-profile-section"><h3>Apresentação</h3><p>'+escape(person.summary)+'</p></section>' +
      (ani?.description ? '<section class="breed-profile-section"><h3>Descrição complementar · AniList</h3><p>'+escape(ani.description.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim())+'</p></section>' : '');
    if (tab === 'profile') {
      const media = ani?.media?.nodes || [];
      return '<section class="breed-profile-section"><h3>Identidade</h3><p><b>Nome:</b> '+escape(ani?.name?.full || person.name)+'</p><p><b>Anime:</b> '+escape(person.anime)+'</p><p><b>Gênero:</b> '+escape(ani?.gender || 'Não informado')+'</p><p><b>Idade:</b> '+escape(ani?.age || 'Não informada')+'</p><p><b>Aniversário:</b> '+escape([ani?.dateOfBirth?.day,ani?.dateOfBirth?.month,ani?.dateOfBirth?.year].filter(Boolean).join('/') || 'Não informado')+'</p><p><b>Tipo sanguíneo:</b> '+escape(ani?.bloodType || 'Não informado')+'</p></section>' +
      (ani?.image?.large ? '<figure class="breed-anilist-reference"><img src="'+escape(ani.image.large)+'" alt="Imagem de referência do AniList" loading="lazy"><figcaption>Imagem complementar · AniList</figcaption></figure>' : '') +
      '<section class="breed-profile-section"><h3>Obras relacionadas</h3>'+infoList(media.map(item=>item.title?.english || item.title?.romaji).filter(Boolean),'Nenhuma obra relacionada retornada.')+'</section>' +
      (ani?.siteUrl ? '<a class="breed-anilist-link" href="'+escape(ani.siteUrl)+'" target="_blank" rel="noopener noreferrer">Ver ficha no AniList ↗</a>' : '');
    }
    if (tab === 'abilities') return '<section class="breed-profile-section"><h3>Habilidades e técnicas</h3><div class="breed-profile-skills">'+(person.abilities||[]).map(skill=>'<span class="breed-profile-skill">'+escape(skill)+'</span>').join('')+'</div></section>';
    if (tab === 'equipment') return '<section class="breed-profile-section"><h3>Armas e equipamentos</h3>'+infoList(person.equipment,'Equipamentos específicos ainda não foram cadastrados para este personagem.')+'</section>';
    if (tab === 'status') return '<section class="breed-profile-section"><h3>Status de combate</h3>'+infoList(person.status,'Os atributos editoriais BREED ainda não foram revisados para este personagem.')+'<p class="breed-profile-note">Quando publicados, estes indicadores serão avaliações editoriais do BREED, não estatísticas oficiais do anime.</p></section>';
    if (tab === 'relationships') return '<section class="breed-profile-section"><h3>Relações</h3>'+infoList(person.relationships,'Relações de aliados, rivais e familiares ainda não foram cadastradas.')+'</section>';
    if (tab === 'quotes') return '<section class="breed-profile-section"><h3>Frases marcantes</h3>'+infoList(person.quotes,'Ainda não há frases revisadas neste dossiê.')+'</section>';
    if (tab === 'voice') return voiceMarkup(person);
    if (tab === 'soundtrack') return soundtrackMarkup(person);
    return '';
  }
  function voiceMarkup(person) {
    const clips = (voiceLibrary[person.id] || []).filter(item=>item && item.src).slice(0,8);
    if (!clips.length) return '<section class="breed-profile-section"><h3>VOICE</h3><p class="breed-profile-empty">Ainda não há gravações verificadas cadastradas para este personagem.</p></section>';
    return '<section class="breed-profile-section"><h3>VOICE · Biblioteca de falas</h3><p class="breed-profile-note">Áudio independente do player principal.</p><div class="breed-voice-list">'+clips.map((clip,index)=>'<div class="breed-voice-row"><div><b>'+escape(clip.title || 'Gravação '+(index+1))+'</b><small>'+escape(clip.language || 'Idioma não identificado')+' · '+escape(clip.kind || 'Fala')+'</small></div><audio controls preload="none" src="'+escape(clip.src)+'"></audio></div>').join('')+'</div></section>';
  }
  function soundtrackMarkup(person) {
    return '<section class="breed-profile-section"><h3>SOUNDTRACK · Aberturas e encerramentos</h3><p class="breed-profile-note">Pré-visualizações disponíveis no catálogo Apple/iTunes. A reprodução não interfere na música principal.</p><div class="breed-soundtrack-results" data-soundtrack-results="'+escape(person.id)+'"><p class="breed-profile-empty">Buscando trilhas de '+escape(person.anime)+'…</p></div></section>';
  }
  async function loadSoundtrack(person,container) {
    if (container.dataset.loaded === 'true') return;
    container.dataset.loaded = 'true';
    try {
      const term = encodeURIComponent(person.anime + ' anime opening ending');
      const response = await fetch('https://itunes.apple.com/search?term='+term+'&entity=song&country=BR&limit=25');
      if (!response.ok) throw new Error('Busca de trilhas indisponível.');
      const payload = await response.json();
      const results = (payload.results || []).filter(item=>item.previewUrl && item.trackName && item.artistName);
      const unique = [];
      const seen = new Set();
      for (const item of results) {
        const key = (item.trackName+'|'+item.artistName).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(item);
        if (unique.length === 3) break;
      }
      activeSoundtrackTracks = unique;
      activeSoundtrackIndex = 0;
      if (!unique.length) {
        container.innerHTML = '<p class="breed-profile-empty">Nenhuma prévia reproduzível foi encontrada para este anime nesta busca.</p>';
        return;
      }
      container.innerHTML = '<div class="breed-soundtrack-list">'+unique.map((track,index)=>'<div class="breed-soundtrack-row"><img src="'+escape(track.artworkUrl100 || '')+'" alt="" loading="lazy"><div><b>'+escape(track.trackName)+'</b><small>'+escape(track.artistName)+'</small></div><button type="button" data-soundtrack-play="'+index+'" aria-label="Reproduzir '+escape(track.trackName)+'">▶</button></div>').join('')+'</div><div class="breed-soundtrack-controls"><button type="button" data-soundtrack-prev>⏮</button><button type="button" data-soundtrack-toggle>▶ / Ⅱ</button><button type="button" data-soundtrack-next>⏭</button><span data-soundtrack-status>Prévia de até 30 segundos</span></div>';
    } catch(error) {
      container.innerHTML = '<p class="breed-profile-empty">'+escape(error.message || 'Não foi possível consultar as trilhas agora.')+'</p>';
    }
  }
  function playSoundtrack(index) {
    if (!activeSoundtrackTracks.length) return;
    activeSoundtrackIndex = (index + activeSoundtrackTracks.length) % activeSoundtrackTracks.length;
    if (activeSoundtrackAudio) { activeSoundtrackAudio.pause(); activeSoundtrackAudio.src=''; }
    activeSoundtrackAudio = new Audio(activeSoundtrackTracks[activeSoundtrackIndex].previewUrl);
    activeSoundtrackAudio.play().catch(()=>{});
    const status = document.querySelector('[data-soundtrack-status]');
    if (status) status.textContent = activeSoundtrackTracks[activeSoundtrackIndex].trackName;
  }

  function enhanceProfile(dialog,person) {
    const root = dialog.querySelector('.breed-profile-content');
    if (!root || root.dataset.enhanced === 'true') return;
    root.dataset.enhanced = 'true';
    const existing = root.innerHTML;
    root.innerHTML = '<span class="breed-section-kicker">'+escape(person.anime)+'</span><h2>'+escape(person.name)+'</h2><p class="breed-profile-group">'+escape(person.group)+'</p><div class="breed-profile-tabs" role="tablist" aria-label="Categorias do personagem">'+
      tabButton('overview','OVERVIEW',true)+tabButton('profile','PROFILE')+tabButton('abilities','ABILITIES')+tabButton('equipment','EQUIPMENT')+tabButton('status','STATUS')+tabButton('relationships','RELATIONSHIPS')+tabButton('quotes','QUOTES')+
      ((voiceLibrary[person.id]||[]).some(item=>item?.src)?tabButton('voice','VOICE'): '')+tabButton('soundtrack','SOUNDTRACK')+'</div><div class="breed-profile-tab-content" data-profile-content>'+renderTab(person,'overview',null)+'</div><div class="breed-profile-footer">DOSSIÊ EDITORIAL · BREED MULTIVERSO</div>';
    const content = root.querySelector('[data-profile-content]');
    const loadAni = async () => {
      if (root.dataset.anilistLoaded === 'true' || root.dataset.anilistLoading === 'true') return;
      root.dataset.anilistLoading = 'true';
      const current = content.querySelector('.breed-profile-section');
      if (current) current.insertAdjacentHTML('beforeend','<p class="breed-profile-note" data-anilist-loading>Consultando dados complementares…</p>');
      try {
        const ani = await fetchAniList(person);
        root.dataset.anilistLoaded = 'true';
        root._breedAni = ani;
        const active = root.querySelector('[data-profile-tab].is-active')?.dataset.profileTab || 'overview';
        content.innerHTML = renderTab(person,active,ani);
      } catch(error) {
        const note = content.querySelector('[data-anilist-loading]');
        if (note) note.textContent = 'Dados AniList indisponíveis no momento. O dossiê BREED continua disponível.';
      } finally { root.dataset.anilistLoading = 'false'; }
    };
    loadAni();
  }

  document.getElementById('breed-multiverso-dialog')?.addEventListener('close',()=>{
    if (activeSoundtrackAudio) { activeSoundtrackAudio.pause(); activeSoundtrackAudio = null; }
    document.querySelectorAll('.breed-voice-row audio').forEach(item=>item.pause());
  });

  document.addEventListener('click',event=>{
    const card = event.target.closest('[data-breed-character]');
    if (card) {
      const person = (window.BREED_MULTIVERSO_DATA||[]).find(item=>item.id===card.dataset.breedCharacter);
      if (!person) return;
      window.__breedActiveCharacter = person;
      if (activeSoundtrackAudio) { activeSoundtrackAudio.pause(); activeSoundtrackAudio = null; }
      activeSoundtrackTracks = [];
      const dialog = document.getElementById('breed-multiverso-dialog');
      if (!dialog) return;
      const observer = new MutationObserver(()=>{
        const root = dialog.querySelector('.breed-profile-content');
        if (root && !root.dataset.enhanced) { observer.disconnect(); enhanceProfile(dialog,person); }
      });
      observer.observe(dialog,{childList:true,subtree:true});
      return;
    }
    const tab = event.target.closest('[data-profile-tab]');
    if (tab) {
      const root = tab.closest('.breed-profile-content');
      const person = window.__breedActiveCharacter;
      if (!root || !person) return;
      root.querySelectorAll('[data-profile-tab]').forEach(button=>{const active=button===tab;button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));});
      const panel = root.querySelector('[data-profile-content]');
      if (panel) panel.innerHTML = renderTab(person,tab.dataset.profileTab,root._breedAni||null);
      if (tab.dataset.profileTab==='soundtrack') {
        const container = panel?.querySelector('[data-soundtrack-results]');
        if (container) loadSoundtrack(person,container);
      }
    }
    const voice = event.target.closest('.breed-voice-row audio');
    if (voice) {
      document.querySelectorAll('.breed-voice-row audio').forEach(item=>{if(item!==voice)item.pause();});
    }
    const play = event.target.closest('[data-soundtrack-play]');
    if (play) playSoundtrack(Number(play.dataset.soundtrackPlay));
    if (event.target.closest('[data-soundtrack-prev]')) playSoundtrack(activeSoundtrackIndex-1);
    if (event.target.closest('[data-soundtrack-next]')) playSoundtrack(activeSoundtrackIndex+1);
    if (event.target.closest('[data-soundtrack-toggle]') && activeSoundtrackAudio) {
      if (activeSoundtrackAudio.paused) activeSoundtrackAudio.play().catch(()=>{}); else activeSoundtrackAudio.pause();
    }
  });
})();