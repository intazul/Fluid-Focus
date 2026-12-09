import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { ClockFormat, PhaseType, ThemeMode, TimerMode } from '../types/pomodoro';

interface ClockDisplayProps {
  format: ClockFormat;
  onChangeFormat?: (format: ClockFormat) => void;
  mode: TimerMode;
  phase: PhaseType;
  theme: ThemeMode;
  isRunning: boolean;
  isIgnition: boolean;
  onToggleRun: () => void;
  resetNonce: number;
  displaySeconds: number;
  elapsedSeconds: number;
  fractionalSeconds: number;
  progress: number; // 0..1
  ultradianProgress: number; // 0..1 toward 90m cycle
  dailyGoalProgressPct: number; // 0..100
  completedRounds: number;
  longBreakInterval: number;
  countUpTargetMinutes: number;
  earnedBreakMinutes: number;
  distractions: number;
  graceSecondsRemaining: number | null;
  isPeakWindow: boolean;
  adaptiveLadderActive: boolean;
  bubblesEnabled: boolean;
  showDialCaption: boolean;
  breathingPacerEnabled: boolean;
  microMovementEnabled: boolean;
  ultradianTrackerEnabled: boolean;
  eclipseModeEnabled: boolean;
  milestoneRipplesEnabled: boolean;
  presencePending: boolean;
  presenceConfirmedCount: number;
  isOledDimmed?: boolean;
  onMilestoneQuarter?: (quarterIndex: number) => void;
}

const MICRO_MOVEMENT_PROMPTS = [
  'Neck Roll & Jaw Drop · 60s',
  '20-20-20 Distant Focal Gaze',
  'Wrist & Forearm Stretch · 60s',
  'Stand, Shoulder Roll & Hydrate',
];

const CX = 250;
const CY = 250;
const INNER_DIAL_R = 168;
const PROGRESS_RING_R = 200;
const ULTRADIAN_RING_R = 216;
const HALO_RING_R = 234;

const FORMAT_ORDER: ClockFormat[] = [
  'digital',
  'both',
  'analogue',
  'orbital',
  'splitflap',
  'chronograph',
  'eclipse',
];

const FORMAT_LABELS: Record<ClockFormat, string> = {
  digital: 'Digital',
  both: 'Hybrid Wave',
  analogue: 'Tourbillon',
  orbital: 'Orbital',
  splitflap: 'Split-Flap',
  chronograph: 'Chronograph',
  eclipse: 'Eclipse',
};

function formatDigits(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatClockMinutes(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  if (rounded < 60) return `${rounded}m`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function RollingDigitText({
  digits,
  className,
}: {
  digits: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center ${className ?? ''}`}
      style={{ fontVariantNumeric: 'tabular-nums', fontFeatureSettings: '"tnum" 1' }}
    >
      {digits.split('').map((ch, idx) => {
        if (ch === ':') {
          return (
            <span
              key={`sep-${idx}`}
              className="inline-flex items-center justify-center w-[0.34em] opacity-80 -translate-y-[0.04em]"
            >
              :
            </span>
          );
        }
        return (
          <span
            key={`slot-${idx}`}
            className="relative inline-flex items-center justify-center w-[0.6em] h-[1.06em] overflow-hidden"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={`${idx}-${ch}`}
                initial={{ y: '38%', opacity: 0 }}
                animate={{ y: '0%', opacity: 1 }}
                exit={{ y: '-38%', opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="inline-block will-change-transform"
              >
                {ch}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
    </span>
  );
}

function SplitFlapText({
  digits,
  isLongFormat,
  isDark,
}: {
  digits: string;
  isLongFormat: boolean;
  isDark: boolean;
}) {
  const tileSize = isLongFormat
    ? 'w-[2.65rem] h-[4.1rem] sm:w-[4.1rem] sm:h-[6.2rem] md:w-[4.8rem] md:h-[7.2rem] text-[2.6rem] sm:text-[4rem] md:text-[4.8rem]'
    : 'w-[3.5rem] h-[5.3rem] sm:w-[5.25rem] sm:h-[7.8rem] md:w-[6.1rem] md:h-[9rem] text-[3.4rem] sm:text-[5.2rem] md:text-[6rem]';

  return (
    <div
      className="inline-flex items-center justify-center gap-1 sm:gap-2"
      style={{ perspective: '900px', fontVariantNumeric: 'tabular-nums' }}
    >
      {digits.split('').map((ch, idx) => {
        if (ch === ':') {
          return (
            <div
              key={`flap-sep-${idx}`}
              className="flex flex-col items-center justify-center gap-2.5 sm:gap-3.5 px-0.5 sm:px-1"
            >
              <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-current opacity-85" />
              <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-current opacity-85" />
            </div>
          );
        }

        return (
          <div
            key={`flap-slot-${idx}`}
            className={`relative ${tileSize} rounded-xl sm:rounded-2xl border-2 border-black dark:border-white overflow-hidden flex items-center justify-center font-mono-tabular font-extrabold leading-none shadow-[0_10px_24px_rgba(0,0,0,0.12)] dark:shadow-[0_10px_24px_rgba(255,255,255,0.08)] ${
              isDark ? 'bg-white text-black' : 'bg-black text-white'
            }`}
          >
            {/* Subtle top/bottom mechanical shading */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-black/5 dark:bg-black/5"
            />
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={`flap-${idx}-${ch}`}
                initial={{ rotateX: -72, opacity: 0.25, scale: 0.96 }}
                animate={{ rotateX: 0, opacity: 1, scale: 1 }}
                exit={{ rotateX: 72, opacity: 0.15, scale: 0.96 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 inline-block origin-center will-change-transform"
              >
                {ch}
              </motion.span>
            </AnimatePresence>
            {/* Center Mechanical Split-Flap Shutter Crease & Hinge Notches */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] z-20 ${
                isDark ? 'bg-black/85' : 'bg-white/85'
              }`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 w-1 h-2.5 rounded-r-sm z-20 ${
                isDark ? 'bg-black' : 'bg-white'
              }`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-1 h-2.5 rounded-l-sm z-20 ${
                isDark ? 'bg-black' : 'bg-white'
              }`}
            />
          </div>
        );
      })}
    </div>
  );
}

function getPhaseLabel(
  mode: TimerMode,
  phase: PhaseType,
  isIgnition: boolean,
  adaptiveLadderActive: boolean,
): string {
  if (isIgnition) return '5-Min Ignition';
  if (mode === 'countup') {
    return phase === 'focus' ? 'Open Focus' : phase === 'shortBreak' ? 'Earned Break' : 'Long Break';
  }
  if (phase === 'focus') return adaptiveLadderActive ? 'Adaptive Ladder' : 'Focus';
  if (phase === 'shortBreak') return 'Short Break';
  return 'Long Break';
}

function buildWaveGeometry(
  baseY: number,
  phaseA: number,
  phaseB: number,
  amp1: number,
  amp2: number,
  sloshTilt: number,
): { areaPath: string; surfacePath: string } {
  const startX = CX - INNER_DIAL_R - 6;
  const endX = CX + INNER_DIAL_R + 6;
  const bottomY = CY + INNER_DIAL_R + 12;
  const width = endX - startX;
  const surfacePoints: string[] = [];
  const step = 4;

  for (let x = startX; x <= endX; x += step) {
    const nx = ((x - startX) / width) * Math.PI * 2 * 1.45;
    const normX = (x - CX) / (width / 2);
    const y =
      baseY +
      normX * sloshTilt +
      Math.sin(nx + phaseA) * amp1 +
      Math.cos(nx * 1.65 - phaseB) * amp2 +
      Math.sin(nx * 2.35 + phaseA * 0.7) * (amp2 * 0.45);
    surfacePoints.push(`${x === startX ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }

  const surfacePath = surfacePoints.join(' ');
  const areaPath = `${surfacePath} L${endX},${bottomY} L${startX},${bottomY} Z`;
  return { areaPath, surfacePath };
}

interface BubbleParticle {
  x: number;
  y: number;
  r: number;
  speed: number;
  driftPhase: number;
}

function createInitialBubbles(): BubbleParticle[] {
  return [
    { x: 164, y: 372, r: 1.6, speed: 24, driftPhase: 0.4 },
    { x: 202, y: 332, r: 2.1, speed: 30, driftPhase: 1.7 },
    { x: 242, y: 386, r: 1.4, speed: 21, driftPhase: 2.9 },
    { x: 282, y: 344, r: 1.8, speed: 27, driftPhase: 4.1 },
    { x: 318, y: 374, r: 1.5, speed: 23, driftPhase: 5.2 },
    { x: 224, y: 272, r: 1.7, speed: 26, driftPhase: 3.4 },
    { x: 270, y: 294, r: 1.3, speed: 19, driftPhase: 0.9 },
  ];
}

interface ClockLayerProps {
  format: 'analogue' | 'both' | 'chronograph' | 'eclipse' | 'orbital';
  ink: string;
  invertedInk: string;
  digits: string;
  isLongFormat: boolean;
  isRunning: boolean;
  fractionalSeconds: number;
  phaseLabel: string;
  subCaption: string;
  percentageText: string;
  showDialCaption: boolean;
  secondAngle: number;
  minuteAngle: number;
  dialRotationAngle: number;
  radialPulseScale: number;
  completedRounds: number;
  longBreakInterval: number;
  clampedProgress: number;
  clampedUltradian: number;
  dailyGoalProgressPct: number;
  minimalTicks: Array<{
    i: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isMajor: boolean;
  }>;
}

function ClockFaceLayer({
  format,
  ink,
  invertedInk,
  digits,
  isLongFormat,
  isRunning,
  fractionalSeconds,
  phaseLabel,
  subCaption,
  percentageText,
  showDialCaption,
  secondAngle,
  minuteAngle,
  dialRotationAngle,
  radialPulseScale,
  completedRounds,
  longBreakInterval,
  clampedProgress,
  clampedUltradian,
  dailyGoalProgressPct,
  minimalTicks,
}: ClockLayerProps) {
  const activeRound = (completedRounds % longBreakInterval) + 1;
  const dotCount = Math.min(8, Math.max(2, longBreakInterval));

  if (format === 'orbital') {
    const orbitTilt1 = ((fractionalSeconds % 120) / 120) * 360;
    const orbitTilt2 = -((fractionalSeconds % 90) / 90) * 360 + 45;
    const secRad = ((secondAngle - 90) * Math.PI) / 180;
    const moonR = 132;
    const moonX = CX + Math.cos(secRad) * moonR;
    const moonY = CY + Math.sin(secRad) * moonR;
    const trailRad = ((secondAngle - 118) * Math.PI) / 180;
    const trailX = CX + Math.cos(trailRad) * moonR;
    const trailY = CY + Math.sin(trailRad) * moonR;

    return (
      <g>
        {/* Celestial Compass Degree Hairlines */}
        {Array.from({ length: 24 }, (_, idx) => {
          const rad = ((idx * 15 - 90) * Math.PI) / 180;
          const isMajor = idx % 6 === 0;
          const r1 = INNER_DIAL_R - (isMajor ? 16 : 9);
          const r2 = INNER_DIAL_R - 3;
          return (
            <line
              key={`orb-tick-${idx}`}
              x1={CX + Math.cos(rad) * r1}
              y1={CY + Math.sin(rad) * r1}
              x2={CX + Math.cos(rad) * r2}
              y2={CY + Math.sin(rad) * r2}
              stroke={ink}
              strokeWidth={isMajor ? 2.2 : 1}
              strokeOpacity={isMajor ? 0.85 : 0.35}
              strokeLinecap="round"
            />
          );
        })}

        {/* Rotating Counter-Harmonic Astrolabe Ellipses */}
        <g transform={`rotate(${orbitTilt1} ${CX} ${CY})`}>
          <ellipse
            cx={CX}
            cy={CY}
            rx="144"
            ry="66"
            fill="none"
            stroke={ink}
            strokeOpacity="0.24"
            strokeWidth="1.2"
          />
          <circle cx={CX + 144} cy={CY} r="3.4" fill={ink} fillOpacity="0.85" />
        </g>

        <g transform={`rotate(${orbitTilt2} ${CX} ${CY})`}>
          <ellipse
            cx={CX}
            cy={CY}
            rx="144"
            ry="66"
            fill="none"
            stroke={ink}
            strokeOpacity="0.18"
            strokeWidth="1"
            strokeDasharray="3 7"
          />
          <circle cx={CX - 144} cy={CY} r="2.6" fill={ink} fillOpacity="0.7" />
        </g>

        {/* Orbiting Seconds Meridian Ring & Satellite */}
        <circle
          cx={CX}
          cy={CY}
          r={moonR}
          fill="none"
          stroke={ink}
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <path
          d={`M${trailX.toFixed(1)},${trailY.toFixed(1)} A${moonR},${moonR} 0 0,1 ${moonX.toFixed(1)},${moonY.toFixed(1)}`}
          fill="none"
          stroke={ink}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
        <circle cx={moonX} cy={moonY} r="5.5" fill={ink} />
        <circle cx={moonX} cy={moonY} r="2" fill={invertedInk} />

        {/* Central Guilloché Monolith Medallion */}
        <circle
          cx={CX}
          cy={CY}
          r="92"
          fill={invertedInk}
          fillOpacity="0.92"
          stroke={ink}
          strokeWidth="2"
          strokeOpacity="0.85"
        />
        <circle
          cx={CX}
          cy={CY}
          r="84"
          fill="none"
          stroke={ink}
          strokeWidth="0.9"
          strokeOpacity="0.24"
          strokeDasharray="2 5"
        />

        {showDialCaption && (
          <text
            x={CX}
            y={CY - 44}
            textAnchor="middle"
            dominantBaseline="central"
            fill={ink}
            fillOpacity="0.8"
            fontSize="10.5"
            fontWeight="700"
            letterSpacing="2.2"
            fontFamily="var(--font-sans)"
          >
            {phaseLabel.toUpperCase()}
          </text>
        )}

        <text
          x={CX}
          y={CY - 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill={ink}
          fontSize={isLongFormat ? 34 : 52}
          fontWeight="800"
          fontFamily="var(--font-mono)"
          style={{ fontVariantNumeric: 'tabular-nums', fontFeatureSettings: '"tnum" 1' }}
        >
          {digits}
        </text>

        {showDialCaption && (
          <text
            x={CX}
            y={CY + 36}
            textAnchor="middle"
            dominantBaseline="central"
            fill={ink}
            fillOpacity="0.78"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="var(--font-sans)"
          >
            {percentageText}
          </text>
        )}

        <g>
          {Array.from({ length: dotCount }, (_, idx) => {
            const spacing = 10;
            const totalW = (dotCount - 1) * spacing;
            const cx = CX - totalW / 2 + idx * spacing;
            const filled = idx < activeRound;
            return (
              <circle
                key={`orb-dot-${idx}`}
                cx={cx}
                cy={CY + 56}
                r={filled ? 2.6 : 1.9}
                fill={filled ? ink : 'none'}
                stroke={ink}
                strokeWidth="1.2"
                strokeOpacity={filled ? 0.95 : 0.45}
              />
            );
          })}
        </g>
      </g>
    );
  }

  if (format === 'eclipse') {
    const discR = 106;
    const shadowOffsetX = (0.5 - clampedProgress) * 180;
    return (
      <g>
        {/* 24 Corona Solar Horizon Rays */}
        {Array.from({ length: 24 }, (_, idx) => {
          const rad = ((idx * 15 - 90) * Math.PI) / 180;
          const isCardinal = idx % 6 === 0;
          const r1 = discR + 6;
          const r2 = discR + (isCardinal ? 20 : idx % 2 === 0 ? 14 : 10);
          return (
            <line
              key={`corona-${idx}`}
              x1={CX + Math.cos(rad) * r1}
              y1={CY - 8 + Math.sin(rad) * r1}
              x2={CX + Math.cos(rad) * r2}
              y2={CY - 8 + Math.sin(rad) * r2}
              stroke={ink}
              strokeWidth={isCardinal ? 2 : 1}
              strokeOpacity={isCardinal ? 0.65 : 0.28}
              strokeLinecap="round"
            />
          );
        })}
        <circle
          cx={CX}
          cy={CY - 8}
          r={discR + 8}
          fill="none"
          stroke={ink}
          strokeOpacity="0.18"
          strokeWidth="1"
          strokeDasharray="2 8"
        />
        <circle cx={CX} cy={CY - 8} r={discR} fill={ink} fillOpacity="0.1" stroke={ink} strokeWidth="1.8" />
        <g clipPath="url(#eclipse-disc-clip)">
          <circle cx={CX + shadowOffsetX} cy={CY - 8} r={discR - 1} fill={ink} fillOpacity="0.93" />
        </g>
        <text
          x={CX}
          y={CY - 8}
          textAnchor="middle"
          dominantBaseline="central"
          fill={clampedProgress > 0.25 && clampedProgress < 0.75 ? invertedInk : ink}
          fontSize={isLongFormat ? 34 : 52}
          fontWeight="800"
          fontFamily="var(--font-mono)"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {digits}
        </text>
        {showDialCaption && (
          <text
            x={CX}
            y={CY + 124}
            textAnchor="middle"
            dominantBaseline="central"
            fill={ink}
            fillOpacity="0.88"
            fontSize="11.5"
            fontWeight="700"
            letterSpacing="2"
            fontFamily="var(--font-sans)"
          >
            {`${phaseLabel.toUpperCase()} · ${percentageText}`}
          </text>
        )}
      </g>
    );
  }

  if (format === 'chronograph') {
    const goalAngle = (Math.min(100, dailyGoalProgressPct) / 100) * 360;
    const ultraAngle = clampedUltradian * 360;
    const leftSubX = CX - 66;
    const rightSubX = CX + 66;
    const subY = CY - 24;

    return (
      <g>
        {/* Outer chronograph 12-marker bezel */}
        {minimalTicks.map((t) => (
          <line
            key={t.i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={ink}
            strokeWidth={t.isMajor ? 2.6 : 1.3}
            strokeOpacity={t.isMajor ? 0.9 : 0.4}
            strokeLinecap="round"
          />
        ))}

        {/* Top Chronograph Header */}
        {showDialCaption && (
          <text
            x={CX}
            y={CY - 102}
            textAnchor="middle"
            dominantBaseline="central"
            fill={ink}
            fillOpacity="0.85"
            fontSize="11.5"
            fontWeight="700"
            letterSpacing="2.4"
            fontFamily="var(--font-sans)"
          >
            {phaseLabel.toUpperCase()}
          </text>
        )}

        {/* Left Sub-Dial: Daily Goal % */}
        <g>
          <circle
            cx={leftSubX}
            cy={subY}
            r="42"
            fill="none"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="1.4"
          />
          {[0, 90, 180, 270].map((deg) => {
            const rad = ((deg - 90) * Math.PI) / 180;
            return (
              <line
                key={`ls-${deg}`}
                x1={leftSubX + Math.cos(rad) * 34}
                y1={subY + Math.sin(rad) * 34}
                x2={leftSubX + Math.cos(rad) * 40}
                y2={subY + Math.sin(rad) * 40}
                stroke={ink}
                strokeWidth="1.5"
              />
            );
          })}
          <g transform={`rotate(${goalAngle} ${leftSubX} ${subY})`}>
            <line
              x1={leftSubX}
              y1={subY + 6}
              x2={leftSubX}
              y2={subY - 31}
              stroke={ink}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
          <circle cx={leftSubX} cy={subY} r="3.2" fill={ink} />
          <text
            x={leftSubX}
            y={subY + 20}
            textAnchor="middle"
            fill={ink}
            fontSize="9.5"
            fontWeight="700"
            fontFamily="var(--font-mono)"
          >
            {`${dailyGoalProgressPct}%`}
          </text>
          <text
            x={leftSubX}
            y={subY + 54}
            textAnchor="middle"
            fill={ink}
            fillOpacity="0.65"
            fontSize="8.5"
            fontWeight="700"
            letterSpacing="1.2"
          >
            GOAL
          </text>
        </g>

        {/* Right Sub-Dial: Ultradian 90m Energy */}
        <g>
          <circle
            cx={rightSubX}
            cy={subY}
            r="42"
            fill="none"
            stroke={ink}
            strokeOpacity="0.3"
            strokeWidth="1.4"
          />
          {[0, 90, 180, 270].map((deg) => {
            const rad = ((deg - 90) * Math.PI) / 180;
            return (
              <line
                key={`rs-${deg}`}
                x1={rightSubX + Math.cos(rad) * 34}
                y1={subY + Math.sin(rad) * 34}
                x2={rightSubX + Math.cos(rad) * 40}
                y2={subY + Math.sin(rad) * 40}
                stroke={ink}
                strokeWidth="1.5"
              />
            );
          })}
          <g transform={`rotate(${ultraAngle} ${rightSubX} ${subY})`}>
            <line
              x1={rightSubX}
              y1={subY + 6}
              x2={rightSubX}
              y2={subY - 31}
              stroke={ink}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
          <circle cx={rightSubX} cy={subY} r="3.2" fill={ink} />
          <text
            x={rightSubX}
            y={subY + 20}
            textAnchor="middle"
            fill={ink}
            fontSize="9.5"
            fontWeight="700"
            fontFamily="var(--font-mono)"
          >
            {`${Math.round(clampedUltradian * 90)}m`}
          </text>
          <text
            x={rightSubX}
            y={subY + 54}
            textAnchor="middle"
            fill={ink}
            fillOpacity="0.65"
            fontSize="8.5"
            fontWeight="700"
            letterSpacing="1.2"
          >
            CYCLE
          </text>
        </g>

        {/* 6 o'clock Digital Chronometer Aperture */}
        <rect
          x={CX - 78}
          y={CY + 48}
          width="156"
          height="50"
          rx="10"
          fill="none"
          stroke={ink}
          strokeWidth="1.8"
          strokeOpacity="0.75"
        />
        <text
          x={CX}
          y={CY + 74}
          textAnchor="middle"
          dominantBaseline="central"
          fill={ink}
          fontSize={isLongFormat ? 24 : 33}
          fontWeight="800"
          fontFamily="var(--font-mono)"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {digits}
        </text>

        {/* Full Sweep Chronograph Hand */}
        <g transform={`rotate(${secondAngle} ${CX} ${CY})`}>
          <line
            x1={CX}
            y1={CY + 24}
            x2={CX}
            y2={CY - 146}
            stroke={ink}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx={CX} cy={CY - 146} r="3.6" fill={ink} />
        </g>
        <circle cx={CX} cy={CY} r="5.5" fill={ink} />
        <circle cx={CX} cy={CY} r="2" fill={invertedInk} />
      </g>
    );
  }

  if (format === 'analogue') {
    const balanceAngle = isRunning ? Math.sin(fractionalSeconds * Math.PI * 2) * 32 : 0;
    const wheelY = CY + 62;
    return (
      <g>
        <g transform={`rotate(${dialRotationAngle * 0.25} ${CX} ${CY})`}>
          <g
            transform={`translate(${CX} ${CY}) scale(${radialPulseScale}) translate(${-CX} ${-CY})`}
            style={{ transition: 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          >
            {minimalTicks.map((t) => (
              <line
                key={t.i}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={ink}
                strokeWidth={t.isMajor ? 3 : 1.6}
                strokeOpacity={t.isMajor ? 0.95 : 0.55}
                strokeLinecap="round"
              />
            ))}
          </g>
        </g>

        <g transform={`rotate(${-dialRotationAngle * 0.5} ${CX} ${CY})`}>
          <circle
            cx={CX}
            cy={CY}
            r="118"
            fill="none"
            stroke={ink}
            strokeOpacity="0.22"
            strokeWidth="1"
            strokeDasharray="2 10"
          />
          <circle
            cx={CX}
            cy={CY}
            r="84"
            fill="none"
            stroke={ink}
            strokeOpacity="0.1"
            strokeWidth="0.9"
          />
        </g>

        {/* Open-Heart Tourbillon Balance Wheel at 6 o'clock */}
        <g>
          <circle
            cx={CX}
            cy={wheelY}
            r="26"
            fill="none"
            stroke={ink}
            strokeOpacity="0.32"
            strokeWidth="1.2"
          />
          <circle
            cx={CX}
            cy={wheelY}
            r="20"
            fill="none"
            stroke={ink}
            strokeOpacity="0.2"
            strokeWidth="0.9"
            strokeDasharray="2 3"
          />
          <g transform={`rotate(${balanceAngle} ${CX} ${wheelY})`}>
            {[0, 60, 120].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <line
                  key={`spoke-${deg}`}
                  x1={CX - Math.cos(rad) * 19}
                  y1={wheelY - Math.sin(rad) * 19}
                  x2={CX + Math.cos(rad) * 19}
                  y2={wheelY + Math.sin(rad) * 19}
                  stroke={ink}
                  strokeOpacity="0.72"
                  strokeWidth="1.3"
                />
              );
            })}
            <circle cx={CX} cy={wheelY} r="19" fill="none" stroke={ink} strokeWidth="1.8" strokeOpacity="0.78" />
          </g>
          <circle cx={CX} cy={wheelY} r="3" fill={ink} />
        </g>

        <g>
          {Array.from({ length: dotCount }, (_, idx) => {
            const spacing = 12;
            const totalW = (dotCount - 1) * spacing;
            const cx = CX - totalW / 2 + idx * spacing;
            const filled = idx < activeRound;
            return (
              <circle
                key={idx}
                cx={cx}
                cy={CY + 106}
                r={filled ? 3.2 : 2.2}
                fill={filled ? ink : 'none'}
                stroke={ink}
                strokeWidth="1.4"
                strokeOpacity={filled ? 1 : 0.5}
              />
            );
          })}
        </g>

        <g transform={`rotate(${minuteAngle} ${CX} ${CY})`}>
          <polygon
            points={`${CX},${CY - 120} ${CX + 6.5},${CY - 14} ${CX},${CY + 22} ${CX - 6.5},${CY - 14}`}
            fill={ink}
          />
          <line
            x1={CX}
            y1={CY - 106}
            x2={CX}
            y2={CY - 14}
            stroke={invertedInk}
            strokeOpacity="0.45"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </g>

        <g transform={`rotate(${secondAngle} ${CX} ${CY})`}>
          <line
            x1={CX}
            y1={CY + 32}
            x2={CX}
            y2={CY - 144}
            stroke={ink}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle
            cx={CX}
            cy={CY + 24}
            r="4.2"
            fill={invertedInk}
            stroke={ink}
            strokeWidth="1.8"
          />
          <circle cx={CX} cy={CY - 144} r="4.2" fill={ink} />
        </g>

        <circle cx={CX} cy={CY} r="8" fill={ink} />
        <circle cx={CX} cy={CY} r="2.8" fill={invertedInk} />
      </g>
    );
  }

  // format === 'both'
  return (
    <g>
      <g transform={`rotate(${dialRotationAngle} ${CX} ${CY})`}>
        <g
          transform={`translate(${CX} ${CY}) scale(${radialPulseScale}) translate(${-CX} ${-CY})`}
          style={{ transition: 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        >
          {minimalTicks.map((t) => (
            <line
              key={t.i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={ink}
              strokeWidth={t.isMajor ? 3 : 1.5}
              strokeOpacity={t.isMajor ? 0.95 : 0.45}
              strokeLinecap="round"
            />
          ))}
        </g>
        <circle cx={CX} cy={CY - 144} r="4" fill={ink} />
      </g>

      <g transform={`rotate(${-dialRotationAngle * 0.5} ${CX} ${CY})`}>
        <circle
          cx={CX}
          cy={CY}
          r="152"
          fill="none"
          stroke={ink}
          strokeOpacity="0.13"
          strokeWidth="0.9"
        />
        <circle
          cx={CX}
          cy={CY}
          r="138"
          fill="none"
          stroke={ink}
          strokeOpacity="0.2"
          strokeWidth="1"
          strokeDasharray="1 11"
        />
      </g>

      {showDialCaption && (
        <text
          x={CX}
          y={CY - 64}
          textAnchor="middle"
          dominantBaseline="central"
          fill={ink}
          fillOpacity="0.92"
          fontSize="13.5"
          fontWeight="700"
          letterSpacing="2.8"
          fontFamily="var(--font-sans)"
        >
          {phaseLabel.toUpperCase()}
        </text>
      )}

      {(() => {
        const fontSize = isLongFormat ? 50 : 78;
        const digitAdvance = isLongFormat ? 29.5 : 46;
        const colonAdvance = isLongFormat ? 16 : 24;
        const chars = digits.split('');
        const widths = chars.map((c) => (c === ':' ? colonAdvance : digitAdvance));
        const totalW = widths.reduce((a, b) => a + b, 0);
        let cursorX = CX - totalW / 2;
        const textY = showDialCaption ? CY - 2 : CY;

        return (
          <g>
            {chars.map((ch, idx) => {
              const w = widths[idx];
              const charX = cursorX + w / 2;
              cursorX += w;
              if (ch === ':') {
                return (
                  <text
                    key={`svg-sep-${idx}`}
                    x={charX}
                    y={textY - 3}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={ink}
                    fillOpacity="0.82"
                    fontSize={fontSize}
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                  >
                    :
                  </text>
                );
              }
              return (
                <AnimatePresence mode="popLayout" initial={false} key={`svg-slot-${idx}`}>
                  <motion.text
                    key={`svg-char-${idx}-${ch}`}
                    x={charX}
                    y={textY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={ink}
                    fontSize={fontSize}
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                    style={{ fontVariantNumeric: 'tabular-nums', fontFeatureSettings: '"tnum" 1' }}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {ch}
                  </motion.text>
                </AnimatePresence>
              );
            })}
          </g>
        );
      })()}

      {showDialCaption && (
        <text
          x={CX}
          y={CY + 54}
          textAnchor="middle"
          dominantBaseline="central"
          fill={ink}
          fillOpacity="0.9"
          fontSize="13"
          fontWeight="700"
          fontFamily="var(--font-sans)"
        >
          {`${subCaption} · ${percentageText}`}
        </text>
      )}

      <g>
        {Array.from({ length: dotCount }, (_, idx) => {
          const spacing = 12;
          const totalW = (dotCount - 1) * spacing;
          const cx = CX - totalW / 2 + idx * spacing;
          const filled = idx < activeRound;
          return (
            <circle
              key={idx}
              cx={cx}
              cy={CY + 78}
              r={filled ? 3 : 2.2}
              fill={filled ? ink : 'none'}
              stroke={ink}
              strokeWidth="1.4"
              strokeOpacity={filled ? 1 : 0.45}
            />
          );
        })}
      </g>
    </g>
  );
}

export function ClockDisplay({
  format,
  onChangeFormat,
  mode,
  phase,
  theme,
  isRunning,
  isIgnition,
  onToggleRun,
  resetNonce,
  displaySeconds,
  elapsedSeconds,
  fractionalSeconds,
  progress,
  ultradianProgress,
  dailyGoalProgressPct,
  completedRounds,
  longBreakInterval,
  countUpTargetMinutes,
  earnedBreakMinutes,
  distractions,
  graceSecondsRemaining,
  isPeakWindow,
  adaptiveLadderActive,
  bubblesEnabled,
  showDialCaption,
  breathingPacerEnabled,
  microMovementEnabled,
  ultradianTrackerEnabled,
  eclipseModeEnabled,
  milestoneRipplesEnabled,
  presencePending,
  presenceConfirmedCount,
  isOledDimmed = false,
  onMilestoneQuarter,
}: ClockDisplayProps) {
  const digits = formatDigits(displaySeconds);
  const isLongFormat = digits.length > 5;
  const phaseLabel = getPhaseLabel(mode, phase, isIgnition, adaptiveLadderActive);
  const clampedProgress = Math.max(0, Math.min(1, progress));
  const clampedUltradian = Math.max(0, Math.min(1, ultradianProgress));
  const percentageText = `${Math.round(clampedProgress * 100)}%`;

  const isBreakBreathing = phase !== 'focus' && breathingPacerEnabled;
  const breathCycleSec = 10;
  const breathElapsed = Math.abs(fractionalSeconds) % breathCycleSec;
  const breathCue = breathElapsed < 4 ? 'Inhale 4s' : 'Exhale 6s';

  const movementIndex =
    (completedRounds + Math.floor(elapsedSeconds / 60)) % MICRO_MOVEMENT_PROMPTS.length;
  const breakCue = microMovementEnabled
    ? MICRO_MOVEMENT_PROMPTS[movementIndex]
    : 'Screen-Free Recovery';

  const presenceSuffix = presencePending
    ? ' · Check-In Due'
    : presenceConfirmedCount > 0
      ? ` · ✓${presenceConfirmedCount}`
      : '';

  const subCaption =
    phase !== 'focus'
      ? isBreakBreathing
        ? `${breathCue}`
        : breakCue
      : presencePending
        ? 'Tap I’m Present Below'
        : graceSecondsRemaining !== null && !isRunning
          ? `Grace Pause ${graceSecondsRemaining}s`
          : isIgnition
            ? 'Warm-up rolls into Focus'
            : mode === 'countdown'
              ? `Round ${(completedRounds % longBreakInterval) + 1}/${longBreakInterval}${
                  isPeakWindow ? ' · Peak' : ''
                }${presenceSuffix}`
              : earnedBreakMinutes > 0
                ? `Earned Break ${formatClockMinutes(earnedBreakMinutes)}${presenceSuffix}`
                : `Goal ${formatClockMinutes(countUpTargetMinutes)}${isPeakWindow ? ' · Peak' : ''}${presenceSuffix}`;

  const [radialPulseScale, setRadialPulseScale] = useState(1);
  const [rippleKey, setRippleKey] = useState(0);
  const [tapPulseKey, setTapPulseKey] = useState(0);
  const [swipeDir, setSwipeDir] = useState<1 | -1>(1);
  const [pixelShift, setPixelShift] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastMilestoneRef = useRef<number>(0);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  // Subtle OLED burn-in pixel shift while active in OLED mode
  useEffect(() => {
    if (!isOledDimmed || !isRunning) {
      setPixelShift({ x: 0, y: 0 });
      return;
    }
    const id = window.setInterval(() => {
      const t = Date.now() / 18000;
      setPixelShift({
        x: Math.round(Math.sin(t) * 2),
        y: Math.round(Math.cos(t * 0.85) * 2),
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, [isOledDimmed, isRunning]);

  const handleClockPointerDown = (e: React.PointerEvent) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    didSwipeRef.current = false;
  };

  const handleClockPointerUp = (e: React.PointerEvent) => {
    if (!pointerStartRef.current || !onChangeFormat) return;
    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;
    pointerStartRef.current = null;
    if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      didSwipeRef.current = true;
      const curIdx = FORMAT_ORDER.indexOf(format);
      const step = dx < 0 ? 1 : -1;
      setSwipeDir(step === 1 ? 1 : -1);
      const nextIdx = (curIdx + step + FORMAT_ORDER.length) % FORMAT_ORDER.length;
      onChangeFormat(FORMAT_ORDER[nextIdx]);
    }
  };

  const handleClockClick = () => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    setTapPulseKey((k) => k + 1);
    onToggleRun();
  };

  useEffect(() => {
    setRadialPulseScale(1.03);
    const id = window.setTimeout(() => setRadialPulseScale(1), 170);
    return () => window.clearTimeout(id);
  }, [theme, mode, phase]);

  useEffect(() => {
    const bucket = Math.floor(clampedProgress * 4);
    if (isRunning && bucket >= 1 && bucket <= 3 && bucket > lastMilestoneRef.current) {
      if (milestoneRipplesEnabled) {
        setRippleKey((k) => k + 1);
      }
      onMilestoneQuarter?.(bucket);
    }
    if (clampedProgress < 0.05) {
      lastMilestoneRef.current = 0;
    } else {
      lastMilestoneRef.current = bucket;
    }
  }, [clampedProgress, isRunning, milestoneRipplesEnabled, onMilestoneQuarter]);

  const frontWaveRef = useRef<SVGPathElement | null>(null);
  const meniscusWaveRef = useRef<SVGPathElement | null>(null);
  const backWaveRef = useRef<SVGPathElement | null>(null);
  const clipWaveRef = useRef<SVGPathElement | null>(null);
  const bubbleRefs = useRef<(SVGCircleElement | null)[]>([]);
  const bubblesDataRef = useRef<BubbleParticle[]>(createInitialBubbles());

  const waveStateRef = useRef({
    targetFill: 0.08,
    currentFill: 0.08,
    isRunning,
    bubblesEnabled,
    isBreakBreathing,
    breathCycleTime: 0,
    phaseOffset1: 0,
    phaseOffset2: 1.9,
    ampScale: 0.55,
    sloshEnergy: 0,
    sloshPhase: 0,
  });

  useEffect(() => {
    waveStateRef.current.targetFill =
      phase === 'focus'
        ? 0.08 + clampedProgress * 0.92
        : 0.92 - clampedProgress * 0.84;
    waveStateRef.current.isBreakBreathing = isBreakBreathing;
  }, [clampedProgress, phase, isBreakBreathing]);

  const prevRunningRef = useRef(isRunning);
  useEffect(() => {
    waveStateRef.current.isRunning = isRunning;
    if (prevRunningRef.current !== isRunning) {
      waveStateRef.current.sloshEnergy = 1.05;
      prevRunningRef.current = isRunning;
    }
  }, [isRunning]);

  const prevResetRef = useRef(resetNonce);
  useEffect(() => {
    if (prevResetRef.current !== resetNonce) {
      waveStateRef.current.sloshEnergy = 1.2;
      lastMilestoneRef.current = 0;
      prevResetRef.current = resetNonce;
    }
  }, [resetNonce]);

  useEffect(() => {
    waveStateRef.current.bubblesEnabled = bubblesEnabled;
  }, [bubblesEnabled]);

  useEffect(() => {
    if (format !== 'both' && format !== 'analogue') return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;
    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
    };
    motionQuery.addEventListener('change', handleMotionChange);

    let rafId = 0;
    let lastTime = performance.now();

    const animateWave = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const s = waveStateRef.current;
      s.currentFill += (s.targetFill - s.currentFill) * Math.min(1, dt * 4.5);

      const targetAmp = prefersReducedMotion ? 0.2 : s.isRunning ? 1.0 : 0.42;
      s.ampScale += (targetAmp - s.ampScale) * Math.min(1, dt * 3.5);

      s.sloshEnergy *= Math.exp(-dt * 2.2);
      if (s.sloshEnergy < 0.005) s.sloshEnergy = 0;
      s.sloshPhase += dt * 7.5;
      const sloshTilt = prefersReducedMotion ? 0 : Math.sin(s.sloshPhase) * s.sloshEnergy * 15;
      const sloshAmpBoost = prefersReducedMotion ? 0 : s.sloshEnergy * 5.5;

      let breathMod = 0;
      if (s.isBreakBreathing && s.isRunning && !prefersReducedMotion) {
        s.breathCycleTime = (s.breathCycleTime + dt) % 10;
        const p =
          s.breathCycleTime < 4
            ? 0.5 - 0.5 * Math.cos((s.breathCycleTime / 4) * Math.PI)
            : 0.5 + 0.5 * Math.cos(((s.breathCycleTime - 4) / 6) * Math.PI);
        breathMod = (p - 0.5) * 0.14;
      }

      const speed = prefersReducedMotion ? 0.15 : s.isRunning ? 1.85 : 0.72;
      s.phaseOffset1 += dt * speed;
      s.phaseOffset2 += dt * speed * 1.26;

      const effectiveFill = Math.max(0.05, Math.min(0.97, s.currentFill + breathMod));
      const circleTop = CY - INNER_DIAL_R;
      const circleDiameter = INNER_DIAL_R * 2;
      const baseY = circleTop + circleDiameter * (1 - effectiveFill);

      const frontGeo = buildWaveGeometry(
        baseY,
        s.phaseOffset1,
        s.phaseOffset2,
        7.8 * s.ampScale + sloshAmpBoost,
        3.8 * s.ampScale,
        sloshTilt,
      );
      const backGeo = buildWaveGeometry(
        baseY - 6.0 * s.ampScale,
        s.phaseOffset2 + 1.2,
        s.phaseOffset1 * 0.85,
        6.5 * s.ampScale + sloshAmpBoost * 0.6,
        3.2 * s.ampScale,
        -sloshTilt * 0.65,
      );

      if (frontWaveRef.current) frontWaveRef.current.setAttribute('d', frontGeo.areaPath);
      if (clipWaveRef.current) clipWaveRef.current.setAttribute('d', frontGeo.areaPath);
      if (meniscusWaveRef.current) meniscusWaveRef.current.setAttribute('d', frontGeo.surfacePath);
      if (backWaveRef.current) backWaveRef.current.setAttribute('d', backGeo.areaPath);

      const showBubbles = s.bubblesEnabled && !prefersReducedMotion;
      bubblesDataRef.current.forEach((b, idx) => {
        const el = bubbleRefs.current[idx];
        if (!el) return;
        if (!showBubbles) {
          el.setAttribute('opacity', '0');
          return;
        }
        if (s.isRunning) {
          b.y -= b.speed * dt;
          b.driftPhase += dt * 2.2;
          if (b.y < baseY + 8) {
            b.y = CY + INNER_DIAL_R - 4;
            b.x = CX - 96 + ((idx * 41 + Math.floor(now * 0.05)) % 192);
          }
        }
        const visible = b.y > baseY + 10 && b.y < CY + INNER_DIAL_R - 2;
        el.setAttribute('cx', (b.x + Math.sin(b.driftPhase) * 3.5).toFixed(1));
        el.setAttribute('cy', b.y.toFixed(1));
        el.setAttribute('r', String(b.r));
        el.setAttribute('opacity', visible ? (s.isRunning ? '0.68' : '0.32') : '0');
      });

      rafId = requestAnimationFrame(animateWave);
    };

    rafId = requestAnimationFrame(animateWave);

    return () => {
      cancelAnimationFrame(rafId);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [format]);

  const isEclipseActive = eclipseModeEnabled && phase === 'focus' && clampedProgress >= 0.5;

  const renderFormatSwitcherDots = () => {
    if (!onChangeFormat) return null;
    return (
      <div
        className={`mt-2.5 flex flex-col items-center gap-1 transition-opacity duration-500 ${
          isOledDimmed ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        aria-label="Swipe clock or tap to switch dial format"
      >
        <div className="flex items-center justify-center gap-1.5">
          {FORMAT_ORDER.map((id) => {
            const active = format === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  const curIdx = FORMAT_ORDER.indexOf(format);
                  const nextIdx = FORMAT_ORDER.indexOf(id);
                  setSwipeDir(nextIdx >= curIdx ? 1 : -1);
                  onChangeFormat(id);
                }}
                aria-label={`${FORMAT_LABELS[id]} clock view`}
                title={`${FORMAT_LABELS[id]} dial (swipe left/right)`}
                className={`h-6 px-1.5 inline-flex items-center rounded-full cursor-pointer transition-opacity ${
                  active ? 'opacity-100' : 'opacity-30 hover:opacity-75'
                }`}
              >
                <span
                  className={`rounded-full bg-black dark:bg-white transition-all duration-200 ${
                    active ? 'w-4 h-1.5' : 'w-1.5 h-1.5'
                  }`}
                />
              </button>
            );
          })}
        </div>
        <span className="text-[10px] font-semibold tracking-wider uppercase text-black/45 dark:text-white/50">
          {FORMAT_LABELS[format]}
        </span>
      </div>
    );
  };

  // Digital & Split-Flap Unboxed Horology Modes
  if (format === 'digital' || format === 'splitflap') {
    const activeRound = (completedRounds % longBreakInterval) + 1;
    const dotCount = Math.min(8, Math.max(2, longBreakInterval));

    return (
      <div
        className="flex flex-col items-center justify-center select-none text-black dark:text-white touch-pan-y"
        style={{
          transform: `translate3d(${pixelShift.x}px, ${pixelShift.y}px, 0)`,
          transition: 'transform 1.2s ease-out',
        }}
        onPointerDown={handleClockPointerDown}
        onPointerUp={handleClockPointerUp}
        onPointerCancel={() => {
          pointerStartRef.current = null;
        }}
      >
        <div className="relative flex items-center justify-center">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.button
              key={`dial-${format}`}
              type="button"
              onClick={handleClockClick}
              initial={{ opacity: 0, x: swipeDir * 24, scale: 0.965 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -swipeDir * 24, scale: 0.965 }}
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.978 }}
              transition={{ type: 'spring', stiffness: 340, damping: 30, mass: 0.8 }}
              aria-label={isRunning ? 'Pause timer' : 'Start timer'}
              className="group relative flex flex-col items-center justify-center select-none cursor-pointer px-4 py-4 sm:px-8 sm:py-6 text-black dark:text-white transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-black dark:focus-visible:outline-white"
            >
              {showDialCaption && (
                <div className="mb-3 sm:mb-4 flex items-center gap-3 text-[11px] sm:text-xs font-bold tracking-[0.26em] uppercase text-black/80 dark:text-white/85">
                  <span aria-hidden="true" className="h-px w-6 sm:w-8 bg-current opacity-35" />
                  {isRunning && (
                    <motion.span
                      aria-hidden="true"
                      animate={{ scale: [1, 1.45, 1], opacity: [0.95, 0.35, 0.95] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                      className="w-1.5 h-1.5 rounded-full bg-black dark:bg-white shrink-0"
                    />
                  )}
                  <span>{phaseLabel}</span>
                  <span aria-hidden="true" className="h-px w-6 sm:w-8 bg-current opacity-35" />
                </div>
              )}

              {format === 'splitflap' ? (
                <SplitFlapText
                  digits={digits}
                  isLongFormat={isLongFormat}
                  isDark={theme === 'dark'}
                />
              ) : (
                <div
                  className={`font-mono-tabular font-bold tracking-[-0.02em] leading-[0.94] ${
                    isLongFormat
                      ? 'text-[4.25rem] sm:text-[6.75rem] md:text-[8.5rem]'
                      : 'text-[5.5rem] sm:text-[9.25rem] md:text-[11.25rem]'
                  }`}
                  aria-live="off"
                >
                  <RollingDigitText digits={digits} />
                </div>
              )}

              {/* Precision Horology Vernier Progress Rail */}
              <div
                aria-hidden="true"
                className="relative mt-5 sm:mt-7 w-[min(300px,78vw)] sm:w-[400px] md:w-[460px] flex flex-col gap-1.5"
              >
                <div className="relative w-full flex items-center">
                  <span className="h-2.5 w-[1.5px] bg-black/45 dark:bg-white/50 shrink-0" />
                  <div className="relative flex-1 h-[2.5px] bg-black/15 dark:bg-white/20 rounded-full">
                    <div
                      className="absolute inset-y-0 left-0 bg-black dark:bg-white rounded-full transition-[width] duration-200 ease-out"
                      style={{ width: `${clampedProgress * 100}%` }}
                    />
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-black dark:bg-white ring-2 ring-white dark:ring-black transition-[left] duration-200 ease-out"
                      style={{ left: `${clampedProgress * 100}%` }}
                    />
                  </div>
                  <span className="h-2.5 w-[1.5px] bg-black/45 dark:bg-white/50 shrink-0" />
                </div>
                <div className="flex justify-between px-0.5 opacity-35">
                  {Array.from({ length: 11 }, (_, idx) => (
                    <span
                      key={idx}
                      className={`w-px ${idx % 5 === 0 ? 'h-1.5 bg-black dark:bg-white' : 'h-1 bg-black/70 dark:bg-white/70'}`}
                    />
                  ))}
                </div>
              </div>

              {showDialCaption && (
                <div className="mt-3.5 flex items-center gap-2 text-xs sm:text-sm font-semibold tracking-wide text-black/85 dark:text-white/90">
                  <span>{subCaption}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular font-bold">{percentageText}</span>
                </div>
              )}

              <div aria-hidden="true" className="mt-3 flex items-center gap-2">
                {Array.from({ length: dotCount }, (_, idx) => {
                  const filled = idx < activeRound;
                  return (
                    <span
                      key={idx}
                      className={`rounded-full border border-black dark:border-white transition-all ${
                        filled
                          ? 'w-2 h-2 bg-black dark:bg-white'
                          : 'w-1.5 h-1.5 bg-transparent opacity-45'
                      }`}
                    />
                  );
                })}
              </div>
            </motion.button>
          </AnimatePresence>
        </div>
        {renderFormatSwitcherDots()}
      </div>
    );
  }

  // Circular Horology Modes ('both', 'analogue', 'chronograph', 'eclipse')
  const themeIsDark = theme === 'dark';
  const themeIsEink = theme === 'eink';
  const effectiveDark = isEclipseActive ? !themeIsDark : themeIsDark;
  const lightInk = themeIsEink ? '#161614' : '#000000';
  const lightCanvas = themeIsEink ? '#f2efe8' : '#ffffff';

  const primaryInk = effectiveDark ? '#ffffff' : lightInk;
  const invertedInk = effectiveDark ? '#000000' : lightCanvas;
  const canvasFill = effectiveDark ? '#000000' : lightCanvas;
  const outerRingInk = themeIsDark ? '#ffffff' : lightInk;
  const backWaveFill = effectiveDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.14)';
  const meniscusStroke = effectiveDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(255, 255, 255, 0.75)';

  const secondAngle = ((fractionalSeconds % 60) / 60) * 360;
  const minuteAngle = ((fractionalSeconds % 3600) / 3600) * 360;
  const dialRotationAngle = ((fractionalSeconds % 60) / 60) * 360;
  const haloAngle = ((fractionalSeconds % 180) / 180) * 360;

  const progressCircumference = 2 * Math.PI * PROGRESS_RING_R;
  const strokeDashoffset = progressCircumference * (1 - clampedProgress);
  const progressTipRad = (clampedProgress * 360 - 90) * (Math.PI / 180);
  const tipX = CX + Math.cos(progressTipRad) * PROGRESS_RING_R;
  const tipY = CY + Math.sin(progressTipRad) * PROGRESS_RING_R;

  const ultradianCircumference = 2 * Math.PI * ULTRADIAN_RING_R;
  const ultradianDashoffset = ultradianCircumference * (1 - clampedUltradian);

  const minimalTicks = Array.from({ length: 12 }, (_, i) => {
    const rad = ((i * 30 - 90) * Math.PI) / 180;
    const isMajor = i % 3 === 0;
    const outerR = INNER_DIAL_R - 5;
    const innerR = isMajor ? INNER_DIAL_R - 18 : INNER_DIAL_R - 12;
    return {
      i,
      x1: CX + Math.cos(rad) * innerR,
      y1: CY + Math.sin(rad) * innerR,
      x2: CX + Math.cos(rad) * outerR,
      y2: CY + Math.sin(rad) * outerR,
      isMajor,
    };
  });

  const vernierTicks = Array.from({ length: 60 }, (_, i) => {
    const rad = ((i * 6 - 90) * Math.PI) / 180;
    const isFive = i % 5 === 0;
    const outerR = HALO_RING_R + (isFive ? 10 : 6);
    const innerR = HALO_RING_R + 2;
    return {
      i,
      x1: CX + Math.cos(rad) * innerR,
      y1: CY + Math.sin(rad) * innerR,
      x2: CX + Math.cos(rad) * outerR,
      y2: CY + Math.sin(rad) * outerR,
      isFive,
    };
  });

  const urgeNotchCount = Math.min(12, Math.max(0, distractions));
  const activeSecondTick = Math.floor(((fractionalSeconds % 60) + 60) % 60);
  const hasFluidWave = format === 'both' || format === 'analogue';

  return (
    <div
      className="flex flex-col items-center justify-center select-none text-black dark:text-white touch-pan-y"
      style={{
        transform: `translate3d(${pixelShift.x}px, ${pixelShift.y}px, 0)`,
        transition: 'transform 1.2s ease-out',
      }}
      onPointerDown={handleClockPointerDown}
      onPointerUp={handleClockPointerUp}
      onPointerCancel={() => {
        pointerStartRef.current = null;
      }}
    >
      <div className="relative flex items-center justify-center">
        <AnimatePresence mode="popLayout" initial={false}>
            <motion.button
              key={`dial-${format}`}
              type="button"
              onClick={handleClockClick}
              initial={{ opacity: 0, x: swipeDir * 24, scale: 0.965 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -swipeDir * 24, scale: 0.965 }}
              whileHover={{ scale: 1.018 }}
              whileTap={{ scale: 0.978 }}
              transition={{ type: 'spring', stiffness: 340, damping: 30, mass: 0.8 }}
              aria-label={isRunning ? 'Pause timer' : 'Start timer'}
              className="relative w-[min(312px,49dvh)] h-[min(312px,49dvh)] sm:w-[min(425px,59dvh)] sm:h-[min(425px,59dvh)] md:w-[min(485px,63dvh)] md:h-[min(485px,63dvh)] flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black dark:focus-visible:outline-white"
            >
              {/* Tactile Start/Pause Impulse Ring */}
              <AnimatePresence>
                {tapPulseKey > 0 && (
                  <motion.span
                    key={`tap-${tapPulseKey}`}
                    aria-hidden="true"
                    initial={{ scale: 0.88, opacity: 0.7 }}
                    animate={{ scale: 1.08, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-full border-2 border-black dark:border-white pointer-events-none"
                  />
                )}
              </AnimatePresence>

              {/* Dual Staggered Breathing Kinetic Pulse Rings While Active */}
            {(isRunning || presencePending) && (
              <>
                <motion.span
                  aria-hidden="true"
                  initial={{ scale: 0.96, opacity: presencePending ? 0.85 : 0.42 }}
                  animate={{ scale: 1.06, opacity: 0 }}
                  transition={{
                    duration: presencePending ? 1.35 : 2.6,
                    repeat: Infinity,
                    ease: 'easeOut',
                  }}
                  className={`absolute inset-0 rounded-full pointer-events-none ${
                    presencePending
                      ? 'border-2 border-black dark:border-white'
                      : 'border border-black/45 dark:border-white/50'
                  }`}
                />
                <motion.span
                  aria-hidden="true"
                  initial={{ scale: 0.95, opacity: 0.28 }}
                  animate={{ scale: 1.09, opacity: 0 }}
                  transition={{
                    duration: presencePending ? 1.35 : 2.6,
                    delay: presencePending ? 0.65 : 1.3,
                    repeat: Infinity,
                    ease: 'easeOut',
                  }}
                  className="absolute inset-0 rounded-full border border-black/25 dark:border-white/30 pointer-events-none"
                />
              </>
            )}

            {/* Session Milestone Shockwave Ripple (25% / 50% / 75%) */}
            <AnimatePresence>
              {rippleKey > 0 && (
                <motion.span
                  key={rippleKey}
                  aria-hidden="true"
                  initial={{ scale: 0.74, opacity: 0.85 }}
                  animate={{ scale: 1.12, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0 rounded-full border-2 border-black dark:border-white pointer-events-none"
                />
              )}
            </AnimatePresence>

            <svg
              viewBox="0 0 500 500"
              className="w-full h-full overflow-visible"
              role="img"
              aria-label={`${phaseLabel} ${format} timer ${digits}`}
            >
              <defs>
                <clipPath id="clock-interior-clip">
                  <circle cx={CX} cy={CY} r={INNER_DIAL_R} />
                </clipPath>
                <clipPath id="eclipse-disc-clip">
                  <circle cx={CX} cy={CY - 8} r={106} />
                </clipPath>
                <clipPath id="clock-fluid-wave-clip">
                  <path
                    ref={clipWaveRef}
                    d={`M${CX - INNER_DIAL_R},${CY + INNER_DIAL_R} L${CX + INNER_DIAL_R},${CY + INNER_DIAL_R} L${CX + INNER_DIAL_R},${CY + INNER_DIAL_R + 12} L${CX - INNER_DIAL_R},${CY + INNER_DIAL_R + 12} Z`}
                  />
                </clipPath>
              </defs>

              {/* 0. Precision 60-Tick Outer Swiss Vernier Perimeter */}
              <g>
                {vernierTicks.map((t) => {
                  const isCurrentSec = isRunning && t.i === activeSecondTick;
                  return (
                    <line
                      key={t.i}
                      x1={t.x1}
                      y1={t.y1}
                      x2={t.x2}
                      y2={t.y2}
                      stroke={outerRingInk}
                      strokeWidth={isCurrentSec ? 2.6 : t.isFive ? 1.5 : 0.85}
                      strokeOpacity={isCurrentSec ? 0.95 : t.isFive ? 0.38 : 0.16}
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>

              {/* 1. Minimal Rotating Outer Orbital Halo */}
              <g transform={`rotate(${haloAngle} ${CX} ${CY})`}>
                <circle
                  cx={CX}
                  cy={CY}
                  r={HALO_RING_R}
                  fill="none"
                  stroke={outerRingInk}
                  strokeOpacity={urgeNotchCount === 0 ? 0.3 : 0.2}
                  strokeWidth="1.2"
                  strokeDasharray={urgeNotchCount === 0 ? undefined : '4 8'}
                />

                {[0, 90, 180, 270].map((deg) => {
                  const rad = ((deg - 90) * Math.PI) / 180;
                  const dx = CX + Math.cos(rad) * HALO_RING_R;
                  const dy = CY + Math.sin(rad) * HALO_RING_R;
                  return (
                    <polygon
                      key={deg}
                      points={`${dx},${dy - 4.2} ${dx + 4.2},${dy} ${dx},${dy + 4.2} ${dx - 4.2},${dy}`}
                      fill={outerRingInk}
                      fillOpacity="0.9"
                    />
                  );
                })}

                {Array.from({ length: urgeNotchCount }, (_, idx) => {
                  const deg = idx * 30 + 15;
                  const rad = ((deg - 90) * Math.PI) / 180;
                  const x1 = CX + Math.cos(rad) * (HALO_RING_R - 5.5);
                  const y1 = CY + Math.sin(rad) * (HALO_RING_R - 5.5);
                  const x2 = CX + Math.cos(rad) * (HALO_RING_R + 5.5);
                  const y2 = CY + Math.sin(rad) * (HALO_RING_R + 5.5);
                  return (
                    <line
                      key={`urge-${idx}`}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={outerRingInk}
                      strokeWidth="2"
                      strokeOpacity="0.92"
                    />
                  );
                })}
              </g>

              {/* 2. Subtle Ultradian 90-Minute Cycle Hairline Arc */}
              {ultradianTrackerEnabled && (
                <circle
                  cx={CX}
                  cy={CY}
                  r={ULTRADIAN_RING_R}
                  fill="none"
                  stroke={outerRingInk}
                  strokeOpacity="0.55"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeDasharray={ultradianCircumference}
                  strokeDashoffset={ultradianDashoffset}
                  transform={`rotate(-90 ${CX} ${CY})`}
                />
              )}

              {/* Peak Focus Window Zenith Marker */}
              {isPeakWindow && phase === 'focus' && (
                <polygon
                  points={`${CX},${CY - HALO_RING_R - 13} ${CX + 4.2},${CY - HALO_RING_R - 7} ${CX},${CY - HALO_RING_R - 1} ${CX - 4.2},${CY - HALO_RING_R - 7}`}
                  fill={outerRingInk}
                />
              )}

              {/* 3. Clean High-Contrast Progress Ring + Orbiting Carriage Dot */}
              <circle
                cx={CX}
                cy={CY}
                r={PROGRESS_RING_R}
                fill="none"
                stroke={outerRingInk}
                strokeOpacity="0.16"
                strokeWidth="1.4"
              />
              <circle
                cx={CX}
                cy={CY}
                r={PROGRESS_RING_R}
                fill="none"
                stroke={outerRingInk}
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeDasharray={progressCircumference}
                strokeDashoffset={strokeDashoffset}
                transform={`rotate(-90 ${CX} ${CY})`}
              />
              <g>
                {isRunning && (
                  <motion.circle
                    cx={tipX}
                    cy={tipY}
                    r={10}
                    fill="none"
                    stroke={outerRingInk}
                    strokeWidth="1.4"
                    animate={{ r: [7, 13, 7], strokeOpacity: [0.55, 0.05, 0.55] }}
                    transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                  />
                )}
                <circle
                  cx={tipX}
                  cy={tipY}
                  r="6.5"
                  fill={themeIsDark ? '#000000' : lightCanvas}
                  stroke={outerRingInk}
                  strokeWidth="2.4"
                />
                <circle cx={tipX} cy={tipY} r="2.4" fill={outerRingInk} />
              </g>

              {/* 4. Main Clock Dial Interior */}
              <g clipPath="url(#clock-interior-clip)">
                <circle cx={CX} cy={CY} r={INNER_DIAL_R} fill={canvasFill} />

                <ClockFaceLayer
                  format={format}
                  ink={primaryInk}
                  invertedInk={invertedInk}
                  digits={digits}
                  isLongFormat={isLongFormat}
                  isRunning={isRunning}
                  fractionalSeconds={fractionalSeconds}
                  phaseLabel={phaseLabel}
                  subCaption={subCaption}
                  percentageText={percentageText}
                  showDialCaption={showDialCaption}
                  secondAngle={secondAngle}
                  minuteAngle={minuteAngle}
                  dialRotationAngle={dialRotationAngle}
                  radialPulseScale={radialPulseScale}
                  completedRounds={completedRounds}
                  longBreakInterval={longBreakInterval}
                  clampedProgress={clampedProgress}
                  clampedUltradian={clampedUltradian}
                  dailyGoalProgressPct={dailyGoalProgressPct}
                  minimalTicks={minimalTicks}
                />

                {hasFluidWave && (
                  <>
                    <path
                      ref={backWaveRef}
                      d={`M${CX - INNER_DIAL_R},${CY + INNER_DIAL_R - 4} L${CX + INNER_DIAL_R},${CY + INNER_DIAL_R - 4} L${CX + INNER_DIAL_R},${CY + INNER_DIAL_R + 12} L${CX - INNER_DIAL_R},${CY + INNER_DIAL_R + 12} Z`}
                      fill={backWaveFill}
                    />
                    <path
                      ref={frontWaveRef}
                      d={`M${CX - INNER_DIAL_R},${CY + INNER_DIAL_R} L${CX + INNER_DIAL_R},${CY + INNER_DIAL_R} L${CX + INNER_DIAL_R},${CY + INNER_DIAL_R + 12} L${CX - INNER_DIAL_R},${CY + INNER_DIAL_R + 12} Z`}
                      fill={primaryInk}
                    />
                    <path
                      ref={meniscusWaveRef}
                      d={`M${CX - INNER_DIAL_R},${CY + INNER_DIAL_R} L${CX + INNER_DIAL_R},${CY + INNER_DIAL_R}`}
                      fill="none"
                      stroke={meniscusStroke}
                      strokeWidth="1.5"
                    />

                    <g clipPath="url(#clock-fluid-wave-clip)">
                      {bubblesDataRef.current.map((b, idx) => (
                        <circle
                          key={idx}
                          ref={(el) => {
                            bubbleRefs.current[idx] = el;
                          }}
                          cx={b.x}
                          cy={b.y}
                          r={b.r}
                          fill={invertedInk}
                          opacity="0"
                        />
                      ))}

                      <ClockFaceLayer
                        format={format}
                        ink={invertedInk}
                        invertedInk={primaryInk}
                        digits={digits}
                        isLongFormat={isLongFormat}
                        isRunning={isRunning}
                        fractionalSeconds={fractionalSeconds}
                        phaseLabel={phaseLabel}
                        subCaption={subCaption}
                        percentageText={percentageText}
                        showDialCaption={showDialCaption}
                        secondAngle={secondAngle}
                        minuteAngle={minuteAngle}
                        dialRotationAngle={dialRotationAngle}
                        radialPulseScale={radialPulseScale}
                        completedRounds={completedRounds}
                        longBreakInterval={longBreakInterval}
                        clampedProgress={clampedProgress}
                        clampedUltradian={clampedUltradian}
                        dailyGoalProgressPct={dailyGoalProgressPct}
                        minimalTicks={minimalTicks}
                      />
                    </g>
                  </>
                )}
              </g>

              {/* Double-Bezel */}
              <circle
                cx={CX}
                cy={CY}
                r={INNER_DIAL_R + 6}
                fill="none"
                stroke={outerRingInk}
                strokeOpacity="0.16"
                strokeWidth="1"
              />
              <circle
                cx={CX}
                cy={CY}
                r={INNER_DIAL_R}
                fill="none"
                stroke={primaryInk}
                strokeWidth="3.25"
              />
            </svg>
          </motion.button>
        </AnimatePresence>
      </div>

      {(format === 'analogue' || format === 'chronograph') && showDialCaption && (
        <div className="mt-2 flex items-center gap-2 text-xs sm:text-sm font-semibold tracking-wide text-black/85 dark:text-white/85">
          <span className="uppercase tracking-[0.18em]">{phaseLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{subCaption}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular font-bold">{percentageText}</span>
        </div>
      )}
      {renderFormatSwitcherDots()}
    </div>
  );
}
