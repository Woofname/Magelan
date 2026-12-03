/**
 * 魔物獵人 D&D 資料百科 (Reactive View — 資料來源: data/compendium.json)
 */
import { loadDB, store } from '../db.js';
import { escapeHtml, highlightText, splitBilingual, copyText, showToast, renderEmptyState } from '../ui.js';

const viewState = {
  activeTab: 'weapons', // 'weapons' | 'items' | 'shops' | 'crafting' | 'resources' | 'bastion'
  gearSearch: '',
  gearType: 'all',
  itemSearch: '',
  itemRarity: 'all',
  shopId: 'provision',
  shopSearch: '',
  shopSort: 'default',
  shopView: 'cards',
  shopSubFilter: 'all',
  cartOpen: false,
  craftSearch: '',
  craftTool: 'all',
  resType: 'all',
  resSearch: '',
  resRarity: 'all',
  resSort: 'default',
  resCraftOnly: false,
  resView: 'cards'
};

function parseWeightLb(w) {
  if (!w) return 0;
  const m = String(w).match(/(\d+(?:\.\d+)?)\s*lb/i);
  return m ? parseFloat(m[1]) : 0;
}

function formatWeightLb(lb) {
  if (!lb) return '0 lb.';
  const rounded = Math.round(lb * 100) / 100;
  return `${rounded} lb.`;
}

function formatGp(val) {
  if (!val) return '0 gp';
  const r = Math.round(val * 100) / 100;
  return `${r.toLocaleString()} gp`;
}

function parseCurrencyToGp(valStr) {
  if (typeof valStr === 'number') return valStr;
  if (!valStr) return 0;
  const s = String(valStr).toLowerCase().replace(/,/g, '');
  const m = s.match(/(\d+(?:\.\d+)?)\s*(pp|gp|ep|sp|cp)/);
  if (!m) {
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }
  const num = parseFloat(m[1]);
  const unit = m[2];
  if (unit === 'pp') return num * 10;
  if (unit === 'gp') return num;
  if (unit === 'ep') return num * 0.5;
  if (unit === 'sp') return num * 0.1;
  if (unit === 'cp') return num * 0.01;
  return num;
}

function getAmmoCategory(name) {
  const s = String(name || '');
  if (s.includes('瓶') || /coating/i.test(s)) return { key: 'coating', label: '弓箭塗層' };
  if (/repeater|雙重連射|烈焰彈|低溫彈|風暴彈|黏渣彈|極光彈|全貫通|神射手|暮光彈/i.test(s)) return { key: 'repeater', label: '連射弩專用' };
  return { key: 'bowgun', label: '輕／重弩彈藥' };
}

function getResourceRarityClass(rarity) {
  const r = String(rarity || '').toLowerCase();
  if (r.includes('legendary')) return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';
  if (r.includes('very rare')) return 'bg-orange-500/15 text-orange-300 border-orange-500/40';
  if (r.includes('rare')) return 'bg-purple-500/15 text-purple-300 border-purple-500/40';
  if (r.includes('uncommon')) return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
  return 'bg-white/10 text-slate-300 border-white/15';
}

export async function renderCompendiumView(container, params = {}, navigate) {
  const db = await loadDB('compendium');

  if (params.tab) viewState.activeTab = params.tab;
  if (typeof params.search === 'string') {
    if (viewState.activeTab === 'items') {
      viewState.itemSearch = params.search;
      viewState.itemRarity = 'all';
    } else if (viewState.activeTab === 'crafting') {
      viewState.craftSearch = params.search;
      viewState.craftTool = 'all';
    } else if (viewState.activeTab === 'resources') {
      viewState.resSearch = params.search;
      viewState.resType = 'all';
      viewState.resRarity = 'all';
    } else if (viewState.activeTab === 'weapons') {
      viewState.gearSearch = params.search;
    }
  }

  // Build item description lookup map for shop items
  const descLookup = new Map();
  for (const item of db.items) {
    const key = item.name.toLowerCase().trim();
    descLookup.set(key, item.desc || '');
    const { zh, en } = splitBilingual(item.name);
    if (zh) descLookup.set(zh.toLowerCase(), item.desc || '');
    if (en) descLookup.set(en.toLowerCase(), item.desc || '');
  }
  const resolveDesc = (item) => {
    if (item.desc) return item.desc;
    const raw = (item.name || '').toLowerCase().trim();
    if (descLookup.has(raw)) return descLookup.get(raw);
    const { zh, en } = splitBilingual(item.name);
    return descLookup.get(zh.toLowerCase()) || descLookup.get(en.toLowerCase()) || '公會常備狩獵物資。';
  };

  const tabs = [
    { id: 'weapons', icon: 'fa-khanda', label: '武器與防具' },
    { id: 'items', icon: 'fa-flask', label: `道具與魔法庫 (${db.items.length})` },
    { id: 'shops', icon: 'fa-shop', label: '商店與採購車' },
    { id: 'crafting', icon: 'fa-hammer', label: '萬物調合配方' },
    { id: 'resources', icon: 'fa-leaf', label: '採集素材一覽' },
    { id: 'bastion', icon: 'fa-seedling', label: '艾路農場與據點' }
  ];

  container.innerHTML = `
    <div class="view-enter max-w-[1440px] mx-auto space-y-5">
      <section class="surface-panel gold-shimmer p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div class="flex items-start sm:items-center gap-3.5">
            <div class="w-12 h-12 rounded-xl bg-[#121216] border border-[#d4af37]/40 text-sky-400 flex items-center justify-center text-xl shadow-lg shrink-0">
              <i class="fa-solid fa-book-bookmark"></i>
            </div>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold text-[#d4af37] tracking-wide">${escapeHtml(db.meta.title)}</h1>
              <p class="text-sm text-slate-400 mt-0.5">${escapeHtml(db.meta.subtitle)} — 依據 <em class="text-slate-300">${escapeHtml(db.meta.source)}</em> 校訂</p>
            </div>
          </div>
        </div>

        <nav class="flex flex-wrap gap-2" id="comp-tabs">
          ${tabs.map(t => `
            <button type="button" data-ctab="${t.id}" class="seg-btn ${viewState.activeTab === t.id ? 'active' : ''} border border-white/10">
              <i class="fa-solid ${t.icon} mr-1.5"></i>${escapeHtml(t.label)}
            </button>
          `).join('')}
        </nav>
      </section>

      <div id="comp-tab-mount"></div>
    </div>
  `;

  const mount = container.querySelector('#comp-tab-mount');

  function renderActiveTab() {
    container.querySelectorAll('#comp-tabs [data-ctab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.ctab === viewState.activeTab);
    });
    if (viewState.activeTab === 'weapons') renderGearTab();
    else if (viewState.activeTab === 'items') renderItemsTab();
    else if (viewState.activeTab === 'shops') renderShopsTab();
    else if (viewState.activeTab === 'crafting') renderCraftingTab();
    else if (viewState.activeTab === 'resources') renderResourcesTab();
    else renderBastionTab();
  }

  // ==================== TAB 1: WEAPONS & ARMOR ====================
  function renderGearTab() {
    mount.innerHTML = `
      <div class="surface-panel p-5 sm:p-6 space-y-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">⚔️ 武器與防具基礎表 (Weapons &amp; Armor)</h2>
            <p class="text-sm text-slate-400 mt-0.5">查詢所有獵人專屬武器基礎數值與防具護甲表（原書 21 種武器 + 1 種擴充變體）</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="comp-jump-weapons" class="btn-gold px-3.5 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center gap-1.5">
              <i class="fa-solid fa-shield-halved"></i> 查看完整武器稀有度與動作表 ↗
            </button>
            <input type="text" id="gear-search" value="${escapeHtml(viewState.gearSearch)}" placeholder="搜尋裝備名稱或屬性..."
              class="portal-input px-3 py-2 text-sm w-48 sm:w-56" />
            <select id="gear-type" class="portal-select px-3 py-2 text-sm">
              <option value="all" ${viewState.gearType === 'all' ? 'selected' : ''}>全部裝備</option>
              <option value="melee" ${viewState.gearType === 'melee' ? 'selected' : ''}>近戰武器</option>
              <option value="ranged" ${viewState.gearType === 'ranged' ? 'selected' : ''}>遠程武器</option>
              <option value="armor" ${viewState.gearType === 'armor' ? 'selected' : ''}>防具 (Armor)</option>
            </select>
          </div>
        </div>

        <div id="gear-weapons-wrap" class="space-y-3">
          <h3 class="text-base font-bold text-slate-100 border-l-4 border-[#d4af37] pl-3">武器清單 (Weapons)</h3>
          <div id="gear-weapons-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5"></div>
        </div>

        <div id="gear-armors-wrap" class="space-y-3">
          <h3 class="text-base font-bold text-slate-100 border-l-4 border-sky-400 pl-3">防具清單 (Armor)</h3>
          <div id="gear-armors-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5"></div>
        </div>

        <div class="surface-inset p-5 space-y-3">
          <h3 class="text-base font-bold text-[#d4af37]"><i class="fa-solid fa-scroll mr-1.5"></i>AGtMH 特殊裝備規則補充（PDF p. 82）</h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${db.gearSpecialRules.map(r => `
              <div class="surface-card p-4 space-y-1.5">
                <h4 class="font-bold text-sm ${r.accent === 'sky' ? 'text-sky-400' : 'text-amber-400'}">${r.icon} ${escapeHtml(r.title)}</h4>
                <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(r.body)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    const updateGear = () => {
      const q = viewState.gearSearch.trim().toLowerCase();
      const showWeapons = viewState.gearType !== 'armor';
      const showArmors = viewState.gearType === 'all' || viewState.gearType === 'armor';

      mount.querySelector('#gear-weapons-wrap').classList.toggle('hidden', !showWeapons);
      mount.querySelector('#gear-armors-wrap').classList.toggle('hidden', !showArmors);

      if (showWeapons) {
        const fw = db.weapons.filter(w => {
          if (viewState.gearType === 'melee' && w.type !== 'melee') return false;
          if (viewState.gearType === 'ranged' && w.type !== 'ranged') return false;
          if (!q) return true;
          return `${w.name} ${w.damage} ${w.props}`.toLowerCase().includes(q);
        });
        mount.querySelector('#gear-weapons-grid').innerHTML = fw.length
          ? fw.map(w => {
              const { zh, en } = splitBilingual(w.name);
              return `
                <div class="surface-card p-4 space-y-2">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="font-bold text-slate-100">${highlightText(zh, viewState.gearSearch)}</div>
                      ${en ? `<div class="text-xs text-slate-400">${highlightText(en, viewState.gearSearch)}</div>` : ''}
                    </div>
                    <span class="px-2.5 py-0.5 rounded-md text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/40 shrink-0">${w.cost} gp</span>
                  </div>
                  <div class="flex flex-wrap gap-1.5 text-xs">
                    <span class="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 font-semibold">${highlightText(w.damage, viewState.gearSearch)}</span>
                    <span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">⚖️ ${escapeHtml(w.weight)}</span>
                    <span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">${w.type === 'melee' ? '近戰' : '遠程'}</span>
                  </div>
                  <p class="text-xs text-slate-400 leading-relaxed">${highlightText(w.props, viewState.gearSearch)}</p>
                </div>
              `;
            }).join('')
          : `<div class="col-span-full text-sm text-slate-500 italic py-4">無符合的武器條目</div>`;
      }

      if (showArmors) {
        const fa = db.armors.filter(a => !q || `${a.name} ${a.category} ${a.ac}`.toLowerCase().includes(q));
        mount.querySelector('#gear-armors-grid').innerHTML = fa.length
          ? fa.map(a => {
              const { zh, en } = splitBilingual(a.name);
              return `
                <div class="surface-card p-4 space-y-2">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="font-bold text-slate-100">${highlightText(zh, viewState.gearSearch)}</div>
                      ${en ? `<div class="text-xs text-slate-400">${highlightText(en, viewState.gearSearch)}</div>` : ''}
                    </div>
                    <span class="px-2.5 py-0.5 rounded-md text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/40 shrink-0">${a.cost} gp</span>
                  </div>
                  <div class="flex flex-wrap gap-1.5 text-xs">
                    <span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold">AC ${escapeHtml(a.ac)}</span>
                    <span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">${escapeHtml(a.category)}</span>
                    <span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">⚖️ ${escapeHtml(a.weight)}</span>
                  </div>
                  <div class="text-xs text-slate-400 flex gap-3">
                    <span>力量需求：${escapeHtml(a.strength)}</span>
                    <span>隱匿：${escapeHtml(a.stealth)}</span>
                  </div>
                </div>
              `;
            }).join('')
          : `<div class="col-span-full text-sm text-slate-500 italic py-4">無符合的防具條目</div>`;
      }
    };

    mount.querySelector('#comp-jump-weapons').addEventListener('click', () => navigate('weapons'));
    mount.querySelector('#gear-search').addEventListener('input', (e) => { viewState.gearSearch = e.target.value; updateGear(); });
    mount.querySelector('#gear-type').addEventListener('change', (e) => { viewState.gearType = e.target.value; updateGear(); });
    updateGear();
  }

  // ==================== TAB 2: ITEMS & MAGIC ITEMS ====================
  function renderItemsTab() {
    mount.innerHTML = `
      <div class="surface-panel p-5 sm:p-6 space-y-5">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">🧪 獵人道具與魔法庫 (Items &amp; Magic Items)</h2>
            <p class="text-sm text-slate-400 mt-0.5">收錄狩獵道具、陷阱、笛類飾品、僅限調合食物與 18 項官方魔法藥水／奇物。</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <input type="text" id="item-search" value="${escapeHtml(viewState.itemSearch)}" placeholder="搜尋道具名稱或效果..."
              class="portal-input px-3.5 py-2 text-sm w-56 sm:w-64" />
            <select id="item-rarity" class="portal-select px-3 py-2 text-sm">
              <option value="all" ${viewState.itemRarity === 'all' ? 'selected' : ''}>全部道具與魔法物品</option>
              <option value="item" ${viewState.itemRarity === 'item' ? 'selected' : ''}>📦 狩獵道具 (Item)</option>
              <option value="craftonly" ${viewState.itemRarity === 'craftonly' ? 'selected' : ''}>🍳 僅限調合 / 調合規則</option>
              <option value="magic" ${viewState.itemRarity === 'magic' ? 'selected' : ''}>🧪 全部魔法物品</option>
              <option value="common" ${viewState.itemRarity === 'common' ? 'selected' : ''}>✦ 魔法 — 普通 (Common)</option>
              <option value="uncommon" ${viewState.itemRarity === 'uncommon' ? 'selected' : ''}>✦ 魔法 — 非凡 (Uncommon)</option>
              <option value="rare" ${viewState.itemRarity === 'rare' ? 'selected' : ''}>✦ 魔法 — 珍稀 (Rare)</option>
              <option value="very rare" ${viewState.itemRarity === 'very rare' ? 'selected' : ''}>✦ 魔法 — 極珍稀 (Very Rare)</option>
            </select>
          </div>
        </div>
        <div id="items-count" class="text-xs font-semibold text-slate-400"></div>
        <div id="items-grid" class="grid grid-cols-1 md:grid-cols-2 gap-4"></div>
      </div>
    `;

    const updateItems = () => {
      const q = viewState.itemSearch.trim().toLowerCase();
      const rf = viewState.itemRarity;
      const list = db.items.filter(item => {
        if (rf === 'item' && (item.rarity !== 'item' || item.craftOnly)) return false;
        if (rf === 'craftonly' && !item.craftOnly) return false;
        if (rf === 'magic' && item.rarity !== 'magic') return false;
        if (['common', 'uncommon', 'rare', 'very rare'].includes(rf) && (item.magicRarity || '').toLowerCase() !== rf) return false;
        if (!q) return true;
        return `${item.name} ${item.desc || ''} ${item.magicRarity || ''} ${item.magicType || ''}`.toLowerCase().includes(q);
      });

      mount.querySelector('#items-count').textContent = `顯示 ${list.length} / ${db.items.length} 項物品`;
      const grid = mount.querySelector('#items-grid');
      if (list.length === 0) {
        grid.innerHTML = `<div class="col-span-full">${renderEmptyState({ title: '無符合條件的道具', desc: '請嘗試調整關鍵字或稀有度篩選。' })}</div>`;
        return;
      }

      grid.innerHTML = list.map((item, idx) => {
        const { zh, en } = splitBilingual(item.name);
        const costText = item.costLabel || (item.cost != null ? `${item.cost} gp` : '—');
        const magicMeta = item.magicRarity ? db.magicRarityMeta[item.magicRarity.toLowerCase()] : null;
        const magicTypeLabel = item.magicType ? (db.magicTypeZh[item.magicType] || item.magicType) : '';

        return `
          <article class="surface-card surface-card-interactive p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div class="space-y-2.5">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <h3 class="font-bold text-slate-100 text-base leading-snug">${highlightText(zh, viewState.itemSearch)}</h3>
                  ${en ? `<div class="text-xs text-slate-400 mt-0.5">${highlightText(en, viewState.itemSearch)}</div>` : ''}
                </div>
                <span class="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/40 shrink-0">${escapeHtml(costText)}</span>
              </div>
              <div class="flex flex-wrap gap-1.5 text-xs">
                ${magicMeta ? `<span class="px-2 py-0.5 rounded font-bold border border-white/15 bg-white/10 text-slate-100">${escapeHtml(magicMeta.label)}</span>` : ''}
                ${magicTypeLabel ? `<span class="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 font-semibold">${escapeHtml(magicTypeLabel)}</span>` : ''}
                ${item.craftOnly ? `<span class="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40 font-bold">🍳 僅限調合</span>` : ''}
                ${item.weight && item.weight !== '—' ? `<span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">⚖️ ${escapeHtml(item.weight)}</span>` : ''}
              </div>
              <p class="text-[14px] text-slate-300 leading-relaxed">${highlightText(item.desc || '', viewState.itemSearch)}</p>
            </div>
            <div class="flex justify-end pt-2 border-t border-white/5">
              <button type="button" data-copy-item="${idx}" class="text-xs text-slate-400 hover:text-[#d4af37] inline-flex items-center gap-1">
                <i class="fa-regular fa-copy"></i> 複製效果
              </button>
            </div>
          </article>
        `;
      }).join('');

      grid.querySelectorAll('[data-copy-item]').forEach(btn => {
        btn.addEventListener('click', () => {
          const it = list[Number(btn.dataset.copyItem)];
          if (it) copyText(`【${it.name}】(${it.costLabel || (it.cost != null ? it.cost + ' gp' : '—')})\n${it.desc || ''}`, `已複製「${it.name}」！`);
        });
      });
    };

    mount.querySelector('#item-search').addEventListener('input', (e) => { viewState.itemSearch = e.target.value; updateItems(); });
    mount.querySelector('#item-rarity').addEventListener('change', (e) => { viewState.itemRarity = e.target.value; updateItems(); });
    updateItems();
  }

  // ==================== TAB 3: SHOPS & PERSISTENT CART ====================
  function renderShopsTab() {
    const shopBtns = [
      { id: 'provision', icon: '🧪', label: '公會補給所' },
      { id: 'general', icon: '🎒', label: '萬能雜貨鋪' },
      { id: 'smithy', icon: '⚒️', label: '鐵匠鋪' },
      { id: 'ammo', icon: '🏹', label: '彈藥專賣商' },
      { id: 'traveling', icon: '🐪', label: '流浪商人價目表' }
    ];

    mount.innerHTML = `
      <div class="surface-panel p-5 sm:p-6 space-y-5">
        <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">🛒 商店與市場清單 (Shops &amp; Vendors)</h2>
            <p class="text-sm text-slate-400 mt-0.5">查詢五大官方商店售價、重量與效果，並隨時加入右側／上方採購試算車（自動儲存）。</p>
          </div>
          <div class="flex flex-wrap gap-1.5" id="shop-selector">
            ${shopBtns.map(b => `
              <button type="button" data-shop="${b.id}" class="filter-pill ${viewState.shopId === b.id ? 'active' : ''}">
                ${b.icon} ${b.label}
              </button>
            `).join('')}
          </div>
        </div>

        <!-- Persistent Shopping Cart Bar & Expandable Drawer -->
        <div id="shop-cart-bar" class="surface-inset border-[#d4af37]/35 overflow-hidden"></div>

        <!-- Shop Controls (hidden for traveling) -->
        <div id="shop-controls" class="space-y-3">
          <div class="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div class="relative flex-1">
              <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-sm"></i>
              <input type="text" id="shop-search" value="${escapeHtml(viewState.shopSearch)}" placeholder="搜尋商店商品名稱或效果..."
                class="portal-input w-full pl-10 pr-4 py-2 text-sm" />
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="shop-sort" class="portal-select px-3 py-2 text-sm">
                <option value="default" ${viewState.shopSort === 'default' ? 'selected' : ''}>預設排序</option>
                <option value="price-asc" ${viewState.shopSort === 'price-asc' ? 'selected' : ''}>價格：低 → 高</option>
                <option value="price-desc" ${viewState.shopSort === 'price-desc' ? 'selected' : ''}>價格：高 → 低</option>
              </select>
              <div class="seg-control">
                <button type="button" data-sview="cards" class="seg-btn ${viewState.shopView === 'cards' ? 'active' : ''}"><i class="fa-solid fa-table-cells-large"></i></button>
                <button type="button" data-sview="table" class="seg-btn ${viewState.shopView === 'table' ? 'active' : ''}"><i class="fa-solid fa-list"></i></button>
              </div>
            </div>
          </div>
          <div id="shop-subfilters" class="flex flex-wrap gap-1.5"></div>
          <div id="shop-count" class="text-xs font-semibold text-slate-400"></div>
        </div>

        <!-- Shop Content Mount -->
        <div id="shop-content"></div>
      </div>
    `;

    const cartBarEl = mount.querySelector('#shop-cart-bar');
    const controlsEl = mount.querySelector('#shop-controls');
    const subfiltersEl = mount.querySelector('#shop-subfilters');
    const shopCountEl = mount.querySelector('#shop-count');
    const shopContentEl = mount.querySelector('#shop-content');

    const renderCart = () => {
      const entries = Object.values(store.state.shopCart);
      const totalQty = entries.reduce((s, c) => s + c.qty, 0);
      const totalGp = entries.reduce((s, c) => s + c.unitGp * c.qty, 0);
      const totalLb = entries.reduce((s, c) => s + parseWeightLb(c.weight) * c.qty, 0);

      cartBarEl.innerHTML = `
        <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <span class="font-bold text-sm text-[#d4af37] flex items-center gap-2">
              <i class="fa-solid fa-cart-shopping"></i> 採購試算清單
            </span>
            <span class="px-2.5 py-0.5 rounded-md text-xs font-bold bg-white/5 text-slate-200 border border-white/10">共 ${totalQty} 件</span>
            <span class="px-2.5 py-0.5 rounded-md text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/35">💰 ${formatGp(totalGp)}</span>
            <span class="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-white/5 text-slate-300 border border-white/10">⚖️ ${formatWeightLb(totalLb)}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="cart-toggle" class="btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold">
              ${viewState.cartOpen ? '收合明細 ▲' : '展開明細 ▼'}
            </button>
            <button type="button" id="cart-copy" ${totalQty === 0 ? 'disabled' : ''} class="btn-gold px-3 py-1.5 rounded-lg text-xs disabled:opacity-40">
              <i class="fa-regular fa-copy mr-1"></i>複製清單
            </button>
            <button type="button" id="cart-clear" ${totalQty === 0 ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-950/60 text-rose-300 border border-rose-500/40 hover:bg-rose-900/70 disabled:opacity-40">
              清空
            </button>
          </div>
        </div>
        <div class="${viewState.cartOpen ? '' : 'hidden'} border-t border-white/10 px-4 py-3 bg-[#101015] space-y-2 max-h-72 overflow-y-auto">
          ${entries.length === 0
            ? '<p class="text-xs text-slate-500 text-center py-3">尚未加入任何商品，點擊下方「+ 加入清單」開始試算。</p>'
            : entries.map(c => `
                <div class="surface-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="px-1.5 py-0.5 rounded bg-white/5 text-slate-400 text-[10px]">${escapeHtml(c.shopLabel)}</span>
                      <span class="font-bold text-slate-100 text-sm">${escapeHtml(c.name)}</span>
                    </div>
                    <div class="text-slate-400 mt-0.5">單價 ${escapeHtml(c.costDisplay)} · 小計 <strong class="text-[#f3e5ab]">${formatGp(c.unitGp * c.qty)}</strong>（${formatWeightLb(parseWeightLb(c.weight) * c.qty)}）</div>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" data-cqty="-1" data-ckey="${escapeHtml(c.key)}" class="btn-ghost w-7 h-7 rounded flex items-center justify-center font-bold">-</button>
                    <span class="w-7 text-center font-mono font-bold text-slate-100">${c.qty}</span>
                    <button type="button" data-cqty="1" data-ckey="${escapeHtml(c.key)}" class="btn-ghost w-7 h-7 rounded flex items-center justify-center font-bold">+</button>
                    <button type="button" data-crem="${escapeHtml(c.key)}" class="text-slate-500 hover:text-rose-400 px-1.5"><i class="fa-solid fa-trash-can"></i></button>
                  </div>
                </div>
              `).join('')
          }
        </div>
      `;

      cartBarEl.querySelector('#cart-toggle')?.addEventListener('click', () => { viewState.cartOpen = !viewState.cartOpen; renderCart(); });
      cartBarEl.querySelector('#cart-clear')?.addEventListener('click', () => { store.clearCart(); renderCart(); renderShopBody(); showToast('已清空採購清單', 'gold'); });
      cartBarEl.querySelector('#cart-copy')?.addEventListener('click', () => {
        const lines = ['🛒 魔物獵人 D&D 採購清單', '--------------------------------'];
        for (const c of entries) {
          lines.push(`• [${c.shopLabel}] ${c.name} x${c.qty} — ${formatGp(c.unitGp * c.qty)}`);
        }
        lines.push('--------------------------------');
        lines.push(`總件數：${totalQty} 件｜總花費：${formatGp(totalGp)}｜總重量：${formatWeightLb(totalLb)}`);
        copyText(lines.join('\n'), '採購清單已複製至剪貼簿！');
      });
      cartBarEl.querySelectorAll('[data-cqty]').forEach(btn => {
        btn.addEventListener('click', () => {
          store.updateCartQty(btn.dataset.ckey, Number(btn.dataset.cqty));
          renderCart();
          renderShopBody();
        });
      });
      cartBarEl.querySelectorAll('[data-crem]').forEach(btn => {
        btn.addEventListener('click', () => {
          store.removeCartItem(btn.dataset.crem);
          renderCart();
          renderShopBody();
        });
      });
    };

    const renderShopBody = () => {
      const shopId = viewState.shopId;
      const isTraveling = shopId === 'traveling';
      controlsEl.classList.toggle('hidden', isTraveling);

      if (isTraveling) {
        shopContentEl.innerHTML = `
          <div class="space-y-4">
            <div class="surface-inset p-4 border-l-4 border-l-[#d4af37] text-sm text-slate-300 leading-relaxed">
              <strong class="text-[#d4af37]">🐪 流浪商人收購與販售規則：</strong>依魔物 CR 階級定價。一般部位依標準價計算；剝取／捕獲表 <strong class="text-rose-300">17–20 稀有素材</strong> 價格翻倍（2x）。點擊下方按鈕可直接加入採購車試算。
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${db.travelingTiers.map(t => `
                <div class="surface-card p-5 border-l-4 ${t.accentClass} space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <span class="px-2 py-0.5 rounded text-xs font-bold bg-white/10 text-slate-200">${escapeHtml(t.tier)}</span>
                      <h3 class="text-lg font-bold text-slate-100 mt-1">${escapeHtml(t.title)}</h3>
                    </div>
                    <div class="text-right text-xs">
                      <div class="text-[#f3e5ab] font-bold">一般：${t.normalCost.toLocaleString()} gp</div>
                      <div class="text-rose-300 font-bold">稀有：${t.rareCost.toLocaleString()} gp</div>
                    </div>
                  </div>
                  <p class="text-xs text-slate-400">代表魔物：${escapeHtml(t.examples)}</p>
                  <p class="text-sm text-slate-300 leading-relaxed">${t.desc}</p>
                  <div class="flex flex-wrap gap-2 pt-2 border-t border-white/5">
                    <button type="button" data-trav-add="normal" data-tid="${escapeHtml(t.id)}" class="btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold flex-1">
                      + 一般素材 (${t.normalCost.toLocaleString()} gp)
                    </button>
                    <button type="button" data-trav-add="rare" data-tid="${escapeHtml(t.id)}" class="btn-gold px-3 py-1.5 rounded-lg text-xs flex-1">
                      + 稀有素材 (${t.rareCost.toLocaleString()} gp)
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
        shopContentEl.querySelectorAll('[data-trav-add]').forEach(btn => {
          btn.addEventListener('click', () => {
            const tier = db.travelingTiers.find(x => x.id === btn.dataset.tid);
            if (!tier) return;
            const isRare = btn.dataset.travAdd === 'rare';
            const cost = isRare ? tier.rareCost : tier.normalCost;
            const label = `${tier.tier} ${isRare ? '稀有' : '一般'}魔物素材`;
            store.addCartItem({
              key: `traveling::${tier.id}::${isRare ? 'rare' : 'normal'}`,
              name: label,
              shopLabel: '流浪商人',
              unitGp: cost,
              costDisplay: `${cost.toLocaleString()} gp`,
              weight: '—'
            });
            renderCart();
            showToast(`已加入「${label}」至採購清單`, 'success');
          });
        });
        return;
      }

      // Subfilters for smithy / ammo
      if (shopId === 'smithy') {
        const subs = [
          { k: 'all', l: '全部商品' },
          { k: '冒險裝備', l: '🎒 冒險裝備' },
          { k: '工匠工具', l: '🛠️ 工匠工具' }
        ];
        subfiltersEl.innerHTML = subs.map(s => `<button type="button" data-ssub="${s.k}" class="filter-pill ${viewState.shopSubFilter === s.k ? 'active' : ''}">${s.l}</button>`).join('');
      } else if (shopId === 'ammo') {
        const subs = [
          { k: 'all', l: '全部彈藥與塗層' },
          { k: 'bowgun', l: '🔫 輕／重弩彈藥' },
          { k: 'repeater', l: '⚡ 雙重連射弩' },
          { k: 'coating', l: '🏹 弓箭塗層' }
        ];
        subfiltersEl.innerHTML = subs.map(s => `<button type="button" data-ssub="${s.k}" class="filter-pill ${viewState.shopSubFilter === s.k ? 'active' : ''}">${s.l}</button>`).join('');
      } else {
        subfiltersEl.innerHTML = '';
      }

      subfiltersEl.querySelectorAll('[data-ssub]').forEach(btn => {
        btn.addEventListener('click', () => {
          viewState.shopSubFilter = btn.dataset.ssub;
          renderShopBody();
        });
      });

      const rawList = db.shops[shopId] || [];
      const q = viewState.shopSearch.trim().toLowerCase();
      let list = rawList.filter(i => {
        if (shopId === 'smithy' && viewState.shopSubFilter !== 'all' && i.tag !== viewState.shopSubFilter) return false;
        if (shopId === 'ammo' && viewState.shopSubFilter !== 'all' && getAmmoCategory(i.name).key !== viewState.shopSubFilter) return false;
        if (!q) return true;
        return `${i.name} ${resolveDesc(i)} ${i.tag || ''} ${i.maxCap || ''}`.toLowerCase().includes(q);
      });

      if (viewState.shopSort === 'price-asc') list = [...list].sort((a, b) => parseCurrencyToGp(a.costText || a.cost) - parseCurrencyToGp(b.costText || b.cost));
      else if (viewState.shopSort === 'price-desc') list = [...list].sort((a, b) => parseCurrencyToGp(b.costText || b.cost) - parseCurrencyToGp(a.costText || a.cost));

      shopCountEl.textContent = `${db.shopLabels[shopId] || shopId}：顯示 ${list.length} / ${rawList.length} 項商品`;

      if (list.length === 0) {
        shopContentEl.innerHTML = renderEmptyState({ title: '商店查無符合商品', desc: '請調整搜尋字詞或分類。' });
        return;
      }

      const shopLabel = db.shopLabels[shopId] || shopId;
      const getCartKey = (item) => `${shopId}::${item.name}`;

      if (viewState.shopView === 'cards') {
        shopContentEl.innerHTML = `
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            ${list.map((item, idx) => {
              const { zh, en } = splitBilingual(item.name);
              const costDisplay = item.costText || (item.cost != null ? `${item.cost} gp` : '—');
              const desc = resolveDesc(item);
              const qtyInCart = store.state.shopCart[getCartKey(item)]?.qty || 0;
              return `
                <article class="surface-card surface-card-interactive p-4 flex flex-col justify-between gap-3">
                  <div class="space-y-2.5">
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <h4 class="font-bold text-slate-100 text-[15px] leading-snug">${highlightText(zh, viewState.shopSearch)}</h4>
                        ${en ? `<div class="text-xs text-slate-400 mt-0.5 truncate" title="${escapeHtml(en)}">${highlightText(en, viewState.shopSearch)}</div>` : ''}
                      </div>
                      <span class="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/40 shrink-0">${escapeHtml(costDisplay)}</span>
                    </div>
                    <div class="flex flex-wrap gap-1.5 text-xs">
                      <span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">⚖️ ${escapeHtml(item.weight || '—')}</span>
                      ${item.tag ? `<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">${escapeHtml(item.tag)}</span>` : ''}
                      ${item.maxCap ? `<span class="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 font-semibold">📦 ${escapeHtml(item.maxCap)}</span>` : ''}
                    </div>
                    <p class="text-[13.5px] text-slate-300 leading-relaxed">${highlightText(desc, viewState.shopSearch)}</p>
                  </div>
                  <div class="pt-2 border-t border-white/5 flex justify-end">
                    <button type="button" data-shop-add="${idx}" class="${qtyInCart > 0 ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/45 hover:bg-emerald-500 hover:text-slate-950' : 'btn-ghost'} px-3 py-1.5 rounded-lg text-xs font-bold transition">
                      ${qtyInCart > 0 ? `✓ 已在清單 (${qtyInCart}) +1` : '+ 加入採購清單'}
                    </button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        `;
      } else {
        shopContentEl.innerHTML = `
          <div class="data-table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>商品名稱</th>
                  <th class="w-28">售價</th>
                  <th class="w-24">重量</th>
                  <th>效果說明</th>
                  <th class="w-32 text-right">採購</th>
                </tr>
              </thead>
              <tbody>
                ${list.map((item, idx) => {
                  const { zh, en } = splitBilingual(item.name);
                  const costDisplay = item.costText || (item.cost != null ? `${item.cost} gp` : '—');
                  const qtyInCart = store.state.shopCart[getCartKey(item)]?.qty || 0;
                  return `
                    <tr>
                      <td>
                        <div class="font-bold text-slate-100">${highlightText(zh, viewState.shopSearch)}</div>
                        ${en ? `<div class="text-xs text-slate-400">${highlightText(en, viewState.shopSearch)}</div>` : ''}
                      </td>
                      <td class="font-bold text-[#f3e5ab] whitespace-nowrap">${escapeHtml(costDisplay)}</td>
                      <td class="whitespace-nowrap text-slate-400">${escapeHtml(item.weight || '—')}</td>
                      <td class="text-sm leading-relaxed">${highlightText(resolveDesc(item), viewState.shopSearch)}</td>
                      <td class="text-right">
                        <button type="button" data-shop-add="${idx}" class="${qtyInCart > 0 ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/45' : 'btn-ghost'} px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap">
                          ${qtyInCart > 0 ? `✓ (${qtyInCart}) +1` : '+ 加入'}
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

      shopContentEl.querySelectorAll('[data-shop-add]').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = list[Number(btn.dataset.shopAdd)];
          if (!item) return;
          const costDisplay = item.costText || (item.cost != null ? `${item.cost} gp` : '—');
          store.addCartItem({
            key: getCartKey(item),
            name: item.name,
            shopLabel,
            unitGp: parseCurrencyToGp(item.costText || item.cost),
            costDisplay,
            weight: item.weight || '—'
          });
          renderCart();
          renderShopBody();
          showToast(`已加入「${item.name}」`, 'success');
        });
      });
    };

    mount.querySelectorAll('#shop-selector [data-shop]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.shopId = btn.dataset.shop;
        viewState.shopSubFilter = 'all';
        mount.querySelectorAll('#shop-selector [data-shop]').forEach(b => b.classList.toggle('active', b === btn));
        renderShopBody();
      });
    });
    mount.querySelector('#shop-search').addEventListener('input', (e) => { viewState.shopSearch = e.target.value; renderShopBody(); });
    mount.querySelector('#shop-sort').addEventListener('change', (e) => { viewState.shopSort = e.target.value; renderShopBody(); });
    mount.querySelectorAll('[data-sview]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.shopView = btn.dataset.sview;
        mount.querySelectorAll('[data-sview]').forEach(b => b.classList.toggle('active', b === btn));
        renderShopBody();
      });
    });

    renderCart();
    renderShopBody();
  }

  // ==================== TAB 4: CRAFTING RECIPES ====================
  function renderCraftingTab() {
    const toolKeys = Object.keys(db.crafting);
    mount.innerHTML = `
      <div class="surface-panel p-5 sm:p-6 space-y-5">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">🛠️ 萬物調合與煉金配方表 (Combo List)</h2>
            <p class="text-sm text-slate-400 mt-0.5">涵蓋 9 大工匠工具的全部調合公式、所需素材、檢定 DC 與產出數量。</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <input type="text" id="craft-search" value="${escapeHtml(viewState.craftSearch)}" placeholder="搜尋成品或素材名稱..."
              class="portal-input px-3.5 py-2 text-sm w-56 sm:w-64" />
            <select id="craft-tool" class="portal-select px-3 py-2 text-sm">
              <option value="all" ${viewState.craftTool === 'all' ? 'selected' : ''}>全部工具 (${toolKeys.length} 類)</option>
              ${toolKeys.map(k => `<option value="${escapeHtml(k)}" ${viewState.craftTool === k ? 'selected' : ''}>${escapeHtml(db.toolLabels[k] || k)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div id="craft-count" class="text-xs font-semibold text-slate-400"></div>
        <div id="craft-mount"></div>
      </div>
    `;

    const updateCraft = () => {
      const q = viewState.craftSearch.trim().toLowerCase();
      const rows = [];
      for (const [tool, list] of Object.entries(db.crafting)) {
        if (viewState.craftTool !== 'all' && viewState.craftTool !== tool) continue;
        for (const r of list) {
          if (!q || `${r.name} ${r.item1} ${r.item2} ${db.toolLabels[tool] || tool}`.toLowerCase().includes(q)) {
            rows.push({ ...r, toolLabel: db.toolLabels[tool] || tool });
          }
        }
      }
      mount.querySelector('#craft-count').textContent = `顯示 ${rows.length} 條調合配方`;
      const target = mount.querySelector('#craft-mount');
      if (rows.length === 0) {
        target.innerHTML = renderEmptyState({ title: '找不到符合的調合配方', desc: '請更改素材名稱或切換工具類別。' });
        return;
      }
      target.innerHTML = `
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>成品名稱</th>
                <th>素材 A</th>
                <th>素材 B</th>
                <th class="w-24 text-center">DC</th>
                <th class="w-20 text-center">產量</th>
                <th>使用工具</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td class="font-bold text-slate-100">${highlightText(r.name, viewState.craftSearch)}</td>
                  <td>${highlightText(r.item1, viewState.craftSearch)}</td>
                  <td>${highlightText(r.item2, viewState.craftSearch)}</td>
                  <td class="text-center"><span class="px-2 py-0.5 rounded bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/35 font-mono font-bold text-xs">DC ${escapeHtml(r.dc)}</span></td>
                  <td class="text-center font-mono text-emerald-300 font-bold">x${escapeHtml(r.qty)}</td>
                  <td><span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10 text-xs">${escapeHtml(r.toolLabel)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    };

    mount.querySelector('#craft-search').addEventListener('input', (e) => { viewState.craftSearch = e.target.value; updateCraft(); });
    mount.querySelector('#craft-tool').addEventListener('change', (e) => { viewState.craftTool = e.target.value; updateCraft(); });
    updateCraft();
  }

  // ==================== TAB 5: RESOURCES BROWSER ====================
  function renderResourcesTab() {
    const cats = Object.keys(db.resources);
    mount.innerHTML = `
      <div class="surface-panel p-5 sm:p-6 space-y-5">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg sm:text-xl font-bold text-[#d4af37]">🌿 野外採集與資源一覽 (Resources)</h2>
            <p class="text-sm text-slate-400 mt-0.5">瀏覽全 6 類共 91 種官方採集素材的稀有度、售價、調合用途與特殊效果。</p>
          </div>
          <button type="button" id="res-jump-gatherer" class="btn-gold px-3.5 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center gap-1.5">
            <i class="fa-solid fa-compass"></i> 前往地區採集模擬器 ↗
          </button>
        </div>

        <!-- Category Pills -->
        <div class="flex flex-wrap gap-1.5" id="res-cats">
          <button type="button" data-rcat="all" class="filter-pill ${viewState.resType === 'all' ? 'active' : ''}">✨ 全 6 類</button>
          ${cats.map(k => {
            const m = db.resourceCatMeta[k] || { icon: '🌿', label: k };
            return `<button type="button" data-rcat="${k}" class="filter-pill ${viewState.resType === k ? 'active' : ''}">${m.icon} ${escapeHtml(m.label)}</button>`;
          }).join('')}
        </div>

        <!-- Gather Skill Info Banner -->
        <div id="res-skill-banner" class="surface-inset p-3.5 text-sm text-slate-300 flex flex-wrap items-center justify-between gap-2"></div>

        <!-- Filter Controls -->
        <div class="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div class="relative flex-1">
            <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-sm"></i>
            <input type="text" id="res-search" value="${escapeHtml(viewState.resSearch)}" placeholder="搜尋素材中英文名稱或效果..."
              class="portal-input w-full pl-10 pr-4 py-2 text-sm" />
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="res-rarity" class="portal-select px-3 py-2 text-sm">
              <option value="all" ${viewState.resRarity === 'all' ? 'selected' : ''}>全部稀有度</option>
              <option value="Common" ${viewState.resRarity === 'Common' ? 'selected' : ''}>Common</option>
              <option value="Uncommon" ${viewState.resRarity === 'Uncommon' ? 'selected' : ''}>Uncommon</option>
              <option value="Rare" ${viewState.resRarity === 'Rare' ? 'selected' : ''}>Rare</option>
              <option value="Very Rare" ${viewState.resRarity === 'Very Rare' ? 'selected' : ''}>Very Rare</option>
              <option value="Legendary" ${viewState.resRarity === 'Legendary' ? 'selected' : ''}>Legendary</option>
            </select>
            <select id="res-sort" class="portal-select px-3 py-2 text-sm">
              <option value="default" ${viewState.resSort === 'default' ? 'selected' : ''}>預設排序</option>
              <option value="val-desc" ${viewState.resSort === 'val-desc' ? 'selected' : ''}>價值：高 → 低</option>
              <option value="val-asc" ${viewState.resSort === 'val-asc' ? 'selected' : ''}>價值：低 → 高</option>
            </select>
            <label class="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#141419] border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer">
              <input type="checkbox" id="res-craft-only" ${viewState.resCraftOnly ? 'checked' : ''} class="accent-[#d4af37]" />
              僅可調合
            </label>
            <div class="seg-control">
              <button type="button" data-rview="cards" class="seg-btn ${viewState.resView === 'cards' ? 'active' : ''}"><i class="fa-solid fa-table-cells-large"></i></button>
              <button type="button" data-rview="table" class="seg-btn ${viewState.resView === 'table' ? 'active' : ''}"><i class="fa-solid fa-list"></i></button>
            </div>
          </div>
        </div>

        <div id="res-count" class="text-xs font-semibold text-slate-400"></div>
        <div id="res-mount"></div>
      </div>
    `;

    const updateRes = () => {
      const info = db.gatherSkillInfo[viewState.resType] || db.gatherSkillInfo.all;
      mount.querySelector('#res-skill-banner').innerHTML = `
        <div><strong class="text-[#f3e5ab]">採集檢定：</strong>${escapeHtml(info?.skill || '依資源類別進行檢定')}</div>
        <div class="text-xs text-slate-400">${escapeHtml(info?.note || '')}</div>
      `;

      let source = [];
      if (viewState.resType === 'all') {
        for (const k of cats) {
          for (const it of db.resources[k]) source.push({ ...it, _cat: k });
        }
      } else {
        source = (db.resources[viewState.resType] || []).map(it => ({ ...it, _cat: viewState.resType }));
      }

      const q = viewState.resSearch.trim().toLowerCase();
      let filtered = source.filter(it => {
        if (viewState.resRarity !== 'all' && it.rarity !== viewState.resRarity) return false;
        if (viewState.resCraftOnly && it.craft !== 'Y') return false;
        if (!q) return true;
        return `${it.name} ${it.desc} ${it.rarity} ${it.val}`.toLowerCase().includes(q);
      });

      if (viewState.resSort === 'val-desc') filtered = [...filtered].sort((a, b) => parseCurrencyToGp(b.val) - parseCurrencyToGp(a.val));
      else if (viewState.resSort === 'val-asc') filtered = [...filtered].sort((a, b) => parseCurrencyToGp(a.val) - parseCurrencyToGp(b.val));

      mount.querySelector('#res-count').textContent = `顯示 ${filtered.length} / ${source.length} 種素材`;
      const target = mount.querySelector('#res-mount');

      if (filtered.length === 0) {
        target.innerHTML = renderEmptyState({ title: '查無符合的採集素材', desc: '請調整分類、稀有度或關鍵字。' });
        return;
      }

      if (viewState.resView === 'cards') {
        target.innerHTML = `
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            ${filtered.map(it => {
              const { zh, en } = splitBilingual(it.name);
              const cm = db.resourceCatMeta[it._cat] || { icon: '🌿', label: it._cat };
              return `
                <article class="surface-card surface-card-interactive p-4 space-y-2.5">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <h4 class="font-bold text-slate-100 text-[15px]">${highlightText(zh, viewState.resSearch)}</h4>
                      ${en ? `<div class="text-xs text-slate-400 truncate">${highlightText(en, viewState.resSearch)}</div>` : ''}
                    </div>
                    <span class="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/40 shrink-0">${escapeHtml(it.val)}</span>
                  </div>
                  <div class="flex flex-wrap gap-1.5 text-xs">
                    <span class="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10">${cm.icon} ${escapeHtml(cm.label)}</span>
                    <span class="px-2 py-0.5 rounded font-bold border ${getResourceRarityClass(it.rarity)}">${escapeHtml(it.rarity)}</span>
                    ${it.craft === 'Y' ? '<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-bold">🧪 可調合</span>' : ''}
                  </div>
                  <p class="text-[13.5px] text-slate-300 leading-relaxed">${highlightText(it.desc, viewState.resSearch)}</p>
                </article>
              `;
            }).join('')}
          </div>
        `;
      } else {
        target.innerHTML = `
          <div class="data-table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>素材名稱</th><th>類別</th><th>稀有度</th><th>價值</th><th class="text-center">調合</th><th>說明</th></tr>
              </thead>
              <tbody>
                ${filtered.map(it => {
                  const { zh, en } = splitBilingual(it.name);
                  const cm = db.resourceCatMeta[it._cat] || { icon: '🌿', label: it._cat };
                  return `
                    <tr>
                      <td>
                        <div class="font-bold text-slate-100">${highlightText(zh, viewState.resSearch)}</div>
                        ${en ? `<div class="text-xs text-slate-400">${highlightText(en, viewState.resSearch)}</div>` : ''}
                      </td>
                      <td class="whitespace-nowrap">${cm.icon} ${escapeHtml(cm.label)}</td>
                      <td class="whitespace-nowrap"><span class="px-2 py-0.5 rounded text-xs font-bold border ${getResourceRarityClass(it.rarity)}">${escapeHtml(it.rarity)}</span></td>
                      <td class="whitespace-nowrap font-bold text-[#f3e5ab]">${escapeHtml(it.val)}</td>
                      <td class="text-center">${it.craft === 'Y' ? '<span class="text-emerald-400 font-bold">✓</span>' : '<span class="text-slate-600">—</span>'}</td>
                      <td class="text-sm leading-relaxed">${highlightText(it.desc, viewState.resSearch)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
    };

    mount.querySelector('#res-jump-gatherer').addEventListener('click', () => navigate('gatherer'));
    mount.querySelectorAll('#res-cats [data-rcat]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.resType = btn.dataset.rcat;
        mount.querySelectorAll('#res-cats [data-rcat]').forEach(b => b.classList.toggle('active', b === btn));
        updateRes();
      });
    });
    mount.querySelector('#res-search').addEventListener('input', (e) => { viewState.resSearch = e.target.value; updateRes(); });
    mount.querySelector('#res-rarity').addEventListener('change', (e) => { viewState.resRarity = e.target.value; updateRes(); });
    mount.querySelector('#res-sort').addEventListener('change', (e) => { viewState.resSort = e.target.value; updateRes(); });
    mount.querySelector('#res-craft-only').addEventListener('change', (e) => { viewState.resCraftOnly = e.target.checked; updateRes(); });
    mount.querySelectorAll('[data-rview]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.resView = btn.dataset.rview;
        mount.querySelectorAll('[data-rview]').forEach(b => b.classList.toggle('active', b === btn));
        updateRes();
      });
    });
    updateRes();
  }

  // ==================== TAB 6: PALICO FARM & BASTION ====================
  function renderBastionTab() {
    const pf = db.palicoFarm;
    const bv = db.bastionVariant;

    mount.innerHTML = `
      <div class="space-y-6">
        <section class="surface-panel p-5 sm:p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">${escapeHtml(pf.tag)}</span>
              <h2 class="text-xl font-bold text-[#d4af37] mt-2">🐾 ${escapeHtml(pf.title)}</h2>
              <p class="text-sm text-slate-400 mt-0.5">${escapeHtml(pf.subtitle)}</p>
            </div>
            <button type="button" id="bastion-jump-gatherer" class="btn-gold px-4 py-2 rounded-lg text-sm inline-flex items-center gap-2">
              <i class="fa-solid fa-compass"></i> 前往地區採集表查表 ↗
            </button>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="surface-inset p-5 space-y-3.5">
              <h3 class="font-bold text-slate-100 border-l-4 border-emerald-400 pl-3">官方休整期步驟 (Downtime Activity)</h3>
              <ol class="space-y-3">
                ${pf.steps.map(s => `
                  <li class="surface-card p-4 flex items-start gap-3">
                    <span class="w-7 h-7 rounded-full bg-[#d4af37] text-slate-950 font-black flex items-center justify-center shrink-0 text-xs">${s.step}</span>
                    <div>
                      <div class="font-bold text-slate-100 text-sm">${escapeHtml(s.title)}</div>
                      <p class="text-sm text-slate-300 mt-1 leading-relaxed">${escapeHtml(s.desc)}</p>
                    </div>
                  </li>
                `).join('')}
              </ol>
            </div>

            <div class="surface-inset p-5 space-y-4">
              <div class="flex items-center justify-between gap-2">
                <h3 class="font-bold text-slate-100 border-l-4 border-rose-500 pl-3">併發事件表 (Complications)</h3>
                <span class="px-2.5 py-0.5 rounded text-xs font-bold bg-rose-500/15 text-rose-300 border border-rose-500/35">觸發機率：${escapeHtml(pf.complicationsChance)}</span>
              </div>
              <div class="data-table-wrap">
                <table class="data-table">
                  <thead><tr><th class="w-16 text-center">1d4</th><th class="w-36">事件名稱</th><th>結果與影響</th></tr></thead>
                  <tbody>
                    ${pf.complications.map(c => `
                      <tr>
                        <td class="text-center font-black text-[#d4af37]">${c.roll}</td>
                        <td class="font-bold text-slate-100 whitespace-nowrap">${c.icon} ${escapeHtml(c.title)}</td>
                        <td class="text-sm">${escapeHtml(c.effect)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
              <div class="p-3.5 rounded-lg bg-rose-950/25 border border-rose-500/30 text-xs text-slate-300 leading-relaxed">
                💡 <strong class="text-rose-300">DM 提示：</strong>${escapeHtml(pf.dmTip)}
              </div>
            </div>
          </div>
        </section>

        <section class="surface-panel p-5 sm:p-6 space-y-5">
          <div class="border-b border-white/10 pb-4">
            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/40">${escapeHtml(bv.tag)}</span>
            <h2 class="text-xl font-bold text-[#d4af37] mt-2">🏰 ${escapeHtml(bv.title)}</h2>
            <p class="text-sm text-slate-400 mt-0.5">${escapeHtml(bv.subtitle)}</p>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="surface-inset p-5 space-y-5">
              <div class="space-y-3">
                <h3 class="font-bold text-slate-100 border-l-4 border-amber-400 pl-3">基礎據點限制</h3>
                ${bv.limits.map(l => `
                  <div class="surface-card p-4 flex items-center gap-4">
                    <div class="w-11 h-11 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-lg ${l.accent === 'amber' ? 'text-amber-400' : 'text-emerald-400'} shrink-0">
                      <i class="fa-solid ${l.icon}"></i>
                    </div>
                    <div>
                      <div class="text-xs text-slate-400">${escapeHtml(l.label)}</div>
                      <div class="text-sm text-slate-200 mt-0.5">${escapeHtml(l.desc)}</div>
                    </div>
                  </div>
                `).join('')}
              </div>

              <div class="space-y-3">
                <h3 class="font-bold text-slate-100 border-l-4 border-emerald-400 pl-3">每次收成產量 (Yields)</h3>
                <div class="grid grid-cols-2 gap-3">
                  ${bv.yields.map(y => `
                    <div class="surface-card p-4 text-center space-y-1">
                      <div class="text-xs font-bold text-slate-400">${escapeHtml(y.rarity)}</div>
                      <div class="text-2xl font-black text-[#d4af37]">${escapeHtml(y.yield)}</div>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>

            <div class="surface-inset p-5 space-y-3.5">
              <h3 class="font-bold text-slate-100 border-l-4 border-sky-400 pl-3">團隊等級解鎖進度 (Progression)</h3>
              <div class="space-y-3">
                ${bv.progression.map(p => {
                  const accentMap = {
                    slate: 'border-l-slate-400 text-slate-200',
                    blue: 'border-l-sky-400 text-sky-300',
                    purple: 'border-l-purple-400 text-purple-300',
                    orange: 'border-l-orange-400 text-orange-300'
                  };
                  return `
                    <div class="surface-card p-4 border-l-4 ${accentMap[p.accent] || ''} flex items-start gap-3.5">
                      <div class="w-12 h-12 rounded-lg bg-[#141419] border border-white/10 flex flex-col items-center justify-center shrink-0">
                        <span class="text-[10px] text-slate-400 uppercase">Lv</span>
                        <span class="text-lg font-black text-[#d4af37] leading-none">${p.level}</span>
                      </div>
                      <div>
                        <div class="font-bold text-sm">${escapeHtml(p.title)}</div>
                        <p class="text-sm text-slate-300 mt-0.5">${escapeHtml(p.desc)} 每次產量：<strong class="text-[#f3e5ab]">${escapeHtml(p.yield)}</strong></p>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        </section>
      </div>
    `;

    mount.querySelector('#bastion-jump-gatherer').addEventListener('click', () => navigate('gatherer'));
  }

  container.querySelectorAll('#comp-tabs [data-ctab]').forEach(btn => {
    btn.addEventListener('click', () => {
      viewState.activeTab = btn.dataset.ctab;
      renderActiveTab();
    });
  });

  renderActiveTab();
}
