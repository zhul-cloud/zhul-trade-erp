import { act, fireEvent, render, screen } from '@testing-library/react';
import { Form, Input, Select } from 'antd';
import React, { useEffect } from 'react';
import {
  FormSections,
  type SectionItem,
  type SectionTone,
  useFormMissing,
  useFormSection,
} from './index';

const h = React.createElement;

/** 页面自己的分区卡：根节点挂 ref、props，标题后放 badge */
const Card: React.FC<{ title: string; children?: React.ReactNode }> = ({
  title,
  children,
}) => {
  const anchor = useFormSection<HTMLElement>(title);
  return (
    <section ref={anchor.ref} {...anchor.props}>
      <h2>{title}</h2>
      {anchor.badge}
      {children}
    </section>
  );
};

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });

const toc = () => screen.getByRole('navigation', { name: '表单分区' });
const tocItems = () =>
  Array.from(toc().querySelectorAll('button')).map((b) => b.textContent);

describe('FormSections 分区目录', () => {
  const Page: React.FC<{
    items: SectionItem[];
    tone?: SectionTone;
    callout?: boolean;
  }> = ({ items, tone = 'neutral', callout }) => (
    <FormSections items={items} tone={tone} callout={callout}>
      <Card title="基本信息">
        <input id="role" aria-label="客户角色" />
      </Card>
      <Card title="默认交易条件">
        <input id="place" aria-label="术语地点" />
      </Card>
    </FormSections>
  );

  it('按页面顺序登记分区，缺项数按字段所在的分区算；收起的字段按 section 算', () => {
    render(
      <Page
        items={[
          { key: 'role', label: '客户角色', fieldId: 'role' },
          { key: 'place', label: '术语地点', fieldId: 'place' },
          { key: 'token', label: '访问令牌', section: '默认交易条件' },
        ]}
      />,
    );
    expect(tocItems()).toEqual([
      '基本信息1，还差 1 项',
      '默认交易条件2，还差 2 项',
    ]);
    // 分区标题旁也有一份（版面窄、目录收起时显示）
    expect(document.querySelectorAll('.zhul-fs-count')).toHaveLength(2);
  });

  it('新建（不传 callout）时不出 Callout；都填齐后目录不显示数字', () => {
    const { rerender } = render(
      <Page items={[{ key: 'role', label: '客户角色', fieldId: 'role' }]} />,
    );
    expect(screen.queryByRole('status')).toBeNull();
    rerender(<Page items={[]} />);
    expect(tocItems()).toEqual(['基本信息', '默认交易条件']);
    expect(document.querySelector('.zhul-fs-count')).toBeNull();
  });

  it('编辑时 Callout 列出缺项，点了先 reveal 再聚焦字段', async () => {
    const reveal = jest.fn();
    render(
      <Page
        callout
        tone="warn"
        items={[
          { key: 'role', label: '客户角色', fieldId: 'role' },
          { key: 'place', label: '术语地点', fieldId: 'place', reveal },
        ]}
      />,
    );
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('还有 2 项必填没填，保存前要补上：');
    fireEvent.click(screen.getByRole('button', { name: '术语地点' }));
    expect(reveal).toHaveBeenCalled();
    await flush();
    expect(document.activeElement).toBe(screen.getByLabelText('术语地点'));
  });

  it('id 在外层 div 上的控件（Radio.Group 等）：焦点给里面第一个控件', async () => {
    render(
      <FormSections
        callout
        tone="warn"
        items={[{ key: 'status', label: '状态', fieldId: 'status' }]}
      >
        <Card title="基本信息">
          <div id="status">
            <input type="radio" aria-label="启用" />
          </div>
        </Card>
      </FormSections>,
    );
    fireEvent.click(screen.getByRole('button', { name: '状态' }));
    await flush();
    expect(document.activeElement).toBe(screen.getByLabelText('启用'));
  });

  it('有格式不对的项时 Callout 改说「补全或改正」', () => {
    render(
      <Page
        callout
        tone="warn"
        items={[
          { key: 'role', label: '客户角色', fieldId: 'role', kind: 'invalid' },
        ]}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      '还有 1 项要补全或改正',
    );
  });

  it('点目录项：高亮切过去，焦点给分区标题', () => {
    render(<Page items={[]} />);
    const [first, second] = Array.from(toc().querySelectorAll('button'));
    expect(first.getAttribute('aria-current')).toBe('location');
    fireEvent.click(second);
    expect(second.getAttribute('aria-current')).toBe('location');
    expect(first.getAttribute('aria-current')).toBeNull();
    expect(document.activeElement?.textContent).toBe('默认交易条件');
  });

  it('右栏不进目录', () => {
    render(
      <FormSections items={[]} tone="neutral" side={<Card title="检测连接" />}>
        <Card title="基本信息" />
      </FormSections>,
    );
    expect(tocItems()).toEqual(['基本信息']);
    expect(document.querySelector('.zhul-fs-side')).not.toBeNull();
  });

  it('设置页：不传缺项，目录写每节的项数、读屏名自定（UI-139 第 8 批 R56）', () => {
    render(
      <FormSections label="设置分组" counts={{ 客户: 15, 询价: 2 }}>
        <Card title="客户" />
        <Card title="询价" />
      </FormSections>,
    );
    const nav = screen.getByRole('navigation', { name: '设置分组' });
    expect(
      Array.from(nav.querySelectorAll('button')).map((b) => b.textContent),
    ).toEqual(['客户15，15 项', '询价2，2 项']);
    expect(nav.querySelectorAll('.zhul-fs-size')).toHaveLength(2);
    expect(document.querySelector('.zhul-fs-count')).toBeNull();
  });

  it('不在 FormSections 里时分区卡什么都不加', () => {
    render(<Card title="基本信息" />);
    expect(document.querySelector('[data-form-section]')).toBeNull();
  });
});

describe('useFormMissing：按 antd Form 的规则算缺项', () => {
  const LABELS = {
    name: '客户名称',
    incoterm: '贸易术语',
    incotermPlace: '术语地点',
    website: '官网',
  };
  let tone: SectionTone | undefined;
  let markFailed: () => void = () => undefined;
  let formRef: ReturnType<typeof Form.useForm>[0] | undefined;

  const Host: React.FC<{ editing?: boolean; initial?: object }> = ({
    editing = false,
    initial,
  }) => {
    const [form] = Form.useForm();
    formRef = form;
    const fs = useFormMissing(form, LABELS, editing);
    tone = fs.sections.tone;
    markFailed = fs.markFailed;
    const incoterm = Form.useWatch('incoterm', form);
    useEffect(() => {
      if (initial) form.setFieldsValue(initial);
    }, []);
    return (
      <Form form={form} onFieldsChange={fs.onFieldsChange}>
        <FormSections {...fs.sections} callout={editing}>
          <Card title="基本信息">
            <Form.Item name="name" rules={[{ required: true }]}>
              <Input aria-label="客户名称" />
            </Form.Item>
            <Form.Item
              name="website"
              rules={[{ pattern: /^https?:\/\/\S+$/, message: '官网格式' }]}
            >
              <Input aria-label="官网" />
            </Form.Item>
          </Card>
          <Card title="默认交易条件">
            <Form.Item name="incoterm">
              <Select
                aria-label="贸易术语"
                options={[{ value: 'FOB', label: 'FOB' }]}
              />
            </Form.Item>
            {/* 条件必填：选了贸易术语才要术语地点 */}
            <Form.Item
              name="incotermPlace"
              rules={[{ required: !!incoterm, whitespace: true }]}
            >
              <Input aria-label="术语地点" />
            </Form.Item>
          </Card>
        </FormSections>
      </Form>
    );
  };

  it('新建：必填没填计入、中性色；条件必填随其他字段出现', async () => {
    render(h(Host));
    await flush();
    expect(tone).toBe('neutral');
    expect(tocItems()).toEqual(['基本信息1，还差 1 项', '默认交易条件']);
    expect(screen.queryByRole('status')).toBeNull();

    await act(async () => {
      fireEvent.change(screen.getByLabelText('客户名称'), {
        target: { value: 'ACME' },
      });
    });
    await flush();
    expect(tocItems()).toEqual(['基本信息', '默认交易条件']);
  });

  it('编辑：加载出来的缺项和格式不对的旧数据都列出，字段不标红', async () => {
    render(
      h(Host, {
        editing: true,
        initial: { name: '', website: 'mueller-it.de', incoterm: 'FOB' },
      }),
    );
    await flush();
    await flush();
    expect(tone).toBe('warn');
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('还有 3 项要补全或改正');
    expect(status.textContent).toContain('客户名称');
    expect(status.textContent).toContain('官网');
    expect(status.textContent).toContain('术语地点');
    expect(document.querySelector('.ant-form-item-has-error')).toBeNull();
  });

  it('闲置时不再反复校验（validateFields 自己触发的 onFieldsChange 不再引起校验）', async () => {
    render(h(Host, { editing: true, initial: { name: '', incoterm: 'FOB' } }));
    const form = formRef as NonNullable<typeof formRef>;
    const spy = jest.spyOn(form, 'validateFields');
    await flush();
    await flush();
    const before = spy.mock.calls.length;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(spy.mock.calls.length - before).toBeLessThanOrEqual(1);
    // 去重不影响结果：缺项照常列出
    expect(screen.getByRole('status').textContent).toContain('客户名称');
    spy.mockRestore();
  });

  it('提交失败后错误色，全部补齐后恢复', async () => {
    render(h(Host, { editing: true, initial: { name: '' } }));
    await flush();
    act(() => markFailed());
    expect(tone).toBe('error');
    await act(async () => {
      fireEvent.change(screen.getByLabelText('客户名称'), {
        target: { value: 'ACME' },
      });
    });
    await flush();
    expect(screen.queryByRole('status')).toBeNull();
    expect(tone).toBe('warn');
  });
});
