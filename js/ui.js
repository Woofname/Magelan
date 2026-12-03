/**
 * 共用 UI 工具庫（安全跳脫、搜尋高亮、彈窗管理、Toast 提示、剪貼簿）
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function highlightText(text, query) {
  const safe = escapeHtml(text);
  const q = String(query || '').trim();
  if (!q) return safe;
  const regex = new RegExp(`(${escapeRegExp(escapeHtml(q))})`, 'gi');
  return safe.replace(regex, '<mark class="search-mark">$1</mark>');
}

export function splitBilingual(name) {
  const raw = String(name || '').trim();
  const m = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (!m) return { zh: raw, en: '' };
  return { zh: m[1].trim(), en: m[2].trim() };
}

export function formatRuleMarkdown(text, query = '') {
  if (!text) return '';
  const escaped = escapeHtml(text).replace(/\*\*(.*?)\*\*/g, (_, inner) => {
    const t = inner.trim();
    if (t.includes('優勢')) return `<span class="kw-adv">${inner}</span>`;
    if (t.includes('劣勢') || t.includes('失敗')) return `<span class="kw-dis">${inner}</span>`;
    if (t.includes('失能') || t.includes('重擊') || t.includes('震懾') || t.includes('Carve DC')) {
      return `<span class="kw-warn">${inner}</span>`;
    }
    return `<strong class="kw-strong">${inner}</strong>`;
  });
  const q = String(query || '').trim();
  if (!q) return escaped;
  // Highlight only text nodes outside HTML tags
  return escaped.replace(/(<[^>]+>)|([^<]+)/g, (match, tag, txt) => {
    if (tag) return tag;
    const regex = new RegExp(`(${escapeRegExp(escapeHtml(q))})`, 'gi');
    return txt.replace(regex, '<mark class="search-mark">$1</mark>');
  });
}

let toastTimer = null;
export function showToast(message, variant = 'gold') {
  const el = document.getElementById('global-toast');
  if (!el) return;
  const styles = {
    gold: 'border-[#d4af37]/60 text-[#f3e5ab] bg-[#1e1e26]',
    success: 'border-emerald-500/60 text-emerald-200 bg-[#14231d]',
    danger: 'border-rose-500/60 text-rose-200 bg-[#26161b]'
  };
  el.className = `fixed bottom-5 right-5 z-[90] px-4 py-3 rounded-xl border shadow-2xl text-sm font-semibold flex items-center gap-2.5 transition-all duration-200 ${styles[variant] || styles.gold}`;
  el.textContent = message;
  el.classList.remove('hidden', 'opacity-0', 'translate-y-2');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => el.classList.add('hidden'), 200);
  }, 2600);
}

export async function copyText(text, successMsg = '已複製至剪貼簿！') {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      showToast(successMsg, 'success');
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(ok ? successMsg : '複製失敗，請手動選取複製', ok ? 'success' : 'danger');
    return ok;
  } catch (_) {
    showToast('複製失敗，請手動選取複製', 'danger');
    return false;
  }
}

export function openModal({ title = '', subtitle = '', badgesHtml = '', bodyHtml = '', maxWidth = 'max-w-3xl' }) {
  const backdrop = document.getElementById('global-modal');
  const card = document.getElementById('global-modal-card');
  const titleEl = document.getElementById('global-modal-title');
  const subEl = document.getElementById('global-modal-subtitle');
  const badgesEl = document.getElementById('global-modal-badges');
  const bodyEl = document.getElementById('global-modal-body');
  if (!backdrop || !card) return;

  card.className = `surface-panel gold-shimmer w-full ${maxWidth} max-h-[88vh] flex flex-col overflow-hidden shadow-2xl`;
  titleEl.textContent = title;
  subEl.textContent = subtitle;
  subEl.classList.toggle('hidden', !subtitle);
  badgesEl.innerHTML = badgesHtml;
  badgesEl.classList.toggle('hidden', !badgesHtml);
  bodyEl.innerHTML = bodyHtml;

  backdrop.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

export function closeModal() {
  const backdrop = document.getElementById('global-modal');
  if (!backdrop) return;
  backdrop.classList.add('hidden');
  document.body.style.overflow = '';
}

export function renderEmptyState({ icon = 'fa-magnifying-glass', title = '找不到符合資料', desc = '請嘗試更改關鍵字或重設篩選條件。', actionHtml = '' }) {
  return `
    <div class="surface-card p-10 text-center border-dashed border-[#d4af37]/30 space-y-2.5">
      <div class="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#141419] border border-[#d4af37]/30 text-[#d4af37] text-lg mb-1">
        <i class="fa-solid ${icon}"></i>
      </div>
      <h3 class="text-base font-bold text-slate-100">${escapeHtml(title)}</h3>
      <p class="text-sm text-slate-400 max-w-md mx-auto">${escapeHtml(desc)}</p>
      ${actionHtml ? `<div class="pt-2">${actionHtml}</div>` : ''}
    </div>
  `;
}
