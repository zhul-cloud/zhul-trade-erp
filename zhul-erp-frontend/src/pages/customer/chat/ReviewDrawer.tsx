import {
  App,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Input,
  Modal,
  Segmented,
  Select,
  Skeleton,
  Space,
  TimePicker,
} from 'antd';
import dayjs from 'dayjs';
import {
  ArrowDown,
  ArrowLeftRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CopyCheck,
  Pencil,
  Trash2,
  TriangleAlert,
  UserX,
  ZoomIn,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useConfirmDanger, useDirtyClose } from '@/components/ConfirmDanger';
import { ErrorState } from '@/components/EmptyState';
import FieldLabel from '@/components/FieldLabel';
import { Pill } from '@/components/Pill';
import { IconButton } from '@/components/Shell/IconButton';
import { customerApi } from '@/pages/customer/service';
import { useWide } from '@/pages/inquiry/shared/components';
import { useAppTheme } from '@/theme/AppTheme';
import { Bubble, DayLine } from './bubbles';
import { useFileUrl, useImageViewer } from './images';
import {
  type Draft,
  editsOf,
  emptyDraft,
  type GroupView,
  groupAnchor,
  issuesOf,
  issueText,
  lineAnchor,
  type RowView,
  viewRows,
} from './review';
import StateBlock from './StateBlock';
import {
  type ChatEdit,
  type ChatSaveResult,
  type ChatUpload,
  channelName,
  chatApi,
  dayText,
  FROM_CUSTOMER,
  FROM_UNKNOWN,
  FROM_US,
  METHOD_IMAGE,
  readBizError,
  TYPE_TEXT,
} from './service';

const WHO = [
  { value: FROM_CUSTOMER, label: '客户' },
  { value: FROM_US, label: '我们' },
];

/** 左侧原截图：跟着右边点到的消息翻页 */
const ShotPane: React.FC<{
  ids: number[];
  page: number;
  onPage: (p: number) => void;
}> = ({ ids, page, onPage }) => {
  const { palette } = useAppTheme();
  const { url, error, reload } = useFileUrl(ids[page - 1]);
  const viewer = useImageViewer();
  // 图片下载要一两秒，下完前用骨架占位；换页后地址变了要重新等
  const [loaded, setLoaded] = useState<string>();
  return (
    <section
      aria-label="原截图"
      style={{
        flex: '0 0 36%',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: '16px 24px',
        background: palette.inset,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <b style={{ flex: 1, color: palette.ink }}>原截图</b>
        <IconButton
          label="上一张"
          icon={<ChevronLeft size={16} />}
          size={28}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        />
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {page} / {ids.length}
        </span>
        <IconButton
          label="下一张"
          icon={<ChevronRight size={16} />}
          size={28}
          disabled={page >= ids.length}
          onClick={() => onPage(page + 1)}
        />
        <IconButton
          label="放大"
          icon={<ZoomIn size={16} />}
          size={28}
          onClick={() => viewer.view(ids, page - 1)}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {error ? (
          <ErrorState compact message={error} onRetry={reload} />
        ) : (
          <>
            {(!url || loaded !== url) && (
              <Skeleton active paragraph={{ rows: 8 }} />
            )}
            {url && (
              <img
                key={url}
                src={url}
                alt={`第 ${page} 张截图`}
                onLoad={() => setLoaded(url)}
                onError={() => setLoaded(url)}
                style={{
                  display: loaded === url ? 'block' : 'none',
                  width: '100%',
                  borderRadius: 8,
                }}
              />
            )}
          </>
        )}
      </div>
      {viewer.node}
    </section>
  );
};

const GROUP_HINT = (g: GroupView) =>
  g.reason === 'CROSS' && g.prevTime && g.time
    ? `时间从 ${g.prevTime} 变成 ${g.time}，可能跨天了`
    : g.reason === 'GAP'
      ? '和上一张截图接不上，中间可能隔了几天'
      : g.hint
        ? '截图顶部的日期不一定准，请核对'
        : '截图里没有日期';

/** 一组消息问一次日期 */
const DayQuestion: React.FC<{
  g: GroupView;
  error: boolean;
  shotDate?: string;
  onPick: (day: string) => void;
}> = ({ g, error, shotDate, onPick }) => {
  const { palette } = useAppTheme();
  const [other, setOther] = useState(false);
  const color = error ? palette.red : palette.orange;
  return (
    <div id={groupAnchor(g.id)}>
      <section
        aria-label={`下面 ${g.count} 条是哪天的`}
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          padding: '10px 14px',
          border: `1px solid ${color}`,
          borderRadius: 10,
        }}
      >
        <Calendar size={18} style={{ color, flex: 'none' }} />
        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
          <b style={{ color: palette.ink }}>下面 {g.count} 条是哪天的？</b>
          <div style={{ fontSize: 12, color: palette.sub }}>
            {GROUP_HINT(g)}
          </div>
        </div>
        <Space wrap>
          {g.options.map((d) => (
            <Button key={d} onClick={() => onPick(d)}>
              {dayText(d)}
            </Button>
          ))}
          {other ? (
            <DatePicker
              open
              autoFocus
              aria-label="选日期"
              disabledDate={(d) => d.isAfter(dayjs(shotDate), 'day')}
              onOpenChange={(v) => !v && setOther(false)}
              onChange={(d) => d && onPick(d.format('YYYY-MM-DD'))}
            />
          ) : (
            <Button type="text" onClick={() => setOther(true)}>
              其他
            </Button>
          )}
        </Space>
      </section>
      {error && (
        <div role="alert" style={{ marginTop: 6, color: palette.redInk }}>
          还有 {g.count} 条没有日期，选好才能保存
        </div>
      )}
    </div>
  );
};

/** 改一条：谁说的、日期、时间、内容 */
const LineEditor: React.FC<{
  row: RowView;
  shotDate?: string;
  onCancel: () => void;
  onDone: (v: Partial<ChatEdit>) => void;
}> = ({ row, shotDate, onCancel, onDone }) => {
  const { palette } = useAppTheme();
  const [direction, setDirection] = useState(row.direction);
  const [date, setDate] = useState(row.date);
  const [time, setTime] = useState(row.time);
  const [content, setContent] = useState(row.content ?? '');
  const empty = row.type === TYPE_TEXT && !content.trim();
  return (
    <div
      style={{
        display: 'grid',
        gap: 12,
        padding: 16,
        borderRadius: 10,
        border: `1px solid ${palette.hairline}`,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <FieldLabel>谁说的</FieldLabel>
          <Segmented
            aria-label="谁说的"
            value={direction || undefined}
            options={WHO}
            onChange={(v) => setDirection(v as number)}
          />
        </div>
        <div>
          <FieldLabel>日期</FieldLabel>
          <DatePicker
            aria-label="日期"
            value={date ? dayjs(date) : null}
            disabledDate={(d) => d.isAfter(dayjs(shotDate), 'day')}
            onChange={(d) => setDate(d?.format('YYYY-MM-DD'))}
          />
        </div>
        <div>
          <FieldLabel>时间</FieldLabel>
          <TimePicker
            aria-label="时间"
            format="HH:mm"
            needConfirm={false}
            value={time ? dayjs(time, 'HH:mm') : null}
            onChange={(t) => setTime(t?.format('HH:mm'))}
          />
        </div>
      </div>
      <div>
        <FieldLabel>内容</FieldLabel>
        <Input.TextArea
          aria-label="内容"
          autoFocus
          autoSize={{ minRows: 1, maxRows: 10 }}
          status={empty ? 'error' : undefined}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        {empty && (
          <div style={{ marginTop: 4, color: palette.redInk }}>
            请填写内容；不需要这一条可以删除
          </div>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button onClick={onCancel}>取消</Button>
        <Button
          icon={<Check size={14} />}
          onClick={() =>
            !empty &&
            onDone({
              direction,
              time,
              content,
              // 日期没单独填时仍跟着所在的一组
              ...(date !== row.date || row.group == null ? { date } : {}),
            })
          }
        >
          完成
        </Button>
      </div>
    </div>
  );
};

const LineRow: React.FC<{
  row: RowView;
  current: boolean;
  checked: boolean;
  edited: boolean;
  onFocus: () => void;
  onEdit: () => void;
  onDirection: (d: number) => void;
  onDelete: () => void;
  onChecked: () => void;
}> = ({
  row,
  current,
  checked,
  edited,
  onFocus,
  onEdit,
  onDirection,
  onDelete,
  onChecked,
}) => {
  const [hover, setHover] = useState(false);
  const unknown = row.direction === FROM_UNKNOWN;
  const unclear = row.unclear && !checked && !edited;
  const dup = row.maybeDuplicate && !checked;
  return (
    <div
      id={lineAnchor(row.seq)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
    >
      <Bubble
        direction={row.direction}
        type={row.type}
        content={row.content}
        quote={row.quote}
        time={row.time ?? '没有时间'}
        current={current}
        onClick={onFocus}
        tags={
          <>
            {unknown && <Pill tone="orange">谁说的？</Pill>}
            {unclear && <Pill tone="orange">看不清，请对照</Pill>}
            {row.truncated && !edited && <Pill tone="orange">不完整</Pill>}
            {dup && <Pill tone="orange">可能已上传过</Pill>}
          </>
        }
        actions={
          <span
            style={{
              display: 'inline-flex',
              opacity: hover || current ? 1 : 0,
            }}
          >
            {unclear && (
              <IconButton
                label="对照过，没问题"
                icon={<Check size={16} />}
                size={32}
                onClick={onChecked}
              />
            )}
            <IconButton
              label="改"
              icon={<Pencil size={16} />}
              size={32}
              onClick={onEdit}
            />
            {!unknown && (
              <IconButton
                label={
                  row.direction === FROM_US ? '改成客户说的' : '改成我们说的'
                }
                icon={<ArrowLeftRight size={16} />}
                size={32}
                onClick={() =>
                  onDirection(
                    row.direction === FROM_US ? FROM_CUSTOMER : FROM_US,
                  )
                }
              />
            )}
            <IconButton
              label="删除"
              icon={<Trash2 size={16} />}
              size={32}
              onClick={onDelete}
            />
          </span>
        }
      />
      {(unknown || dup) && (
        <Space style={{ marginTop: 8 }}>
          {unknown &&
            WHO.map((w) => (
              <Button key={w.value} onClick={() => onDirection(w.value)}>
                {w.label}
              </Button>
            ))}
          {!unknown && dup && (
            <>
              <Button onClick={onChecked}>保留</Button>
              <Button onClick={onDelete}>去掉</Button>
            </>
          )}
        </Space>
      )}
    </div>
  );
};

/** 换客户：聊天上传到了别的客户名下时改过来 */
const ChangeCustomerModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onPick: (customerId: number) => Promise<void>;
}> = ({ open, onClose, onPick }) => {
  const { message } = App.useApp();
  const [id, setId] = useState<number>();
  const [options, setOptions] = useState<{ value: number; label: string }[]>(
    [],
  );
  const [saving, setSaving] = useState(false);
  const reqRef = useRef(0);
  const search = (name: string) => {
    const req = ++reqRef.current;
    customerApi
      .page({ name: name || undefined, page: 1, pageSize: 20 })
      .then(
        (r) =>
          req === reqRef.current &&
          setOptions(r.records.map((c) => ({ value: c.id, label: c.name }))),
      )
      .catch((e) => message.error(readBizError(e).message));
  };
  useEffect(() => {
    if (!open) return;
    setId(undefined);
    search('');
  }, [open]);
  return (
    <Modal
      open={open}
      title="换客户"
      width={480}
      onCancel={onClose}
      okText="换成这位客户"
      okButtonProps={{ disabled: !id, loading: saving }}
      onOk={async () => {
        if (!id) return;
        setSaving(true);
        try {
          await onPick(id);
          onClose();
        } catch (e) {
          message.error(readBizError(e).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <Select
        showSearch={{ filterOption: false, onSearch: search }}
        aria-label="客户"
        placeholder="搜索客户名称"
        style={{ width: '100%' }}
        value={id}
        options={options}
        onChange={setId}
      />
    </Modal>
  );
};

/** 核对聊天（原型 H4–H6）：左边原截图，右边识别出的消息；保存后不能再改 */
const ReviewDrawer: React.FC<{
  upload?: ChatUpload;
  open: boolean;
  onClose: () => void;
  onChange: (u: ChatUpload) => void;
  onSaved: (r: ChatSaveResult) => void;
  onAbandoned: () => void;
  onViewChats: (customerId: number) => void;
}> = ({
  upload,
  open,
  onClose,
  onChange,
  onSaved,
  onAbandoned,
  onViewChats,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const confirm = useConfirmDanger();
  const wide = useWide();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<number>();
  const [current, setCurrent] = useState<number>();
  const [page, setPage] = useState(1);
  const [tried, setTried] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const id = upload?.id;
  // 换了一次上传才从头开始，换客户时保留已改的内容
  useEffect(() => {
    setDraft(emptyDraft());
    setEditing(undefined);
    setCurrent(undefined);
    setPage(1);
    setTried(false);
    setConfirmed(false);
  }, [id, open]);

  const review = upload?.review;
  const rows = useMemo(
    () => (review ? viewRows(review, draft, upload?.shotDate) : []),
    [review, draft, upload?.shotDate],
  );
  const issues = useMemo(() => issuesOf(rows, draft), [rows, draft]);
  const dirty =
    Object.keys(draft.edits).length > 0 ||
    Object.keys(draft.days).length > 0 ||
    draft.deleted.length > 0;
  const close = useDirtyClose({ open, onClose, dirty, what: '核对内容' });

  if (!upload || !review) return null;

  const withImages =
    upload.method === METHOD_IMAGE && upload.fileIds.length > 0;
  const patch = (seq: number, v: Partial<ChatEdit>) =>
    setDraft((d) => ({
      ...d,
      edits: { ...d.edits, [seq]: { ...d.edits[seq], ...v } },
    }));
  const remove = (seq: number) =>
    setDraft((d) => ({ ...d, deleted: [...d.deleted, seq] }));
  const check = (seq: number) =>
    setDraft((d) => ({ ...d, checked: [...d.checked, seq] }));
  const focus = (r: { seq: number; image?: number }) => {
    setCurrent(r.seq);
    if (r.image) setPage(r.image);
  };
  const goTo = (i: (typeof issues)[number]) => {
    focus(i);
    document
      .getElementById(i.anchor)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const next = () => {
    const from = rows.findIndex((r) => r.seq === current);
    const order = (seq: number) => rows.findIndex((r) => r.seq === seq);
    goTo(issues.find((i) => order(i.seq) > from) ?? issues[0]);
  };

  const mismatch = !review.contactMatched;
  const allUploaded = review.messages.length === 0 && review.skippedCount > 0;
  const abandon = async () => {
    await chatApi.abandon(upload.id);
    onAbandoned();
  };
  const leave = async (then?: () => void) => {
    try {
      await abandon();
      then?.();
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };
  const save = async () => {
    const blocking = issues.find((i) => i.kind === 'date' || i.kind === 'who');
    if (blocking) {
      setTried(true);
      goTo(blocking);
      return;
    }
    setSaving(true);
    try {
      onSaved(
        await chatApi.save(upload.id, {
          edits: editsOf(review, rows),
          deleted: draft.deleted,
          contactConfirmed: confirmed,
        }),
      );
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  let shown: string | undefined;
  const list = rows.map((r) => {
    const head = r.head;
    const waiting = head && !head.day;
    const line = r.date && (r.date !== shown || head) ? r.date : undefined;
    if (r.date) shown = r.date;
    return (
      <React.Fragment key={r.seq}>
        {head && waiting && (
          <DayQuestion
            g={head}
            error={tried}
            shotDate={upload.shotDate}
            onPick={(day) =>
              setDraft((d) => ({ ...d, days: { ...d.days, [head.id]: day } }))
            }
          />
        )}
        {line && (
          <DayLine
            date={line}
            extra={
              head && (
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() =>
                    setDraft((d) => {
                      const { [head.id]: _, ...days } = d.days;
                      return { ...d, days };
                    })
                  }
                >
                  重选
                </button>
              )
            }
          />
        )}
        {editing === r.seq ? (
          <LineEditor
            row={r}
            shotDate={upload.shotDate}
            onCancel={() => setEditing(undefined)}
            onDone={(v) => {
              patch(r.seq, v);
              setEditing(undefined);
            }}
          />
        ) : (
          <>
            <LineRow
              row={r}
              current={current === r.seq}
              checked={draft.checked.includes(r.seq)}
              edited={!!draft.edits[r.seq]}
              onFocus={() => focus(r)}
              onEdit={() => {
                focus(r);
                setEditing(r.seq);
              }}
              onDirection={(direction) => patch(r.seq, { direction })}
              onDelete={() => remove(r.seq)}
              onChecked={() => check(r.seq)}
            />
            {!r.date && r.group == null && (
              <div style={{ color: tried ? palette.redInk : palette.orange }}>
                这一条没有日期，
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => setEditing(r.seq)}
                >
                  填日期
                </button>
              </div>
            )}
          </>
        )}
      </React.Fragment>
    );
  });

  return (
    <Drawer
      open={open}
      onClose={close}
      mask={{ closable: false }}
      size={wide ? 1080 : '100%'}
      destroyOnHidden
      title={
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
          <span>核对聊天 · {upload.customerName}</span>
          <span style={{ fontSize: 13, fontWeight: 400, color: palette.sub }}>
            {[
              channelName(upload.channel),
              withImages
                ? `${upload.fileIds.length} 张截图`
                : upload.fileName || undefined,
              `${rows.length} 条`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      }
      styles={{
        body: { padding: 0, display: 'flex', flexDirection: 'column' },
      }}
      footer={
        allUploaded ? null : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ flex: 1, fontSize: 12, color: palette.sub }}>
              {mismatch && !confirmed
                ? '先确认是不是这位客户'
                : '保存后不能再改'}
            </span>
            <Button
              type="text"
              disabled={saving}
              onClick={() =>
                confirm({
                  title: '放弃这次上传？',
                  content: '识别出的内容不会保存，需要时可以重新上传。',
                  okText: '放弃',
                  cancelText: '继续核对',
                  onOk: () => leave(),
                })
              }
            >
              放弃这次上传
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={
                (mismatch && !confirmed) ||
                rows.length === 0 ||
                editing !== undefined
              }
              onClick={save}
            >
              保存，去记跟进
            </Button>
          </div>
        )
      }
    >
      {allUploaded ? (
        <StateBlock
          tone="green"
          icon={<CircleCheck size={22} />}
          title="这些聊天都已经上传过"
          description="没有新内容要保存"
          actions={
            <>
              <Button onClick={() => leave()}>关闭</Button>
              <Button
                type="primary"
                onClick={() => leave(() => onViewChats(upload.customerId))}
              >
                查看聊天记录
              </Button>
            </>
          }
        />
      ) : (
        <>
          {issues.length > 0 && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '8px 24px',
                background: palette.orangeSoft,
                color: palette.ink,
              }}
            >
              <TriangleAlert size={16} style={{ color: palette.orange }} />
              <b>{issues.length} 处要确认</b>
              <span style={{ flex: 1 }}>{issueText(issues)}</span>
              <Button type="text" icon={<ArrowDown size={14} />} onClick={next}>
                下一处
              </Button>
            </div>
          )}
          <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
            {withImages && (
              <ShotPane ids={upload.fileIds} page={page} onPage={setPage} />
            )}
            <section
              aria-label="识别出的消息"
              style={{
                flex: 1,
                minWidth: 0,
                overflow: 'auto',
                padding: '16px 24px',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  // 不写列宽时，单行省略的长引用会把整列撑宽
                  gridTemplateColumns: 'minmax(0, 1fr)',
                  gap: 12,
                  maxWidth: 760,
                  margin: '0 auto',
                }}
              >
                {mismatch && (
                  <Callout
                    tone="action"
                    role="status"
                    icon={<UserX size="1em" />}
                    extra={
                      <Button onClick={() => setChanging(true)}>换客户</Button>
                    }
                  >
                    <div style={{ color: palette.ink }}>
                      {withImages ? '截图' : '文件'}里是{' '}
                      {review.contactName || review.contactPhone}
                      ，这位客户的联系人里没有这个名字和电话
                    </div>
                    <Checkbox
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    >
                      已核对，就是这位客户
                    </Checkbox>
                  </Callout>
                )}
                {review.skippedCount > 0 && (
                  <Callout icon={<CopyCheck size="1em" />}>
                    {review.skippedCount} 条以前上传过，已跳过；这次新增{' '}
                    {rows.length} 条
                  </Callout>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    color: palette.sub,
                  }}
                >
                  <span>
                    {['客户', review.contactName].filter(Boolean).join(' · ')}
                  </span>
                  <span>
                    {['我们', review.mineName].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {rows.length === 0 ? (
                  <div style={{ color: palette.sub }}>
                    消息都删掉了，可以放弃这次上传
                  </div>
                ) : (
                  list
                )}
              </div>
            </section>
          </div>
        </>
      )}
      <ChangeCustomerModal
        open={changing}
        onClose={() => setChanging(false)}
        onPick={async (customerId) => {
          onChange(await chatApi.changeCustomer(upload.id, customerId));
          setConfirmed(false);
        }}
      />
    </Drawer>
  );
};

export default ReviewDrawer;
