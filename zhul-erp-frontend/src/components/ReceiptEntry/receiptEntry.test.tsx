import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import {
  ReceiptEntry,
  type ReceiptMethod,
  type ReceiptPerms,
  ReceiptRecordsHead,
  receiptEntries,
  receiptPermsOf,
} from '.';

// 收款卡登记入口（原型 R53 方案 B，2026-12-09 用户决定 1）
const FINANCE: ReceiptPerms = { confirm: true, claim: true, platform: true };
const SALES: ReceiptPerms = { slip: true, claim: true, platform: true };
const BOTH: ReceiptPerms = {
  slip: true,
  claim: true,
  platform: true,
  confirm: true,
};

const renderCard = (perms: ReceiptPerms, remaining: number, count = 1) => {
  const onPick = jest.fn<void, [ReceiptMethod]>();
  render(
    React.createElement(
      'div',
      null,
      React.createElement(ReceiptEntry, { perms, remaining, onPick }),
      React.createElement(ReceiptRecordsHead, {
        count,
        perms,
        remaining,
        onPick,
      }),
    ),
  );
  return onPick;
};

const buttonNames = () =>
  screen.getAllByRole('button').map((b) => b.textContent?.trim());

const openMenu = async (name: RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
  return screen.getAllByRole('menuitem').map((m) => m.textContent?.trim());
};

describe('收款卡登记入口', () => {
  it('财务：露「登记到账」，其余收进「其他方式」', async () => {
    const onPick = renderCard(FINANCE, 1480);
    expect(buttonNames()).toEqual(['登记到账', '其他方式']);
    expect(await openMenu(/其他方式/)).toEqual(['认领到账', '登记平台收款']);
    fireEvent.click(screen.getByRole('button', { name: /登记到账/ }));
    expect(onPick).toHaveBeenCalledWith('confirm');
  });

  it('业务员：露「上传水单」，认领到账、登记平台收款收进「其他方式」', async () => {
    const onPick = renderCard(SALES, 1480);
    expect(buttonNames()).toEqual(['上传水单', '其他方式']);
    expect(await openMenu(/其他方式/)).toEqual(['认领到账', '登记平台收款']);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /登记平台收款/ }));
    });
    expect(onPick).toHaveBeenCalledWith('platform');
  });

  it('两种权限都有：露「登记到账」，上传水单也收进「其他方式」', async () => {
    renderCard(BOTH, 1480);
    expect(buttonNames()).toEqual(['登记到账', '其他方式']);
    expect(await openMenu(/其他方式/)).toEqual([
      '上传水单',
      '认领到账',
      '登记平台收款',
    ]);
  });

  it('只剩一种其他方式：直接作为第二个按钮，不做只有一项的下拉', () => {
    const onPick = renderCard({ slip: true, claim: true }, 1480);
    expect(buttonNames()).toEqual(['上传水单', '认领到账']);
    expect(screen.queryByText('其他方式')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /认领到账/ }));
    expect(onPick).toHaveBeenCalledWith('claim');
  });

  it('已全部到账：不显示登记入口，收款记录标题右侧「补登收款」列出有权限的方式', async () => {
    const onPick = renderCard(FINANCE, 0, 2);
    expect(buttonNames()).toEqual(['补登收款']);
    expect(await openMenu(/补登收款/)).toEqual([
      '登记到账',
      '认领到账',
      '登记平台收款',
    ]);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /登记到账/ }));
    });
    expect(onPick).toHaveBeenCalledWith('confirm');
  });

  it('已全部到账且只有一种方式：「补登收款」直接打开', () => {
    const onPick = renderCard({ slip: true }, 0);
    fireEvent.click(screen.getByRole('button', { name: /补登收款/ }));
    expect(onPick).toHaveBeenCalledWith('slip');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('没有登记权限或单据不能收款：不显示任何入口', () => {
    renderCard({}, 1480);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('收款记录')).toBeTruthy();
  });

  it('下拉触发器标明会展开菜单（antd Dropdown 不加 aria-haspopup）', () => {
    renderCard(FINANCE, 1480);
    expect(
      screen
        .getByRole('button', { name: /其他方式/ })
        .getAttribute('aria-haspopup'),
    ).toBe('menu');
  });

  it('「补登收款」多种方式时是下拉触发器，只有一种时是普通按钮', () => {
    renderCard(FINANCE, 0);
    expect(
      screen
        .getByRole('button', { name: /补登收款/ })
        .getAttribute('aria-haspopup'),
    ).toBe('menu');
  });

  it('权限码映射；单据不能收款（PI 已作废、已关闭，来自 PI 或已取消的订单）时一个入口都不露', () => {
    const access = {
      'sales:pi:receipt-slip': true,
      'sales:pi:claim-receipt': true,
      'sales:pi:platform-receipt': false,
      'sales:pi:receipt-confirm': true,
    };
    expect(receiptPermsOf(access, true)).toEqual({
      slip: true,
      claim: true,
      platform: false,
      confirm: true,
    });
    const perms = receiptPermsOf(access, false);
    expect(perms).toEqual({});
    // 剩余大于 0 和已全部到账两种情况都不出现登记入口、也不出现「补登收款」
    renderCard(perms, 1480);
    renderCard(perms, 0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('只有认领、平台收款权限时露第一个有权限的', () => {
    expect(receiptEntries({ claim: true, platform: true }).main?.label).toBe(
      '认领到账',
    );
  });
});
