import { AnimatePresence, motion } from 'motion/react';
import { memo, useState } from 'react';
import { ClockFontStyle, FlipSkin, PhaseType, ThemeMode, TimerMode } from '../types/pomodoro';

export interface ClockFontOption {
  id: ClockFontStyle;
  label: string;
  family: string;
  letterSpacing: string;
  weightClass: string;
}

export const CLOCK_FONTS: ClockFontOption[] = [
  {
    id: 'classic',
    label: 'Classic Sans',
    family: "'Source Sans 3', 'Carlito', Calibri, sans-serif",
    letterSpacing: '-0.045em',
    weightClass: 'font-extrabold',
  },
  {
    id: 'rounded',
    label: 'Soft Rounded',
    family: "'Fredoka', 'Source Sans 3', sans-serif",
    letterSpacing: '-0.03em',
    weightClass: 'font-bold',
  },
  {
    id: 'geometric',
    label: 'Swiss Geo',
    family: "'Plus Jakarta Sans', 'Source Sans 3', sans-serif",
    letterSpacing: '-0.05em',
    weightClass: 'font-extrabold',
  },
  {
    id: 'condensed',
    label: 'Watch Tall',
    family: "'Barlow Condensed', 'Source Sans 3', sans-serif",
    letterSpacing: '-0.015em',
    weightClass: 'font-bold',
  },
  {
    id: 'editorial',
    label: 'Editorial Serif',
    family: "'Playfair Display', Georgia, serif",
    letterSpacing: '-0.03em',
    weightClass: 'font-extrabold',
  },
  {
    id: 'mono',
    label: 'Chrono Mono',
    family: "'JetBrains Mono', monospace",
    letterSpacing: '-0.06em',
    weightClass: 'font-bold',
  },
];

export function getClockFontMeta(font?: ClockFontStyle): ClockFontOption {
  return CLOCK_FONTS.find((f) => f.id === font) ?? CLOCK_FONTS[0];
}

export interface FlipTilePalette {
  topBg: string;
  bottomBg: string;
  digitText: string;
  mutedText: string;
  accentText: string;
  accentFill: string;
  border: string;
  hinge: string;
  pin: string;
  shadow: string;
  swatchTop: string;
  swatchAccent: string;
}

export interface FlipSkinStyle {
  id: FlipSkin;
  label: string;
  tagline: string;
  dark: FlipTilePalette;
  light: FlipTilePalette;
  eink: FlipTilePalette;
}

export const FLIP_SKINS: FlipSkinStyle[] = [
  {
    id: 'obsidian',
    label: 'Matte Studio',
    tagline: 'Signature soft-matte tiles',
    dark: {
      topBg: 'bg-[#171717]',
      bottomBg: 'bg-[#121212]',
      digitText: 'text-[#DFDFDF]',
      mutedText: 'text-[#DFDFDF]/60',
      accentText: 'text-[#DFDFDF]',
      accentFill: 'bg-[#DFDFDF]',
      border: 'border-white/[0.08]',
      hinge: 'bg-black',
      pin: 'bg-white/20',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.65)]',
      swatchTop: 'bg-[#171717]',
      swatchAccent: 'bg-[#DFDFDF]',
    },
    light: {
      topBg: 'bg-[#F2F2F0]',
      bottomBg: 'bg-[#E7E7E4]',
      digitText: 'text-[#151515]',
      mutedText: 'text-[#151515]/60',
      accentText: 'text-[#151515]',
      accentFill: 'bg-[#151515]',
      border: 'border-black/14',
      hinge: 'bg-white',
      pin: 'bg-black/20',
      shadow: 'shadow-[0_14px_34px_rgba(0,0,0,0.09)]',
      swatchTop: 'bg-[#ECECE9]',
      swatchAccent: 'bg-[#151515]',
    },
    eink: {
      topBg: 'bg-[#EAE5D9]',
      bottomBg: 'bg-[#E0DACA]',
      digitText: 'text-[#171614]',
      mutedText: 'text-[#171614]/65',
      accentText: 'text-[#171614]',
      accentFill: 'bg-[#171614]',
      border: 'border-[#171614]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#171614]/30',
      shadow: 'shadow-[0_3px_0_rgba(23,22,20,0.12)]',
      swatchTop: 'bg-[#EAE5D9]',
      swatchAccent: 'bg-[#171614]',
    },
  },
  {
    id: 'monolith',
    label: 'Pure Contrast',
    tagline: 'Crisp black & white polarity',
    dark: {
      topBg: 'bg-[#1E1E1E]',
      bottomBg: 'bg-[#151515]',
      digitText: 'text-white',
      mutedText: 'text-white/65',
      accentText: 'text-white',
      accentFill: 'bg-white',
      border: 'border-white/30',
      hinge: 'bg-black',
      pin: 'bg-white/60',
      shadow: 'shadow-[0_18px_40px_rgba(255,255,255,0.06)]',
      swatchTop: 'bg-[#1E1E1E]',
      swatchAccent: 'bg-white',
    },
    light: {
      topBg: 'bg-[#141414]',
      bottomBg: 'bg-[#0A0A0A]',
      digitText: 'text-white',
      mutedText: 'text-white/65',
      accentText: 'text-white',
      accentFill: 'bg-[#141414]',
      border: 'border-black',
      hinge: 'bg-white',
      pin: 'bg-white/50',
      shadow: 'shadow-[0_18px_36px_rgba(0,0,0,0.18)]',
      swatchTop: 'bg-[#141414]',
      swatchAccent: 'bg-white',
    },
    eink: {
      topBg: 'bg-[#1D1C19]',
      bottomBg: 'bg-[#161513]',
      digitText: 'text-[#F2EFE6]',
      mutedText: 'text-[#F2EFE6]/70',
      accentText: 'text-[#F2EFE6]',
      accentFill: 'bg-[#F2EFE6]',
      border: 'border-[#171614]',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#F2EFE6]/45',
      shadow: 'shadow-[0_3px_0_rgba(23,22,20,0.2)]',
      swatchTop: 'bg-[#1D1C19]',
      swatchAccent: 'bg-[#F2EFE6]',
    },
  },
  {
    id: 'braun',
    label: 'Atelier Orange',
    tagline: 'Industrial hardware with signal accent',
    dark: {
      topBg: 'bg-[#151618]',
      bottomBg: 'bg-[#101113]',
      digitText: 'text-[#F4F3EF]',
      mutedText: 'text-[#F4F3EF]/60',
      accentText: 'text-[#FB923C]',
      accentFill: 'bg-[#EA580C]',
      border: 'border-white/12',
      hinge: 'bg-black',
      pin: 'bg-[#EA580C]',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.7)]',
      swatchTop: 'bg-[#151618]',
      swatchAccent: 'bg-[#EA580C]',
    },
    light: {
      topBg: 'bg-[#F5F4EE]',
      bottomBg: 'bg-[#EAE8DF]',
      digitText: 'text-[#181816]',
      mutedText: 'text-[#181816]/60',
      accentText: 'text-[#C2410C]',
      accentFill: 'bg-[#EA580C]',
      border: 'border-black/14',
      hinge: 'bg-white',
      pin: 'bg-[#EA580C]',
      shadow: 'shadow-[0_14px_34px_rgba(0,0,0,0.08)]',
      swatchTop: 'bg-[#F2F0E8]',
      swatchAccent: 'bg-[#EA580C]',
    },
    eink: {
      topBg: 'bg-[#ECE7DA]',
      bottomBg: 'bg-[#E2DCCB]',
      digitText: 'text-[#1B1A17]',
      mutedText: 'text-[#1B1A17]/65',
      accentText: 'text-[#B8460C]',
      accentFill: 'bg-[#C2410C]',
      border: 'border-[#1B1A17]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#C2410C]',
      shadow: 'shadow-[0_3px_0_rgba(27,26,23,0.12)]',
      swatchTop: 'bg-[#ECE7DA]',
      swatchAccent: 'bg-[#C2410C]',
    },
  },
  {
    id: 'amber',
    label: 'Brass & Amber',
    tagline: 'Warm heritage desk chronometer',
    dark: {
      topBg: 'bg-[#1A140E]',
      bottomBg: 'bg-[#130F0A]',
      digitText: 'text-[#F7D488]',
      mutedText: 'text-[#F7D488]/65',
      accentText: 'text-[#FBBF24]',
      accentFill: 'bg-[#F59E0B]',
      border: 'border-[#F7D488]/22',
      hinge: 'bg-black',
      pin: 'bg-[#F59E0B]/75',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#1A140E]',
      swatchAccent: 'bg-[#F7D488]',
    },
    light: {
      topBg: 'bg-[#FAF3E4]',
      bottomBg: 'bg-[#F0E5CE]',
      digitText: 'text-[#2D1F10]',
      mutedText: 'text-[#2D1F10]/65',
      accentText: 'text-[#B45309]',
      accentFill: 'bg-[#B45309]',
      border: 'border-[#2D1F10]/16',
      hinge: 'bg-white',
      pin: 'bg-[#B45309]/60',
      shadow: 'shadow-[0_14px_34px_rgba(45,31,16,0.09)]',
      swatchTop: 'bg-[#F5EBD4]',
      swatchAccent: 'bg-[#B45309]',
    },
    eink: {
      topBg: 'bg-[#EFE6D2]',
      bottomBg: 'bg-[#E5DAC0]',
      digitText: 'text-[#2A1E10]',
      mutedText: 'text-[#2A1E10]/65',
      accentText: 'text-[#9A4B08]',
      accentFill: 'bg-[#9A4B08]',
      border: 'border-[#2A1E10]/24',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#9A4B08]/65',
      shadow: 'shadow-[0_3px_0_rgba(42,30,16,0.12)]',
      swatchTop: 'bg-[#EFE6D2]',
      swatchAccent: 'bg-[#9A4B08]',
    },
  },
  {
    id: 'phosphor',
    label: 'Studio Phosphor',
    tagline: 'Crisp terminal emerald contrast',
    dark: {
      topBg: 'bg-[#0C1611]',
      bottomBg: 'bg-[#08100C]',
      digitText: 'text-[#86EFAC]',
      mutedText: 'text-[#86EFAC]/65',
      accentText: 'text-[#4ADE80]',
      accentFill: 'bg-[#22C55E]',
      border: 'border-[#86EFAC]/22',
      hinge: 'bg-black',
      pin: 'bg-[#4ADE80]/70',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#0C1611]',
      swatchAccent: 'bg-[#4ADE80]',
    },
    light: {
      topBg: 'bg-[#ECF5EF]',
      bottomBg: 'bg-[#DFECE4]',
      digitText: 'text-[#064E3B]',
      mutedText: 'text-[#064E3B]/65',
      accentText: 'text-[#047857]',
      accentFill: 'bg-[#059669]',
      border: 'border-[#064E3B]/18',
      hinge: 'bg-white',
      pin: 'bg-[#059669]/65',
      shadow: 'shadow-[0_14px_34px_rgba(6,78,59,0.08)]',
      swatchTop: 'bg-[#E5F1E9]',
      swatchAccent: 'bg-[#059669]',
    },
    eink: {
      topBg: 'bg-[#E3EBE4]',
      bottomBg: 'bg-[#D7E2D8]',
      digitText: 'text-[#0E3A2D]',
      mutedText: 'text-[#0E3A2D]/65',
      accentText: 'text-[#0E5B42]',
      accentFill: 'bg-[#0E5B42]',
      border: 'border-[#0E3A2D]/24',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#0E5B42]/65',
      shadow: 'shadow-[0_3px_0_rgba(14,58,45,0.12)]',
      swatchTop: 'bg-[#E3EBE4]',
      swatchAccent: 'bg-[#0E5B42]',
    },
  },
  {
    id: 'cobalt',
    label: 'Swiss Cobalt',
    tagline: 'Cool slate & glacier precision',
    dark: {
      topBg: 'bg-[#0E1626]',
      bottomBg: 'bg-[#0A101D]',
      digitText: 'text-[#E0EEFF]',
      mutedText: 'text-[#93C5FD]/70',
      accentText: 'text-[#60A5FA]',
      accentFill: 'bg-[#3B82F6]',
      border: 'border-[#60A5FA]/24',
      hinge: 'bg-black',
      pin: 'bg-[#60A5FA]/75',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#0E1626]',
      swatchAccent: 'bg-[#60A5FA]',
    },
    light: {
      topBg: 'bg-[#EEF3FA]',
      bottomBg: 'bg-[#E1E9F5]',
      digitText: 'text-[#0F172A]',
      mutedText: 'text-[#0F172A]/60',
      accentText: 'text-[#1D4ED8]',
      accentFill: 'bg-[#2563EB]',
      border: 'border-[#0F172A]/15',
      hinge: 'bg-white',
      pin: 'bg-[#2563EB]/65',
      shadow: 'shadow-[0_14px_34px_rgba(15,23,42,0.08)]',
      swatchTop: 'bg-[#E6EEF8]',
      swatchAccent: 'bg-[#2563EB]',
    },
    eink: {
      topBg: 'bg-[#E3E8EF]',
      bottomBg: 'bg-[#D7DEE8]',
      digitText: 'text-[#131C2B]',
      mutedText: 'text-[#131C2B]/65',
      accentText: 'text-[#1D4ED8]',
      accentFill: 'bg-[#1D4ED8]',
      border: 'border-[#131C2B]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#1D4ED8]/65',
      shadow: 'shadow-[0_3px_0_rgba(19,28,43,0.12)]',
      swatchTop: 'bg-[#E3E8EF]',
      swatchAccent: 'bg-[#1D4ED8]',
    },
  },
  {
    id: 'crimson',
    label: 'Crimson Leica',
    tagline: 'Precision charcoal & crimson dot',
    dark: {
      topBg: 'bg-[#1B1214]',
      bottomBg: 'bg-[#140D0F]',
      digitText: 'text-[#FDE8E8]',
      mutedText: 'text-[#FCA5A5]/65',
      accentText: 'text-[#F87171]',
      accentFill: 'bg-[#DC2626]',
      border: 'border-[#F87171]/22',
      hinge: 'bg-black',
      pin: 'bg-[#DC2626]',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#1B1214]',
      swatchAccent: 'bg-[#EF4444]',
    },
    light: {
      topBg: 'bg-[#FBF1F1]',
      bottomBg: 'bg-[#F3E3E3]',
      digitText: 'text-[#241114]',
      mutedText: 'text-[#241114]/60',
      accentText: 'text-[#B91C1C]',
      accentFill: 'bg-[#DC2626]',
      border: 'border-[#241114]/15',
      hinge: 'bg-white',
      pin: 'bg-[#DC2626]',
      shadow: 'shadow-[0_14px_34px_rgba(36,17,20,0.08)]',
      swatchTop: 'bg-[#F8E9E9]',
      swatchAccent: 'bg-[#DC2626]',
    },
    eink: {
      topBg: 'bg-[#EFE3E1]',
      bottomBg: 'bg-[#E5D6D3]',
      digitText: 'text-[#241213]',
      mutedText: 'text-[#241213]/65',
      accentText: 'text-[#A81A1A]',
      accentFill: 'bg-[#A81A1A]',
      border: 'border-[#241213]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#A81A1A]',
      shadow: 'shadow-[0_3px_0_rgba(36,18,19,0.12)]',
      swatchTop: 'bg-[#EFE3E1]',
      swatchAccent: 'bg-[#A81A1A]',
    },
  },
  {
    id: 'matcha',
    label: 'Matcha Sage',
    tagline: 'Botanical olive & calm focus',
    dark: {
      topBg: 'bg-[#141A12]',
      bottomBg: 'bg-[#0F140D]',
      digitText: 'text-[#D9E8CB]',
      mutedText: 'text-[#BEF264]/60',
      accentText: 'text-[#A3E635]',
      accentFill: 'bg-[#84CC16]',
      border: 'border-[#A3E635]/20',
      hinge: 'bg-black',
      pin: 'bg-[#84CC16]',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#141A12]',
      swatchAccent: 'bg-[#A3E635]',
    },
    light: {
      topBg: 'bg-[#F2F5EC]',
      bottomBg: 'bg-[#E5EBDB]',
      digitText: 'text-[#1E2914]',
      mutedText: 'text-[#1E2914]/60',
      accentText: 'text-[#4D7C0F]',
      accentFill: 'bg-[#65A30D]',
      border: 'border-[#1E2914]/15',
      hinge: 'bg-white',
      pin: 'bg-[#65A30D]',
      shadow: 'shadow-[0_14px_34px_rgba(30,41,20,0.08)]',
      swatchTop: 'bg-[#ECF0E3]',
      swatchAccent: 'bg-[#65A30D]',
    },
    eink: {
      topBg: 'bg-[#E8ECE0]',
      bottomBg: 'bg-[#DCE2D2]',
      digitText: 'text-[#1E2615]',
      mutedText: 'text-[#1E2615]/65',
      accentText: 'text-[#3F6212]',
      accentFill: 'bg-[#3F6212]',
      border: 'border-[#1E2615]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#3F6212]',
      shadow: 'shadow-[0_3px_0_rgba(30,38,21,0.12)]',
      swatchTop: 'bg-[#E8ECE0]',
      swatchAccent: 'bg-[#3F6212]',
    },
  },
  {
    id: 'terracotta',
    label: 'Terracotta Clay',
    tagline: 'Sun-baked earthen ceramic tone',
    dark: {
      topBg: 'bg-[#1F1410]',
      bottomBg: 'bg-[#170E0B]',
      digitText: 'text-[#FBD8C5]',
      mutedText: 'text-[#FDBA74]/65',
      accentText: 'text-[#FB923C]',
      accentFill: 'bg-[#EA580C]',
      border: 'border-[#FDBA74]/22',
      hinge: 'bg-black',
      pin: 'bg-[#FB923C]',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#1F1410]',
      swatchAccent: 'bg-[#FB923C]',
    },
    light: {
      topBg: 'bg-[#FAF0EA]',
      bottomBg: 'bg-[#F1E1D8]',
      digitText: 'text-[#2C1810]',
      mutedText: 'text-[#2C1810]/60',
      accentText: 'text-[#9A3412]',
      accentFill: 'bg-[#C2410C]',
      border: 'border-[#2C1810]/15',
      hinge: 'bg-white',
      pin: 'bg-[#C2410C]',
      shadow: 'shadow-[0_14px_34px_rgba(44,24,16,0.08)]',
      swatchTop: 'bg-[#F5E7DF]',
      swatchAccent: 'bg-[#C2410C]',
    },
    eink: {
      topBg: 'bg-[#EFE4DB]',
      bottomBg: 'bg-[#E5D7CC]',
      digitText: 'text-[#2B1911]',
      mutedText: 'text-[#2B1911]/65',
      accentText: 'text-[#9A3412]',
      accentFill: 'bg-[#9A3412]',
      border: 'border-[#2B1911]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#9A3412]',
      shadow: 'shadow-[0_3px_0_rgba(43,25,17,0.12)]',
      swatchTop: 'bg-[#EFE4DB]',
      swatchAccent: 'bg-[#9A3412]',
    },
  },
  {
    id: 'indigo',
    label: 'Midnight Indigo',
    tagline: 'Deep twilight violet clarity',
    dark: {
      topBg: 'bg-[#121224]',
      bottomBg: 'bg-[#0C0C1B]',
      digitText: 'text-[#E0E7FF]',
      mutedText: 'text-[#A5B4FC]/68',
      accentText: 'text-[#818CF8]',
      accentFill: 'bg-[#6366F1]',
      border: 'border-[#818CF8]/24',
      hinge: 'bg-black',
      pin: 'bg-[#818CF8]',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.75)]',
      swatchTop: 'bg-[#121224]',
      swatchAccent: 'bg-[#818CF8]',
    },
    light: {
      topBg: 'bg-[#F0F1FA]',
      bottomBg: 'bg-[#E3E5F5]',
      digitText: 'text-[#1A1A36]',
      mutedText: 'text-[#1A1A36]/60',
      accentText: 'text-[#4338CA]',
      accentFill: 'bg-[#4F46E5]',
      border: 'border-[#1A1A36]/15',
      hinge: 'bg-white',
      pin: 'bg-[#4F46E5]',
      shadow: 'shadow-[0_14px_34px_rgba(26,26,54,0.08)]',
      swatchTop: 'bg-[#E8EAF7]',
      swatchAccent: 'bg-[#4F46E5]',
    },
    eink: {
      topBg: 'bg-[#E6E6EE]',
      bottomBg: 'bg-[#DADAE6]',
      digitText: 'text-[#19192D]',
      mutedText: 'text-[#19192D]/65',
      accentText: 'text-[#3730A3]',
      accentFill: 'bg-[#3730A3]',
      border: 'border-[#19192D]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#3730A3]',
      shadow: 'shadow-[0_3px_0_rgba(25,25,45,0.12)]',
      swatchTop: 'bg-[#E6E6EE]',
      swatchAccent: 'bg-[#3730A3]',
    },
  },
  {
    id: 'sakura',
    label: 'Rose Quartz',
    tagline: 'Soft blush stone & rose ink',
    dark: {
      topBg: 'bg-[#1E1319]',
      bottomBg: 'bg-[#160D12]',
      digitText: 'text-[#FCE7F3]',
      mutedText: 'text-[#F9A8D4]/65',
      accentText: 'text-[#F472B6]',
      accentFill: 'bg-[#EC4899]',
      border: 'border-[#F472B6]/22',
      hinge: 'bg-black',
      pin: 'bg-[#F472B6]',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#1E1319]',
      swatchAccent: 'bg-[#F472B6]',
    },
    light: {
      topBg: 'bg-[#FDF1F6]',
      bottomBg: 'bg-[#F6E2EB]',
      digitText: 'text-[#2D1220]',
      mutedText: 'text-[#2D1220]/60',
      accentText: 'text-[#BE185D]',
      accentFill: 'bg-[#DB2777]',
      border: 'border-[#2D1220]/15',
      hinge: 'bg-white',
      pin: 'bg-[#DB2777]',
      shadow: 'shadow-[0_14px_34px_rgba(45,18,32,0.08)]',
      swatchTop: 'bg-[#F9E7F0]',
      swatchAccent: 'bg-[#DB2777]',
    },
    eink: {
      topBg: 'bg-[#EFE3E8]',
      bottomBg: 'bg-[#E5D6DC]',
      digitText: 'text-[#2A141E]',
      mutedText: 'text-[#2A141E]/65',
      accentText: 'text-[#9D174D]',
      accentFill: 'bg-[#9D174D]',
      border: 'border-[#2A141E]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#9D174D]',
      shadow: 'shadow-[0_3px_0_rgba(42,20,30,0.12)]',
      swatchTop: 'bg-[#EFE3E8]',
      swatchAccent: 'bg-[#9D174D]',
    },
  },
  {
    id: 'nordic',
    label: 'Nordic Teal',
    tagline: 'Arctic fjord slate & seafoam',
    dark: {
      topBg: 'bg-[#0D1A1B]',
      bottomBg: 'bg-[#081213]',
      digitText: 'text-[#CCFBF1]',
      mutedText: 'text-[#5EEAD4]/65',
      accentText: 'text-[#2DD4BF]',
      accentFill: 'bg-[#14B8A6]',
      border: 'border-[#2DD4BF]/22',
      hinge: 'bg-black',
      pin: 'bg-[#2DD4BF]',
      shadow: 'shadow-[0_18px_40px_rgba(0,0,0,0.72)]',
      swatchTop: 'bg-[#0D1A1B]',
      swatchAccent: 'bg-[#2DD4BF]',
    },
    light: {
      topBg: 'bg-[#EDF7F6]',
      bottomBg: 'bg-[#DFEFEF]',
      digitText: 'text-[#0F2928]',
      mutedText: 'text-[#0F2928]/60',
      accentText: 'text-[#0F766E]',
      accentFill: 'bg-[#0D9488]',
      border: 'border-[#0F2928]/15',
      hinge: 'bg-white',
      pin: 'bg-[#0D9488]',
      shadow: 'shadow-[0_14px_34px_rgba(15,41,40,0.08)]',
      swatchTop: 'bg-[#E4F2F1]',
      swatchAccent: 'bg-[#0D9488]',
    },
    eink: {
      topBg: 'bg-[#E2ECEA]',
      bottomBg: 'bg-[#D6E3E0]',
      digitText: 'text-[#122625]',
      mutedText: 'text-[#122625]/65',
      accentText: 'text-[#115E59]',
      accentFill: 'bg-[#115E59]',
      border: 'border-[#122625]/22',
      hinge: 'bg-[#F2EFE6]',
      pin: 'bg-[#115E59]',
      shadow: 'shadow-[0_3px_0_rgba(18,38,37,0.12)]',
      swatchTop: 'bg-[#E2ECEA]',
      swatchAccent: 'bg-[#115E59]',
    },
  },
];

export function getFlipSkinPalette(skin: FlipSkin, theme: ThemeMode): FlipTilePalette {
  const entry = FLIP_SKINS.find((s) => s.id === skin) ?? FLIP_SKINS[0];
  if (theme === 'dark') return entry.dark;
  if (theme === 'eink') return entry.eink;
  return entry.light;
}

interface FlipUnitCardProps {
  value: string;
  palette: FlipTilePalette;
  fontMeta: ClockFontOption;
  topCenterLabel?: string;
  topLeftBadge?: string;
  bottomLeftLabel?: string;
  bottomRightLabel?: string;
  bottomProgressRatio?: number;
  isRunningState?: boolean;
  showCornerDetails: boolean;
}

const FlipUnitCard = memo(function FlipUnitCard({
  value,
  palette,
  fontMeta,
  topCenterLabel,
  topLeftBadge,
  bottomLeftLabel,
  bottomRightLabel,
  bottomProgressRatio,
  isRunningState,
  showCornerDetails,
}: FlipUnitCardProps) {
  const [pair, setPair] = useState<{ curr: string; prev: string; flipKey: number }>({
    curr: value,
    prev: value,
    flipKey: 0,
  });

  if (value !== pair.curr) {
    setPair({
      curr: value,
      prev: pair.curr,
      flipKey: pair.flipKey + 1,
    });
  }

  const isFlipping = pair.flipKey > 0;
  const digitStyle = {
    fontFamily: fontMeta.family,
    letterSpacing: fontMeta.letterSpacing,
    fontVariantNumeric: 'tabular-nums' as const,
    fontFeatureSettings: '"tnum" 1',
  };
  const digitClass = `flip-digit-scale ${fontMeta.weightClass} tabular-nums`;

  return (
    <div
      className={`flip-stage flip-tile-container relative w-full h-[min(254px,34.5dvh)] sm:h-[min(300px,36dvh)] rounded-[32px] sm:rounded-[38px] border overflow-hidden select-none transition-colors duration-300 ${palette.border} ${palette.shadow}`}
    >
      {/* 1. Static Upper Half (reveals NEXT value when top flap folds down) */}
      <div
        className={`absolute inset-x-0 top-0 h-1/2 overflow-hidden ${palette.topBg} ${palette.digitText}`}
      >
        <div className="absolute inset-x-0 top-0 h-[200%] flex items-center justify-center">
          <span className={digitClass} style={digitStyle}>
            {pair.curr}
          </span>
        </div>
      </div>

      {/* 2. Static Lower Half (holds PREV value until bottom flap unfolds over it) */}
      <div
        className={`absolute inset-x-0 bottom-0 h-1/2 overflow-hidden ${palette.bottomBg} ${palette.digitText}`}
      >
        <div className="absolute inset-x-0 bottom-0 h-[200%] flex items-center justify-center">
          <span className={digitClass} style={digitStyle}>
            {pair.prev}
          </span>
        </div>
      </div>

      {/* 3. GPU Animated Falling Top Flap (PREV top folding down 0 -> -90deg) */}
      {isFlipping && (
        <div
          key={`top-${pair.flipKey}`}
          className={`flip-flap-top absolute inset-x-0 top-0 h-1/2 overflow-hidden z-20 ${palette.topBg} ${palette.digitText}`}
        >
          <div className="absolute inset-x-0 top-0 h-[200%] flex items-center justify-center">
            <span className={digitClass} style={digitStyle}>
              {pair.prev}
            </span>
          </div>
          <span
            aria-hidden="true"
            className="flip-shade-top pointer-events-none absolute inset-0 bg-black"
          />
        </div>
      )}

      {/* 4. GPU Animated Unfolding Bottom Flap (CURR bottom swinging 90 -> 0deg) */}
      {isFlipping && (
        <div
          key={`bot-${pair.flipKey}`}
          className={`flip-flap-bottom absolute inset-x-0 bottom-0 h-1/2 overflow-hidden z-30 ${palette.bottomBg} ${palette.digitText}`}
        >
          <div className="absolute inset-x-0 bottom-0 h-[200%] flex items-center justify-center">
            <span className={digitClass} style={digitStyle}>
              {pair.curr}
            </span>
          </div>
          <span
            aria-hidden="true"
            className="flip-shade-bottom pointer-events-none absolute inset-0 bg-black"
          />
        </div>
      )}

      {/* Subtle Top Bezel Rim Highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-white/10 z-40"
      />

      {/* 5. Razor-Sharp Mechanical Center Hinge Seam & Side Pins */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2.5px] sm:h-[3px] z-40 ${palette.hinge}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 w-1 h-3 rounded-full z-40 opacity-55 ${palette.pin}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-3 rounded-full z-40 opacity-55 ${palette.pin}`}
      />

      {/* Subtle Integrated Progress Hairline Along Bottom Edge */}
      {typeof bottomProgressRatio === 'number' && bottomProgressRatio > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 bottom-0 h-[2.5px] z-40 overflow-hidden rounded-full opacity-55"
        >
          <div
            className={`h-full transition-[width] duration-500 ease-out ${palette.accentFill}`}
            style={{ width: `${Math.max(2, Math.min(100, bottomProgressRatio * 100))}%` }}
          />
        </div>
      )}

      {/* 6. Quiet Corner Metadata Overlay */}
      {showCornerDetails && (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col justify-between px-5 py-3.5 sm:px-6 sm:py-4">
          <div className="relative flex items-center justify-center min-h-[18px]">
            {topLeftBadge && (
              <span
                className={`absolute left-0 text-xs sm:text-sm font-bold font-mono-tabular ${palette.accentText}`}
              >
                {topLeftBadge}
              </span>
            )}
            {topCenterLabel && (
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={topCenterLabel}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className={`text-xs sm:text-sm font-bold tracking-wide transition-opacity ${
                    isRunningState === false ? 'opacity-65' : ''
                  } ${palette.mutedText}`}
                >
                  {topCenterLabel}
                </motion.span>
              </AnimatePresence>
            )}
          </div>

          <div className="flex items-center justify-between min-h-[18px]">
            <span className={`text-xs sm:text-sm font-bold ${palette.mutedText}`}>
              {bottomLeftLabel ?? ''}
            </span>
            <span
              className={`text-xs sm:text-sm font-bold font-mono-tabular ${palette.mutedText}`}
            >
              {bottomRightLabel ?? ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
});

interface FlipClockDisplayProps {
  displaySeconds: number;
  theme: ThemeMode;
  skin: FlipSkin;
  clockFont?: ClockFontStyle;
  mode: TimerMode;
  phase: PhaseType;
  isRunning: boolean;
  isIgnition: boolean;
  adaptiveLadderActive: boolean;
  showDialCaption: boolean;
  progress: number;
  completedRounds: number;
  longBreakInterval: number;
  earnedBreakMinutes: number;
  graceSecondsRemaining: number | null;
  onToggleRun: () => void;
}

export const FlipClockDisplay = memo(function FlipClockDisplay({
  displaySeconds,
  theme,
  skin,
  clockFont = 'classic',
  mode,
  phase,
  isRunning,
  isIgnition,
  adaptiveLadderActive,
  showDialCaption,
  progress,
  completedRounds,
  longBreakInterval,
  earnedBreakMinutes,
  graceSecondsRemaining,
  onToggleRun,
}: FlipClockDisplayProps) {
  const safeSec = Math.max(0, Math.floor(displaySeconds));
  const hours = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;

  const minsStr = String(mins).padStart(2, '0');
  const secsStr = String(secs).padStart(2, '0');
  const hoursBadge = hours > 0 ? `${hours}h` : undefined;

  const palette = getFlipSkinPalette(skin, theme);
  const fontMeta = getClockFontMeta(clockFont);
  const clampedProgress = Math.max(0, Math.min(1, progress));
  const pctText = `${Math.round(clampedProgress * 100)}%`;

  const phaseTitle = isIgnition
    ? 'Ignition · 5m'
    : mode === 'countup'
      ? phase === 'focus'
        ? 'Count Up'
        : 'Earned Break'
      : phase === 'focus'
        ? adaptiveLadderActive
          ? 'Ladder Focus'
          : 'Focus'
        : phase === 'shortBreak'
          ? 'Short Break'
          : 'Long Break';

  const statusTag =
    graceSecondsRemaining !== null && !isRunning
      ? `Grace ${graceSecondsRemaining}s`
      : isRunning
        ? 'Running'
        : 'Paused';

  const roundTag =
    phase === 'focus' && mode === 'countdown'
      ? `R${(completedRounds % longBreakInterval) + 1}/${longBreakInterval}`
      : earnedBreakMinutes > 0
        ? `+${earnedBreakMinutes}m`
        : mode === 'countup'
          ? 'Flow'
          : undefined;

  return (
    <div className="flex flex-col items-center justify-center w-full">
      <motion.button
        type="button"
        onClick={onToggleRun}
        whileTap={{ scale: 0.976 }}
        animate={{ scale: isRunning ? 1 : 0.992 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        aria-label={isRunning ? 'Pause flip clock timer' : 'Start flip clock timer'}
        className="group w-[min(360px,87vw)] sm:w-[min(410px,45dvh)] flex flex-col gap-3.5 sm:gap-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-6 focus-visible:outline-black dark:focus-visible:outline-white rounded-[36px] will-change-transform"
      >
        <FlipUnitCard
          value={minsStr}
          palette={palette}
          fontMeta={fontMeta}
          topCenterLabel={phaseTitle}
          topLeftBadge={hoursBadge}
          bottomLeftLabel={roundTag}
          showCornerDetails={showCornerDetailsOr(showDialCaption)}
        />

        <FlipUnitCard
          value={secsStr}
          palette={palette}
          fontMeta={fontMeta}
          topCenterLabel={statusTag}
          bottomRightLabel={pctText}
          bottomProgressRatio={clampedProgress}
          isRunningState={isRunning}
          showCornerDetails={showCornerDetailsOr(showDialCaption)}
        />
      </motion.button>
    </div>
  );
});

function showCornerDetailsOr(val: boolean): boolean {
  return Boolean(val);
}
