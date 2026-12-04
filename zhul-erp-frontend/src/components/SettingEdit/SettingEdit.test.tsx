import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';
import { SettingEdit } from '.';

describe('SettingEdit 低频单值设置的「修改」浮层', () => {
  const setup = (onSave: () => Promise<boolean>, saveDisabled = false) => {
    const onOpen = jest.fn();
    render(
      <SettingEdit
        title="修改默认运输天数"
        hint="没有规则时使用"
        onOpen={onOpen}
        onSave={onSave}
        saveDisabled={saveDisabled}
      >
        <input aria-label="天数" />
      </SettingEdit>,
    );
    return { onOpen };
  };

  it('平时只显示「修改」，点开才出现编辑控件，并重置草稿', () => {
    const { onOpen } = setup(async () => true);
    expect(screen.queryByLabelText('天数')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '修改默认运输天数' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('天数')).toBeTruthy();
    expect(screen.getByText('没有规则时使用')).toBeTruthy();
  });

  it('保存成功关闭浮层；失败留在浮层', async () => {
    const results = [false, true];
    const onSave = jest.fn(async () => results.shift() as boolean);
    setup(onSave);
    fireEvent.click(screen.getByRole('button', { name: '修改默认运输天数' }));
    const save = () => screen.getByRole('button', { name: /保\s*存/ });
    await act(async () => {
      fireEvent.click(save());
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    // 失败：浮层还开着
    expect(document.querySelector('.ant-popover-hidden')).toBeNull();
    await act(async () => {
      fireEvent.click(save());
    });
    expect(onSave).toHaveBeenCalledTimes(2);
    // 成功：浮层关闭
    await waitFor(() =>
      expect(document.querySelector('.ant-popover-hidden')).not.toBeNull(),
    );
  });

  it('没改或不合法时「保存」禁用', () => {
    setup(async () => true, true);
    fireEvent.click(screen.getByRole('button', { name: '修改默认运输天数' }));
    expect(
      (screen.getByRole('button', { name: /保\s*存/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
