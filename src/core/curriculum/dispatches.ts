/**
 * Curated starter dispatches and practice groups for the Signal Sandbox.
 */

export type DispatchCategory = 'phrases' | 'callsigns' | 'curiosities' | 'practice';

export interface DispatchPreset {
  id: string;
  title: string;
  category: DispatchCategory;
  text: string;
}

export const SANDBOX_PRESETS: readonly DispatchPreset[] = [
  {
    id: 'cq-calling',
    title: 'General CQ Call',
    category: 'callsigns',
    text: 'CQ CQ DE W1AW W1AW K',
  },
  {
    id: 'greetings-73',
    title: 'Station Sign-Off',
    category: 'callsigns',
    text: 'GM OM TNX FER CALL 73 ES GUD DX SK',
  },
  {
    id: 'signal-report',
    title: 'Signal Report & QTH',
    category: 'phrases',
    text: 'UR RST 599 QTH BOSTON RIG 5W',
  },
  {
    id: 'weather-report',
    title: 'Coastal Weather Brief',
    category: 'phrases',
    text: 'WX CLEAR TEMP 18C WIND NW 12 KTS',
  },
  {
    id: 'maritime-beacon',
    title: 'Coast Station Test',
    category: 'callsigns',
    text: 'CQ DX DE K6KPH K6KPH AR K',
  },
  {
    id: 'what-hath-god-wrought',
    title: 'First Washington-Baltimore Wire',
    category: 'curiosities',
    text: 'WHAT HATH GOD WROUGHT',
  },
  {
    id: 'paris-standard',
    title: 'PARIS Timing Calibration',
    category: 'curiosities',
    text: 'PARIS PARIS PARIS',
  },
  {
    id: 'pangram-fox',
    title: 'Full Alphabet Check',
    category: 'curiosities',
    text: 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG',
  },
  {
    id: 'koch-starter-kmures',
    title: 'Early Koch Group (K M U R E S)',
    category: 'practice',
    text: 'ME US SUM SUE USE RUE RUM EMU MUSE USER SURE RUSE',
  },
  {
    id: 'common-short-words',
    title: 'High-Frequency Copy Drill',
    category: 'practice',
    text: 'THE AND FOR YOU ARE NOT BUT CAN HER WAS ONE OUR',
  },
  {
    id: 'numerals-check',
    title: 'Numerals & Slashes',
    category: 'practice',
    text: '01234 56789 599/1 73/88',
  },
] as const;
