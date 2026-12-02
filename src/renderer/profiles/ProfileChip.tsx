import { useEffect, useId, useState } from 'react';
import {
  Button,
  ColorSwatch,
  ColorSwatchPicker,
  ColorSwatchPickerItem,
  Dialog,
  FieldError,
  Form,
  Header,
  Heading,
  Input,
  Label,
  Menu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
  Separator,
  Text,
  TextField,
} from 'react-aria-components';
import { ACCENTS, accentOf } from '../../shared/accents';
import type { PreviousSession, ProfileRefusal, ProfileResult, ProfilesState } from '../../shared/contracts';
import { useCommands, useDispatcher } from '../commands/useCommands';
import { MenuKey } from '../ui/MenuKey';
import { plural } from '../../shared/words';
import { logFailure, reportFailure } from '../tabs/closed-tab';

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const REFUSALS: Record<ProfileRefusal, string> = {
  empty: 'Give the profile a name.',
  'too-long': 'Use at most 64 characters.',
  'control-character': 'Use letters, digits, spaces and punctuation only.',
  taken: 'Another profile has this name.',
  'invalid-file': "The profile's file has an error. Fix it by hand, then try again.",
};

type Editing = { kind: 'new' } | { kind: 'edit' } | { kind: 'delete' } | null;

/**
 * The profile chip at the tab bar's left edge (UX F5): the window's profile by name and accent,
 * and its menu (Ctrl+Shift+M): switch, a new window, quick open, open a file, Settings, new, edit, delete,
 * restore a previous session.
 */
export function ProfileChip({ state, onAbout, say }: { state: ProfilesState; onAbout: () => void; say: (message: string) => void }) {
  const current = state.profiles.find((profile) => profile.id === state.current);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [previous, setPrevious] = useState<PreviousSession[]>([]);
  const dispatcher = useDispatcher();

  useCommands({ profileMenu: () => setOpen(true) });

  // The previous sessions are asked for each time the menu opens: saving adds them as the app runs.
  useEffect(() => {
    if (!open) return;
    let live = true;
    void window.galeo.session.previous().then((list) => live && setPrevious(list), logFailure('reading the previous sessions'));
    return () => {
      live = false;
    };
  }, [open]);

  if (!current) return null;
  const accent = accentOf(current.accent);

  const act = (key: string) => {
    if (key === 'new' || key === 'edit' || key === 'delete') setEditing({ kind: key });
    else if (key.startsWith('open:')) {
      const id = key.slice('open:'.length);
      if (id !== state.current) void window.galeo.profiles.open(id).catch(reportFailure(say, "Couldn't open the profile"));
    } else if (key.startsWith('restore:')) void window.galeo.session.restorePrevious(Number(key.slice('restore:'.length))).catch(reportFailure(say, "Couldn't restore the previous session"));
    else if (key === 'about') onAbout();
    else if (key === 'new-window') void window.galeo.window.command('newWindow').catch(reportFailure(say, "Couldn't open a window"));
    else if (key === 'quick-open') dispatcher.run('quickOpen');
    else if (key === 'open-file') dispatcher.run('openFile');
    else if (key === 'settings') void window.galeo.tabs.openSettings().catch(reportFailure(say, "Couldn't open Settings"));
  };

  return (
    <>
      <MenuTrigger isOpen={open} onOpenChange={setOpen}>
        <Button className="profile-chip" data-testid="profile-chip" aria-label={`Profile: ${current.name}`}>
          <span className="profile-chip-swatch" aria-hidden="true" style={{ background: accent }} />
          <span className="profile-chip-name">{current.name}</span>
        </Button>
        <Popover className="menu-popover" placement="bottom start">
          <Menu className="menu" onAction={(key) => act(String(key))}>
            <MenuSection>
              <Header className="menu-header">Profiles</Header>
              {state.profiles.map((profile) => (
                <MenuItem key={profile.id} id={`open:${profile.id}`} className="menu-item" textValue={profile.name}>
                  <span className="profile-chip-swatch" aria-hidden="true" style={{ background: accentOf(profile.accent) }} />
                  {/* One label holding the state too: the item's name is all of its visible text. */}
                  <Text slot="label" className="menu-label">
                    {profile.name}{' '}
                    <span className="menu-description">
                      {profile.id === state.current ? 'This window' : profile.running ? 'Open' : 'Not open'}
                    </span>
                  </Text>
                </MenuItem>
              ))}
            </MenuSection>
            <Separator className="menu-separator" />
            <MenuSection>
              <MenuItem id="new-window" className="menu-item" textValue="New window">
                <Text slot="label" className="menu-label">
                  New window <MenuKey command="newWindow" />
                </Text>
              </MenuItem>
              <MenuItem id="quick-open" className="menu-item" textValue="Quick open…">
                <Text slot="label" className="menu-label">
                  Quick open… <MenuKey command="quickOpen" />
                </Text>
              </MenuItem>
              <MenuItem id="open-file" className="menu-item" textValue="Open file…">
                <Text slot="label" className="menu-label">
                  Open file… <MenuKey command="openFile" />
                </Text>
              </MenuItem>
              <MenuItem id="settings" className="menu-item" textValue="Settings">
                <Text slot="label" className="menu-label">
                  Settings <MenuKey command="settings" />
                </Text>
              </MenuItem>
            </MenuSection>
            <Separator className="menu-separator" />
            <MenuSection>
              <MenuItem id="new" className="menu-item">
                New profile…
              </MenuItem>
              <MenuItem id="edit" className="menu-item">
                Edit profile…
              </MenuItem>
              <MenuItem id="delete" className="menu-item" isDisabled={current.id === 'default'}>
                Delete profile…
              </MenuItem>
            </MenuSection>
            <Separator className="menu-separator" />
            <MenuSection>
              <MenuItem id="about" className="menu-item">
                About galeo
              </MenuItem>
            </MenuSection>
            {previous.length > 0 && (
              <MenuSection>
                <Header className="menu-header">Restore previous session</Header>
                {previous.map((session) => {
                  const tabs = `${plural(session.tabs, 'tab', 'tabs')}${session.windows > 1 ? ` in ${session.windows} windows` : ''}`;
                  return (
                    <MenuItem key={session.snapshot} id={`restore:${session.snapshot}`} className="menu-item" textValue={`${WHEN.format(session.savedAt)}, ${tabs}`}>
                      <Text slot="label" className="menu-label">
                        {WHEN.format(session.savedAt)} <span className="menu-description">{tabs}</span>
                      </Text>
                    </MenuItem>
                  );
                })}
              </MenuSection>
            )}
          </Menu>
        </Popover>
      </MenuTrigger>
      {editing && editing.kind !== 'delete' && (
        <ProfileDialog
          title={editing.kind === 'new' ? 'New profile' : 'Edit profile'}
          action={editing.kind === 'new' ? 'Create' : 'Save'}
          name={editing.kind === 'new' ? '' : current.name}
          accent={editing.kind === 'new' ? ACCENTS[0]!.color : accent}
          onSubmit={(name, color) =>
            editing.kind === 'new' ? window.galeo.profiles.create(name, color) : window.galeo.profiles.update(name, color)
          }
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'delete' && <DeleteDialog name={current.name} onClose={() => setEditing(null)} say={say} />}
    </>
  );
}

function ProfileDialog(props: {
  title: string;
  action: string;
  name: string;
  accent: string;
  onSubmit: (name: string, accent: string) => Promise<ProfileResult>;
  onClose: () => void;
}) {
  const [name, setName] = useState(props.name);
  const [accent, setAccent] = useState(props.accent);
  const [refusal, setRefusal] = useState<ProfileRefusal | null>(null);
  const [failed, setFailed] = useState(false);
  const accentLabel = useId();

  const submit = async (event: { preventDefault(): void }) => {
    event.preventDefault();
    setFailed(false);
    try {
      const result = await props.onSubmit(name, accent);
      if (result.ok) props.onClose();
      else setRefusal(result.reason);
    } catch {
      setFailed(true);
    }
  };

  return (
    <ModalOverlay className="modal-overlay" isOpen isDismissable onOpenChange={(isOpen) => !isOpen && props.onClose()}>
      <Modal className="modal">
        <Dialog className="dialog">
          <Heading slot="title">{props.title}</Heading>
          <Form onSubmit={(event) => void submit(event)} validationBehavior="aria">
            <TextField
              name="name"
              value={name}
              onChange={(value) => {
                setName(value);
                setRefusal(null);
              }}
              isInvalid={refusal !== null}
              autoFocus
              className="field"
            >
              <Label>Name</Label>
              <Input />
              <FieldError>{refusal && REFUSALS[refusal]}</FieldError>
            </TextField>
            <span id={accentLabel} className="swatches-label">
              Accent colour
            </span>
            <ColorSwatchPicker
              aria-labelledby={accentLabel}
              className="swatches"
              value={accent}
              onChange={(color) => setAccent(color.toString('hex').toLowerCase())}
            >
              {ACCENTS.map((each) => (
                <ColorSwatchPickerItem key={each.color} color={each.color} className="swatch-item">
                  <ColorSwatch colorName={each.name} className="swatch" />
                </ColorSwatchPickerItem>
              ))}
            </ColorSwatchPicker>
            {failed && <p role="alert">The profile couldn't be saved. Try again.</p>}
            <div className="dialog-buttons">
              <Button className="quiet" onPress={props.onClose}>Cancel</Button>
              <Button className="primary" type="submit">{props.action}</Button>
            </div>
          </Form>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function DeleteDialog({ name, onClose, say }: { name: string; onClose: () => void; say: (message: string) => void }) {
  return (
    <ModalOverlay className="modal-overlay" isOpen isDismissable onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Modal className="modal">
        <Dialog className="dialog" role="alertdialog">
          <Heading slot="title">Delete profile '{name}'?</Heading>
          <p>This deletes the profile's session and settings; your files are not touched.</p>
          <div className="dialog-buttons">
            <Button onPress={onClose} autoFocus>
              Cancel
            </Button>
            <Button
              onPress={() => {
                onClose();
                void window.galeo.profiles.delete().catch(reportFailure(say, "Couldn't delete the profile"));
              }}
            >
              Delete
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
