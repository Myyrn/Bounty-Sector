// war/tactics.js — the Army Tactics dials (kb war__kb.md: Army Tactics), set per detachment. All numbers are placeholders.
// `aggressive` and `defensive` are the older names of Seek Battle and Garrison/Hold (AI-War uses them).
const base = { atk: 1, def: 1, screen: 1, speed: 1, supply: 1, siege: 1 }
const seek = { ...base, atk: 1.15, def: 0.9 }, hold = { ...base, atk: 0.9, def: 1.15, screen: 1.1 }
export const TACTICS = { balanced: base, seek_battle: seek, raid: { ...base, def: 0.9 }, forced_march: { ...base, atk: 0.9, def: 0.9, screen: 0.8, speed: 1.5, supply: 0.85 },
  siege: { ...base, atk: 0.9, def: 0.9, siege: 1.5 }, hold, screen: { ...base, atk: 0.7, def: 0.9, screen: 1.4 }, blockade: { ...base, atk: 0.9 }, aggressive: seek, defensive: hold }
export const TACTIC_IDS = Object.keys(TACTICS)
export const tacticStats = id => TACTICS[id] ?? base

/** Tactic Stances (kb Rules > Battle Resolution). The player's Contingents are always balanced; AI-War sets stances. */
const plain = { atk: 1, def: 1, screen: 1, charge: 1, flank: 1, cohesionLoss: 1 }
export const STANCES = { balanced: plain, hold_formation: { ...plain, atk: 0.9, def: 1.15, screen: 1.2 }, aggressive: { ...plain, atk: 1.15, def: 0.9, screen: 0.85, charge: 1.25 },
  cautious: { ...plain, atk: 0.9, charge: 0.8, cohesionLoss: 0.5 }, flanking: { ...plain, screen: 0.85, flank: 1.5 } }
export const stanceStats = id => STANCES[id] ?? plain
