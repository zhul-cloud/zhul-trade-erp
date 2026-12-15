import { App } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { readBizError } from '../service';
import { downloadExport } from './parts';
import { deliveryApi, EXPORT, type ExportRecord } from './service';

export type DocFormat = 'pdf' | 'xlsx';

const POLL_MS = 3000;

/**
 * 客户清单的后台导出（spec「后台导出」）：提交后马上返回，抽屉开着时轮询进度，生成完自动下载；
 * 关掉抽屉后由右上角的通知告诉导出人。到货、发货两个抽屉共用。
 *
 * @param records 抽屉里的导出记录（随 reload 更新）
 * @param reload 重新取抽屉数据
 * @param onFinished 生成结束后刷新列表（上次导出、状态）
 */
export const useDocExport = ({
  records,
  reload,
  onFinished,
}: {
  records?: ExportRecord[];
  reload: () => Promise<void>;
  onFinished: () => void;
}) => {
  const { message } = App.useApp();
  const [submitting, setSubmitting] = useState<DocFormat>();
  /** 这次在抽屉里提交的：生成完自动下载 */
  const wanted = useRef<{ id: number; want: DocFormat }>(undefined);
  const latest = useRef({ reload, onFinished });
  latest.current = { reload, onFinished };

  const runningId = records?.find((r) => r.status === EXPORT.RUNNING)?.id;

  useEffect(() => {
    // 抽屉关了（没有记录）就不再自动下载
    if (!records) wanted.current = undefined;
  }, [records]);

  useEffect(() => {
    if (!runningId) return undefined;
    let stopped = false;
    let timer: number | undefined;
    const check = async () => {
      try {
        const r = await deliveryApi.exportRecord(runningId);
        if (stopped) return;
        if (r.status !== EXPORT.RUNNING) {
          await latest.current.reload();
          latest.current.onFinished();
          // 取到新数据后 runningId 变化，本轮轮询随之结束；没取到就下一轮再取
        }
      } catch {
        // 网络抖动时下一轮再查
      }
      if (!stopped) timer = window.setTimeout(check, POLL_MS);
    };
    timer = window.setTimeout(check, POLL_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [runningId]);

  useEffect(() => {
    const w = wanted.current;
    const r = w && records?.find((x) => x.id === w.id);
    if (!w || !r || r.status === EXPORT.RUNNING) return;
    wanted.current = undefined;
    // 已经在页面上拿到结果，通知不用再提醒
    deliveryApi.exportSeen(r.id).catch(() => undefined);
    if (r.status === EXPORT.FAILED) {
      message.error(`清单生成失败：${r.error || '请重试'}`);
      return;
    }
    downloadExport(r, w.want)
      .then((got) => {
        if (w.want === 'pdf' && got === 'xlsx') {
          message.warning(
            `PDF 没有生成，已下载 Excel${r.error ? `（${r.error}）` : ''}`,
          );
        } else {
          message.success('清单已生成，开始下载');
        }
      })
      .catch((e) =>
        message.error(
          `下载失败：${readBizError(e).message}，可在导出记录里重新下载`,
        ),
      );
  }, [records, message]);

  /** 提交成功返回 true */
  const run = async (want: DocFormat, submit: () => Promise<ExportRecord>) => {
    setSubmitting(want);
    try {
      const rec = await submit();
      wanted.current = { id: rec.id, want };
      await reload();
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    } finally {
      setSubmitting(undefined);
    }
  };

  const running = !!runningId;
  const mine = running && wanted.current?.id === runningId;
  return {
    run,
    /** 正在提交或后台生成中：不能再导出 */
    busy: running || !!submitting,
    submitting: !!submitting,
    /** 哪个按钮显示加载；重新打开抽屉时不知道当时要哪种，按 PDF 显示 */
    loading:
      submitting ?? (running ? (wanted.current?.want ?? 'pdf') : undefined),
    note: !running
      ? ''
      : mine
        ? '正在后台生成，可以关闭，完成后通知你'
        : '正在后台生成，完成后通知导出人',
  };
};
