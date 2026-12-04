import { urlParts } from './UrlText';

describe('urlParts', () => {
  it('协议、域名和其后的斜杠不拆，之后在 / ? # & 后断开', () => {
    expect(
      urlParts(
        'https://www.example-parts.test/products/siemens-6es7/?lang=en&x=1#top',
      ),
    ).toEqual([
      'https://www.example-parts.test/',
      'products/',
      'siemens-6es7/',
      '?',
      'lang=en&',
      'x=1#',
      'top',
    ]);
  });

  it('没有协议时按路径拆；只有域名时整段', () => {
    expect(urlParts('example.com/a/b')).toEqual(['example.com/', 'a/', 'b']);
    expect(urlParts('https://example.com')).toEqual(['https://example.com']);
    expect(urlParts('')).toEqual([]);
  });
});
