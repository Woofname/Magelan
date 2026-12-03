/**
 * 武器裝備與音符規則 (Reactive View — 資料來源: data/weapons.json)
 */
import { loadDB } from '../db.js';
import { escapeHtml, highlightText, splitBilingual, openModal, copyText, renderEmptyState } from '../ui.js';

const viewState = {
  activeTab: 'weapons', // 'weapons' | 'ammo-melodies' | 'equipment' | 'materials'
  weaponCategory: 'all', // 'all' | 'melee' | 'ranged' | 'official'
  weaponSearch: '',
  melodySearch: '',
  melodyTier: 'all',
  ammoSubTab: 'heavy', // 'heavy' | 'light' | 'repeaters' | 'bow'
  ammoSearch: ''
};

const RARITY_STYLES = {
  common: { label: '常見 Common', color: 'text-slate-300', cls: 'rarity-common' },
  uncommon: { label: '非常見 Uncommon', color: 'text-emerald-400', cls: 'rarity-uncommon' },
  rare: { label: '稀有 Rare', color: 'text-sky-400', cls: 'rarity-rare' },
  veryRare: { label: '非常稀有 Very Rare', color: 'text-purple-400', cls: 'rarity-very-rare' },
  'very-rare': { label: '非常稀有 Very Rare', color: 'text-purple-400', cls: 'rarity-very-rare' },
  legendary: { label: '傳說 Legendary', color: 'text-orange-400', cls: 'rarity-legendary' }
};

const NOTE_TAG_STYLES = {
  'tag-attack': 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  'tag-defense': 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  'tag-speed': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  'tag-element': 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  'tag-utility': 'bg-[#d4af37]/15 text-[#f3e5ab] border-[#d4af37]/35',
  'tag-resist': 'bg-pink-500/15 text-pink-300 border-pink-500/35'
};

function openWeaponDetailModal(w) {
  let selectedRarity = 'all';
  const tiers = [
    { key: 'common', label: '常見 (Common)', color: 'text-slate-300', cls: 'rarity-common', text: w.rarities.common },
    { key: 'uncommon', label: '非常見 (Uncommon)', color: 'text-emerald-400', cls: 'rarity-uncommon', text: w.rarities.uncommon },
    { key: 'rare', label: '稀有 (Rare)', color: 'text-sky-400', cls: 'rarity-rare', text: w.rarities.rare },
    { key: 'veryRare', label: '非常稀有 (Very Rare)', color: 'text-purple-400', cls: 'rarity-very-rare', text: w.rarities.veryRare },
    { key: 'legendary', label: '傳說 (Legendary)', color: 'text-orange-400', cls: 'rarity-legendary', text: w.rarities.legendary }
  ];

  const renderBlocks = () => {
    const visible = selectedRarity === 'all' ? tiers : tiers.filter(t => t.key === selectedRarity);
    return visible.map(t => `
      <div class="surface-inset ${t.cls} p-4 space-y-1.5">
        <div class="font-bold text-sm ${t.color}">${t.label}</div>
        <div class="text-[14px] text-slate-200 whitespace-pre-line leading-relaxed">${escapeHtml(t.text)}</div>
      </div>
    `).join('');
  };

  const badges = `
    <span class="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/35">${escapeHtml(w.type)}</span>
    <span class="px-2.5 py-1 rounded-md text-xs font-medium bg-white/5 text-slate-300 border border-white/10">熟練：${escapeHtml(w.prof)}</span>
    ${w.isExtension ? `<span class="px-2.5 py-1 rounded-md text-xs font-bold bg-purple-500/20 text-purple-200 border border-purple-400/40">${escapeHtml(w.extensionTag)}</span>` : ''}
  `;

  openModal({
    title: w.name,
    badgesHtml: badges,
    maxWidth: 'max-w-4xl',
    bodyHtml: `
      <div class="space-y-4">
        <div class="surface-card p-4 border-l-4 border-l-[#d4af37]">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="text-xs font-bold uppercase tracking-wider text-[#d4af37]">基礎屬性 (Nonmagical)</span>
            <button type="button" id="modal-copy-weapon" class="btn-ghost px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5">
              <i class="fa-regular fa-copy"></i> 複製完整武器資料
            </button>
          </div>
          <div class="text-[14.5px] text-slate-200 whitespace-pre-line leading-relaxed">${escapeHtml(w.base)}</div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5" id="modal-rarity-pills">
          <button type="button" data-mr="all" class="filter-pill active">全部稀有度</button>
          ${tiers.map(t => `<button type="button" data-mr="${t.key}" class="filter-pill">${t.label.split(' ')[0]}</button>`).join('')}
        </div>

        <div id="modal-rarity-blocks" class="space-y-3">${renderBlocks()}</div>
      </div>
    `
  });

  const bodyEl = document.getElementById('global-modal-body');
  bodyEl?.querySelector('#modal-copy-weapon')?.addEventListener('click', () => {
    const plain = `【${w.name}】\n${w.type} | 熟練：${w.prof}\n\n[基礎]\n${w.base}\n\n` +
      tiers.map(t => `[${t.label}]\n${t.text}`).join('\n\n');
    copyText(plain, `已複製「${w.name}」資料！`);
  });

  bodyEl?.querySelectorAll('[data-mr]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedRarity = btn.dataset.mr;
      bodyEl.querySelectorAll('[data-mr]').forEach(b => b.classList.toggle('active', b === btn));
      const blocksEl = bodyEl.querySelector('#modal-rarity-blocks');
      if (blocksEl) blocksEl.innerHTML = renderBlocks();
    });
  });
}

export async function renderWeaponsView(container, params = {}, navigate) {
  const db = await loadDB('weapons');

  if (params.tab) viewState.activeTab = params.tab;
  if (params.search && params.tab === 'ammo-melodies') {
    viewState.melodySearch = params.search;
    viewState.melodyTier = 'all';
  }

  container.innerHTML = `
    <div class="view-enter max-w-7xl mx-auto space-y-5">
      <!-- Hero Banner & Tab Navigation -->
      <section class="surface-panel gold-shimmer p-5 sm:p-6 space-y-4">
        <div class="flex items-start sm:items-center gap-3.5 border-b border-white/10 pb-4">
          <div class="w-12 h-12 rounded-xl bg-[#121216] border border-[#d4af37]/40 text-amber-400 flex items-center justify-center text-xl shadow-lg shrink-0">
            <i class="fa-solid fa-shield-halved"></i>
          </div>
          <div>
            <h1 class="text-xl sm:text-2xl font-bold text-[#d4af37] tracking-wide">${escapeHtml(db.meta.title)}</h1>
            <p class="text-sm text-slate-400 mt-0.5">收錄 21 種 AGtMH 原書武器 + 1 種擴充變體、33 種狩獵笛音符、全遠程彈藥塗層與裝備同調強化體系。</p>
          </div>
        </div>

        <nav class="flex flex-wrap gap-2" role="tablist" id="weapons-tabs">
          <button type="button" data-tab="weapons" class="seg-btn ${viewState.activeTab === 'weapons' ? 'active' : ''} border border-white/10">
            <i class="fa-solid fa-khanda mr-1.5"></i>武器圖鑑 (${db.weapons.length})
          </button>
          <button type="button" data-tab="ammo-melodies" class="seg-btn ${viewState.activeTab === 'ammo-melodies' ? 'active' : ''} border border-white/10">
            <i class="fa-solid fa-music mr-1.5"></i>彈藥 / 塗層 / 音符
          </button>
          <button type="button" data-tab="equipment" class="seg-btn ${viewState.activeTab === 'equipment' ? 'active' : ''} border border-white/10">
            <i class="fa-solid fa-hammer mr-1.5"></i>強化與同調規則
          </button>
          <button type="button" data-tab="materials" class="seg-btn ${viewState.activeTab === 'materials' ? 'active' : ''} border border-white/10">
            <i class="fa-solid fa-scroll mr-1.5"></i>素材與狀態附錄
          </button>
        </nav>
      </section>

      <!-- Tab Content Mount -->
      <div id="weapons-tab-mount"></div>
    </div>
  `;

  const tabMount = container.querySelector('#weapons-tab-mount');

  function renderActiveTab() {
    container.querySelectorAll('#weapons-tabs [data-tab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === viewState.activeTab);
    });

    if (viewState.activeTab === 'weapons') renderWeaponsCatalog();
    else if (viewState.activeTab === 'ammo-melodies') renderAmmoAndMelodies();
    else if (viewState.activeTab === 'equipment') renderEquipmentRules();
    else renderMaterialsAppendix();
  }

  // -------- TAB 1: Weapons Catalog --------
  function renderWeaponsCatalog() {
    tabMount.innerHTML = `
      <div class="space-y-4">
        <div class="surface-panel p-4 sm:p-5 space-y-3.5">
          <div class="relative">
            <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-sm pointer-events-none"></i>
            <input type="text" id="w-search" value="${escapeHtml(viewState.weaponSearch)}"
              placeholder="搜尋武器名稱、熟練項、基礎屬性或稀有度技能（例：充能斧、蓄力斬、觸及、靈巧）..."
              class="portal-input w-full pl-10 pr-10 py-2.5 text-sm" />
            <button type="button" id="w-search-clear" class="${viewState.weaponSearch ? '' : 'hidden'} absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#d4af37] p-1">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" data-wcat="all" class="filter-pill ${viewState.weaponCategory === 'all' ? 'active' : ''}">全部 (${db.weapons.length})</button>
            <button type="button" data-wcat="melee" class="filter-pill ${viewState.weaponCategory === 'melee' ? 'active' : ''}">⚔️ 近戰武器</button>
            <button type="button" data-wcat="ranged" class="filter-pill ${viewState.weaponCategory === 'ranged' ? 'active' : ''}">🏹 遠程武器</button>
            <button type="button" data-wcat="official" class="filter-pill ${viewState.weaponCategory === 'official' ? 'active' : ''}">📖 原書 21 種</button>
            <span id="w-count" class="ml-auto text-xs font-semibold text-slate-400"></span>
          </div>
        </div>
        <div id="w-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"></div>
      </div>
    `;

    const searchEl = tabMount.querySelector('#w-search');
    const clearEl = tabMount.querySelector('#w-search-clear');
    const countEl = tabMount.querySelector('#w-count');
    const gridEl = tabMount.querySelector('#w-grid');

    const updateGrid = () => {
      const q = viewState.weaponSearch.trim().toLowerCase();
      clearEl.classList.toggle('hidden', !q);
      const list = db.weapons.filter(w => {
        if (viewState.weaponCategory === 'melee' && !w.type.includes('近戰')) return false;
        if (viewState.weaponCategory === 'ranged' && !w.type.includes('遠程')) return false;
        if (viewState.weaponCategory === 'official' && w.isExtension) return false;
        if (!q) return true;
        return (
          w.name.toLowerCase().includes(q) ||
          w.prof.toLowerCase().includes(q) ||
          w.type.toLowerCase().includes(q) ||
          w.base.toLowerCase().includes(q) ||
          (w.extensionTag && w.extensionTag.toLowerCase().includes(q)) ||
          JSON.stringify(w.rarities).toLowerCase().includes(q)
        );
      });

      countEl.textContent = `顯示 ${list.length} / ${db.weapons.length} 種武器`;

      if (list.length === 0) {
        gridEl.innerHTML = `<div class="col-span-full">${renderEmptyState({
          title: '找不到符合條件的武器',
          desc: '請嘗試更改搜尋關鍵字或重設武器分類篩選。',
          actionHtml: `<button type="button" id="w-reset" class="btn-gold px-4 py-2 rounded-lg text-sm">重設篩選</button>`
        })}</div>`;
        gridEl.querySelector('#w-reset')?.addEventListener('click', () => {
          viewState.weaponSearch = '';
          viewState.weaponCategory = 'all';
          renderWeaponsCatalog();
        });
        return;
      }

      gridEl.innerHTML = list.map(w => {
        const { zh, en } = splitBilingual(w.name);
        return `
          <article data-weapon-id="${escapeHtml(w.id)}" class="surface-card surface-card-interactive border-t-2 border-t-[#d4af37]/50 p-5 cursor-pointer flex flex-col justify-between gap-3">
            <div class="space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <h3 class="text-lg font-bold text-slate-100 leading-snug">${highlightText(zh, viewState.weaponSearch)}</h3>
                  ${en ? `<div class="text-xs text-slate-400 font-medium mt-0.5">${highlightText(en, viewState.weaponSearch)}</div>` : ''}
                </div>
                <div class="flex flex-wrap gap-1 justify-end shrink-0">
                  <span class="px-2 py-0.5 rounded-md text-xs font-semibold bg-[#d4af37]/12 text-[#f3e5ab] border border-[#d4af37]/30">${escapeHtml(w.type.split(' ')[0])}</span>
                  ${w.isExtension ? `<span class="px-2 py-0.5 rounded-md text-xs font-bold bg-purple-500/20 text-purple-200 border border-purple-400/40">擴充</span>` : ''}
                </div>
              </div>
              <div class="text-xs text-slate-400">
                <span class="text-slate-500">相容熟練：</span><span class="text-slate-300 font-medium">${highlightText(w.prof, viewState.weaponSearch)}</span>
              </div>
              <div class="surface-inset px-3 py-2 text-sm text-slate-200 leading-relaxed">
                ${highlightText(w.base.split('\n')[0], viewState.weaponSearch)}
              </div>
            </div>
            <div class="flex items-center justify-between pt-2 border-t border-white/5 text-xs">
              <div class="flex items-center gap-1.5" title="包含 5 階稀有度完整成長規則">
                <span class="w-2 h-2 rounded-full bg-slate-300"></span>
                <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span class="w-2 h-2 rounded-full bg-sky-400"></span>
                <span class="w-2 h-2 rounded-full bg-purple-400"></span>
                <span class="w-2 h-2 rounded-full bg-orange-400"></span>
                <span class="text-slate-500 ml-1">5 階成長</span>
              </div>
              <span class="text-[#d4af37] font-semibold">檢視詳情 <i class="fa-solid fa-chevron-right text-[10px] ml-0.5"></i></span>
            </div>
          </article>
        `;
      }).join('');
    };

    searchEl.addEventListener('input', (e) => {
      viewState.weaponSearch = e.target.value;
      updateGrid();
    });
    clearEl.addEventListener('click', () => {
      viewState.weaponSearch = '';
      searchEl.value = '';
      updateGrid();
    });
    tabMount.querySelectorAll('[data-wcat]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.weaponCategory = btn.dataset.wcat;
        tabMount.querySelectorAll('[data-wcat]').forEach(b => b.classList.toggle('active', b === btn));
        updateGrid();
      });
    });
    gridEl.addEventListener('click', (e) => {
      const card = e.target.closest('[data-weapon-id]');
      if (!card) return;
      const w = db.weapons.find(item => item.id === card.dataset.weaponId);
      if (w) openWeaponDetailModal(w);
    });

    updateGrid();
  }

  // -------- TAB 2: Reactive Melodies + Ammo / Coatings --------
  function renderAmmoAndMelodies() {
    tabMount.innerHTML = `
      <div class="space-y-6">
        <!-- 狩獵笛音符響應式資料庫 -->
        <section class="surface-panel p-5 sm:p-6 space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">🎵 狩獵笛音符與旋律全集 (Hunting Horn Melodies)</h2>
              <p class="text-sm text-slate-400 mt-0.5">可即時搜尋音符名稱或增益效果，並依稀有度篩選。</p>
            </div>
          </div>

          <!-- 機制總覽 3 卡 -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            ${db.melodies.mechanics.map(m => `
              <div class="surface-inset p-4 space-y-1.5">
                <h4 class="font-bold text-[#f3e5ab] text-sm">${escapeHtml(m.title)}</h4>
                <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(m.body)}</p>
              </div>
            `).join('')}
          </div>

          <!-- 搜尋 + 稀有度篩選 -->
          <div class="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
            <div class="relative flex-1">
              <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-sm"></i>
              <input type="text" id="melody-search" value="${escapeHtml(viewState.melodySearch)}"
                placeholder="搜尋音符（例：攻擊、AC、移速、耳塞、麻痺、火屬性）..."
                class="portal-input w-full pl-10 pr-4 py-2 text-sm" />
            </div>
            <div class="flex flex-wrap gap-1.5" id="melody-tier-pills">
              <button type="button" data-mtier="all" class="filter-pill ${viewState.melodyTier === 'all' ? 'active' : ''}">全部階級</button>
              ${db.melodies.tiers.map(t => `
                <button type="button" data-mtier="${t.tierKey}" class="filter-pill ${viewState.melodyTier === t.tierKey ? 'active' : ''}">
                  ${escapeHtml(t.title.split(' ')[0])}
                </button>
              `).join('')}
            </div>
          </div>

          <div id="melody-tiers-mount" class="space-y-4"></div>
        </section>

        <!-- 遠程彈藥與弓塗層 -->
        <section class="surface-panel p-5 sm:p-6 space-y-5">
          <div class="border-b border-white/10 pb-4 space-y-2">
            <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">🎒 遠程武器彈藥攜帶量與塗層 (Ammo &amp; Coatings)</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div class="surface-inset p-3 text-slate-300">
                <strong class="text-[#f3e5ab]">彈藥袋容量成長：</strong>${escapeHtml(db.ammo.capacityRule)}
              </div>
              <div class="surface-inset p-3 text-slate-300">
                <strong class="text-[#f3e5ab]">彈藥豁免 DC：</strong>
                <code class="px-1.5 py-0.5 rounded bg-black/40 text-[#f3e5ab] border border-white/10">${escapeHtml(db.ammo.saveDcRule)}</code>
              </div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="seg-control flex-wrap">
              <button type="button" data-ammo-tab="heavy" class="seg-btn ${viewState.ammoSubTab === 'heavy' ? 'active' : ''}">重弩彈藥</button>
              <button type="button" data-ammo-tab="light" class="seg-btn ${viewState.ammoSubTab === 'light' ? 'active' : ''}">輕弩彈藥</button>
              <button type="button" data-ammo-tab="repeaters" class="seg-btn ${viewState.ammoSubTab === 'repeaters' ? 'active' : ''}">雙重連射弩</button>
              <button type="button" data-ammo-tab="bow" class="seg-btn ${viewState.ammoSubTab === 'bow' ? 'active' : ''}">弓瓶裝塗層 &amp; 製作</button>
            </div>
            <div class="relative sm:w-64">
              <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs"></i>
              <input type="text" id="ammo-search" value="${escapeHtml(viewState.ammoSearch)}" placeholder="篩選彈藥名稱或效果..."
                class="portal-input w-full pl-8 pr-3 py-1.5 text-sm" />
            </div>
          </div>

          <div id="ammo-table-mount"></div>
        </section>
      </div>
    `;

    const melodyMount = tabMount.querySelector('#melody-tiers-mount');
    const ammoMount = tabMount.querySelector('#ammo-table-mount');

    const renderMelodies = () => {
      const q = viewState.melodySearch.trim().toLowerCase();
      const blocks = db.melodies.tiers
        .filter(t => viewState.melodyTier === 'all' || t.tierKey === viewState.melodyTier)
        .map(tier => {
          const matchedNotes = tier.notes.filter(n =>
            !q || `${n.zh} ${n.en} ${n.tag} ${n.desc}`.toLowerCase().includes(q)
          );
          if (matchedNotes.length === 0) return '';
          const meta = RARITY_STYLES[tier.tierKey] || RARITY_STYLES.common;
          return `
            <div class="surface-inset overflow-hidden">
              <div class="${meta.cls} bg-[#22222b] px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
                <span class="font-bold text-base ${meta.color}">${escapeHtml(tier.title)}</span>
                <span class="px-3 py-0.5 rounded-full text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/35">${escapeHtml(tier.chord)}</span>
              </div>
              <div class="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                ${matchedNotes.map(n => `
                  <div class="surface-card p-3.5 space-y-2">
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="font-bold text-slate-100 text-[15px]">${highlightText(n.zh, viewState.melodySearch)}</div>
                        <div class="text-xs text-slate-400">${highlightText(n.en, viewState.melodySearch)}</div>
                      </div>
                      <span class="px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${NOTE_TAG_STYLES[n.tagClass] || 'bg-white/10 text-slate-300 border-white/15'}">
                        ${escapeHtml(n.tag)}
                      </span>
                    </div>
                    <p class="text-sm text-slate-300 leading-relaxed">${highlightText(n.desc, viewState.melodySearch)}</p>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }).filter(Boolean);

      melodyMount.innerHTML = blocks.length > 0
        ? blocks.join('')
        : renderEmptyState({ title: '無符合的狩獵笛音符', desc: '請調整關鍵字或稀有度篩選。' });
    };

    const renderAmmo = () => {
      const q = viewState.ammoSearch.trim().toLowerCase();
      if (viewState.ammoSubTab === 'bow') {
        const coatings = db.ammo.bowCoatings.filter(c => !q || `${c.name} ${c.effect}`.toLowerCase().includes(q));
        ammoMount.innerHTML = `
          <div class="space-y-4">
            <p class="text-sm text-slate-300">${escapeHtml(db.ammo.bowCoatingsIntro)}</p>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${coatings.map(c => `
                <div class="surface-card p-4 space-y-1">
                  <div class="font-bold text-[#f3e5ab]">${highlightText(c.name, viewState.ammoSearch)}</div>
                  <p class="text-sm text-slate-300 leading-relaxed">${highlightText(c.effect, viewState.ammoSearch)}</p>
                </div>
              `).join('')}
            </div>
            <div class="surface-inset p-4 space-y-2 border-l-4 border-l-[#d4af37]">
              <h4 class="font-bold text-[#d4af37] text-sm">⚙️ 彈藥製作變體規則 (Variant: Crafting Ammunition)</h4>
              <ul class="space-y-1.5 text-sm text-slate-300 list-disc pl-5">
                ${db.ammo.craftingVariant.map(v => `<li><strong class="text-slate-100">${escapeHtml(v.target)}：</strong>${escapeHtml(v.rule)}</li>`).join('')}
              </ul>
            </div>
          </div>
        `;
        return;
      }

      const tbl = viewState.ammoSubTab === 'heavy'
        ? db.ammo.heavyBowgun
        : viewState.ammoSubTab === 'light'
          ? db.ammo.lightBowgun
          : db.ammo.dualRepeaters;

      const rows = tbl.rows.filter(r => !q || r.join(' ').toLowerCase().includes(q));
      if (rows.length === 0) {
        ammoMount.innerHTML = renderEmptyState({ title: '無符合的彈藥條目', desc: '請嘗試更改篩選關鍵字。' });
        return;
      }

      ammoMount.innerHTML = `
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr>${tbl.headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  ${r.map((cell, idx) => `<td class="${idx === 0 ? 'font-bold text-slate-100 whitespace-nowrap' : ''}">${highlightText(cell, viewState.ammoSearch)}</td>`).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    };

    tabMount.querySelector('#melody-search').addEventListener('input', (e) => {
      viewState.melodySearch = e.target.value;
      renderMelodies();
    });
    tabMount.querySelectorAll('[data-mtier]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.melodyTier = btn.dataset.mtier;
        tabMount.querySelectorAll('[data-mtier]').forEach(b => b.classList.toggle('active', b === btn));
        renderMelodies();
      });
    });
    tabMount.querySelectorAll('[data-ammo-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.ammoSubTab = btn.dataset.ammoTab;
        tabMount.querySelectorAll('[data-ammo-tab]').forEach(b => b.classList.toggle('active', b === btn));
        renderAmmo();
      });
    });
    tabMount.querySelector('#ammo-search').addEventListener('input', (e) => {
      viewState.ammoSearch = e.target.value;
      renderAmmo();
    });

    renderMelodies();
    renderAmmo();
  }

  // -------- TAB 3: Equipment Enhancement & Attunement --------
  function renderEquipmentRules() {
    const eq = db.equipment;
    const renderUpgradeTable = (tbl) => `
      <div class="data-table-wrap">
        <table class="data-table">
          <thead><tr>${tbl.headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>
            ${tbl.rows.map((r, idx) => {
              const colors = ['text-slate-200', 'text-emerald-400', 'text-sky-400', 'text-purple-400', 'text-orange-400'];
              return `<tr>${r.map((c, ci) => `<td class="${ci === 0 ? 'font-bold ' + (colors[idx] || '') : ''}">${escapeHtml(c)}</td>`).join('')}</tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    tabMount.innerHTML = `
      <div class="space-y-5">
        <section class="surface-panel p-5 sm:p-6 space-y-3">
          <h2 class="text-lg sm:text-xl font-bold text-[#d4af37] border-b border-white/10 pb-3">✨ 同調規則 (Attunement)</h2>
          <p class="text-sm text-slate-300">${escapeHtml(eq.attunement.intro)}</p>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            ${eq.attunement.slots.map((s, i) => `
              <div class="surface-inset p-4 flex items-start gap-3">
                <span class="w-7 h-7 rounded-lg bg-[#d4af37]/15 border border-[#d4af37]/40 text-[#d4af37] font-bold text-sm flex items-center justify-center shrink-0">${i + 1}</span>
                <span class="text-sm text-slate-200 leading-relaxed">${escapeHtml(s)}</span>
              </div>
            `).join('')}
          </div>
          <div class="surface-inset p-3.5 text-sm text-amber-200/90 border-l-4 border-l-[#d4af37]">
            <i class="fa-solid fa-circle-info mr-1.5 text-[#d4af37]"></i>${escapeHtml(eq.attunement.note)}
          </div>
        </section>

        <section class="surface-panel p-5 sm:p-6 space-y-4">
          <h2 class="text-lg sm:text-xl font-bold text-[#d4af37] border-b border-white/10 pb-3">🛡️ 防具強化與稀有度 (Armor Upgrades)</h2>
          ${renderUpgradeTable(eq.armorUpgrades)}
          <div class="surface-inset p-4 space-y-2">
            <h3 class="font-bold text-sky-300 text-sm">防具 稀有 (Rare)+ 屬性獎勵（每次升級任選一項）</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              ${eq.armorRareBonuses.map(b => `<div class="surface-card px-3.5 py-2.5 text-sm text-slate-200 font-medium text-center">${escapeHtml(b)}</div>`).join('')}
            </div>
          </div>
        </section>

        <section class="surface-panel p-5 sm:p-6 space-y-4">
          <h2 class="text-lg sm:text-xl font-bold text-[#d4af37] border-b border-white/10 pb-3">⚔️ 武器強化與稀有度 (Weapon Upgrades)</h2>
          ${renderUpgradeTable(eq.weaponUpgrades)}
          <p class="text-sm text-slate-400"><i class="fa-solid fa-hand-fist text-[#d4af37] mr-1.5"></i>${escapeHtml(eq.unarmedNote)}</p>
        </section>
      </div>
    `;
  }

  // -------- TAB 4: Materials & Interactive Status Index --------
  function renderMaterialsAppendix() {
    const app = db.materialsAppendix;
    tabMount.innerHTML = `
      <div class="space-y-5">
        <section class="surface-panel p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div>
              <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">🛑 狀態術語對照表 (Conditions Index)</h2>
              <p class="text-xs text-slate-400 mt-0.5">點擊任一狀態卡片，可直接跳轉至「異常狀態速查手冊」查看詳細規則。</p>
            </div>
            <button type="button" id="jump-status-all" class="btn-gold px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2">
              <i class="fa-solid fa-skull-crossbones"></i> 前往完整異常狀態速查 ↗
            </button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            ${app.statusIndex.map(s => {
              const kw = s.label.split(' ')[0];
              return `
                <button type="button" data-jump-status="${escapeHtml(kw)}"
                  class="surface-inset hover:border-[#d4af37]/60 hover:bg-[#25252f] px-4 py-2.5 flex items-center justify-between gap-2 text-left transition cursor-pointer">
                  <span class="text-sm text-slate-200 font-medium">${escapeHtml(s.label)}</span>
                  <span class="text-xs font-bold text-rose-400">${escapeHtml(s.badge)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section class="surface-panel p-5 sm:p-6 space-y-3">
            <h2 class="text-lg font-bold text-[#d4af37] border-b border-white/10 pb-2.5">🛡️ 防具素材鑲嵌限制</h2>
            <ul class="space-y-2.5 text-sm text-slate-300 leading-relaxed">
              ${app.armorRules.map(r => `<li class="flex items-start gap-2"><span class="text-[#d4af37] mt-1">•</span><span>${escapeHtml(r)}</span></li>`).join('')}
            </ul>
          </section>

          <section class="surface-panel p-5 sm:p-6 space-y-3">
            <h2 class="text-lg font-bold text-[#d4af37] border-b border-white/10 pb-2.5">⚔️ 武器素材鑲嵌限制</h2>
            <ul class="space-y-2.5 text-sm text-slate-300 leading-relaxed">
              ${app.weaponRules.map(r => `<li class="flex items-start gap-2"><span class="text-[#d4af37] mt-1">•</span><span>${escapeHtml(r)}</span></li>`).join('')}
            </ul>
          </section>
        </div>

        <section class="surface-panel p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="surface-inset p-4 space-y-1.5">
            <h3 class="font-bold text-[#f3e5ab] text-sm">💍 飾品 (Trinkets)</h3>
            <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(app.trinkets)}</p>
          </div>
          <div class="surface-inset p-4 space-y-1.5">
            <h3 class="font-bold text-[#f3e5ab] text-sm">🎭 外觀插槽 (Cosmetic Slot)</h3>
            <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(app.cosmeticSlot)}</p>
          </div>
        </section>
      </div>
    `;

    tabMount.querySelector('#jump-status-all')?.addEventListener('click', () => navigate('status'));
    tabMount.querySelectorAll('[data-jump-status]').forEach(btn => {
      btn.addEventListener('click', () => navigate('status', { search: btn.dataset.jumpStatus }));
    });
  }

  // Tab Click Listeners
  container.querySelectorAll('#weapons-tabs [data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      viewState.activeTab = btn.dataset.tab;
      renderActiveTab();
    });
  });

  renderActiveTab();

  // If deep-linked to a specific weapon, open its modal automatically
  if (params.weaponId) {
    const target = db.weapons.find(w => w.id === params.weaponId);
    if (target) openWeaponDetailModal(target);
  }
}
