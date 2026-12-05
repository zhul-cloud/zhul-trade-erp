import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MethodCards, WizardSteps } from './index';

const h = React.createElement;

describe('新建向导公共部件（UI-139 C18）', () => {
  it('步骤指示：当前步标为 step，已完成的显示对勾不显示编号', () => {
    const { container } = render(
      h(WizardSteps, {
        steps: ['选择创建方式', '选择 PI', '确认'],
        current: 2,
      }),
    );
    const items = container.querySelectorAll('li');
    expect(items).toHaveLength(3);
    expect(items[1].getAttribute('aria-current')).toBe('step');
    expect(items[0].getAttribute('aria-current')).toBeNull();
    expect(items[0].querySelector('svg')).toBeTruthy();
    expect(items[2].textContent).toContain('3');
  });

  it('创建方式按单选组念，点卡片回传 key；不能选的写原因且点不动', () => {
    const onChange = jest.fn();
    render(
      h(MethodCards<'pi' | 'manual'>, {
        value: 'pi',
        onChange,
        options: [
          {
            key: 'pi',
            icon: null,
            title: '按 PI 创建',
            description: '从 PI 带入',
          },
          {
            key: 'manual',
            icon: null,
            title: '手动创建',
            description: '自己填',
            points: ['默认今天'],
            disabledReason: '没有权限',
          },
        ],
      }),
    );
    expect(screen.getByRole('radiogroup', { name: '创建方式' })).toBeTruthy();
    const [pi, manual] = screen.getAllByRole('radio');
    expect(pi.getAttribute('aria-checked')).toBe('true');
    expect(manual.getAttribute('aria-checked')).toBe('false');
    expect((manual as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('没有权限')).toBeTruthy();
    fireEvent.click(manual);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(pi);
    expect(onChange).toHaveBeenCalledWith('pi');
  });
});
