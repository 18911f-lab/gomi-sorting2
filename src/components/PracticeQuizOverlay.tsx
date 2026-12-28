import { ArrowRight, CheckCircle2, Flame, Hexagon, Package, Recycle, XCircle } from 'lucide-react';
import { CATEGORY_META, PracticeResultInfo, PracticeStage, TrashCategory } from '../game/types';

interface PracticeQuizOverlayProps {
  stage: PracticeStage;
  itemName: string;
  isGold: boolean;
  selected: TrashCategory | null;
  result: PracticeResultInfo | null;
  streak: number;
  answered: number;
  correct: number;
  onChoose: (cat: TrashCategory) => void;
  onNext: () => void;
}

const CHOICES: Array<{
  cat: TrashCategory;
  keyNum: string;
  bg: string;
  hover: string;
  border: string;
}> = [
  {
    cat: 'burn',
    keyNum: '1',
    bg: 'bg-red-600/90',
    hover: 'hover:bg-red-500',
    border: 'border-red-300/70',
  },
  {
    cat: 'res',
    keyNum: '2',
    bg: 'bg-emerald-600/90',
    hover: 'hover:bg-emerald-500',
    border: 'border-emerald-300/70',
  },
  {
    cat: 'nonburn',
    keyNum: '3',
    bg: 'bg-sky-600/90',
    hover: 'hover:bg-sky-500',
    border: 'border-sky-300/70',
  },
  {
    cat: 'other',
    keyNum: '4',
    bg: 'bg-amber-600/90',
    hover: 'hover:bg-amber-500',
    border: 'border-amber-300/70',
  },
];

function ChoiceIcon({ category, className }: { category: TrashCategory; className?: string }) {
  if (category === 'burn') return <Flame className={className} aria-hidden="true" />;
  if (category === 'res') return <Recycle className={className} aria-hidden="true" />;
  if (category === 'nonburn') return <Hexagon className={className} aria-hidden="true" />;
  return <Package className={className} aria-hidden="true" />;
}

export function PracticeQuizOverlay({
  stage,
  itemName,
  isGold,
  selected,
  result,
  streak,
  answered,
  correct,
  onChoose,
  onNext,
}: PracticeQuizOverlayProps) {
  if (stage === 'toQuiz') {
    return (
      <div className="fixed inset-x-0 top-[22%] z-20 flex justify-center pointer-events-none px-4">
        <div
          className="text-center font-black text-2xl sm:text-3xl text-amber-300 tracking-wide"
          style={{ textShadow: '0 3px 0 #07131f, 0 8px 20px rgba(0,0,0,0.8)' }}
        >
          奥の分別ルームへ移動中…
        </div>
      </div>
    );
  }

  if (stage !== 'quiz' && stage !== 'result') return null;

  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;

  return (
    <div
      className="fixed inset-x-0 z-20 flex flex-col items-center px-3 sm:px-6 pointer-events-none"
      style={{ bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))' }}
    >
      <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-white/20 bg-[#07131f]/92 backdrop-blur-md p-4 sm:p-5 shadow-2xl">
        {/* Quiz prompt header */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-sky-300 tracking-wide">
              {stage === 'quiz'
                ? '分別クイズ · 適切なパネルを選ぼう'
                : result?.isCorrect
                  ? 'GREAT! 正解です'
                  : '確認しよう！'}
            </div>
            <div className="text-lg sm:text-2xl font-black text-white leading-tight truncate">
              {isGold && <span className="text-amber-300 mr-1.5">黄金</span>}
              {itemName}
            </div>
          </div>
          <div className="text-right shrink-0 tabular-nums">
            <div className="text-xs font-bold text-slate-300">
              {correct}/{answered}問正解 ({accuracy}%)
            </div>
            {streak >= 2 && (
              <div className="text-[11px] font-black text-amber-300">{streak}連続正解!</div>
            )}
          </div>
        </div>

        {/* 4 big tactile sorting panels */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
          {CHOICES.map(({ cat, keyNum, bg, hover, border }) => {
            const meta = CATEGORY_META[cat];
            const isSelected = selected === cat;
            const isCorrectChoice = result?.correct === cat;
            const isWrongPick = result && result.picked === cat && !result.isCorrect;

            let stateClass = `${bg} ${hover} ${border} text-white`;
            if (stage === 'quiz' && isSelected) {
              stateClass = `${bg} border-amber-300 ring-2 ring-amber-300 text-white scale-[1.03]`;
            } else if (stage === 'result') {
              if (isCorrectChoice) {
                stateClass =
                  'bg-emerald-500 border-amber-200 ring-2 ring-amber-300 text-slate-950 scale-[1.02]';
              } else if (isWrongPick) {
                stateClass = 'bg-rose-700/90 border-rose-300 ring-2 ring-rose-300 text-white opacity-95';
              } else {
                stateClass = 'bg-slate-800/75 border-white/10 text-slate-400 opacity-55';
              }
            }

            return (
              <button
                key={cat}
                type="button"
                disabled={stage !== 'quiz'}
                onClick={(e) => {
                  e.stopPropagation();
                  onChoose(cat);
                }}
                className={`relative flex flex-col items-center justify-center gap-1 py-3 sm:py-4 px-2 rounded-xl border-2 font-black shadow-lg transition-all cursor-pointer disabled:cursor-default active:scale-95 ${stateClass}`}
              >
                <span className="absolute top-1.5 left-2 text-[10px] font-num opacity-80">
                  {keyNum}
                </span>
                <ChoiceIcon category={cat} className="w-6 h-6 sm:w-7 sm:h-7" />
                <span className="text-sm sm:text-base whitespace-nowrap">{meta.label}</span>
              </button>
            );
          })}
        </div>

        {/* Result explanation card + Next Room button */}
        {stage === 'result' && result ? (
          <div className="mt-3.5 rounded-xl border border-white/15 bg-slate-900/90 p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="min-w-0 flex items-start gap-2.5">
              {result.isCorrect ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-black text-white flex flex-wrap items-center gap-x-2">
                  <span className={result.isCorrect ? 'text-emerald-300' : 'text-rose-300'}>
                    {result.isCorrect ? '正解！' : 'おしい！'}
                  </span>
                  <span className="text-xs font-bold text-slate-300">
                    公式区分:
                    <span className={`ml-1 ${CATEGORY_META[result.correct].textClass}`}>
                      {result.officialCategory}
                    </span>
                  </span>
                </div>
                <div className="text-xs text-slate-200 mt-1 leading-relaxed">
                  {result.tip}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNext();
              }}
              className="w-full sm:w-auto shrink-0 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 active:translate-y-0.5 text-slate-950 font-black text-sm flex items-center justify-center gap-1.5 shadow-[0_4px_0_#92400e] cursor-pointer whitespace-nowrap"
            >
              次のゴミへ
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="mt-2.5 text-center text-[11px] font-bold text-slate-400">
            パネルをタップ / 1〜4キー / ←→＋Space で決定
          </div>
        )}
      </div>
    </div>
  );
}
