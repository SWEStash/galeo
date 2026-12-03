import { Button, Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import type { Command } from '../../shared/keymap';

/** The status bar's change count: what the marks compare with, the last look or the last commit (ADR-040). */
export function ChangesMenu({ note, comparing, onCommand }: { note: string; comparing: 'look' | 'head'; onCommand: (command: Command) => void }) {
  return (
    <MenuTrigger>
      <Button className="status-changes" aria-label={`${note}. Compare with…`}>
        <span data-testid="status-changes">{note}</span>
      </Button>
      <Popover className="menu-popover">
        <Menu
          className="menu"
          aria-label="Compare with"
          selectionMode="single"
          selectedKeys={[comparing]}
          onAction={(key) => onCommand(key === 'head' ? 'compareWithHead' : 'compareWithLook')}
        >
          <MenuItem id="look" className="menu-item">
            Since you last looked
          </MenuItem>
          <MenuItem id="head" className="menu-item">
            Since the last commit
          </MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
