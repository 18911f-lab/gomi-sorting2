import { useMemo, useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';
import { SHIBUYA_ALL_ITEMS, SHIBUYA_META } from '../game/shibuyaData';

interface ShibuyaDictModalProps {
  onClose: () => void;
}

type FilterKey = 'all' | 'burn' | 'res' | 'nonburn' | 'bulky' | 'drop' | 'other';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'すべて' },
  { key: 'burn', label: '可燃' },
  { key: 'res', label: '資源' },
  { key: 'nonburn', label: '不燃' },
  { key: 'bulky', label: '粗大' },
  { key: 'drop', label: '拠点回収' },
  { key: 'other', label: '収集外' },
];

function matchFilter(cat: string, filter: FilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'burn') return cat === '可燃ごみ' || cat === '拠点回収または可燃ごみ';
  if (filter === 'res') return cat === '資源' || cat === '拠点回収または資源';
  if (filter === 'nonburn') return cat === '不燃ごみ' || cat === '拠点回収または不燃ごみ';
  if (filter === 'bulky') return cat === '粗大ごみ';
  if (filter === 'drop') return cat.includes('拠点回収');
  return (
    cat === '区では収集しません' ||
    cat === '区で収集できないもの' ||
    cat === '個別'
  );
}

function categoryColor(cat: string): string {
  if (cat === '可燃ごみ' || cat === '拠点回収または可燃ごみ') return 'text-red-400';
  if (cat === '資源' || cat === '拠点回収または資源') return 'text-emerald-400';
  if (cat === '不燃ごみ' || cat === '拠点回収または不燃ごみ') return 'text-sky-300';
  if (cat === '粗大ごみ') return 'text-amber-300';
  if (cat === '拠点回収') return 'text-violet-300';
  return 'text-slate-400';
}

export function ShibuyaDictModal({ onClose }: ShibuyaDictModalProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHIBUYA_ALL_ITEMS.filter((item) => {
      if (!matchFilter(item.officialCategory, filter)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.officialCategory.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [query, filter]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060f19]/88 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl border border-white/15 bg-[#0a1724] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-base font-black text-white leading-tight truncate">
                {SHIBUYA_META.municipality} 分別品目一覧
              </h2>
              <div className="text-[11px] text-slate-400">
                全{SHIBUYA_META.totalItems}品目 · 試合出題: 可燃{SHIBUYA_META.burnCount} / 資源{SHIBUYA_META.resCount} · {SHIBUYA_META.sourceUpdated}更新
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="w-9 h-9 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2.5 border-b border-white/10 shrink-0 space-y-2.5">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="品目名やメモで検索（例: 牛乳パック、電池、スプレー）"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex flex-wrap gap-1" role="tablist" aria-label="区分フィルター">
            {FILTERS.map((f) => {
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              一致する品目が見つかりません。
            </div>
          ) : (
            <ul className="divide-y divide-white/10 text-sm">
              {items.map((item) => (
                <li key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-white leading-snug">{item.name}</div>
                    {item.notes && (
                      <div className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                        {item.notes}
                      </div>
                    )}
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-black text-right leading-tight max-w-[104px] ${categoryColor(
                      item.officialCategory,
                    )}`}
                  >
                    {item.officialCategory}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-5 py-2.5 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between gap-2 shrink-0 bg-[#08131e]">
          <span>表示中: {items.length}件</span>
          <span>出典: {SHIBUYA_META.municipality} 家庭ごみ分別品目一覧</span>
        </div>
      </div>
    </div>
  );
}
