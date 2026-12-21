import { App, Image } from 'antd';
import React, { useCallback, useEffect, useState } from 'react';
import { fileUrl } from '@/utils/fileLink';
import { readBizError } from './service';

const link = (id: number) => fileUrl(`/api/v1/attachments/${id}`);

/** 附件的临时链接；失败时给出原因，reload 重新取（链接十分钟过期） */
export const useFileUrl = (id?: number) => {
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  const [run, setRun] = useState(0);
  // run 变化表示重新取
  useEffect(() => {
    let alive = true;
    setState({});
    if (id == null) return undefined;
    link(id)
      .then((url) => alive && setState({ url }))
      .catch((e) => alive && setState({ error: readBizError(e).message }));
    return () => {
      alive = false;
    };
  }, [id, run]);
  return { ...state, reload: useCallback(() => setRun((n) => n + 1), []) };
};

/** 全屏看原截图，可翻页、放大 */
export const useImageViewer = () => {
  const { message } = App.useApp();
  const [urls, setUrls] = useState<string[]>([]);
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState(false);
  const view = async (ids: number[], index = 0) => {
    const at = Math.max(0, index);
    // 图片下载要几秒：先提示，第一张下完再打开，不让人对着空白遮罩等
    const close = message.loading('正在打开截图', 0);
    try {
      const all = await Promise.all(ids.map(link));
      const first = new window.Image();
      first.src = all[at];
      // 下载失败也打开，由预览显示失败占位
      await first.decode?.().catch(() => undefined);
      setUrls(all);
      setCurrent(at);
      setOpen(true);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      close();
    }
  };
  const node = (
    <Image.PreviewGroup
      items={urls}
      preview={{
        open,
        current,
        onChange: setCurrent,
        onOpenChange: (v) => setOpen(v),
      }}
    />
  );
  return { view, node };
};
