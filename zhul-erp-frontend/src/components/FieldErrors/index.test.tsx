import { act, fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { useFieldErrors } from '.';

const Demo: React.FC<{ onOk: () => void }> = ({ onOk }) => {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [open, setOpen] = useState(1);
  const v = useFieldErrors(
    { a: !a && '请填写名称', b: !b && '请填写原因' },
    open,
  );
  return (
    <div>
      <div>
        <input
          aria-label="名称"
          value={a}
          onChange={(e) => setA(e.target.value)}
        />
        {v.error('a')}
      </div>
      <div>
        <input
          aria-label="原因"
          data-status={v.status('b')}
          value={b}
          onChange={(e) => setB(e.target.value)}
        />
        {v.error('b')}
      </div>
      <button type="button" onClick={() => v.validate() && onOk()}>
        保存
      </button>
      <button type="button" onClick={() => setOpen(open + 1)}>
        重开
      </button>
    </div>
  );
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const save = () => {
  fireEvent.click(screen.getByText('保存'));
  act(() => {
    jest.runAllTimers();
  });
};

describe('useFieldErrors', () => {
  it('提交前不报错；提交后全部字段下方报错，焦点到第一个，不提交', () => {
    const onOk = jest.fn();
    render(<Demo onOk={onOk} />);
    expect(screen.queryByRole('alert')).toBeNull();
    save();
    expect(onOk).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert').map((x) => x.textContent)).toEqual([
      '请填写名称',
      '请填写原因',
    ]);
    expect(screen.getByLabelText('原因').dataset.status).toBe('error');
    expect(document.activeElement).toBe(screen.getByLabelText('名称'));
  });

  it('填好的字段错误立即消失，全部填好后提交', () => {
    const onOk = jest.fn();
    render(<Demo onOk={onOk} />);
    save();
    fireEvent.change(screen.getByLabelText('名称'), { target: { value: 'x' } });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('原因'), { target: { value: 'y' } });
    save();
    expect(onOk).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('重新打开（resetKey 变化）清掉上次的错误', () => {
    render(<Demo onOk={jest.fn()} />);
    save();
    fireEvent.click(screen.getByText('重开'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
