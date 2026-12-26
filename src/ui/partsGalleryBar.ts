import type { GalleryFilter } from '../scene/partsGallery';

const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: 'new', label: 'NEW (3)' },
  { id: 'all', label: 'ALL' },
  { id: 'plugs', label: 'PLUGS' },
  { id: 'adapters', label: 'ADAPTERS' },
];

export interface PartsGalleryBarOptions {
  initialFilter: GalleryFilter;
  initialCollisionOverlay?: boolean;
  onSelectFilter: (filter: GalleryFilter) => void;
  onToggleCollisionOverlay: (visible: boolean) => void;
}

/**
 * Mounts a minimal floating filter bar for the local dev `?gallery=1` Parts Viewer.
 */
export function mountPartsGalleryBar(opts: PartsGalleryBarOptions): void {
  const bar = document.createElement('div');
  bar.style.cssText =
    'position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));z-index:30;display:flex;flex-wrap:wrap;align-items:center;gap:6px;box-sizing:border-box;max-width:calc(100vw - max(14px,env(safe-area-inset-left)) - max(14px,env(safe-area-inset-right)));padding:6px 10px;border-radius:20px;background:rgba(15,23,42,0.88);color:#f8fafc;font:700 12px/1 var(--font-main);box-shadow:0 8px 24px rgba(15,23,42,0.28);';

  const title = document.createElement('span');
  title.textContent = 'PARTS';
  title.style.cssText = 'padding:0 6px;color:#38bdf8;letter-spacing:0.06em;white-space:nowrap;';
  bar.appendChild(title);

  let active = opts.initialFilter;
  const buttons = new Map<GalleryFilter, HTMLButtonElement>();

  const sync = (): void => {
    for (const [id, btn] of buttons) {
      const isAct = id === active;
      btn.style.background = isAct ? '#38bdf8' : 'rgba(255,255,255,0.12)';
      btn.style.color = isAct ? '#0f172a' : '#f8fafc';
    }
  };

  for (const f of FILTERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = f.label;
    btn.style.cssText =
      'flex-shrink:0;white-space:nowrap;border:none;border-radius:999px;padding:6px 11px;font:700 12px/1 var(--font-main);cursor:pointer;transition:background 0.12s;';
    btn.addEventListener('click', () => {
      active = f.id;
      sync();
      opts.onSelectFilter(f.id);
    });
    buttons.set(f.id, btn);
    bar.appendChild(btn);
  }

  const divider = document.createElement('span');
  divider.style.cssText = 'width:1px;height:18px;margin:0 4px;background:rgba(255,255,255,0.2);';
  bar.appendChild(divider);

  const label = document.createElement('label');
  label.style.cssText =
    'flex-shrink:0;white-space:nowrap;display:flex;align-items:center;gap:6px;padding:4px 8px;border-radius:999px;cursor:pointer;user-select:none;color:#e2e8f0;background:rgba(255,255,255,0.08);';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = Boolean(opts.initialCollisionOverlay);
  checkbox.style.cssText = 'margin:0;accent-color:#06b6d4;cursor:pointer;';
  checkbox.addEventListener('change', () => {
    opts.onToggleCollisionOverlay(checkbox.checked);
  });

  const text = document.createElement('span');
  text.textContent = 'COLLISION';
  label.appendChild(checkbox);
  label.appendChild(text);
  bar.appendChild(label);

  sync();
  document.body.appendChild(bar);
}
