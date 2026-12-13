const STORAGE_KEY = 'clubelocal_brasil_v13';
const DEFAULT_ADMIN_HASH = 'c34e626d4707c07901f98a6379f67e1d1c8480e79b2235b25951633722b7d7b8'; // SHA-256 de 88196209

const QR_THEMES = [
  { name: 'Rubi Neon', bg: '#16070d', fg: '#ff2e63', border: '#c81d4e' },
  { name: 'Ouro & Obsidiana', bg: '#11100d', fg: '#f5b041', border: '#d48817' },
  { name: 'Esmeralda Urbana', bg: '#071711', fg: '#2ecc71', border: '#1e9e54' },
  { name: 'Safira Elétrica', bg: '#081021', fg: '#38bdf8', border: '#0284c7' },
  { name: 'Ametista Pop', bg: '#160b24', fg: '#c084fc', border: '#9333ea' },
  { name: 'Coral Solar', bg: '#1f0d0a', fg: '#fb7185', border: '#e11d48' }
];

let state = loadState();
let authMode = 'login';
let adminUnlocked = false;
let adminAttempts = 0;
let adminLockUntil = 0;
let currentCheckoutItemId = null;
let currentQrThemeIndex = 0;

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) return JSON.parse(saved);
  return {
    store: {
      name: 'Empório & Sabores da Praça',
      desc: 'Ofertas exclusivas para retirada no balcão ou agendamento local com código de 4 dígitos.',
      address: 'Av. Brasil, 450 - Centro',
      plan: 'free'
    },
    items: [
      {
        id: 'itm-1',
        type: 'Produto',
        title: 'Combo Café Especial + 4 Pães de Queijo',
        oldPrice: 24.0,
        newPrice: 16.9,
        stock: 15,
        status: 'published',
        img: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80'
      },
      {
        id: 'itm-2',
        type: 'Serviço',
        title: 'Corte Masculino + Barba Express',
        oldPrice: 65.0,
        newPrice: 45.0,
        stock: 8,
        status: 'published',
        img: 'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=600&q=80'
      }
    ],
    orders: [],
    reviews: [],
    users: [],
    currentUser: null,
    adminHash: DEFAULT_ADMIN_HASH,
    clicks: { storeViews: 1, mapClicks: 0, vitrineInteractions: 0 },
    logs: ['Sistema ClubeLocal Brasil inicializado.']
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function addLog(text) {
  const time = new Date().toLocaleString('pt-BR');
  state.logs.unshift(`[${time}] ${text}`);
  if (state.logs.length > 80) state.logs.pop();
  saveState();
}

async function sha256(str) {
  const buf = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function formatBRL(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/* ==================== NAVEGAÇÃO ==================== */
function switchView(viewName) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`view-${viewName}`).classList.add('active');
  document.querySelector(`.tab-btn[data-view="${viewName}"]`).classList.add('active');

  if (viewName === 'vitrine') {
    state.clicks.storeViews++;
    saveState();
    renderVitrine();
    renderReviews();
  } else if (viewName === 'vendedor') {
    renderSellerPanel();
  } else if (viewName === 'conta') {
    renderAccountView();
  } else if (viewName === 'admin' && adminUnlocked) {
    renderAdminDashboard();
  }
}

/* ==================== VITRINE & CLIENTE ==================== */
function renderVitrine() {
  document.getElementById('store-display-name').textContent = state.store.name;
  document.getElementById('store-display-desc').textContent = state.store.desc;
  document.getElementById('store-display-address').textContent = `📍 ${state.store.address}`;

  const q = document.getElementById('search-input').value.toLowerCase();
  const typeFilter = document.getElementById('filter-type').value;
  const grid = document.getElementById('vitrine-grid');

  const filtered = state.items.filter(item => {
    if (item.status !== 'published') return false;
    if (typeFilter !== 'todos' && item.type !== typeFilter) return false;
    return item.title.toLowerCase().includes(q);
  });

  if (!filtered.length) {
    grid.innerHTML = '<p class="muted">Nenhuma oferta publicada encontrada para este filtro.</p>';
    return;
  }

  grid.innerHTML = filtered
    .map(item => {
      const economy = Math.max(0, item.oldPrice - item.newPrice);
      const pct = item.oldPrice > 0 ? Math.round((economy / item.oldPrice) * 100) : 0;
      const soldOut = item.stock <= 0;
      return `
        <article class="offer-card">
          <img class="offer-img" src="${item.img || 'https://via.placeholder.com/400x200/26121a/ffffff?text=ClubeLocal'}" alt="${item.title}" />
          <div class="offer-body">
            <div class="offer-tags">
              <span class="tag-type">${item.type} • ${item.stock} disp.</span>
              <span class="tag-off">-${pct}% OFF</span>
            </div>
            <h4>${item.title}</h4>
            <div class="price-box">
              <div class="old-price">De ${formatBRL(item.oldPrice)}</div>
              <div class="new-price">${formatBRL(item.newPrice)}</div>
              <div class="save-text">Você economiza ${formatBRL(economy)}</div>
            </div>
            <button class="btn-primary" ${soldOut ? 'disabled' : ''} onclick="openCheckout('${item.id}')">
              ${soldOut ? 'Esgotado' : 'Garantir Desconto'}
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

function openStoreMap() {
  state.clicks.mapClicks++;
  saveState();
  const query = encodeURIComponent(state.store.address);
  window.open(`https://www.google.com/maps/search/?api=1&query=${query}`, '_blank');
}

function openCheckout(itemId) {
  state.clicks.vitrineInteractions++;
  saveState();

  const item = state.items.find(i => i.id === itemId);
  if (!item || item.stock <= 0) return;

  if (state.store.plan === 'free' && state.orders.length >= 10) {
    alert('Esta loja atingiu o limite de 10 pedidos do Plano Inicial Gratuito.');
    return;
  }

  currentCheckoutItemId = itemId;
  document.getElementById('modal-item-title').textContent = item.title;
  document.getElementById('modal-item-price').textContent = `Valor com desconto: ${formatBRL(item.newPrice)}`;

  if (state.currentUser) {
    document.getElementById('chk-name').value = state.currentUser.name;
    document.getElementById('chk-email').value = state.currentUser.email;
  }

  document.getElementById('checkout-modal').classList.add('open');
}

function confirmCheckout(e) {
  e.preventDefault();
  const item = state.items.find(i => i.id === currentCheckoutItemId);
  if (!item || item.stock <= 0) return;

  const customerName = document.getElementById('chk-name').value.trim();
  const customerEmail = document.getElementById('chk-email').value.trim();
  const method = document.getElementById('chk-method').value;
  const code = Math.floor(1000 + Math.random() * 9000).toString();

  item.stock -= 1;
  const order = {
    id: 'ord-' + Date.now(),
    code,
    itemTitle: item.title,
    amount: item.newPrice,
    customerName,
    customerEmail,
    method,
    createdAt: new Date().toLocaleString('pt-BR')
  };

  state.orders.unshift(order);
  addLog(`Pedido #${code} (${item.title} - ${formatBRL(item.newPrice)}) por ${customerName} via ${method}.`);
  closeModal('checkout-modal');
  renderVitrine();
  alert(`Reserva confirmada!\nSeu código de 4 dígitos para retirada/uso é: ${code}`);
}

/* ==================== AVALIAÇÕES ==================== */
function submitReview(e) {
  e.preventDefault();
  const name = document.getElementById('rev-name').value.trim();
  const stars = Number(document.getElementById('rev-stars').value);
  const comment = document.getElementById('rev-comment').value.trim();
  const fileInput = document.getElementById('rev-photo');

  const finalize = photoData => {
    state.reviews.unshift({
      id: 'rev-' + Date.now(),
      name,
      stars,
      comment,
      photo: photoData || '',
      date: new Date().toLocaleDateString('pt-BR')
    });
    addLog(`Nova avaliação (${stars}★) enviada por ${name}.`);
    document.getElementById('review-form').reset();
    renderReviews();
  };

  if (fileInput.files && fileInput.files[0]) {
    const reader = new FileReader();
    reader.onload = ev => finalize(ev.target.result);
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    finalize('');
  }
}

function renderReviews() {
  const list = document.getElementById('reviews-list');
  const badge = document.getElementById('avg-rating-badge');
  const total = state.reviews.length;
  const avg = total ? (state.reviews.reduce((acc, r) => acc + r.stars, 0) / total).toFixed(1) : '5.0';
  badge.textContent = `★ ${avg} (${total})`;

  if (!total) {
    list.innerHTML = '<p class="muted">Seja o primeiro a avaliar esta loja!</p>';
    return;
  }

  list.innerHTML = state.reviews
    .map(r => `
      <div class="review-card">
        <strong>${r.name}</strong> • <span>${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</span> <small class="muted">(${r.date})</small>
        <p style="margin-top:6px;">${r.comment}</p>
        ${r.photo ? `<img src="${r.photo}" class="review-photo" alt="Foto avaliação" />` : ''}
      </div>
    `)
    .join('');
}

/* ==================== ÁREA DO VENDEDOR ==================== */
function renderSellerPanel() {
  document.getElementById('cfg-store-name').value = state.store.name;
  document.getElementById('cfg-store-desc').value = state.store.desc;
  document.getElementById('cfg-store-address').value = state.store.address;

  document.getElementById('plan-card-free').classList.toggle('active-plan', state.store.plan === 'free');
  document.getElementById('plan-card-partner').classList.toggle('active-plan', state.store.plan === 'partner');

  const list = document.getElementById('seller-items-list');
  if (!state.items.length) {
    list.innerHTML = '<p class="muted">Nenhum item cadastrado ainda.</p>';
    return;
  }

  list.innerHTML = state.items
    .map(item => `
      <div class="seller-item-row">
        <div>
          <strong>${item.title}</strong>
          <div class="muted" style="font-size:0.82rem;">
            ${item.type} • ${formatBRL(item.newPrice)} (de ${formatBRL(item.oldPrice)}) • Estoque: <strong>${item.stock}</strong> •
            <span style="color:${item.status === 'published' ? '#2ecc71' : '#f5b041'}">
              ${item.status === 'published' ? 'Publicado' : 'Rascunho'}
            </span>
          </div>
        </div>
        <div class="btn-group">
          <button class="btn-outline-sm" onclick="adjustStock('${item.id}', -1)">-1</button>
          <button class="btn-outline-sm" onclick="adjustStock('${item.id}', 1)">+1</button>
          <button class="btn-secondary" onclick="editItem('${item.id}')">Editar</button>
          <button class="btn-danger-sm" onclick="deleteItem('${item.id}')">Excluir</button>
        </div>
      </div>
    `)
    .join('');
}

function setSellerPlan(plan) {
  state.store.plan = plan;
  addLog(`Plano do vendedor alterado para: ${plan === 'partner' ? 'Parceiro R$ 49,90/mês' : 'Inicial Gratuito'}.`);
  renderSellerPanel();
}

function saveStoreSettings(e) {
  e.preventDefault();
  state.store.name = document.getElementById('cfg-store-name').value.trim();
  state.store.desc = document.getElementById('cfg-store-desc').value.trim();
  state.store.address = document.getElementById('cfg-store-address').value.trim();
  addLog(`Dados da mini-loja "${state.store.name}" atualizados.`);
  alert('Configurações da loja salvas!');
}

function saveItem(e) {
  e.preventDefault();
  const id = document.getElementById('item-id').value;
  const type = document.getElementById('item-type').value;
  const stock = Number(document.getElementById('item-stock').value);
  const title = document.getElementById('item-title').value.trim();
  const oldPrice = Number(document.getElementById('item-price-old').value);
  const newPrice = Number(document.getElementById('item-price-new').value);
  const status = document.getElementById('item-status-target').value;
  const urlImg = document.getElementById('item-img-url').value.trim();
  const fileInput = document.getElementById('item-img-file');

  const commitItem = finalImg => {
    if (id) {
      const idx = state.items.findIndex(i => i.id === id);
      if (idx > -1) {
        state.items[idx] = {
          ...state.items[idx],
          type,
          stock,
          title,
          oldPrice,
          newPrice,
          status,
          img: finalImg || state.items[idx].img
        };
        addLog(`Item atualizado: ${title} (${status}).`);
      }
    } else {
      state.items.unshift({
        id: 'itm-' + Date.now(),
        type,
        stock,
        title,
        oldPrice,
        newPrice,
        status,
        img: finalImg || ''
      });
      addLog(`Novo item criado: ${title} (${status}).`);
    }
    resetItemForm();
    renderSellerPanel();
  };

  if (fileInput.files && fileInput.files[0]) {
    const reader = new FileReader();
    reader.onload = ev => commitItem(ev.target.result);
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    commitItem(urlImg);
  }
}

function editItem(id) {
  const item = state.items.find(i => i.id === id);
  if (!item) return;
  document.getElementById('item-form-title').textContent = 'Editando Oferta';
  document.getElementById('item-id').value = item.id;
  document.getElementById('item-type').value = item.type;
  document.getElementById('item-stock').value = item.stock;
  document.getElementById('item-title').value = item.title;
  document.getElementById('item-price-old').value = item.oldPrice;
  document.getElementById('item-price-new').value = item.newPrice;
  document.getElementById('item-img-url').value = item.img.startsWith('data:') ? '' : item.img;
}

function resetItemForm() {
  document.getElementById('item-form-title').textContent = 'Novo Produto ou Serviço';
  document.getElementById('item-id').value = '';
  document.getElementById('item-form').reset();
}

function adjustStock(id, delta) {
  const item = state.items.find(i => i.id === id);
  if (!item) return;
  item.stock = Math.max(0, item.stock + delta);
  saveState();
  renderSellerPanel();
}

function deleteItem(id) {
  state.items = state.items.filter(i => i.id !== id);
  addLog(`Item removido (${id}).`);
  renderSellerPanel();
}

/* ==================== CONTA & LOGIN ==================== */
function setAuthMode(mode) {
  authMode = mode;
}

function loginWithGoogle() {
  const name = document.getElementById('google-name').value.trim() || 'Cliente Google';
  const email = document.getElementById('google-email').value.trim();
  if (!email) {
    alert('Informe seu e-mail Gmail para conectar.');
    return;
  }
  state.currentUser = { name, email, provider: 'Google' };
  addLog(`Login via Google/Gmail: ${email}`);
  updateAccountBar();
  renderAccountView();
}

async function loginOrRegister(e) {
  e.preventDefault();
  const name = document.getElementById('auth-name').value.trim();
  const email = document.getElementById('auth-email').value.trim().toLowerCase();
  const pass = document.getElementById('auth-pass').value;
  const passHash = await sha256(pass);

  if (authMode === 'register') {
    if (!name) {
      alert('Digite seu nome para criar a conta.');
      return;
    }
    if (state.users.some(u => u.email === email)) {
      alert('Este e-mail já está cadastrado.');
      return;
    }
    const newUser = { name, email, passHash };
    state.users.push(newUser);
    state.currentUser = { name, email, provider: 'E-mail' };
    addLog(`Novo cadastro criado: ${email}`);
  } else {
    const found = state.users.find(u => u.email === email && u.passHash === passHash);
    if (!found) {
      alert('E-mail ou senha inválidos.');
      return;
    }
    state.currentUser = { name: found.name, email: found.email, provider: 'E-mail' };
    addLog(`Login realizado: ${email}`);
  }

  updateAccountBar();
  renderAccountView();
}

function logoutUser() {
  state.currentUser = null;
  saveState();
  updateAccountBar();
  renderAccountView();
}

function updateAccountBar() {
  const statusEl = document.getElementById('user-status-text');
  const btnEl = document.getElementById('btn-quick-login');
  if (state.currentUser) {
    statusEl.textContent = `Conectado: ${state.currentUser.name} (${state.currentUser.email})`;
    btnEl.textContent = 'Minha Conta';
    document.getElementById('rev-name').value = state.currentUser.name;
  } else {
    statusEl.textContent = 'Visitante • Acesso 100% gratuito (R$ 0,00/mês)';
    btnEl.textContent = 'Entrar / Google';
  }
}

function renderAccountView() {
  const box = document.getElementById('logged-account-box');
  if (!state.currentUser) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'block';
  document.getElementById('acc-display-name').textContent = state.currentUser.name;
  document.getElementById('acc-display-email').textContent = `${state.currentUser.email} • Via ${state.currentUser.provider}`;

  const myOrders = state.orders.filter(o => o.customerEmail.toLowerCase() === state.currentUser.email.toLowerCase());
  const listEl = document.getElementById('user-orders-list');
  listEl.innerHTML = myOrders.length
    ? myOrders.map(o => `<div class="review-card"><strong>Código: ${o.code}</strong> — ${o.itemTitle} (${formatBRL(o.amount)})</div>`).join('')
    : '<p class="muted">Nenhum pedido registrado neste e-mail ainda.</p>';
}

/* ==================== PAINEL ADMIN ==================== */
async function unlockAdmin(e) {
  e.preventDefault();
  const msgEl = document.getElementById('admin-lock-msg');
  const now = Date.now();

  if (now < adminLockUntil) {
    const secs = Math.ceil((adminLockUntil - now) / 1000);
    msgEl.textContent = `Bloqueado temporariamente. Tente novamente em ${secs}s.`;
    return;
  }

  const inputHash = await sha256(document.getElementById('admin-pass-input').value);
  if (inputHash === state.adminHash) {
    adminUnlocked = true;
    adminAttempts = 0;
    msgEl.textContent = '';
    document.getElementById('admin-lock-screen').style.display = 'none';
    document.getElementById('admin-dashboard').style.display = 'block';
    addLog('Painel Administrativo desbloqueado.');
    renderAdminDashboard();
  } else {
    adminAttempts++;
    if (adminAttempts >= 3) {
      adminLockUntil = Date.now() + 30000;
      adminAttempts = 0;
      msgEl.textContent = '3 tentativas incorretas. Bloqueado por 30 segundos.';
    } else {
      msgEl.textContent = `Senha incorreta (${adminAttempts}/3).`;
    }
  }
}

function lockAdmin() {
  adminUnlocked = false;
  document.getElementById('admin-pass-input').value = '';
  document.getElementById('admin-lock-screen').style.display = 'block';
  document.getElementById('admin-dashboard').style.display = 'none';
}

async function changeAdminPassword(e) {
  e.preventDefault();
  const newPass = document.getElementById('new-admin-pass').value;
  state.adminHash = await sha256(newPass);
  addLog('Senha administrativa alterada com sucesso.');
  document.getElementById('new-admin-pass').value = '';
  alert('Nova senha administrativa salva!');
}

function renderAdminDashboard() {
  const revenue = state.orders.reduce((acc, o) => acc + o.amount, 0);
  const published = state.items.filter(i => i.status === 'published').length;
  const drafts = state.items.filter(i => i.status === 'draft').length;
  const stock = state.items.reduce((acc, i) => acc + i.stock, 0);

  document.getElementById('kpi-revenue').textContent = formatBRL(revenue);
  document.getElementById('kpi-orders').textContent = state.orders.length;
  document.getElementById('kpi-items').textContent = `${published} / ${drafts}`;
  document.getElementById('kpi-stock').textContent = stock;

  document.getElementById('clk-store-views').textContent = state.clicks.storeViews;
  document.getElementById('clk-map').textContent = state.clicks.mapClicks;
  document.getElementById('clk-vitrine').textContent = state.clicks.vitrineInteractions;

  document.getElementById('admin-logs').innerHTML = state.logs
    .map(l => `<div class="log-entry">${l}</div>`)
    .join('');
}

function resetStoreClicks() {
  state.clicks = { storeViews: 0, mapClicks: 0, vitrineInteractions: 0 };
  addLog('Contadores de cliques da mini-loja zerados pelo Admin.');
  renderAdminDashboard();
}

/* ==================== QR CODE ARTÍSTICO ==================== */
function openQrModal() {
  document.getElementById('qr-modal').classList.add('open');
  drawArtisticQr();
}

function randomizeQrTheme() {
  currentQrThemeIndex = (currentQrThemeIndex + 1) % QR_THEMES.length;
  drawArtisticQr();
}

function drawArtisticQr() {
  const theme = QR_THEMES[currentQrThemeIndex];
  const url = window.location.href.split('#')[0];
  document.getElementById('qr-theme-label').textContent = `Tema: ${theme.name}`;
  document.getElementById('qr-url-text').textContent = url;

  const canvas = document.getElementById('qr-canvas');
  const ctx = canvas.getContext('2d');
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();

  const count = qr.getModuleCount();
  const size = canvas.width;
  const pad = 20;
  const cell = (size - pad * 2) / count;

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  ctx.fillStyle = theme.fg;
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.beginPath();
        ctx.arc(pad + c * cell + cell / 2, pad + r * cell + cell / 2, cell * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function downloadQrPng() {
  const canvas = document.getElementById('qr-canvas');
  const link = document.createElement('a');
  link.download = 'qrcode-clubelocal.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function copyStoreLink() {
  const url = window.location.href.split('#')[0];
  navigator.clipboard.writeText(url).then(() => alert('Link da mini-loja copiado!'));
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

/* Inicialização */
updateAccountBar();
renderVitrine();
renderReviews();
