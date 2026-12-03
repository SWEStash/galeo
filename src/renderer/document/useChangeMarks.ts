import { useCallback, useEffect, useRef, useState } from 'react';
import type { HeadReason, HeadText, TextEncoding } from '../../shared/documents';
import { baselines } from './change-marks';
import { changedRanges, type ChangedRanges } from './change-ranges';

/** How long a shown text waits before main keeps it as seen: a growing file doesn't write on every read. */
const SEEN_DELAY_MS = 1000;

/** Main's side of the marks (ADR-040): what the reader saw, kept across restarts, and the last commit. */
export interface KeptMarks {
  seen(text: string): void;
  lastSeen(): Promise<string | null>;
  head(): Promise<HeadText>;
}

export interface ChangeMarkInput {
  tabId: string;
  path: string;
  /** The file's text as last read; null before the first read. */
  text: string | null;
  /** The content hash of that read (its `version`). */
  version: string | null;
  /** The tab is shown. */
  active: boolean;
  editing: boolean;
  encoding: TextEncoding | null;
  /** What the marks compare with: the reader's last look (ADR-030), or the last commit (ADR-040). */
  compare?: 'look' | 'head';
  kept?: KeptMarks | undefined;
}

/**
 * What changed in a tab's file since the reader last looked (ADR-030), or since the last commit
 * (ADR-040). The first look takes the baseline, or the one main kept from an earlier run; leaving the
 * tab, clearing the marks and ending edit mode take a new one; while shown, changes add up against it,
 * and main keeps each text shown as seen. Edit mode shows none. Ranges are null when there is nothing to mark.
 */
export function useChangeMarks({ tabId, path, text, version, active, editing, encoding, compare = 'look', kept }: ChangeMarkInput): {
  ranges: ChangedRanges | null;
  tooLarge: boolean;
  /** Why there is no last commit to compare with, while comparing with it. */
  headReason: HeadReason | null;
  clear: () => void;
  /** The reader's own write, saved as `version` (a task box ticked while reading): a read of that version is seen, unmarked. */
  acceptNext: (version: string) => void;
} {
  const [ranges, setRanges] = useState<ChangedRanges | null>(null);
  // A document over the cap that changed since the reader looked: there is no baseline to mark against.
  const [tooLarge, setTooLarge] = useState(false);
  const [headReason, setHeadReason] = useState<HeadReason | null>(null);
  // Bumped when main's kept baseline arrives, to mark against it.
  const [recalled, setRecalled] = useState(0);
  const largeSeen = useRef<string | null>(null);
  const latest = useRef({ path, text });
  latest.current = { path, text };
  const keptRef = useRef(kept);
  keptRef.current = kept;

  // Main keeps what the reader saw: at once for a new baseline, a moment later for a text shown.
  const seenTimer = useRef<{ timer: ReturnType<typeof setTimeout>; text: string } | null>(null);
  const flushSeen = () => {
    const pending = seenTimer.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    seenTimer.current = null;
    keptRef.current?.seen(pending.text);
  };
  const seenSoon = (shown: string, delay = SEEN_DELAY_MS) => {
    if (seenTimer.current) clearTimeout(seenTimer.current.timer);
    seenTimer.current = { text: shown, timer: setTimeout(flushSeen, delay) };
    if (delay === 0) flushSeen();
  };
  useEffect(() => flushSeen, [tabId]);

  const look = (next: string | null) => {
    if (next !== null) {
      baselines.reset(tabId, latest.current.path, next);
      if (!baselines.tooLarge(next)) seenSoon(next, 0);
    }
    largeSeen.current = next;
    setRanges(null);
    setTooLarge(false);
  };

  // Leaving the tab, or ending edit mode: what it shows now is what the reader last looked at.
  const wasActive = useRef(active);
  const wasEditing = useRef(editing);
  useEffect(() => {
    if ((wasActive.current && !active) || (wasEditing.current && !editing)) look(latest.current.text);
    wasActive.current = active;
    wasEditing.current = editing;
  }, [active, editing]);

  // Another encoding is another text: it starts again, unmarked.
  const readIn = useRef(encoding);
  useEffect(() => {
    if (readIn.current !== encoding && readIn.current !== null) look(latest.current.text);
    readIn.current = encoding;
  }, [encoding]);

  // The baseline main kept from an earlier run (or another window), asked once per file.
  const asked = useRef<string | null>(null);
  const recall = (file: string, shown: string): boolean => {
    if (!keptRef.current || asked.current === file) return false;
    asked.current = file;
    void keptRef.current
      .lastSeen()
      .catch(() => null)
      .then((before) => {
        if (latest.current.path !== file || baselines.get(tabId, file) !== null) return;
        if (before !== null && !baselines.tooLarge(before)) baselines.reset(tabId, file, before);
        else {
          baselines.ensure(tabId, file, latest.current.text ?? shown);
          seenSoon(latest.current.text ?? shown, 0);
        }
        setRecalled((n) => n + 1);
      });
    return true;
  };

  // The last commit's text while comparing with it, read again with each new text (a commit moves HEAD).
  const [head, setHead] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (compare !== 'head' || !active || editing || text === null || !keptRef.current) {
      setHead(null);
      setHeadReason(null);
      return;
    }
    let current = true;
    void keptRef.current
      .head()
      .catch((): HeadText => ({ kind: 'none', reason: 'failed' }))
      .then((found) => {
        if (!current) return;
        setHead(found.kind === 'text' ? { text: found.text } : null);
        setHeadReason(found.kind === 'none' ? found.reason : null);
      });
    return () => {
      current = false;
    };
  }, [compare, active, editing, text, version, tabId]);

  const ownWrite = useRef<string | null>(null);
  useEffect(() => {
    if (text === null || editing || !active) return;
    if (ownWrite.current !== null && text !== baselines.get(tabId, path)) {
      // Only the version the write saved: a change that landed after it is still marked.
      const own = version === ownWrite.current;
      ownWrite.current = null;
      if (own) return look(text);
    }
    if (baselines.tooLarge(text)) {
      if (largeSeen.current !== null && largeSeen.current !== text) setTooLarge(true);
      largeSeen.current ??= text;
      return;
    }
    if (baselines.get(tabId, path) === null && recall(path, text)) return;
    if (baselines.get(tabId, path) === null) {
      baselines.ensure(tabId, path, text);
      seenSoon(text, 0);
    } else seenSoon(text);
    const base = compare === 'head' ? (head?.text ?? null) : baselines.get(tabId, path);
    if (base === null || base === text) return setRanges(null);
    let current = true;
    void changedRanges(base, text).then((found) => {
      if (current) setRanges(found.changed.length || found.removedAt.length ? found : null);
    });
    return () => {
      current = false;
    };
  }, [tabId, path, text, version, active, editing, encoding, recalled, compare, head]);

  const clear = useCallback(() => look(latest.current.text), [tabId]);
  const acceptNext = useCallback((saved: string) => void (ownWrite.current = saved), []);
  return { ranges, tooLarge, headReason: compare === 'head' ? headReason : null, clear, acceptNext };
}
