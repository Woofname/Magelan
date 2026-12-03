/**
 * 資料庫載入器、跨庫全文搜尋引擎與響應式持久化狀態管理 (Reactive Store)
 */

const DB_VERSION = '20261203';
const cache = new Map();
const pending = new Map();

export async function loadDB(name) {
  if (cache.has(name)) return cache.get(name);
  if (pending.has(name)) return pending.get(name);

  const req = fetch(`./data/${name}.json?v=${DB_VERSION}`, { cache: 'default' })
    .then(res => {
      if (!res.ok) throw new Error(`無法載入資料庫 data/${name}.json (${res.status})`);
      return res.json();
    })
    .then(data => {
      cache.set(name, data);
      pending.delete(name);
      return data;
    })
    .catch(err => {
      pending.delete(name);
      throw err;
    });

  pending.set(name, req);
  return req;
}

export async function preloadAllDBs() {
  const names = ['weapons', 'gatherer', 'compendium', 'status'];
  await Promise.allSettled(names.map(loadDB));
}

export function clearDBCache() {
  cache.clear();
  pending.clear();
}

/**
 * 跨 4 大資料庫即時全文搜尋 (Weapons / Compendium / Gatherer / Status)
 */
export async function globalSearch(rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return [];

  await preloadAllDBs();
  const results = [];

  // 1. Weapons & Hunting Horn Melodies
  const weaponsDB = cache.get('weapons');
  if (weaponsDB) {
    for (const w of weaponsDB.weapons) {
      const hay = `${w.name} ${w.type} ${w.prof} ${w.base} ${JSON.stringify(w.rarities)}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          module: 'weapons',
          moduleLabel: '武器裝備',
          icon: 'fa-shield-halved',
          accent: 'text-amber-400',
          title: w.name,
          subtitle: `${w.type} · ${w.base.split('\n')[0]}`,
          action: { route: 'weapons', weaponId: w.id }
        });
      }
    }
    for (const tier of weaponsDB.melodies.tiers) {
      for (const note of tier.notes) {
        const hay = `${note.zh} ${note.en} ${note.tag} ${note.desc}`.toLowerCase();
        if (hay.includes(q)) {
          results.push({
            module: 'weapons',
            moduleLabel: '狩獵笛音符',
            icon: 'fa-music',
            accent: 'text-amber-300',
            title: `${note.zh} (${note.en})`,
            subtitle: `${tier.title} · ${note.desc}`,
            action: { route: 'weapons', tab: 'ammo-melodies', search: note.zh }
          });
        }
      }
    }
  }

  // 2. Status Conditions
  const statusDB = cache.get('status');
  if (statusDB) {
    for (const c of statusDB.conditions) {
      const hay = `${c.name} ${c.id} ${c.type} ${c.mechanics.join(' ')}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          module: 'status',
          moduleLabel: '異常狀態',
          icon: 'fa-skull-crossbones',
          accent: 'text-rose-400',
          title: c.name,
          subtitle: `${c.categoryLabel} · ${c.type}`,
          action: { route: 'status', search: c.name.split(' ')[0] }
        });
      }
    }
  }

  // 3. Compendium (Items, Crafting, Resources)
  const compDB = cache.get('compendium');
  if (compDB) {
    for (const item of compDB.items) {
      const hay = `${item.name} ${item.desc || ''} ${item.magicRarity || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          module: 'compendium',
          moduleLabel: '道具與魔法庫',
          icon: 'fa-flask',
          accent: 'text-sky-400',
          title: item.name,
          subtitle: (item.desc || '').slice(0, 90),
          action: { route: 'compendium', tab: 'items', search: item.name.split(' ')[0] }
        });
      }
    }
    for (const [tool, list] of Object.entries(compDB.crafting)) {
      for (const r of list) {
        const hay = `${r.name} ${r.item1} ${r.item2} ${tool}`.toLowerCase();
        if (hay.includes(q)) {
          results.push({
            module: 'compendium',
            moduleLabel: '調合配方',
            icon: 'fa-hammer',
            accent: 'text-sky-300',
            title: r.name,
            subtitle: `${r.item1} + ${r.item2}（DC ${r.dc}）`,
            action: { route: 'compendium', tab: 'crafting', search: r.name.split(' ')[0] }
          });
        }
      }
    }
    for (const [cat, list] of Object.entries(compDB.resources)) {
      for (const res of list) {
        const hay = `${res.name} ${res.desc} ${res.rarity}`.toLowerCase();
        if (hay.includes(q)) {
          results.push({
            module: 'compendium',
            moduleLabel: '採集素材資料',
            icon: 'fa-leaf',
            accent: 'text-emerald-300',
            title: res.name,
            subtitle: `${res.rarity} · ${res.val} · ${res.desc.slice(0, 70)}`,
            action: { route: 'compendium', tab: 'resources', search: res.name.split(' ')[0] }
          });
        }
      }
    }
  }

  // 4. Gatherer Terrains & Roll Table Materials
  const gathDB = cache.get('gatherer');
  if (gathDB) {
    for (const t of gathDB.terrains) {
      if (t.name.toLowerCase().includes(q) || (t.biomes || []).some(b => b.toLowerCase().includes(q))) {
        results.push({
          module: 'gatherer',
          moduleLabel: '採集地形',
          icon: 'fa-compass',
          accent: 'text-emerald-400',
          title: t.name,
          subtitle: `調查 DC ${t.skills.investigation} · 導航 DC ${t.skills.navigation} · 資源上限 ${t.totalResources}`,
          action: { route: 'gatherer', terrain: t.name }
        });
      }
      // Search inside roll tables (limit per terrain to avoid noise)
      let matHits = 0;
      for (const lv of t.levels) {
        for (const [col, items] of Object.entries(lv.resources)) {
          for (const raw of items) {
            if (raw.toLowerCase().includes(q)) {
              const cleanName = raw.replace(/^\d+:\s*/, '');
              results.push({
                module: 'gatherer',
                moduleLabel: '地區掉落表',
                icon: 'fa-map-pin',
                accent: 'text-emerald-400',
                title: cleanName,
                subtitle: `${t.name} · Lv ${lv.playerLevel} · ${col}`,
                action: { route: 'gatherer', terrain: t.name, search: cleanName.split(' ')[0] }
              });
              matHits++;
              if (matHits >= 2) break;
            }
          }
          if (matHits >= 2) break;
        }
        if (matHits >= 2) break;
      }
    }
  }

  return results.slice(0, 40);
}

// ==========================================
// Reactive Persistent Store (localStorage)
// ==========================================
const STORAGE_KEYS = {
  pinnedStatuses: 'dnd_mh_pinned_status',
  shopCart: 'mh_portal_shop_cart',
  backpack: 'mh_portal_backpack'
};

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {}
}

const listeners = new Map();

export const store = {
  state: {
    pinnedStatuses: readStorage(STORAGE_KEYS.pinnedStatuses, []),
    shopCart: readStorage(STORAGE_KEYS.shopCart, {}),
    backpack: readStorage(STORAGE_KEYS.backpack, {})
  },

  subscribe(key, fn) {
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(fn);
    return () => listeners.get(key)?.delete(fn);
  },

  emit(key) {
    listeners.get(key)?.forEach(fn => fn(this.state[key]));
    listeners.get('*')?.forEach(fn => fn(this.state));
  },

  // Pinned Statuses
  togglePin(id) {
    const set = new Set(this.state.pinnedStatuses);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    this.state.pinnedStatuses = Array.from(set);
    writeStorage(STORAGE_KEYS.pinnedStatuses, this.state.pinnedStatuses);
    this.emit('pinnedStatuses');
  },
  clearPins() {
    this.state.pinnedStatuses = [];
    writeStorage(STORAGE_KEYS.pinnedStatuses, []);
    this.emit('pinnedStatuses');
  },

  // Shopping Cart
  addCartItem(item) {
    const existing = this.state.shopCart[item.key];
    if (existing) {
      existing.qty += 1;
    } else {
      this.state.shopCart[item.key] = { ...item, qty: 1 };
    }
    writeStorage(STORAGE_KEYS.shopCart, this.state.shopCart);
    this.emit('shopCart');
  },
  updateCartQty(key, delta) {
    const entry = this.state.shopCart[key];
    if (!entry) return;
    entry.qty += delta;
    if (entry.qty <= 0) delete this.state.shopCart[key];
    writeStorage(STORAGE_KEYS.shopCart, this.state.shopCart);
    this.emit('shopCart');
  },
  removeCartItem(key) {
    delete this.state.shopCart[key];
    writeStorage(STORAGE_KEYS.shopCart, this.state.shopCart);
    this.emit('shopCart');
  },
  clearCart() {
    this.state.shopCart = {};
    writeStorage(STORAGE_KEYS.shopCart, {});
    this.emit('shopCart');
  },
  getCartTotalCount() {
    return Object.values(this.state.shopCart).reduce((s, c) => s + (c.qty || 0), 0);
  },

  // Gathering Backpack
  addBackpackItem(itemName, terrain, level) {
    const key = `${terrain}||${level}||${itemName}`;
    if (this.state.backpack[key]) {
      this.state.backpack[key].count += 1;
    } else {
      this.state.backpack[key] = { itemName, terrain, level, count: 1 };
    }
    writeStorage(STORAGE_KEYS.backpack, this.state.backpack);
    this.emit('backpack');
  },
  removeBackpackItem(key) {
    if (!this.state.backpack[key]) return;
    this.state.backpack[key].count -= 1;
    if (this.state.backpack[key].count <= 0) delete this.state.backpack[key];
    writeStorage(STORAGE_KEYS.backpack, this.state.backpack);
    this.emit('backpack');
  },
  clearBackpack() {
    this.state.backpack = {};
    writeStorage(STORAGE_KEYS.backpack, {});
    this.emit('backpack');
  },
  getBackpackTotalCount() {
    return Object.values(this.state.backpack).reduce((s, e) => s + (e.count || 0), 0);
  }
};
