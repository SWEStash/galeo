import type { Command } from '../../shared/keymap';
import { useDispatcher } from '../commands/useCommands';

/**
 * A menu item's key, drawn as the palette draws keys. It goes inside the item's label, so the
 * item's name is all of its visible text ("Open file… Ctrl+O").
 */
export function MenuKey({ command }: { command: Command }) {
  const label = useDispatcher().keyLabel(command);
  return label ? <kbd className="menu-key">{label}</kbd> : null;
}
