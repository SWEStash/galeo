import { useState, type RefObject } from 'react';
import { Dialog, Form, Input, Label, Popover, TextField } from 'react-aria-components';
import { GROUP_NAME_MAX } from '../../shared/tabs';

/**
 * A tab group's name, asked for in place (ADR-043): beside the tab a new group starts from, or the label
 * being renamed. Enter keeps it, Escape or a click away keeps nothing; an empty name isn't taken.
 */
export function GroupNameField({
  anchor,
  title,
  initial,
  onDone,
}: {
  anchor: RefObject<Element | null>;
  title: string;
  initial: string;
  /** The name typed, or null when the reader left it. */
  onDone: (name: string | null) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <Popover className="menu-popover group-name-popover" triggerRef={anchor} isOpen placement="bottom start" onOpenChange={(open) => !open && onDone(null)}>
      <Dialog className="group-name-dialog" aria-label={title} data-testid="group-name">
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) onDone(name);
          }}
        >
          <TextField className="group-name-field" value={name} onChange={setName} maxLength={GROUP_NAME_MAX} autoFocus>
            <Label className="visually-hidden">{title}</Label>
            <Input className="group-name-input" placeholder="Group name" />
          </TextField>
        </Form>
      </Dialog>
    </Popover>
  );
}
