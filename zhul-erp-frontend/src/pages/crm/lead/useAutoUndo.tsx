import { App } from 'antd';
import dayjs from 'dayjs';
import { useCallback } from 'react';
import { readBizError } from '@/pages/crm/opportunity/service';
import { ACTION_ALL, ACTION_OPPORTUNITY, leadName } from './constants';
import { type LeadItem, leadApi } from './service';

/** 自动处理后 7 天内能撤销 */
export const canUndoAuto = (l: LeadItem) =>
  !!l.auto && dayjs().isBefore(dayjs(l.undoUntil));

/** 撤销自动处理（列表与详情共用）：建了单据的先确认并列出会作废的单据，忽略和只提醒的直接撤销 */
export const useAutoUndo = (onDone: () => void) => {
  const { message, modal } = App.useApp();
  return useCallback(
    (l: LeadItem) => {
      const undo = async () => {
        try {
          const { stopped } = await leadApi.undoAuto(l.id);
          if (stopped)
            message.warning(
              `已撤销；「${stopped}」撤销较多，已自动关闭，之后由人处理`,
            );
          else message.success('已撤销，线索回到待处理');
        } catch (e) {
          message.error(readBizError(e).message);
        }
        onDone();
      };
      const created =
        l.finalAction === ACTION_ALL || l.finalAction === ACTION_OPPORTUNITY;
      const name = l.customerName ?? leadName(l).name;
      const docs = [
        created && `客户 ${name}`,
        created && l.opportunityCode && `商机 ${l.opportunityCode}`,
        l.inquiryCode && `询盘 ${l.inquiryCode}`,
      ].filter(Boolean);
      if (docs.length === 0) return undo();
      modal.confirm({
        icon: null,
        title: '撤销自动处理？',
        content: `${docs.join('、')} 会作废，线索回到待处理。${created ? '' : `客户 ${name} 不变。`}`,
        okText: '撤销',
        cancelText: '取消',
        onOk: undo,
      });
      return undefined;
    },
    [message, modal, onDone],
  );
};
