import { history, Link, useAccess } from '@umijs/max';
import { Alert, App, Button, Image, Modal, Select, Skeleton } from 'antd';
import {
  Check,
  CircleCheck,
  Download,
  Play,
  Plus,
  Sparkles,
  Undo2,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Callout } from '@/components/Callout';
import { useDocPreview } from '@/components/DocFiles';
import { MoreActions } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { Pill } from '@/components/Pill';
import { ReasonButton } from '@/components/ReasonButton';
import { UserName } from '@/components/UserName';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { formatDateTime } from '@/utils/format';
import { useLatestRequest } from '@/utils/liveRequests';
import { usePermission } from '@/utils/permission';
import { ReferencePicker } from '../ListingPanel';
import {
  type ListingTask,
  listingApi,
  PERM_EDIT,
  PERM_EXECUTE,
} from '../service';
import {
  FieldTable,
  FieldValue,
  ImageCard,
  PackCard,
  PriceCard,
  SheetCard,
} from './cards';
import {
  FieldModal,
  PackModal,
  PriceModal,
  ReasonModal,
  ReviewModal,
} from './dialogs';
import { GalleryModal } from './GalleryModal';
import {
  type AddRow,
  addRowOf,
  type Confirms,
  FILLS,
  firstStep,
  galleryOf,
  isMissing,
  needConfirm,
  rowsOf,
  type SheetRow,
  stepCounts,
  validConfirms,
} from './logic';
import { StepLayout, StepNav } from './parts';
import {
  executeApi,
  readBizError,
  type Sheet,
  type SheetField,
  sheetApi,
} from './service';

/** 步骤右侧的数：缺项红，待确认橙 */
const Mark: React.FC<{ missing: number; confirm: number }> = ({
  missing,
  confirm,
}) =>
  missing > 0 ? (
    <Pill tone="red" title={`缺 ${missing} 项`}>
      {missing}
    </Pill>
  ) : confirm > 0 ? (
    <Pill tone="orange" title={`要确认 ${confirm} 项`}>
      {confirm}
    </Pill>
  ) : null;

/** 发品单的内容：步骤导航加当前步的字段；审核后只读，核实时也用它回看 */
export const SheetBody: React.FC<{
  sheet: Sheet;
  platform: string;
  step?: string;
  onStep: (step: string) => void;
  confirms?: Confirms;
  onConfirm?: (field: SheetField, on: boolean) => void;
  editable?: boolean;
  onChanged?: (sheet: Sheet) => void;
  mediaSource?: React.ReactNode;
  /** 取消了「使用品类默认包装」 */
  packRefused?: boolean;
  onPackRefuse?: (refused: boolean) => void;
}> = ({
  sheet,
  platform,
  step = sheet.steps[0]?.key,
  onStep,
  confirms = {},
  onConfirm = () => undefined,
  editable = false,
  onChanged = () => undefined,
  mediaSource,
  packRefused = false,
  onPackRefuse = () => undefined,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [editing, setEditing] = useState<SheetRow>();
  const [adding, setAdding] = useState<AddRow>();
  const [modal, setModal] = useState<
    'price' | 'reason' | 'pack' | 'category' | 'gallery'
  >();
  const [categoryId, setCategoryId] = useState<number>();
  const [busy, setBusy] = useState(false);
  const save = async (key: string, values: string[] | null, extra?: string) =>
    onChanged(await sheetApi.saveField(sheet.taskId, key, values, extra));
  const act = async (fn: () => Promise<Sheet>) => {
    setBusy(true);
    try {
      onChanged(await fn());
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const rows = rowsOf(sheet, step);
  const find = (key: string) =>
    sheet.fields.find((f) => f.key === key && f.step === step);
  const price = find('price');
  const pack = find('package');
  const images = find('images');
  const add = editable ? addRowOf(sheet, platform, step) : undefined;
  const title = sheet.steps.find((s) => s.key === step)?.title;
  const link = (text: string, label: string, onClick: () => void) =>
    editable && (
      <button
        type="button"
        className="zhul-link"
        aria-label={label}
        onClick={onClick}
      >
        {text}
      </button>
    );
  const custom = (row: SheetRow) => {
    const f = row.fields[0];
    if (f.key === 'category')
      return {
        action:
          sheet.categories.length > 1 &&
          link('改类目', '改平台类目', () => {
            setCategoryId(sheet.categoryId ?? undefined);
            setModal('category');
          }),
      };
    if (f.key === 'gallery') {
      const list = galleryOf(sheet);
      return {
        content: list.length > 0 && (
          <Image.PreviewGroup>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {list.map((m) => (
                <div key={m.key} style={{ width: 84 }}>
                  <Image
                    src={m.url}
                    alt={m.fileName ?? '图集图片'}
                    width={84}
                    height={84}
                    style={{
                      objectFit: 'contain',
                      borderRadius: 8,
                      background: palette.inset,
                    }}
                  />
                  <div style={{ fontSize: 12, color: palette.mute }}>
                    {m.album}
                  </div>
                </div>
              ))}
            </div>
          </Image.PreviewGroup>
        ),
        action: link('选图', '选产品图集', () => setModal('gallery')),
      };
    }
    const intros = sheet.intros ?? [];
    if (f.key === 'company' && editable && intros.length > 1)
      return {
        content: (
          <div style={{ display: 'grid', gap: 8 }}>
            <Select
              value={sheet.introId ?? undefined}
              loading={busy}
              onChange={(id) =>
                act(() =>
                  sheetApi.saveField(sheet.taskId, 'company.intro', [id]),
                )
              }
              options={intros.map((i) => ({ value: i.id, label: i.name }))}
              style={{ width: 220, maxWidth: '100%' }}
              aria-label="选用公司介绍"
            />
            <FieldValue field={f} />
          </div>
        ),
      };
    return undefined;
  };
  const table = (list: SheetRow[], head: boolean) => (
    <FieldTable
      rows={list}
      confirms={confirms}
      editable={editable}
      head={head}
      custom={custom}
      onEdit={setEditing}
      onConfirm={onConfirm}
    />
  );
  const fills = FILLS.map((x) => ({
    ...x,
    rows: rows.filter((r) => r.fields[0].fill === x.key),
  })).filter((x) => x.rows.length > 0);
  const plain = rows.filter((r) => !r.fields[0].fill);
  const common = { sheet, confirms, editable, onConfirm };
  return (
    <>
      <StepLayout
        nav={
          <StepNav
            active={step}
            onChange={onStep}
            items={sheet.steps.map((s) => ({
              ...s,
              mark: <Mark {...stepCounts(sheet, s.key, confirms)} />,
            }))}
          />
        }
      >
        {price && (
          <PriceCard
            {...common}
            field={price}
            onEdit={() => setModal('price')}
            onReason={() => setModal('reason')}
          />
        )}
        {pack && (
          <PackCard
            sheet={sheet}
            field={pack}
            editable={editable}
            refused={packRefused}
            onRefuse={onPackRefuse}
            onEdit={() => setModal('pack')}
          />
        )}
        {images && (
          <ImageCard
            {...common}
            field={images}
            busy={busy}
            source={mediaSource}
            onSave={(keys) =>
              act(() => sheetApi.saveImages(sheet.taskId, keys))
            }
          />
        )}
        {fills.map((x) => {
          const list = x.rows.map((r) => r.fields[0]);
          const waiting = list.filter((f) => needConfirm(f, confirms));
          const models = new Set(
            list.map((f) => f.source?.replace(/ 的资料$/, '')),
          );
          return (
            <SheetCard
              key={x.key}
              title={`${x.title} ${list.length} 项`}
              meta={
                x.key === 'similar'
                  ? `同品牌同品类：${[...models].join('、')}`
                  : '资料补齐后点「AI 填写」会换掉'
              }
              waiting={waiting.length > 0}
              extra={
                waiting.length === 0 ? (
                  <span style={{ fontSize: 13, color: palette.mute }}>
                    已确认
                  </span>
                ) : (
                  editable && (
                    <Button
                      size="small"
                      icon={<Check size="1em" />}
                      onClick={() => {
                        for (const f of waiting) onConfirm(f, true);
                      }}
                    >
                      {/* lint-ui-ignore confirm-prefix: 确认就是这里的动作，与逐项的「确认」一致 */}
                      确认这 {waiting.length} 项
                    </Button>
                  )
                )
              }
            >
              {table(x.rows, false)}
            </SheetCard>
          );
        })}
        {(plain.length > 0 || add) && (
          <SheetCard
            title={
              price
                ? '单位与库存'
                : pack
                  ? '物流'
                  : fills.length > 0
                    ? `其余${title}`
                    : title
            }
            extra={
              add && (
                <Button
                  size="small"
                  icon={<Plus size="1em" />}
                  onClick={() => setAdding(add)}
                >
                  {add.label}
                </Button>
              )
            }
          >
            {plain.length > 0 ? (
              table(plain, !price && !pack)
            ) : (
              <div style={{ padding: '0 20px 12px', color: palette.mute }}>
                营销内容里没有，需要时自己添加
              </div>
            )}
          </SheetCard>
        )}
      </StepLayout>
      {editable && (
        <>
          <FieldModal
            row={editing}
            add={adding}
            onClose={() => {
              setEditing(undefined);
              setAdding(undefined);
            }}
            onSave={save}
          />
          <PriceModal
            open={modal === 'price'}
            sheet={sheet}
            onClose={() => setModal(undefined)}
            onSave={save}
          />
          <ReasonModal
            open={modal === 'reason'}
            title="低于红线的原因"
            okText="保存"
            max={200}
            initial={sheet.price?.reason ?? ''}
            onClose={() => setModal(undefined)}
            onOk={(r) => save('price.reason', [r])}
          />
          <GalleryModal
            open={modal === 'gallery'}
            sheet={sheet}
            onClose={() => setModal(undefined)}
            onSave={async (items) =>
              onChanged(await sheetApi.saveGallery(sheet.taskId, items))
            }
          />
          <PackModal
            open={modal === 'pack'}
            title="改包装"
            value={sheet.pack}
            onReset={pack?.manual ? () => save('package', null) : undefined}
            onClose={() => setModal(undefined)}
            onSave={(p) =>
              save('package', [p.weightKg, p.lengthCm, p.widthCm, p.heightCm])
            }
          />
          <Modal
            open={modal === 'category'}
            width={520}
            title="改平台类目"
            okText="改类目"
            confirmLoading={busy}
            okButtonProps={{
              disabled: !categoryId || categoryId === sheet.categoryId,
            }}
            onCancel={() => setModal(undefined)}
            onOk={async () => {
              if (
                categoryId &&
                (await act(() =>
                  sheetApi.saveCategory(sheet.taskId, categoryId),
                ))
              )
                setModal(undefined);
            }}
          >
            <Select
              value={categoryId}
              onChange={setCategoryId}
              options={sheet.categories.map((c) => ({
                value: c.id,
                label: c.name,
              }))}
              showSearch={{ optionFilterProp: 'label' }}
              style={{ width: '100%' }}
              aria-label="平台类目"
            />
            <div style={{ marginTop: 8, fontSize: 13, color: palette.mute }}>
              只改这一个商品。平台属性会按新类目重新填写，已改过的属性不保留。
            </div>
          </Modal>
        </>
      )}
    </>
  );
};

/** 运营的发品单：补齐缺项、逐项确认、审核通过（原型 L2–L4） */
const SheetPanel: React.FC<{
  task: ListingTask;
  /** 页头右侧放操作按钮的位置 */
  slot: HTMLElement | null;
  onChanged: () => void;
}> = ({ task, slot, onChanged }) => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const { hasPerm } = usePermission();
  const access = useAccess() as Record<string, boolean>;
  const canEdit = hasPerm(PERM_EDIT);
  const canExecute = hasPerm(PERM_EXECUTE);
  const [sheet, setSheet] = useState<Sheet>();
  const [error, setError] = useState<string>();
  const [step, setStep] = useState<string>();
  const [confirms, setConfirms] = useState<Confirms>({});
  const [reviewing, setReviewing] = useState(false);
  const [packRefused, setPackRefused] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string>();
  const preview = useDocPreview();
  const latest = useLatestRequest();

  const load = useCallback(async () => {
    const current = latest();
    try {
      const s = await sheetApi.view(task.id);
      if (!current()) return;
      setError(undefined);
      setSheet(s);
      setStep((old) => old ?? firstStep(s));
    } catch (e) {
      if (current()) setError(readBizError(e).message);
    }
  }, [task.id, latest]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  // AI 填写在后台跑，每 4 秒看一次，填完自动刷新
  const running = sheet?.ai?.status === 1 || sheet?.ai?.status === 2;
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) {
      if (sheet?.ai?.status === 3) message.success('AI 已填写，请核对');
      onChanged();
    }
    wasRunning.current = running;
    if (!running) return undefined;
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [running, load, message, onChanged, sheet?.ai?.status]);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    } finally {
      setBusy(undefined);
    }
  };

  if (error) return <ErrorHint message={error} onRetry={load} />;
  if (!sheet) return <Skeleton active />;

  const approved = sheet.status === 3;
  const editable = canEdit && !approved;
  const missing = sheet.fields.filter(isMissing);
  const waiting = sheet.fields.filter((f) => needConfirm(f, confirms));
  const noStore = sheet.templateMissing.includes('店铺名称');
  const go = (f: SheetField) => (
    <button
      key={f.key}
      type="button"
      className="zhul-link"
      style={{ color: palette.ink, textDecoration: 'underline' }}
      onClick={() => setStep(f.step)}
    >
      {f.label}
    </button>
  );
  // 成组确认的按来源合成一项，其余逐项列出
  const names = (all: SheetField[]) => {
    const list = all.filter((f) => !f.fill);
    return (
      <span
        style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '4px 14px' }}
      >
        {FILLS.map((x) => {
          const group = all.filter((f) => f.fill === x.key);
          return (
            group.length > 0 &&
            go({
              ...group[0],
              key: x.key,
              label: `${x.short} ${group.length} 项`,
            })
          );
        })}
        {list.slice(0, 8).map(go)}
        {list.length > 8 && <span>等 {list.length} 项</span>}
      </span>
    );
  };

  const actions = (
    <>
      {editable && (
        <Button
          icon={<Sparkles size="1em" />}
          loading={running || busy === 'ai'}
          onClick={() =>
            act('ai', async () => {
              const r = await sheetApi.ai([task.id]);
              if (r.submitted === 0)
                message.info(r.skipped[0]?.message || '没有需要 AI 填写的内容');
              await load();
            })
          }
        >
          {running ? 'AI 填写中' : 'AI 填写'}
        </Button>
      )}
      {editable && (
        <ReasonButton
          type="primary"
          icon={<CircleCheck size="1em" />}
          disabledReason={
            missing.length > 0
              ? `还缺 ${missing.length} 项，补上才能审核`
              : noStore
                ? '店铺模板没有填店铺名称'
                : waiting.length > 0
                  ? `还有 ${waiting.length} 项要确认`
                  : sheet.estimate && packRefused
                    ? '没有勾选使用品类默认包装，请先改包装'
                    : undefined
          }
          onClick={() => setReviewing(true)}
        >
          审核通过
        </ReasonButton>
      )}
      {approved && canExecute && !sheet.claimedBy && (
        <Button
          type="primary"
          icon={<Play size="1em" />}
          loading={busy === 'claim'}
          onClick={() =>
            act('claim', async () => {
              await executeApi.claim(task.id);
              history.push(`/operations/listings/execute/${task.id}`);
            })
          }
        >
          我来发
        </Button>
      )}
      <MoreActions
        items={[
          sheet.media.length > 0 && {
            key: 'zip',
            label: '下载图片',
            icon: <Download size={16} />,
          },
          canEdit &&
            approved && {
              key: 'withdraw',
              label: '撤回审核',
              icon: <Undo2 size={16} />,
              danger: true,
            },
        ]}
        onClick={(key) => {
          if (key === 'zip')
            act('zip', () => sheetApi.zip(task.id, `${task.model}.zip`));
          else
            modal.confirm({
              title: '撤回审核？',
              content: sheet.claimedByName
                ? `${sheet.claimedByName} 正在发布，撤回后领取取消，改好要重新审核。`
                : '撤回后回到待审核，执行人暂时领不到。',
              okText: '撤回',
              onOk: () =>
                act('withdraw', async () => {
                  setSheet(await sheetApi.withdraw(task.id));
                  onChanged();
                }),
            });
        }}
      />
    </>
  );

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {slot && createPortal(actions, slot)}
      {sheet.problem && (
        <Alert
          type="error"
          showIcon
          title={`执行人报了问题：${sheet.problem.field}`}
          description={
            <>
              {sheet.problem.message}
              <div style={{ fontSize: 12, color: palette.mute }}>
                <UserName value={sheet.problem.by} />{' '}
                {formatDateTime(sheet.problem.at)}
                {sheet.attachments.length > 0 && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      className="zhul-link"
                      onClick={() =>
                        preview.open(sheet.attachments, sheet.attachments[0].id)
                      }
                    >
                      看截图（{sheet.attachments.length} 张）
                    </button>
                  </>
                )}
              </div>
            </>
          }
        />
      )}
      {sheet.backReason && !approved && (
        <Alert
          type="warning"
          showIcon
          title={`退回待审核：${sheet.backReason}`}
        />
      )}
      {sheet.ai?.status === 4 && !approved && (
        <Alert
          type="warning"
          showIcon
          title="AI 填写没有完成，可以重试，或自己填写"
          description={sheet.ai.errorMessage}
        />
      )}
      {!approved && sheet.templateMissing.length > 0 && (
        <Alert
          type="warning"
          showIcon
          title={`店铺模板没有设置：${sheet.templateMissing.join('、')}`}
          description={
            access.operationsListingSettings && (
              <Link
                to={`/operations/listing-settings?tab=template&platform=${task.platform}`}
              >
                去发品设置
              </Link>
            )
          }
        />
      )}
      {!approved && missing.length > 0 && (
        <Alert
          type="error"
          showIcon
          title={`还缺 ${missing.length} 项，补上才能审核`}
          description={
            <>
              {names(missing)}
              {waiting.length > 0 && (
                <div style={{ color: palette.sub }}>
                  另有 {waiting.length} 项要确认
                </div>
              )}
            </>
          }
        />
      )}
      {!approved && missing.length === 0 && waiting.length > 0 && (
        <Alert
          type="warning"
          showIcon
          title={`资料已齐，还有 ${waiting.length} 项要确认`}
          description={names(waiting)}
        />
      )}
      {approved && (
        <Callout onPage icon={<CircleCheck size="1em" />}>
          <UserName value={sheet.reviewedBy ?? undefined} />{' '}
          {formatDateTime(sheet.reviewedAt)} 审核通过。
          {sheet.claimedByName
            ? sheet.returnReason
              ? `已退回 ${sheet.claimedByName} 修改：${sheet.returnReason}`
              : `${sheet.claimedByName} 正在发布，做完 ${sheet.progressDone} / ${sheet.progressTotal} 步`
            : '等执行人领取'}
        </Callout>
      )}
      <SheetBody
        sheet={sheet}
        platform={task.platform}
        step={step}
        onStep={setStep}
        confirms={confirms}
        editable={editable}
        packRefused={packRefused}
        onPackRefuse={setPackRefused}
        onConfirm={(f, on) =>
          setConfirms((old) => {
            const next = { ...old };
            if (on && f.signature) next[f.key] = f.signature;
            else delete next[f.key];
            return next;
          })
        }
        onChanged={(s) => {
          setSheet(s);
          onChanged();
        }}
        mediaSource={
          <>
            {access.operationsMedia && (
              <Button
                size="small"
                onClick={() =>
                  window.open(
                    `/operations/media?keyword=${encodeURIComponent(task.model ?? '')}`,
                    '_blank',
                    'noopener',
                  )
                }
              >
                去素材库
              </Button>
            )}
            {!sheet.media.some((m) => !m.reference) && (
              <Button size="small" onClick={() => setPicking(true)}>
                {task.refModel ? '改选参考素材' : '用参考素材'}
              </Button>
            )}
          </>
        }
      />
      <ReferencePicker
        id={picking ? task.id : undefined}
        model={task.model ?? ''}
        onClose={() => setPicking(false)}
        onPick={async (r) => {
          if (await act('ref', () => listingApi.setReference(task.id, r))) {
            setPicking(false);
            onChanged();
            load();
          }
        }}
      />
      <ReviewModal
        open={reviewing}
        sheet={sheet}
        subtitle={`${task.model} · ${task.platformLabel}`}
        busy={busy === 'review'}
        onClose={() => setReviewing(false)}
        onOk={async () => {
          const ok = await act('review', async () => {
            setSheet(
              await sheetApi.review(
                task.id,
                validConfirms(sheet.fields, confirms),
              ),
            );
          });
          setReviewing(false);
          if (ok) {
            message.success('已审核，执行人可以领取');
            onChanged();
          } else load();
        }}
      />
      {preview.node}
    </div>
  );
};

export default SheetPanel;
