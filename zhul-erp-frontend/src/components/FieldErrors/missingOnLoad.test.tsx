import { act, fireEvent, render, screen } from '@testing-library/react';
import { Form, Input } from 'antd';
import React, { useEffect } from 'react';
import { useMissingOnLoad } from './missingOnLoad';

const LABELS = { role: '客户角色', name: '客户名称' };

const Host: React.FC<{ hidden?: boolean }> = ({ hidden }) => {
  const [form] = Form.useForm();
  const missing = useMissingOnLoad(form, LABELS);
  useEffect(() => {
    form.setFieldsValue({ name: 'ACME', role: '' });
    missing.check();
  }, []);
  return (
    <Form form={form} onFieldsChange={missing.onFieldsChange}>
      {missing.callout(hidden)}
      <Form.Item name="name" rules={[{ required: true }]}>
        <Input aria-label="客户名称" />
      </Form.Item>
      <Form.Item name="role" rules={[{ required: true }]}>
        <Input aria-label="客户角色" />
      </Form.Item>
    </Form>
  );
};

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });

describe('编辑页加载即检查缺项（UI-139）', () => {
  it('加载后列出缺的字段，补上后从列表去掉', async () => {
    render(React.createElement(Host));
    await flush();
    expect(screen.getByRole('status').textContent).toContain('客户角色');
    expect(screen.getByRole('status').textContent).not.toContain('客户名称');
    fireEvent.change(screen.getByLabelText('客户角色'), {
      target: { value: '分销商' },
    });
    await flush();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('提交后的错误汇总出现时不重复显示', async () => {
    render(React.createElement(Host, { hidden: true }));
    await flush();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
