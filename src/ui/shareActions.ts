import {
  buildClipboardShareText,
  buildShareIntentUrl,
  getStrings,
  Language,
  SharePayload,
  SharePlatform,
} from '../core/i18n';

export async function dataUrlToPngBlob(dataUrl: string): Promise<Blob | null> {
  if (!dataUrl) return null;
  try {
    const res = await fetch(dataUrl);
    return await res.blob();
  } catch {
    return null;
  }
}

export interface ShareActionsDeps {
  getPayload: () => SharePayload | null;
  getLang: () => Language;
  getStageId: () => string;
  hasSnapshot: () => boolean;
  ensureResultCardDataUrl: () => Promise<string>;
  btnShareImage: HTMLButtonElement;
  btnShareCopy: HTMLButtonElement;
}

export class ShareActionsController {
  private shareImageResetTimer = 0;
  private copyResetTimer = 0;

  constructor(private readonly deps: ShareActionsDeps) {}

  private async copyScreenshotImageToClipboard(): Promise<boolean> {
    if (
      !this.deps.hasSnapshot() ||
      typeof ClipboardItem === 'undefined' ||
      !navigator.clipboard?.write
    ) {
      return false;
    }
    try {
      const cardUrl = await this.deps.ensureResultCardDataUrl();
      const blob = await dataUrlToPngBlob(cardUrl);
      if (!blob) return false;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }

  openSnsShare(platform: SharePlatform): void {
    const payload = this.deps.getPayload();
    if (!payload) return;
    // Best-effort: copy the 3D clear screenshot to clipboard on PC so user can Ctrl+V right into the post!
    void this.copyScreenshotImageToClipboard();
    const intentUrl = buildShareIntentUrl(platform, payload);
    window.open(intentUrl, '_blank', 'noopener,noreferrer');
  }

  async shareWithScreenshot(): Promise<void> {
    const payload = this.deps.getPayload();
    if (!payload) return;
    const text = buildClipboardShareText(payload);
    const cardUrl = await this.deps.ensureResultCardDataUrl();
    const blob = await dataUrlToPngBlob(cardUrl);

    // 1. Mobile / iPad / supported browsers: native Web Share API with PNG screenshot attached!
    if (blob && typeof navigator.share === 'function') {
      const file = new File([blob], `plug-em-all-${payload.stage.id}.png`, { type: 'image/png' });
      const shareData: ShareData = {
        title: "Plug 'Em All",
        text,
        files: [file],
      };
      if (typeof navigator.canShare !== 'function' || navigator.canShare(shareData)) {
        try {
          await navigator.share(shareData);
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') return;
        }
      }
    }

    // 2. Desktop fallback: copy PNG image directly to clipboard for instant Ctrl+V paste!
    const copied = await this.copyScreenshotImageToClipboard();
    if (copied) {
      const lang = this.deps.getLang();
      this.deps.btnShareImage.textContent = getStrings(lang).shareImageCopied;
      this.deps.btnShareImage.classList.add('copied');
      window.clearTimeout(this.shareImageResetTimer);
      this.shareImageResetTimer = window.setTimeout(() => {
        this.deps.btnShareImage.textContent = getStrings(this.deps.getLang()).shareWithImageBtn;
        this.deps.btnShareImage.classList.remove('copied');
      }, 2400);
      return;
    }

    // 3. Final fallback: download the PNG result card
    if (cardUrl) {
      const link = document.createElement('a');
      link.download = `plug-em-all-${this.deps.getStageId()}-${Date.now()}.png`;
      link.href = cardUrl;
      link.click();
    }
  }

  async copyShareText(): Promise<void> {
    const payload = this.deps.getPayload();
    if (!payload) return;
    const text = buildClipboardShareText(payload);

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      const t = getStrings(this.deps.getLang());
      this.deps.btnShareCopy.textContent = t.copiedLabel;
      this.deps.btnShareCopy.classList.add('copied');
      window.clearTimeout(this.copyResetTimer);
      this.copyResetTimer = window.setTimeout(() => {
        this.deps.btnShareCopy.textContent = getStrings(this.deps.getLang()).copyLabel;
        this.deps.btnShareCopy.classList.remove('copied');
      }, 1800);
    } catch {
      // Ignore clipboard rejection
    }
  }

  resetTimers(): void {
    window.clearTimeout(this.shareImageResetTimer);
    window.clearTimeout(this.copyResetTimer);
  }
}
