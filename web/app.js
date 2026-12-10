const dealsList = document.getElementById('dealsList');
const statusText = document.getElementById('statusText');
const searchInput = document.getElementById('searchInput');
const storePills = document.querySelectorAll('.pill');
const discountPills = document.querySelectorAll('.d-pill');
const storeSelect = document.getElementById('storeSelect');
const sortSelect = document.getElementById('sortSelect');
const currencySelect = document.getElementById('currencySelect');
const themeToggle = document.getElementById('themeToggle');
const detailTitle = document.getElementById('detailTitle');
const detailSubtitle = document.getElementById('detailSubtitle');
const detailBody = document.getElementById('detailBody');

let currentDiscount = 0;
let currentStoreId = '';
let currentSort = 'relevance';
let currentCurrency = localStorage.getItem('gr_currency') || 'BRL';
let lastDeals = [];
let searchTimeout = null;

const USD_TO_BRL = 5.8;
currencySelect.value = currentCurrency;

// Tema Claro / Escuro persistente
const savedTheme = localStorage.getItem('gr_theme') || 'light';
document.documentElement.setAttribute('data-theme', savedTheme);

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('gr_theme', next);
});

function formatPrice(cents) {
  if (cents === 0) return 'GRÁTIS';
  const usd = cents / 100;
  if (currentCurrency === 'BRL') {
    return `R$ ${(usd * USD_TO_BRL).toFixed(2).replace('.', ',')}`;
  }
  return `$${usd.toFixed(2)}`;
}

function renderRows(items) {
  if (!items || items.length === 0) {
    dealsList.innerHTML = '<div class="empty-state">Nenhuma oferta encontrada.</div>';
    return;
  }

  dealsList.innerHTML = items
    .map((item) => {
      const normalHtml = item.normalPriceCents ? `<span class="price-old">${formatPrice(item.normalPriceCents)}</span>` : '';
      const discountHtml =
        item.discountPercent !== undefined ? `<span class="badge">-${item.discountPercent}%</span>` : '';

      return `
        <div class="deal-row">
          <div class="deal-main">
            <img class="deal-thumb" src="${item.thumbUrl || ''}" alt="" loading="lazy" />
            <div class="deal-info">
              <div class="deal-title" data-slug="${item.slug || ''}">${item.title}</div>
              <div class="deal-store">${item.storeName || 'PC Store'}</div>
            </div>
          </div>
          <div class="deal-prices">
            ${normalHtml}
            <span class="price-now">${formatPrice(item.priceCents)}</span>
            ${discountHtml}
          </div>
          <a class="open-btn" href="${item.dealUrl}" target="_blank" rel="noopener">Abrir</a>
        </div>
      `;
    })
    .join('');

  document.querySelectorAll('.deal-title').forEach((el) => {
    if (el.dataset.slug) {
      el.addEventListener('click', () => loadGameDetails(el.dataset.slug));
    }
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
    lastDeals = json.data;
    renderRows(lastDeals);
    statusText.textContent = 'Ofertas ativas';
  } catch (err) {
    statusText.textContent = 'Erro ao carregar';
  }
}

async function runSearch(query) {
  statusText.textContent = `Buscando "${query}"...`;
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
    const json = await res.json();
    lastDeals = json.results;
    renderRows(lastDeals);
    statusText.textContent = 'Ofertas ativas';
  } catch (err) {
    statusText.textContent = 'Erro na busca';
  }
}

function buildHistorySvg(history) {
  if (!history || history.length === 0) return '<p class="detail-subtitle">Sem histórico registrado ainda.</p>';

  const points = [...history].reverse();
  const prices = points.map((p) => p.priceCents);
  const min = Math.min(...prices);
  const max = Math.max(...prices, min + 1);
  const width = 300;
  const height = 110;

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? width / 2 : (idx / (points.length - 1)) * (width - 20) + 10;
    const y = height - 10 - ((p.priceCents - min) / (max - min)) * (height - 20);
    return `${x},${y}`;
  });

  return `
    <svg class="history-svg" viewBox="0 0 ${width} ${height}">
      <polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${coords.join(' ')}" />
    </svg>
    <p class="detail-subtitle" style="margin-top: 8px;">
      Menor: ${formatPrice(min)} &bull; Maior: ${formatPrice(max)} (${points.length} registros)
    </p>
  `;
}

async function loadGameDetails(slug) {
  detailTitle.textContent = 'Carregando...';
  detailSubtitle.textContent = '';
  detailBody.innerHTML = '';

  const res = await fetch(`/api/games/${encodeURIComponent(slug)}`);
  const { data } = await res.json();

  detailTitle.textContent = data.title;
  detailSubtitle.textContent = `${data.currentPrices.length} loja(s) monitorada(s)`;

  const storesHtml = data.currentPrices
    .map(
      (p) => `
      <div class="store-price-item">
        <span>${p.storeName}</span>
        <strong>${formatPrice(p.priceCents)} (-${p.discountPercent}%)</strong>
      </div>`
    )
    .join('');

  detailBody.innerHTML = `
    <div style="margin-bottom: 16px;">${storesHtml}</div>
    <strong style="font-size: 12px; text-transform: uppercase; color: var(--muted);">Tendência de Preço</strong>
    ${buildHistorySvg(data.history)}
  `;
}

storePills.forEach((btn) => {
  btn.addEventListener('click', () => {
    storePills.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentStoreId = btn.dataset.store;
    storeSelect.value = currentStoreId;
    searchInput.value = '';
    loadDeals();
  });
});

discountPills.forEach((btn) => {
  btn.addEventListener('click', () => {
    discountPills.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentDiscount = Number(btn.dataset.discount);
    searchInput.value = '';
    loadDeals();
  });
});

storeSelect.addEventListener('change', (e) => {
  currentStoreId = e.target.value;
  storePills.forEach((b) => b.classList.toggle('active', b.dataset.store === currentStoreId));
  searchInput.value = '';
  loadDeals();
});

sortSelect.addEventListener('change', (e) => {
  currentSort = e.target.value;
  searchInput.value = '';
  loadDeals();
});

currencySelect.addEventListener('change', (e) => {
  currentCurrency = e.target.value;
  localStorage.setItem('gr_currency', currentCurrency);
  renderRows(lastDeals);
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

loadStores();
loadDeals();
