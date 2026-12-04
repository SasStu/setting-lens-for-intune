import { DEFENDER_HOST } from '../core/constants';

/** storage.session key: Defender machine id -> Entra device id, as the Defender content script read them. */
export const PAIRS_KEY = 'defenderPairs';
export type Pairs = Record<string, string>;
export interface Pair { machineId: string; entraId: string }
const MACHINE = /^[0-9a-f]{40}$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX = 500;

/** A pair message from the Defender content script, or null when anything about it is off. */
export function acceptPair(msg: unknown, senderUrl: string | undefined): Pair | null {
  try {
    if (!senderUrl || new URL(senderUrl).hostname !== DEFENDER_HOST) return null;
  } catch {
    return null;
  }
  if (typeof msg !== 'object' || msg === null) return null;
  const m = msg as Record<string, unknown>;
  if (m.type !== 'defenderPair' || typeof m.machineId !== 'string' || typeof m.entraId !== 'string') return null;
  const machineId = m.machineId.toLowerCase();
  const entraId = m.entraId.toLowerCase();
  return MACHINE.test(machineId) && GUID.test(entraId) ? { machineId, entraId } : null;
}

/** Adds a pair as the newest; a newer pair for the same machine replaces the old one. Keeps the newest 500. */
export function withPair(p: Pairs, pair: Pair): Pairs {
  const next: Pairs = { ...p };
  delete next[pair.machineId];
  next[pair.machineId] = pair.entraId;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) delete next[k];
  return next;
}

export const machineIdFor = (p: Pairs, entraId: string): string | null =>
  Object.entries(p).find(([, e]) => e === entraId.toLowerCase())?.[0] ?? null;
