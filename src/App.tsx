import {
  AlarmClock,
  Check,
  Coffee,
  LayoutGrid,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsPage } from './components/AnalyticsPage';
import { ClockDisplay } from './components/ClockDisplay';
import { EditPage } from './components/EditPage';
import { CLOCK_FONTS, FLIP_SKINS, getFlipSkinPalette } from './components/FlipClockDisplay';
import { SettingsPage } from './components/SettingsPage';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  ADAPTIVE_LADDER_MINUTES,
  AppView,
  ClockFontStyle,
  ClockFormat,
  FlipSkin,
  MIN_PRESENCE_INTERVAL_MINUTES,
  PRESENCE_RESPONSE_WINDOW_SECONDS,
  PhaseType,
  PomodoroSettings,
  STREAK_SHIELD_COST_XP,
  SessionRecord,
  ThemeMode,
  TimerMode,
  ULTRADIAN_CYCLE_SECONDS,
  UrgeBuckets,
  XP_INTERVAL_SECONDS,
  XP_PEAK_WINDOW_BONUS,
  XP_PER_INTERVAL,
  XP_ZERO_URGE_BONUS,
  XpState,
} from './types/pomodoro';
import { createBackgroundTicker } from './utils/backgroundTimer';
import { triggerHaptic } from './utils/haptics';
import {
  playCompletionChime,
  playMilestoneChime,
  playPresenceConfirmChime,
  playPresencePromptChime,
  playTickSound,
  resumeAudioContextIfNeeded,
  stopAmbientNoise,
  syncAmbientNoise,
} from './utils/sound';
import {
  clearActiveTimerSnapshot,
  computePeakFocusHour,
  getMonolithRank,
  isWithinPeakWindow,
  loadActiveTimerSnapshot,
  loadClockFormat,
  loadResumeCue,
  loadSessionAnchor,
  loadSessions,
  loadSettings,
  loadTheme,
  loadTimerMode,
  loadXpState,
  parseBackupJson,
  saveActiveTimerSnapshot,
  saveClockFormat,
  saveResumeCue,
  saveSessionAnchor,
  saveSessions,
  saveSettings,
  saveTheme,
  saveTimerMode,
  saveXpState,
  subscribeCrossTabSync,
} from './utils/storage';

const IGNITION_SECONDS = 5 * 60;
const GRACE_PAUSE_SECONDS = 10;

function getInitialView(): AppView {
  try {
    const view = new URLSearchParams(window.location.search).get('view');
    if (view === 'analytics') return 'analytics';
    if (view === 'settings') return 'settings';
    if (view === 'edit') return 'edit';
  } catch {
    // ignore
  }
  return 'dashboard';
}

function formatTitleTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getLocalDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatHoursMinutes(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  if (rounded < 60) return `${rounded}m`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatFinishDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  return secs > 0 && mins < 10 ? `${mins}m ${secs}s` : `${mins}m`;
}

interface FinishXpSummary {
  id: number;
  xpGained: number;
  durationSeconds: number;
  breakdown: string[];
  carriedMinutes: number;
}

function AnimatedXpCount({ target }: { target: number }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (target <= 0) {
      setDisplay(0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 480;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return <>{display}</>;
}

function GlobeClockIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.5 11.2A8.5 8.5 0 1 0 11.2 20.5" />
      <path d="M3.6 9.5h16.2" />
      <path d="M3.6 14.5h7.2" />
      <path d="M12 3.5a12.5 12.5 0 0 0 0 17" />
      <path d="M12 3.5a12.5 12.5 0 0 1 3.4 8.2" />
      <circle cx="17" cy="17" r="4.25" fill="currentColor" fillOpacity="0.16" />
      <path d="M17 15.1v2.1l1.4 0.9" />
    </svg>
  );
}

export default function App() {
  const initialSnapshotRef = useRef(loadActiveTimerSnapshot());
  const snap = initialSnapshotRef.current;

  const [view, setView] = useState<AppView>(() => getInitialView());
  const [currentDayKey, setCurrentDayKey] = useState<string>(() => getLocalDayKey());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [settings, setSettings] = useState<PomodoroSettings>(() => loadSettings());
  const [clockFormat, setClockFormat] = useState<ClockFormat>(() => loadClockFormat());
  const [timerMode, setTimerMode] = useState<TimerMode>(() => snap?.timerMode ?? loadTimerMode());
  const [sessions, setSessions] = useState<SessionRecord[]>(() => loadSessions());
  const [xpState, setXpState] = useState<XpState>(() => loadXpState(loadSessions()));

  const [phase, setPhase] = useState<PhaseType>(() => snap?.phase ?? 'focus');
  const [completedRounds, setCompletedRounds] = useState<number>(() => snap?.completedRounds ?? 0);
  const [consecutiveFocusBlocks, setConsecutiveFocusBlocks] = useState<number>(
    () => snap?.consecutiveFocusBlocks ?? 0,
  );
  const [recoveryPromptReason, setRecoveryPromptReason] = useState<
    'burnout' | 'ultradian' | null
  >(null);
  const [isRunning, setIsRunning] = useState<boolean>(() => snap?.isRunning ?? false);
  const [isIgnition, setIsIgnition] = useState<boolean>(() => snap?.isIgnition ?? false);
  const [customBreakSeconds, setCustomBreakSeconds] = useState<number | null>(
    () => snap?.customBreakSeconds ?? null,
  );
  const initialElapsedAtSave =
    snap?.isRunning && snap.runStartEpochMs !== null
      ? snap.baseElapsedSeconds + Math.max(0, (snap.savedAtEpochMs - snap.runStartEpochMs) / 1000)
      : (snap?.baseElapsedSeconds ?? 0);
  const initialElapsedFromSnap =
    snap?.isRunning && snap.runStartEpochMs !== null
      ? snap.baseElapsedSeconds + Math.max(0, (Date.now() - snap.runStartEpochMs) / 1000)
      : (snap?.baseElapsedSeconds ?? 0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() => initialElapsedFromSnap);
  const [ultradianSeconds, setUltradianSeconds] = useState<number>(
    () => snap?.baseUltradianSeconds ?? 0,
  );
  const [graceSecondsRemaining, setGraceSecondsRemaining] = useState<number | null>(null);
  const [resetNonce, setResetNonce] = useState<number>(0);
  const [isZenDimmed, setIsZenDimmed] = useState<boolean>(false);
  const [isAmbientPreviewing, setIsAmbientPreviewing] = useState<boolean>(false);

  const [distractions, setDistractions] = useState<number>(() => snap?.distractions ?? 0);
  const [sessionAnchor, setSessionAnchor] = useState<string>(() => loadSessionAnchor());
  const [resumeCue, setResumeCue] = useState<string>(() => loadResumeCue());
  const [nextStepDraft, setNextStepDraft] = useState<string>('');
  const [holdResetProgress, setHoldResetProgress] = useState<number>(0);
  const [holdResetHint, setHoldResetHint] = useState<boolean>(false);
  const [showQuickAddTime, setShowQuickAddTime] = useState<boolean>(false);
  const [dashboardDrawer, setDashboardDrawer] = useState<'timer' | 'skin' | null>(null);
  const [quickAddMinutes, setQuickAddMinutes] = useState<number>(30);
  const [quickAddDate, setQuickAddDate] = useState<string>(() => getLocalDayKey());
  const [quickAddAnchor, setQuickAddAnchor] = useState<string>('');
  const [quickAddToast, setQuickAddToast] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const [finishXpSummary, setFinishXpSummary] = useState<FinishXpSummary | null>(null);
  const finishSummaryTimeoutRef = useRef<number | null>(null);
  const holdResetRafRef = useRef<number>(0);
  const holdResetStartRef = useRef<number>(0);
  const [pendingPresenceCheck, setPendingPresenceCheck] = useState<{
    checkpoint: number;
    secondsLeft: number;
    pausedForAfk: boolean;
    deferredCompletion: boolean;
  } | null>(null);
  const [presenceConfirmedCount, setPresenceConfirmedCount] = useState<number>(
    () => snap?.presenceConfirmed ?? 0,
  );

  const lastTimestampRef = useRef<number | null>(
    snap?.isRunning ? Date.now() : null,
  );
  const baseElapsedRef = useRef<number>(snap?.baseElapsedSeconds ?? 0);
  const runStartEpochRef = useRef<number | null>(
    snap?.isRunning ? (snap.runStartEpochMs ?? Date.now()) : null,
  );
  const lastCreditedElapsedRef = useRef<number>(initialElapsedAtSave);
  const elapsedRef = useRef<number>(initialElapsedFromSnap);
  const ultradianRef = useRef<number>(snap?.baseUltradianSeconds ?? 0);
  const ultradianPromptShownRef = useRef<boolean>(false);
  const lastSecondRef = useRef<number>(Math.floor(initialElapsedAtSave));
  const lastBeatRef = useRef<number>(Math.floor(initialElapsedAtSave * 5));
  const ignitionBonusSecondsRef = useRef<number>(snap?.ignitionBonusSeconds ?? 0);
  const sessionXpRef = useRef<number>(snap?.sessionXp ?? 0);
  const urgeBucketsRef = useRef<UrgeBuckets>(snap?.urgeBuckets ?? { early: 0, mid: 0, late: 0 });
  const lastPromptedCheckpointRef = useRef<number>(snap?.lastPromptedCheckpoint ?? 0);
  const presenceConfirmedRef = useRef<number>(snap?.presenceConfirmed ?? 0);
  const presenceMissedRef = useRef<number>(snap?.presenceMissed ?? 0);
  const xpCarryRef = useRef<number>(xpState.carryFocusSeconds);
  const totalXpRef = useRef<number>(xpState.totalXp);
  const shieldedDaysRef = useRef<string[]>(xpState.shieldedDayKeys ?? []);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    totalXpRef.current = xpState.totalXp;
    xpCarryRef.current = xpState.carryFocusSeconds;
    shieldedDaysRef.current = xpState.shieldedDayKeys ?? [];
  }, [xpState]);

  const persistActiveTimer = useCallback(
    (overrides?: {
      isRunning?: boolean;
      phase?: PhaseType;
      timerMode?: TimerMode;
      isIgnition?: boolean;
      completedRounds?: number;
      consecutiveFocusBlocks?: number;
      customBreakSeconds?: number | null;
      baseElapsedSeconds?: number;
      runStartEpochMs?: number | null;
      distractions?: number;
    }) => {
      const nextRunning = overrides?.isRunning ?? isRunning;
      const nextBaseElapsed = overrides?.baseElapsedSeconds ?? baseElapsedRef.current;
      const nextPhase = overrides?.phase ?? phase;
      const nextIgnition = overrides?.isIgnition ?? isIgnition;
      const nextRounds = overrides?.completedRounds ?? completedRounds;
      if (
        !nextRunning &&
        nextBaseElapsed < 1 &&
        nextPhase === 'focus' &&
        !nextIgnition &&
        nextRounds === 0
      ) {
        clearActiveTimerSnapshot();
        return;
      }
      saveActiveTimerSnapshot({
        isRunning: nextRunning,
        phase: nextPhase,
        timerMode: overrides?.timerMode ?? timerMode,
        isIgnition: nextIgnition,
        completedRounds: nextRounds,
        consecutiveFocusBlocks: overrides?.consecutiveFocusBlocks ?? consecutiveFocusBlocks,
        customBreakSeconds:
          overrides?.customBreakSeconds !== undefined
            ? overrides.customBreakSeconds
            : customBreakSeconds,
        baseElapsedSeconds: nextBaseElapsed,
        runStartEpochMs:
          overrides?.runStartEpochMs !== undefined
            ? overrides.runStartEpochMs
            : runStartEpochRef.current,
        baseUltradianSeconds: ultradianRef.current,
        ignitionBonusSeconds: ignitionBonusSecondsRef.current,
        distractions: overrides?.distractions ?? distractions,
        urgeBuckets: urgeBucketsRef.current,
        sessionXp: sessionXpRef.current,
        lastPromptedCheckpoint: lastPromptedCheckpointRef.current,
        presenceConfirmed: presenceConfirmedRef.current,
        presenceMissed: presenceMissedRef.current,
        savedAtEpochMs: Date.now(),
      });
    },
    [
      completedRounds,
      consecutiveFocusBlocks,
      customBreakSeconds,
      distractions,
      isIgnition,
      isRunning,
      phase,
      timerMode,
    ],
  );

  // Sync Tailwind dark / E-Ink paper classes & Android theme-color meta tag
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'eink');
    if (theme === 'dark') {
      root.classList.add('dark');
    } else if (theme === 'eink') {
      root.classList.add('eink');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        theme === 'dark' ? '#000000' : theme === 'eink' ? '#f2efe6' : '#ffffff',
      );
    }
  }, [theme]);

  // Real-time cross-tab synchronization
  useEffect(() => {
    return subscribeCrossTabSync(() => {
      const nextSessions = loadSessions();
      setTheme(loadTheme());
      setSettings(loadSettings());
      setClockFormat(loadClockFormat());
      setSessions(nextSessions);
      setXpState(loadXpState(nextSessions));
      setSessionAnchor(loadSessionAnchor());
      setResumeCue(loadResumeCue());
    });
  }, []);


  // Roll over automatically each new calendar day (fresh daily measurement)
  useEffect(() => {
    const syncDay = () => {
      const nextKey = getLocalDayKey();
      setCurrentDayKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    const intervalId = window.setInterval(syncDay, 30000);
    const handleFocus = () => syncDay();
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, []);

  const peakHour = useMemo(() => computePeakFocusHour(sessions), [sessions]);
  const isPeakWindow = useMemo(() => isWithinPeakWindow(peakHour), [peakHour]);
  const monolithRank = useMemo(() => getMonolithRank(xpState.totalXp), [xpState.totalXp]);
  const todaySavedMinutes = useMemo(() => {
    return sessions.reduce((sum, s) => {
      if (s.type !== 'focus') return sum;
      return getLocalDayKey(new Date(s.completedAt)) === currentDayKey
        ? sum + s.durationSeconds / 60
        : sum;
    }, 0);
  }, [currentDayKey, sessions]);
  const todayLiveMinutes =
    todaySavedMinutes + (phase === 'focus' ? elapsedSeconds / 60 : 0);

  const awardBonusXp = useCallback((amount: number) => {
    const nextTotal = totalXpRef.current + amount;
    totalXpRef.current = nextTotal;
    sessionXpRef.current += amount;
    const updatedXp: XpState = {
      totalXp: nextTotal,
      carryFocusSeconds: xpCarryRef.current,
      shieldedDayKeys: shieldedDaysRef.current,
    };
    setXpState(updatedXp);
    saveXpState(updatedXp);
  }, []);

  const showFinishXpSummary = useCallback(
    (durationSec: number, bonusXp: number, bonusLabels: string[]) => {
      if (finishSummaryTimeoutRef.current !== null) {
        window.clearTimeout(finishSummaryTimeoutRef.current);
      }
      const totalXpGained = sessionXpRef.current;
      const focusIntervalXp = Math.max(0, totalXpGained - bonusXp);
      const breakdown: string[] = [];
      if (focusIntervalXp > 0) {
        breakdown.push(`+${focusIntervalXp} Focus`);
      }
      breakdown.push(...bonusLabels);

      setNextStepDraft('');
      setFinishXpSummary({
        id: Date.now(),
        xpGained: totalXpGained,
        durationSeconds: Math.round(durationSec),
        breakdown,
        carriedMinutes: Math.floor(xpCarryRef.current / 60),
      });

      finishSummaryTimeoutRef.current = window.setTimeout(() => {
        setFinishXpSummary(null);
        finishSummaryTimeoutRef.current = null;
      }, 9000);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (finishSummaryTimeoutRef.current !== null) {
        window.clearTimeout(finishSummaryTimeoutRef.current);
      }
    };
  }, []);

  // 10-Second Grace Pause Buffer countdown when paused mid-focus
  useEffect(() => {
    if (isRunning || graceSecondsRemaining === null) return;
    if (graceSecondsRemaining <= 0) {
      setGraceSecondsRemaining(null);
      return;
    }
    const id = window.setInterval(() => {
      setGraceSecondsRemaining((prev) => (prev !== null && prev > 1 ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [graceSecondsRemaining, isRunning]);

  // Presence Check-In 120s grace countdown -> auto-pauses timer if user is AFK
  useEffect(() => {
    if (!pendingPresenceCheck || pendingPresenceCheck.pausedForAfk) return;
    const id = window.setInterval(() => {
      setPendingPresenceCheck((prev) => {
        if (!prev || prev.pausedForAfk) return prev;
        if (prev.secondsLeft <= 1) {
          presenceMissedRef.current += 1;
          setIsRunning(false);
          return { ...prev, secondsLeft: 0, pausedForAfk: true };
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pendingPresenceCheck]);

  const triggerPresenceAlert = useCallback(
    (_checkpoint: number) => {
      triggerHaptic('medium', settings.hapticsEnabled);
      if (settings.soundEnabled) {
        playPresencePromptChime(settings.soundVolume);
      }
    },
    [settings.hapticsEnabled, settings.soundEnabled, settings.soundVolume],
  );

  const handleToggleRun = useCallback(() => {
    if (pendingPresenceCheck?.pausedForAfk || pendingPresenceCheck?.deferredCompletion) {
      return;
    }
    triggerHaptic('light', settings.hapticsEnabled);
    resumeAudioContextIfNeeded();
    const nextRunning = !isRunning;
    if (nextRunning) {
      const now = Date.now();
      baseElapsedRef.current = elapsedRef.current;
      runStartEpochRef.current = now;
      lastTimestampRef.current = now;
      setFinishXpSummary(null);
      setGraceSecondsRemaining(null);
      setIsRunning(true);
      const snapshotBase = baseElapsedRef.current;
      queueMicrotask(() => {
        persistActiveTimer({
          isRunning: true,
          baseElapsedSeconds: snapshotBase,
          runStartEpochMs: now,
        });
      });
    } else {
      const now = Date.now();
      const exactElapsed =
        runStartEpochRef.current !== null
          ? baseElapsedRef.current + Math.max(0, (now - runStartEpochRef.current) / 1000)
          : elapsedRef.current;
      baseElapsedRef.current = exactElapsed;
      runStartEpochRef.current = null;
      lastCreditedElapsedRef.current = exactElapsed;
      elapsedRef.current = exactElapsed;
      setElapsedSeconds(exactElapsed);
      if (settings.gracePauseEnabled && phase === 'focus' && exactElapsed > 0) {
        setGraceSecondsRemaining(GRACE_PAUSE_SECONDS);
      }
      setIsRunning(false);
      queueMicrotask(() => {
        persistActiveTimer({
          isRunning: false,
          baseElapsedSeconds: exactElapsed,
          runStartEpochMs: null,
        });
      });
    }
  }, [
    isRunning,
    pendingPresenceCheck?.deferredCompletion,
    pendingPresenceCheck?.pausedForAfk,
    persistActiveTimer,
    phase,
    settings.gracePauseEnabled,
    settings.hapticsEnabled,
  ]);

  // Wake Lock API while timer is running
  useEffect(() => {
    if (!isRunning || !settings.wakeLockEnabled) {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock) {
      void nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (cancelled) {
            void sentinel.release().catch(() => {});
          } else {
            wakeLockRef.current = sentinel;
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [isRunning, settings.wakeLockEnabled]);

  useEffect(() => {
    if (view !== 'settings' && isAmbientPreviewing) {
      setIsAmbientPreviewing(false);
    }
  }, [isAmbientPreviewing, view]);

  // Generative dual-layer ambient soundscape lifecycle
  useEffect(() => {
    const shouldPlay = isRunning || (view === 'settings' && isAmbientPreviewing);
    syncAmbientNoise(
      settings.ambientNoise,
      shouldPlay,
      settings.ambientVolume,
      settings.ambientLayer2,
    );
  }, [
    isAmbientPreviewing,
    isRunning,
    settings.ambientLayer2,
    settings.ambientNoise,
    settings.ambientVolume,
    view,
  ]);

  useEffect(() => {
    return () => {
      stopAmbientNoise();
      if (holdResetRafRef.current) {
        cancelAnimationFrame(holdResetRafRef.current);
      }
    };
  }, []);

  // Zen Auto-Fade & OLED Focus Curtain while running
  useEffect(() => {
    const shouldAutoDim =
      view === 'dashboard' &&
      isRunning &&
      (settings.zenFadeEnabled || settings.oledFocusModeEnabled);
    if (!shouldAutoDim) {
      setIsZenDimmed(false);
      return;
    }

    const delayMs = settings.oledFocusModeEnabled ? 2800 : 4500;
    let timerId = window.setTimeout(() => setIsZenDimmed(true), delayMs);
    const wakeChrome = () => {
      setIsZenDimmed(false);
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setIsZenDimmed(true), delayMs);
    };

    window.addEventListener('pointermove', wakeChrome, { passive: true });
    window.addEventListener('pointerdown', wakeChrome, { passive: true });

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('pointermove', wakeChrome);
      window.removeEventListener('pointerdown', wakeChrome);
    };
  }, [isRunning, settings.oledFocusModeEnabled, settings.zenFadeEnabled, view]);

  const getPhaseTotalSeconds = useCallback(
    (targetPhase: PhaseType): number => {
      if (isIgnition && targetPhase === 'focus') return IGNITION_SECONDS;
      if (targetPhase === 'focus') {
        if (settings.adaptiveLadderEnabled && timerMode === 'countdown') {
          const ladderMin =
            ADAPTIVE_LADDER_MINUTES[completedRounds % ADAPTIVE_LADDER_MINUTES.length];
          return ladderMin * 60;
        }
        return settings.focusMinutes * 60;
      }
      if (customBreakSeconds !== null) return customBreakSeconds;
      if (targetPhase === 'shortBreak') return settings.shortBreakMinutes * 60;
      return settings.longBreakMinutes * 60;
    },
    [
      completedRounds,
      customBreakSeconds,
      isIgnition,
      settings.adaptiveLadderEnabled,
      settings.focusMinutes,
      settings.longBreakMinutes,
      settings.shortBreakMinutes,
      timerMode,
    ],
  );

  const appendSession = useCallback(
    (type: 'focus' | 'break', modeUsed: TimerMode, durationSec: number): string | null => {
      const cleanSec = Math.round(durationSec);
      if (cleanSec < 5) return null;
      const newId = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const totalChecks = presenceConfirmedRef.current + presenceMissedRef.current;
      const cleanAnchor = sessionAnchor.trim();
      const newRecord: SessionRecord = {
        id: newId,
        type,
        mode: modeUsed,
        durationSeconds: cleanSec,
        completedAt: new Date().toISOString(),
        ...(cleanAnchor ? { anchor: cleanAnchor } : {}),
        ...(type === 'focus'
          ? {
              distractions,
              urgeBuckets: { ...urgeBucketsRef.current },
              xpEarned: sessionXpRef.current,
              ...(totalChecks > 0
                ? {
                    presenceChecks: {
                      confirmed: presenceConfirmedRef.current,
                      missed: presenceMissedRef.current,
                    },
                  }
                : {}),
            }
          : {}),
      };
      setSessions((prev) => {
        const next = [newRecord, ...prev];
        saveSessions(next);
        return next;
      });
      return newId;
    },
    [distractions, sessionAnchor],
  );

  const evaluateCompletionXpBonuses = useCallback(
    (durationSec: number): { bonusXp: number; labels: string[] } => {
      let bonusXp = 0;
      const labels: string[] = [];
      if (durationSec >= 25 * 60 && distractions === 0) {
        awardBonusXp(XP_ZERO_URGE_BONUS);
        bonusXp += XP_ZERO_URGE_BONUS;
        labels.push(`+${XP_ZERO_URGE_BONUS} Zero-Urge`);
      }
      if (durationSec >= 15 * 60 && isPeakWindow) {
        awardBonusXp(XP_PEAK_WINDOW_BONUS);
        bonusXp += XP_PEAK_WINDOW_BONUS;
        labels.push(`+${XP_PEAK_WINDOW_BONUS} Peak Window`);
      }
      return { bonusXp, labels };
    },
    [awardBonusXp, distractions, isPeakWindow],
  );

  const handleMilestoneQuarter = useCallback(
    (quarterIndex: number) => {
      if (phase === 'focus' && settings.soundEnabled && settings.chimeSequencerEnabled) {
        playMilestoneChime(quarterIndex, settings.soundVolume);
      }
    },
    [phase, settings.chimeSequencerEnabled, settings.soundEnabled, settings.soundVolume],
  );

  const handleCountdownComplete = useCallback(() => {
    const pitchStep = settings.chimeSequencerEnabled
      ? completedRounds % settings.longBreakInterval
      : 0;

    // Seamless Zeigarnik roll-over from 5-min Ignition into full Focus block
    if (isIgnition && phase === 'focus') {
      const now = Date.now();
      ignitionBonusSecondsRef.current += IGNITION_SECONDS;
      setIsIgnition(false);
      baseElapsedRef.current = 0;
      runStartEpochRef.current = now;
      lastCreditedElapsedRef.current = 0;
      elapsedRef.current = 0;
      lastSecondRef.current = 0;
      lastBeatRef.current = 0;
      setElapsedSeconds(0);
      setGraceSecondsRemaining(null);
      lastTimestampRef.current = now;
      persistActiveTimer({
        isRunning: true,
        isIgnition: false,
        baseElapsedSeconds: 0,
        runStartEpochMs: now,
      });
      if (settings.soundEnabled) {
        playCompletionChime('focus', settings.soundProfile, settings.soundVolume, pitchStep);
      }
      return;
    }

    if (settings.soundEnabled) {
      playCompletionChime(
        phase === 'focus' ? 'focus' : 'break',
        settings.soundProfile,
        settings.soundVolume,
        pitchStep,
      );
    }
    triggerHaptic('complete', settings.hapticsEnabled);

    const totalSec =
      getPhaseTotalSeconds(phase) + (phase === 'focus' ? ignitionBonusSecondsRef.current : 0);

    if (phase === 'focus') {
      const { bonusXp, labels } = evaluateCompletionXpBonuses(totalSec);
      showFinishXpSummary(totalSec, bonusXp, labels);
    }

    appendSession(phase === 'focus' ? 'focus' : 'break', 'countdown', totalSec);

    baseElapsedRef.current = 0;
    lastCreditedElapsedRef.current = 0;
    elapsedRef.current = 0;
    lastSecondRef.current = 0;
    lastBeatRef.current = 0;
    ignitionBonusSecondsRef.current = 0;
    sessionXpRef.current = 0;
    urgeBucketsRef.current = { early: 0, mid: 0, late: 0 };
    lastPromptedCheckpointRef.current = 0;
    presenceConfirmedRef.current = 0;
    presenceMissedRef.current = 0;
    setPresenceConfirmedCount(0);
    setPendingPresenceCheck(null);
    setElapsedSeconds(0);
    setGraceSecondsRemaining(null);
    setCustomBreakSeconds(null);

    if (phase === 'focus') {
      setDistractions(0);
      const nextRounds = completedRounds + 1;
      setCompletedRounds(nextRounds);

      const nextConsecutive = consecutiveFocusBlocks + 1;
      setConsecutiveFocusBlocks(nextConsecutive);
      if (settings.antiBurnoutEnabled && nextConsecutive >= 3) {
        setRecoveryPromptReason('burnout');
      } else if (
        settings.ultradianTrackerEnabled &&
        ultradianRef.current >= ULTRADIAN_CYCLE_SECONDS &&
        !ultradianPromptShownRef.current
      ) {
        ultradianPromptShownRef.current = true;
        setRecoveryPromptReason('ultradian');
      }

      const nextPhase: PhaseType =
        nextRounds % settings.longBreakInterval === 0 ? 'longBreak' : 'shortBreak';
      const autoStart = settings.autoStartBreaks;
      const now = autoStart ? Date.now() : null;
      runStartEpochRef.current = now;
      lastTimestampRef.current = now;
      setPhase(nextPhase);
      setIsRunning(autoStart);
      persistActiveTimer({
        isRunning: autoStart,
        phase: nextPhase,
        isIgnition: false,
        completedRounds: nextRounds,
        consecutiveFocusBlocks: nextConsecutive,
        customBreakSeconds: null,
        baseElapsedSeconds: 0,
        runStartEpochMs: now,
        distractions: 0,
      });
    } else {
      setConsecutiveFocusBlocks(0);
      setRecoveryPromptReason(null);
      ultradianRef.current = 0;
      ultradianPromptShownRef.current = false;
      setUltradianSeconds(0);
      const autoStart = settings.autoStartFocus;
      const now = autoStart ? Date.now() : null;
      runStartEpochRef.current = now;
      lastTimestampRef.current = now;
      setPhase('focus');
      setIsRunning(autoStart);
      persistActiveTimer({
        isRunning: autoStart,
        phase: 'focus',
        isIgnition: false,
        consecutiveFocusBlocks: 0,
        customBreakSeconds: null,
        baseElapsedSeconds: 0,
        runStartEpochMs: now,
      });
    }
  }, [
    appendSession,
    completedRounds,
    consecutiveFocusBlocks,
    evaluateCompletionXpBonuses,
    getPhaseTotalSeconds,
    isIgnition,
    persistActiveTimer,
    phase,
    settings.antiBurnoutEnabled,
    settings.autoStartBreaks,
    settings.autoStartFocus,
    settings.chimeSequencerEnabled,
    settings.hapticsEnabled,
    settings.longBreakInterval,
    settings.soundEnabled,
    settings.soundProfile,
    settings.soundVolume,
    settings.ultradianTrackerEnabled,
    showFinishXpSummary,
  ]);

  const handleConfirmPresence = useCallback(() => {
    if (!pendingPresenceCheck) return;
    triggerHaptic('confirm', settings.hapticsEnabled);
    presenceConfirmedRef.current += 1;
    setPresenceConfirmedCount(presenceConfirmedRef.current);
    const shouldComplete = pendingPresenceCheck.deferredCompletion;
    const wasPausedForAfk = pendingPresenceCheck.pausedForAfk;
    setPendingPresenceCheck(null);
    if (settings.soundEnabled) {
      playPresenceConfirmChime(settings.soundVolume);
    }
    if (shouldComplete) {
      handleCountdownComplete();
    } else if (wasPausedForAfk) {
      const now = Date.now();
      baseElapsedRef.current = elapsedRef.current;
      runStartEpochRef.current = now;
      lastTimestampRef.current = now;
      setIsRunning(true);
      persistActiveTimer({
        isRunning: true,
        baseElapsedSeconds: baseElapsedRef.current,
        runStartEpochMs: now,
      });
    }
  }, [
    handleCountdownComplete,
    pendingPresenceCheck,
    persistActiveTimer,
    settings.hapticsEnabled,
    settings.soundEnabled,
    settings.soundVolume,
  ]);

  // Media Session controls keep OS playback/background status synced while timer runs
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.playbackState = isRunning ? 'playing' : 'paused';
      if (typeof MediaMetadata !== 'undefined') {
        const label = isIgnition
          ? '5-Min Ignition'
          : phase === 'focus'
            ? sessionAnchor.trim() || 'Deep Focus'
            : phase === 'shortBreak'
              ? 'Short Break'
              : 'Long Break';
        ms.metadata = new MediaMetadata({
          title: label,
          artist: 'Monolith Pomodoro',
          album: timerMode === 'countdown' ? 'Countdown' : 'Count Up',
        });
      }
      ms.setActionHandler('play', () => {
        if (!isRunning) handleToggleRun();
      });
      ms.setActionHandler('pause', () => {
        if (isRunning) handleToggleRun();
      });
    } catch {
      // ignore unsupported platforms
    }
  }, [handleToggleRun, isIgnition, isRunning, phase, sessionAnchor, timerMode]);

  // High-precision wall-clock timer loop + Web Worker background heartbeat + visibility catch-up
  useEffect(() => {
    if (!isRunning) {
      lastTimestampRef.current = null;
      return;
    }

    const startNow = Date.now();
    if (runStartEpochRef.current === null) {
      baseElapsedRef.current = elapsedRef.current;
      runStartEpochRef.current = startNow;
    }
    if (lastTimestampRef.current === null) {
      lastTimestampRef.current = startNow;
    }
    let rafId = 0;

    const advanceTime = () => {
      const now = Date.now();
      const nextElapsed =
        baseElapsedRef.current + Math.max(0, (now - (runStartEpochRef.current ?? now)) / 1000);
      const rawDt = Math.max(0, (now - (lastTimestampRef.current ?? now)) / 1000);
      lastTimestampRef.current = now;

      const isFinitePhase = timerMode === 'countdown' || phase !== 'focus';
      const total = isFinitePhase ? getPhaseTotalSeconds(phase) : Infinity;
      const targetCredited = isFinitePhase ? Math.min(total, nextElapsed) : nextElapsed;
      const effectiveDt = Math.max(0, targetCredited - lastCreditedElapsedRef.current);
      lastCreditedElapsedRef.current = targetCredited;

      // Accumulate deep concentration XP & Ultradian 90-minute cycle when focusing
      if (phase === 'focus' && effectiveDt > 0) {
        ultradianRef.current += effectiveDt;
        if (
          settings.ultradianTrackerEnabled &&
          ultradianRef.current >= ULTRADIAN_CYCLE_SECONDS &&
          !ultradianPromptShownRef.current
        ) {
          ultradianPromptShownRef.current = true;
          setRecoveryPromptReason('ultradian');
        }

        let nextCarry = xpCarryRef.current + effectiveDt;
        if (nextCarry >= XP_INTERVAL_SECONDS) {
          const earnedCount = Math.floor(nextCarry / XP_INTERVAL_SECONDS);
          const xpDelta = earnedCount * XP_PER_INTERVAL;
          nextCarry = nextCarry % XP_INTERVAL_SECONDS;
          const nextTotal = totalXpRef.current + xpDelta;
          totalXpRef.current = nextTotal;
          xpCarryRef.current = nextCarry;
          sessionXpRef.current += xpDelta;
          const updatedXp: XpState = {
            totalXp: nextTotal,
            carryFocusSeconds: nextCarry,
            shieldedDayKeys: shieldedDaysRef.current,
          };
          setXpState(updatedXp);
          saveXpState(updatedXp);
        } else {
          xpCarryRef.current = nextCarry;
        }
      }

      const presenceIntervalSec =
        Math.max(MIN_PRESENCE_INTERVAL_MINUTES, settings.presenceIntervalMinutes) * 60;

      if (isFinitePhase && nextElapsed >= total) {
        if (phase === 'focus' && !isIgnition && settings.presenceCheckEnabled) {
          const totalFocusForCheck = total + ignitionBonusSecondsRef.current;
          const reachedCheckpoint = Math.floor(totalFocusForCheck / presenceIntervalSec);
          if (reachedCheckpoint >= 1 && reachedCheckpoint > lastPromptedCheckpointRef.current) {
            lastPromptedCheckpointRef.current = reachedCheckpoint;
            baseElapsedRef.current = total;
            runStartEpochRef.current = null;
            elapsedRef.current = total;
            setElapsedSeconds(total);
            setIsRunning(false);
            persistActiveTimer({
              isRunning: false,
              baseElapsedSeconds: total,
              runStartEpochMs: null,
            });
            setPendingPresenceCheck({
              checkpoint: reachedCheckpoint,
              secondsLeft: PRESENCE_RESPONSE_WINDOW_SECONDS,
              pausedForAfk: false,
              deferredCompletion: true,
            });
            triggerPresenceAlert(reachedCheckpoint);
            return false;
          }
        }
        handleCountdownComplete();
        return false;
      }

      if (phase === 'focus' && !isIgnition && settings.presenceCheckEnabled) {
        const totalFocusForCheck = nextElapsed + ignitionBonusSecondsRef.current;
        const checkpoint = Math.floor(totalFocusForCheck / presenceIntervalSec);
        if (checkpoint >= 1 && checkpoint > lastPromptedCheckpointRef.current) {
          lastPromptedCheckpointRef.current = checkpoint;
          setPendingPresenceCheck({
            checkpoint,
            secondsLeft: PRESENCE_RESPONSE_WINDOW_SECONDS,
            pausedForAfk: false,
            deferredCompletion: false,
          });
          triggerPresenceAlert(checkpoint);
        }
      }

      const wholeSec = Math.floor(nextElapsed);
      let beatAdvanced = false;
      if (settings.sweepMode === 'highbeat') {
        const beat = Math.floor(nextElapsed * 5);
        if (beat > lastBeatRef.current) {
          lastBeatRef.current = beat;
          beatAdvanced = true;
          if (settings.tickSoundEnabled && rawDt < 1.2) {
            playTickSound(settings.soundVolume, beat % 5 === 0);
          }
        }
      }

      const secondChanged = wholeSec > lastSecondRef.current;
      if (secondChanged) {
        lastSecondRef.current = wholeSec;
        if (phase === 'focus') {
          setUltradianSeconds(ultradianRef.current);
        }
        if (settings.tickSoundEnabled && settings.sweepMode !== 'highbeat' && rawDt < 1.5) {
          playTickSound(settings.soundVolume, true);
        }
        if (phase === 'focus' && wholeSec % 15 === 0) {
          const updatedXp: XpState = {
            totalXp: totalXpRef.current,
            carryFocusSeconds: xpCarryRef.current,
            shieldedDayKeys: shieldedDaysRef.current,
          };
          setXpState(updatedXp);
          saveXpState(updatedXp);
        }
        if (wholeSec % 5 === 0) {
          persistActiveTimer();
        }
      }

      elapsedRef.current = nextElapsed;

      // Only re-render React at 60fps when a smooth sweeping circular dial is actually visible;
      // Flip Clock, Digital, Split-Flap, and 1Hz Tick only need 1Hz updates (zero-lag).
      const needsSmoothRafState =
        settings.sweepMode === 'smooth' &&
        clockFormat !== 'flipcard' &&
        clockFormat !== 'digital' &&
        clockFormat !== 'splitflap';

      if (needsSmoothRafState || secondChanged || (settings.sweepMode === 'highbeat' && beatAdvanced)) {
        setElapsedSeconds(nextElapsed);
      }
      return true;
    };

    const usesRafLoop =
      settings.sweepMode === 'smooth' &&
      clockFormat !== 'flipcard' &&
      clockFormat !== 'digital' &&
      clockFormat !== 'splitflap';

    const tickFrame = () => {
      const keepGoing = advanceTime();
      if (keepGoing && document.visibilityState === 'visible') {
        rafId = requestAnimationFrame(tickFrame);
      }
    };

    // Immediate catch-up on start / foreground restore
    const keepInitial = advanceTime();
    setElapsedSeconds(elapsedRef.current);
    if (keepInitial && usesRafLoop && document.visibilityState === 'visible') {
      rafId = requestAnimationFrame(tickFrame);
    }

    const tickerMs = settings.sweepMode === 'highbeat' ? 180 : 250;
    const stopWorkerTicker = createBackgroundTicker(() => {
      advanceTime();
    }, tickerMs);

    const handleResumeSync = () => {
      resumeAudioContextIfNeeded();
      const ok = advanceTime();
      setElapsedSeconds(elapsedRef.current);
      if (ok && usesRafLoop && document.visibilityState === 'visible') {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(tickFrame);
      }
    };

    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('focus', handleResumeSync);
    window.addEventListener('pageshow', handleResumeSync);

    return () => {
      cancelAnimationFrame(rafId);
      stopWorkerTicker();
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('focus', handleResumeSync);
      window.removeEventListener('pageshow', handleResumeSync);
    };
  }, [
    clockFormat,
    getPhaseTotalSeconds,
    handleCountdownComplete,
    isIgnition,
    isRunning,
    persistActiveTimer,
    phase,
    settings.presenceCheckEnabled,
    settings.presenceIntervalMinutes,
    settings.soundVolume,
    settings.sweepMode,
    settings.tickSoundEnabled,
    settings.ultradianTrackerEnabled,
    timerMode,
    triggerPresenceAlert,
  ]);

  const isCountingDown = timerMode === 'countdown' || phase !== 'focus';
  const phaseTotalSeconds = getPhaseTotalSeconds(phase);
  const displaySeconds = isCountingDown
    ? Math.max(0, Math.ceil(phaseTotalSeconds - elapsedSeconds))
    : Math.floor(elapsedSeconds);

  const rawFractional = isCountingDown
    ? Math.max(0, phaseTotalSeconds - elapsedSeconds)
    : elapsedSeconds;

  const fractionalSeconds =
    settings.sweepMode === 'smooth'
      ? rawFractional
      : settings.sweepMode === 'highbeat'
        ? Math.floor(rawFractional * 5) / 5
        : isCountingDown
          ? Math.ceil(rawFractional)
          : Math.floor(rawFractional);

  const progress = isCountingDown
    ? Math.min(1, elapsedSeconds / Math.max(1, phaseTotalSeconds))
    : Math.min(1, elapsedSeconds / Math.max(60, settings.countUpTargetMinutes * 60));

  const ultradianProgress = Math.min(1, ultradianSeconds / ULTRADIAN_CYCLE_SECONDS);

  const earnedBreakSeconds =
    timerMode === 'countup' && phase === 'focus'
      ? Math.floor(elapsedSeconds / Math.max(2, settings.flowtimeRatio))
      : 0;
  const earnedBreakMinutes = Math.round(earnedBreakSeconds / 60);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [view]);

  // Sync browser tab title
  useEffect(() => {
    if (view === 'analytics') {
      document.title = 'Analytics — Monolith Pomodoro';
      return;
    }
    if (view === 'settings') {
      document.title = 'Settings — Monolith Pomodoro';
      return;
    }
    if (view === 'edit') {
      document.title = 'Edit — Monolith Pomodoro';
      return;
    }
    if (isRunning) {
      const label = isIgnition
        ? 'Ignition'
        : phase === 'focus'
          ? 'Focus'
          : phase === 'shortBreak'
            ? 'Short Break'
            : 'Long Break';
      document.title = `${formatTitleTime(displaySeconds)} · ${label} — Monolith Pomodoro`;
    } else {
      document.title = 'Monolith Pomodoro';
    }
  }, [displaySeconds, isIgnition, isRunning, phase, view]);

  const handleReset = useCallback(() => {
    setIsRunning(false);
    setIsIgnition(false);
    setCustomBreakSeconds(null);
    setGraceSecondsRemaining(null);
    baseElapsedRef.current = 0;
    runStartEpochRef.current = null;
    lastCreditedElapsedRef.current = 0;
    elapsedRef.current = 0;
    lastSecondRef.current = 0;
    lastBeatRef.current = 0;
    ignitionBonusSecondsRef.current = 0;
    sessionXpRef.current = 0;
    urgeBucketsRef.current = { early: 0, mid: 0, late: 0 };
    lastPromptedCheckpointRef.current = 0;
    presenceConfirmedRef.current = 0;
    presenceMissedRef.current = 0;
    setPresenceConfirmedCount(0);
    setPendingPresenceCheck(null);
    setElapsedSeconds(0);
    setDistractions(0);
    lastTimestampRef.current = null;
    if (phase !== 'focus') {
      setPhase('focus');
      setConsecutiveFocusBlocks(0);
      ultradianRef.current = 0;
      ultradianPromptShownRef.current = false;
      setUltradianSeconds(0);
    }
    clearActiveTimerSnapshot();
    setResetNonce((n) => n + 1);
  }, [phase]);

  const handleSwitchMode = (nextMode: TimerMode) => {
    if (nextMode === timerMode) return;
    triggerHaptic('light', settings.hapticsEnabled);
    setIsRunning(false);
    setIsIgnition(false);
    setCustomBreakSeconds(null);
    setGraceSecondsRemaining(null);
    baseElapsedRef.current = 0;
    runStartEpochRef.current = null;
    lastCreditedElapsedRef.current = 0;
    elapsedRef.current = 0;
    lastSecondRef.current = 0;
    lastBeatRef.current = 0;
    ignitionBonusSecondsRef.current = 0;
    sessionXpRef.current = 0;
    urgeBucketsRef.current = { early: 0, mid: 0, late: 0 };
    lastPromptedCheckpointRef.current = 0;
    presenceConfirmedRef.current = 0;
    presenceMissedRef.current = 0;
    setPresenceConfirmedCount(0);
    setPendingPresenceCheck(null);
    setElapsedSeconds(0);
    setDistractions(0);
    lastTimestampRef.current = null;
    setPhase('focus');
    setTimerMode(nextMode);
    saveTimerMode(nextMode);
    clearActiveTimerSnapshot();
  };

  const handleStartIgnition = () => {
    const now = Date.now();
    setView('dashboard');
    setTimerMode('countdown');
    saveTimerMode('countdown');
    setPhase('focus');
    setIsIgnition(true);
    setCustomBreakSeconds(null);
    setGraceSecondsRemaining(null);
    baseElapsedRef.current = 0;
    runStartEpochRef.current = now;
    lastCreditedElapsedRef.current = 0;
    elapsedRef.current = 0;
    lastSecondRef.current = 0;
    lastBeatRef.current = 0;
    ignitionBonusSecondsRef.current = 0;
    sessionXpRef.current = 0;
    urgeBucketsRef.current = { early: 0, mid: 0, late: 0 };
    lastPromptedCheckpointRef.current = 0;
    presenceConfirmedRef.current = 0;
    presenceMissedRef.current = 0;
    setPresenceConfirmedCount(0);
    setPendingPresenceCheck(null);
    setElapsedSeconds(0);
    setDistractions(0);
    lastTimestampRef.current = now;
    setIsRunning(true);
    persistActiveTimer({
      isRunning: true,
      phase: 'focus',
      timerMode: 'countdown',
      isIgnition: true,
      customBreakSeconds: null,
      baseElapsedSeconds: 0,
      runStartEpochMs: now,
      distractions: 0,
    });
  };

  const handleSelectCountdownPhase = (targetPhase: PhaseType) => {
    setIsRunning(false);
    setIsIgnition(false);
    setCustomBreakSeconds(null);
    setGraceSecondsRemaining(null);
    baseElapsedRef.current = 0;
    runStartEpochRef.current = null;
    lastCreditedElapsedRef.current = 0;
    elapsedRef.current = 0;
    lastSecondRef.current = 0;
    lastBeatRef.current = 0;
    ignitionBonusSecondsRef.current = 0;
    sessionXpRef.current = 0;
    urgeBucketsRef.current = { early: 0, mid: 0, late: 0 };
    lastPromptedCheckpointRef.current = 0;
    presenceConfirmedRef.current = 0;
    presenceMissedRef.current = 0;
    setPresenceConfirmedCount(0);
    setPendingPresenceCheck(null);
    setElapsedSeconds(0);
    setDistractions(0);
    lastTimestampRef.current = null;
    setPhase(targetPhase);
    persistActiveTimer({
      isRunning: false,
      phase: targetPhase,
      isIgnition: false,
      customBreakSeconds: null,
      baseElapsedSeconds: 0,
      runStartEpochMs: null,
      distractions: 0,
    });
    setResetNonce((n) => n + 1);
  };

  const handleUpdatePhaseMinutes = (targetPhase: PhaseType, nextMinutes: number) => {
    const bounds =
      targetPhase === 'focus'
        ? { min: 1, max: 180 }
        : targetPhase === 'shortBreak'
          ? { min: 1, max: 60 }
          : { min: 1, max: 90 };
    const clean = Math.max(bounds.min, Math.min(bounds.max, Math.round(nextMinutes) || bounds.min));

    const updated: PomodoroSettings = {
      ...settings,
      ...(targetPhase === 'focus'
        ? { focusMinutes: clean, adaptiveLadderEnabled: false }
        : targetPhase === 'shortBreak'
          ? { shortBreakMinutes: clean }
          : { longBreakMinutes: clean }),
    };
    setSettings(updated);
    saveSettings(updated);

    if (targetPhase === phase && !isRunning) {
      setIsIgnition(false);
      setCustomBreakSeconds(null);
      setGraceSecondsRemaining(null);
      baseElapsedRef.current = 0;
      runStartEpochRef.current = null;
      lastCreditedElapsedRef.current = 0;
      elapsedRef.current = 0;
      lastSecondRef.current = 0;
      lastBeatRef.current = 0;
      lastPromptedCheckpointRef.current = 0;
      presenceConfirmedRef.current = 0;
      presenceMissedRef.current = 0;
      setPresenceConfirmedCount(0);
      setPendingPresenceCheck(null);
      setElapsedSeconds(0);
      setResetNonce((n) => n + 1);
    }
  };

  const handleFinishCountUp = (startEarnedBreak: boolean) => {
    const exactNow =
      isRunning && runStartEpochRef.current !== null
        ? baseElapsedRef.current + Math.max(0, (Date.now() - runStartEpochRef.current) / 1000)
        : elapsedSeconds;
    const totalSec = exactNow + ignitionBonusSecondsRef.current;
    if (totalSec >= 5) {
      triggerHaptic('complete', settings.hapticsEnabled);
      const { bonusXp, labels } = evaluateCompletionXpBonuses(totalSec);
      showFinishXpSummary(totalSec, bonusXp, labels);
      appendSession('focus', 'countup', totalSec);
    }

    const earnedBreakSec = Math.max(
      60,
      Math.floor(totalSec / Math.max(2, settings.flowtimeRatio)),
    );

    baseElapsedRef.current = 0;
    lastCreditedElapsedRef.current = 0;
    elapsedRef.current = 0;
    lastSecondRef.current = 0;
    lastBeatRef.current = 0;
    ignitionBonusSecondsRef.current = 0;
    sessionXpRef.current = 0;
    urgeBucketsRef.current = { early: 0, mid: 0, late: 0 };
    lastPromptedCheckpointRef.current = 0;
    presenceConfirmedRef.current = 0;
    presenceMissedRef.current = 0;
    setPresenceConfirmedCount(0);
    setPendingPresenceCheck(null);
    setElapsedSeconds(0);
    setDistractions(0);
    setIsIgnition(false);
    setGraceSecondsRemaining(null);
    setResetNonce((n) => n + 1);

    if (startEarnedBreak && totalSec >= 60) {
      const now = Date.now();
      runStartEpochRef.current = now;
      lastTimestampRef.current = now;
      setConsecutiveFocusBlocks(0);
      setRecoveryPromptReason(null);
      ultradianRef.current = 0;
      ultradianPromptShownRef.current = false;
      setUltradianSeconds(0);
      setCustomBreakSeconds(earnedBreakSec);
      setPhase('shortBreak');
      setIsRunning(true);
      persistActiveTimer({
        isRunning: true,
        phase: 'shortBreak',
        isIgnition: false,
        consecutiveFocusBlocks: 0,
        customBreakSeconds: earnedBreakSec,
        baseElapsedSeconds: 0,
        runStartEpochMs: now,
        distractions: 0,
      });
    } else {
      runStartEpochRef.current = null;
      lastTimestampRef.current = null;
      setIsRunning(false);
      clearActiveTimerSnapshot();
      if (totalSec >= 60) {
        const nextConsecutive = consecutiveFocusBlocks + 1;
        setConsecutiveFocusBlocks(nextConsecutive);
        if (settings.antiBurnoutEnabled && nextConsecutive >= 3) {
          setRecoveryPromptReason('burnout');
        } else if (
          settings.ultradianTrackerEnabled &&
          ultradianRef.current >= ULTRADIAN_CYCLE_SECONDS &&
          !ultradianPromptShownRef.current
        ) {
          ultradianPromptShownRef.current = true;
          setRecoveryPromptReason('ultradian');
        }
      }
    }
  };

  const handleStartRecoveryBreak = () => {
    const now = Date.now();
    setRecoveryPromptReason(null);
    setConsecutiveFocusBlocks(0);
    setGraceSecondsRemaining(null);
    ultradianRef.current = 0;
    ultradianPromptShownRef.current = false;
    setUltradianSeconds(0);
    setCustomBreakSeconds(10 * 60);
    baseElapsedRef.current = 0;
    runStartEpochRef.current = now;
    lastCreditedElapsedRef.current = 0;
    elapsedRef.current = 0;
    lastSecondRef.current = 0;
    lastBeatRef.current = 0;
    setElapsedSeconds(0);
    setPhase('shortBreak');
    lastTimestampRef.current = now;
    setIsRunning(true);
    persistActiveTimer({
      isRunning: true,
      phase: 'shortBreak',
      consecutiveFocusBlocks: 0,
      customBreakSeconds: 10 * 60,
      baseElapsedSeconds: 0,
      runStartEpochMs: now,
    });
  };

  const handleActivateStreakShield = useCallback((targetDayKey: string) => {
    if (totalXpRef.current < STREAK_SHIELD_COST_XP) return;
    if (shieldedDaysRef.current.includes(targetDayKey)) return;

    const nextTotal = totalXpRef.current - STREAK_SHIELD_COST_XP;
    const nextShielded = [...shieldedDaysRef.current, targetDayKey];
    totalXpRef.current = nextTotal;
    shieldedDaysRef.current = nextShielded;

    const updatedXp: XpState = {
      totalXp: nextTotal,
      carryFocusSeconds: xpCarryRef.current,
      shieldedDayKeys: nextShielded,
    };
    setXpState(updatedXp);
    saveXpState(updatedXp);
  }, []);

  const handleChangeTheme = (nextTheme: ThemeMode) => {
    triggerHaptic('light', settings.hapticsEnabled);
    setTheme(nextTheme);
    saveTheme(nextTheme);
  };

  const handleChangeClockFormat = (fmt: ClockFormat) => {
    triggerHaptic('light', settings.hapticsEnabled);
    setClockFormat(fmt);
    saveClockFormat(fmt);
  };

  const handleUpdateSettings = (next: PomodoroSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleClearHistory = () => {
    setSessions([]);
    saveSessions([]);
    const clearedXp: XpState = { totalXp: 0, carryFocusSeconds: 0, shieldedDayKeys: [] };
    setXpState(clearedXp);
    saveXpState(clearedXp);
  };

  const handleImportBackup = useCallback((rawJson: string): boolean => {
    const parsed = parseBackupJson(rawJson);
    if (!parsed) return false;
    if (parsed.theme) {
      setTheme(parsed.theme);
      saveTheme(parsed.theme);
    }
    if (parsed.clockFormat) {
      setClockFormat(parsed.clockFormat);
      saveClockFormat(parsed.clockFormat);
    }
    if (parsed.settings) {
      setSettings(parsed.settings);
      saveSettings(parsed.settings);
    }
    if (parsed.sessions) {
      setSessions(parsed.sessions);
      saveSessions(parsed.sessions);
      if (!parsed.xpState) {
        const nextXp = loadXpState(parsed.sessions);
        setXpState(nextXp);
        saveXpState(nextXp);
      }
    }
    if (parsed.xpState) {
      setXpState(parsed.xpState);
      saveXpState(parsed.xpState);
    }
    return true;
  }, []);

  const requiresHoldReset =
    settings.holdToAbandonEnabled && phase === 'focus' && elapsedSeconds >= 10;

  const cancelHoldReset = useCallback(() => {
    if (holdResetRafRef.current) {
      cancelAnimationFrame(holdResetRafRef.current);
      holdResetRafRef.current = 0;
    }
    setHoldResetProgress((prev) => {
      if (prev > 0 && prev < 1) {
        setHoldResetHint(true);
        window.setTimeout(() => setHoldResetHint(false), 1800);
      }
      return 0;
    });
  }, []);

  const handleResetPointerDown = useCallback(() => {
    if (!requiresHoldReset) {
      handleReset();
      return;
    }
    setHoldResetHint(false);
    holdResetStartRef.current = performance.now();
    const HOLD_DURATION_MS = 3000;
    const step = (now: number) => {
      const p = Math.min(1, (now - holdResetStartRef.current) / HOLD_DURATION_MS);
      setHoldResetProgress(p);
      if (p >= 1) {
        holdResetRafRef.current = 0;
        setHoldResetProgress(0);
        triggerHaptic('complete', settings.hapticsEnabled);
        handleReset();
        return;
      }
      holdResetRafRef.current = requestAnimationFrame(step);
    };
    holdResetRafRef.current = requestAnimationFrame(step);
  }, [handleReset, requiresHoldReset, settings.hapticsEnabled]);

  const handleAddStudiedSession = useCallback(
    (minutes: number, completedAtIso: string, anchorNote?: string) => {
      const cleanMin = Math.max(1, Math.min(720, Math.round(minutes)));
      const cleanAnchor = anchorNote?.trim();
      const newRecord: SessionRecord = {
        id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'focus',
        mode: 'countup',
        source: 'manual',
        durationSeconds: cleanMin * 60,
        completedAt: completedAtIso,
        ...(cleanAnchor ? { anchor: cleanAnchor } : {}),
        xpEarned: 0,
      };
      setSessions((prev) => {
        const next = [newRecord, ...prev].sort(
          (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
        );
        saveSessions(next);
        return next;
      });
    },
    [],
  );

  const openQuickAddModal = useCallback(() => {
    triggerHaptic('light', settings.hapticsEnabled);
    setQuickAddDate(getLocalDayKey());
    setQuickAddAnchor(sessionAnchor);
    setShowQuickAddTime(true);
  }, [sessionAnchor, settings.hapticsEnabled]);

  const handleSubmitQuickAdd = useCallback(() => {
    const cleanMin = Math.max(1, Math.min(720, Math.round(quickAddMinutes) || 1));
    const dayStr = quickAddDate || getLocalDayKey();
    const now = new Date();
    const isToday = dayStr === getLocalDayKey(now);
    const iso = isToday
      ? now.toISOString()
      : new Date(`${dayStr}T12:00:00`).toISOString();
    handleAddStudiedSession(cleanMin, iso, quickAddAnchor);
    triggerHaptic('confirm', settings.hapticsEnabled);
    setShowQuickAddTime(false);
    setQuickAddToast(`+${formatHoursMinutes(cleanMin)} added to ${isToday ? 'Today' : dayStr}`);
    window.setTimeout(() => setQuickAddToast(null), 2600);
  }, [
    handleAddStudiedSession,
    quickAddAnchor,
    quickAddDate,
    quickAddMinutes,
    settings.hapticsEnabled,
  ]);

  useEffect(() => {
    if (!showQuickAddTime && !dashboardDrawer && view !== 'dashboard') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showQuickAddTime) setShowQuickAddTime(false);
        else if (dashboardDrawer) setDashboardDrawer(null);
        return;
      }
      if (
        e.code === 'Space' &&
        view === 'dashboard' &&
        !showQuickAddTime &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        handleToggleRun();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dashboardDrawer, handleToggleRun, showQuickAddTime, view]);

  const handleDeleteSession = useCallback((sessionId: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      saveSessions(next);
      return next;
    });
  }, []);

  const isOledCurtainActive =
    settings.oledFocusModeEnabled && isRunning && isZenDimmed && !pendingPresenceCheck;
  const chromeOpacityClass = isOledCurtainActive
    ? 'opacity-0 pointer-events-none'
    : isZenDimmed
      ? 'opacity-15 hover:opacity-100'
      : 'opacity-100';
  const dailyGoalProgressPct = Math.min(
    100,
    Math.round((todayLiveMinutes / Math.max(1, settings.dailyGoalMinutes)) * 100),
  );
  const xpProgressPct = Math.min(
    100,
    Math.round((xpState.carryFocusSeconds / XP_INTERVAL_SECONDS) * 100),
  );

  const isEink = theme === 'eink';
  const drawerSurfaceClass = isEink
    ? 'border border-[#171614]/25 bg-[#EDE8DC] text-[#171614] shadow-[0_12px_28px_rgba(23,22,20,0.16)]'
    : 'border border-black/12 dark:border-white/14 bg-[#F6F6F4] dark:bg-[#141414] shadow-[0_20px_50px_rgba(0,0,0,0.34)]';
  const dockSurfaceClass = isEink
    ? 'bg-[#E5DFD2] border border-[#171614]/22 shadow-[0_4px_0_rgba(23,22,20,0.12)]'
    : 'bg-[#EFEFED] dark:bg-[#121212] border border-black/[0.08] dark:border-white/[0.07] shadow-[0_12px_32px_rgba(0,0,0,0.12)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.75)]';
  const dockTileIdleClass = isEink
    ? 'bg-[#F6F3EA] text-[#171614] border border-[#171614]/15 hover:bg-[#FAF8F2]'
    : 'bg-white dark:bg-[#1E1E1E] text-[#181818] dark:text-[#D8D8D8] hover:opacity-85';
  const dockTileActiveClass = isEink
    ? 'bg-[#1D1C19] text-[#F4F1E8] border border-[#1D1C19]'
    : 'bg-black text-white dark:bg-white dark:text-black';

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0, scale: 0.986 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
        className="relative min-h-dvh w-full overflow-x-clip bg-white dark:bg-black transition-colors duration-300"
      >
        <AnimatePresence mode="wait" initial={false}>
          {view === 'analytics' && (
            <motion.div
              key="view-analytics"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="w-full will-change-transform"
            >
              <AnalyticsPage
                sessions={sessions}
                settings={settings}
                theme={theme}
                xpState={xpState}
                currentDayKey={currentDayKey}
                onActivateStreakShield={handleActivateStreakShield}
                onAddStudiedSession={handleAddStudiedSession}
                onDeleteSession={handleDeleteSession}
                onNavigate={setView}
                onClearHistory={handleClearHistory}
              />
            </motion.div>
          )}

          {view === 'settings' && (
            <motion.div
              key="view-settings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="w-full will-change-transform"
            >
              <SettingsPage
                theme={theme}
                onChangeTheme={handleChangeTheme}
                clockFormat={clockFormat}
                onChangeClockFormat={handleChangeClockFormat}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                sessions={sessions}
                xpState={xpState}
                onStartIgnition={handleStartIgnition}
                isAmbientPreviewing={isAmbientPreviewing}
                onToggleAmbientPreview={() => setIsAmbientPreviewing((p) => !p)}
                onNavigate={setView}
                onImportBackup={handleImportBackup}
                onResetAllData={handleClearHistory}
              />
            </motion.div>
          )}

          {view === 'edit' && (
            <motion.div
              key="view-edit"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="w-full will-change-transform"
            >
              <EditPage
                timerMode={timerMode}
                phase={phase}
                theme={theme}
                settings={settings}
                onSwitchMode={handleSwitchMode}
                onSelectCountdownPhase={handleSelectCountdownPhase}
                onUpdatePhaseMinutes={handleUpdatePhaseMinutes}
                onUpdateSettings={handleUpdateSettings}
                onResetCountdownDefaults={() => {
                  handleUpdateSettings({
                    ...settings,
                    focusMinutes: 25,
                    shortBreakMinutes: 5,
                    longBreakMinutes: 15,
                    adaptiveLadderEnabled: false,
                  });
                  if (!isRunning) {
                    setIsIgnition(false);
                    setCustomBreakSeconds(null);
                    setGraceSecondsRemaining(null);
                    elapsedRef.current = 0;
                    lastSecondRef.current = 0;
                    lastBeatRef.current = 0;
                    setElapsedSeconds(0);
                    setResetNonce((n) => n + 1);
                  }
                }}
                onResetCountUpDefaults={() =>
                  handleUpdateSettings({
                    ...settings,
                    countUpTargetMinutes: 50,
                    dailyGoalMinutes: 150,
                  })
                }
                onBack={() => setView('dashboard')}
              />
            </motion.div>
          )}

          {view === 'dashboard' && (
            <motion.div
              key="view-dashboard"
              initial={{ opacity: 0, scale: 0.99 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.994 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => {
                if (dashboardDrawer) setDashboardDrawer(null);
              }}
              className="relative h-dvh w-full overflow-hidden bg-white dark:bg-black text-black dark:text-white transition-colors duration-300 will-change-transform flex flex-col items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              {/* Pure Full-Canvas Centered Stacked Clock Stage (Locked Height — Drawers Float Over Top) */}
              <main className="relative z-10 flex-1 w-full flex items-center justify-center min-h-0">
                <ClockDisplay
                  format={clockFormat}
                  flipSkin={settings.flipSkin}
                  clockFont={settings.clockFont}
                  mode={timerMode}
                  phase={phase}
                  theme={theme}
                  isRunning={isRunning}
                  isIgnition={isIgnition}
                  onToggleRun={handleToggleRun}
                  resetNonce={resetNonce}
                  displaySeconds={displaySeconds}
                  elapsedSeconds={elapsedSeconds}
                  fractionalSeconds={fractionalSeconds}
                  progress={progress}
                  ultradianProgress={ultradianProgress}
                  dailyGoalProgressPct={dailyGoalProgressPct}
                  completedRounds={completedRounds}
                  longBreakInterval={settings.longBreakInterval}
                  countUpTargetMinutes={settings.countUpTargetMinutes}
                  earnedBreakMinutes={earnedBreakMinutes}
                  distractions={distractions}
                  graceSecondsRemaining={graceSecondsRemaining}
                  isPeakWindow={isPeakWindow}
                  adaptiveLadderActive={
                    settings.adaptiveLadderEnabled && timerMode === 'countdown'
                  }
                  bubblesEnabled={settings.bubblesEnabled}
                  showDialCaption={settings.showDialCaption}
                  breathingPacerEnabled={settings.breathingPacerEnabled}
                  microMovementEnabled={settings.microMovementEnabled}
                  ultradianTrackerEnabled={settings.ultradianTrackerEnabled}
                  eclipseModeEnabled={settings.eclipseModeEnabled}
                  milestoneRipplesEnabled={settings.milestoneRipplesEnabled}
                  presencePending={Boolean(pendingPresenceCheck)}
                  presenceConfirmedCount={presenceConfirmedCount}
                  isOledDimmed={isOledCurtainActive}
                  onMilestoneQuarter={handleMilestoneQuarter}
                />
              </main>

              {/* Smooth GPU Opacity Backdrop Scrim When Drawer Is Open (No Expensive Fullscreen Blur) */}
              <AnimatePresence>
                {dashboardDrawer && !pendingPresenceCheck && !recoveryPromptReason && (
                  <motion.div
                    key="drawer-scrim"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    aria-hidden="true"
                    className={`fixed inset-0 z-20 ${
                      isEink ? 'bg-[#171614]/18' : 'bg-black/26 dark:bg-black/58'
                    }`}
                  />
                )}
              </AnimatePresence>

              {/* 5-Icon Capsule Dock with Absolutely Positioned Floating Drawers Above (Zero Clock Shift) */}
              <div
                onClick={(e) => e.stopPropagation()}
                className={`relative z-30 w-full flex flex-col items-center shrink-0 transition-opacity duration-300 ${
                  pendingPresenceCheck || dashboardDrawer ? 'opacity-100' : chromeOpacityClass
                }`}
              >
                <div className="pointer-events-none absolute bottom-full left-0 right-0 mb-3 flex justify-center">
                  <AnimatePresence mode="wait">
                  {pendingPresenceCheck && (
                    <motion.div
                      key={`presence-check-${pendingPresenceCheck.checkpoint}`}
                      initial={{ opacity: 0, y: 12, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className={`pointer-events-auto w-full max-w-[368px] rounded-[26px] px-4 py-3 origin-bottom will-change-transform ${drawerSurfaceClass}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span>
                              {pendingPresenceCheck.checkpoint *
                                Math.max(
                                  MIN_PRESENCE_INTERVAL_MINUTES,
                                  settings.presenceIntervalMinutes,
                                )}
                              m Check-In
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-tabular opacity-75 mt-0.5">
                            {pendingPresenceCheck.pausedForAfk
                              ? 'Paused · Tap to confirm & resume'
                              : pendingPresenceCheck.deferredCompletion
                                ? `Ready · Confirm within ${pendingPresenceCheck.secondsLeft}s`
                                : `Tap within ${pendingPresenceCheck.secondsLeft}s`}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleConfirmPresence}
                          className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black text-xs font-extrabold tracking-wide cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Check className="w-4 h-4" />
                          <span>I&apos;m Present</span>
                        </button>
                      </div>

                      {!pendingPresenceCheck.pausedForAfk && (
                        <div className="mt-2.5 h-1.5 w-full rounded-full bg-black/15 dark:bg-white/15 overflow-hidden">
                          <div
                            className="h-full bg-black dark:bg-white transition-[width] duration-1000 linear"
                            style={{
                              width: `${Math.max(
                                0,
                                Math.min(
                                  100,
                                  (pendingPresenceCheck.secondsLeft /
                                    PRESENCE_RESPONSE_WINDOW_SECONDS) *
                                    100,
                                ),
                              )}%`,
                            }}
                          />
                        </div>
                      )}
                    </motion.div>
                  )}

                  {!pendingPresenceCheck && recoveryPromptReason && (
                    <motion.div
                      key="recovery-guard"
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className={`pointer-events-auto w-full max-w-[368px] flex flex-wrap items-center justify-center gap-2.5 px-4 py-3 rounded-[26px] text-xs origin-bottom will-change-transform ${drawerSurfaceClass}`}
                    >
                      <span className="font-semibold text-center">
                        {recoveryPromptReason === 'ultradian'
                          ? '90m Ultradian cycle complete. Take a 10m break?'
                          : '3+ deep blocks complete. Take a 10m recovery break?'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleStartRecoveryBreak}
                          className="px-3.5 py-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black font-bold cursor-pointer"
                        >
                          10m Break
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecoveryPromptReason(null)}
                          className="px-3.5 py-1.5 rounded-xl bg-black/10 dark:bg-white/10 font-semibold cursor-pointer"
                        >
                          Continue
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {!pendingPresenceCheck && !recoveryPromptReason && dashboardDrawer === 'timer' && (
                    <motion.div
                      key="drawer-timer"
                      initial={{ opacity: 0, y: 12, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className={`pointer-events-auto w-full max-w-[368px] rounded-[26px] p-4 space-y-3.5 origin-bottom will-change-transform ${drawerSurfaceClass}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="font-bold font-mono-tabular">
                          Today · {formatHoursMinutes(todayLiveMinutes)}{' '}
                          <span className="opacity-60">
                            ({dailyGoalProgressPct}% of {formatHoursMinutes(settings.dailyGoalMinutes)})
                          </span>
                        </div>
                        <div className="font-mono-tabular font-bold opacity-75">
                          {xpState.totalXp} XP
                        </div>
                      </div>

                      <div className="h-1 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-black dark:bg-white transition-all duration-300"
                          style={{ width: `${xpProgressPct}%` }}
                        />
                      </div>

                      {/* Countdown | Count Up Segmented Switch */}
                      <div
                        className="grid grid-cols-2 p-1 rounded-2xl bg-black/8 dark:bg-white/8"
                        role="group"
                        aria-label="Timer counting mode"
                      >
                        {(
                          [
                            { id: 'countdown' as TimerMode, label: 'Countdown' },
                            { id: 'countup' as TimerMode, label: 'Count Up' },
                          ] as const
                        ).map((opt) => {
                          const active = timerMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSwitchMode(opt.id)}
                              className={`relative h-9 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
                                active
                                  ? 'bg-black text-white dark:bg-white dark:text-black'
                                  : 'opacity-70 hover:opacity-100'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Primary Timer Actions: Start/Pause, Reset, Edit */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleToggleRun}
                          className="flex-1 h-10 px-3 rounded-xl bg-black text-white dark:bg-white dark:text-black text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {isRunning ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              <span>Start</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onPointerDown={handleResetPointerDown}
                          onPointerUp={cancelHoldReset}
                          onPointerLeave={cancelHoldReset}
                          onPointerCancel={cancelHoldReset}
                          className="relative overflow-hidden h-10 px-3.5 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer select-none"
                        >
                          {holdResetProgress > 0 && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-0 left-0 bg-black/20 dark:bg-white/25 pointer-events-none"
                              style={{ width: `${holdResetProgress * 100}%` }}
                            />
                          )}
                          <RotateCcw className="w-3.5 h-3.5 relative z-10" />
                          <span className="relative z-10">
                            {holdResetProgress > 0
                              ? `Hold ${Math.ceil((1 - holdResetProgress) * 3)}s`
                              : holdResetHint
                                ? 'Hold 3s'
                                : 'Reset'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDashboardDrawer(null);
                            setView('edit');
                          }}
                          className="h-10 px-3.5 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      </div>

                      {timerMode === 'countup' && phase === 'focus' && elapsedSeconds >= 5 && (
                        <div className="flex items-center gap-2">
                          {earnedBreakMinutes >= 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDashboardDrawer(null);
                                handleFinishCountUp(true);
                              }}
                              className="flex-1 h-9 px-3 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Coffee className="w-3.5 h-3.5" />
                              <span>{earnedBreakMinutes}m Break</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDashboardDrawer(null);
                              handleFinishCountUp(false);
                            }}
                            className="flex-1 h-9 px-3 rounded-xl bg-black text-white dark:bg-white dark:text-black text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Finish &amp; Log</span>
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1 border-t border-black/10 dark:border-white/10">
                        <input
                          type="text"
                          maxLength={48}
                          value={sessionAnchor}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSessionAnchor(val);
                            saveSessionAnchor(val);
                          }}
                          placeholder={
                            resumeCue ? `Resume: ${resumeCue}` : 'Optional session anchor...'
                          }
                          aria-label="Session anchor"
                          className="flex-1 min-w-0 bg-transparent text-xs font-semibold placeholder:opacity-45 focus:outline-none py-1"
                        />
                        {resumeCue && !sessionAnchor && (
                          <button
                            type="button"
                            onClick={() => {
                              setSessionAnchor(resumeCue);
                              saveSessionAnchor(resumeCue);
                            }}
                            className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                          >
                            Use
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {!pendingPresenceCheck && !recoveryPromptReason && dashboardDrawer === 'skin' && (
                    <motion.div
                      key="drawer-skin"
                      initial={{ opacity: 0, y: 12, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className={`pointer-events-auto w-full max-w-[380px] rounded-[26px] p-4 space-y-3 origin-bottom will-change-transform ${drawerSurfaceClass}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold">Themes, Fonts &amp; Colors</span>
                        <button
                          type="button"
                          onClick={() => {
                            setDashboardDrawer(null);
                            setView('settings');
                          }}
                          className="text-[11px] font-bold opacity-75 hover:opacity-100 underline cursor-pointer"
                        >
                          All Clock Styles
                        </button>
                      </div>

                      {/* Theme Polarity */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'light' as ThemeMode, label: 'Light' },
                            { id: 'eink' as ThemeMode, label: 'E-Ink' },
                            { id: 'dark' as ThemeMode, label: 'Black' },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleChangeTheme(t.id)}
                            className={`h-8 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                              theme === t.id
                                ? 'bg-black text-white dark:bg-white dark:text-black'
                                : 'bg-black/8 dark:bg-white/8 opacity-75 hover:opacity-100'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      {/* Clock Font Picker Strip */}
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                          Clock Font
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {CLOCK_FONTS.map((f) => {
                            const active = settings.clockFont === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateSettings({
                                    ...settings,
                                    clockFont: f.id as ClockFontStyle,
                                  })
                                }
                                className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-black text-white dark:bg-white dark:text-black'
                                    : 'bg-black/8 dark:bg-white/8 hover:bg-black/14 dark:hover:bg-white/14'
                                }`}
                              >
                                <span className="truncate">{f.label.split(' ')[0]}</span>
                                <span
                                  className={`text-xs leading-none shrink-0 ${f.weightClass}`}
                                  style={{ fontFamily: f.family }}
                                >
                                  08
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 12 Design Color Skins */}
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                          Design Colors ({FLIP_SKINS.length})
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 max-h-[168px] overflow-y-auto no-scrollbar pr-0.5">
                          {FLIP_SKINS.map((s) => {
                            const active = settings.flipSkin === s.id;
                            const sw = getFlipSkinPalette(s.id, theme);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  handleUpdateSettings({
                                    ...settings,
                                    flipSkin: s.id as FlipSkin,
                                  });
                                  if (clockFormat !== 'flipcard') {
                                    handleChangeClockFormat('flipcard');
                                  }
                                }}
                                className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold text-left transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-black text-white dark:bg-white dark:text-black'
                                    : 'bg-black/8 dark:bg-white/8 hover:bg-black/15 dark:hover:bg-white/15'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`relative w-6 h-6 rounded-md border overflow-hidden flex items-center justify-center shrink-0 ${sw.border} ${sw.topBg}`}
                                >
                                  <span
                                    className={`font-mono-tabular text-[10px] font-black leading-none ${sw.digitText}`}
                                  >
                                    08
                                  </span>
                                  <span className={`absolute inset-x-0 top-1/2 h-[1px] ${sw.hinge}`} />
                                  <span
                                    className={`absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${sw.swatchAccent}`}
                                  />
                                </span>
                                <span className="truncate">{s.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </motion.div>
                  )}
                  </AnimatePresence>
                </div>

                {/* Exact 5-Icon Pill Capsule Dock Matching Screenshot Placement */}
                <nav
                  aria-label="Dashboard controls"
                  className={`inline-flex items-center justify-center gap-2 sm:gap-2.5 p-2 rounded-[28px] transition-colors duration-300 ${dockSurfaceClass}`}
                >
                  {/* 1. Sliders -> Settings (Clock Styles, Skins, Intervals) */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => {
                      setDashboardDrawer(null);
                      setView('settings');
                    }}
                    aria-label="Open settings"
                    title="Settings"
                    className={`w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[18px] inline-flex items-center justify-center transition-all cursor-pointer shrink-0 ${dockTileIdleClass}`}
                  >
                    <SlidersHorizontal className="w-[21px] h-[21px]" />
                  </motion.button>

                  {/* 2. 4-Square Grid -> Analytics & Focus Logs */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => {
                      setDashboardDrawer(null);
                      setView('analytics');
                    }}
                    aria-label="Open analytics"
                    title="Analytics"
                    className={`w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[18px] inline-flex items-center justify-center transition-all cursor-pointer shrink-0 ${dockTileIdleClass}`}
                  >
                    <LayoutGrid className="w-[21px] h-[21px]" />
                  </motion.button>

                  {/* 3. Alarm Clock -> Timer Mode (Countdown / Count Up), Reset & Edit */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() =>
                      setDashboardDrawer((d) => (d === 'timer' ? null : 'timer'))
                    }
                    aria-label="Timer controls and mode"
                    aria-expanded={dashboardDrawer === 'timer'}
                    title="Timer controls (Countdown / Count Up / Reset)"
                    className={`w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[18px] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      dashboardDrawer === 'timer' ? dockTileActiveClass : dockTileIdleClass
                    }`}
                  >
                    <AlarmClock className="w-[21px] h-[21px]" />
                  </motion.button>

                  {/* 4. Globe-Clock -> Priority Quick Add Studied Time */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => {
                      setDashboardDrawer(null);
                      openQuickAddModal();
                    }}
                    aria-label="Add studied time"
                    title="Add studied time"
                    className={`w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[18px] inline-flex items-center justify-center transition-all cursor-pointer shrink-0 ${dockTileIdleClass}`}
                  >
                    <GlobeClockIcon className="w-[22px] h-[22px]" />
                  </motion.button>

                  {/* 5. T-Shirt -> Skins & Theme Polarity */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() =>
                      setDashboardDrawer((d) => (d === 'skin' ? null : 'skin'))
                    }
                    aria-label="Skins, fonts, and theme polarity"
                    aria-expanded={dashboardDrawer === 'skin'}
                    title="Themes, Fonts & Skins"
                    className={`w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-[18px] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      dashboardDrawer === 'skin' ? dockTileActiveClass : dockTileIdleClass
                    }`}
                  >
                    <Shirt className="w-[21px] h-[21px]" />
                  </motion.button>
                </nav>
              </div>
            </motion.div>
          )}
      </AnimatePresence>

      {/* Clean Finish XP Summary Card + Optional Next-Step Resume Bookmark */}
      <AnimatePresence>
        {view === 'dashboard' && finishXpSummary && (
          <motion.div
            key={finishXpSummary.id}
            initial={{ opacity: 0, y: 18, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+5.25rem))] left-1/2 -translate-x-1/2 z-30 w-[min(92vw,390px)]"
          >
            <div className="rounded-2xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black px-4 py-3 shadow-[0_18px_42px_rgba(0,0,0,0.24)] dark:shadow-[0_18px_42px_rgba(255,255,255,0.14)] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-current/25 bg-white text-black dark:bg-black dark:text-white flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4 stroke-[2.6]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <span>Session Complete</span>
                      <span className="opacity-50">·</span>
                      <span className="font-mono-tabular">
                        {formatFinishDuration(finishXpSummary.durationSeconds)}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-tabular opacity-80 truncate mt-0.5">
                      {finishXpSummary.breakdown.length > 0
                        ? finishXpSummary.breakdown.join(' · ')
                        : `${finishXpSummary.carriedMinutes}/30m banked toward +5 XP`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div className="text-base sm:text-lg font-extrabold font-mono-tabular leading-none">
                      +<AnimatedXpCount target={finishXpSummary.xpGained} /> XP
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFinishXpSummary(null)}
                    aria-label="Dismiss session XP summary"
                    className="w-7 h-7 rounded-lg inline-flex items-center justify-center opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = nextStepDraft.trim();
                  if (clean) {
                    setResumeCue(clean);
                    saveResumeCue(clean);
                  }
                  setFinishXpSummary(null);
                }}
                className="flex items-center gap-2 pt-2 border-t border-current/20"
              >
                <input
                  type="text"
                  maxLength={60}
                  value={nextStepDraft}
                  onFocus={() => {
                    if (finishSummaryTimeoutRef.current !== null) {
                      window.clearTimeout(finishSummaryTimeoutRef.current);
                      finishSummaryTimeoutRef.current = null;
                    }
                  }}
                  onChange={(e) => setNextStepDraft(e.target.value)}
                  placeholder="Optional: Next step when I return..."
                  className="flex-1 min-w-0 bg-transparent text-[11px] placeholder:opacity-60 focus:outline-none"
                />
                {nextStepDraft.trim() && (
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-md bg-white text-black dark:bg-black dark:text-white text-[10px] font-bold cursor-pointer shrink-0"
                  >
                    Bookmark
                  </button>
                )}
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick Add Confirmation Toast */}
      <AnimatePresence>
        {view === 'dashboard' && quickAddToast && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+5.25rem))] left-1/2 -translate-x-1/2 z-40 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black px-4 py-2 text-xs font-bold font-mono-tabular shadow-[0_14px_34px_rgba(0,0,0,0.22)] whitespace-nowrap"
          >
            {quickAddToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Priority Quick Add Studied Time Modal */}
      <AnimatePresence>
        {showQuickAddTime && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setShowQuickAddTime(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 dark:bg-black/70 backdrop-blur-[2px] p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.965 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.97 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-2xl border-2 p-5 space-y-4 ${
                theme === 'eink'
                  ? 'border-[#171614] bg-[#f2efe6] text-[#171614] shadow-[0_18px_40px_rgba(23,22,20,0.16)]'
                  : 'border-black dark:border-white bg-white dark:bg-black text-black dark:text-white shadow-[0_24px_64px_rgba(0,0,0,0.3)]'
              }`}
              role="dialog"
              aria-modal="true"
              aria-label="Add studied time"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold tracking-tight">Add Studied Time</h2>
                  <p className="text-xs text-black/65 dark:text-white/70 mt-0.5">
                    Logs directly to Today&apos;s Goal and Analytics charts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickAddTime(false)}
                  aria-label="Close add time modal"
                  className="w-8 h-8 rounded-lg border border-black/20 dark:border-white/25 inline-flex items-center justify-center hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmitQuickAdd();
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-3 gap-2">
                  {[15, 30, 45, 60, 90, 120].map((preset) => {
                    const selected = quickAddMinutes === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuickAddMinutes(preset)}
                        className={`py-2 px-3 rounded-xl border-2 text-xs font-bold font-mono-tabular transition-colors cursor-pointer ${
                          selected
                            ? 'border-black dark:border-white bg-black text-white dark:bg-white dark:text-black'
                            : 'border-black/20 dark:border-white/25 bg-white text-black dark:bg-black dark:text-white hover:border-black dark:hover:border-white'
                        }`}
                      >
                        +{formatHoursMinutes(preset)}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Custom Duration</span>
                    <span className="font-mono-tabular">{formatHoursMinutes(quickAddMinutes)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease duration 5 minutes"
                      onClick={() => setQuickAddMinutes((v) => Math.max(1, v - 5))}
                      className="w-10 h-10 rounded-xl border-2 border-black dark:border-white inline-flex items-center justify-center hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer shrink-0"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      value={quickAddMinutes}
                      onChange={(e) =>
                        setQuickAddMinutes(Math.max(1, Math.min(720, Number(e.target.value) || 1)))
                      }
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl border-2 border-black dark:border-white bg-white dark:bg-black text-center text-sm font-extrabold font-mono-tabular"
                    />
                    <button
                      type="button"
                      aria-label="Increase duration 5 minutes"
                      onClick={() => setQuickAddMinutes((v) => Math.min(720, v + 5))}
                      className="w-10 h-10 rounded-xl border-2 border-black dark:border-white inline-flex items-center justify-center hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>Date</span>
                      <span className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setQuickAddDate(getLocalDayKey())}
                          className="underline cursor-pointer"
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const y = new Date();
                            y.setDate(y.getDate() - 1);
                            setQuickAddDate(getLocalDayKey(y));
                          }}
                          className="underline cursor-pointer"
                        >
                          Yesterday
                        </button>
                      </span>
                    </div>
                    <input
                      type="date"
                      value={quickAddDate}
                      max={getLocalDayKey()}
                      onChange={(e) => setQuickAddDate(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-xl border-2 border-black/25 dark:border-white/30 bg-white dark:bg-black text-xs font-bold font-mono-tabular"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold">Session Note (optional)</label>
                    <input
                      type="text"
                      maxLength={48}
                      value={quickAddAnchor}
                      onChange={(e) => setQuickAddAnchor(e.target.value)}
                      placeholder="e.g. Chapter 4 review"
                      className="w-full h-9 px-2.5 rounded-xl border-2 border-black/25 dark:border-white/30 bg-white dark:bg-black text-xs font-semibold"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowQuickAddTime(false)}
                    className="h-10 px-4 rounded-xl border-2 border-black/25 dark:border-white/30 text-xs font-bold hover:border-black dark:hover:border-white transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-10 px-4 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black text-xs font-extrabold hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>Add {formatHoursMinutes(quickAddMinutes)}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-intrusive Offline Indicator */}
      {!isOnline && (
        <div className="fixed bottom-3 left-4 z-40 rounded-lg border border-black/25 dark:border-white/30 bg-white/95 dark:bg-black/95 px-2.5 py-1 text-[11px] font-semibold font-mono-tabular">
          Offline Ready · Local Mode
        </div>
      )}

      {/* Mobile Handheld Portrait-Only Guard (hidden on desktop and mobile portrait) */}
      <div className="portrait-lock-overlay fixed inset-0 z-[100] flex-col items-center justify-center gap-4 bg-white dark:bg-black text-black dark:text-white p-8 text-center">
        <div className="w-14 h-14 rounded-2xl border-2 border-black dark:border-white flex items-center justify-center">
          <Smartphone className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <div className="text-base font-extrabold tracking-tight">Portrait Mode Only</div>
          <p className="text-xs text-black/70 dark:text-white/75 max-w-xs">
            Rotate your Android device upright to continue your focus session.
          </p>
        </div>
      </div>
    </motion.div>
    </MotionConfig>
  );
}
