const dealsBody = document.getElementById('dealsBody');
const statusText = document.getElementById('statusText');
const searchInput = document.getElementById('searchInput');
const filterBtns = document.querySelectorAll('.filter-btn');
const storeSelect = document.getElementById('storeSelect');
const sortSelect = document.getElementById('sortSelect');
const gameModal = document.getElementById('gameModal');
const modalTitle = document.getElementById('modalTitle');
const modalBody = document.getElementById('modalBody');
const closeModal = document.getElementById('closeModal');

let currentDiscount = 0;
let currentStoreId = '';
let currentSort = 'relevance';
let searchTimeout = null;

function formatPrice(cents) {
  if (cents === 0) return 'GRÁTIS';
  return `$${(cents / 100).toFixed(2)}`;
}

function renderRows(items) {
  if (!items || items.length === 0) {
    dealsBody.innerHTML = '<tr><td colspan="6" class="empty">Nenhuma oferta encontrada.</td></tr>';
    return;
  }

  dealsBody.innerHTML = items
    .map((item) => {
      const hasSlug = Boolean(item.slug);
      const titleHtml = hasSlug
        ? `<a class="game-link" data-slug="${item.slug}">${item.title}</a>`
        : `<span>${item.title}</span>`;

      const normalHtml = item.normalPriceCents ? formatPrice(item.normalPriceCents) : '—';
      const discountHtml =
        item.discountPercent !== undefined ? `<span class="badge">-${item.discountPercent}%</span>` : '—';

      return `
        <tr>
          <td>
            <div class="game-cell">
              <img class="game-thumb" src="${item.thumbUrl || ''}" alt="" loading="lazy" />
              ${titleHtml}
            </div>
          </td>
          <td>${item.storeName || 'CheapShark'}</td>
          <td class="num strike">${normalHtml}</td>
          <td class="num price-now">${formatPrice(item.priceCents)}</td>
          <td class="num">${discountHtml}</td>
          <td class="num">
            <a class="buy-link" href="${item.dealUrl}" target="_blank" rel="noopener">Abrir</a>
          </td>
        </tr>
      `;
    })
    .join('');

  document.querySelectorAll('.game-link').forEach((el) => {
    el.addEventListener('click', () => openGameModal(el.dataset.slug));
  });
}

async function loadStores() {
  try {
    const res = await fetch('/api/stores');
    const json = await res.json();
    json.data.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name;
      storeSelect.appendChild(opt);
    });
  } catch (err) {
    console.error('Erro ao carregar lojas', err);
  }
}

async function loadDeals() {
  statusText.textContent = 'Atualizando...';
  try {
    const params = new URLSearchParams({
      limit: '60',
      minDiscount: String(currentDiscount),
      sortBy: currentSort,
    });
    if (currentStoreId) params.set('storeId', currentStoreId);

    const res = await fetch(`/api/deals?${params.toString()}`);
    const json = await res.json();
    renderRows(json.data);
    statusText.textContent = `${json.count} ofertas • Cache 30s`;
  } catch (err) {
    statusText.textContent = 'Erro ao carregar';
  }
}

async function runSearch(query) {
  statusText.textContent = `Buscando "${query}"...`;
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
    const json = await res.json();
    renderRows(json.results);
    statusText.textContent = `${json.results.length} resultados (${json.source})`;
  } catch (err) {
    statusText.textContent = 'Erro na busca';
  }
}

function buildHistorySvg(history) {
  if (!history || history.length === 0) return '<p>Sem histórico registrado ainda.</p>';

  const points = [...history].reverse();
  const prices = points.map((p) => p.priceCents);
  const min = Math.min(...prices);
  const max = Math.max(...prices, min + 1);
  const width = 560;
  const height = 120;

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? width / 2 : (idx / (points.length - 1)) * (width - 20) + 10;
    const y = height - 10 - ((p.priceCents - min) / (max - min)) * (height - 20);
    return `${x},${y}`;
  });

  return `
    <svg class="history-svg" viewBox="0 0 ${width} ${height}">
      <polyline fill="none" stroke="#00e599" stroke-width="2" points="${coords.join(' ')}" />
    </svg>
    <p style="color: var(--muted); font-size: 12px; margin-top: 6px;">
      Menor: ${formatPrice(min)} • Maior: ${formatPrice(max)} (${points.length} registros)
    </p>
  `;
}

async function openGameModal(slug) {
  modalTitle.textContent = 'Carregando...';
  modalBody.innerHTML = '';
  gameModal.showModal();

  const res = await fetch(`/api/games/${encodeURIComponent(slug)}`);
  const { data } = await res.json();

  modalTitle.textContent = data.title;
  const storesHtml = data.currentPrices
    .map((p) => `<div>${p.storeName}: <strong class="price-now">${formatPrice(p.priceCents)}</strong> (-${p.discountPercent}%)</div>`)
    .join('');

  modalBody.innerHTML = `
    <div style="margin-bottom: 12px;">${storesHtml}</div>
    <strong>Histórico de Preços</strong>
    ${buildHistorySvg(data.history)}
  `;
}

filterBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    filterBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentDiscount = Number(btn.dataset.discount);
    searchInput.value = '';
    loadDeals();
  });
});

searchInput.addEventListener('input', (e) => {
  clearTimeout(searchTimeout);
  const q = e.target.value.trim();
  if (q.length === 0) {
    loadDeals();
    return;
  }
  if (q.length < 2) return;
  searchTimeout = setTimeout(() => runSearch(q), 350);
});

storeSelect.addEventListener('change', (e) => {
  currentStoreId = e.target.value;
  searchInput.value = '';
  loadDeals();
});

sortSelect.addEventListener('change', (e) => {
  currentSort = e.target.value;
  searchInput.value = '';
  loadDeals();
});

closeModal.addEventListener('click', () => gameModal.close());
loadStores();
loadDeals();
