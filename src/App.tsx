import React, { useEffect, useRef, useState } from 'react';
import { Flame, Hexagon, Package, Pause, Recycle, Sparkles, Volume2, VolumeX, Zap } from 'lucide-react';
import { CatEditorModal, CatEditorTab } from './components/CatEditorModal';
import { PauseOverlay, ResultOverlay, TitleOverlay } from './components/Overlays';
import { PracticeQuizOverlay } from './components/PracticeQuizOverlay';
import { ShibuyaDictModal } from './components/ShibuyaDictModal';
import {
  CatConfig,
  getCatDisplayName,
  loadCatConfig,
  loadPlayerProgress,
  PlayerProgress,
} from './game/catConfig';
import { TrashDunkEngine } from './game/engine';
import { CATEGORY_META, type HudSnapshot, type TrashCategory } from './game/types';

function CategoryIcon({ category }: { category: TrashCategory }) {
  if (category === 'burn') return <Flame className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />;
  if (category === 'res') return <Recycle className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />;
  if (category === 'nonburn') return <Hexagon className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />;
  return <Package className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />;
}

function clampX(x: number, halfWidth: number): number {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  return Math.max(halfWidth + 8, Math.min(vw - halfWidth - 8, x));
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TrashDunkEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [dictOpen, setDictOpen] = useState(false);
  const [catEditorOpen, setCatEditorOpen] = useState(false);
  const [catEditorTab, setCatEditorTab] = useState<CatEditorTab>('preset');
  const [catConfig, setCatConfig] = useState<CatConfig>(() => loadCatConfig());
  const [progress, setProgress] = useState<PlayerProgress>(() => loadPlayerProgress());

  // Touch joystick state (DOM ref driven for zero latency)
  const stickRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const stickOrigin = useRef<{ x: number; y: number; id: number; lastX: number; lastY: number; lastT: number } | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new TrashDunkEngine(el, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hud || hud.phase !== 'playing') return;
    if (hud.mode === 'practice' && hud.practiceStage !== 'pickup') return;
    if ((e.target as HTMLElement).closest('button')) return;
    if (stickOrigin.current) return;
    stickOrigin.current = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: performance.now(),
    };
    if (stickRef.current) {
      stickRef.current.style.display = 'block';
      stickRef.current.style.left = `${e.clientX}px`;
      stickRef.current.style.top = `${e.clientY}px`;
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const origin = stickOrigin.current;
      if (!origin || e.pointerId !== origin.id) return;
      const now = performance.now();
      const dt = Math.max(1, now - origin.lastT);
      const speed = Math.hypot(e.clientX - origin.lastX, e.clientY - origin.lastY) / dt;
      origin.lastX = e.clientX;
      origin.lastY = e.clientY;
      origin.lastT = now;

      let x = (e.clientX - origin.x) / 52;
      let y = (e.clientY - origin.y) / 52;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      if (knobRef.current) {
        knobRef.current.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
      }
      engineRef.current?.setJoystick(x, y, speed > 0.85);
    };

    const onUp = (e: PointerEvent) => {
      const origin = stickOrigin.current;
      if (!origin || e.pointerId !== origin.id) return;
      stickOrigin.current = null;
      if (stickRef.current) stickRef.current.style.display = 'none';
      if (knobRef.current) knobRef.current.style.transform = '';
      engineRef.current?.setJoystick(0, 0, false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const isPlaying = hud?.phase === 'playing';
  const isPractice = hud?.mode === 'practice';
  const inPracticeQuiz = Boolean(
    isPlaying && isPractice && hud?.practiceStage && hud.practiceStage !== 'pickup',
  );
  const urgentTime = Boolean(isPlaying && !isPractice && hud && hud.timeLeft <= 15);
  const showHintBadge = hud?.held && hud.held.scanned && !isPractice;

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#08111a] touch-none"
      onPointerDown={handleStagePointerDown}
    >
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="fixed inset-0" />

      {/* Speed lines overlay during dash */}
      {isPlaying && hud?.dashing && (
        <div className="speed-lines fixed inset-0 pointer-events-none z-10 opacity-90" />
      )}

      {/* Subtle golden vignette during FEVER */}
      {isPlaying && hud?.fever && (
        <div
          className="fixed inset-0 pointer-events-none z-10"
          style={{
            boxShadow: 'inset 0 0 90px rgba(251, 191, 36, 0.28)',
          }}
        />
      )}

      {/* World-space goal labels above backboards */}
      {hud &&
        hud.phase !== 'title' &&
        hud.goals.map(
          (g) =>
            g.screen.visible && (
              <div
                key={g.category}
                className="fixed pointer-events-none z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-3 py-1 rounded-md bg-[#07131f]/90 border-b-4 flex items-center gap-1.5 text-sm font-black shadow-lg"
                style={{
                  left: clampX(g.screen.x, 48),
                  top: Math.max(54, g.screen.y),
                  borderColor: g.locked ? '#fde047' : CATEGORY_META[g.category].cssColor,
                  color: g.locked ? '#fde047' : '#ffffff',
                }}
              >
                <CategoryIcon category={g.category} />
                {g.locked ? 'LOCK ' : ''}
                {g.label}
              </div>
            ),
        )}

      {/* Trash scan reticle & floating classification card */}
      {isPlaying && hud?.nearTrash && hud.nearTrash.screen.visible && (
        <>
          <div
            className={`fixed pointer-events-none z-10 w-[86px] h-[86px] rounded-full ${
              hud.nearTrash.locked
                ? 'reticle-lock border-[3px] border-amber-300 shadow-[0_0_20px_rgba(253,224,71,0.7)]'
                : 'reticle-spin border-2 border-dashed border-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.5)]'
            }`}
            style={{
              left: hud.nearTrash.screen.x,
              top: hud.nearTrash.screen.y,
            }}
          />
          <div
            className={`fixed pointer-events-none z-20 -translate-x-1/2 -translate-y-full rounded-lg px-3 py-2 bg-[#07131f]/95 border text-left shadow-xl min-w-[146px] ${
              hud.nearTrash.locked ? 'border-amber-300' : 'border-sky-400/80'
            }`}
            style={{
              left: clampX(hud.nearTrash.screen.x, 82),
              top: Math.max(76, hud.nearTrash.screen.y - 52),
            }}
          >
            <div className="flex items-center gap-1.5 text-sm font-black text-white whitespace-nowrap">
              {hud.nearTrash.gold && (
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              )}
              <span>{hud.nearTrash.gold ? '黄金 ' : ''}{hud.nearTrash.name}</span>
            </div>
            {hud.mode === 'practice' ? (
              <div className="mt-0.5 text-[11px] font-bold text-sky-300 whitespace-nowrap">
                拾って奥の4択ルームへ！
              </div>
            ) : hud.nearTrash.locked ? (
              <div className="mt-0.5 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                <span className={CATEGORY_META[hud.nearTrash.category].textClass}>
                  {hud.nearTrash.officialCategory}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-200 max-w-[168px] truncate">
                  {hud.nearTrash.shortDesc}
                </span>
              </div>
            ) : (
              <div className="mt-1.5">
                <div className="text-[11px] text-sky-300 font-bold mb-1">解析中…</div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.round(hud.nearTrash.progress * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Hoop lock-on reticle (silently tracks moving hoop arrival point) */}
      {isPlaying && hud?.aimGoal && hud.aimGoal.screen.visible && (
        <div
          className={`fixed pointer-events-none z-10 w-[124px] h-[124px] rounded-full reticle-spin-rev border-4 border-dashed ${
            hud.aimGoal.isPowerSlam
              ? 'border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.8)]'
              : 'border-rose-400 shadow-[0_0_20px_rgba(251,113,133,0.75)]'
          }`}
          style={{
            left: hud.aimGoal.screen.x,
            top: hud.aimGoal.screen.y,
          }}
        />
      )}

      {/* Floating world-space score popups */}
      {hud?.popups.map((p) => (
        <div
          key={p.id}
          className="fixed pointer-events-none z-20 -translate-x-1/2 -translate-y-1/2 text-center whitespace-nowrap"
          style={{
            left: p.x,
            top: p.y,
            opacity: p.opacity,
            transform: `translate(-50%, -50%) scale(${p.scale})`,
          }}
        >
          <div
            className="font-num text-2xl sm:text-3xl font-black"
            style={{
              color: p.color,
              textShadow: '0 3px 0 #000, 0 0 12px rgba(0,0,0,0.6)',
            }}
          >
            {p.text}
          </div>
          {p.sub && (
            <div
              className="text-xs font-black text-white"
              style={{ textShadow: '0 2px 4px #000' }}
            >
              {p.sub}
            </div>
          )}
        </div>
      ))}

      {/* Center arcade callout */}
      {isPlaying && hud?.lastCallout && (
        <div
          key={hud.lastCallout.id}
          className="callout-anim fixed left-1/2 top-[23%] z-20 pointer-events-none font-num text-3xl sm:text-5xl font-black whitespace-nowrap tracking-wide"
          style={{
            color: hud.lastCallout.color,
            textShadow: '0 4px 0 #000, 0 10px 24px rgba(0,0,0,0.7)',
          }}
        >
          {hud.lastCallout.text}
        </div>
      )}

      {/* Top minimal sports HUD (only during play / pause / finish) */}
      {hud && hud.phase !== 'title' && (
        <header
          className="fixed left-3 right-3 sm:left-5 sm:right-5 z-20 flex items-start justify-between gap-4 pointer-events-none"
          style={{ top: 'calc(10px + env(safe-area-inset-top, 0px))' }}
        >
          {/* Score & Combo (clean unboxed typography) */}
          <div className="flex flex-col">
            <div className="flex items-baseline gap-2.5">
              <span
                className="font-num text-2xl sm:text-3xl font-black text-amber-400 tabular-nums leading-none"
                style={{ textShadow: '0 2px 6px rgba(0,0,0,0.85)' }}
              >
                {hud.score}
              </span>
              <span className="text-xs font-bold text-slate-200" style={{ textShadow: '0 1px 4px #000' }}>
                点
              </span>
              {hud.scoreMult > 1 && (
                <span
                  className="text-xs font-black text-amber-300 tabular-nums"
                  style={{ textShadow: '0 1px 4px #000' }}
                >
                  ×{hud.scoreMult}
                </span>
              )}
              <span className="text-slate-400 text-xs">·</span>
              <span
                className={`text-xs sm:text-sm font-black tabular-nums ${
                  hud.fever ? 'text-amber-300' : 'text-sky-300'
                }`}
                style={{ textShadow: '0 1px 4px #000' }}
              >
                {hud.fever ? `FEVER ×${hud.combo}` : `COMBO ${hud.combo}`}
              </span>
            </div>

            {/* Held item readout */}
            <div
              className="mt-1.5 text-xs sm:text-sm font-bold text-slate-100 flex items-center gap-1.5"
              style={{ textShadow: '0 1px 4px #000' }}
            >
              <span className="text-slate-400">所持:</span>
              {hud.held ? (
                <>
                  {hud.held.gold && (
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                  )}
                  <span className={hud.held.gold ? 'text-amber-300' : 'text-white'}>
                    {hud.held.gold ? '黄金 ' : ''}
                    {hud.held.name}
                  </span>
                  {showHintBadge && (
                    <>
                      <span className="text-slate-500">·</span>
                      <span className={CATEGORY_META[hud.held.category].textClass}>
                        {CATEGORY_META[hud.held.category].label}
                        {hud.hoopCount === 2
                          ? hud.held.category === 'burn'
                            ? '(左)'
                            : '(右)'
                          : ''}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span className="text-slate-300">手ぶら</span>
              )}
            </div>
            {hud.held && hud.mode === 'practice' && hud.practiceStage === 'result' && (
              <div
                className="mt-0.5 max-w-[260px] sm:max-w-[360px] text-[11px] text-slate-200 leading-snug truncate"
                style={{ textShadow: '0 1px 4px #000' }}
              >
                {hud.held.officialCategory} · {hud.held.shortDesc}
              </div>
            )}
          </div>

          {/* Timer & Utility controls */}
          <div className="flex items-center gap-2 pointer-events-auto">
            {isPractice ? (
              <div className="text-right mr-1 min-w-[96px]">
                <div
                  className="font-num text-xl sm:text-2xl font-black text-sky-300 tabular-nums leading-none"
                  style={{ textShadow: '0 2px 6px rgba(0,0,0,0.85)' }}
                >
                  {hud.practiceCorrect}/{hud.practiceAnswered}
                </div>
                <div
                  className="text-[10px] font-bold text-slate-200 leading-tight mt-0.5 whitespace-nowrap"
                  style={{ textShadow: '0 1px 4px #000' }}
                >
                  練習モード · 時間無制限
                </div>
              </div>
            ) : (
              <div className="text-right mr-1 min-w-[96px]">
                <div
                  className={`font-num text-2xl sm:text-3xl font-black tabular-nums leading-none ${
                    urgentTime
                      ? 'text-rose-400'
                      : hud.timeScale < 0.99
                        ? 'text-sky-300'
                        : 'text-white'
                  }`}
                  style={{ textShadow: '0 2px 6px rgba(0,0,0,0.85)' }}
                >
                  {hud.timeLeft.toFixed(2)}
                </div>
                <div
                  className={`text-[10px] font-bold leading-tight mt-0.5 tabular-nums ${
                    hud.timeScale < 0.99 ? 'text-sky-300' : 'text-slate-300'
                  }`}
                  style={{ textShadow: '0 1px 4px #000' }}
                >
                  {hud.timeScale < 0.99
                    ? `SLOW ×${hud.timeScale.toFixed(1)}`
                    : hud.movingHoops
                      ? 'ゴール移動中'
                      : '残り秒'}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              aria-label={hud.muted ? '音声をオンにする' : '音声をミュートにする'}
              className="w-10 h-10 rounded-lg bg-[#08131f]/88 border border-white/15 text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.setPaused(hud.phase === 'playing')}
              aria-label="一時停止"
              className="w-10 h-10 rounded-lg bg-[#08131f]/88 border border-white/15 text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* Subtle audio button on title screen top-right */}
      {hud?.phase === 'title' && !catEditorOpen && (
        <button
          type="button"
          onClick={() => engineRef.current?.toggleMute()}
          aria-label={hud.muted ? '音声をオンにする' : '音声をミュートにする'}
          className="fixed right-4 z-40 w-10 h-10 rounded-lg bg-[#08131f]/88 border border-white/15 text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          style={{ top: 'calc(12px + env(safe-area-inset-top, 0px))' }}
        >
          {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      )}

      {/* Bottom controls during gameplay (hidden while inside Practice 4-panel quiz room) */}
      {isPlaying && hud && !inPracticeQuiz && (
        <>
          {/* Compact unobtrusive keyboard hint strip */}
          <div
            className="hidden sm:block fixed left-5 z-10 pointer-events-none text-xs font-bold text-slate-200/80 transition-opacity duration-500"
            style={{
              bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
              opacity: hud.hasMoved ? 0.35 : 0.9,
              textShadow: '0 1px 4px #000',
            }}
          >
            WASD / 矢印 移動 · Shift / 2回押し ダッシュ · Space 拾う / ダンク · P 一時停止
          </div>

          {/* Stamina + Action buttons */}
          <div
            className="fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 pointer-events-none"
            style={{ bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="w-28 h-2 rounded-full bg-black/60 border border-white/40 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-amber-300"
                style={{ width: `${Math.round(hud.stamina * 100)}%` }}
              />
            </div>

            <button
              type="button"
              disabled={!hud.canAct}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerAction();
              }}
              className={`pointer-events-auto w-24 h-24 sm:w-[104px] sm:h-[104px] rounded-full border-4 border-white font-black text-xl sm:text-2xl shadow-[0_6px_0_rgba(0,0,0,0.55)] transition-transform active:scale-95 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                hud.canAct
                  ? hud.held
                    ? 'btn-ready bg-rose-500 text-white shadow-[0_0_24px_rgba(251,191,36,0.75)]'
                    : 'btn-ready bg-amber-400 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.65)]'
                  : 'bg-slate-800/80 text-slate-300'
              }`}
            >
              {hud.actLabel}
            </button>
          </div>

          {/* Touch-friendly Dash button */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.setDashButton(true);
            }}
            onPointerUp={() => engineRef.current?.setDashButton(false)}
            onPointerCancel={() => engineRef.current?.setDashButton(false)}
            onPointerLeave={() => engineRef.current?.setDashButton(false)}
            className={`fixed right-5 z-20 w-[72px] h-[72px] rounded-full border-2 border-white/90 font-bold text-xs flex flex-col items-center justify-center gap-0.5 shadow-[0_4px_0_rgba(0,0,0,0.55)] active:scale-95 cursor-pointer ${
              hud.dashing ? 'bg-sky-400 text-slate-950' : 'bg-[#0c2740]/92 text-white'
            }`}
            style={{ bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))' }}
          >
            <Zap className="w-5 h-5" aria-hidden="true" />
            ダッシュ
          </button>
        </>
      )}

      {/* 2-room Practice Mode 4-panel quiz overlay */}
      {isPlaying && hud?.mode === 'practice' && hud.practiceStage && hud.held && (
        <PracticeQuizOverlay
          stage={hud.practiceStage}
          itemName={hud.held.name}
          isGold={hud.held.gold}
          selected={hud.practiceSelected}
          result={hud.practiceResult}
          streak={hud.combo}
          answered={hud.practiceAnswered}
          correct={hud.practiceCorrect}
          onChoose={(cat) => engineRef.current?.submitPracticeChoice(cat)}
          onNext={() => engineRef.current?.nextPracticeRound()}
        />
      )}

      {/* Virtual touch joystick */}
      <div
        ref={stickRef}
        className="fixed z-20 w-[104px] h-[104px] rounded-full border-2 border-white/55 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        style={{ display: 'none' }}
      >
        <div
          ref={knobRef}
          className="absolute left-[32px] top-[32px] w-[40px] h-[40px] rounded-full bg-white/70"
        />
      </div>

      {/* Overlays */}
      {hud?.phase === 'title' && !catEditorOpen && (
        <TitleOverlay
          mode={hud.mode}
          bestScore={hud.bestScore}
          catName={getCatDisplayName(catConfig)}
          onSelectMode={(m) => engineRef.current?.setMode(m)}
          onStart={() => {
            engineRef.current?.setPreviewMode(false);
            setCatEditorOpen(false);
            engineRef.current?.startGame(hud.mode);
          }}
          onOpenDict={() => setDictOpen(true)}
          onOpenCatEditor={() => {
            setProgress(loadPlayerProgress());
            setCatEditorTab('preset');
            setCatEditorOpen(true);
            engineRef.current?.setPreviewMode(true);
          }}
        />
      )}

      {hud?.phase === 'title' && catEditorOpen && (
        <CatEditorModal
          config={catConfig}
          progress={progress}
          initialTab={catEditorTab}
          onChange={(next, persist = true) => {
            setCatConfig(next);
            engineRef.current?.setCatConfig(next, true, persist);
          }}
          onRotate={(delta) => engineRef.current?.rotatePreview(delta)}
          onCameraChange={(wide, hidden) => engineRef.current?.setPreviewCamera(wide, hidden)}
          onClose={(finalCfg) => {
            setCatConfig(finalCfg);
            engineRef.current?.setCatConfig(finalCfg, false, true);
            setCatEditorOpen(false);
            engineRef.current?.setPreviewMode(false);
          }}
        />
      )}

      {hud?.phase === 'paused' && (
        <PauseOverlay
          isPractice={hud.mode === 'practice'}
          onResume={() => engineRef.current?.setPaused(false)}
          onFinish={() => engineRef.current?.finishPractice()}
          onRestart={() => engineRef.current?.startGame(hud.mode)}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {hud?.phase === 'finished' && hud.summary && (
        <ResultOverlay
          summary={hud.summary}
          onReplay={() => engineRef.current?.startGame(hud.mode)}
          onTitle={() => engineRef.current?.returnToTitle()}
          onOpenDict={() => setDictOpen(true)}
          onOpenCostumes={() => {
            setProgress(loadPlayerProgress());
            setCatEditorTab('costume');
            engineRef.current?.returnToTitle();
            setCatEditorOpen(true);
            engineRef.current?.setPreviewMode(true);
          }}
        />
      )}

      {dictOpen && <ShibuyaDictModal onClose={() => setDictOpen(false)} />}

      {/* WebGL fallback notice if unavailable */}
      {hud?.webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#08111a] p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-rose-500/40 bg-[#141f2d] p-6">
            <div className="text-lg font-black text-rose-400 mb-2">表示エラー</div>
            <p className="text-sm text-slate-200">{hud.webglError}</p>
          </div>
        </div>
      )}
    </div>
  );
}
