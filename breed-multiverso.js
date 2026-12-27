(() => {
  'use strict';

  const characters = window.BREED_MULTIVERSO_DATA || [];
  const API = 'https://graphql.anilist.co';
  const imageCache = new Map();
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[char]));

  function normalized(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  async function characterImage(person) {
    if (person.artUrl) return person.artUrl;
    if (imageCache.has(person.id)) return imageCache.get(person.id);
    const pending = fetch(API, {
      method: 'POST',
      headers: {'Content-Type':'application/json','Accept':'application/json'},
      body: JSON.stringify({
        query: 'query ($search: String) { Character(search: $search) { name { full } image { large } } }',
        variables: {search: person.name}
      })
    }).then(async response => {
      if (!response.ok) throw new Error('AniList indisponível');
      const payload = await response.json();
      const result = payload.data?.Character;
      const returned = normalized(result?.name?.full);
      const requested = normalized(person.name);
      if (!result?.image?.large || (!returned.includes(requested) && !requested.includes(returned))) return '';
      return result.image.large;
    }).catch(() => '');
    imageCache.set(person.id, pending);
    return pending;
  }

  function cardMarkup(person) {
    return `<article class="breed-multiverse-card-wrap" style="--character-accent:${escapeHtml(person.accent)}">
      <button type="button" class="breed-multiverse-card" data-breed-character="${escapeHtml(person.id)}" aria-label="Abrir dossiê de ${escapeHtml(person.name)}">
        <span class="breed-multiverse-card-art">
          <img class="breed-multiverse-card-art-image" data-character-image="${escapeHtml(person.id)}" alt="${escapeHtml(person.name)}" loading="lazy" decoding="async">
          <span class="breed-multiverse-card-art-fallback" aria-hidden="true">${escapeHtml(person.initials)}</span>
        </span>
        <span class="breed-multiverse-card-copy">
          <small>${escapeHtml(person.anime)}</small>
          <strong>${escapeHtml(person.name)}</strong>
          <span class="breed-multiverse-card-image-hint">ABRIR DOSSIÊ <b>↗</b></span>
        </span>
      </button>
    </article>`;
  }

  function dialogMarkup() {
    return `<dialog class="breed-multiverse-dialog" id="breed-multiverse-dialog" aria-label="Dossiê de personagem">
      <button class="breed-multiverse-dialog-close" type="button" data-breed-dialog-close aria-label="Fechar dossiê">×</button>
      <div class="breed-multiverse-dialog-body" data-breed-dialog-body></div>
    </dialog>`;
  }

  function renderCards() {
    return `<section class="section-block breed-multiverse-section" aria-label="Multiverso BREED MUSIC">
      <div class="breed-multiverse-heading">
        <div><span class="breed-section-kicker">BREED MUSIC · MULTIVERSO</span>
          <h2>Personagens em destaque</h2>
          <p>Explore os dossiês, as histórias e as técnicas de cada universo.</p></div>
        <span class="breed-multiverse-count">${characters.length} DOSSIÊS</span>
      </div>
      <div class="breed-multiverse-grid">${characters.map(cardMarkup).join('')}</div>
      ${dialogMarkup()}
    </section>`;
  }

  function profileMarkup(person) {
    const skills = (person.abilities || []).map(skill => `<span class="breed-profile-skill">${escapeHtml(skill)}</span>`).join('');
    return `<article class="breed-profile" style="--character-accent:${escapeHtml(person.accent)}">
      <div class="breed-profile-art">
        <img class="breed-profile-art-image" data-profile-image="${escapeHtml(person.id)}" alt="${escapeHtml(person.name)}" decoding="async">
        <div class="breed-profile-art-overlay">
          <span>BREED MUSIC</span>
          <strong>${escapeHtml(person.name)}</strong>
          <small>${escapeHtml(person.anime)} · CHARACTER ARCHIVE</small>
        </div>
      </div>
      <div class="breed-profile-content">
        <span class="breed-section-kicker">${escapeHtml(person.anime)}</span>
        <h2>${escapeHtml(person.name)}</h2>
        <p class="breed-profile-group">${escapeHtml(person.group)}</p>
        <section class="breed-profile-section"><h3>Apresentação</h3><p>${escapeHtml(person.summary)}</p></section>
        <section class="breed-profile-section"><h3>Técnicas e destaques</h3><div class="breed-profile-skills">${skills}</div></section>
        <div class="breed-profile-footer">DOSSIÊ EDITORIAL · BREED MULTIVERSO</div>
      </div>
    </article>`;
  }

  async function applyCharacterImage(person, dialog) {
    const url = await characterImage(person);
    if (!url) return;

    const cardImage = document.querySelector('[data-character-image="' + CSS.escape(person.id) + '"]');
    const profileImage = dialog?.querySelector('[data-profile-image="' + CSS.escape(person.id) + '"]');
    const preload = new Image();

    preload.onload = () => {
      if (cardImage) {
        cardImage.src = url;
        cardImage.closest('.breed-multiverse-card')?.classList.add('has-art');
      }
      if (profileImage) profileImage.src = url;
    };
    preload.onerror = () => {
      // Mantém o monograma visível quando a imagem externa falhar.
    };
    preload.src = url;
  }

  function observeCardImages() {
    const images = document.querySelectorAll('[data-character-image]');
    if (!('IntersectionObserver' in window)) {
      images.forEach(image => {
        const person = characters.find(item => item.id === image.dataset.characterImage);
        if (person) applyCharacterImage(person, null);
      });
      return;
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        const person = characters.find(item => item.id === entry.target.dataset.characterImage);
        if (person) applyCharacterImage(person, null);
      });
    }, {rootMargin:'240px'});
    images.forEach(image => observer.observe(image));
  }

  document.addEventListener('click', event => {
    const card = event.target.closest('[data-breed-character]');
    if (card) {
      const person = characters.find(item => item.id === card.dataset.breedCharacter);
      const dialog = document.getElementById('breed-multiverse-dialog');
      const body = dialog?.querySelector('[data-breed-dialog-body]');
      if (!person || !dialog || !body) return;
      window.__breedActiveCharacter = person;
      document.querySelectorAll('.breed-voice-row audio').forEach(item => item.pause());
      body.innerHTML = profileMarkup(person);
      applyCharacterImage(person, dialog);
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      return;
    }

    if (event.target.closest('[data-breed-dialog-close]')) {
      const dialog = document.getElementById('breed-multiverse-dialog');
      if (dialog?.open) dialog.close();
      else dialog?.removeAttribute('open');
    }
  });

  document.addEventListener('click', event => {
    const dialog = event.target.closest('#breed-multiverse-dialog');
    if (dialog && event.target === dialog && dialog.open) dialog.close();
  });

  document.addEventListener('close', event => {
    if (event.target?.id === 'breed-multiverse-dialog') {
      document.querySelectorAll('.breed-voice-row audio').forEach(item => item.pause());
    }
  }, true);

  const originalRender = renderCards;
  window.BREED_MULTIVERSO_RENDER = function() {
    const markup = originalRender();
    requestAnimationFrame(observeCardImages);
    return markup;
  };
})();