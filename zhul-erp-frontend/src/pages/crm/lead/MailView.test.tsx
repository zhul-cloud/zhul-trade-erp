import { cleanMail, mismatched, shownDomain } from './MailView';

it('原邮件第二道清理：保留排版属性，去掉脚本、事件、表单和危险链接', () => {
  const out = cleanMail(
    '<table border="1" cellpadding="6" cellspacing="0" width="400"><tr><td bgcolor="#eee" valign="top" colspan="2">A</td></tr></table>' +
      '<img width="160" height="48" data-src="https://t.example/a.png">' +
      '<img data-src="javascript:alert(1)">' +
      '<img src="data:image/svg+xml;base64,PHN2Zz4=">' +
      '<p onclick="x()" style="color:red">B</p><script>alert(1)</script>' +
      '<form action="https://evil.example"><input name="p"></form>' +
      '<iframe src="https://evil.example"></iframe>' +
      '<a href="javascript:alert(1)">bad</a><a href="mailto:a@b.example">mail</a>',
  );
  for (const keep of [
    'border="1"',
    'cellpadding="6"',
    'cellspacing="0"',
    'width="400"',
    'bgcolor="#eee"',
    'valign="top"',
    'colspan="2"',
    'width="160"',
    'height="48"',
    'data-src="https://t.example/a.png"',
    'style="color:red"',
    'data-href="mailto:a@b.example"',
  ])
    expect(out).toContain(keep);
  for (const drop of [
    'javascript:',
    'onclick',
    '<script',
    '<form',
    '<input',
    '<iframe',
    'svg',
    ' href=',
  ])
    expect(out).not.toContain(drop);
});

it('外部地址一律不直接加载：样式里的 image-set、img 的 http 和 // 地址、音视频', () => {
  const out = cleanMail(
    `<div style="background:image-set('https://t.example/a.gif' 1x);color:rgb(1,2,3)">A</div>` +
      '<img src="https://t.example/b.png"><img src="//t.example/c.png">' +
      '<video poster="https://t.example/d.png" src="https://t.example/e.mp4"></video>' +
      '<audio autoplay src="https://t.example/f.mp3"></audio>' +
      '<p style="position:fixed;top:0">B</p>',
  );
  expect(out).toContain('color:rgb(1,2,3)');
  expect(out).toContain('data-src="https://t.example/b.png"');
  expect(out).not.toMatch(/ src="(https?:)?\/\//);
  for (const drop of ['image-set', 'poster', '<video', '<audio', 'position'])
    expect(out).not.toContain(drop);
});

it('链接文字像网址时比对域名：子域名不算不一致', () => {
  expect(shownDomain('www.alibaba.com')).toBe('alibaba.com');
  expect(shownDomain('点这里')).toBe('');
  expect(
    mismatched('www.alibaba.com', 'http://alibaba-login.example/verify'),
  ).toBe(true);
  expect(mismatched('www.alibaba.com', 'https://message.alibaba.com/x')).toBe(
    false,
  );
  expect(mismatched('点这里', 'https://evil.example')).toBe(false);
});
