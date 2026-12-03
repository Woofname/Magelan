/**
 * TRPG 跑團工具入口網 — SPA 主控制器（路由、全域搜尋、驗證閘道與響應式側邊欄）
 */
import { initAuthObserver, loginWithGoogle, logoutUser, mapAuthError, FALLBACK_AVATAR } from './auth.js';
import { preloadAllDBs, clearDBCache, globalSearch, store } from './db.js';
import { escapeHtml, closeModal } from './ui.js';
import { renderWeaponsView } from './views/weapons.js';
import { renderGathererView } from './views/gatherer.js';
import { renderCompendiumView } from './views/compendium.js';
import { renderStatusView } from './views/status.js';

const ROUTES = {
  weapons: { title: '武器裝備與音符規則', render: renderWeaponsView },
  gatherer: { title: '地區資源採集助手', render: renderGathererView },
  compendium: { title: '魔物獵人 D&D 資料百科', render: renderCompendiumView },
  status: { title: '異常狀態速查手冊', render: renderStatusView }
};

let isAuthenticated = false;
let isLocalPreviewMode = false;
let currentRoute = 'weapons';

// 僅允許在本機 HTTP 迴路位址啟動預覽模式；部署至 GitHub Pages (HTTPS/公開網域) 時永遠為 false
function isLocalDevHost() {
  const { protocol, hostname } = window.location;
  return protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1');
}

// DOM refs
const loginGateway = document.getElementById('login-gateway');
const appWorkspace = document.getElementById('app-workspace');
const btnLogin = document.getElementById('btn-login');
const authSpinner = document.getElementById('auth-spinner');
const authError = document.getElementById('auth-error');
const viewMount = document.getElementById('app-view');
const sidebar = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebar-overlay');
const topbarTitle = document.getElementById('topbar-title');

// Search Modal refs
const searchModal = document.getElementById('global-search-modal');
const searchInput = document.getElementById('global-search-input');
const searchResults = document.getElementById('global-search-results');

function showAuthError(msg) {
  authError.textContent = msg;
  authError.classList.remove('hidden');
}

function clearAuthError() {
  authError.textContent = '';
  authError.classList.add('hidden');
}

function toggleMobileSidebar(show) {
  if (show) {
    sidebar.classList.remove('-translate-x-full');
    sidebarOverlay.classList.remove('hidden');
  } else {
    sidebar.classList.add('-translate-x-full');
    sidebarOverlay.classList.add('hidden');
  }
}

function updateSidebarBadges() {
  const cartCount = store.getCartTotalCount();
  const bpCount = store.getBackpackTotalCount();
  const pinCount = store.state.pinnedStatuses.length;

  const setBadge = (id, count) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = count;
    el.classList.toggle('hidden', count <= 0);
  };

  setBadge('badge-cart', cartCount);
  setBadge('badge-backpack', bpCount);
  setBadge('badge-pins', pinCount);
}

export async function navigate(route, params = {}) {
  if (!isAuthenticated) return;
  const target = ROUTES[route] ? route : 'weapons';
  currentRoute = target;

  if (window.location.hash !== `#${target}`) {
    history.replaceState(null, '', `#${target}`);
  }

  document.querySelectorAll('.nav-item[data-route]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.route === target);
  });

  if (topbarTitle) topbarTitle.textContent = ROUTES[target].title;
  toggleMobileSidebar(false);

  viewMount.innerHTML = `
    <div class="flex items-center justify-center py-24 text-[#d4af37] gap-3 text-sm font-semibold">
      <i class="fa-solid fa-spinner fa-spin text-lg"></i>
      <span>正在載入資料庫模組...</span>
    </div>
  `;

  try {
    await ROUTES[target].render(viewMount, params, navigate);
    document.getElementById('app-scroll-area')?.scrollTo({ top: 0, behavior: 'instant' });
  } catch (err) {
    console.error('View Render Error:', err);
    viewMount.innerHTML = `
      <div class="max-w-lg mx-auto my-16 surface-panel p-8 text-center space-y-3">
        <div class="text-rose-400 text-3xl"><i class="fa-solid fa-triangle-exclamation"></i></div>
        <h2 class="text-lg font-bold text-slate-100">載入資料庫失敗</h2>
        <p class="text-sm text-slate-400">請確認網站已部署完整的 <code>data/</code> 資料夾後重新整理頁面。</p>
        <button type="button" onclick="window.location.reload()" class="btn-gold px-4 py-2 rounded-lg text-sm">重新整理</button>
      </div>
    `;
  }
}

// ==========================================
// Global Spotlight Search (Ctrl+K)
// ==========================================
let searchResultsCache = [];
function openGlobalSearch() {
  if (!isAuthenticated) return;
  searchModal.classList.remove('hidden');
  searchInput.value = '';
  searchResults.innerHTML = `
    <div class="p-8 text-center text-sm text-slate-400 space-y-1.5">
      <div class="text-[#d4af37] text-lg mb-2"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
      <div class="font-semibold text-slate-200">跨全站 4 大資料庫即時搜尋</div>
      <p class="text-xs text-slate-500">可搜尋武器、狩獵笛音符、道具、調合配方、採集素材、地形掉落表與異常狀態。</p>
    </div>
  `;
  setTimeout(() => searchInput.focus(), 20);
}

function closeGlobalSearch() {
  searchModal.classList.add('hidden');
}

let searchDebounce = null;
searchInput?.addEventListener('input', (e) => {
  const q = e.target.value;
  if (searchDebounce) clearTimeout(searchDebounce);
  searchDebounce = setTimeout(async () => {
    if (!q.trim()) {
      openGlobalSearch();
      return;
    }
    const hits = await globalSearch(q);
    searchResultsCache = hits;
    if (hits.length === 0) {
      searchResults.innerHTML = `<div class="p-8 text-center text-sm text-slate-400">找不到與「<strong class="text-slate-200">${escapeHtml(q)}</strong>」相關的資料。</div>`;
      return;
    }
    searchResults.innerHTML = `
      <div class="divide-y divide-white/5">
        ${hits.map((h, i) => `
          <button type="button" data-gs-idx="${i}" class="w-full px-4 py-3 text-left hover:bg-[#262632] transition flex items-start gap-3">
            <div class="w-8 h-8 rounded-lg bg-[#141419] border border-white/10 flex items-center justify-center ${h.accent} shrink-0 mt-0.5">
              <i class="fa-solid ${h.icon} text-sm"></i>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-sm text-slate-100">${escapeHtml(h.title)}</span>
                <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white/5 text-slate-400 border border-white/10">${escapeHtml(h.moduleLabel)}</span>
              </div>
              <div class="text-xs text-slate-400 truncate mt-0.5">${escapeHtml(h.subtitle)}</div>
            </div>
            <i class="fa-solid fa-arrow-turn-down rotate-90 text-xs text-slate-500 self-center"></i>
          </button>
        `).join('')}
      </div>
    `;
  }, 120);
});

searchResults?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-gs-idx]');
  if (!btn) return;
  const hit = searchResultsCache[Number(btn.dataset.gsIdx)];
  if (!hit) return;
  closeGlobalSearch();
  navigate(hit.action.route, hit.action);
});

// ==========================================
// Wire UI Events
// ==========================================
btnLogin?.addEventListener('click', async () => {
  clearAuthError();
  try {
    btnLogin.disabled = true;
    authSpinner.classList.remove('hidden');
    await loginWithGoogle();
  } catch (error) {
    showAuthError(mapAuthError(error.code));
    authSpinner.classList.add('hidden');
    btnLogin.disabled = false;
  }
});

document.querySelectorAll('[data-logout]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const wasPreview = isLocalPreviewMode;
    isAuthenticated = false;
    isLocalPreviewMode = false;
    clearDBCache();
    viewMount.innerHTML = '';
    if (wasPreview) {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.location.replace(cleanUrl);
      return;
    }
    try {
      await logoutUser();
    } finally {
      window.location.reload();
    }
  });
});

document.querySelectorAll('.nav-item[data-route]').forEach(btn => {
  btn.addEventListener('click', () => navigate(btn.dataset.route));
});

document.getElementById('btn-hamburger')?.addEventListener('click', () => toggleMobileSidebar(true));
document.getElementById('btn-close-sidebar')?.addEventListener('click', () => toggleMobileSidebar(false));
sidebarOverlay?.addEventListener('click', () => toggleMobileSidebar(false));

document.querySelectorAll('[data-open-search]').forEach(btn => btn.addEventListener('click', openGlobalSearch));
document.getElementById('btn-close-search')?.addEventListener('click', closeGlobalSearch);
searchModal?.addEventListener('click', (e) => { if (e.target === searchModal) closeGlobalSearch(); });

document.getElementById('global-modal-close')?.addEventListener('click', closeModal);
document.getElementById('global-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'global-modal') closeModal();
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (searchModal.classList.contains('hidden')) openGlobalSearch();
    else closeGlobalSearch();
  } else if (e.key === 'Escape') {
    closeGlobalSearch();
    closeModal();
  }
});

window.addEventListener('hashchange', () => {
  if (!isAuthenticated) return;
  const h = window.location.hash.replace(/^#/, '');
  if (ROUTES[h] && h !== currentRoute) navigate(h);
});

store.subscribe('*', updateSidebarBadges);

// ==========================================
// Initialize Authentication Gate (+ Safe Localhost Preview)
// ==========================================
function enterWorkspace(profile) {
  isAuthenticated = true;
  authSpinner.classList.add('hidden');
  btnLogin.disabled = false;
  loginGateway.classList.add('hidden');
  appWorkspace.classList.remove('hidden');

  document.getElementById('user-name').textContent = profile.displayName;
  document.getElementById('user-email').textContent = profile.maskedEmail;

  for (const id of ['user-avatar-desktop', 'user-avatar-mobile']) {
    const img = document.getElementById(id);
    if (img) {
      img.onerror = () => { img.src = FALLBACK_AVATAR; };
      img.src = profile.avatarUrl;
    }
  }

  updateSidebarBadges();
  const initialRoute = window.location.hash.replace(/^#/, '') || 'weapons';
  navigate(ROUTES[initialRoute] ? initialRoute : 'weapons');
  setTimeout(() => { preloadAllDBs(); }, 250);
}

function enterLocalPreview() {
  if (!isLocalDevHost()) return;
  isLocalPreviewMode = true;
  enterWorkspace({
    displayName: '本機預覽模式 (DM)',
    maskedEmail: 'localhost · 未經遠端驗證',
    avatarUrl: FALLBACK_AVATAR
  });
}

const btnLocalPreview = document.getElementById('btn-local-preview');
if (isLocalDevHost() && btnLocalPreview) {
  btnLocalPreview.classList.remove('hidden');
  btnLocalPreview.addEventListener('click', enterLocalPreview);
}

const wantsAutoLocalPreview =
  isLocalDevHost() && new URLSearchParams(window.location.search).get('preview') === 'local';

if (wantsAutoLocalPreview) {
  enterLocalPreview();
} else {
  initAuthObserver({
    onChecking() {
      if (isLocalPreviewMode) return;
      clearAuthError();
      btnLogin.disabled = true;
      authSpinner.classList.remove('hidden');
    },
    onAuthorized(profile) {
      if (isLocalPreviewMode) return;
      enterWorkspace(profile);
    },
    onUnauthorized(reason) {
      if (isLocalPreviewMode) return;
      isAuthenticated = false;
      clearDBCache();
      viewMount.innerHTML = '';
      authSpinner.classList.add('hidden');
      btnLogin.disabled = false;
      loginGateway.classList.remove('hidden');
      appWorkspace.classList.add('hidden');
      showAuthError(reason);
    },
    onSignedOut() {
      if (isLocalPreviewMode) return;
      isAuthenticated = false;
      clearDBCache();
      viewMount.innerHTML = '';
      authSpinner.classList.add('hidden');
      btnLogin.disabled = false;
      loginGateway.classList.remove('hidden');
      appWorkspace.classList.add('hidden');
    }
  });
}
