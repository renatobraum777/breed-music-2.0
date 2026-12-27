(() => {
  'use strict';
  const characters = window.BREED_MULTIVERSO_DATA || [];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[char]));

  function cardMarkup(person) {
    const style = `--character-accent:${person.accent}`;
    const art = person.artClass ? person.artClass : 'breed-art-placeholder';
    const image = person.artUrl
      ? `<img class="breed-multiverse-card-art-image" src="${escapeHtml(person.artUrl)}" alt="" loading="lazy" decoding="async">`
      : '';
    return `<button type="button" class="breed-multiverse-card ${art}" data-breed-character="${person.id}" style="${style}" aria-haspopup="dialog">
      ${image}
      <span class="breed-multiverse-card-monogram" aria-hidden="true">${escapeHtml(person.initials)}</span>
      <span class="breed-multiverse-card-copy">
        <small>${escapeHtml(person.anime)}</small>
        <strong>${escapeHtml(person.name)}</strong>
        <span class="breed-multiverse-card-open">VER DOSSIÊ <b>↗</b></span>
      </span>
    </button>`;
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
    const skills = person.abilities.map(skill => `<span class="breed-profile-skill">${escapeHtml(skill)}</span>`).join('');
    return `<article class="breed-profile" style="--character-accent:${person.accent}">
      <div class="breed-profile-art ${person.artClass || 'breed-art-placeholder'}">
        ${person.artUrl
          ? `<img class="breed-profile-art-image" src="${escapeHtml(person.artUrl)}" alt="${escapeHtml(person.name)}" decoding="async">`
          : `<span class="breed-profile-art-mark">${escapeHtml(person.initials)}</span>`}
        <small>BREED MUSIC · CHARACTER FILE</small>
      </div>
      <div class="breed-profile-content">
        <span class="breed-section-kicker">${escapeHtml(person.anime)}</span>
        <h2>${escapeHtml(person.name)}</h2>
        <p class="breed-profile-group">${escapeHtml(person.group)}</p>
        <section class="breed-profile-section"><h3>Sinopse</h3><p>${escapeHtml(person.summary)}</p></section>
        <section class="breed-profile-section"><h3>Técnicas e destaques</h3><div class="breed-profile-skills">${skills}</div></section>
        <div class="breed-profile-footer">DOSSIÊ EDITORIAL · BREED MULTIVERSO</div>
      </div>
    </article>`;
  }

  document.addEventListener('click', event => {
    const card = event.target.closest('[data-breed-character]');
    if (card) {
      const person = characters.find(item => item.id === card.dataset.breedCharacter);
      const dialog = document.getElementById('breed-multiverse-dialog');
      const body = dialog?.querySelector('[data-breed-dialog-body]');
      if (!person || !dialog || !body) return;
      body.innerHTML = profileMarkup(person);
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

  window.BREED_MULTIVERSO_RENDER = renderCards;
})();
