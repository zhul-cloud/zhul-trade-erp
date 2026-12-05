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

  it('去掉首尾空格；省略协议的 // 开头不拆开两个斜杠', () => {
    expect(urlParts('  https://a.com/x ')).toEqual(['https://a.com/', 'x']);
    expect(urlParts('//cdn.x.com/a')).toEqual(['//cdn.x.com/', 'a']);
  });
});
