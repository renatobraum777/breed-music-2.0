(() => {
  'use strict';
  const API = 'https://graphql.anilist.co';
  const memoryCache = new Map();
  const voiceLibrary = window.BREED_CHARACTER_VOICE || {};
  const editorialDetails = {
    gojo:{equipment:['Venda ou óculos escuros','Uniforme do Colégio Técnico de Jujutsu'],relationships:['Yuji Itadori · aluno','Megumi Fushiguro · aluno','Suguru Geto · antigo amigo e rival','Shoko Ieiri · colega de escola']},
    luffy:{equipment:['Chapéu de Palha','Sandálias e roupas de viagem'],relationships:['Roronoa Zoro · primeiro companheiro','Nami · navegadora','Portgas D. Ace · irmão','Sabo · irmão','Shanks · inspiração']},
    zoro:{equipment:['Wado Ichimonji','Sandai Kitetsu','Enma'],relationships:['Monkey D. Luffy · capitão','Sanji · companheiro e rival','Dracule Mihawk · antigo mestre e referência','Kuina · amiga de infância']},
    ichigo:{equipment:['Zangetsu','Uniforme de Shinigami'],relationships:['Rukia Kuchiki · amiga e aliada','Orihime Inoue · amiga','Uryu Ishida · aliado e rival','Yasutora Sado · melhor amigo','Renji Abarai · aliado']},
    guts:{equipment:['Dragon Slayer','Braço mecânico com mecanismo de disparo','Armadura Berserker'],relationships:['Casca · companheira','Griffith · antigo aliado e antagonista','Puck · companheiro de viagem','Skull Knight · aliado enigmático']},
    levi:{equipment:['Equipamento de Manobra Tridimensional','Lâminas de aço ultraduro','Lanças do Trovão'],relationships:['Erwin Smith · comandante e aliado','Hange Zoë · colega e comandante','Eren Yeager · subordinado','Mikasa Ackerman · colega de combate']},
    zaraki:{equipment:['Nozarashi · Zanpakuto'],relationships:['Yachiru Kusajishi · tenente e companheira','Retsu Unohana · antiga referência de combate','Ichigo Kurosaki · rival de batalha']},
    meliodas:{equipment:['Lostvayne · espada sagrada','Dragon Handle · cabo de espada'],relationships:['Elizabeth · companheira','Ban · melhor amigo e aliado','King · companheiro dos Pecados','Zeldris · irmão']},
    denji:{equipment:['Pochita · coração e parceiro','Forma híbrida Chainsaw Man'],relationships:['Aki Hayakawa · parceiro de equipe','Power · parceira de equipe','Makima · superior na Segurança Pública','Pochita · companheiro']},
    ace:{equipment:['Mera Mera no Mi','Adaga','Chapéu laranja'],relationships:['Monkey D. Luffy · irmão','Sabo · irmão','Edward Newgate · figura paterna','Marco · companheiro de tripulação']},
    doflamingo:{equipment:['Ito Ito no Mi · fios','Óculos escuros característicos'],relationships:['Donquixote Rosinante (Corazon) · irmão','Trafalgar Law · antigo subordinado','Trebol · aliado próximo','Vergo · subordinado']},
    grimmjow:{equipment:['Pantera · Resurrección','Zanpakuto'],relationships:['Ichigo Kurosaki · rival','Neliel Tu Odelschwanck · antiga aliada','Ulquiorra Cifer · rivalidade entre Espadas']},
    shinji:{equipment:['Sakanade · Zanpakuto','Máscara Hollow'],relationships:['Hiyori Sarugaki · colega Visored','Ichigo Kurosaki · aliado e ex-subordinado','Aizen · antigo subordinado e antagonista']},
    zenitsu:{equipment:['Espada Nichirin','Habilidade auditiva aguçada'],relationships:['Tanjiro Kamado · companheiro','Inosuke Hashibira · companheiro','Nezuko Kamado · interesse afetivo','Jigoro Kuwajima · mestre']},
    inosuke:{equipment:['Duas espadas Nichirin serrilhadas','Máscara de javali'],relationships:['Tanjiro Kamado · companheiro','Zenitsu Agatsuma · companheiro','Kanao Tsuyuri · aliada']},
    orihime:{equipment:['Shun Shun Rikka · seis espíritos','Presilhas de cabelo que abrigam seu poder'],relationships:['Ichigo Kurosaki · amigo e interesse afetivo','Tatsuki Arisawa · melhor amiga','Yasutora Sado · amigo','Uryu Ishida · aliado']},
    nami:{equipment:['Clima-Tact','Sorcery Clima-Tact'],relationships:['Monkey D. Luffy · capitão','Roronoa Zoro · companheiro','Sanji · companheiro','Nojiko · irmã adotiva','Bellemere · mãe adotiva']},
    aki:{equipment:['Contrato com o Demônio da Raposa','Contrato com o Demônio da Maldição','Contrato com o Demônio do Futuro'],relationships:['Denji · parceiro de equipe','Power · parceira de equipe','Himeno · antiga parceira','Makima · superior']}
  };
  const soundtrackCatalog = {
    'Jujutsu Kaisen': [
      {id:'6y4GYuZszeXNOXuBFsJlos',title:'Kaikai Kitan',artist:'Eve',kind:'Opening 1'},
      {id:'0GWNtMohuYUEHVZ40tcnHF',title:'SPECIALZ',artist:'King Gnu',kind:'Opening 4'},
      {id:'7tL8VoLHJJy58DEwt5AaH7',title:'more than words',artist:'Hitsujibungaku',kind:'Ending 2'}
    ],
    'Attack on Titan': [
      {id:'70p3HYq9iHZisJqpDmWd1U',title:'Guren no Yumiya',artist:'Linked Horizon',kind:'Opening 1'},
      {id:'5uraJqtCBvLpwt3VeomZdq',title:'Shinzo wo Sasageyo!',artist:'Linked Horizon',kind:'Opening 3'},
      {id:'3KhwEuqLNjHfsKaBDo1yVh',title:'Boku no Sensou',artist:'Shinsei Kamattechan',kind:'Opening 6'}
    ],
    'Berserk': [
      {id:'0cE2BdA7i9KjeRmIFr7JbX',title:'BERSERK -Forces-',artist:'Susumu Hirasawa',kind:'Soundtrack'},
      {id:'7Lqlxhkf9URNZbRKoN99BG',title:'Ghosts',artist:'Susumu Hirasawa',kind:'Soundtrack'},
      {id:'7EH1cRZGjl2DXM4zk7t0h8',title:'Tell Me Why',artist:'Daniel Grimsby',kind:'Cover'}
    ],
    'Chainsaw Man': [
      {id:'5ktOhXvLj7mdQmAVdEA7OJ',title:'KICK BACK -ANIME edit',artist:'Kenshi Yonezu',kind:'Opening'},
      {id:'2rPGAb7hyUXBN6gfMpXVLs',title:'Deep down',artist:'Aimer',kind:'Ending'}
    ],
    'Demon Slayer': [
      {id:'2tsLlVimy76AMvExz49PmL',title:'Gurenge -TV ver.-',artist:'LiSA',kind:'Opening'},
      {id:'1acwOlcOCrr0AxdyMS8fEm',title:'from the edge',artist:'FictionJunction, LiSA',kind:'Ending'}
    ],
    'Bleach': [
      {id:'5Gd0Ge0KuIDF34HF0X2CYX',title:'D-tecnoLife',artist:'UVERworld',kind:'Opening 2'},
      {id:'19TLId1I6D0SBJmh3rKqUX',title:'Asterisk (From Bleach)',artist:'Anime Kei',kind:'Opening · versão alternativa'}
    ],
    'One Piece': [
      {id:'1PdWDLJNk040dkuXoLLE2F',title:'We Are!',artist:'Hiroshi Kitadani',kind:'Opening 1'},
      {id:'2dA9mXOUIsKWBZNesDGqvm',title:'We Go!',artist:'Hiroshi Kitadani',kind:'Opening 15'},
      {id:'0ha46Ys3mcKluzXLVNvxGB',title:'Fight Together',artist:'Berioska',kind:'Opening 14 · cover'}
    ],
    'Nanatsu no Taizai': [
      {id:'6DfPmQyFN5DD06PkdOtJGx',title:'Seven Deadly Sins',artist:'MAN WITH A MISSION',kind:'Opening 1'},
      {id:'6c3yCaY09UIRJj2v5acK2a',title:'Netsujou no Spectrum',artist:'Berioska',kind:'Opening 1 · cover'},
      {id:'0FQONBRH20K6I5VcivXEQ3',title:'ROB THE FRONTIER',artist:'UVERworld',kind:'Opening 3'}
    ]
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const query = 'query ($search: String) { Character(search: $search) { id name { full native } image { large } description(asHtml: false) gender age dateOfBirth { year month day } bloodType siteUrl media(perPage: 5, sort: POPULARITY_DESC, type: ANIME) { nodes { title { romaji english } siteUrl } } } }';

  async function fetchAniList(person) {
    if (memoryCache.has(person.id)) return memoryCache.get(person.id);
    const promise = fetch(API, {
      method:'POST',
      headers:{'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({query,variables:{search:person.name}})
    }).then(async response => {
      if (!response.ok) throw new Error('AniList respondeu com HTTP ' + response.status);
      const payload = await response.json();
      if (payload.errors?.length) throw new Error(payload.errors[0].message || 'Falha na consulta AniList');
      const result = payload.data?.Character || null;
      if (result?.name?.full && result.name.full.toLowerCase() !== person.name.toLowerCase()) {
        const returned = result.name.full.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
        const requested = person.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
        if (!returned.includes(requested) && !requested.includes(returned)) return null;
      }
      return result;
    });
    memoryCache.set(person.id,promise);
    try { return await promise; } catch(error) { memoryCache.delete(person.id); throw error; }
  }
  function tabButton(id,label,active) {
    return '<button type="button" class="breed-profile-tab'+(active?' is-active':'')+'" data-profile-tab="'+id+'" role="tab" aria-selected="'+(active?'true':'false')+'">'+label+'</button>';
  }
  function infoList(items,empty) {
    const valid=Array.isArray(items)?items.filter(Boolean):[];
    return valid.length?'<ul class="breed-profile-list">'+valid.map(item=>'<li>'+escape(item)+'</li>').join('')+'</ul>':'<p class="breed-profile-empty">'+empty+'</p>';
  }
  function renderTab(person,tab,ani) {
    if(tab==='overview') return '<section class="breed-profile-section"><h3>Apresentação</h3><p>'+escape(person.summary)+'</p></section>'+(ani?.description?'<section class="breed-profile-section"><h3>Descrição complementar · AniList</h3><p>'+escape(ani.description.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim())+'</p></section>':'');
    if(tab==='profile') {
      const media=ani?.media?.nodes||[];
      return '<section class="breed-profile-section"><h3>Identidade</h3><p><b>Nome:</b> '+escape(ani?.name?.full||person.name)+'</p><p><b>Anime:</b> '+escape(person.anime)+'</p><p><b>Gênero:</b> '+escape(ani?.gender||'Não informado')+'</p><p><b>Idade:</b> '+escape(ani?.age||'Não informada')+'</p><p><b>Aniversário:</b> '+escape([ani?.dateOfBirth?.day,ani?.dateOfBirth?.month,ani?.dateOfBirth?.year].filter(Boolean).join('/')||'Não informado')+'</p><p><b>Tipo sanguíneo:</b> '+escape(ani?.bloodType||'Não informado')+'</p></section>'+(ani?.image?.large?'<figure class="breed-anilist-reference"><img src="'+escape(ani.image.large)+'" alt="Imagem complementar do AniList" loading="lazy"><figcaption>Imagem complementar · AniList. A arte principal do BREED foi preservada.</figcaption></figure>':'')+'<section class="breed-profile-section"><h3>Obras relacionadas</h3>'+infoList(media.map(item=>item.title?.english||item.title?.romaji).filter(Boolean),'Nenhuma obra relacionada retornada.')+'</section>'+(ani?.siteUrl?'<a class="breed-anilist-link" href="'+escape(ani.siteUrl)+'" target="_blank" rel="noopener noreferrer">Ver ficha no AniList ↗</a>':'');
    }
    if(tab==='abilities') return '<section class="breed-profile-section"><h3>Habilidades e técnicas</h3><div class="breed-profile-skills">'+(person.abilities||[]).map(skill=>'<span class="breed-profile-skill">'+escape(skill)+'</span>').join('')+'</div></section>';
    if(tab==='equipment') return '<section class="breed-profile-section"><h3>Armas e equipamentos</h3>'+infoList(person.equipment||editorialDetails[person.id]?.equipment,'Equipamentos específicos ainda não foram cadastrados para este personagem.')+'</section>';
    if(tab==='status') return '<section class="breed-profile-section"><h3>Status de combate</h3>'+infoList(person.status,'Os atributos editoriais BREED ainda não foram revisados para este personagem.')+'<p class="breed-profile-note">Quando publicados, estes indicadores serão avaliações editoriais do BREED, não estatísticas oficiais do anime.</p></section>';
    if(tab==='relationships') return '<section class="breed-profile-section"><h3>Relações</h3>'+infoList(person.relationships||editorialDetails[person.id]?.relationships,'Relações de aliados, rivais e familiares ainda não foram cadastradas.')+'</section>';
    if(tab==='quotes') return '<section class="breed-profile-section"><h3>Frases marcantes</h3>'+infoList(person.quotes,'Ainda não há frases revisadas neste dossiê.')+'</section>';
    if(tab==='voice') {
      const clips=(voiceLibrary[person.id]||[]).filter(item=>item&&item.src).slice(0,8);
      return '<section class="breed-profile-section"><h3>VOICE · Biblioteca de falas</h3>'+(clips.length?'<p class="breed-profile-note">Áudio independente do player principal.</p><div class="breed-voice-list">'+clips.map((clip,index)=>'<div class="breed-voice-row"><div><b>'+escape(clip.title||'Gravação '+(index+1))+'</b><small>'+escape(clip.language||'Idioma não identificado')+' · '+escape(clip.kind||'Fala')+'</small></div><audio controls preload="none" src="'+escape(clip.src)+'"></audio></div>').join('')+'</div>':'<p class="breed-profile-empty">Ainda não há gravações verificadas cadastradas para este personagem.</p>')+'</section>';
    }
    if(tab==='soundtrack') {
      const tracks=soundtrackCatalog[person.anime]||[];
      const first=tracks[0];
      const trackRows=tracks.map((track,index)=>'<button type="button" class="breed-soundtrack-row'+(index===0?' is-active':'')+'" data-soundtrack-select="'+index+'"><div><b>'+escape(track.title)+'</b><small>'+escape(track.artist)+' · '+escape(track.kind)+'</small></div><span aria-hidden="true">▶</span></button>').join('');
      const player=first?'<div class="breed-soundtrack-player" data-soundtrack-player data-soundtrack-anime="'+escape(person.anime)+'" data-soundtrack-index="0"><iframe title="Spotify · '+escape(first.title)+'" src="https://open.spotify.com/embed/track/'+escape(first.id)+'?utm_source=generator&theme=0" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe><div class="breed-soundtrack-controls"><button type="button" data-soundtrack-step="-1" aria-label="Faixa anterior" '+(tracks.length<2?'disabled':'')+'>⏮</button><span data-soundtrack-current>'+escape(first.title)+' · '+escape(first.artist)+' ('+escape(first.kind)+')</span><button type="button" data-soundtrack-step="1" aria-label="Próxima faixa" '+(tracks.length<2?'disabled':'')+'>⏭</button></div><div class="breed-soundtrack-list">'+trackRows+'</div></div>':'<p class="breed-profile-empty">Ainda não há faixas Spotify confirmadas para este anime.</p>';
      return '<section class="breed-profile-section"><h3>SOUNDTRACK · '+escape(person.anime)+'</h3><p class="breed-profile-note">Selecione uma faixa para carregá-la no player oficial do Spotify. A reprodução é independente do player principal do BREED.</p>'+player+'</section>';
    }
    return '';
  }
  function enhanceProfile(dialog,person) {
    const root=dialog.querySelector('.breed-profile-content');
    if(!root||root.dataset.enhanced==='true') return;
    root.dataset.enhanced='true';
    const hasVoice=(voiceLibrary[person.id]||[]).some(item=>item?.src);
    root.innerHTML='<span class="breed-section-kicker">'+escape(person.anime)+'</span><h2>'+escape(person.name)+'</h2><p class="breed-profile-group">'+escape(person.group)+'</p><div class="breed-profile-tabs" role="tablist" aria-label="Categorias do personagem">'+tabButton('overview','OVERVIEW',true)+tabButton('profile','PROFILE')+tabButton('abilities','ABILITIES')+tabButton('equipment','EQUIPMENT')+tabButton('status','STATUS')+tabButton('relationships','RELATIONSHIPS')+tabButton('quotes','QUOTES')+(hasVoice?tabButton('voice','VOICE'):'')+tabButton('soundtrack','SOUNDTRACK')+'</div><div class="breed-profile-tab-content" data-profile-content>'+renderTab(person,'overview',null)+'</div><div class="breed-profile-footer">DOSSIÊ EDITORIAL · BREED MULTIVERSO</div>';
    const content=root.querySelector('[data-profile-content]');
    root.dataset.anilistLoading='true';
    const current=content.querySelector('.breed-profile-section');
    if(current) current.insertAdjacentHTML('beforeend','<p class="breed-profile-note" data-anilist-loading>Consultando dados complementares…</p>');
    fetchAniList(person).then(ani=>{
      root._breedAni=ani;
      const active=root.querySelector('[data-profile-tab].is-active')?.dataset.profileTab||'overview';
      content.innerHTML=renderTab(person,active,ani);
    }).catch(()=>{
      const note=content.querySelector('[data-anilist-loading]');
      if(note) note.textContent='Dados AniList indisponíveis no momento. O dossiê BREED continua disponível.';
    }).finally(()=>{root.dataset.anilistLoading='false';});
  }
  document.addEventListener('click',event=>{
    const card=event.target.closest('[data-breed-character]');
    if(card) {
      const person=(window.BREED_MULTIVERSO_DATA||[]).find(item=>item.id===card.dataset.breedCharacter);
      if(!person)return;
      window.__breedActiveCharacter=person;
      document.querySelectorAll('.breed-voice-row audio').forEach(item=>item.pause());
      const dialog=document.getElementById('breed-multiverso-dialog');
      if(!dialog)return;
      const observer=new MutationObserver(()=>{
        const root=dialog.querySelector('.breed-profile-content');
        if(root&&!root.dataset.enhanced){observer.disconnect();enhanceProfile(dialog,person);}
      });
      observer.observe(dialog,{childList:true,subtree:true});
      return;
    }
    const tab=event.target.closest('[data-profile-tab]');
    if(tab) {
      const root=tab.closest('.breed-profile-content'),person=window.__breedActiveCharacter;
      if(!root||!person)return;
      root.querySelectorAll('[data-profile-tab]').forEach(button=>{const active=button===tab;button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));});
      const panel=root.querySelector('[data-profile-content]');
      if(panel)panel.innerHTML=renderTab(person,tab.dataset.profileTab,root._breedAni||null);
    }
    const dialogBackdrop = event.target.closest('#breed-multiverso-dialog');
    if(event.target.closest('.breed-multiverse-dialog-close') || (dialogBackdrop && event.target===dialogBackdrop)) document.querySelectorAll('.breed-voice-row audio').forEach(item=>item.pause());
    const soundtrackStep=event.target.closest('[data-soundtrack-step]');
    const soundtrackSelect=event.target.closest('[data-soundtrack-select]');
    if(soundtrackStep||soundtrackSelect) {
      const control=soundtrackStep||soundtrackSelect;
      const player=control.closest('[data-soundtrack-player]');
      const anime=player?.dataset.soundtrackAnime,tracks=soundtrackCatalog[anime]||[];
      if(player&&tracks.length) {
        const current=Number(player.dataset.soundtrackIndex||0);
        const next=soundtrackSelect?Number(soundtrackSelect.dataset.soundtrackSelect):(current+Number(soundtrackStep.dataset.soundtrackStep)+tracks.length)%tracks.length;
        if(Number.isInteger(next)&&next>=0&&next<tracks.length) {
          player.dataset.soundtrackIndex=String(next);
          const track=tracks[next],frame=player.querySelector('iframe'),label=player.querySelector('[data-soundtrack-current]');
          if(frame)frame.src='https://open.spotify.com/embed/track/'+encodeURIComponent(track.id)+'?utm_source=generator&theme=0';
          if(label)label.textContent=track.title+' · '+track.artist+' ('+track.kind+')';
          player.querySelectorAll('[data-soundtrack-select]').forEach(button=>button.classList.toggle('is-active',Number(button.dataset.soundtrackSelect)===next));
        }
      }
    }
    const voice=event.target.closest('.breed-voice-row audio');
    if(voice)document.querySelectorAll('.breed-voice-row audio').forEach(item=>{if(item!==voice)item.pause();});
  });
  document.getElementById('breed-multiverso-dialog')?.addEventListener('close',()=>document.querySelectorAll('.breed-voice-row audio').forEach(item=>item.pause()));
})();