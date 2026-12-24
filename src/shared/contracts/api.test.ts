import { describe, expect, it, vi } from 'vitest';
import { buildApi } from './api';

const noSubscribe = () => () => {};

describe('buildApi', () => {
  it('exposes each channel as a method that invokes that channel only', async () => {
    const invoke = vi.fn().mockResolvedValue({ version: '1.2.3' });
    const api = buildApi(invoke, noSubscribe);

    await expect(api.app.info()).resolves.toEqual({ version: '1.2.3' });
    expect(invoke).toHaveBeenCalledWith('app.info', []);
  });

  it('exposes each event as an `on…` method that subscribes to that event only', () => {
    const unsubscribe = vi.fn();
    const subscribe = vi.fn().mockReturnValue(unsubscribe);
    const api = buildApi(vi.fn(), subscribe);
    const listener = vi.fn();

    const stop = api.tabs.onChanged(listener);
    expect(subscribe).toHaveBeenCalledWith('tabs.changed', listener);
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("carries the window's start info as a value, not a channel", () => {
    const info = { name: 'galeo', version: '0.4.0', platform: 'linux', sandboxed: true, sandboxUnavailable: null, commandLauncher: false } as const;
    const invoke = vi.fn();
    const api = buildApi(invoke, noSubscribe, info);

    expect(api.app.startInfo).toEqual(info);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('exposes no generic invoke, subscription or channel access', () => {
    const api = buildApi(vi.fn(), noSubscribe);

    expect(Object.keys(api)).toEqual(['app', 'documents', 'marks', 'notes', 'tabs', 'settings', 'session', 'recent', 'drops', 'diagrams', 'quickOpen', 'watch', 'profiles', 'window']);
    expect(Object.keys(api.window)).toEqual(['command', 'retryAfterCrashes', 'pageFailed']);
    // Registered by the preload only: the page never gets a way to name dropped paths (SR-12).
    expect(Object.keys(api.drops)).toEqual(['open', 'onReceived']);
    expect(Object.keys(api.diagrams)).toEqual(['save', 'write']);
    expect(Object.keys(api.quickOpen)).toEqual(['start', 'query', 'open', 'close', 'browse', 'onResults']);
    // No channel takes a path: entries open by the id main offered (ADR-034).
    expect(Object.keys(api.watch)).toEqual(['choose', 'stop', 'open', 'openAllNew', 'openAllChanged', 'state', 'panel', 'onChanged']);
    expect(Object.keys(api.app)).toEqual(['info', 'resolveSandboxUnavailable', 'installLauncher', 'installProfileLauncher', 'uninstallProfileLauncher', 'uninstallLauncher', 'startInfo']);
    expect(Object.keys(api.documents)).toEqual(['read', 'setEncoding', 'followLink', 'linkTarget', 'back', 'forward', 'resolveImage', 'toggleTask', 'missingLinks', 'pathMenu', 'contextMenu', 'save', 'exportPdf', 'printPdf', 'dirty', 'leaveEdit', 'paste', 'closeAnswer', 'keep', 'recover', 'findAll', 'onEditMode', 'onSpellingMenu', 'onConfirmClose']);
    expect(Object.keys(api.tabs)).toEqual([
      'snapshot',
      'activated',
      'rendering',
      'rendered',
      'renderAgain',
      'position',
      'zoom',
      'width',
      'pin',
      'notesPanel',
      'menu',
      'groupMenu',
      'groupCreate',
      'groupLabelMenu',
      'groupRename',
      'groupCollapse',
      'groupByFolder',
      'viewState',
      'close',
      'reopenClosed',
      'search',
      'reopenClosedTab',
      'move',
      'dragStart',
      'dragEnd',
      'adopt',
      'groupMove',
      'groupDragStart',
      'moveTo',
      'windows',
      'openSettings',
      'onChanged',
      'onGoTo',
      'onDemote',
      'onStale',
      'onDragging',
    ]);
    expect(Object.keys(api.settings)).toEqual(['get', 'set', 'reset', 'fonts', 'openCustomCss', 'openNoticeFile', 'onChanged']);
    expect(Object.keys(api.profiles)).toEqual(['created', 'undoCreate', 'list', 'open', 'create', 'update', 'delete', 'onChanged']);
  });
});
