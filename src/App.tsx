import {
  BarChart3,
  BookOpen,
  Check,
  Coffee,
  Minus,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsPage } from './components/AnalyticsPage';
import { ClockDisplay } from './components/ClockDisplay';
import { EditPage } from './components/EditPage';
import { SettingsPage } from './components/SettingsPage';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  ADAPTIVE_LADDER_MINUTES,
  AppView,
  ClockFormat,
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
  playBreathPhaseCue,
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
  const [showBreathProtocol, setShowBreathProtocol] = useState<boolean>(false);
  const [breathTickMs, setBreathTickMs] = useState<number>(0);
  const [holdResetProgress, setHoldResetProgress] = useState<number>(0);
  const [holdResetHint, setHoldResetHint] = useState<boolean>(false);
  const [showQuickAddTime, setShowQuickAddTime] = useState<boolean>(false);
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
        theme === 'dark' ? '#000000' : theme === 'eink' ? '#f2efe8' : '#ffffff',
      );
    }
  }, [theme]);

  // Enforce portrait orientation on Android / mobile handhelds
  const enforceMobilePortraitFullscreen = useCallback(() => {
    if (typeof window === 'undefined') return;
    const isTouchHandheld =
      window.matchMedia('(pointer: coarse)').matches || /android/i.test(navigator.userAgent);
    if (!isTouchHandheld) return;

    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | undefined;

    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      void document.documentElement
        .requestFullscreen({ navigationUI: 'hide' })
        .then(() => orientation?.lock?.('portrait').catch(() => {}))
        .catch(() => {
          orientation?.lock?.('portrait').catch(() => {});
        });
    } else {
      orientation?.lock?.('portrait').catch(() => {});
    }
  }, []);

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
      enforceMobilePortraitFullscreen();
      persistActiveTimer({
        isRunning: true,
        baseElapsedSeconds: baseElapsedRef.current,
        runStartEpochMs: now,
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
      persistActiveTimer({
        isRunning: false,
        baseElapsedSeconds: exactElapsed,
        runStartEpochMs: null,
      });
    }
    setIsRunning(nextRunning);
  }, [
    enforceMobilePortraitFullscreen,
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

  // Close Box Breathing protocol automatically when returning to focus
  useEffect(() => {
    if (phase === 'focus' && showBreathProtocol) {
      setShowBreathProtocol(false);
    }
  }, [phase, showBreathProtocol]);

  // Guided 4-4-4-4 Box Breathing loop
  useEffect(() => {
    if (!showBreathProtocol) return;
    const start = performance.now();
    let lastStage = -1;
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      setBreathTickMs(elapsed);
      const stageIdx = Math.floor((elapsed % 16000) / 4000);
      if (stageIdx !== lastStage) {
        lastStage = stageIdx;
        if (settings.soundEnabled) {
          const stages = ['inhale', 'hold1', 'exhale', 'hold2'] as const;
          playBreathPhaseCue(stages[stageIdx], settings.soundVolume);
        }
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [settings.soundEnabled, settings.soundVolume, showBreathProtocol]);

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
      if (settings.sweepMode === 'highbeat') {
        const beat = Math.floor(nextElapsed * 5);
        if (beat > lastBeatRef.current) {
          lastBeatRef.current = beat;
          if (settings.tickSoundEnabled && rawDt < 1.2) {
            playTickSound(settings.soundVolume, beat % 5 === 0);
          }
        }
      }

      if (wholeSec > lastSecondRef.current) {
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
      setElapsedSeconds(nextElapsed);
      return true;
    };

    const tickFrame = () => {
      const keepGoing = advanceTime();
      if (keepGoing && document.visibilityState === 'visible') {
        rafId = requestAnimationFrame(tickFrame);
      }
    };

    // Immediate catch-up on start / foreground restore
    const keepInitial = advanceTime();
    if (keepInitial && document.visibilityState === 'visible') {
      rafId = requestAnimationFrame(tickFrame);
    }

    const stopWorkerTicker = createBackgroundTicker(() => {
      advanceTime();
    }, 250);

    const handleResumeSync = () => {
      resumeAudioContextIfNeeded();
      const ok = advanceTime();
      if (ok && document.visibilityState === 'visible') {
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

  const handleLogDistraction = useCallback(() => {
    if (phase !== 'focus') return;
    const sec = elapsedRef.current;
    if (sec < 600) {
      urgeBucketsRef.current.early += 1;
    } else if (sec < 1200) {
      urgeBucketsRef.current.mid += 1;
    } else {
      urgeBucketsRef.current.late += 1;
    }
    setDistractions((d) => {
      const nextD = d + 1;
      persistActiveTimer({ distractions: nextD });
      return nextD;
    });
  }, [persistActiveTimer, phase]);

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
    if (!showQuickAddTime) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowQuickAddTime(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQuickAddTime]);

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

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-dvh w-full overflow-x-clip bg-white dark:bg-black transition-colors duration-300">
        <AnimatePresence mode="popLayout" initial={false}>
          {view === 'analytics' && (
            <motion.div
              key="view-analytics"
              initial={{ opacity: 0, y: 18, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.99 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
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
              initial={{ opacity: 0, y: 18, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.99 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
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
              initial={{ opacity: 0, y: 18, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.99 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="w-full will-change-transform"
            >
              <EditPage
                timerMode={timerMode}
                phase={phase}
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
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.985 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className={`relative h-dvh w-full overflow-hidden bg-white dark:bg-black text-black dark:text-white transition-colors duration-300 will-change-transform ${
                isOledCurtainActive ? '' : 'atelier-grid-bg'
              }`}
            >
            {/* Top-Left Corner: Settings, Analytics & Quick Polarity Switch */}
            <div
              className={`fixed top-[max(1rem,env(safe-area-inset-top))] left-4 sm:top-6 sm:left-6 z-30 flex items-center gap-2 transition-opacity duration-500 ${chromeOpacityClass}`}
            >
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.93 }}
                transition={{ duration: 0.14 }}
                onClick={() => setView('settings')}
                aria-label="Open settings"
                title="Settings"
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer shadow-[0_6px_18px_rgba(0,0,0,0.12)] dark:shadow-[0_6px_18px_rgba(255,255,255,0.08)]"
              >
                <Settings className="w-4 h-4" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.93 }}
                transition={{ duration: 0.14 }}
                onClick={() => setView('analytics')}
                aria-label="Open analytics"
                title="Analytics"
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer shadow-[0_6px_18px_rgba(0,0,0,0.12)] dark:shadow-[0_6px_18px_rgba(255,255,255,0.08)]"
              >
                <BarChart3 className="w-4 h-4" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.93 }}
                transition={{ duration: 0.14 }}
                onClick={() =>
                  handleChangeTheme(
                    theme === 'light' ? 'eink' : theme === 'eink' ? 'dark' : 'light',
                  )
                }
                aria-label="Cycle contrast theme (Light, E-Ink Paper, True Black)"
                title={`Theme: ${theme === 'light' ? 'Pure Light' : theme === 'eink' ? 'E-Ink Paper' : 'True Black'} (tap to switch)`}
                className="w-10 h-10 inline-flex items-center justify-center rounded-xl border-2 border-black dark:border-white bg-white text-black dark:bg-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer shadow-[0_6px_18px_rgba(0,0,0,0.12)] dark:shadow-[0_6px_18px_rgba(255,255,255,0.08)]"
              >
                {theme === 'light' ? (
                  <BookOpen className="w-4 h-4" />
                ) : theme === 'eink' ? (
                  <Moon className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4" />
                )}
              </motion.button>
            </div>

            {/* Top-Right: Priority Quick Add + Daily Goal Arc + Fresh Daily Studied Readout */}
            <button
              type="button"
              onClick={openQuickAddModal}
              className={`fixed top-[max(1rem,env(safe-area-inset-top))] right-4 sm:top-6 sm:right-6 z-30 flex items-center gap-2.5 text-right transition-opacity duration-500 cursor-pointer group ${chromeOpacityClass}`}
              title={`Tap to add studied time · ${dailyGoalProgressPct}% of ${formatHoursMinutes(settings.dailyGoalMinutes)} daily goal`}
              aria-label="Open quick add studied time"
            >
              <div>
                <div className="text-xs sm:text-sm font-bold font-mono-tabular tracking-tight text-black dark:text-white flex items-center justify-end gap-1">
                  <span>Today · {formatHoursMinutes(todayLiveMinutes)}</span>
                  <Plus className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <div className="text-[11px] font-bold font-mono-tabular text-black/75 dark:text-white/80">
                  {dailyGoalProgressPct}% of {formatHoursMinutes(settings.dailyGoalMinutes)} · {xpState.totalXp} XP
                </div>
                <div className="mt-1 w-24 h-[2.5px] bg-black/15 dark:bg-white/25 ml-auto overflow-hidden rounded-full">
                  <motion.div
                    className="h-full bg-black dark:bg-white"
                    initial={false}
                    animate={{ width: `${xpProgressPct}%` }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              </div>

              <svg
                width="32"
                height="32"
                viewBox="0 0 36 36"
                className="shrink-0"
                aria-hidden="true"
              >
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.18"
                  strokeWidth="3"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 14}
                  strokeDashoffset={2 * Math.PI * 14 * (1 - dailyGoalProgressPct / 100)}
                  transform="rotate(-90 18 18)"
                  style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                />
                <text
                  x="18"
                  y="18.5"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="currentColor"
                  fontSize="8.5"
                  fontWeight="800"
                  fontFamily="var(--font-mono)"
                >
                  {dailyGoalProgressPct}
                </text>
              </svg>
            </button>

            {/* Zero-scroll Centered Dashboard Viewport */}
            <main className="relative z-10 h-full w-full flex flex-col items-center justify-between px-4 sm:px-6 pt-[max(4rem,calc(env(safe-area-inset-top)+3.25rem))] pb-[max(1.1rem,env(safe-area-inset-bottom))] sm:pt-7 sm:pb-6">
              {/* Top Mode Control + Edit + Subject Tag Selector */}
              <div
                className={`flex flex-col items-center gap-2 shrink-0 transition-opacity duration-500 ${chromeOpacityClass}`}
              >
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <div
                    className="inline-flex p-1 rounded-xl border-2 border-black dark:border-white bg-white dark:bg-black shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_8px_24px_rgba(255,255,255,0.06)]"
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
                          className={`relative px-4 py-1.5 text-xs font-bold tracking-wide rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'text-white dark:text-black'
                              : 'text-black dark:text-white hover:opacity-70'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="timer-mode-pill"
                              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                              className="absolute inset-0 rounded-lg bg-black dark:bg-white"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.94 }}
                    transition={{ duration: 0.14 }}
                    onClick={() => setView('edit')}
                    aria-label={
                      timerMode === 'countdown'
                        ? 'Edit countdown session times'
                        : 'Set count up goal'
                    }
                    className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white text-xs font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_8px_24px_rgba(255,255,255,0.06)]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </motion.button>
                </div>

                {/* Single-line Focus Intention Anchor (unboxed, clean, hides in OLED Curtain) */}
                <div className="w-full max-w-[270px] sm:max-w-[320px] flex items-center justify-center gap-1.5">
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
                      resumeCue ? `Resume: ${resumeCue}` : 'Set session anchor...'
                    }
                    aria-label="Single-line session anchor"
                    className="w-full bg-transparent text-center text-[11px] sm:text-xs font-semibold text-black/80 dark:text-white/85 placeholder:text-black/40 dark:placeholder:text-white/45 border-b border-transparent focus:border-black/35 dark:focus:border-white/40 focus:outline-none py-0.5 transition-colors"
                  />
                  {resumeCue && !sessionAnchor && (
                    <button
                      type="button"
                      onClick={() => {
                        setSessionAnchor(resumeCue);
                        saveSessionAnchor(resumeCue);
                      }}
                      title="Use saved resume cue"
                      className="text-[10px] font-bold uppercase tracking-wider opacity-60 hover:opacity-100 cursor-pointer shrink-0"
                    >
                      Use
                    </button>
                  )}
                </div>
              </div>

              {/* Center Clock Stage (Bigger, Minimal, Rotating, Swipeable, Crown-Wind) */}
              <div className="flex items-center justify-center min-h-0 py-1">
                <ClockDisplay
                  format={clockFormat}
                  onChangeFormat={handleChangeClockFormat}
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
              </div>

              {/* Bottom Symmetric High-Contrast Control Bar */}
              <div
                className={`w-full max-w-xl flex flex-col items-center gap-2 shrink-0 transition-opacity duration-500 ${
                  pendingPresenceCheck ? 'opacity-100' : chromeOpacityClass
                }`}
              >
                <AnimatePresence mode="wait">
                  {pendingPresenceCheck ? (
                    <motion.div
                      key={`presence-check-${pendingPresenceCheck.checkpoint}`}
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.96 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="w-full max-w-md rounded-2xl border-2 border-black dark:border-white bg-white dark:bg-black px-4 py-3 shadow-[0_18px_48px_rgba(0,0,0,0.16)] dark:shadow-[0_18px_48px_rgba(255,255,255,0.14)]"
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
                              m Presence Check-In
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-tabular text-black/75 dark:text-white/80 mt-0.5">
                            {pendingPresenceCheck.pausedForAfk
                              ? 'Timer auto-paused · Tap to confirm & resume'
                              : pendingPresenceCheck.deferredCompletion
                                ? `Session ready · Confirm within ${pendingPresenceCheck.secondsLeft}s`
                                : `Tap within ${pendingPresenceCheck.secondsLeft}s to stay active`}
                          </div>
                        </div>

                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={handleConfirmPresence}
                          className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white text-xs font-extrabold tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Check className="w-4 h-4" />
                          <span>
                            {pendingPresenceCheck.deferredCompletion
                              ? "I'm Present · Complete"
                              : pendingPresenceCheck.pausedForAfk
                                ? "I'm Present · Resume"
                                : "I'm Present"}
                          </span>
                        </motion.button>
                      </div>

                      {!pendingPresenceCheck.pausedForAfk && (
                        <div className="mt-2.5 h-1.5 w-full rounded-full border border-black dark:border-white overflow-hidden">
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
                  ) : recoveryPromptReason ? (
                    <motion.div
                      key="recovery-guard"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="flex flex-wrap items-center justify-center gap-2.5 px-4 py-2 rounded-xl border-2 border-black dark:border-white bg-white dark:bg-black text-xs"
                    >
                      <span className="font-semibold">
                        {recoveryPromptReason === 'ultradian'
                          ? '90m Ultradian cycle complete. Take a restorative break?'
                          : '3+ deep blocks without recovery. Screen-away break?'}
                      </span>
                      <button
                        type="button"
                        onClick={handleStartRecoveryBreak}
                        className="px-3 py-1.5 rounded-lg border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black font-bold hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer"
                      >
                        10m Recovery
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecoveryPromptReason(null)}
                        className="px-3 py-1.5 rounded-lg border-2 border-black dark:border-white bg-white text-black dark:bg-black dark:text-white font-semibold hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer"
                      >
                        Continue
                      </button>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="action-icons"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16 }}
                      className="w-full flex flex-wrap items-center justify-center gap-2"
                    >
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.94 }}
                        transition={{ duration: 0.14 }}
                        onPointerDown={handleResetPointerDown}
                        onPointerUp={cancelHoldReset}
                        onPointerLeave={cancelHoldReset}
                        onPointerCancel={cancelHoldReset}
                        aria-label={requiresHoldReset ? 'Hold 3 seconds to reset timer' : 'Reset timer'}
                        title={requiresHoldReset ? 'Hold 3s to abandon active focus' : 'Reset'}
                        className="relative overflow-hidden h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-white text-black dark:bg-black dark:text-white hover:bg-black hover:text-white dark:hover:bg-white dark:hover:text-black text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 select-none"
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
                      </motion.button>

                      {/* Priority Quick Add Studied Time */}
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.94 }}
                        transition={{ duration: 0.14 }}
                        onClick={openQuickAddModal}
                        aria-label="Add studied time"
                        title="Log already studied time"
                        className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.12)] dark:shadow-[0_6px_18px_rgba(255,255,255,0.08)]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Time</span>
                      </motion.button>

                      {phase !== 'focus' && (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.94 }}
                          transition={{ duration: 0.14 }}
                          onClick={() => setShowBreathProtocol(true)}
                          className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Wind className="w-3.5 h-3.5" />
                          <span>Box Breath</span>
                        </motion.button>
                      )}

                      {phase === 'focus' && (isRunning || elapsedSeconds > 0) && (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.92 }}
                          transition={{ duration: 0.14 }}
                          onClick={handleLogDistraction}
                          aria-label="Log distraction urge"
                          title="Log distraction urge"
                          className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black text-xs font-bold font-mono-tabular hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <span>Urges: {distractions}</span>
                        </motion.button>
                      )}

                      {timerMode === 'countup' && phase === 'focus' && elapsedSeconds >= 5 && (
                        <>
                          {earnedBreakMinutes >= 1 && (
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.04 }}
                              whileTap={{ scale: 0.94 }}
                              transition={{ duration: 0.14 }}
                              onClick={() => handleFinishCountUp(true)}
                              aria-label="Start earned Flowtime break"
                              title={`Take ${earnedBreakMinutes}m Earned Break`}
                              className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black text-xs font-bold hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Coffee className="w-3.5 h-3.5" />
                              <span>{earnedBreakMinutes}m Break</span>
                            </motion.button>
                          )}
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.92 }}
                            transition={{ duration: 0.14 }}
                            onClick={() => handleFinishCountUp(false)}
                            aria-label="Finish and log focus session"
                            title="Finish & Log Session"
                            className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black text-xs font-bold hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Finish</span>
                          </motion.button>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="text-xs font-semibold tracking-wide text-black/75 dark:text-white/80 select-none text-center">
                  {pendingPresenceCheck
                    ? 'Presence verification active · Tap button above to confirm'
                    : isRunning
                      ? settings.presenceCheckEnabled && phase === 'focus' && !isIgnition
                        ? `Click clock to pause · Check-in every ${settings.presenceIntervalMinutes}m`
                        : 'Click clock to pause'
                      : 'Click clock to start · Swipe dial for modes'}
                </div>
              </div>
            </main>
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
            transition={{ duration: 0.2 }}
            onClick={() => setShowQuickAddTime(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 dark:bg-black/70 backdrop-blur-sm p-3 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border-2 border-black dark:border-white bg-white dark:bg-black text-black dark:text-white p-5 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.3)]"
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

      {/* Guided Break Recovery Protocol Modal (4-4-4-4 Box Breathing + 20-20-20 Eye Relief) */}
      <AnimatePresence>
        {showBreathProtocol && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white/95 dark:bg-black/95 backdrop-blur-md text-black dark:text-white p-6"
          >
            {(() => {
              const cycle = breathTickMs % 16000;
              const stageIdx = Math.floor(cycle / 4000);
              const stageProgress = (cycle % 4000) / 4000;
              const stages = ['Inhale', 'Hold', 'Exhale', 'Hold'] as const;
              const scale =
                stageIdx === 0
                  ? 0.65 + stageProgress * 0.45
                  : stageIdx === 1
                    ? 1.1
                    : stageIdx === 2
                      ? 1.1 - stageProgress * 0.45
                      : 0.65;
              const secLeft = Math.max(1, Math.ceil((4000 - (cycle % 4000)) / 1000));
              return (
                <div className="w-full max-w-sm flex flex-col items-center text-center gap-7">
                  <div className="space-y-1">
                    <div className="text-xs font-bold uppercase tracking-[0.24em] opacity-65">
                      Active Recovery Protocol
                    </div>
                    <h2 className="text-xl font-extrabold tracking-tight">4-4-4-4 Box Breathing</h2>
                  </div>

                  <div className="relative w-52 h-52 flex items-center justify-center">
                    <div
                      className="w-44 h-44 rounded-3xl border-2 border-black dark:border-white flex flex-col items-center justify-center transition-transform duration-150"
                      style={{ transform: `scale(${scale.toFixed(3)})` }}
                    >
                      <span className="text-xl font-extrabold tracking-tight">
                        {stages[stageIdx]}
                      </span>
                      <span className="text-sm font-mono-tabular opacity-75 mt-1">{secLeft}s</span>
                    </div>
                  </div>

                  <p className="text-xs text-black/70 dark:text-white/75 max-w-xs leading-relaxed">
                    20-20-20 Eye Relief: Rest your gaze on an object 20 feet away while breathing smoothly.
                  </p>

                  <button
                    type="button"
                    onClick={() => setShowBreathProtocol(false)}
                    className="px-5 py-2.5 rounded-xl border-2 border-black dark:border-white bg-black text-white dark:bg-white dark:text-black text-xs font-bold hover:bg-white hover:text-black dark:hover:bg-black dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Return to Break Dial
                  </button>
                </div>
              );
            })()}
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
    </div>
    </MotionConfig>
  );
}
