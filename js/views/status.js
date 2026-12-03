/**
 * 異常狀態速查手冊 (Reactive View — 資料來源: data/status.json)
 */
import { loadDB, store } from '../db.js';
import { escapeHtml, highlightText, formatRuleMarkdown, copyText, renderEmptyState } from '../ui.js';

const viewState = {
  category: 'all', // 'all' | 'mh' | 'dnd2024' | 'pinned'
  viewMode: 'cards', // 'cards' | 'table'
  search: ''
};

export async function renderStatusView(container, params = {}) {
  const db = await loadDB('status');
  if (typeof params.search === 'string') {
    viewState.search = params.search;
    viewState.category = 'all';
  }

  const conditions = db.conditions;
  const mhCount = conditions.filter(c => c.category === 'mh').length;
  const dndCount = conditions.filter(c => c.category === 'dnd2024').length;

  container.innerHTML = `
    <div class="view-enter max-w-7xl mx-auto space-y-5">
      <!-- Header + Controls -->
      <section class="surface-panel gold-shimmer p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div class="flex items-start sm:items-center gap-3.5">
            <div class="w-12 h-12 rounded-xl bg-[#121216] border border-[#d4af37]/40 text-rose-400 flex items-center justify-center text-xl shadow-lg shrink-0">
              <i class="fa-solid fa-skull-crossbones"></i>
            </div>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold text-[#d4af37] tracking-wide">
                ${escapeHtml(db.meta.title)}
                <span class="hidden sm:inline text-sm font-normal text-slate-400 ml-2">${escapeHtml(db.meta.subtitle)}</span>
              </h1>
              <p class="text-sm text-slate-400 mt-0.5">
                收錄 <strong class="text-slate-200">MHMM (p. 6)</strong> 全部 ${mhCount} 項官方魔物異常／疾病／毒素，與 <strong class="text-slate-200">D&amp;D 2024</strong> ${dndCount} 項核心狀態。
              </p>
            </div>
          </div>

          <div class="seg-control shrink-0">
            <button type="button" data-view-mode="cards" class="seg-btn ${viewState.viewMode === 'cards' ? 'active' : ''}">
              <i class="fa-solid fa-table-cells-large mr-1"></i>卡牌
            </button>
            <button type="button" data-view-mode="table" class="seg-btn ${viewState.viewMode === 'table' ? 'active' : ''}">
              <i class="fa-solid fa-list mr-1"></i>清單
            </button>
          </div>
        </div>

        <!-- Search & Category Filter Row -->
        <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          <div class="relative flex-1">
            <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-sm pointer-events-none"></i>
            <input type="text" id="status-search" value="${escapeHtml(viewState.search)}"
              placeholder="搜尋中英文狀態、效果關鍵字（例：雷屬性、Carve DC、凍結、劣勢、敏捷）..."
              class="portal-input w-full pl-10 pr-10 py-2.5 text-sm" />
            <button type="button" id="status-clear-search" aria-label="清除搜尋"
              class="${viewState.search ? '' : 'hidden'} absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#d4af37] p-1">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>

          <div class="flex flex-wrap gap-1.5" id="status-cat-bar">
            <button type="button" data-cat="all" class="filter-pill ${viewState.category === 'all' ? 'active' : ''}">全部 (${conditions.length})</button>
            <button type="button" data-cat="mh" class="filter-pill ${viewState.category === 'mh' ? 'active' : ''}">
              <i class="fa-solid fa-dragon text-emerald-400 mr-1"></i>魔物獵人 (${mhCount})
            </button>
            <button type="button" data-cat="dnd2024" class="filter-pill ${viewState.category === 'dnd2024' ? 'active' : ''}">
              <i class="fa-solid fa-dice-d20 text-rose-400 mr-1"></i>D&amp;D 2024 (${dndCount})
            </button>
            <button type="button" data-cat="pinned" id="status-tab-pinned" class="filter-pill ${viewState.category === 'pinned' ? 'active' : ''}">
              <i class="fa-solid fa-star text-[#d4af37] mr-1"></i>已釘選 (<span id="status-pin-tab-count">0</span>)
            </button>
          </div>
        </div>

        <!-- Live Stats & Legend -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
          <div class="flex items-center gap-3 flex-wrap">
            <span>符合條目：<strong id="status-match-count" class="text-sm font-mono text-[#d4af37]">0</strong> 項</span>
            <button type="button" id="status-clear-pins" class="hidden text-rose-400 hover:text-rose-300 underline">
              清除全部釘選
            </button>
          </div>
          <div class="flex items-center gap-4">
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>魔物獵人官方</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-rose-500"></span>D&amp;D 2024 核心</span>
          </div>
        </div>
      </section>

      <!-- Results Mount -->
      <div id="status-results"></div>
    </div>
  `;

  const searchInput = container.querySelector('#status-search');
  const clearBtn = container.querySelector('#status-clear-search');
  const resultsEl = container.querySelector('#status-results');
  const matchCountEl = container.querySelector('#status-match-count');
  const pinTabCountEl = container.querySelector('#status-pin-tab-count');
  const clearPinsBtn = container.querySelector('#status-clear-pins');

  function renderList() {
    const pinnedSet = new Set(store.state.pinnedStatuses);
    pinTabCountEl.textContent = pinnedSet.size;
    clearPinsBtn.classList.toggle('hidden', pinnedSet.size === 0);

    const q = viewState.search.trim().toLowerCase();
    clearBtn.classList.toggle('hidden', !q);

    let list = conditions.filter(item => {
      if (viewState.category === 'mh' && item.category !== 'mh') return false;
      if (viewState.category === 'dnd2024' && item.category !== 'dnd2024') return false;
      if (viewState.category === 'pinned' && !pinnedSet.has(item.id)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        item.mechanics.some(m => m.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => (pinnedSet.has(b.id) ? 1 : 0) - (pinnedSet.has(a.id) ? 1 : 0));
    matchCountEl.textContent = list.length;

    if (list.length === 0) {
      resultsEl.innerHTML = renderEmptyState({
        icon: 'fa-scroll',
        title: '找不到符合的異常狀態',
        desc: '請嘗試更改搜尋字詞或切換分類標籤。',
        actionHtml: `<button type="button" id="status-reset-all" class="btn-gold px-4 py-2 rounded-lg text-sm">重設篩選條件</button>`
      });
      resultsEl.querySelector('#status-reset-all')?.addEventListener('click', () => {
        viewState.search = '';
        viewState.category = 'all';
        searchInput.value = '';
        syncButtons();
        renderList();
      });
      return;
    }

    if (viewState.viewMode === 'cards') {
      resultsEl.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          ${list.map(item => {
            const isMh = item.category === 'mh';
            const isPinned = pinnedSet.has(item.id);
            const catBadge = isMh
              ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
              : 'bg-rose-950/70 text-rose-200 border-rose-500/40';
            const topAccent = isMh ? 'border-t-emerald-500/70' : 'border-t-rose-500/70';

            return `
              <article class="surface-card surface-card-interactive border-t-2 ${topAccent} p-5 flex flex-col justify-between gap-4 ${isPinned ? 'ring-2 ring-[#d4af37]/80' : ''}">
                <div class="space-y-3">
                  <div class="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
                    <div class="min-w-0">
                      <h3 class="text-base sm:text-lg font-bold text-slate-100 leading-snug">
                        ${highlightText(item.name, viewState.search)}
                      </h3>
                      <div class="flex flex-wrap items-center gap-1.5 mt-2">
                        <span class="px-2 py-0.5 rounded-md text-xs font-semibold border ${catBadge}">${escapeHtml(item.categoryLabel)}</span>
                        <span class="px-2 py-0.5 rounded-md text-xs font-medium bg-[#d4af37]/12 text-[#f3e5ab] border border-[#d4af37]/30">${escapeHtml(item.type)}</span>
                      </div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <button type="button" data-copy-id="${escapeHtml(item.id)}" title="複製規則至剪貼簿"
                        class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#d4af37] hover:bg-white/5 transition">
                        <i class="fa-regular fa-copy text-sm"></i>
                      </button>
                      <button type="button" data-pin-id="${escapeHtml(item.id)}" title="${isPinned ? '取消釘選' : '釘選至頂'}"
                        class="w-8 h-8 rounded-lg flex items-center justify-center ${isPinned ? 'text-[#d4af37]' : 'text-slate-500 hover:text-[#d4af37]'} hover:bg-white/5 transition text-lg">
                        ${isPinned ? '★' : '☆'}
                      </button>
                    </div>
                  </div>

                  <ul class="space-y-2.5 text-[14px] text-slate-300 leading-relaxed">
                    ${item.mechanics.map(m => `
                      <li class="flex items-start gap-2.5">
                        <span class="text-[#d4af37] text-xs mt-1.5 shrink-0">✦</span>
                        <span>${formatRuleMarkdown(m, viewState.search)}</span>
                      </li>
                    `).join('')}
                  </ul>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `;
    } else {
      resultsEl.innerHTML = `
        <div class="data-table-wrap shadow-xl">
          <table class="data-table">
            <thead>
              <tr>
                <th class="w-12 text-center">★</th>
                <th class="w-1/4 min-w-[200px]">狀態名稱 / 分類</th>
                <th>核心機制與規則效應</th>
                <th class="w-14 text-center">複製</th>
              </tr>
            </thead>
            <tbody>
              ${list.map(item => {
                const isMh = item.category === 'mh';
                const isPinned = pinnedSet.has(item.id);
                const catBadge = isMh
                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                  : 'bg-rose-950/70 text-rose-200 border-rose-500/40';
                return `
                  <tr>
                    <td class="text-center">
                      <button type="button" data-pin-id="${escapeHtml(item.id)}" class="${isPinned ? 'text-[#d4af37]' : 'text-slate-500 hover:text-[#d4af37]'} text-xl">
                        ${isPinned ? '★' : '☆'}
                      </button>
                    </td>
                    <td>
                      <div class="font-bold text-slate-100 text-base mb-1.5">${highlightText(item.name, viewState.search)}</div>
                      <div class="flex flex-wrap gap-1.5">
                        <span class="px-2 py-0.5 rounded text-xs font-semibold border ${catBadge}">${escapeHtml(item.categoryLabel)}</span>
                        <span class="px-2 py-0.5 rounded text-xs bg-[#d4af37]/12 text-[#f3e5ab] border border-[#d4af37]/30">${escapeHtml(item.type)}</span>
                      </div>
                    </td>
                    <td>
                      <ul class="space-y-1.5 text-[14px] leading-relaxed">
                        ${item.mechanics.map(m => `
                          <li class="flex items-start gap-2">
                            <span class="text-[#d4af37] text-xs mt-1.5 shrink-0">✦</span>
                            <span>${formatRuleMarkdown(m, viewState.search)}</span>
                          </li>
                        `).join('')}
                      </ul>
                    </td>
                    <td class="text-center">
                      <button type="button" data-copy-id="${escapeHtml(item.id)}" title="複製規則"
                        class="p-2 text-slate-400 hover:text-[#d4af37] rounded-lg hover:bg-white/5">
                        <i class="fa-regular fa-copy"></i>
                      </button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
  }

  function syncButtons() {
    container.querySelectorAll('[data-view-mode]').forEach(b => {
      b.classList.toggle('active', b.dataset.viewMode === viewState.viewMode);
    });
    container.querySelectorAll('[data-cat]').forEach(b => {
      b.classList.toggle('active', b.dataset.cat === viewState.category);
    });
  }

  searchInput.addEventListener('input', (e) => {
    viewState.search = e.target.value;
    renderList();
  });

  clearBtn.addEventListener('click', () => {
    viewState.search = '';
    searchInput.value = '';
    searchInput.focus();
    renderList();
  });

  clearPinsBtn.addEventListener('click', () => {
    store.clearPins();
    if (viewState.category === 'pinned') viewState.category = 'all';
    syncButtons();
    renderList();
  });

  container.querySelectorAll('[data-view-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      viewState.viewMode = btn.dataset.viewMode;
      syncButtons();
      renderList();
    });
  });

  container.querySelectorAll('[data-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      viewState.category = btn.dataset.cat;
      syncButtons();
      renderList();
    });
  });

  resultsEl.addEventListener('click', (e) => {
    const pinBtn = e.target.closest('[data-pin-id]');
    if (pinBtn) {
      store.togglePin(pinBtn.dataset.pinId);
      renderList();
      return;
    }
    const copyBtn = e.target.closest('[data-copy-id]');
    if (copyBtn) {
      const item = conditions.find(c => c.id === copyBtn.dataset.copyId);
      if (item) {
        const plain = `【${item.name}】(${item.categoryLabel} · ${item.type})\n` +
          item.mechanics.map(m => `• ${m.replace(/\*\*/g, '')}`).join('\n');
        copyText(plain, `已複製「${item.name}」規則！`);
      }
    }
  });

  renderList();
}
