export function cleanOcrText(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trimEnd()).join('\n').trim();
}
