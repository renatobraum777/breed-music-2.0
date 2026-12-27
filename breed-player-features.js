(() => {
  'use strict';
  const api = window.BREED_MUSIC_API;
  if (!api || !api.audio) return;
  const audio = api.audio;
  let timerId = null;
  let timerInterval = null;
  let timerEndsAt = 0;
  let endOfTrack = false;

  const sleepButton = document.createElement('button');
  sleepButton.type = 'button';
  sleepButton.className = 'breed-sleep-trigger';
  sleepButton.textContent = '◷';
  sleepButton.setAttribute('aria-label', 'Temporizador de sono');
  sleepButton.title = 'Sleep Timer';
  sleepButton.dataset.breedSleepToggle = 'true';

  const sleepPanel = document.createElement('div');
  sleepPanel.className = 'breed-sleep-panel';
  sleepPanel.hidden = true;
  sleepPanel.innerHTML = '<strong>Sleep Timer</strong><p>Parar a reprodução em:</p><div class="breed-sleep-options"><button data-sleep-minutes="15">15 min</button><button data-sleep-minutes="30">30 min</button><button data-sleep-minutes="45">45 min</button><button data-sleep-minutes="60">60 min</button><button data-sleep-end="true">Fim da faixa</button></div><p class="breed-sleep-status" aria-live="polite">Nenhum temporizador ativo.</p><button class="breed-sleep-cancel" data-sleep-cancel="true" disabled>Cancelar timer</button>';
  const playerTools = document.querySelector('.player-tools');
  if (playerTools) {
    playerTools.append(sleepButton, sleepPanel);
    sleepButton.addEventListener('click', () => { sleepPanel.hidden = !sleepPanel.hidden; });
  }

  function stopTimer(message) {
    if (timerId) clearTimeout(timerId);
    if (timerInterval) clearInterval(timerInterval);
    timerId = timerInterval = null;
    timerEndsAt = 0;
    endOfTrack = false;
    const status = sleepPanel.querySelector('.breed-sleep-status');
    const cancel = sleepPanel.querySelector('[data-sleep-cancel]');
    if (status) status.textContent = message || 'Nenhum temporizador ativo.';
    if (cancel) cancel.disabled = true;
    sleepButton.classList.remove('is-active');
  }
  function pauseForTimer() {
    audio.pause();
    stopTimer('Reprodução pausada pelo Sleep Timer.');
  }
  function startTimer(minutes) {
    stopTimer();
    endOfTrack = false;
    timerEndsAt = Date.now() + minutes * 60000;
    timerId = setTimeout(pauseForTimer, minutes * 60000);
    const status = sleepPanel.querySelector('.breed-sleep-status');
    const cancel = sleepPanel.querySelector('[data-sleep-cancel]');
    if (cancel) cancel.disabled = false;
    sleepButton.classList.add('is-active');
    const update = () => {
      const left = Math.max(0, timerEndsAt - Date.now());
      if (status) status.textContent = 'A reprodução será pausada em ' + Math.ceil(left / 60000) + ' min.';
    };
    update();
    timerInterval = setInterval(update, 1000);
  }
  sleepPanel.addEventListener('click', event => {
    const minutes = event.target.closest('[data-sleep-minutes]');
    if (minutes) {
      if (!audio.src) { api.notify('Escolha uma faixa publicada antes de ativar o Sleep Timer.'); return; }
      startTimer(Number(minutes.dataset.sleepMinutes));
      sleepPanel.hidden = false;
      return;
    }
    if (event.target.closest('[data-sleep-end]')) {
      if (!audio.src) { api.notify('Escolha uma faixa publicada antes de ativar o Sleep Timer.'); return; }
      stopTimer();
      endOfTrack = true;
      const status = sleepPanel.querySelector('.breed-sleep-status');
      const cancel = sleepPanel.querySelector('[data-sleep-cancel]');
      if (status) status.textContent = 'A reprodução será pausada ao fim desta faixa.';
      if (cancel) cancel.disabled = false;
      sleepButton.classList.add('is-active');
      return;
    }
    if (event.target.closest('[data-sleep-cancel]')) stopTimer('Temporizador cancelado.');
  });
  audio.addEventListener('timeupdate', () => {
    if (endOfTrack && Number.isFinite(audio.duration) && audio.duration - audio.currentTime <= 0.35) pauseForTimer();
  });

  const vibeRules = [
    {id:'batalha',name:'Batalha',emoji:'⚔',test:/batalha|guerra|luta|combate|guerreiro|assassino|kill|rage|berserk|madara|akatsuki|hashira|tit[aã]|sukuna|gojo|zoro|kenpachi|thor|kratos/i},
    {id:'sombria',name:'Sombria',emoji:'🌑',test:/dark|sombr|morte|death|dem[oô]nio|terror|vil[aã]o|aizen|itachi|obito|pain|chainsaw|berserk|hollow/i},
    {id:'sad',name:'Sad',emoji:'🌧',test:/sad|triste|saudade|solid[aã]o|l[aá]grima|dor|despedida|morte|luto|nostalgia|vazio|melancolia/i},
    {id:'epica',name:'Épica',emoji:'✦',test:/[eé]pico|epic|lend[aá]rio|lenda|destino|her[oó]i|rei|rainha|deus|divino|final|awakening|rise|ascens[aã]o/i},
    {id:'motivacional',name:'Motivacional',emoji:'🔥',test:/supera|vit[oó]ria|vencer|for[cç]a|motiv|sonho|conquista|nunca desist|determina[cç][aã]o|resili[eê]ncia|protagonista/i},
    {id:'romance',name:'Romance',emoji:'♡',test:/amor|romance|cora[cç][aã]o|paix[aã]o|恋|love|casal|beijo/i},
    {id:'relax',name:'Relax',emoji:'☾',test:/calma|relax|paz|tranquil|lofi|lo-fi|chill|sleep|dormir|sereno|ac[uú]stico/i},
    {id:'humor',name:'Humor',emoji:'☻',test:/com[eé]dia|engra[cç]ad|zoeira|meme|par[oó]dia|piada|idiota|baka/i},
    {id:'funk',name:'Funk',emoji:'♫',test:/funk|mandel[aã]o|automotivo|150bpm|150 bpm|baile/i}
  ];
  function classify(song) {
    const source = [song.title, song.artist, song.description, ...(song.tags || [])].join(' ');
    const matches = vibeRules.filter(rule => rule.test.test(source)).map(rule => rule.id);
    return matches.length ? matches : ['geral'];
  }
  const vibeArtwork = {
    batalha: 'assets/multiverso/zaraki-card.webp',
    sombria: 'assets/multiverso/guts-card.webp',
    sad: 'assets/multiverso/ichigo-card.webp',
    epica: 'assets/multiverso/ace-card.webp',
    motivacional: 'assets/multiverso/meliodas-card.webp',
    romance: 'assets/multiverso/orihime-card.webp',
    relax: 'assets/multiverso/levi-card.webp',
    humor: 'assets/multiverso/denji-card.webp',
    funk: 'assets/multiverso/inosuke-card.webp',
    geral: 'assets/multiverso/luffy-card.webp'
  };
  const vibeSection = document.createElement('section');
  vibeSection.className = 'section-block breed-vibe-section';
  vibeSection.innerHTML = '<div class="breed-vibe-heading"><div><span class="breed-section-kicker">BREED MUSIC · SMART SHUFFLE</span><h2>Shuffle por vibe</h2><p>Escolha o clima e deixe o BREED selecionar a próxima sequência.</p></div></div><div class="breed-vibe-grid"></div>';
  function renderVibes() {
    const grid = vibeSection.querySelector('.breed-vibe-grid');
    if (!grid) return;
    const tracks = api.getCatalog().filter(song => song && song.audio_url && song.status === 'published');
    const grouped = new Map();
    for (const song of tracks) for (const id of classify(song)) {
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id).push(song);
    }
    const visibleRules = vibeRules.filter(rule => grouped.has(rule.id));
    if (grouped.has('geral')) visibleRules.push({id:'geral',name:'Geral',emoji:'♫'});
    grid.innerHTML = visibleRules.length ? visibleRules.map(rule => {
      const count = grouped.get(rule.id).length;
      const artwork = vibeArtwork[rule.id] || vibeArtwork.geral;
      return '<button type="button" class="breed-vibe-card" data-vibe-play="' + rule.id + '" style="--vibe-art:url(\'' + artwork + '\')"><span>' + rule.emoji + '</span><strong>' + rule.name + '</strong><small>' + count + ' faixa(s)</small><b>TOCAR VIBE ↗</b></button>';
    }).join('') : '<p class="breed-vibe-empty">As vibes aparecem aqui quando houver faixas publicadas com áudio no catálogo.</p>';
  }
  vibeSection.addEventListener('click', event => {
    const button = event.target.closest('[data-vibe-play]');
    if (!button) return;
    const id = button.dataset.vibePlay;
    const tracks = api.getCatalog().filter(song => song && song.audio_url && song.status === 'published' && classify(song).includes(id));
    if (!tracks.length) return;
    for (let i = tracks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
    }
    api.playTrack(tracks[0].id, tracks.map(song => song.id));
  });
  const appView = document.getElementById('app-view');
  if (appView) {
    const attachVibes = () => {
      const home = appView.querySelector('.breed-most-played-section');
      if (home && !home.parentNode.querySelector('.breed-vibe-section')) {
        home.before(vibeSection);
        renderVibes();
      }
    };
    attachVibes();
    const observer = new MutationObserver(attachVibes);
    observer.observe(appView, {childList:true,subtree:true});
  }
})();