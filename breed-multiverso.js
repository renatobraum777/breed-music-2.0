(() => {
  'use strict';
  const characters = window.BREED_MULTIVERSO_DATA || [];
  // id, nome, anime, rank, modelo, kanji, afiliação, técnicas, status, sinopse
  const DOSSIERS = new Map([["gojo", "Satoru Gojo", "Jujutsu Kaisen", "S", "dossier", "五条悟", "Tokyo Jujutsu High", "Limitless, Six Eyes, Unlimited Void", "99,98,100", "O feiticeiro jujutsu mais forte de sua era e professor na Escola Técnica de Tóquio. Herdeiro do Ilimitado e dos Seis Olhos, Gojo distorce o espaço ao redor, torna quase impossível tocá-lo e libera o Vazio Ilimitado com confiança absoluta."], ["luffy", "Monkey D. Luffy", "One Piece", "S", "hud", "ルフィ", "Straw Hat Pirates", "Gear 5, Haki, Gomu Gomu", "98,97,94", "O capitão do Chapéu de Palha busca o tesouro lendário One Piece para se tornar o Rei dos Piratas. Ao despertar a fruta Nika, ele conquista a liberdade do Gear 5, rindo e moldando a realidade como um guerreiro da libertação."], ["zoro", "Roronoa Zoro", "One Piece", "S", "hero", "ゾロ", "Straw Hat Pirates", "Santoryu, Haki, Black Blades", "95,97,92", "Imediato dos Chapéus de Palha e mestre do estilo de Três Espadas. Determinado a cumprir a promessa de se tornar o maior espadachim do mundo, Zoro enfrenta ferimentos mortais com pura resiliência e a força de suas lâminas."], ["ichigo", "Ichigo Kurosaki", "Bleach", "S", "hud", "黒崎一護", "Substitute Shinigami", "Zangetsu, Bankai, Mugetsu", "99,99,95", "O Shinigami Substituto que desafiou o próprio destino para proteger os amigos e o mundo espiritual. Na forma Dangai, ele se funde à sua Zanpakutō e sacrifica os próprios poderes para liberar o lendário Mugetsu."], ["guts", "Guts", "Berserk", "S", "dossier", "ガッツ", "Black Swordsman", "Dragon Slayer, Berserker Armor", "99,100,96", "O Espadachim Negro que desafia a causalidade, demônios e a própria Armadura Berserker. Empunhando a Matadora de Dragões com força sobre-humana e ódio forjado no sangue, Guts faz de cada cicatriz uma prova de resistência."], ["levi", "Levi Ackerman", "Attack on Titan", "S", "dossier", "リヴァイ", "Survey Corps", "ODM Gear, Ackerman Blood", "97,99,94", "O capitão mais forte da Tropa de Exploração e a elite da humanidade contra os Titãs. Com precisão cirúrgica, reflexos absurdos e frieza calculada, Levi elimina ameaças colossais enquanto carrega o peso das perdas."], ["zaraki", "Kenpachi Zaraki", "Bleach", "S", "hud", "更木剣八", "11th Division", "Nozarashi, Spiritual Pressure", "97,99,90", "O implacável capitão da 11ª Divisão vive puramente pelo prazer do combate extremo. Sem técnicas refinadas, ele usa força bruta e uma pressão espiritual absurda, contida por um tapa-olho para prolongar suas batalhas."], ["meliodas", "Meliodas", "The Seven Deadly Sins", "S", "hud", "メリオダス", "Seven Deadly Sins", "Full Counter, Hellblaze", "98,98,95", "O capitão dos Sete Pecados Capitais e antigo líder dos Dez Mandamentos, marcado pela imortalidade. Com ar sereno e humor leve, ele libera chamas negras e o Full Counter para devolver ataques mágicos com potência brutal."], ["denji", "Denji", "Chainsaw Man", "S", "hero", "デンジ", "Public Safety", "Chainsaw Devil, Regeneration", "92,94,91", "Após fundir o coração com o demônio Pochita, Denji ganha o poder de transformar partes do corpo em motosserras letais. Como Caçador de Demônios, ele luta para realizar desejos simples em um mundo brutal e imprevisível."], ["ace", "Portgas D. Ace", "One Piece", "A", "hud", "エース", "Whitebeard Pirates", "Mera Mera, Haki", "88,89,82", "O carismático comandante da 2ª Divisão do Barba Branca e irmão juramentado de Luffy. Usuário da Mera Mera no Mi, Ace domina chamas devastadoras com lealdade inabalável e deixa um legado que impulsiona seus companheiros."], ["doflamingo", "Donquixote Doflamingo", "One Piece", "A", "hero", "ドフラミンゴ", "Donquixote Family", "Ito Ito, Conqueror Haki", "89,88,86", "O cruel ex-Shichibukai e governante de Dressrosa, conhecido como Demônio Celestial. Com a Ito Ito no Mi, manipula fios cortantes para controlar pessoas como marionetes, retalhar inimigos e planar entre as nuvens."], ["grimmjow", "Grimmjow Jaegerjaquez", "Bleach", "A", "hero", "グリムジョー", "Espada #6", "Pantera, Cero", "86,89,82", "O feroz 6º Espada do exército de Aizen é movido pelo desejo insaciável de lutar e provar que é o predador supremo. Ao liberar a Pantera, torna-se uma besta ágil e impiedosa que quer derrotar Ichigo a qualquer custo."], ["shinji", "Shinji Hirako", "Bleach", "A", "dossier", "平子真子", "Visored / 5th Division", "Sakanade, Hollow Mask", "85,84,83", "Capitão da 5ª Divisão e líder dos Visored, Shinji inverte a percepção e os sentidos dos adversários com sua Zanpakutō Sakanade. De humor ácido e estilo irreverente, controla com perfeição a máscara Hollow em batalha."], ["zenitsu", "Zenitsu Agatsuma", "Demon Slayer", "A", "hero", "善逸", "Demon Slayer Corps", "Thunder Breathing", "84,89,80", "Caçador de Demônios marcado pelo medo constante, mas letal quando o instinto assume o controle durante o sono. Especialista na Respiração do Trovão, concentra todo o poder em um único corte na velocidade do raio."], ["inosuke", "Inosuke Hashibira", "Demon Slayer", "B", "hud", "伊之助", "Demon Slayer Corps", "Beast Breathing", "76,79,74", "Criado por javalis nas montanhas, Inosuke inventou sozinho a Respiração da Fera. Com duas espadas serradas e a máscara de javali, compensa a falta de etiqueta com instinto selvagem, flexibilidade e ferocidade."], ["orihime", "Orihime Inoue", "Bleach", "B", "dossier", "井上織姫", "Karakura Town", "Shun Shun Rikka", "74,70,79", "Com o poder dos Shun Shun Rikka, Orihime consegue rejeitar acontecimentos e ferimentos, curando aliados e criando barreiras. Sua imensa compaixão e a vontade de proteger os amigos a tornam um apoio vital em batalha."], ["nami", "Nami", "One Piece", "B", "hero", "ナミ", "Straw Hat Pirates", "Clima-Tact, Navigation", "75,74,70", "A navegadora dos Chapéus de Palha prevê mudanças no clima com precisão impressionante. Com o Clima-Tact, transforma raios e miragens em armas, enquanto persegue o sonho de desenhar o mapa de todos os mares do mundo."]].map(row => [row[0], row]));
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const art = (id, type) => `assets/multiverso/${id}-${type}.webp`;

  function cardMarkup(p) {
    const has = DOSSIERS.has(p.id);
    return `<article class="breed-multiverse-card-wrap" style="--character-accent:${esc(p.accent)}">
      <button type="button" class="breed-multiverse-card${has ? ' has-art' : ''}" data-breed-character="${esc(p.id)}" aria-label="Abrir dossiê de ${esc(p.name)}">
        <span class="breed-multiverse-card-art">
          ${has ? `<img class="breed-multiverse-card-art-image" src="${art(p.id, 'card')}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : ''}
          <span class="breed-multiverse-card-art-fallback" aria-hidden="true">${esc(p.initials)}</span>
        </span>
        <span class="breed-multiverse-card-copy">
          <small>${esc(p.anime)}</small>
          <strong>${esc(p.name)}</strong>
          <span class="breed-multiverse-card-image-hint">ABRIR DOSSIÊ <b>↗</b></span>
        </span>
      </button>
    </article>`;
  }

  window.BREED_MULTIVERSO_RENDER = () => `<section class="section-block breed-multiverse-section" aria-label="Multiverso BREED MUSIC">
      <div class="breed-multiverse-heading">
        <div><span class="breed-section-kicker">BREED MUSIC · MULTIVERSO</span>
          <h2>Personagens em destaque</h2>
          <p>Explore os dossiês, as histórias e as técnicas de cada universo.</p></div>
        <span class="breed-multiverse-count">${characters.length} DOSSIÊS</span>
      </div>
      <div class="breed-multiverse-grid">${characters.map(cardMarkup).join('')}</div>
    </section>`;

  // id: [classe, posição, grupo, técnicas] (grupo e técnicas só para quem não tem ficha)
  const INFO = {gojo:['Special Grade Sorcerer','Teacher'],luffy:['Emperor of the Sea','Captain'],zoro:['Swordsman','First Mate'],ichigo:['Substitute Shinigami','Protector of Karakura'],guts:['Black Swordsman','Former Raiders Commander'],levi:['Captain','Special Operations Squad'],zaraki:['Kenpachi','11th Division Captain'],meliodas:["Dragon's Sin of Wrath",'Captain'],denji:['Devil Hybrid','Devil Hunter'],ace:['Pirate','2nd Division Commander'],doflamingo:['Former Warlord of the Sea','Family Boss'],grimmjow:['Arrancar','Sexta Espada'],shinji:['Visored','5th Division Captain'],zenitsu:['Thunder Breathing User','Demon Slayer'],inosuke:['Beast Breathing User','Demon Slayer'],orihime:['Healer / Defender','Support'],nami:['Navigator','Navigator of the crew'],
    aki:['Devil Hunter','Devil Contractor','Public Safety','Fox Devil, Curse Devil, Future Devil'],megumi:['Jujutsu Sorcerer','Student','Tokyo Jujutsu High','Ten Shadows, Divine Dogs, Chimera Shadow Garden'],aizen:['Former Shinigami Captain','Arrancar Leader','Arrancar Army','Kyoka Suigetsu, Hado, Hogyoku']};

  const facts = rows => `<dl>${rows.filter(r => r[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;

  // quantidade de falas por personagem: assets/multiverso/voices/<id>/voice-N.mp3
  const VOICES = {"aizen": 4, "ichigo": 7, "luffy": 6, "orihime": 2, "shinji": 6, "grimmjow": 6, "zoro": 4};
  const voice = new Audio();
  let voiceButton = null;
  const nativePlay = HTMLMediaElement.prototype.play;
  const sounding = new Set();
  // voz e música nunca tocam juntas
  HTMLMediaElement.prototype.play = function (...args) {
    if (this === voice) sounding.forEach(m => m.pause());
    else { sounding.add(this); voice.pause(); }
    return nativePlay.apply(this, args);
  };
  const paint = playing => {
    if (!voiceButton) return;
    voiceButton.classList.toggle('on', playing);
    voiceButton.firstElementChild.textContent = playing ? '❚❚' : '▶';
  };
  voice.addEventListener('play', () => paint(true));
  voice.addEventListener('pause', () => paint(false));
  voice.addEventListener('timeupdate', () => voiceButton?.style.setProperty('--p', voice.currentTime / voice.duration || 0));
  function toggleVoice(button) {
    if (button === voiceButton && !voice.paused) return voice.pause();
    if (button !== voiceButton) {
      paint(false);
      voiceButton?.style.setProperty('--p', 0);
      voiceButton = button;
      voice.src = button.dataset.voice;
    }
    voice.play().catch(() => paint(false));
  }

  function dossierMarkup(p) {
    const [role, position, ownGroup, ownSkills] = INFO[p.id] || [];
    const row = DOSSIERS.get(p.id);
    const [, , , rank, , kanji, group, skills, stats, synopsis] = row || [];
    const tabs = ['ABOUT', 'AFFILIATION', 'STATUS', 'SKILLS', ...(VOICES[p.id] ? ['VOICE'] : [])];
    const list = row ? skills.split(', ') : ownSkills ? ownSkills.split(', ') : (p.abilities || []);
    const short = row ? synopsis : String(p.summary || '').split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.');
    return `<button type="button" class="mv-x" aria-label="Fechar dossiê">×</button>
      ${row ? `<div class="mv-bg" style="background-image:url(${art(p.id, 'bg')})"></div>` : ''}
      <div class="mv-kanji" aria-hidden="true">${esc(kanji || p.initials)}</div>
      <nav>${tabs.map((t, i) => `<button type="button" data-mvtab="${t}" class="${i ? '' : 'on'}">${t}</button>`).join('')}</nav>
      ${row ? `<img class="mv-front" src="${art(p.id, 'front')}" alt="${esc(p.name)}">` : `<span class="mv-front mv-missing">${esc(p.initials)}</span>`}
      <section>${rank ? `<div class="mv-rank"><b>${rank}</b> RANK</div>` : ''}<small>${esc(p.anime)}</small><h2>${esc(p.name)}</h2>
        <p data-pane="ABOUT">${esc(short)}</p>
        <div data-pane="AFFILIATION" hidden>${facts([['ANIME', p.anime], ['GROUP', group || ownGroup || p.group]])}</div>
        <div data-pane="STATUS" hidden>${facts([['RANK', rank], ['CLASS', role], ['POSITION', position]])}${row ? ['PWR', 'ATK', 'DEF'].map((n, i) => { const v = stats.split(',')[i]; return `<label>${n} ${v}<i><u style="width:${v}%"></u></i></label>`; }).join('') : ''}</div>
        <div data-pane="SKILLS" hidden>${list.map(x => `<em>◆ ${esc(x)}</em>`).join('')}</div>
        ${VOICES[p.id] ? `<div data-pane="VOICE" class="mv-voices" hidden>${Array.from({ length: VOICES[p.id] }, (_, i) => `<button type="button" class="mv-voice" data-voice="assets/multiverso/voices/${p.id}/voice-${i + 1}.mp3"><span>▶</span> Voice ${i + 1}</button>`).join('')}</div>` : ''}</section>`;
  }

  let request = 0;
  async function openDossier(p) {
    let d = document.getElementById('mv');
    if (!d) { d = document.body.appendChild(document.createElement('dialog')); d.id = 'mv'; d.addEventListener('close', () => voice.pause()); }
    const current = ++request;
    const row = DOSSIERS.get(p.id);
    if (row) await Promise.all(['front', 'bg'].map(type => { const i = new Image(); i.src = art(p.id, type); return i.decode().catch(() => {}); }));
    if (current !== request || d.open) return;
    d.className = row ? `mv-${row[4]} rank-${row[3]}` : 'mv-dossier';
    d.setAttribute('aria-label', `Dossiê de ${p.name}`);
    d.style.setProperty('--tint', p.accent);
    d.innerHTML = dossierMarkup(p);
    d.showModal();
  }

  document.addEventListener('click', event => {
    const card = event.target.closest('[data-breed-character]');
    if (card) {
      const person = characters.find(c => c.id === card.dataset.breedCharacter);
      if (person) openDossier(person);
      return;
    }
    const d = document.getElementById('mv');
    if (!d?.open || !d.contains(event.target)) return;
    const clip = event.target.closest('[data-voice]');
    if (clip) return toggleVoice(clip);
    const tab = event.target.closest('[data-mvtab]');
    if (tab) {
      if (tab.dataset.mvtab !== 'VOICE') voice.pause();
      d.querySelectorAll('[data-mvtab]').forEach(b => b.classList.toggle('on', b === tab));
      d.querySelectorAll('[data-pane]').forEach(x => { x.hidden = x.dataset.pane !== tab.dataset.mvtab; });
    } else if (event.target.closest('.mv-x')) d.close();
    else if (event.target === d && event.clientX) {
      const r = d.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) d.close();
    }
  });
})();
