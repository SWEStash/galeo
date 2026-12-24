import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { pngOf } from './diagram-export';
import { Button, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { setTrustedHtml } from './host';
import { actualSize, fit, panBy, zoomAt, type View } from './viewer-math';
import { Icon } from '../ui/icons';

/** One key or button press zooms by this much; the wheel zooms smoothly. */
const STEP = 1.25;
const ARROW_PAN = 40;
const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/**
 * What the viewer shows: a diagram's SVG (the one already checked and drawn in the document; with
 * `panel`, drawn light for its own colours, on its light panel in dark mode), or a document image
 * by the opaque URL main granted it (ADR-004), with the size main read from an SVG that has only a
 * viewBox (the engine gives it a default one).
 */
export type ZoomContent = { kind: 'diagram'; svg: string; panel: boolean } | { kind: 'image'; url: string; size?: { width: number; height: number } };

/**
 * A diagram or image in a full-window viewer: it opens fitted to the window, then zooms (buttons,
 * + and -, the wheel around the pointer) and pans (dragging, the arrow keys). 0 fits it again, 1
 * shows it at its natural size. A name too long for the bar (alt text is often a full description)
 * opens below it, wrapped, with More or a click on it.
 */
export function ZoomViewer({
  content,
  name,
  onClose,
  onSave,
}: {
  content: ZoomContent;
  name: string;
  onClose: () => void;
  /** Saves the diagram (#59): `data` makes its SVG text, or a PNG drawn from it, once main has asked where. */
  onSave?: (format: 'svg' | 'png', data: () => Promise<string | Uint8Array>) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const natural = useRef({ width: 1, height: 1 });
  const [view, setView] = useState<View | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const keys = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  /** The name doesn't fit the bar. */
  const [cut, setCut] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const box = () => {
    const { width, height } = viewport.current!.getBoundingClientRect();
    return { width, height };
  };
  const fitted = useCallback(() => setView(fit(natural.current, box())), []);
  const zoomCentred = (factor: number) => {
    const { width, height } = box();
    setView((now) => now && zoomAt(now, factor, { x: width / 2, y: height / 2 }));
  };

  useLayoutEffect(() => {
    if (content.kind === 'image') {
      // Fitted once its size is known.
      const image = document.createElement('img');
      image.alt = '';
      image.draggable = false;
      const size = content.size;
      image.addEventListener('load', () => {
        natural.current = size ?? { width: image.naturalWidth, height: image.naturalHeight };
        // Sized explicitly, as the stage shrinks to its content: an image with no size of its own
        // (an SVG with only a viewBox) would otherwise take none.
        image.width = natural.current.width;
        image.height = natural.current.height;
        fitted();
      });
      image.src = content.url;
      holder.current!.replaceChildren(image);
      return;
    }
    const shadow = holder.current!.shadowRoot ?? holder.current!.attachShadow({ mode: 'open' });
    setTrustedHtml(shadow, content.svg);
    const drawn = shadow.querySelector('svg');
    const { width, height } = drawn?.viewBox.baseVal ?? { width: 0, height: 0 };
    if (drawn && width > 0 && height > 0) {
      natural.current = { width, height };
      // Its own size, scaled by the stage: not the document's fit-the-column sizing.
      drawn.style.removeProperty('max-width');
      drawn.setAttribute('width', String(width));
      drawn.setAttribute('height', String(height));
    }
    fitted();
  }, [content, fitted]);

  useLayoutEffect(() => {
    const element = title.current!;
    const measure = () => setCut(element.scrollWidth > element.clientWidth);
    const resized = new ResizeObserver(measure);
    resized.observe(element);
    measure();
    return () => resized.disconnect();
  }, [name]);

  // The wheel zooms around the pointer; it must not scroll the page behind.
  useEffect(() => {
    const element = viewport.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const origin = element.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.002));
      setView((now) => now && zoomAt(now, factor, { x: event.clientX - origin.left, y: event.clientY - origin.top }));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  // The dialog takes focus a moment after it shows, and the modal only hears Esc from inside it: an Esc
  // pressed before that, still on the Expand button that opened it, closes it here.
  useEffect(() => {
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      if (keys.current?.contains(event.target as Node)) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [onClose]);

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    drag.current = { x: event.clientX, y: event.clientY };
    setView((now) => now && panBy(now, event.clientX - from.x, event.clientY - from.y));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const pans: Record<string, [number, number]> = { ArrowLeft: [ARROW_PAN, 0], ArrowRight: [-ARROW_PAN, 0], ArrowUp: [0, ARROW_PAN], ArrowDown: [0, -ARROW_PAN] };
    const pan = pans[event.key];
    if (event.key === '+' || event.key === '=') zoomCentred(STEP);
    else if (event.key === '-') zoomCentred(1 / STEP);
    else if (event.key === '0') fitted();
    else if (event.key === '1') setView(actualSize(natural.current, box()));
    else if (pan) setView((now) => now && panBy(now, ...pan));
    else return;
    event.preventDefault();
  };

  return (
    <ModalOverlay className="modal-overlay" isOpen isDismissable onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Modal className="modal zoom-viewer">
        {/* Keys reach here from the dialog (focused when it opens) and every control in it. */}
        <div ref={keys} className="zoom-viewer-keys" onKeyDown={onKeyDown}>
          <Dialog className="dialog zoom-viewer-dialog" aria-label={name}>
            <div className="zoom-viewer-body">
              <div className="zoom-viewer-bar">
                <Heading ref={title} slot="title" className="zoom-viewer-title" data-cut={cut || undefined} onClick={cut ? () => setExpanded(!expanded) : undefined}>
                  {name}
                </Heading>
                {cut && (
                  <Button ref={more} aria-expanded={expanded} onPress={() => setExpanded(!expanded)}>
                    {expanded ? 'Less' : 'More'}
                  </Button>
                )}
                <span className="zoom-viewer-zoom" aria-hidden="true">
                  {view ? `${Math.round(view.scale * 100)} %` : ''}
                </span>
                <Button aria-label="Zoom out (−)" onPress={() => zoomCentred(1 / STEP)}>
                  <Icon name="zoom-out" />
                </Button>
                <Button aria-label="Fit to window (0)" onPress={fitted}>
                  Fit
                </Button>
                <Button aria-label="100 %, actual size (1)"onPress={() => setView(actualSize(natural.current, box()))}>
                  100 %
                </Button>
                <Button aria-label="Zoom in (+)" onPress={() => zoomCentred(STEP)}>
                  <Icon name="zoom-in" />
                </Button>
                {content.kind === 'diagram' && onSave && (
                  <>
                    <Button className="zoom-viewer-save" aria-label="Save as SVG…" onPress={() => onSave('svg', async () => content.svg)}>
                      <Icon name="download" /> SVG
                    </Button>
                    <Button
                      className="zoom-viewer-save"
                      aria-label="Save as PNG…"
                      onPress={() => onSave('png', () => pngOf(content.svg, natural.current, { light: content.panel }))}
                    >
                      <Icon name="download" /> PNG
                    </Button>
                  </>
                )}
                <Button aria-label="Close (Esc)" onPress={onClose}>
                  <Icon name="close" />
                </Button>
              </div>
              {cut && expanded && (
                <div
                  className="zoom-viewer-description"
                  data-testid="zoom-description"
                  role="group"
                  aria-label="Description"
                  tabIndex={0}
                  // The arrow keys scroll the text here, not the image.
                  onKeyDown={(event) => ARROWS.has(event.key) && event.stopPropagation()}
                  onClick={() => {
                    // A drag that selected some of the text is not a click on it.
                    if (!getSelection()?.isCollapsed) return;
                    setExpanded(false);
                    more.current?.focus();
                  }}
                >
                  {name}
                </div>
              )}
              <div
                ref={viewport}
                className="zoom-viewer-viewport"
                data-panel={content.kind === 'diagram' && content.panel ? 'light' : undefined}
                data-testid="zoom-viewport"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                <div
                  className="zoom-viewer-stage"
                  data-testid="zoom-stage"
                  data-scale={view?.scale}
                  data-x={view?.x}
                  style={view ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` } : { visibility: 'hidden' }}
                >
                  <div ref={holder} className="galeo-viewer-content" />
                </div>
              </div>
            </div>
          </Dialog>
        </div>
      </Modal>
    </ModalOverlay>
  );
}
