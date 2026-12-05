import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App, Button, Form, Input } from 'antd';
import React from 'react';
import { PaneContext } from '@/components/PageTabs/hooks';
import { useDirtyClose } from './index';

jest.mock('@/components/PageTabs/store', () => ({
  tabsActions: { setDirty: jest.fn() },
}));

const { tabsActions } = jest.requireMock('@/components/PageTabs/store') as {
  tabsActions: { setDirty: jest.Mock };
};
const h = React.createElement;

const Dialog = ({
  onClose,
  dirty,
}: {
  onClose: () => void;
  dirty?: boolean;
}) => {
  const [form] = Form.useForm();
  const close = useDirtyClose({
    open: true,
    onClose,
    form,
    dirty,
    what: '商机',
  });
  // 钩子与弹窗无关：这里只放表单和一个关闭按钮（等同 Modal 的 onCancel / 页脚「取消」）
  return h(
    'div',
    null,
    h(
      Form,
      { form },
      h(Form.Item, { name: 'name', label: '名称' }, h(Input, null)),
    ),
    h(Button, { onClick: close }, '关掉'),
  );
};

const mount = (onClose: () => void, dirty?: boolean) =>
  render(
    h(
      App,
      null,
      h(
        PaneContext.Provider,
        { value: { entryKey: 'e1', active: true } },
        h(Dialog, { onClose, dirty }),
      ),
    ),
  );

beforeEach(() => tabsActions.setDirty.mockClear());

describe('useDirtyClose（UI-139 第 6 批 N3）', () => {
  it('没填内容时直接关', () => {
    const onClose = jest.fn();
    mount(onClose);
    fireEvent.click(screen.getByRole('button', { name: /关\s*掉/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('填过内容先确认，点「放弃」才关，并登记未保存', async () => {
    const onClose = jest.fn();
    mount(onClose);
    fireEvent.change(screen.getByLabelText('名称'), {
      target: { value: 'ACME' },
    });
    await waitFor(() =>
      expect(tabsActions.setDirty).toHaveBeenLastCalledWith('e1', true),
    );
    fireEvent.click(screen.getByRole('button', { name: /关\s*掉/ }));
    expect(onClose).not.toHaveBeenCalled();
    expect(
      (await screen.findAllByText('放弃填写的商机？')).length,
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /放\s*弃/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('表单以外的改动（已上传附件）也算，点「继续填写」不关', async () => {
    const onClose = jest.fn();
    mount(onClose, true);
    fireEvent.click(screen.getByRole('button', { name: /关\s*掉/ }));
    fireEvent.click(await screen.findByRole('button', { name: '继续填写' }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('useDirtyClose 不传表单', () => {
  const OnlyDirty = ({ onClose }: { onClose: () => void }) => {
    const close = useDirtyClose({ open: true, onClose, dirty: false });
    return h(Button, { onClick: close }, '关掉');
  };

  it('只看 dirty，占位的空表单不报「not connected」', async () => {
    const spy = jest.spyOn(console, 'error');
    const onClose = jest.fn();
    render(
      h(
        App,
        null,
        h(
          PaneContext.Provider,
          { value: { entryKey: 'e1', active: true } },
          h(OnlyDirty, { onClose }),
        ),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: /关\s*掉/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // rc-field-form 的未连接告警在 setTimeout 里发出
    await new Promise((r) => setTimeout(r, 20));
    expect(
      spy.mock.calls.some((c) => String(c[0]).includes('not connected')),
    ).toBe(false);
    spy.mockRestore();
  });
});
