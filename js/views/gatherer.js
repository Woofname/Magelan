/**
 * 地區資源採集助手 (Reactive View — 資料來源: data/gatherer.json)
 */
import { loadDB, store } from '../db.js';
import { escapeHtml, highlightText, splitBilingual, copyText, showToast, openModal, renderEmptyState } from '../ui.js';

const viewState = {
  rightTab: 'table', // 'table' | 'rules'
  simMode: 'official', // 'official' | 'variant'
  rollMode: 'normal', // 'normal' | 'advantage' | 'disadvantage'
  materialView: 'cards', // 'cards' | 'table'
  fullWidth: false,
  levelTierFilter: 'all', // 'all' | 'low' | 'mid' | 'high' | 'max'
  search: '',
  selectedBiomes: new Set(),
  selectedTerrainIdx: 0,
  selectedLevelIdx: 0,
  modifier: 0,
  // Official mode state
  huntRemaining: 7,
  nodeLocated: false,
  selectedOfficialCat: '',
  oceanUnderwater: false,
  // Variant mode state
  variantSkillKey: 'investigation',
  variantRescueTierIdx: 0,
  variantInRescue: false,
  variantRescueCat: '',
  variantRescueMod: 0,
  // Accordion expanded state
  openTerrains: new Set([0]),
  highlightKey: '' // `${tIdx}|${lIdx}|${catKey}|${rollNum}`
};

function getCategoryKey(header) {
  const lower = String(header || '').toLowerCase();
  if (lower.includes('bone') || lower.includes('骨')) return 'bone';
  if (lower.includes('fish') || lower.includes('魚')) return 'fish';
  if (lower.includes('insect') || lower.includes('昆')) return 'insect';
  if (lower.includes('min') || lower.includes('礦')) return 'mining';
  if (lower.includes('mush') || lower.includes('菇')) return 'mushroom';
  if (lower.includes('plant') || lower.includes('植')) return 'plant';
  return 'unknown';
}

function parseResourceHeader(header) {
  const dcMatch = String(header).match(/DC\s*(\d+)/i);
  const dc = dcMatch ? parseInt(dcMatch[1], 10) : 10;
  const catKey = getCategoryKey(header);
  return { raw: header, dc, catKey };
}

function getLevelBuckets(levelRange) {
  const m = String(levelRange).match(/(\d+)\s*-\s*(\d+)/);
  if (!m) return ['low', 'mid', 'high', 'max'];
  const minLv = parseInt(m[1], 10);
  const maxLv = parseInt(m[2], 10);
  const b = [];
  if (minLv <= 5 && maxLv <= 5) b.push('low');
  if (minLv >= 5 && maxLv <= 10) b.push('mid');
  if (minLv <= 16 && maxLv >= 11) b.push('high');
  if (maxLv >= 17) b.push('max');
  return b;
}

function rollDie(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

function rollD20(mode) {
  const r1 = rollDie(20);
  if (mode === 'normal') return { finalRoll: r1, rolls: [r1], label: '正常' };
  const r2 = rollDie(20);
  if (mode === 'advantage') return { finalRoll: Math.max(r1, r2), rolls: [r1, r2], label: '優勢' };
  return { finalRoll: Math.min(r1, r2), rolls: [r1, r2], label: '劣勢' };
}

function parseRollItem(rawEntry) {
  const m = String(rawEntry).match(/^(\d+(?:-\d+)?)\s*:\s*(.+)$/);
  if (!m) return { dice: '?', name: String(rawEntry).trim() };
  return { dice: m[1].trim(), name: m[2].trim() };
}

function matchRollEntry(items, rollVal) {
  for (const raw of items) {
    const parsed = parseRollItem(raw);
    const range = parsed.dice.split('-').map(Number);
    if (range.length === 2 && rollVal >= range[0] && rollVal <= range[1]) return parsed;
    if (range.length === 1 && rollVal === range[0]) return parsed;
  }
  return parseRollItem(items[Math.min(rollVal - 1, items.length - 1)] || items[0]);
}

export async function renderGathererView(container, params = {}) {
  const db = await loadDB('gatherer');
  const terrains = db.terrains;

  if (params.terrain) {
    const idx = terrains.findIndex(t => t.name === params.terrain || t.name.includes(params.terrain));
    if (idx >= 0) {
      viewState.selectedTerrainIdx = idx;
      viewState.selectedLevelIdx = 0;
      viewState.openTerrains = new Set([idx]);
      viewState.huntRemaining = terrains[idx].totalResources || 7;
    }
  }
  if (typeof params.search === 'string') {
    viewState.search = params.search;
    viewState.rightTab = 'table';
  }

  const getActiveTerrain = () => terrains[viewState.selectedTerrainIdx] || terrains[0];
  const getActiveLevel = () => {
    const t = getActiveTerrain();
    return t.levels[viewState.selectedLevelIdx] || t.levels[0];
  };
  const getLevelCategories = (levelObj) =>
    Object.entries(levelObj.resources).map(([header, items]) => {
      const parsed = parseResourceHeader(header);
      const meta = db.categoryDisplayMeta[parsed.catKey] || { icon: '📦', zh: header, en: '' };
      const rule = db.resourceSkillRules[parsed.catKey] || { skill: '依 DM 裁定', tool: '無', note: '' };
      return { ...parsed, meta, rule, items };
    });

  // Ensure initial category & resource count are valid
  const initTerrain = getActiveTerrain();
  if (!viewState.huntRemaining || viewState.huntRemaining > initTerrain.totalResources) {
    viewState.huntRemaining = initTerrain.totalResources || 7;
  }
  const initCats = getLevelCategories(getActiveLevel());
  if (!initCats.some(c => c.catKey === viewState.selectedOfficialCat)) {
    viewState.selectedOfficialCat = initCats[0]?.catKey || 'bone';
  }

  container.innerHTML = `
    <div class="view-enter max-w-[1600px] mx-auto space-y-5">
      <!-- Page Hero -->
      <section class="surface-panel gold-shimmer p-5 sm:p-6">
        <div class="flex flex-wrap items-start sm:items-center justify-between gap-4">
          <div class="flex items-start sm:items-center gap-3.5">
            <div class="w-12 h-12 rounded-xl bg-[#121216] border border-[#d4af37]/40 text-emerald-400 flex items-center justify-center text-xl shadow-lg shrink-0">
              <i class="fa-solid fa-compass"></i>
            </div>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold text-[#d4af37] tracking-wide">${escapeHtml(db.meta.title)}</h1>
              <p class="text-sm text-slate-400 mt-0.5">
                整合 <strong class="text-slate-200">官方 AGtMH 標準採集流程</strong>、<strong class="text-slate-200">階梯挽救變體模式</strong>、九大地形 22 種地貌篩選與持久化採集背包。
              </p>
            </div>
          </div>
          <button type="button" id="g-toggle-fw" class="btn-ghost hidden lg:inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold">
            <i class="fa-solid fa-up-right-and-down-left-from-center"></i>
            <span id="g-fw-label">${viewState.fullWidth ? '顯示左側模擬器' : '全寬瀏覽素材表'}</span>
          </button>
        </div>
      </section>

      <!-- Main 2-Column Layout -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- LEFT: Simulator & Backpack -->
        <aside id="g-sim-col" class="${viewState.fullWidth ? 'hidden' : 'lg:col-span-4'} space-y-5 lg:sticky lg:top-4">
          <div id="g-sim-panel" class="surface-panel p-5 space-y-4"></div>
          <div id="g-backpack-panel" class="surface-panel p-5 space-y-3"></div>
        </aside>

        <!-- RIGHT: Tables & Rules -->
        <section id="g-main-col" class="${viewState.fullWidth ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-4">
          <div class="seg-control w-full grid grid-cols-2">
            <button type="button" data-rtab="table" class="seg-btn ${viewState.rightTab === 'table' ? 'active' : ''}">
              <i class="fa-solid fa-table mr-1.5"></i>資源對照表
            </button>
            <button type="button" data-rtab="rules" class="seg-btn ${viewState.rightTab === 'rules' ? 'active' : ''}">
              <i class="fa-solid fa-scroll mr-1.5"></i>官方規則說明書
            </button>
          </div>
          <div id="g-right-mount"></div>
        </section>
      </div>
    </div>
  `;

  const simPanel = container.querySelector('#g-sim-panel');
  const backpackPanel = container.querySelector('#g-backpack-panel');
  const rightMount = container.querySelector('#g-right-mount');

  // ==================== RENDER BACKPACK ====================
  function renderBackpack() {
    const entries = Object.entries(store.state.backpack);
    const total = store.getBackpackTotalCount();
    backpackPanel.innerHTML = `
      <div class="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
        <h3 class="font-bold text-slate-100 text-sm flex items-center gap-2">
          <i class="fa-solid fa-backpack text-[#d4af37]"></i>
          <span>🎒 採集背包 (<span class="text-[#d4af37]">${total}</span>)</span>
        </h3>
        <div class="flex gap-1.5">
          <button type="button" id="bp-copy" ${total === 0 ? 'disabled' : ''} class="btn-ghost px-2.5 py-1 rounded-md text-xs font-semibold disabled:opacity-40">
            📋 複製報告
          </button>
          <button type="button" id="bp-clear" ${total === 0 ? 'disabled' : ''} class="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-950/60 text-rose-300 border border-rose-500/40 hover:bg-rose-900/70 disabled:opacity-40">
            清空
          </button>
        </div>
      </div>
      <div class="space-y-1.5 max-h-60 overflow-y-auto pr-1">
        ${entries.length === 0
          ? '<p class="text-xs text-slate-500 text-center py-4">背包目前空空如也。進行模擬採集，或點擊右側任一材料即可收入背包！</p>'
          : entries.map(([key, e]) => `
              <div class="surface-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                  <div class="font-bold text-slate-100 truncate">${escapeHtml(e.itemName)}</div>
                  <div class="text-[11px] text-slate-400 truncate">${escapeHtml(e.terrain.split(' ')[0])} · Lv ${escapeHtml(e.level)}</div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="px-2 py-0.5 rounded bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/35 font-mono font-bold">x${e.count}</span>
                  <button type="button" data-bp-rem="${escapeHtml(key)}" title="移除 1 個" class="text-slate-500 hover:text-rose-400 px-1">✖</button>
                </div>
              </div>
            `).join('')
        }
      </div>
    `;

    backpackPanel.querySelector('#bp-copy')?.addEventListener('click', () => {
      const grouped = new Map();
      for (const e of Object.values(store.state.backpack)) {
        const g = `${e.terrain}（等級 ${e.level}）`;
        if (!grouped.has(g)) grouped.set(g, []);
        grouped.get(g).push(e);
      }
      let report = '🎒 冒險採集成果報告：\n------------------------------------\n';
      for (const [label, items] of grouped) {
        report += `📍 ${label}\n`;
        for (const it of items) report += `  - ${it.itemName} x ${it.count}\n`;
      }
      report += '------------------------------------\n(由 TRPG 跑團工具入口網 · 地區資源採集助手生成)';
      copyText(report, '採集成果報告已複製至剪貼簿！');
    });

    backpackPanel.querySelector('#bp-clear')?.addEventListener('click', () => {
      store.clearBackpack();
      renderBackpack();
      showToast('已清空採集背包', 'gold');
    });

    backpackPanel.querySelectorAll('[data-bp-rem]').forEach(btn => {
      btn.addEventListener('click', () => {
        store.removeBackpackItem(btn.dataset.bpRem);
        renderBackpack();
      });
    });
  }

  // ==================== RENDER SIMULATOR PANEL ====================
  function renderSimulator(resultHtml = '') {
    const t = getActiveTerrain();
    const lv = getActiveLevel();
    const cats = getLevelCategories(lv);
    if (!cats.some(c => c.catKey === viewState.selectedOfficialCat)) {
      viewState.selectedOfficialCat = cats[0]?.catKey || 'bone';
    }
    const activeCat = cats.find(c => c.catKey === viewState.selectedOfficialCat) || cats[0];
    const isOceanPlant = t.trait?.type === 'underwater_d2' && activeCat?.catKey === 'plant';
    const isDoubleTrait = t.trait?.type === 'double_roll' && t.trait.category === activeCat?.catKey;
    const totalRes = t.totalResources || 7;
    const resPct = Math.max(0, Math.min(100, Math.round((viewState.huntRemaining / totalRes) * 100)));

    simPanel.innerHTML = `
      <div class="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
        <h2 class="font-bold text-slate-100 text-base flex items-center gap-2">
          <span>🎲</span> 採集求生模擬台
        </h2>
        <span class="px-2 py-0.5 rounded text-[11px] font-bold ${viewState.simMode === 'official' ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500/15 text-amber-300 border border-amber-500/40'}">
          ${viewState.simMode === 'official' ? 'AGtMH 官方' : '階梯挽救變體'}
        </span>
      </div>

      <!-- Mode Switch -->
      <div class="seg-control w-full grid grid-cols-2">
        <button type="button" data-smode="official" class="seg-btn text-xs ${viewState.simMode === 'official' ? 'active' : ''}">📜 官方 AGtMH</button>
        <button type="button" data-smode="variant" class="seg-btn text-xs ${viewState.simMode === 'variant' ? 'active' : ''}">🎲 階梯挽救變體</button>
      </div>

      <!-- Shared Selectors -->
      <div class="space-y-3">
        <div>
          <label for="sim-terrain" class="block text-xs font-semibold text-slate-400 mb-1">1. 選擇冒險地形</label>
          <select id="sim-terrain" class="portal-select w-full px-3 py-2 text-sm">
            ${terrains.map((tr, i) => `<option value="${i}" ${i === viewState.selectedTerrainIdx ? 'selected' : ''}>${escapeHtml(tr.name)}</option>`).join('')}
          </select>
        </div>

        <!-- Terrain Metadata Card -->
        <div class="surface-inset p-3 space-y-2 text-xs">
          <div class="flex flex-wrap gap-1.5">
            <span class="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/35 font-mono font-bold">調查 DC ${t.skills.investigation}</span>
            <span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 font-mono font-bold">導航 DC ${t.skills.navigation}</span>
            <span class="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/35 font-mono font-bold">遭遇 DC ${t.skills.encounter}</span>
            <span class="px-2 py-0.5 rounded bg-[#d4af37]/15 text-[#f3e5ab] border border-[#d4af37]/35 font-mono font-bold">上限 ${totalRes} 次</span>
          </div>
          ${t.trait ? `
            <div class="p-2 rounded-lg bg-[#d4af37]/10 border border-[#d4af37]/30 text-[#f3e5ab] leading-relaxed">
              <strong>✨ 地形特性 · ${escapeHtml(t.trait.name)}：</strong>${escapeHtml(t.trait.desc)}
            </div>
          ` : ''}
          ${t.isExtension ? '<div class="text-purple-300 font-semibold">✦ 非原書擴充地形</div>' : ''}
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="sim-level" class="block text-xs font-semibold text-slate-400 mb-1">2. 玩家等級階</label>
            <select id="sim-level" class="portal-select w-full px-3 py-2 text-sm">
              ${t.levels.map((l, i) => `<option value="${i}" ${i === viewState.selectedLevelIdx ? 'selected' : ''}>Lv ${escapeHtml(l.playerLevel)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="sim-mod" class="block text-xs font-semibold text-slate-400 mb-1">3. 檢定加值</label>
            <div class="flex">
              <button type="button" id="mod-dec" class="btn-ghost px-3 rounded-l-lg text-sm font-bold">-</button>
              <input type="number" id="sim-mod" value="${viewState.modifier}" class="portal-input w-full text-center text-sm rounded-none border-x-0" />
              <button type="button" id="mod-inc" class="btn-ghost px-3 rounded-r-lg text-sm font-bold">+</button>
            </div>
          </div>
        </div>

        <!-- D20 Roll Mode -->
        <div>
          <span class="block text-xs font-semibold text-slate-400 mb-1.5">4. D20 判定模式</span>
          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" data-rmode="normal" class="filter-pill text-center py-1.5 ${viewState.rollMode === 'normal' ? 'active' : ''}">⚖️ 正常</button>
            <button type="button" data-rmode="advantage" class="filter-pill text-center py-1.5 ${viewState.rollMode === 'advantage' ? '!bg-emerald-500/20 !border-emerald-400 !text-emerald-200' : ''}">🟢 優勢</button>
            <button type="button" data-rmode="disadvantage" class="filter-pill text-center py-1.5 ${viewState.rollMode === 'disadvantage' ? '!bg-rose-500/20 !border-rose-400 !text-rose-200' : ''}">🔴 劣勢</button>
          </div>
        </div>
      </div>

      ${viewState.simMode === 'official' ? `
        <!-- OFFICIAL MODE -->
        <div class="space-y-3.5 pt-2 border-t border-white/10">
          <!-- Hunt Resource Tracker -->
          <div class="surface-inset p-3 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-slate-300">🧺 本次狩獵資源上限</span>
              <div class="flex items-center gap-2">
                <span class="font-mono font-bold text-[#d4af37]">剩餘 ${viewState.huntRemaining} / ${totalRes}</span>
                <button type="button" id="btn-reset-res" class="btn-ghost px-2 py-0.5 rounded text-[11px]">🔄 重置</button>
              </div>
            </div>
            <div class="w-full h-2 bg-white/10 rounded-full overflow-hidden">
              <div class="h-full bg-gradient-to-r from-[#d4af37] to-emerald-400 transition-all duration-300" style="width:${resPct}%"></div>
            </div>
          </div>

          <!-- Step 1: Locate Resource Node -->
          <div class="surface-inset p-3.5 space-y-2.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-[#d4af37]">STEP 1 · 尋找資源點</span>
              <span class="font-mono px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/35">調查 DC ${t.skills.investigation}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" id="btn-off-inv" class="py-2 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition">🔍 擲調查檢定</button>
              <button type="button" id="btn-off-spot" class="btn-ghost py-2 px-3 rounded-lg text-xs font-semibold">👁️ 偵察手發現</button>
            </div>
            <div id="off-step1-msg" class="text-xs ${viewState.nodeLocated ? 'text-emerald-300 font-semibold' : 'text-slate-400'}">
              ${viewState.nodeLocated ? '✅ 資源點已鎖定！請於下方選擇類別並執行採集檢定。' : '擲智力（調查）對抗地形調查 DC，或直接點擊偵察手被動發現。'}
            </div>
          </div>

          <!-- Step 2: Gather -->
          <div class="surface-inset p-3.5 space-y-3">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-[#d4af37]">STEP 2 · 選擇資源類別採集</span>
              <span class="font-mono font-bold text-emerald-400">DC ${activeCat?.dc || 10}</span>
            </div>

            <div class="grid grid-cols-3 gap-1.5">
              ${cats.map(c => `
                <button type="button" data-ocat="${c.catKey}" class="filter-pill text-xs py-2 px-1.5 text-center ${c.catKey === viewState.selectedOfficialCat ? 'active' : ''}">
                  ${c.meta.icon} ${escapeHtml(c.meta.zh)}
                </button>
              `).join('')}
            </div>

            ${activeCat ? `
              <div class="surface-card p-3 text-xs space-y-1">
                <div class="flex justify-between gap-2"><span class="text-slate-400">官方技能：</span><span class="text-[#f3e5ab] font-bold text-right">${escapeHtml(activeCat.rule.skill)}</span></div>
                <div class="flex justify-between gap-2"><span class="text-slate-400">建議工具：</span><span class="text-sky-300 text-right">${escapeHtml(activeCat.rule.tool)}</span></div>
              </div>
            ` : ''}

            ${isOceanPlant ? `
              <label class="flex items-start gap-2 p-2.5 rounded-lg bg-cyan-950/40 border border-cyan-500/40 text-xs text-cyan-200 cursor-pointer">
                <input type="checkbox" id="chk-underwater" ${viewState.oceanUnderwater ? 'checked' : ''} class="mt-0.5 accent-cyan-400" />
                <span>🌊 <strong>水下草藥學：</strong>成功採集水下植物時改擲 <strong>1d2（1–2）</strong>。</span>
              </label>
            ` : ''}

            ${isDoubleTrait ? `
              <div class="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
                ✨ <strong>地形特性觸發：</strong>採集成功時免費額外再擲一次資源表（不扣除剩餘上限）！
              </div>
            ` : ''}

            <button type="button" id="btn-off-gather" ${viewState.huntRemaining <= 0 ? 'disabled' : ''} class="btn-gold w-full py-2.5 rounded-xl text-sm disabled:opacity-40">
              ⛏️ 進行資源採集檢定 (1d20)
            </button>
          </div>
        </div>
      ` : `
        <!-- VARIANT RESCUE MODE -->
        <div class="space-y-3.5 pt-2 border-t border-white/10">
          <div class="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
            <strong>變體房規模式：</strong>先對地形三項 DC 擲 1d20，成功則 X-Y 軸定位收穫；失敗則自動降階並改以資源技能進行階梯式挽救。
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            ${[
              { k: 'investigation', l: '🔍 調查', dc: t.skills.investigation },
              { k: 'navigation', l: '🧭 導航', dc: t.skills.navigation },
              { k: 'encounter', l: '⚠️ 遭遇', dc: t.skills.encounter }
            ].map(sk => `
              <button type="button" data-vskill="${sk.k}" class="filter-pill text-center py-2 text-xs ${viewState.variantSkillKey === sk.k ? 'active' : ''}">
                <div>${sk.l}</div>
                <div class="font-mono text-[11px] opacity-80">DC ${sk.dc}</div>
              </button>
            `).join('')}
          </div>
          <button type="button" id="btn-var-roll" class="btn-gold w-full py-2.5 rounded-xl text-sm">
            🎲 進行變體地形檢定 (1d20)
          </button>
        </div>
      `}

      <!-- Live Roll Result Box -->
      <div id="sim-result-box" class="${resultHtml ? '' : 'hidden'}">${resultHtml}</div>
    `;

    // Bind simulator events
    simPanel.querySelectorAll('[data-smode]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.simMode = btn.dataset.smode;
        viewState.variantInRescue = false;
        renderSimulator();
      });
    });

    simPanel.querySelector('#sim-terrain').addEventListener('change', (e) => {
      viewState.selectedTerrainIdx = Number(e.target.value);
      viewState.selectedLevelIdx = 0;
      viewState.nodeLocated = false;
      viewState.huntRemaining = getActiveTerrain().totalResources || 7;
      viewState.openTerrains.add(viewState.selectedTerrainIdx);
      renderSimulator();
      if (viewState.rightTab === 'table') renderRightContent();
    });

    simPanel.querySelector('#sim-level').addEventListener('change', (e) => {
      viewState.selectedLevelIdx = Number(e.target.value);
      viewState.nodeLocated = false;
      renderSimulator();
    });

    simPanel.querySelector('#mod-dec').addEventListener('click', () => { viewState.modifier--; simPanel.querySelector('#sim-mod').value = viewState.modifier; });
    simPanel.querySelector('#mod-inc').addEventListener('click', () => { viewState.modifier++; simPanel.querySelector('#sim-mod').value = viewState.modifier; });
    simPanel.querySelector('#sim-mod').addEventListener('change', (e) => { viewState.modifier = parseInt(e.target.value, 10) || 0; });

    simPanel.querySelectorAll('[data-rmode]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.rollMode = btn.dataset.rmode;
        renderSimulator(simPanel.querySelector('#sim-result-box').innerHTML);
      });
    });

    // Official mode actions
    simPanel.querySelector('#btn-reset-res')?.addEventListener('click', () => {
      viewState.huntRemaining = totalRes;
      viewState.nodeLocated = false;
      renderSimulator();
      showToast('本次狩獵資源上限已重置！', 'gold');
    });

    simPanel.querySelector('#btn-off-inv')?.addEventListener('click', () => {
      const r = rollD20(viewState.rollMode);
      const total = r.finalRoll + viewState.modifier;
      const dc = t.skills.investigation;
      const ok = total >= dc;
      viewState.nodeLocated = ok;
      const rollDetail = r.rolls.length > 1 ? `[${r.rolls.join(', ')} → 取 ${r.finalRoll}]` : `${r.finalRoll}`;
      const resHtml = `
        <div class="surface-inset p-3.5 border ${ok ? 'border-emerald-500/45' : 'border-rose-500/45'} space-y-1.5 text-xs">
          <div class="flex justify-between items-center">
            <span class="font-bold text-slate-300">🔍 調查檢定結果</span>
            <span class="px-2 py-0.5 rounded font-bold ${ok ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}">${ok ? '✅ 找到資源點' : '❌ 未發現資源'}</span>
          </div>
          <div class="text-slate-200 font-mono">d20(${rollDetail}) + (${viewState.modifier}) = <strong class="text-base text-[#d4af37]">${total}</strong> vs DC ${dc}</div>
        </div>
      `;
      renderSimulator(resHtml);
    });

    simPanel.querySelector('#btn-off-spot')?.addEventListener('click', () => {
      viewState.nodeLocated = true;
      renderSimulator();
      showToast('👁️ 偵察手已鎖定資源點！', 'success');
    });

    simPanel.querySelectorAll('[data-ocat]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.selectedOfficialCat = btn.dataset.ocat;
        renderSimulator();
      });
    });

    simPanel.querySelector('#chk-underwater')?.addEventListener('change', (e) => {
      viewState.oceanUnderwater = e.target.checked;
    });

    simPanel.querySelector('#btn-off-gather')?.addEventListener('click', () => {
      if (!activeCat) return;
      if (viewState.huntRemaining <= 0) {
        showToast('本場狩獵資源已採盡，請先點擊重置！', 'danger');
        return;
      }
      const r = rollD20(viewState.rollMode);
      const total = r.finalRoll + viewState.modifier;
      const ok = total >= activeCat.dc;
      viewState.huntRemaining = Math.max(0, viewState.huntRemaining - 1);
      viewState.nodeLocated = false;

      const rollDetail = r.rolls.length > 1 ? `[${r.rolls.join(', ')} → ${r.finalRoll}]` : `${r.finalRoll}`;

      if (!ok) {
        const failHtml = `
          <div class="surface-inset p-3.5 border border-rose-500/45 space-y-1.5 text-xs">
            <div class="flex justify-between items-center">
              <span class="font-bold text-slate-200">${activeCat.meta.icon} ${escapeHtml(activeCat.meta.zh)} 採集檢定</span>
              <span class="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">❌ 採集失敗</span>
            </div>
            <div class="font-mono text-slate-200">d20(${rollDetail}) + (${viewState.modifier}) = <strong class="text-rose-400 text-base">${total}</strong> vs DC ${activeCat.dc}</div>
            <p class="text-slate-400">資源點未能順利取得素材（已消耗 1 次資源上限）。</p>
          </div>
        `;
        renderSimulator(failHtml);
        return;
      }

      const dieSides = isOceanPlant && viewState.oceanUnderwater ? 2 : 6;
      const roll1 = rollDie(dieSides);
      const hit1 = matchRollEntry(activeCat.items, roll1);
      store.addBackpackItem(hit1.name, t.name, lv.playerLevel);

      let extraHtml = '';
      if (isDoubleTrait) {
        const roll2 = rollDie(6);
        const hit2 = matchRollEntry(activeCat.items, roll2);
        store.addBackpackItem(hit2.name, t.name, lv.playerLevel);
        extraHtml = `
          <div class="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs text-amber-100">
            ✨ <strong>地形特性額外收穫 (1d6 = ${roll2})：</strong>${escapeHtml(hit2.name)}（已自動收入背包）
          </div>
        `;
      }

      viewState.highlightKey = `${viewState.selectedTerrainIdx}|${viewState.selectedLevelIdx}|${activeCat.catKey}|${hit1.dice}`;
      viewState.openTerrains.add(viewState.selectedTerrainIdx);
      renderBackpack();
      if (viewState.rightTab === 'table') renderRightContent(true);

      const okHtml = `
        <div class="surface-inset p-3.5 border border-emerald-500/50 space-y-2 text-xs">
          <div class="flex justify-between items-center">
            <span class="font-bold text-slate-200">${activeCat.meta.icon} ${escapeHtml(activeCat.meta.zh)} 採集成功</span>
            <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">✅ 成功收穫</span>
          </div>
          <div class="font-mono text-slate-200">d20(${rollDetail}) + (${viewState.modifier}) = <strong class="text-emerald-400 text-base">${total}</strong> vs DC ${activeCat.dc}</div>
          <div class="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-100">
            🎲 <strong>擲 1d${dieSides} = ${roll1}：</strong>獲得 <strong class="text-[#f3e5ab]">${escapeHtml(hit1.name)}</strong>（已收入背包）
          </div>
          ${extraHtml}
        </div>
      `;
      renderSimulator(okHtml);
      showToast(`✨ 成功採集「${hit1.name}」！`, 'success');
    });

    // Variant mode actions
    simPanel.querySelectorAll('[data-vskill]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewState.variantSkillKey = btn.dataset.vskill;
        renderSimulator();
      });
    });

    simPanel.querySelector('#btn-var-roll')?.addEventListener('click', () => {
      const dc = t.skills[viewState.variantSkillKey];
      const r = rollD20(viewState.rollMode);
      const total = r.finalRoll + viewState.modifier;
      const ok = total >= dc;
      const rollDetail = r.rolls.length > 1 ? `[${r.rolls.join(', ')} → ${r.finalRoll}]` : `${r.finalRoll}`;

      if (ok) {
        const catIdx = Math.floor(Math.random() * cats.length);
        const chosenCat = cats[catIdx];
        const yRoll = rollDie(6);
        const hit = matchRollEntry(chosenCat.items, yRoll);
        store.addBackpackItem(hit.name, t.name, lv.playerLevel);
        viewState.highlightKey = `${viewState.selectedTerrainIdx}|${viewState.selectedLevelIdx}|${chosenCat.catKey}|${hit.dice}`;
        viewState.openTerrains.add(viewState.selectedTerrainIdx);
        renderBackpack();
        if (viewState.rightTab === 'table') renderRightContent(true);

        renderSimulator(`
          <div class="surface-inset p-3.5 border border-emerald-500/50 space-y-2 text-xs">
            <div class="flex justify-between"><span class="font-bold text-slate-200">變體地形檢定</span><span class="text-emerald-300 font-bold">✅ 成功定位</span></div>
            <div class="font-mono text-slate-200">d20(${rollDetail}) + (${viewState.modifier}) = <strong class="text-emerald-400 text-base">${total}</strong> vs DC ${dc}</div>
            <div class="p-2.5 rounded-lg bg-[#d4af37]/15 border border-[#d4af37]/40 text-[#f3e5ab]">
              🎯 座標定位：<strong>${chosenCat.meta.icon} ${escapeHtml(chosenCat.meta.zh)}</strong> · Y = <strong>${yRoll}</strong><br>
              獲得：<strong>${escapeHtml(hit.name)}</strong>（已收入背包）
            </div>
          </div>
        `);
        showToast(`🎯 變體採集成功：${hit.name}`, 'success');
      } else {
        // Trigger stepped tier downgrade rescue
        const rescueIdx = Math.max(0, viewState.selectedLevelIdx - 1);
        renderVariantRescue(rescueIdx, total, dc, rollDetail);
      }
    });
  }

  function renderVariantRescue(tierIdx, prevTotal, prevDc, prevDetail) {
    const t = getActiveTerrain();
    const rescueLv = t.levels[tierIdx] || t.levels[0];
    const rescueCats = getLevelCategories(rescueLv);
    if (!rescueCats.some(c => c.catKey === viewState.variantRescueCat)) {
      viewState.variantRescueCat = rescueCats[0]?.catKey || 'bone';
    }
    const chosenCat = rescueCats.find(c => c.catKey === viewState.variantRescueCat) || rescueCats[0];

    const rescueHtml = `
      <div class="surface-inset p-3.5 border border-rose-500/60 bg-rose-950/20 space-y-3 text-xs">
        <div class="flex justify-between items-center">
          <span class="font-bold text-rose-300">❌ 檢定未達標 · 啟動階梯挽救</span>
          <span class="font-mono text-rose-300">${prevTotal} vs DC ${prevDc}</span>
        </div>
        <p class="text-slate-300 leading-relaxed">對照表已下修至 <strong class="text-[#f3e5ab]">Lv ${escapeHtml(rescueLv.playerLevel)}</strong>，改以對應資源技能擲 1d20 挽救！</p>
        <div class="space-y-2">
          <select id="var-rescue-cat" class="portal-select w-full px-2.5 py-1.5 text-xs">
            ${rescueCats.map(c => `<option value="${c.catKey}" ${c.catKey === chosenCat.catKey ? 'selected' : ''}>${c.meta.icon} ${escapeHtml(c.meta.zh)} (DC ${c.dc})</option>`).join('')}
          </select>
          <div class="text-slate-300">對應技能：<strong class="text-rose-300">${escapeHtml(chosenCat.rule.skill)}</strong> ｜ 目標：<strong class="text-[#d4af37]">DC ${chosenCat.dc}</strong></div>
          <div class="flex gap-2">
            <input type="number" id="var-rescue-mod" value="${viewState.variantRescueMod}" placeholder="挽救加值" class="portal-input w-20 text-center text-xs py-1.5" />
            <button type="button" id="btn-var-rescue-go" class="flex-1 py-1.5 rounded-lg font-bold bg-rose-600 hover:bg-rose-500 text-white transition">🎲 投擲挽救 (1d20)</button>
          </div>
        </div>
      </div>
    `;
    renderSimulator(rescueHtml);

    simPanel.querySelector('#var-rescue-cat')?.addEventListener('change', (e) => {
      viewState.variantRescueCat = e.target.value;
      renderVariantRescue(tierIdx, prevTotal, prevDc, prevDetail);
    });
    simPanel.querySelector('#var-rescue-mod')?.addEventListener('change', (e) => {
      viewState.variantRescueMod = parseInt(e.target.value, 10) || 0;
    });
    simPanel.querySelector('#btn-var-rescue-go')?.addEventListener('click', () => {
      const r = rollD20(viewState.rollMode);
      const total = r.finalRoll + viewState.variantRescueMod;
      const rollDetail = r.rolls.length > 1 ? `[${r.rolls.join(', ')} → ${r.finalRoll}]` : `${r.finalRoll}`;
      if (total >= chosenCat.dc) {
        const yRoll = rollDie(6);
        const hit = matchRollEntry(chosenCat.items, yRoll);
        store.addBackpackItem(hit.name, t.name, rescueLv.playerLevel);
        viewState.highlightKey = `${viewState.selectedTerrainIdx}|${tierIdx}|${chosenCat.catKey}|${hit.dice}`;
        viewState.openTerrains.add(viewState.selectedTerrainIdx);
        renderBackpack();
        if (viewState.rightTab === 'table') renderRightContent(true);
        renderSimulator(`
          <div class="surface-inset p-3.5 border border-emerald-500/50 space-y-2 text-xs">
            <div class="font-bold text-emerald-300">✅ 階梯挽救成功！（Lv ${escapeHtml(rescueLv.playerLevel)}）</div>
            <div class="font-mono text-slate-200">d20(${rollDetail}) + (${viewState.variantRescueMod}) = <strong class="text-emerald-400">${total}</strong> vs DC ${chosenCat.dc}</div>
            <div class="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-100">
              🎲 1d6 = ${yRoll} → 獲得 <strong class="text-[#f3e5ab]">${escapeHtml(hit.name)}</strong>（已收入背包）
            </div>
          </div>
        `);
        showToast(`✅ 挽救成功！獲得「${hit.name}」`, 'success');
      } else if (tierIdx > 0) {
        renderVariantRescue(tierIdx - 1, total, chosenCat.dc, rollDetail);
      } else {
        renderSimulator(`
          <div class="surface-inset p-3.5 border border-rose-500/60 bg-rose-950/30 space-y-1.5 text-xs">
            <div class="font-bold text-rose-300">💀 最低階挽救失敗！</div>
            <div class="font-mono text-slate-200">d20(${rollDetail}) + (${viewState.variantRescueMod}) = <strong class="text-rose-400">${total}</strong> vs DC ${chosenCat.dc}</div>
            <p class="text-slate-300">本次採集空手而歸，請交由 DM 判定是否觸發環境事件或遭遇。</p>
          </div>
        `);
        showToast('💀 挽救徹底失敗，空手而歸！', 'danger');
      }
    });
  }

  // ==================== RENDER RIGHT CONTENT (TABLES / RULES) ====================
  function renderRightContent(scrollToHit = false) {
    container.querySelectorAll('[data-rtab]').forEach(b => {
      b.classList.toggle('active', b.dataset.rtab === viewState.rightTab);
    });

    if (viewState.rightTab === 'rules') {
      renderRulesTab();
      return;
    }

    const q = viewState.search.trim().toLowerCase();
    const filteredTerrains = terrains
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => {
        if (viewState.selectedBiomes.size > 0) {
          const tBiomes = new Set(t.biomes || []);
          const matchesAny = [...viewState.selectedBiomes].some(b => tBiomes.has(b));
          if (!matchesAny) return false;
        }
        if (!q) return true;
        if (t.name.toLowerCase().includes(q)) return true;
        return t.levels.some(lv =>
          Object.values(lv.resources).some(arr => arr.some(it => it.toLowerCase().includes(q)))
        );
      });

    rightMount.innerHTML = `
      <div class="space-y-4">
        <!-- Toolbar -->
        <div class="surface-panel p-4 space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="seg-control">
              <button type="button" data-mview="cards" class="seg-btn text-xs sm:text-sm ${viewState.materialView === 'cards' ? 'active' : ''}">🎴 卡片格（好讀免捲動）</button>
              <button type="button" data-mview="table" class="seg-btn text-xs sm:text-sm ${viewState.materialView === 'table' ? 'active' : ''}">📋 經典表格</button>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="g-tier-filter" class="portal-select px-3 py-1.5 text-xs sm:text-sm">
                <option value="all" ${viewState.levelTierFilter === 'all' ? 'selected' : ''}>全部等級階</option>
                <option value="low" ${viewState.levelTierFilter === 'low' ? 'selected' : ''}>低階 Lv 1–5</option>
                <option value="mid" ${viewState.levelTierFilter === 'mid' ? 'selected' : ''}>中階 Lv 5–10</option>
                <option value="high" ${viewState.levelTierFilter === 'high' ? 'selected' : ''}>高階 Lv 11–16</option>
                <option value="max" ${viewState.levelTierFilter === 'max' ? 'selected' : ''}>最高階 Lv 17–20</option>
              </select>
              <button type="button" id="g-expand-all" class="btn-gold px-3 py-1.5 rounded-lg text-xs">全部展開</button>
              <button type="button" id="g-collapse-all" class="btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold">全部收合</button>
            </div>
          </div>

          <!-- Quick Terrain Strip -->
          <div class="pt-2.5 border-t border-white/10 space-y-2">
            <div class="flex items-center justify-between text-xs text-slate-400">
              <span>🗺️ 快速切換地形（點擊展開並同步左側模擬台）</span>
              <span class="text-[#f3e5ab] font-semibold">顯示 ${filteredTerrains.length} / ${terrains.length} 個地形</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${terrains.map((t, idx) => {
                const sm = db.terrainShortMeta.find(m => t.name.includes(m.match)) || { icon: '🗺️', short: t.name.split(' ')[0] };
                const active = idx === viewState.selectedTerrainIdx;
                return `<button type="button" data-qterrain="${idx}" class="filter-pill text-xs py-1 px-2.5 ${active ? 'active' : ''}">${sm.icon} ${escapeHtml(sm.short)}</button>`;
              }).join('')}
            </div>
          </div>

          <!-- Search Input -->
          <div class="pt-2.5 border-t border-white/10 relative">
            <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-[calc(50%+5px)] -translate-y-1/2 text-slate-500 text-sm"></i>
            <input type="text" id="g-search" value="${escapeHtml(viewState.search)}" placeholder="搜尋材料中英文名稱（例：燕雀石、蜂蜜、Blue Mushroom、鎧玉）..."
              class="portal-input w-full pl-10 pr-10 py-2 text-sm" />
            <button type="button" id="g-search-clear" class="${viewState.search ? '' : 'hidden'} absolute right-3 top-[calc(50%+5px)] -translate-y-1/2 text-slate-400 hover:text-[#d4af37] p-1">
              <i class="fa-solid fa-xmark"></i>
            </button>
          </div>

          <!-- Collapsible 22-Biome Multi-Select Filter -->
          <details class="pt-2 border-t border-white/10" ${viewState.selectedBiomes.size > 0 ? 'open' : ''}>
            <summary class="text-xs font-semibold text-slate-300 hover:text-[#d4af37] cursor-pointer select-none flex items-center justify-between py-1">
              <span>🧭 依地貌標籤進階過濾（22 種地貌可複選）${viewState.selectedBiomes.size > 0 ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-[#d4af37]/20 text-[#f3e5ab]">已選 ${viewState.selectedBiomes.size}</span>` : ''}</span>
              <span class="text-slate-500">展開 / 收合</span>
            </summary>
            <div class="flex flex-wrap gap-1.5 pt-2.5">
              <button type="button" data-biome="__ALL__" class="filter-pill text-xs py-1 px-2.5 ${viewState.selectedBiomes.size === 0 ? 'active' : ''}">全部地貌</button>
              ${db.biomesList.map(b => `
                <button type="button" data-biome="${escapeHtml(b)}" class="filter-pill text-xs py-1 px-2.5 ${viewState.selectedBiomes.has(b) ? 'active' : ''}">${escapeHtml(b)}</button>
              `).join('')}
            </div>
          </details>
        </div>

        <!-- Terrain Accordions -->
        <div id="g-accordions" class="space-y-4">
          ${filteredTerrains.length === 0
            ? renderEmptyState({ title: '找不到符合條件的地形或材料', desc: '請嘗試清除搜尋或重設地貌篩選。' })
            : filteredTerrains.map(({ t, idx }) => {
                const isOpen = Boolean(q) || viewState.openTerrains.has(idx);
                const visibleLevels = t.levels
                  .map((lv, lIdx) => ({ lv, lIdx }))
                  .filter(({ lv }) => {
                    if (viewState.levelTierFilter !== 'all' && !getLevelBuckets(lv.playerLevel).includes(viewState.levelTierFilter)) {
                      return false;
                    }
                    if (!q) return true;
                    if (t.name.toLowerCase().includes(q)) return true;
                    return Object.values(lv.resources).some(arr => arr.some(it => it.toLowerCase().includes(q)));
                  });

                return `
                  <article class="surface-panel overflow-hidden">
                    <button type="button" data-toggle-terrain="${idx}" class="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-left bg-[#1f1f27] hover:bg-[#262632] transition border-b ${isOpen ? 'border-[#d4af37]/30' : 'border-transparent'}">
                      <div class="space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <h3 class="text-base sm:text-lg font-bold text-[#d4af37]">${highlightText(t.name, viewState.search)}</h3>
                          ${t.isExtension ? '<span class="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-500/20 text-purple-200 border border-purple-400/40">擴充地形</span>' : ''}
                        </div>
                        <div class="flex flex-wrap gap-1.5 text-xs text-slate-400">
                          <span>調查 DC ${t.skills.investigation}</span> ·
                          <span>導航 DC ${t.skills.navigation}</span> ·
                          <span>遭遇 DC ${t.skills.encounter}</span> ·
                          <span class="text-[#f3e5ab]">上限 ${t.totalResources} 次</span>
                        </div>
                      </div>
                      <i class="fa-solid fa-chevron-down text-slate-400 transition-transform ${isOpen ? 'rotate-180 text-[#d4af37]' : ''}"></i>
                    </button>

                    ${isOpen ? `
                      <div class="p-4 sm:p-5 space-y-5 bg-[#15151b]">
                        ${t.trait ? `
                          <div class="p-3 rounded-lg bg-[#d4af37]/10 border border-[#d4af37]/30 text-xs sm:text-sm text-[#f3e5ab]">
                            ✨ <strong>${escapeHtml(t.trait.name)}：</strong>${escapeHtml(t.trait.desc)}
                          </div>
                        ` : ''}

                        ${visibleLevels.map(({ lv, lIdx }) => {
                          const cats = getLevelCategories(lv);
                          return `
                            <div class="space-y-3">
                              <div class="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                                <h4 class="font-bold text-slate-100 text-sm sm:text-base flex items-center gap-2">
                                  <span class="px-2.5 py-0.5 rounded-md bg-[#d4af37]/15 text-[#d4af37] border border-[#d4af37]/35 font-mono text-xs">Lv ${escapeHtml(lv.playerLevel)}</span>
                                  <span>資源掉落表</span>
                                </h4>
                                <span class="text-xs text-slate-500">點擊任一材料即可直接收入背包</span>
                              </div>

                              ${viewState.materialView === 'cards' ? `
                                <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                                  ${cats.map(c => `
                                    <div class="surface-card overflow-hidden flex flex-col">
                                      <div class="px-3.5 py-2.5 bg-[#25252f] border-b border-[#d4af37]/25 flex items-center justify-between gap-2">
                                        <span class="font-bold text-sm text-[#f3e5ab]">${c.meta.icon} ${escapeHtml(c.meta.zh)}</span>
                                        <span class="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#d4af37]/15 text-[#d4af37] border border-[#d4af37]/35">DC ${c.dc}</span>
                                      </div>
                                      <div class="divide-y divide-white/5">
                                        ${c.items.map(raw => {
                                          const p = parseRollItem(raw);
                                          const { zh, en } = splitBilingual(p.name);
                                          const hitId = `${idx}|${lIdx}|${c.catKey}|${p.dice}`;
                                          const isHit = viewState.highlightKey === hitId;
                                          const isSearchHit = q && p.name.toLowerCase().includes(q);
                                          return `
                                            <button type="button" data-collect-item="${escapeHtml(p.name)}" data-collect-terrain="${escapeHtml(t.name)}" data-collect-level="${escapeHtml(lv.playerLevel)}"
                                              ${isHit ? 'data-gather-hit="1"' : ''}
                                              class="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-[#d4af37]/10 transition cursor-pointer ${isHit ? 'gather-hit' : isSearchHit ? 'bg-[#d4af37]/12' : ''}">
                                              <span class="w-6 h-6 rounded bg-[#141419] border border-[#d4af37]/35 text-[#d4af37] font-mono text-xs font-bold flex items-center justify-center shrink-0">${escapeHtml(p.dice)}</span>
                                              <div class="min-w-0 flex-1">
                                                <div class="text-sm font-semibold text-slate-100 leading-snug">${highlightText(zh, viewState.search)}</div>
                                                ${en ? `<div class="text-[11px] text-slate-400 truncate">${highlightText(en, viewState.search)}</div>` : ''}
                                              </div>
                                              <span class="text-[11px] text-slate-500 shrink-0">+</span>
                                            </button>
                                          `;
                                        }).join('')}
                                      </div>
                                    </div>
                                  `).join('')}
                                </div>
                              ` : `
                                <div class="data-table-wrap">
                                  <table class="data-table">
                                    <thead>
                                      <tr>
                                        <th class="w-14 text-center">d6</th>
                                        ${cats.map(c => `<th>${c.meta.icon} ${escapeHtml(c.meta.zh)} <span class="text-xs font-mono text-slate-400 ml-1">DC ${c.dc}</span></th>`).join('')}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      ${[1, 2, 3, 4, 5, 6].map(rNum => `
                                        <tr>
                                          <td class="text-center font-mono font-bold text-[#d4af37]">${rNum}</td>
                                          ${cats.map(c => {
                                            const p = matchRollEntry(c.items, rNum);
                                            const { zh, en } = splitBilingual(p.name);
                                            const hitId = `${idx}|${lIdx}|${c.catKey}|${p.dice}`;
                                            const isHit = viewState.highlightKey === hitId;
                                            return `
                                              <td data-collect-item="${escapeHtml(p.name)}" data-collect-terrain="${escapeHtml(t.name)}" data-collect-level="${escapeHtml(lv.playerLevel)}"
                                                ${isHit ? 'data-gather-hit="1"' : ''}
                                                class="cursor-pointer hover:bg-[#d4af37]/12 transition ${isHit ? 'gather-hit' : ''}">
                                                <div class="font-semibold text-slate-100 text-sm">${highlightText(zh, viewState.search)}</div>
                                                ${en ? `<div class="text-xs text-slate-400">${highlightText(en, viewState.search)}</div>` : ''}
                                              </td>
                                            `;
                                          }).join('')}
                                        </tr>
                                      `).join('')}
                                    </tbody>
                                  </table>
                                </div>
                              `}
                            </div>
                          `;
                        }).join('')}
                      </div>
                    ` : ''}
                  </article>
                `;
              }).join('')
          }
        </div>
      </div>
    `;

    // Bind right-toolbar events
    rightMount.querySelectorAll('[data-mview]').forEach(btn => {
      btn.addEventListener('click', () => { viewState.materialView = btn.dataset.mview; renderRightContent(); });
    });
    rightMount.querySelector('#g-tier-filter')?.addEventListener('change', (e) => {
      viewState.levelTierFilter = e.target.value;
      renderRightContent();
    });
    rightMount.querySelector('#g-expand-all')?.addEventListener('click', () => {
      viewState.openTerrains = new Set(terrains.map((_, i) => i));
      renderRightContent();
    });
    rightMount.querySelector('#g-collapse-all')?.addEventListener('click', () => {
      viewState.openTerrains.clear();
      renderRightContent();
    });
    rightMount.querySelectorAll('[data-qterrain]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.qterrain);
        viewState.selectedTerrainIdx = idx;
        viewState.selectedLevelIdx = 0;
        viewState.huntRemaining = terrains[idx].totalResources || 7;
        viewState.openTerrains = new Set([idx]);
        renderSimulator();
        renderRightContent();
      });
    });

    const gSearch = rightMount.querySelector('#g-search');
    gSearch?.addEventListener('input', (e) => {
      viewState.search = e.target.value;
      const pos = e.target.selectionStart;
      renderRightContent();
      const refreshed = rightMount.querySelector('#g-search');
      if (refreshed) { refreshed.focus(); refreshed.setSelectionRange(pos, pos); }
    });
    rightMount.querySelector('#g-search-clear')?.addEventListener('click', () => {
      viewState.search = '';
      renderRightContent();
    });

    rightMount.querySelectorAll('[data-biome]').forEach(btn => {
      btn.addEventListener('click', () => {
        const b = btn.dataset.biome;
        if (b === '__ALL__') viewState.selectedBiomes.clear();
        else if (viewState.selectedBiomes.has(b)) viewState.selectedBiomes.delete(b);
        else viewState.selectedBiomes.add(b);
        renderRightContent();
      });
    });

    rightMount.querySelectorAll('[data-toggle-terrain]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.toggleTerrain);
        if (viewState.openTerrains.has(idx)) viewState.openTerrains.delete(idx);
        else viewState.openTerrains.add(idx);
        renderRightContent();
      });
    });

    rightMount.querySelectorAll('[data-collect-item]').forEach(el => {
      el.addEventListener('click', () => {
        const name = el.dataset.collectItem;
        store.addBackpackItem(name, el.dataset.collectTerrain, el.dataset.collectLevel);
        renderBackpack();
        showToast(`➕ 已將「${name}」收入採集背包`, 'success');
      });
    });

    if (scrollToHit) {
      const hitEl = rightMount.querySelector('[data-gather-hit="1"]');
      hitEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function renderRulesTab() {
    rightMount.innerHTML = `
      <div class="space-y-5">
        <div class="surface-panel p-5 sm:p-6 space-y-4">
          <h2 class="text-lg sm:text-xl font-bold text-[#d4af37] border-b border-white/10 pb-3">📜 官方 AGtMH 地形三項核心 DC 說明</h2>
          <p class="text-sm text-slate-300 leading-relaxed">
            依據 <strong>Amellwind's Guide to Monster Hunting (Ch. 3 pp. 97–101 &amp; Appendix A)</strong>，每個官方場域皆有 3 項頂層 DC 與每次狩獵的資源上限：
          </p>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="surface-inset p-4 space-y-1.5">
              <div class="font-bold text-[#d4af37]">🔍 調查 DC (Investigation)</div>
              <div class="text-xs font-bold text-emerald-400">智力（調查）· 尋找資源點</div>
              <p class="text-sm text-slate-300 leading-relaxed">尋找骨堆、礦脈、草藥等資源點的檢定。採用偵察手 (Spotter) 規則時可使用被動調查。</p>
            </div>
            <div class="surface-inset p-4 space-y-1.5">
              <div class="font-bold text-sky-400">🧭 導航 DC (Navigation)</div>
              <div class="text-xs font-bold text-sky-300">感知（求生）· 領路人尋路</div>
              <p class="text-sm text-slate-300 leading-relaxed">由隊伍的領路人 (Trailblazer) 進行感知（求生）檢定，避免迷路或避開環境災害。</p>
            </div>
            <div class="surface-inset p-4 space-y-1.5">
              <div class="font-bold text-rose-400">⚠️ 遭遇 DC (Encounter)</div>
              <div class="text-xs font-bold text-rose-300">DM 每小時暗擲 1d20 ≥ DC</div>
              <p class="text-sm text-slate-300 leading-relaxed">數值越低代表該地形越危險，結果 ≥ DC 則觸發隨機遭遇（非玩家察覺檢定）。</p>
            </div>
          </div>
        </div>

        <div class="surface-panel p-5 sm:p-6 space-y-4">
          <h3 class="text-lg font-bold text-[#d4af37]">🎒 官方 AGtMH 標準採集四步驟</h3>
          <ol class="space-y-3 text-sm text-slate-300">
            <li class="surface-inset p-3.5 flex gap-3"><span class="w-6 h-6 rounded-full bg-[#d4af37] text-slate-950 font-black text-xs flex items-center justify-center shrink-0">1</span><div><strong class="text-slate-100">定位資源點：</strong>擲智力（調查）對抗地形調查 DC，或使用偵察手被動調查。</div></li>
            <li class="surface-inset p-3.5 flex gap-3"><span class="w-6 h-6 rounded-full bg-[#d4af37] text-slate-950 font-black text-xs flex items-center justify-center shrink-0">2</span><div><strong class="text-slate-100">檢查資源上限：</strong>每場狩獵各區域有固定採集上限（6–8 次）。</div></li>
            <li class="surface-inset p-3.5 flex gap-3"><span class="w-6 h-6 rounded-full bg-[#d4af37] text-slate-950 font-black text-xs flex items-center justify-center shrink-0">3</span><div><strong class="text-slate-100">資源類別採集檢定：</strong>使用對應官方技能擲 1d20 對抗該等級階 Resource DC。</div></li>
            <li class="surface-inset p-3.5 flex gap-3"><span class="w-6 h-6 rounded-full bg-[#d4af37] text-slate-950 font-black text-xs flex items-center justify-center shrink-0">4</span><div><strong class="text-slate-100">擲表收穫與地形特性：</strong>成功擲 1d6 獲得素材；先祖平原昆蟲與潮濕沼地礦石可免費多擲一次，開闊海域水下植物改擲 1d2。</div></li>
          </ol>
        </div>

        <div class="surface-panel p-5 sm:p-6 space-y-3">
          <h3 class="text-lg font-bold text-[#d4af37]">🎲 官方資源類別技能與工具對照</h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${Object.entries(db.resourceSkillRules).map(([k, r]) => {
              const meta = db.categoryDisplayMeta[k] || { icon: '📦', zh: k };
              return `
                <div class="surface-inset p-3.5 space-y-1 text-sm">
                  <div class="font-bold text-slate-100">${meta.icon} ${escapeHtml(meta.zh)}</div>
                  <div class="text-xs text-[#f3e5ab]">技能：${escapeHtml(r.skill)}</div>
                  <div class="text-xs text-sky-300">工具：${escapeHtml(r.tool)}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // Top-level toggles
  container.querySelectorAll('[data-rtab]').forEach(btn => {
    btn.addEventListener('click', () => {
      viewState.rightTab = btn.dataset.rtab;
      renderRightContent();
    });
  });

  container.querySelector('#g-toggle-fw')?.addEventListener('click', () => {
    viewState.fullWidth = !viewState.fullWidth;
    const simCol = container.querySelector('#g-sim-col');
    const mainCol = container.querySelector('#g-main-col');
    const lbl = container.querySelector('#g-fw-label');
    simCol.classList.toggle('hidden', viewState.fullWidth);
    mainCol.className = viewState.fullWidth ? 'lg:col-span-12 space-y-4' : 'lg:col-span-8 space-y-4';
    lbl.textContent = viewState.fullWidth ? '顯示左側模擬器' : '全寬瀏覽素材表';
  });

  renderSimulator();
  renderBackpack();
  renderRightContent();
}
