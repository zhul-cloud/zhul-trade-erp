import { firstField, installModalFocus } from './index';

/** 搭一个和 antd 6 Modal 一样的结构：.ant-modal[tabindex=-1] > 关闭按钮 + 内容区 */
const setup = (body: string) => {
  document.body.innerHTML = `
    <button id="opener">打开</button>
    <div class="ant-modal" role="dialog" tabindex="-1">
      <button class="ant-modal-close" id="close">×</button>
      <div class="ant-modal-body">${body}</div>
      <div class="ant-modal-footer"><button id="ok">保存</button></div>
    </div>`;
  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  return $;
};

let uninstall: () => void;
beforeEach(() => {
  uninstall = installModalFocus(document);
});
afterEach(() => {
  uninstall();
  document.body.innerHTML = '';
});

describe('弹窗默认焦点（ModalFocus）', () => {
  it('打开时焦点从外面落到关闭按钮，改给第一个字段', () => {
    const $ = setup('<input id="name" /><textarea id="note"></textarea>');
    $('opener').focus();
    $('close').focus();
    expect(document.activeElement).toBe($('name'));
  });

  it('跳过隐藏、禁用、只读的字段；下拉的只读输入框可以', () => {
    const $ = setup(`
      <div class="ant-form-item-hidden"><input id="h" /></div>
      <input id="d" disabled />
      <input id="r" readonly />
      <div class="ant-select"><input id="s" readonly /></div>
      <input id="n" />`);
    $('close').focus();
    expect(document.activeElement).toBe($('s'));
  });

  it('没有字段或第一个是日期选择时，焦点给弹窗本身', () => {
    let $ = setup('<p>只读内容</p>');
    $('close').focus();
    expect(document.activeElement?.className).toBe('ant-modal');

    $ = setup(
      '<div class="ant-picker"><input id="date" /></div><input id="x" />',
    );
    $('close').focus();
    expect(document.activeElement?.className).toBe('ant-modal');
  });

  it('按 Tab 走到关闭按钮时不干预', () => {
    const $ = setup('<input id="name" />');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    $('close').focus();
    expect(document.activeElement).toBe($('close'));
  });

  it('Tab 之后按了别的键（如 Enter 打开弹窗），仍改给第一个字段', () => {
    const $ = setup('<input id="name" />');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    $('close').focus();
    expect(document.activeElement).toBe($('name'));
  });

  it('触屏设备给弹窗本身，不弹软键盘', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q === '(pointer: coarse)',
    })) as unknown as typeof window.matchMedia;
    try {
      const $ = setup('<input id="name" />');
      $('close').focus();
      expect(document.activeElement?.className).toBe('ant-modal');
    } finally {
      window.matchMedia = original;
    }
  });

  it('焦点从弹窗里面移到关闭按钮（点击、Shift+Tab）时不干预', () => {
    const $ = setup('<input id="name" />');
    $('ok').focus();
    $('close').focus();
    expect(document.activeElement).toBe($('close'));
  });

  it('卸载后不再干预', () => {
    uninstall();
    const $ = setup('<input id="name" />');
    $('close').focus();
    expect(document.activeElement).toBe($('close'));
    uninstall = () => {};
  });

  it('firstField 找不到时返回 null', () => {
    const div = document.createElement('div');
    div.innerHTML = '<input type="hidden" /><input type="checkbox" />';
    expect(firstField(div)).toBeNull();
  });
});
