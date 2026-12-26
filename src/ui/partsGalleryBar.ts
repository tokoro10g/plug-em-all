import type { GalleryFilter } from '../scene/partsGallery';

const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: 'new', label: 'NEW (3)' },
  { id: 'all', label: 'ALL' },
  { id: 'plugs', label: 'PLUGS' },
  { id: 'adapters', label: 'ADAPTERS' },
];

/**
 * Mounts a minimal floating filter bar for the local dev `?gallery=1` Parts Viewer.
 */
export function mountPartsGalleryBar(
  initial: GalleryFilter,
  onSelect: (filter: GalleryFilter) => void
): void {
  const bar = document.createElement('div');
  bar.style.cssText =
    'position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));z-index:30;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;background:rgba(15,23,42,0.88);color:#f8fafc;font:700 12px/1 var(--font-main);box-shadow:0 8px 24px rgba(15,23,42,0.28);';

  const title = document.createElement('span');
  title.textContent = 'PARTS';
  title.style.cssText = 'padding:0 6px;color:#38bdf8;letter-spacing:0.06em;';
  bar.appendChild(title);

  let active = initial;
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
      'border:none;border-radius:999px;padding:6px 11px;font:700 12px/1 var(--font-main);cursor:pointer;transition:background 0.12s;';
    btn.addEventListener('click', () => {
      active = f.id;
      sync();
      onSelect(f.id);
    });
    buttons.set(f.id, btn);
    bar.appendChild(btn);
  }

  sync();
  document.body.appendChild(bar);
}
