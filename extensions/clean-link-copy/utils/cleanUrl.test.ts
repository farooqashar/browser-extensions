import { describe, expect, it } from 'vitest';
import { cleanUrl } from './cleanUrl';

describe('cleanUrl', () => {
  it('removes UTM tags, repeated keys, and common click IDs without recoding retained values', () => {
    expect(cleanUrl('https://example.com/?UTM_source=a&q=one%20two&utm_source=b&fbclid=c')).toEqual({
      cleanedUrl: 'https://example.com/?q=one%20two',
      removedParams: [
        { key: 'UTM_source', value: 'a' },
        { key: 'utm_source', value: 'b' },
        { key: 'fbclid', value: 'c' },
      ],
      changed: true,
    });
  });

  it('removes the rest of the common tracking IDs', () => {
    const keys = 'gclid gbraid wbraid dclid msclkid twclid ttclid yclid mc_cid mc_eid igshid si ref_src ref_url spm _hsenc _hsmi mkt_tok vero_id oly_anon_id oly_enc_id li_fat_id epik s_cid zanpid'.split(' ');
    const url = 'https://example.com/?' + keys.map((key) => key + '=1').join('&');
    expect(cleanUrl(url)).toEqual({
      cleanedUrl: 'https://example.com/',
      removedParams: keys.map((key) => ({ key, value: '1' })),
      changed: true,
    });
  });

  it('removes Amazon tracking fields and ref path segments while keeping product options', () => {
    const input = 'https://www.amazon.co.uk/Title/ref=encoded%2Fvalue/dp/B09/ref=share?pd_rd_w=x&pf_rd_p=y&dib=z&dib_tag=a&qid=42&sr=1&th=1#reviews';
    const result = cleanUrl(input);
    expect(result.cleanedUrl).toBe('https://www.amazon.co.uk/Title/dp/B09?th=1#reviews');
    expect(result.removedParams).toEqual([
      { key: 'pd_rd_w', value: 'x' }, { key: 'pf_rd_p', value: 'y' },
      { key: 'dib', value: 'z' }, { key: 'dib_tag', value: 'a' },
      { key: 'qid', value: '42' }, { key: 'sr', value: '1' },
      { key: 'ref', value: 'encoded/value' }, { key: 'ref', value: 'share' },
    ]);
  });

  it('leaves Amazon-like fields and paths alone on other hosts', () => {
    const url = 'https://notamazon.com/dp/B09/ref=share?pd_rd_w=x&pf_rd_p=y&dib=z&dib_tag=a&qid=42&sr=1';
    expect(cleanUrl(url)).toEqual({ cleanedUrl: url, removedParams: [], changed: false });
  });

  it.each(['x.com', 'mobile.twitter.com'])('strips s and t on %s', (host) => {
    expect(cleanUrl(`https://${host}/user/status/123?s=1&t=2&keep=3`).cleanedUrl)
      .toBe(`https://${host}/user/status/123?keep=3`);
  });

  it('matches configured names case-insensitively and gives the allowlist precedence', () => {
    const result = cleanUrl('https://example.com/?rid=7&keep=8&utm_source=9&s=1&t=2', {
      extraParams: [' RID ', 'KEEP'],
      allowlist: ['keep', 'UTM_source'],
    });
    expect(result).toEqual({
      cleanedUrl: 'https://example.com/?keep=8&utm_source=9&s=1&t=2',
      removedParams: [{ key: 'rid', value: '7' }],
      changed: true,
    });
  });

  it('preserves the fragment even if all search parameters are removed', () => {
    expect(cleanUrl('https://example.com/?utm_campaign=x#tab?si=123').cleanedUrl)
      .toBe('https://example.com/#tab?si=123');
  });

  it.each(['', 'not a URL', 'chrome://settings/?utm_source=1', 'about:blank', 'file:///tmp?q=1'])(
    'leaves invalid or non-web input %j unchanged',
    (input) => {
      expect(cleanUrl(input)).toEqual({ cleanedUrl: input, removedParams: [], changed: false });
    },
  );

  it('returns the original bytes when the link is already clean', () => {
    const url = 'https://EXAMPLE.com:443/?query=hello%20world#jump';
    expect(cleanUrl(url)).toEqual({ cleanedUrl: url, removedParams: [], changed: false });
  });
});
