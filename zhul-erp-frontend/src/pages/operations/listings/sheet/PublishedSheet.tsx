import { Button } from 'antd';
import { FileText } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { ListingTask } from '../service';
import { SheetBody } from './SheetPanel';
import { type Sheet, sheetApi } from './service';

/** 已发布的任务：给面板一个「查看审核时的发品单」按钮，点开在下面只读显示；没有审核过发品单的不显示（原型 L23） */
const PublishedSheet: React.FC<{
  task: ListingTask;
  children: (button: React.ReactNode) => React.ReactNode;
}> = ({ task, children }) => {
  const [sheet, setSheet] = useState<Sheet>();
  const [viewing, setViewing] = useState(false);
  const [step, setStep] = useState<string>();
  const body = useRef<HTMLDivElement>(null);
  const wanted =
    task.status === 2 && ['alibaba', 'mic'].includes(task.platform);
  useEffect(() => {
    if (!wanted) {
      setSheet(undefined);
      return;
    }
    // 只是回看用的入口，取不到时不显示、不打扰
    sheetApi
      .view(task.id)
      .then((s) => setSheet(s.mode === 'ready' ? s : undefined))
      .catch(() => setSheet(undefined));
  }, [task.id, wanted]);
  useEffect(() => {
    if (viewing)
      body.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [viewing]);
  return (
    <>
      {children(
        sheet && (
          <Button
            icon={<FileText size="1em" />}
            onClick={() => setViewing((v) => !v)}
          >
            {viewing ? '收起发品单' : '查看审核时的发品单'}
          </Button>
        ),
      )}
      {sheet && viewing && (
        <div ref={body} style={{ scrollMarginTop: 96 }}>
          <SheetBody
            sheet={sheet}
            platform={task.platform}
            step={step}
            onStep={setStep}
          />
        </div>
      )}
    </>
  );
};

export default PublishedSheet;
