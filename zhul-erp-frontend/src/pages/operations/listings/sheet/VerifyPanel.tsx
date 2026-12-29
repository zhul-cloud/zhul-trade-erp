import { App, Button, Checkbox, Input, Skeleton } from 'antd';
import { Check, FileText, Undo2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CopyText } from '@/components/CopyText';
import { useDocPreview } from '@/components/DocFiles';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import UrlText from '@/components/UrlText';
import { UserName } from '@/components/UserName';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { usePermission } from '@/utils/permission';
import { type ListingTask, PERM_EDIT } from '../service';
import { Line, SheetCard } from './cards';
import { ReasonModal, urlError } from './dialogs';
import { tierText } from './logic';
import { SheetBody } from './SheetPanel';
import { readBizError, type Sheet, sheetApi } from './service';

const COLS = '110px minmax(0, 1fr)';

/** 核对项：型号、类目、价格、第一个必填属性、主图 */
const checksOf = (task: ListingTask, sheet: Sheet): [string, string][] => {
  const attr = sheet.fields.find(
    (f) => f.key.startsWith('attr.') && f.required && f.values.length > 0,
  );
  const images = sheet.fields.find((f) => f.key === 'images');
  return (
    [
      ['型号', task.model],
      ['类目', sheet.categoryPath ?? ''],
      ['价格', tierText(sheet)],
      [attr?.label ?? '', attr?.values.join('、') ?? ''],
      ['主图', images ? `${images.values.length} 张，顺序一致` : ''],
    ] as [string, string][]
  ).filter(([, v]) => v);
};

/** 核实执行人提交的结果（原型 L9） */
const VerifyPanel: React.FC<{
  task: ListingTask;
  slot: HTMLElement | null;
  onChanged: () => void;
}> = ({ task, slot, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const { hasPerm } = usePermission();
  const canEdit = hasPerm(PERM_EDIT);
  const [sheet, setSheet] = useState<Sheet>();
  const [error, setError] = useState<string>();
  const [url, setUrl] = useState(task.listingUrl ?? '');
  const [tried, setTried] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [step, setStep] = useState<string>();
  const preview = useDocPreview();
  const load = useCallback(() => {
    setError(undefined);
    sheetApi
      .view(task.id)
      .then(setSheet)
      .catch((e) => setError(readBizError(e).message));
  }, [task.id]);
  useEffect(load, [load]);
  useOnReactivate(load);
  if (error) return <ErrorHint message={error} onRetry={load} />;
  if (!sheet) return <Skeleton active />;

  const checks = checksOf(task, sheet);
  const problem = !url.trim() ? '请补上平台链接' : urlError(url) || undefined;
  const left = checks.length - checked.length;
  const verify = async () => {
    setTried(true);
    if (problem) return;
    if (!task.storeExisting && left > 0) {
      message.warning(`还有 ${left} 项没有核对`);
      return;
    }
    setBusy(true);
    try {
      await sheetApi.verify(task.id, {
        listingUrl: url.trim(),
        platformItemId: task.platformItemId,
        note: task.note,
      });
      message.success('已核实，任务变为已发布');
      onChanged();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const shots = sheet.attachments;
  const label = (text: string) => (
    <span style={{ color: palette.mute }}>{text}</span>
  );
  const rows: [string, React.ReactNode][] = [
    [
      '平台商品编号',
      task.platformItemId ? (
        <CopyText key="item" text={task.platformItemId}>
          <span className="num">{task.platformItemId}</span>
        </CopyText>
      ) : (
        '没有填'
      ),
    ],
    [
      '平台链接',
      <div key="url">
        {task.listingUrl && (
          <a href={task.listingUrl} target="_blank" rel="noopener noreferrer">
            <UrlText>{task.listingUrl}</UrlText>
          </a>
        )}
        {canEdit && !task.listingUrl && (
          <>
            <Input
              value={url}
              maxLength={500}
              status={tried && problem ? 'error' : undefined}
              placeholder="还没有链接，核实时要补上"
              onChange={(e) => setUrl(e.target.value)}
              aria-label="平台链接"
            />
            {tried && problem && (
              <div
                role="alert"
                style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
              >
                {problem}
              </div>
            )}
          </>
        )}
      </div>,
    ],
    ['平台状态', task.platformStatus || '—'],
    [
      '提交',
      <span key="by">
        <UserName value={task.submittedBy} /> ·{' '}
        {formatDateTime(task.submittedAt)}
      </span>,
    ],
    [
      '截图',
      shots.length ? (
        <button
          key="shots"
          type="button"
          className="zhul-link"
          onClick={() => preview.open(shots, shots[0].id)}
        >
          查看 {shots.length} 张
        </button>
      ) : (
        '没有'
      ),
    ],
  ];
  if (task.note) rows.push(['备注', task.note]);
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {slot &&
        canEdit &&
        createPortal(
          <>
            <Button
              icon={<Undo2 size="1em" />}
              onClick={() => setReturning(true)}
            >
              退回
            </Button>
            <Button
              type="primary"
              icon={<Check size="1em" />}
              loading={busy}
              onClick={verify}
            >
              核实通过
            </Button>
          </>,
          slot,
        )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <SheetCard title={task.storeExisting ? '店铺已有这个商品' : '提交结果'}>
          {rows.map(([k, v], i) => (
            <Line key={k} columns={COLS} last={i === rows.length - 1}>
              {label(k)}
              <div style={{ minWidth: 0, color: palette.ink }}>{v}</div>
            </Line>
          ))}
        </SheetCard>
        {task.storeExisting ? (
          <SheetCard title="核对">
            <div style={{ padding: '0 20px 12px', color: palette.sub }}>
              执行人在店铺里搜到了同型号的商品，没有重新发布。打开平台页面确认是同一个商品，再点「核实通过」。
            </div>
          </SheetCard>
        ) : (
          <SheetCard title="对照平台页面核对">
            {checks.map(([k, v], i) => (
              <Line key={k} columns={COLS} last={i === checks.length - 1}>
                <Checkbox
                  checked={checked.includes(k)}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setChecked((old) =>
                      e.target.checked
                        ? [...old, k]
                        : old.filter((x) => x !== k),
                    )
                  }
                >
                  {label(k)}
                </Checkbox>
                <span style={{ color: palette.ink, overflowWrap: 'anywhere' }}>
                  {v}
                </span>
              </Line>
            ))}
          </SheetCard>
        )}
      </div>
      <div>
        <Button
          icon={<FileText size="1em" />}
          onClick={() => setViewing((v) => !v)}
        >
          {viewing ? '收起发品单' : '查看审核时的发品单'}
        </Button>
      </div>
      {viewing && (
        <SheetBody
          sheet={sheet}
          platform={task.platform}
          step={step}
          onStep={setStep}
        />
      )}
      <ReasonModal
        open={returning}
        title="退回修改"
        okText="退回"
        hint="退回后仍由原执行人处理，会提示改原商品、不要重新发布。"
        onClose={() => setReturning(false)}
        onOk={async (reason) => {
          await sheetApi.giveBack(task.id, reason);
          message.success('已退回执行人');
          onChanged();
        }}
      />
      {preview.node}
    </div>
  );
};

export default VerifyPanel;
