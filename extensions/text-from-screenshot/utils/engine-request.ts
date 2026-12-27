import type { EngineRequest, Response } from './messages';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    const focused = document.activeElement;
    field.value = text;
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
      if (focused instanceof HTMLElement) focused.focus();
    }
  }
}

export async function runEngine(request: EngineRequest): Promise<Response> {
  if (request.type === 'engine-copy') return { ok: true, copied: await copy(request.text) };
  const { recognizeScreenshot } = await import('./engine');
  const text = await recognizeScreenshot(request.screenshot, request.pixels, request.viewport);
  return { ok: true, text, copied: text ? await copy(text) : false };
}
