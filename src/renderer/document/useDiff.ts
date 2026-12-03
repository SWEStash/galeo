import { useCallback, useEffect, useRef, useState } from 'react';
import { RENDER_ANYWAY_BUDGET_MS, RenderCancelled, RenderTimeout, type RenderClient } from '../worker/client';
import { createDiffModel, type DiffModel } from './diff-model';

/** How reading a patch ended. */
type Settled =
  | { status: 'ready'; model: DiffModel }
  /** No file in it: it shows as source, as a `.diff` did before (ADR-039). */
  | { status: 'none' }
  /** Past the line limit (ADR-039 "Limits"). */
  | { status: 'too-large' }
  /** `slow`: over the render budget; `cancelled`: by the reader (ADR-020); `error`: the worker broke. */
  | { status: 'failed'; reason: 'slow' | 'cancelled' | 'error' };

type DiffState = (
  | { status: 'idle' }
  /** `model` is the last patch's while a new version of the text is read. */
  | { status: 'pending'; model: DiffModel | null }
  | Settled
) & { retry: () => void; cancel: () => void };

/**
 * The rendered diff for `text`: the worker reads it once `wanted` (the rendered view shows), on the
 * render budget, or Render anyway's when `readerAsked`. A failure stays until `retry`.
 */
export function useDiff(client: RenderClient | null, text: string | null, wanted: boolean, { readerAsked = false }: { readerAsked?: boolean } = {}): DiffState {
  const [result, setResult] = useState<{ text: string; attempt: number; state: Settled } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const lastGood = useRef<DiffModel | null>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!client || text === null || !wanted) return;
    if (result?.text === text && result.attempt === attempt) return;
    let current = true;
    const controller = (running.current = new AbortController());
    client.diff(text, { ...(readerAsked ? { budgetMs: RENDER_ANYWAY_BUDGET_MS } : {}), signal: controller.signal }).then(
      (parsed) => {
        if (!current) return;
        let state: Settled;
        if (parsed.state === 'diff') {
          const model = createDiffModel(text, parsed.diff);
          lastGood.current = model;
          state = { status: 'ready', model };
        } else state = { status: parsed.state };
        setResult({ text, attempt, state });
      },
      (error: unknown) => {
        const reason = error instanceof RenderTimeout ? 'slow' : error instanceof RenderCancelled ? 'cancelled' : 'error';
        if (current) setResult({ text, attempt, state: { status: 'failed', reason } });
      },
    );
    return () => {
      current = false;
    };
  }, [client, text, wanted, result, attempt, readerAsked]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const cancel = useCallback(() => running.current?.abort(), []);
  if (result?.text === text && result.attempt === attempt) return { ...result.state, retry, cancel };
  if (text === null || !wanted) return { status: 'idle', retry, cancel };
  return { status: 'pending', model: lastGood.current, retry, cancel };
}
