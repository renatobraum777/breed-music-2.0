(function () {
  'use strict';

  const API_BASE = (window.BREED_CONFIG && window.BREED_CONFIG.API_BASE_URL) || '';
  const PAGE_SIZE = 24;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }

  function makeUrl(path, params) {
    const url = new URL(API_BASE + path, window.location.origin);
    Object.keys(params || {}).forEach(function (key) {
      if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
        url.searchParams.set(key, params[key]);
      }
    });
    return url.toString();
  }

  function cardMarkup(item) {
    const title = escapeHtml(item.title || 'Álbum sem título');
    const thumb = item.thumbnail_url ? escapeHtml(item.thumbnail_url) : '';
    const count = Number.isFinite(Number(item.item_count)) ? Number(item.item_count) : null;
    return '<button class="breed-private-card" type="button" data-album-id="' +
      escapeHtml(item.id || '') + '">' +
      '<span class="breed-private-card-art">' +
      (thumb ? '<img loading="lazy" src="' + thumb + '" alt="" referrerpolicy="no-referrer">' : '<span>BREED</span>') +
      '</span><span class="breed-private-card-copy"><strong>' + title + '</strong>' +
      (count === null ? '' : '<small>' + count + ' itens</small>') +
      '</span></button>';
  }

  function mount(root, options) {
    if (!root) throw new Error('Elemento raiz do BREED PRIVATE não encontrado.');
    const settings = options || {};
    let query = '';
    let page = 1;
    let activeTab = 'recent';
    let busy = false;

    root.innerHTML =
      '<section class="breed-private-shell" aria-label="BREED PRIVATE">' +
        '<header class="breed-private-heading"><div><span class="breed-private-kicker">ÁREA PESSOAL</span>' +
        '<h2>BREED <em>PRIVATE</em></h2><p>Seu espaço privado de pesquisa e álbuns.</p></div>' +
        '<span class="breed-private-lock">ACESSO PRIVADO</span></header>' +
        '<form class="breed-private-search" id="breed-private-search">' +
          '<label class="sr-only" for="breed-private-query">Pesquisar conteúdo</label>' +
          '<input id="breed-private-query" type="search" maxlength="160" autocomplete="off" ' +
          'placeholder="Pesquisar por termos ou tags...">' +
          '<button type="submit">Pesquisar</button></form>' +
        '<nav class="breed-private-tabs" aria-label="Organizar resultados">' +
          '<button type="button" data-tab="recent" class="is-active">Recentes</button>' +
          '<button type="button" data-tab="popular">Populares</button>' +
          '<button type="button" data-tab="related">Relacionados</button></nav>' +
        '<div class="breed-private-related" id="breed-private-related" hidden></div>' +
        '<div class="breed-private-status" id="breed-private-status" role="status">Aguardando pesquisa.</div>' +
        '<div class="breed-private-grid" id="breed-private-grid"></div>' +
        '<nav class="breed-private-pagination" id="breed-private-pagination" aria-label="Páginas"></nav>' +
        '<section class="breed-private-album" id="breed-private-album" hidden aria-live="polite"></section>' +
      '</section>';

    const form = root.querySelector('#breed-private-search');
    const input = root.querySelector('#breed-private-query');
    const status = root.querySelector('#breed-private-status');
    const grid = root.querySelector('#breed-private-grid');
    const pagination = root.querySelector('#breed-private-pagination');
    const related = root.querySelector('#breed-private-related');
    const album = root.querySelector('#breed-private-album');

    async function request(path, params) {
      const response = await fetch(makeUrl(path, params), {
        method: 'GET',
        credentials: 'include',
        headers: { 'accept': 'application/json' }
      });
      if (response.status === 401) throw new Error('Sua sessão privada expirou. Entre novamente.');
      if (!response.ok) throw new Error('Não foi possível carregar os resultados (' + response.status + ').');
      return response.json();
    }

    function showRelated(tags) {
      const values = Array.isArray(tags) ? tags.slice(0, 12) : [];
      related.hidden = values.length === 0;
      related.innerHTML = values.map(function (tag) {
        const value = typeof tag === 'string' ? tag : tag.label;
        return '<button type="button" data-related="' + escapeHtml(value || '') + '">' +
          escapeHtml(value || '') + '</button>';
      }).join('');
    }

    async function search(nextPage) {
      if (busy) return;
      page = nextPage || 1;
      busy = true;
      status.textContent = 'Pesquisando...';
      grid.innerHTML = '';
      pagination.innerHTML = '';
      album.hidden = true;
      try {
        const data = await request('/api/private/search', {
          q: query,
          sort: activeTab,
          page: page,
          limit: PAGE_SIZE
        });
        const items = Array.isArray(data.items) ? data.items : [];
        grid.innerHTML = items.map(cardMarkup).join('');
        status.textContent = items.length ? (data.total == null ? items.length + ' resultados' : data.total + ' resultados') : 'Nenhum resultado encontrado.';
        showRelated(data.related_tags || data.related_searches);
        const totalPages = Math.max(1, Number(data.total_pages) || 1);
        if (totalPages > 1) {
          pagination.innerHTML =
            '<button type="button" data-page="' + Math.max(1, page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>Anterior</button>' +
            '<span>Página ' + page + ' de ' + totalPages + '</span>' +
            '<button type="button" data-page="' + Math.min(totalPages, page + 1) + '"' + (page >= totalPages ? ' disabled' : '') + '>Próxima</button>';
        }
      } catch (error) {
        status.textContent = error.message || 'Falha na pesquisa.';
      } finally {
        busy = false;
      }
    }

    async function openAlbum(id) {
      if (!id) return;
      album.hidden = false;
      album.innerHTML = '<p class="breed-private-status">Carregando álbum...</p>';
      try {
        const data = await request('/api/private/albums/' + encodeURIComponent(id));
        const media = Array.isArray(data.items) ? data.items : [];
        album.innerHTML =
          '<div class="breed-private-album-heading"><div><span class="breed-private-kicker">ÁLBUM</span>' +
          '<h3>' + escapeHtml(data.title || 'Álbum') + '</h3></div>' +
          '<button type="button" data-close-album>Fechar</button></div>' +
          '<div class="breed-private-media-grid">' +
          media.map(function (item) {
            const src = escapeHtml(item.embed_url || item.thumbnail_url || '');
            return '<article class="breed-private-media">' +
              (item.embed_url ? '<iframe src="' + src + '" loading="lazy" allowfullscreen referrerpolicy="no-referrer" title="Mídia do álbum"></iframe>' :
                (item.thumbnail_url ? '<img src="' + escapeHtml(item.thumbnail_url) + '" loading="lazy" alt="">' : '<span>Prévia indisponível</span>')) +
              '</article>';
          }).join('') + '</div>';
        album.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (error) {
        album.innerHTML = '<p class="breed-private-status">' + escapeHtml(error.message || 'Não foi possível abrir o álbum.') + '</p>';
      }
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      query = input.value.trim();
      search(1);
    });

    root.addEventListener('click', function (event) {
      const tab = event.target.closest('[data-tab]');
      if (tab) {
        activeTab = tab.dataset.tab;
        root.querySelectorAll('[data-tab]').forEach(function (node) {
          node.classList.toggle('is-active', node === tab);
        });
        if (query) search(1);
        return;
      }
      const relatedButton = event.target.closest('[data-related]');
      if (relatedButton) {
        input.value = relatedButton.dataset.related || '';
        query = input.value.trim();
        search(1);
        return;
      }
      const pageButton = event.target.closest('[data-page]');
      if (pageButton && !pageButton.disabled) {
        search(Number(pageButton.dataset.page));
        return;
      }
      const card = event.target.closest('[data-album-id]');
      if (card) {
        openAlbum(card.dataset.albumId);
        return;
      }
      if (event.target.closest('[data-close-album]')) {
        album.hidden = true;
        album.innerHTML = '';
      }
    });

    if (settings.initialQuery) {
      input.value = settings.initialQuery;
      query = settings.initialQuery;
      search(1);
    }
    return {
      search: function (value) { input.value = value || ''; query = input.value.trim(); return search(1); },
      destroy: function () { root.innerHTML = ''; }
    };
  }

  window.BreedPrivate = { mount: mount };
})();
