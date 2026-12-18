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
    'href="mailto:a@b.example"',
    'rel="noopener noreferrer"',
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
  ])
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
