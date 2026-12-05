import { act, fireEvent, render, screen } from '@testing-library/react';
import { Form, Input, Select } from 'antd';
import React from 'react';
import { FilterCard, FilterField } from './index';

jest.mock('@umijs/max', () => ({
  Link: () => null,
  useLocation: () => ({ pathname: '/purchase/shipments' }),
  useModel: () => ({ initialState: { menuTree: [] } }),
}));

const h = React.createElement;

/** antd 的 warning 每条消息只报一次，单独一个文件，保证这里是第一次渲染筛选卡 */
const collect = () => {
  const errors: string[] = [];
  const spy = jest
    .spyOn(console, 'error')
    .mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
  return { errors, restore: () => spy.mockRestore() };
};

describe('筛选卡与表单上下文（UI-139 第 4 批）', () => {
  it('没有外层 Form 的受控筛选卡不报 Can not find FormContext', () => {
    const { errors, restore } = collect();
    render(
      h(FilterCard, {
        onSearch: () => {},
        more: h(FilterField, {
          label: '差异类型',
          children: h(Select, {
            'aria-label': '差异类型',
            options: [{ value: 1, label: '少发' }],
          }),
        }),
        children: h(FilterField, {
          label: '关键词',
          children: h(Input, { 'aria-label': '关键词' }),
        }),
      }),
    );
    restore();
    expect(errors.filter((e) => e.includes('FormContext'))).toEqual([]);
  });

  it('有外层 Form 时改了值筛选卡照常重渲染（更多筛选胶囊取表单值）', () => {
    const onSearch = jest.fn();
    const Page = () => {
      const [form] = Form.useForm();
      return h(Form, {
        form,
        children: h(FilterCard, {
          onSearch: () => onSearch(form.getFieldValue('code')),
          more: h(FilterField, {
            label: '编码',
            children: h(Form.Item, {
              name: 'code',
              noStyle: true,
              children: h(Input, { 'aria-label': '编码' }),
            }),
          }),
          children: h(FilterField, {
            label: '关键词',
            children: h(Input, { 'aria-label': '关键词' }),
          }),
        }),
      });
    };
    const { errors, restore } = collect();
    render(h(Page));
    fireEvent.click(screen.getByRole('button', { name: /更多筛选/ }));
    act(() => {
      fireEvent.change(screen.getByLabelText('编码'), {
        target: { value: 'A1' },
      });
    });
    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
    restore();
    expect(onSearch).toHaveBeenCalledWith('A1');
    expect(errors.filter((e) => e.includes('FormContext'))).toEqual([]);
  });
});
