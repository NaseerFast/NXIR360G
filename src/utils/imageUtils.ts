export interface PhotoWatermarkOptions {
  projectLabel?: string;
  siteLabel?: string;
  captureDate?: string;
  captureTime?: string;
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
}

function drawWatermarkStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermark: PhotoWatermarkOptions
): void {
  const fontSize = Math.max(11, Math.min(18, Math.round(width * 0.019)));
  const padX = Math.max(10, Math.round(fontSize * 0.85));
  const padY = Math.max(8, Math.round(fontSize * 0.6));
  const lineGap = Math.round(fontSize * 1.35);
  const stripHeight = padY * 2 + lineGap * 2;
  const topY = Math.max(0, height - stripHeight);

  // Dark translucent strip for high readability over bright concrete or sky
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(0, topY, width, stripHeight);

  // Thin amber top accent rule
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, topY, width, Math.max(2, Math.round(fontSize * 0.16)));

  const line1Parts = ['NG3GRIDX'];
  if (watermark.projectLabel) line1Parts.push(watermark.projectLabel.slice(0, 42));
  if (watermark.siteLabel) line1Parts.push(watermark.siteLabel.slice(0, 36));
  const line1 = line1Parts.join('  ·  ');

  const dateStr = [watermark.captureDate, watermark.captureTime].filter(Boolean).join(' ');
  const gpsStr =
    typeof watermark.gpsLat === 'number' && typeof watermark.gpsLng === 'number'
      ? `GPS ${watermark.gpsLat.toFixed(5)}, ${watermark.gpsLng.toFixed(5)}${
          typeof watermark.gpsAccuracy === 'number' ? ` (±${Math.round(watermark.gpsAccuracy)}m)` : ''
        }`
      : 'GPS Not captured';
  const line2 = [dateStr || new Date().toISOString().slice(0, 16).replace('T', ' '), gpsStr]
    .filter(Boolean)
    .join('  |  ');

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fbbf24';
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(line1, padX, topY + padY);

  ctx.fillStyle = '#f8fafc';
  ctx.font = `500 ${Math.max(10, Math.round(fontSize * 0.88))}px ui-monospace, SFMono-Regular, monospace`;
  ctx.fillText(line2, padX, topY + padY + lineGap);

  // Right-aligned proof label on wider images
  if (width >= 420) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    ctx.font = `600 ${Math.max(9, Math.round(fontSize * 0.75))}px system-ui, -apple-system, sans-serif`;
    ctx.fillText('SITE PROOF', width - padX, topY + padY);
  }
  ctx.restore();
}

export async function compressImageFile(
  file: File,
  maxDim = 900,
  quality = 0.72,
  watermark?: PhotoWatermarkOptions
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        if (watermark) {
          drawWatermarkStamp(ctx, width, height, watermark);
        }
        const MAX_DATA_URL_LEN = 320000;
        let q = quality;
        let dataUrl = canvas.toDataURL('image/jpeg', q);
        while (dataUrl.length > MAX_DATA_URL_LEN && q > 0.35) {
          q -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', q);
        }
        if (dataUrl.length > MAX_DATA_URL_LEN) {
          const shrinkScale = Math.sqrt(MAX_DATA_URL_LEN / dataUrl.length) * 0.9;
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.max(1, Math.round(width * shrinkScale));
          smallCanvas.height = Math.max(1, Math.round(height * shrinkScale));
          const sCtx = smallCanvas.getContext('2d');
          if (sCtx) {
            sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
            dataUrl = smallCanvas.toDataURL('image/jpeg', 0.65);
          }
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
