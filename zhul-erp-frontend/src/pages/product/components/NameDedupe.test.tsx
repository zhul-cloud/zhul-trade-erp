import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { NameCheckNotice, sameName, useNameCheck } from './NameDedupe';

/** openspec brand-category-dedupe：相同不能保存；相似的勾选并写说明后才能保存 */
const item = (name: string, status = 1) => ({
  id: 1,
  name,
  reason: '拼写接近',
  productCount: 42,
  status,
});

type Item = ReturnType<typeof item>;
type Api = () => Promise<{ same?: Item; similar: Item[] }>;

const Form = ({ name, api }: { name: string; api: Api }) => {
  const check = useNameCheck(name ? { name } : undefined, api);
  return (
    <>
      <NameCheckNotice
        check={check}
        what="品牌"
        sameText="品牌库已有"
        similarText="品牌库里有相似的品牌"
      />
      <button type="button" disabled={check.blocked}>
        {check.distinctReason ?? '无说明'}
      </button>
    </>
  );
};

const save = () => screen.getByRole('button') as HTMLButtonElement;
const wait = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 350));
  });

it('写法比较忽略大小写、空格和符号', () => {
  expect(sameName('LS-Electric', 'ls electric')).toBe(true);
  expect(sameName('台达（Delta）', '台达Delta')).toBe(true);
  expect(sameName('+', '-')).toBe(false);
  expect(sameName('Bauer', 'Baumer')).toBe(false);
});

it('相同：不能保存，停用的提示可以启用', async () => {
  const api = () =>
    Promise.resolve({ same: item('LS Electric', 0), similar: [] });
  render(<Form name="LS-Electric" api={api} />);
  await wait();
  expect(screen.getByRole('alert').textContent).toContain(
    '品牌库已有「LS Electric」，不能重复新建；它已停用，可以启用',
  );
  expect(save().disabled).toBe(true);
});

it('相似：勾选并写说明后才能保存', async () => {
  const api = () => Promise.resolve({ similar: [item('Baumer')] });
  render(<Form name="Bauer" api={api} />);
  await wait();
  expect(screen.getByText('拼写接近 · 已有 42 个商品')).toBeTruthy();
  expect(save().disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox'));
  expect(save().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('区别说明'), {
    target: { value: ' 减速电机 ' },
  });
  expect(save().disabled).toBe(false);
  expect(save().textContent).toBe('减速电机');
});

it('查重失败不拦，由后端再查', async () => {
  const api = () => Promise.reject(new Error('超时'));
  render(<Form name="Bauer" api={api} />);
  await wait();
  expect(save().disabled).toBe(false);
});

it('写完说明又改名称：重新查完之前不带上一个名称的说明', async () => {
  const api = () => Promise.resolve({ similar: [item('Baumer')] });
  const { rerender } = render(<Form name="Bauer" api={api} />);
  await wait();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText('区别说明'), {
    target: { value: '减速电机' },
  });
  expect(save().textContent).toBe('减速电机');
  rerender(<Form name="Siemenss" api={api} />);
  expect(save().textContent).toBe('无说明');
});
