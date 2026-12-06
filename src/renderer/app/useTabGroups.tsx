import { useState, type ReactNode } from 'react';
import { useCommands } from '../commands/useCommands';
import { reportFailure } from '../tabs/closed-tab';
import { GroupNameField } from '../tabs/GroupNameField';
import { shownTab, type TabStore } from '../tabs/store';

type Naming = { kind: 'new'; tab: string } | { kind: 'rename'; group: string };

/**
 * The page's side of tab groups (ADR-043): collapsing and expanding (said in the status line), a group's
 * menu, its name asked for in place, Ctrl+Shift+G on the shown tab, and Group tabs by folder. Main makes and changes the groups.
 */
export function useTabGroups(store: TabStore, say: (message: string) => void) {
  const [naming, setNaming] = useState<Naming | null>(null);
  const groupOf = (id: string) => store.getSnapshot().groups.find((group) => group.id === id);

  const collapse = (id: string, collapsed: boolean = !groupOf(id)?.collapsed) => {
    const group = groupOf(id);
    if (!group || Boolean(group.collapsed) === collapsed) return;
    if (!store.collapseGroup(id, collapsed)) say(`${group.name} holds the only tab on show: it stays open`);
    else say(`${group.name} ${collapsed ? 'collapsed' : 'expanded'}`);
  };

  const closeTabs = (id: string) => {
    for (const tab of store.getSnapshot().tabs.filter((each) => each.group === id)) store.close(tab.id);
  };

  const byFolder = () =>
    void window.galeo.tabs.groupByFolder().then(
      (count) => say(count === 0 ? 'No loose tab is in a git repository' : count === 1 ? 'Grouped 1 tab by folder' : `Grouped ${count} tabs by folder`),
      reportFailure(say, "The tabs couldn't be grouped"),
    );

  const groupMenu = (id: string) =>
    void window.galeo.tabs.groupLabelMenu(id).then((choice) => {
      if (choice === 'collapse' || choice === 'expand') collapse(id, choice === 'collapse');
      else if (choice === 'rename') setNaming({ kind: 'rename', group: id });
      else if (choice === 'close-tabs') closeTabs(id);
      else if (choice === 'group-by-folder') byFolder();
    }, reportFailure(say, "The group's menu couldn't open"));

  const newGroup = (tab: string) => setNaming({ kind: 'new', tab });

  useCommands({
    groupTab: () => {
      const tab = shownTab(store.getSnapshot());
      if (!tab) return false;
      if (tab.kind === 'settings' || tab.pinned) say(tab.pinned ? 'A pinned tab is never in a group' : "The Settings tab can't be in a group");
      else void window.galeo.tabs.groupMenu(tab.id).then((choice) => choice === 'group-new' && newGroup(tab.id), reportFailure(say, "The tab's group menu couldn't open"));
      return true;
    },
    groupByFolder: byFolder,
  });

  const done = (name: string | null) => {
    const asked = naming;
    setNaming(null);
    if (!asked || name === null) return;
    if (asked.kind === 'rename') store.renameGroup(asked.group, name);
    else void store.createGroup([asked.tab], name).then((made) => made === null && say("The group couldn't be made"));
  };

  const field: ReactNode =
    naming === null ? null : (
      <GroupNameField
        key={naming.kind === 'new' ? `new:${naming.tab}` : naming.group}
        anchor={{ current: document.querySelector(naming.kind === 'new' ? `[data-tab-id="${CSS.escape(naming.tab)}"]` : `[data-group-id="${CSS.escape(naming.group)}"]`) }}
        title={naming.kind === 'new' ? 'Name the new group' : 'Rename group'}
        initial={naming.kind === 'rename' ? (groupOf(naming.group)?.name ?? '') : ''}
        onDone={done}
      />
    );

  return {
    field,
    collapse,
    groupMenu,
    newGroup,
    byFolder,
    rename: (id: string) => setNaming({ kind: 'rename', group: id }),
  };
}
