import { App } from 'antd';
import React from 'react';

/**
 * 「已做 xx · 撤销」轻提示（公共，UI-139 第 8 批）：直接生效、能挽回的操作（移除接收人、删一条草稿报价、
 * 拨设置开关）做完后在提示里给「撤销」，不先弹确认（规范原则 12「反馈及时，并且能挽回」）。
 * 点「撤销」先关掉这条提示再执行 onUndo；同一个 key 的新提示覆盖旧的，不叠两条。默认停留 6 秒，留出点撤销的时间。
 */
export const useUndoMessage = () => {
  const { message } = App.useApp();
  return (o: {
    key: string;
    /** 做了什么，如「已关闭询价任务自动分配」 */
    text: React.ReactNode;
    onUndo: () => void;
    type?: 'success' | 'info';
    duration?: number;
  }) =>
    message.open({
      key: o.key,
      type: o.type ?? 'success',
      duration: o.duration ?? 6,
      content: (
        <span>
          {o.text}{' '}
          <button
            type="button"
            className="zhul-link"
            onClick={() => {
              message.destroy(o.key);
              o.onUndo();
            }}
          >
            撤销
          </button>
        </span>
      ),
    });
};

export default useUndoMessage;
