import { OEM, PSM, createWorker } from 'tesseract.js';
import { browser } from 'wxt/browser';
import type { Rectangle, Viewport } from './crop';
import { cleanOcrText } from './ocr';

async function crop(dataUrl: string, pixels: Rectangle, viewport: Viewport): Promise<Blob> {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));

  const sx = image.width / (viewport.width * viewport.devicePixelRatio);
  const sy = image.height / (viewport.height * viewport.devicePixelRatio);
  const x = Math.floor(pixels.x * sx);
  const y = Math.floor(pixels.y * sy);
  const width = Math.min(image.width, Math.ceil((pixels.x + pixels.width) * sx)) - x;
  const height = Math.min(image.height, Math.ceil((pixels.y + pixels.height) * sy)) - y;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not crop the screenshot.');
  try {
    context.drawImage(image, x, y, width, height, 0, 0, width, height);
  } finally {
    image.close();
  }
  return canvas.convertToBlob();
}

export async function recognizeScreenshot(dataUrl: string, pixels: Rectangle, viewport: Viewport): Promise<string> {
  const image = await crop(dataUrl, pixels, viewport);
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let expired = false;
  let onWorkerError: ((error: unknown) => void) | undefined;
  const reportError = (error: unknown) => onWorkerError?.(error);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const failure = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error('OCR timed out. Try a smaller area.')), 60_000);
    onWorkerError = (error) => reject(new Error(String(error)));
  });
  const recognize = async () => {
    const assets = browser.runtime.getURL('/') + 'ocr/';
    const engine = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: assets + 'worker.min.js',
      corePath: assets + 'tesseract-core-lstm.wasm.js',
      langPath: assets,
      workerBlobURL: false,
      cacheMethod: 'none',
      errorHandler: reportError,
    });
    if (expired) {
      await engine.terminate();
      return '';
    }
    worker = engine;
    await engine.setParameters({ tessedit_pageseg_mode: PSM.AUTO, user_defined_dpi: '96' });
    const { data } = await engine.recognize(image);
    return cleanOcrText(data.text);
  };
  try {
    return await Promise.race([recognize(), failure]);
  } finally {
    expired = true;
    clearTimeout(timeout);
    await worker?.terminate();
  }
}
