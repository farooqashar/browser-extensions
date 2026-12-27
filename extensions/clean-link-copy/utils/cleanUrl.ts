export interface CleanOptions {
  extraParams?: readonly string[];
  allowlist?: readonly string[];
}

export interface CleanResult {
  cleanedUrl: string;
  removedParams: Array<{ key: string; value: string }>;
  changed: boolean;
}

const tracking = new Set([
  'fbclid', 'gclid', 'gbraid', 'wbraid', 'dclid', 'msclkid', 'twclid',
  'ttclid', 'yclid', 'mc_cid', 'mc_eid', 'igshid', 'si', 'ref_src',
  'ref_url', 'spm', '_hsenc', '_hsmi', 'mkt_tok', 'vero_id', 'oly_anon_id',
  'oly_enc_id', 'li_fat_id', 'epik', 's_cid', 'zanpid',
]);

const amazonHosts = [
  'amazon.com', 'amazon.ca', 'amazon.co.uk', 'amazon.de', 'amazon.fr',
  'amazon.it', 'amazon.es', 'amazon.co.jp', 'amazon.in', 'amazon.com.au',
  'amazon.com.br', 'amazon.com.mx', 'amazon.nl', 'amazon.se', 'amazon.pl',
  'amazon.com.be', 'amazon.sg', 'amazon.ae', 'amazon.sa', 'amazon.eg',
  'amazon.com.tr', 'amazon.cn', 'amazon.ie', 'amazon.co.za',
];
const amazonTracking = new Set(['dib', 'dib_tag', 'qid', 'sr']);
const socialHosts = ['x.com', 'twitter.com'];

function matchesHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith('.' + domain);
}

function normalizeNames(names: readonly string[] = []): Set<string> {
  return new Set(names.map((name) => name.trim().toLowerCase()).filter(Boolean));
}

function decodePathValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function cleanUrl(input: string, options: CleanOptions = {}): CleanResult {
  const unchanged: CleanResult = { cleanedUrl: input, removedParams: [], changed: false };
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return unchanged;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return unchanged;

  const host = url.hostname.replace(/\.$/, '');
  const isAmazon = amazonHosts.some((domain) => matchesHost(host, domain));
  const isSocial = socialHosts.some((domain) => matchesHost(host, domain));
  const extra = normalizeNames(options.extraParams);
  const allowlist = normalizeNames(options.allowlist);
  const removedParams: CleanResult['removedParams'] = [];

  if (url.search) {
    const kept = url.search.slice(1).split('&').filter((part) => {
      const entry = new URLSearchParams('?' + part).entries().next().value;
      if (!entry) return true;
      const [key, value] = entry;
      const name = key.toLowerCase();
      const remove = !allowlist.has(name) && (
        tracking.has(name) || name.startsWith('utm_') || extra.has(name) ||
        (isAmazon && (amazonTracking.has(name) || /^(pd|pf)_rd_/.test(name))) ||
        (isSocial && (name === 's' || name === 't'))
      );
      if (remove) removedParams.push({ key, value });
      return !remove;
    });
    if (removedParams.length) url.search = kept.join('&');
  }

  if (isAmazon && !allowlist.has('ref')) {
    const segments = url.pathname.split('/').filter((part) => {
      if (!/^ref=/i.test(part)) return true;
      removedParams.push({ key: part.slice(0, 3), value: decodePathValue(part.slice(4)) });
      return false;
    });
    url.pathname = segments.join('/');
  }

  return removedParams.length
    ? { cleanedUrl: url.href, removedParams, changed: true }
    : unchanged;
}
