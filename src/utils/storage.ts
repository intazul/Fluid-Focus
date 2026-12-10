import {
  ClockFontStyle,
  ClockFormat,
  DEFAULT_CUSTOM_PRESETS,
  DEFAULT_SETTINGS,
  FlipSkin,
  MonolithRank,
  PhaseType,
  PomodoroSettings,
  SessionRecord,
  ThemeMode,
  TimerMode,
  UrgeBuckets,
  XP_INTERVAL_SECONDS,
  XP_PER_INTERVAL,
  XpState,
} from '../types/pomodoro';

export const STORAGE_KEYS = {
  THEME: 'monolith_pomo_theme',
  SETTINGS: 'monolith_pomo_settings',
  SESSIONS: 'monolith_pomo_sessions',
  INITIALIZED: 'monolith_pomo_initialized',
  LOGS_PURGED: 'monolith_pomo_logs_purged_v1',
  CLOCK_FORMAT: 'monolith_pomo_clock_format',
  TIMER_MODE: 'monolith_pomo_timer_mode',
  XP_STATE: 'monolith_pomo_xp_state',
  SESSION_ANCHOR: 'monolith_pomo_session_anchor',
  RESUME_CUE: 'monolith_pomo_resume_cue',
  ACTIVE_TIMER: 'monolith_pomo_active_timer_v1',
} as const;

const CHANNEL_NAME = 'monolith_pomodoro_sync';

export function broadcastStateChange(): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'SYNC', at: Date.now() });
      ch.close();
    }
  } catch {
    // ignore
  }
}

export function subscribeCrossTabSync(onSync: () => void): () => void {
  const handleStorage = () => onSync();
  window.addEventListener('storage', handleStorage);

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = () => onSync();
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      channel.close();
    }
  };
}

export const MONOLITH_RANKS: MonolithRank[] = [
  { name: 'Initiate', tier: 1, minXp: 0, nextXp: 50 },
  { name: 'Craftsman', tier: 2, minXp: 50, nextXp: 150 },
  { name: 'Architect', tier: 3, minXp: 150, nextXp: 350 },
  { name: 'Warden', tier: 4, minXp: 350, nextXp: 700 },
  { name: 'Sovereign', tier: 5, minXp: 700, nextXp: null },
];

export function getMonolithRank(totalXp: number): MonolithRank {
  for (let i = MONOLITH_RANKS.length - 1; i >= 0; i--) {
    if (totalXp >= MONOLITH_RANKS[i].minXp) {
      return MONOLITH_RANKS[i];
    }
  }
  return MONOLITH_RANKS[0];
}

export function computePeakFocusHour(sessions: SessionRecord[]): number | null {
  const focusList = sessions.filter((s) => s.type === 'focus');
  if (focusList.length < 3) return null;
  const hourBuckets = Array.from({ length: 24 }, () => 0);
  focusList.forEach((s) => {
    const hr = new Date(s.completedAt).getHours();
    hourBuckets[hr] += s.durationSeconds / 60;
  });
  let peakHour: number | null = null;
  let maxMin = 0;
  hourBuckets.forEach((mins, hr) => {
    if (mins > maxMin) {
      maxMin = mins;
      peakHour = hr;
    }
  });
  return peakHour;
}

export function isWithinPeakWindow(peakHour: number | null, date = new Date()): boolean {
  if (peakHour === null) return false;
  const hr = date.getHours();
  const diff = Math.abs(hr - peakHour);
  return diff <= 1 || diff >= 23;
}

export function deriveXpFromSessions(sessions: SessionRecord[]): XpState {
  const totalFocusSec = sessions
    .filter((s) => s.type === 'focus')
    .reduce((sum, s) => sum + s.durationSeconds, 0);
  const completedMilestones = Math.floor(totalFocusSec / XP_INTERVAL_SECONDS);
  return {
    totalXp: completedMilestones * XP_PER_INTERVAL,
    carryFocusSeconds: totalFocusSec % XP_INTERVAL_SECONDS,
    shieldedDayKeys: [],
  };
}

export function loadXpState(fallbackSessions: SessionRecord[]): XpState {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.XP_STATE);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<XpState>;
      if (typeof parsed.totalXp === 'number' && typeof parsed.carryFocusSeconds === 'number') {
        return {
          totalXp: Math.max(0, parsed.totalXp),
          carryFocusSeconds: Math.max(0, parsed.carryFocusSeconds % XP_INTERVAL_SECONDS),
          shieldedDayKeys: Array.isArray(parsed.shieldedDayKeys) ? parsed.shieldedDayKeys : [],
        };
      }
    }
  } catch {
    // ignore
  }
  const derived = deriveXpFromSessions(fallbackSessions);
  saveXpState(derived);
  return derived;
}

export function saveXpState(xpState: XpState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.XP_STATE, JSON.stringify(xpState));
    broadcastStateChange();
  } catch {
    // ignore
  }
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved === 'light' || saved === 'dark' || saved === 'eink') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
    broadcastStateChange();
  } catch {
    // ignore
  }
}

export function clampPresenceMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 30;
  return Math.max(30, Math.min(240, Math.round(minutes)));
}

export function loadSettings(): PomodoroSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PomodoroSettings> & { smoothSweep?: boolean };
      const migratedSweep =
        parsed.sweepMode ??
        (typeof parsed.smoothSweep === 'boolean'
          ? parsed.smoothSweep
            ? 'smooth'
            : 'tick'
          : DEFAULT_SETTINGS.sweepMode);
      const customPresets =
        Array.isArray(parsed.customPresets) && parsed.customPresets.length > 0
          ? parsed.customPresets
          : DEFAULT_CUSTOM_PRESETS;
      const validSkins: FlipSkin[] = [
        'obsidian',
        'monolith',
        'braun',
        'amber',
        'phosphor',
        'cobalt',
        'crimson',
        'matcha',
        'terracotta',
        'indigo',
        'sakura',
        'nordic',
      ];
      const validFonts: ClockFontStyle[] = [
        'classic',
        'rounded',
        'geometric',
        'condensed',
        'editorial',
        'mono',
      ];
      const merged = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        sweepMode: migratedSweep,
        flipSkin: validSkins.includes(parsed.flipSkin as FlipSkin)
          ? (parsed.flipSkin as FlipSkin)
          : DEFAULT_SETTINGS.flipSkin,
        clockFont: validFonts.includes(parsed.clockFont as ClockFontStyle)
          ? (parsed.clockFont as ClockFontStyle)
          : DEFAULT_SETTINGS.clockFont,
        customPresets,
      };
      return {
        ...merged,
        presenceIntervalMinutes: clampPresenceMinutes(merged.presenceIntervalMinutes),
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: PomodoroSettings): void {
  try {
    const sanitized: PomodoroSettings = {
      ...settings,
      presenceIntervalMinutes: clampPresenceMinutes(settings.presenceIntervalMinutes),
    };
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(sanitized));
    broadcastStateChange();
  } catch {
    // ignore
  }
}

const VALID_CLOCK_FORMATS: ClockFormat[] = [
  'digital',
  'both',
  'analogue',
  'splitflap',
  'flipcard',
  'chronograph',
  'eclipse',
  'orbital',
];

export function loadClockFormat(): ClockFormat {
  try {
    const migrated = localStorage.getItem('monolith_pomo_v3_flip_dashboard');
    if (!migrated) {
      localStorage.setItem('monolith_pomo_v3_flip_dashboard', '1');
      localStorage.setItem(STORAGE_KEYS.CLOCK_FORMAT, 'flipcard');
      return 'flipcard';
    }
    const raw = localStorage.getItem(STORAGE_KEYS.CLOCK_FORMAT);
    if (raw && (VALID_CLOCK_FORMATS as string[]).includes(raw)) {
      return raw as ClockFormat;
    }
  } catch {
    // ignore
  }
  return 'flipcard';
}

export function saveClockFormat(format: ClockFormat): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CLOCK_FORMAT, format);
    broadcastStateChange();
  } catch {
    // ignore
  }
}

export function loadTimerMode(): TimerMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TIMER_MODE);
    if (raw === 'countdown' || raw === 'countup') return raw;
  } catch {
    // ignore
  }
  return 'countdown';
}

export function saveTimerMode(mode: TimerMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.TIMER_MODE, mode);
    broadcastStateChange();
  } catch {
    // ignore
  }
}

export function loadSessionAnchor(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.SESSION_ANCHOR) ?? '';
  } catch {
    return '';
  }
}

export function saveSessionAnchor(anchor: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SESSION_ANCHOR, anchor);
    broadcastStateChange();
  } catch {
    // ignore
  }
}

export function loadResumeCue(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.RESUME_CUE) ?? '';
  } catch {
    return '';
  }
}

export function saveResumeCue(cue: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.RESUME_CUE, cue);
    broadcastStateChange();
  } catch {
    // ignore
  }
}

export function loadSessions(): SessionRecord[] {
  try {
    const purged = localStorage.getItem(STORAGE_KEYS.LOGS_PURGED);
    if (!purged) {
      localStorage.setItem(STORAGE_KEYS.LOGS_PURGED, 'true');
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify([]));
      localStorage.setItem(
        STORAGE_KEYS.XP_STATE,
        JSON.stringify({ totalXp: 0, carryFocusSeconds: 0, shieldedDayKeys: [] }),
      );
      return [];
    }
    const raw = localStorage.getItem(STORAGE_KEYS.SESSIONS);
    if (raw) {
      return JSON.parse(raw) as SessionRecord[];
    }
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify([]));
  } catch {
    // ignore
  }
  return [];
}

export function saveSessions(sessions: SessionRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessions));
    broadcastStateChange();
  } catch {
    // ignore
  }
}

export interface BackupImportResult {
  theme?: ThemeMode;
  clockFormat?: ClockFormat;
  settings?: PomodoroSettings;
  sessions?: SessionRecord[];
  xpState?: XpState;
}

export function parseBackupJson(rawText: string): BackupImportResult | null {
  try {
    const parsed = JSON.parse(rawText) as {
      theme?: unknown;
      clockFormat?: unknown;
      settings?: Partial<PomodoroSettings>;
      sessions?: unknown;
      xpState?: Partial<XpState>;
    };
    if (!parsed || typeof parsed !== 'object') return null;

    const result: BackupImportResult = {};
    if (parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'eink') {
      result.theme = parsed.theme;
    }
    if (
      typeof parsed.clockFormat === 'string' &&
      (VALID_CLOCK_FORMATS as string[]).includes(parsed.clockFormat)
    ) {
      result.clockFormat = parsed.clockFormat as ClockFormat;
    }
    if (parsed.settings && typeof parsed.settings === 'object') {
      const validSkins: FlipSkin[] = [
        'obsidian',
        'monolith',
        'braun',
        'amber',
        'phosphor',
        'cobalt',
        'crimson',
        'matcha',
        'terracotta',
        'indigo',
        'sakura',
        'nordic',
      ];
      const validFonts: ClockFontStyle[] = [
        'classic',
        'rounded',
        'geometric',
        'condensed',
        'editorial',
        'mono',
      ];
      result.settings = {
        ...DEFAULT_SETTINGS,
        ...parsed.settings,
        flipSkin: validSkins.includes(parsed.settings.flipSkin as FlipSkin)
          ? (parsed.settings.flipSkin as FlipSkin)
          : DEFAULT_SETTINGS.flipSkin,
        clockFont: validFonts.includes(parsed.settings.clockFont as ClockFontStyle)
          ? (parsed.settings.clockFont as ClockFontStyle)
          : DEFAULT_SETTINGS.clockFont,
        presenceIntervalMinutes: clampPresenceMinutes(
          Number(parsed.settings.presenceIntervalMinutes ?? DEFAULT_SETTINGS.presenceIntervalMinutes),
        ),
      };
    }
    if (Array.isArray(parsed.sessions)) {
      result.sessions = parsed.sessions.filter(
        (s): s is SessionRecord =>
          Boolean(s) &&
          typeof s === 'object' &&
          typeof (s as SessionRecord).id === 'string' &&
          ((s as SessionRecord).type === 'focus' || (s as SessionRecord).type === 'break') &&
          typeof (s as SessionRecord).durationSeconds === 'number' &&
          typeof (s as SessionRecord).completedAt === 'string',
      );
    }
    if (
      parsed.xpState &&
      typeof parsed.xpState.totalXp === 'number' &&
      typeof parsed.xpState.carryFocusSeconds === 'number'
    ) {
      result.xpState = {
        totalXp: Math.max(0, parsed.xpState.totalXp),
        carryFocusSeconds: Math.max(0, parsed.xpState.carryFocusSeconds % XP_INTERVAL_SECONDS),
        shieldedDayKeys: Array.isArray(parsed.xpState.shieldedDayKeys)
          ? parsed.xpState.shieldedDayKeys
          : [],
      };
    }
    return result;
  } catch {
    return null;
  }
}

export interface ActiveTimerSnapshot {
  isRunning: boolean;
  phase: PhaseType;
  timerMode: TimerMode;
  isIgnition: boolean;
  completedRounds: number;
  consecutiveFocusBlocks: number;
  customBreakSeconds: number | null;
  baseElapsedSeconds: number;
  runStartEpochMs: number | null;
  baseUltradianSeconds: number;
  ignitionBonusSeconds: number;
  distractions: number;
  urgeBuckets: UrgeBuckets;
  sessionXp: number;
  lastPromptedCheckpoint: number;
  presenceConfirmed: number;
  presenceMissed: number;
  savedAtEpochMs: number;
}

export function loadActiveTimerSnapshot(): ActiveTimerSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ACTIVE_TIMER);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveTimerSnapshot>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.baseElapsedSeconds !== 'number' ||
      typeof parsed.savedAtEpochMs !== 'number'
    ) {
      return null;
    }
    // Discard stale snapshots older than 18 hours
    if (Date.now() - parsed.savedAtEpochMs > 18 * 3600 * 1000) {
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_TIMER);
      return null;
    }
    const phase: PhaseType =
      parsed.phase === 'shortBreak' || parsed.phase === 'longBreak' ? parsed.phase : 'focus';
    const timerMode: TimerMode = parsed.timerMode === 'countup' ? 'countup' : 'countdown';
    return {
      isRunning: Boolean(parsed.isRunning),
      phase,
      timerMode,
      isIgnition: Boolean(parsed.isIgnition),
      completedRounds: Math.max(0, Math.floor(parsed.completedRounds ?? 0)),
      consecutiveFocusBlocks: Math.max(0, Math.floor(parsed.consecutiveFocusBlocks ?? 0)),
      customBreakSeconds:
        typeof parsed.customBreakSeconds === 'number' ? parsed.customBreakSeconds : null,
      baseElapsedSeconds: Math.max(0, parsed.baseElapsedSeconds),
      runStartEpochMs: typeof parsed.runStartEpochMs === 'number' ? parsed.runStartEpochMs : null,
      baseUltradianSeconds: Math.max(0, parsed.baseUltradianSeconds ?? 0),
      ignitionBonusSeconds: Math.max(0, parsed.ignitionBonusSeconds ?? 0),
      distractions: Math.max(0, Math.floor(parsed.distractions ?? 0)),
      urgeBuckets: parsed.urgeBuckets ?? { early: 0, mid: 0, late: 0 },
      sessionXp: Math.max(0, parsed.sessionXp ?? 0),
      lastPromptedCheckpoint: Math.max(0, parsed.lastPromptedCheckpoint ?? 0),
      presenceConfirmed: Math.max(0, parsed.presenceConfirmed ?? 0),
      presenceMissed: Math.max(0, parsed.presenceMissed ?? 0),
      savedAtEpochMs: parsed.savedAtEpochMs,
    };
  } catch {
    return null;
  }
}

export function saveActiveTimerSnapshot(snapshot: ActiveTimerSnapshot): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_TIMER, JSON.stringify(snapshot));
  } catch {
    // ignore
  }
}

export function clearActiveTimerSnapshot(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_TIMER);
  } catch {
    // ignore
  }
}
