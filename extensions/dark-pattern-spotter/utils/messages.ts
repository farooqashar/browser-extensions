import type { Finding } from './detectors';

export const HIGHLIGHTS = 'darkPatternHighlights';

export type PageCommand =
  | { type: 'get-findings' | 'rescan' | 'uncheck-all-prechecked' }
  | { type: 'scroll-to-finding'; id: string }
  | { type: 'toggle-highlights'; enabled: boolean };

export type BackgroundMessage =
  | { type: 'observe-timers'; page: string; documentId: string; timers: { selector: string; seconds: number }[] }
  | { type: 'finding-count'; count: number; high: boolean };

export type PageResponse =
  | { ok: true; findings: Finding[]; highlights: boolean; actionable: number; unchecked?: number }
  | { ok: false; error: string };
