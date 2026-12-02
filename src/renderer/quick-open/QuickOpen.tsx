import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import {
  Autocomplete,
  Collection,
  Dialog,
  Header,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Modal,
  ModalOverlay,
  Text,
  TextField,
  type Key,
} from 'react-aria-components';
import type { Platform } from '../../shared/keymap';
import type { QuickOpenEntry, QuickOpenResults } from '../../shared/quick-open';
import { keepCaretKeys } from '../overlay-keys';
import { plural } from '../../shared/words';
import { logFailure, reportFailure } from '../tabs/closed-tab';
import { Icon } from '../ui/icons';

/**
 * Quick open (UX F8): a field over main's results, open tabs and recent files first, then the
 * repository of the shown file as its search streams in. Enter opens (the tab if it's open),
 * Ctrl+Enter opens in a new window, Tab (or a row's fill icon) types the result's path into the
 * field, Esc closes. The page opens only by the ids main gave it.
 */
export function QuickOpen({ platform, onClose, say }: { platform: Platform; onClose: () => void; say: (message: string) => void }) {
  const [start, setStart] = useState<{ token: string; scope: string | null } | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<QuickOpenResults | null>(null);
  /** What a screen reader hears after Tab filled the field. */
  const [filled, setFilled] = useState('');
  const latest = useRef({ token: '', query: '' });
  const newWindow = useRef(false);
  /** Enter came before main answered what was typed: it opens the first result of that answer. */
  const enterPending = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // The field takes the focus (after the dialog's own focus handling, which runs first).
  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    let current = true;
    let token = '';
    const closeFailed = logFailure('closing quick open');
    void window.galeo.quickOpen.start().then((started) => {
      token = started.token;
      if (!current) return void window.galeo.quickOpen.close(token).catch(closeFailed);
      latest.current = { token, query: '' };
      setStart(started);
    }, (error: unknown) => current && reportFailure(say, "Couldn't start quick open")(error));
    const stop = window.galeo.quickOpen.onResults((next) => {
      if (next.token === latest.current.token && next.query === latest.current.query) setResults(next);
    });
    return () => {
      current = false;
      stop();
      if (token) void window.galeo.quickOpen.close(token).catch(closeFailed);
    };
  }, []);

  useEffect(() => {
    if (!start) return;
    latest.current = { token: start.token, query };
    let current = true;
    void window.galeo.quickOpen.query(start.token, query).then((next) => {
      if (current && next.query === latest.current.query) setResults(next);
    }, (error: unknown) => current && reportFailure(say, "Couldn't search")(error));
    return () => {
      current = false;
    };
  }, [start, query]);

  const entries = new Map((results?.sections ?? []).flatMap((section) => section.entries.map((entry) => [entry.id, entry] as const)));
  const choose = (key: Key) => {
    const entry = entries.get(String(key));
    if (!entry || !start) return;
    if (entry.folder) return setQuery(entry.fill);
    void window.galeo.quickOpen.open(start.token, entry.id, newWindow.current).catch(() => say(`Couldn't open ${entry.name}`));
    onClose();
  };
  const fill = (entry: QuickOpenEntry) => {
    setQuery(entry.fill);
    setFilled(`Filled ${entry.fill}`);
  };
  const type = (next: string) => {
    setQuery(next);
    setFilled('');
  };
  // A stable list: the collection rebuilds whenever its items change identity.
  const sections = useMemo(() => (results?.sections ?? []).filter((section) => section.entries.length > 0), [results]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (keepCaretKeys(event)) return;
    if (event.key === 'Tab' && !event.shiftKey) {
      // The highlighted result, if any: its fill icon names it. (The field's aria-activedescendant
      // follows the highlight only after a moment, so a quick Tab would miss it.)
      const id = event.currentTarget.querySelector('[role="option"][data-focused] [data-entry]')?.getAttribute('data-entry');
      const entry = id ? entries.get(id) : undefined;
      if (!entry) return;
      event.preventDefault();
      event.stopPropagation();
      return fill(entry);
    }
    if (event.key !== 'Enter') return;
    // Read by the choice Enter makes a moment later: Ctrl+Enter (⌘ on macOS) opens a new window.
    newWindow.current = platform === 'darwin' ? event.metaKey : event.ctrlKey;
    // The list still answers an earlier query (the reader typed faster than main answered).
    if (results?.query !== query) {
      event.preventDefault();
      event.stopPropagation();
      enterPending.current = true;
      return;
    }
    // Nothing chosen (the field changed without typing, as after going into a folder, or the option
    // chosen before is gone with the results it was in): the first one.
    const first = sections[0]?.entries[0];
    const chosen = input.current?.getAttribute('aria-activedescendant');
    if (first && (!chosen || !document.getElementById(chosen))) {
      event.preventDefault();
      event.stopPropagation();
      choose(first.id);
    }
  };

  useEffect(() => {
    if (!enterPending.current || results?.query !== query) return;
    enterPending.current = false;
    const first = sections[0]?.entries[0];
    if (first) choose(first.id);
  });

  const count = results?.sections.reduce((sum, section) => sum + section.entries.length, 0) ?? 0;
  const searching = results?.sections.some((section) => section.walking) ?? false;
  return (
    <ModalOverlay className="modal-overlay quick-open-overlay" isOpen isDismissable onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Modal className="modal quick-open">
        <Dialog className="quick-open-dialog" aria-label="Quick open" data-testid="quick-open">
          <div className="quick-open-body" onKeyDownCapture={onKeyDown}>
            <Autocomplete inputValue={query} onInputChange={type}>
              <TextField className="quick-open-field">
                <Icon name="search" />
                <Label className="visually-hidden">Open a file by name, or type ~/ or / for a path</Label>
                {/* The combobox pattern (UX §7): the list below is always shown, so it's always expanded. */}
                <Input ref={input} role="combobox" aria-expanded className="quick-open-input" placeholder="Search files by name, or type ~/ or /" spellCheck={false} />
              </TextField>
              <ListBox
                className="quick-open-list"
                aria-label="Files"
                data-testid="quick-open-list"
                items={sections}
                onAction={choose}
                renderEmptyState={() => (
                  <p className="quick-open-empty" data-testid="quick-open-empty">
                    {start?.scope ? `No matches in ${start.scope}. ` : 'No matches. '}Type ~/… or /… to open any path.
                  </p>
                )}
              >
                {(section) => (
                  <ListBoxSection id={section.kind} className="quick-open-section">
                    <Header className="quick-open-header">
                      {section.title}
                      {section.walking ? ' · searching…' : section.truncated ? ' · stopped at its limit' : ''}
                    </Header>
                    <Collection items={section.entries}>{(entry) => <Entry entry={entry} onFill={fill} />}</Collection>
                  </ListBoxSection>
                )}
              </ListBox>
            </Autocomplete>
            <span className="visually-hidden" role="status" data-testid="quick-open-filled">
              {filled}
            </span>
            <span className="visually-hidden" role="status" data-testid="quick-open-count">
              {results ? `${plural(count, 'result', 'results')}${searching ? ', searching' : ''}` : ''}
            </span>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** Keeps a press on the fill icon from reaching the row, which would open the file. */
const stop = (event: SyntheticEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

function Entry({ entry, onFill }: { entry: QuickOpenEntry; onFill: (entry: QuickOpenEntry) => void }) {
  return (
    <ListBoxItem id={entry.id} textValue={entry.detail ? `${entry.name} ${entry.detail}` : entry.name} className="quick-open-item">
      <Text slot="label" className="quick-open-label">
        <span className="quick-open-name">{entry.name}</span>
        {entry.detail && (
          <span className="quick-open-detail">
            <bdi>{entry.detail}</bdi>
          </span>
        )}
      </Text>
      <Text slot="description" className="visually-hidden">
        Tab fills in its path
      </Text>
      {/* A mouse shortcut for Tab: an option's content is presentational, so it is hidden and not focusable. */}
      <span
        className="quick-open-fill"
        aria-hidden="true"
        title="Fill in the path (Tab)"
        data-entry={entry.id}
        onPointerDown={stop}
        onMouseDown={stop}
        onPointerUp={stop}
        onMouseUp={stop}
        onClick={(event) => {
          stop(event);
          onFill(entry);
        }}
      >
        ⇥
      </span>
    </ListBoxItem>
  );
}
