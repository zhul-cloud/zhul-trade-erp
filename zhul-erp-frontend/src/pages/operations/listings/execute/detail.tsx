import { history, useParams } from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Image,
  Input,
  Modal,
  Select,
  Skeleton,
} from 'antd';
import {
  Check,
  CircleCheck,
  Copy,
  Download,
  Flag,
  PackageSearch,
  Play,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { CellAlert } from '@/components/CellAlert';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { useFieldErrors } from '@/components/FieldErrors';
import FieldLabel from '@/components/FieldLabel';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate, usePageTitle } from '@/components/PageTabs/hooks';
import { Pill } from '@/components/Pill';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { useBusy } from '@/utils/useBusy';
import { copyText } from '../ListingPanel';
import { Line, SheetCard } from '../sheet/cards';
import { SubmitModal } from '../sheet/dialogs';
import { DoneMark, PictureUpload, StepLayout, StepNav } from '../sheet/parts';
import {
  type ExecuteField,
  type ExecuteTask,
  executeApi,
  readBizError,
} from '../sheet/service';
import { dayText } from './index';

const COLS = '170px minmax(0, 1fr) 96px';
const SUBMIT = 'submit';
const LIST = '/operations/listings';

const HOW: Record<ExecuteField['action'], (n: number) => string> = {
  copy: () => '粘贴',
  pick: () => '点选',
  check: (n) => `勾选 ${n} 项`,
  upload: () => '上传',
  verify: () => '先核对',
};

/** 填完这一项后，在平台上接着做的步骤（原型 L20、L21） */
const Guide: React.FC<{ title: string; steps: string[] }> = ({
  title,
  steps,
}) => {
  const { palette } = useAppTheme();
  return (
    <div
      style={{
        marginTop: 12,
        padding: '12px 16px',
        border: `1px solid ${palette.hairline}`,
        borderRadius: 8,
        background: palette.head,
        color: palette.ink,
      }}
    >
      <div style={{ fontWeight: 600 }}>{title}</div>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {steps.map((text, i) => (
          <li key={text} style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <span
              aria-hidden
              className="num"
              style={{
                flex: 'none',
                width: 22,
                height: 22,
                borderRadius: 11,
                background: palette.neutralSoft,
                color: palette.sub,
                fontSize: 12,
                lineHeight: '22px',
                textAlign: 'center',
              }}
            >
              {i + 1}
            </span>
            <span style={{ minWidth: 0 }}>{text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

/** 一项：左边写怎么填，中间是内容，粘贴类右边有复制 */
const Field: React.FC<{
  field: ExecuteField;
  copied: boolean;
  onCopy: () => void;
}> = ({ field: f, copied, onCopy }) => {
  const { palette } = useAppTheme();
  const blank = f.values.length === 0;
  const side = f.guide ? 'start' : undefined;
  const chips = !blank && (f.action === 'pick' || f.action === 'check');
  return (
    <>
      <div style={{ alignSelf: side }}>
        <div style={{ fontWeight: 600, color: palette.ink }}>
          {f.required && <span style={{ color: palette.red }}>* </span>}
          {f.label}
        </div>
        <div style={{ fontSize: 13, color: palette.mute }}>
          {blank
            ? f.guide
              ? '按步骤做'
              : '不填'
            : HOW[f.action](f.values.length)}
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        {blank ? (
          <span style={{ fontSize: 16, color: palette.mute }}>
            {f.guide ? '没有要粘贴的文字，直接做下面几步' : '留空，不要填写'}
          </span>
        ) : chips ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {f.values.map((v) => (
              <span
                key={v}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '4px 12px',
                  borderRadius: 6,
                  background: palette.greenSoft,
                  color: palette.ink,
                  fontSize: 16,
                  fontWeight: 600,
                  overflowWrap: 'anywhere',
                }}
              >
                <Check size={14} color={palette.greenInk} aria-hidden />
                {v}
              </span>
            ))}
          </div>
        ) : (
          <div
            style={{
              fontSize: 16,
              color: palette.ink,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              maxHeight: 280,
              overflowY: 'auto',
            }}
          >
            {f.values.join('\n')}
          </div>
        )}
        {!blank && f.hint && (
          <div style={{ marginTop: 4 }}>
            <CellAlert>{f.hint}</CellAlert>
          </div>
        )}
        {f.guide && <Guide {...f.guide} />}
      </div>
      <div style={{ textAlign: 'end', alignSelf: side }}>
        {f.action === 'copy' && !blank && (
          <Button
            type={copied ? 'text' : 'default'}
            icon={copied ? <Check size="1em" /> : <Copy size="1em" />}
            aria-label={`复制 ${f.label}`}
            onClick={onCopy}
            style={copied ? { color: palette.greenInk } : undefined}
          >
            {copied ? '已复制' : '复制'}
          </Button>
        )}
      </div>
    </>
  );
};

const ProblemModal: React.FC<{
  open: boolean;
  task: ExecuteTask;
  step?: string;
  onClose: () => void;
  onDone: () => void;
}> = ({ open, task, step, onClose, onDone }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [field, setField] = useState<string>();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setField(undefined);
    setText('');
    setFiles([]);
  }, [open]);
  const errs = useFieldErrors(
    {
      field: !field && '请选择哪一项',
      text: !text.trim() && '请说明什么情况',
    },
    open,
  );
  const close = useDirtyClose({
    open,
    onClose,
    dirty: !!field || !!text || files.length > 0,
    what: '问题',
  });
  // 当前这一步的字段排在最前面
  const steps = [...task.steps].sort(
    (a, b) => Number(b.key === step) - Number(a.key === step),
  );
  return (
    <Modal
      open={open}
      width={520}
      mask={{ closable: false }}
      title="报问题"
      okText="提交问题"
      confirmLoading={busy}
      onCancel={close}
      onOk={async () => {
        if (!errs.validate() || !field) return;
        await run(async () => {
          try {
            await executeApi.problem(task.id, {
              field,
              message: text.trim(),
              attachmentIds: files.map((f) => f.id),
            });
            onDone();
          } catch (e) {
            message.error(readBizError(e).message);
          }
        })();
      }}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div>
          <FieldLabel required>哪一项</FieldLabel>
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            value={field}
            status={errs.status('field')}
            onChange={setField}
            placeholder="选择出问题的内容"
            options={[
              ...steps
                .filter((s) => s.fields.length > 0)
                .map((s) => ({
                  label: s.title,
                  options: s.fields.map((f) => ({
                    value: f.label,
                    label: f.label,
                  })),
                })),
              { value: '其他', label: '其他' },
            ]}
            style={{ width: '100%' }}
            aria-label="哪一项"
          />
          {errs.error('field')}
        </div>
        <div>
          <FieldLabel required>什么情况</FieldLabel>
          <Input.TextArea
            autoSize={{ minRows: 3, maxRows: 6 }}
            maxLength={500}
            value={text}
            status={errs.status('text')}
            onChange={(e) => setText(e.target.value)}
            placeholder="如：页面选项里没有这个值"
            aria-label="什么情况"
          />
          {errs.error('text')}
        </div>
        <div>
          <FieldLabel>截图（选填）</FieldLabel>
          <PictureUpload
            ownerType="LISTING"
            value={files}
            max={10}
            onChange={setFiles}
          />
        </div>
        <div style={{ fontSize: 13, color: palette.mute }}>
          提交后任务退回运营处理，改好重新审核后再领取。
        </div>
      </div>
    </Modal>
  );
};

/** 照单发品：按平台页面顺序一步一步复制、点选，发布后提交编号或链接（原型 L6–L8） */
const ExecuteDetail: React.FC = () => {
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const id = Number(useParams<{ taskId: string }>().taskId);
  const [task, setTask] = useState<ExecuteTask>();
  const [error, setError] = useState<string>();
  const [step, setStep] = useState<string>();
  const [copied, setCopied] = useState<string[]>([]);
  const [dialog, setDialog] = useState<'submit' | 'existing' | 'problem'>();
  const [busy, setBusy] = useState<string>();
  usePageTitle(
    task ? `照单发品 ${task.model}` : undefined,
    task ? `发品 ${task.model}` : undefined,
  );
  const load = useCallback(async () => {
    try {
      const t = await executeApi.detail(id);
      setError(undefined);
      setTask(t);
      setStep(
        (old) =>
          old ??
          t.steps.find((s) => !t.done.includes(s.key))?.key ??
          t.steps[t.steps.length - 1]?.key,
      );
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  useOnReactivate(load);

  if (error) return <ErrorHint page message={error} onRetry={load} />;
  if (!task) return <Skeleton active />;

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
  const at = Math.max(
    0,
    task.steps.findIndex((s) => s.key === step),
  );
  const current = task.steps[at];
  const last = at === task.steps.length - 1;
  const left = task.steps.filter((s) => !task.done.includes(s.key));
  const copy = async (key: string, text: string) => {
    // 只复制要填的值，不带字段名
    if (await copyText(text)) setCopied((old) => [...old, key]);
    else message.error('复制失败，请选中文字手动复制');
  };
  const openSubmit = () => {
    const undone = left.filter((s) => s.key !== current.key);
    if (undone.length > 0) {
      message.warning(`还没做完：${undone.map((s) => s.title).join('、')}`);
      setStep(undone[0].key);
      return;
    }
    setDialog('submit');
  };
  const next = () =>
    act('next', async () => {
      const done = await executeApi.progress(id, current.key, true);
      setTask({ ...task, done });
      if (last) setDialog('submit');
      else {
        setStep(task.steps[at + 1].key);
        window.scrollTo({ top: 0 });
      }
    });
  const finish = (text: string) => {
    setDialog(undefined);
    message.success(text);
    history.push(LIST);
  };
  // 主图一组，图集按类型分组
  const pictures = (key: string): [string, ExecuteTask['images']][] => {
    const list = task.images.filter((m) => !m.video);
    if (key === 'images') return [['', list.filter((m) => !m.album)]];
    const gallery = list.filter((m) => m.album);
    return [...new Set(gallery.map((m) => m.album ?? ''))].map((a) => [
      a,
      gallery.filter((m) => m.album === a),
    ]);
  };

  return (
    <div>
      <PageHeader
        title={task.model}
        tags={
          <Pill tone="gray">
            {[task.platformLabel, task.storeName].filter(Boolean).join(' · ')}
          </Pill>
        }
        sub={[
          task.brand,
          task.productName,
          task.mine && `${dayText(task.claimDeadline)} 前提交`,
          task.submittedAt && `${dayText(task.submittedAt)} 提交`,
        ]
          .filter(Boolean)
          .join(' · ')}
        extra={
          <>
            {task.mine && (
              <Button
                onClick={() =>
                  modal.confirm({
                    title: '放弃任务？',
                    content: '放弃后别人可以领取，已勾选的步骤不保留。',
                    okText: '放弃',
                    onOk: () =>
                      act('abandon', async () => {
                        await executeApi.abandon(id);
                        history.push(LIST);
                      }),
                  })
                }
              >
                放弃任务
              </Button>
            )}
            {task.images.length > 0 && (
              <Button
                icon={<Download size="1em" />}
                loading={busy === 'zip'}
                onClick={() =>
                  act('zip', () => executeApi.zip(id, `${task.model}.zip`))
                }
              >
                下载图片
              </Button>
            )}
            {!task.mine && task.status === 1 && (
              <Button
                type="primary"
                icon={<Play size="1em" />}
                loading={busy === 'claim'}
                onClick={() =>
                  act('claim', async () => setTask(await executeApi.claim(id)))
                }
              >
                领取
              </Button>
            )}
          </>
        }
      />
      {task.returnReason && task.status === 1 && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={`被退回：${task.returnReason}`}
          description={
            <>
              修改原商品，不要重新发布。
              {task.listingUrl && (
                <a
                  href={task.listingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  打开原商品
                </a>
              )}
              {!task.listingUrl &&
                task.platformItemId &&
                `原商品编号 ${task.platformItemId}`}
            </>
          }
        />
      )}
      <StepLayout
        nav={
          <StepNav
            active={current.key}
            onChange={(key) =>
              key === SUBMIT ? task.mine && openSubmit() : setStep(key)
            }
            items={[
              ...task.steps.map((s) => ({
                key: s.key,
                title: s.title,
                mark: task.done.includes(s.key) ? <DoneMark /> : undefined,
              })),
              {
                key: SUBMIT,
                title: '提交链接',
                mark: task.status !== 1 ? <DoneMark /> : undefined,
              },
            ]}
          />
        }
      >
        <SheetCard
          title={`${at + 1} ${current.title}`}
          meta={
            current.fields.length > 0 &&
            (task.platform === 'alibaba'
              ? '按店小宝页面从上到下填'
              : '按中国制造网页面从上到下填')
          }
        >
          {current.key === 'check' && (
            <div style={{ padding: '4px 20px 16px' }}>
              <div style={{ color: palette.sub, marginBottom: 12 }}>
                先在店铺的商品管理里搜这个型号，没有同款再发布。
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{ fontSize: 20, fontWeight: 600, color: palette.ink }}
                >
                  {task.model}
                </span>
                <Button
                  icon={
                    copied.includes('check') ? (
                      <Check size="1em" />
                    ) : (
                      <Copy size="1em" />
                    )
                  }
                  onClick={() => copy('check', task.model)}
                >
                  {copied.includes('check') ? '已复制' : '复制型号'}
                </Button>
              </div>
            </div>
          )}
          {current.key === 'publish' && (
            <ul
              style={{
                margin: 0,
                padding: '0 20px 16px 36px',
                listStyle: 'disc',
                color: palette.ink,
                lineHeight: 2,
              }}
            >
              <li>页面上没有红色报错，必填项都填了</li>
              <li>标题里的型号是 {task.model}</li>
              <li>图片顺序对，第一张是首图</li>
              <li>价格、数量和每一档都对</li>
              <li>发布后复制商品编号或链接，回来提交</li>
            </ul>
          )}
          {current.fields.map((f, i) => (
            <Line
              key={f.key}
              columns={COLS}
              last={i === current.fields.length - 1}
            >
              {f.key === 'images' || f.key === 'gallery' ? (
                <>
                  <div>
                    <div style={{ fontWeight: 600, color: palette.ink }}>
                      {f.required && (
                        <span style={{ color: palette.red }}>* </span>
                      )}
                      {f.label}
                    </div>
                    <div style={{ fontSize: 13, color: palette.mute }}>
                      {f.hint ?? '上传'}
                    </div>
                  </div>
                  <Image.PreviewGroup>
                    <div style={{ display: 'grid', gap: 12 }}>
                      {pictures(f.key).map(([album, list]) => (
                        <div key={album}>
                          {album && (
                            <div
                              style={{
                                marginBottom: 6,
                                fontWeight: 600,
                                color: palette.ink,
                              }}
                            >
                              {album}
                            </div>
                          )}
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 10,
                            }}
                          >
                            {list.map((m) => (
                              <div key={m.name} style={{ width: 88 }}>
                                <Image
                                  src={m.url}
                                  alt={m.name}
                                  width={88}
                                  height={88}
                                  style={{
                                    objectFit: 'contain',
                                    borderRadius: 6,
                                    background: palette.inset,
                                  }}
                                />
                                <div
                                  style={{ fontSize: 12, color: palette.mute }}
                                >
                                  {m.name}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Image.PreviewGroup>
                  <span />
                </>
              ) : (
                <Field
                  field={f}
                  copied={copied.includes(f.key)}
                  onCopy={() => copy(f.key, f.values.join('\n'))}
                />
              )}
            </Line>
          ))}
          {task.mine && (
            <div
              style={{
                display: 'flex',
                gap: 12,
                padding: '12px 20px 8px',
                borderTop: `1px solid ${palette.hairline}`,
              }}
            >
              <Button
                icon={<Flag size="1em" />}
                onClick={() => setDialog('problem')}
              >
                报问题
              </Button>
              {current.key === 'check' && (
                <Button
                  icon={<PackageSearch size="1em" />}
                  onClick={() => setDialog('existing')}
                >
                  店铺已有这个商品
                </Button>
              )}
              <span style={{ flex: 1 }} />
              {at > 0 && (
                <Button onClick={() => setStep(task.steps[at - 1].key)}>
                  上一步
                </Button>
              )}
              <Button
                type="primary"
                icon={last ? <CircleCheck size="1em" /> : undefined}
                loading={busy === 'next'}
                onClick={
                  last && left.some((s) => s.key !== current.key)
                    ? openSubmit
                    : next
                }
              >
                {last
                  ? '已发布，提交链接'
                  : current.key === 'check'
                    ? '没有同款，下一步'
                    : '填好了，下一步'}
              </Button>
            </div>
          )}
        </SheetCard>
      </StepLayout>
      <SubmitModal
        open={dialog === 'submit' || dialog === 'existing'}
        existing={dialog === 'existing'}
        subtitle={`${task.model} · ${task.platformLabel}`}
        initial={
          task.listingUrl || task.platformItemId
            ? {
                listingUrl: task.listingUrl,
                platformItemId: task.platformItemId,
                note: task.note,
                ...(task.platformStatus && {
                  platformStatus: task.platformStatus,
                }),
              }
            : undefined
        }
        onClose={() => setDialog(undefined)}
        onSubmit={async (body) => {
          await (dialog === 'existing'
            ? executeApi.existing(id, body)
            : executeApi.submit(id, body));
          finish('已提交，等运营核实');
        }}
      />
      <ProblemModal
        open={dialog === 'problem'}
        task={task}
        step={current.key}
        onClose={() => setDialog(undefined)}
        onDone={() => finish('已退回运营处理')}
      />
    </div>
  );
};

export default ExecuteDetail;
