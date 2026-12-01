import { App, Button, Checkbox, Input, Modal, Tooltip } from 'antd';
import dayjs from 'dayjs';
import {
  CircleX,
  FileText,
  Info,
  LoaderCircle,
  Pencil,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pill } from '@/components/Pill';
import { useUserName } from '@/components/UserName';
import { useAppTheme } from '@/theme/AppTheme';
import {
  type ContentLang,
  contentApi,
  readBizError,
  SPEC_SUMMARY_AI_MAX,
  SPEC_SUMMARY_MAX,
  type SpecSummaryAi,
} from '../service';

/**
 * 独立站一句话规格（openspec spec-summary-ai）：商品运营详情的显示、编辑、AI 补写，
 * 以及发布预览批量补写共用的任务轮询与确认弹窗。
 */

const LANG_NAMES: Record<ContentLang, string> = {
  en: 'English',
  ru: 'Русский',
};
const POLL_MS = 3000;
const MONO = "'Roboto Mono', ui-monospace, monospace";

/** 与后端 SpecSummaryService.check 一致：返回不通过的原因 */
export function specSummaryError(text: string): string | undefined {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t) return undefined;
  if (t.length > SPEC_SUMMARY_MAX)
    return `一句话规格不能超过 ${SPEC_SUMMARY_MAX} 个字符（现在 ${t.length} 个）`;
  if (/\p{Script=Han}/u.test(t)) return '一句话规格不能含中文';
  return undefined;
}

const storageKey = (key: string) => `zhul:spec-summary-ai:${key}`;

function readTask(key: string): number | undefined {
  try {
    const v = Number(localStorage.getItem(storageKey(key)));
    return Number.isFinite(v) && v > 0 ? v : undefined;
  } catch {
    return undefined;
  }
}

function writeTask(key: string, taskId?: number) {
  try {
    if (taskId) localStorage.setItem(storageKey(key), String(taskId));
    else localStorage.removeItem(storageKey(key));
  } catch {
    // 浏览器禁用存储时只是离开页面后不能接着看结果
  }
}

/**
 * AI 补写任务：提交后轮询，任务编号按 key 记在本机，离开页面回来后接着看。
 * running 为排队或处理中；result 为已完成的结果；失败时提示原因并清掉。
 */
export function useSpecSummaryTask(key: string) {
  const { message } = App.useApp();
  const [taskId, setTaskId] = useState<number | undefined>(() => readTask(key));
  const [task, setTask] = useState<SpecSummaryAi>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    setTaskId(readTask(key));
    setTask(undefined);
  }, [key]);

  const clear = useCallback(() => {
    writeTask(key);
    setTaskId(undefined);
    setTask(undefined);
  }, [key]);

  useEffect(() => {
    if (!taskId) return undefined;
    let stopped = false;
    const poll = async () => {
      try {
        const t = await contentApi.specSummaryAiResult(taskId);
        if (stopped) return;
        setTask(t);
        if (t.status === 4) {
          message.error(`AI 补写失败：${t.errorMessage || '请稍后重试'}`);
          clear();
        } else if (t.status !== 3) {
          timer.current = setTimeout(poll, POLL_MS);
        }
      } catch {
        // 任务不存在（被清理、换了账号）时放弃
        if (!stopped) clear();
      }
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer.current);
    };
  }, [taskId, clear, message]);

  const start = useCallback(
    async (productIds: number[]) => {
      const t = await contentApi.specSummaryAi(productIds);
      writeTask(key, t.taskId);
      setTask(undefined);
      setTaskId(t.taskId);
    },
    [key],
  );

  return {
    running: !!taskId && (!task || task.status === 1 || task.status === 2),
    result: task?.status === 3 ? task : undefined,
    start,
    clear,
  };
}

type Draft = Record<number, { en: string; ru: string }>;

/** 结果确认：1 个商品按语言上下排；多个商品每行一个，可勾选、逐句修改 */
export const SpecSummaryReviewModal: React.FC<{
  task?: SpecSummaryAi;
  open: boolean;
  /** 关掉但保留结果，可以再打开 */
  onClose: () => void;
  /** 放弃：不写入，清掉结果 */
  onDiscard: () => void;
  /** 全部写入后（有被拒的行时弹窗保持打开） */
  onWritten: () => void;
}> = ({ task, open, onClose, onDiscard, onWritten }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [draft, setDraft] = useState<Draft>({});
  const [checked, setChecked] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [rejected, setRejected] = useState<string>();

  useEffect(() => {
    if (!task) return;
    const d: Draft = {};
    for (const it of task.items) d[it.productId] = { en: it.en, ru: it.ru };
    setDraft(d);
    setChecked(task.items.filter((it) => it.en).map((it) => it.productId));
    setErrors({});
    setRejected(undefined);
  }, [task]);

  if (!task) return null;
  const single = task.items.length === 1;
  const rowError = (id: number) => {
    const d = draft[id];
    if (!d) return undefined;
    return specSummaryError(d.en) ?? specSummaryError(d.ru);
  };
  const selected = single
    ? task.items.map((it) => it.productId)
    : checked.filter((id) => task.items.some((it) => it.productId === id));
  const writable = selected.filter(
    (id) => (draft[id]?.en.trim() || draft[id]?.ru.trim()) && !rowError(id),
  );

  const set = (id: number, lang: ContentLang, v: string) => {
    setDraft((d) => ({ ...d, [id]: { ...d[id], [lang]: v } }));
    setErrors((e) => {
      const { [id]: _, ...rest } = e;
      return rest;
    });
  };

  const submit = async () => {
    setSaving(true);
    try {
      const r = await contentApi.specSummaryAiConfirm(
        task.taskId,
        writable.map((id) => ({
          productId: id,
          en: draft[id].en,
          ru: draft[id].ru,
        })),
      );
      const bad: Record<number, string> = {};
      for (const row of r.rows)
        if (!row.ok) bad[row.productId] = row.message ?? '没有写入';
      if (Object.keys(bad).length) {
        setErrors(bad);
        setChecked(Object.keys(bad).map(Number));
        setRejected(
          `写入 ${r.written} 个，${Object.keys(bad).length} 个被拒（见标红的行），改好后可以再写入`,
        );
        if (r.written) onWritten();
      } else {
        message.success(`已写入 ${r.written} 个商品的一句话规格`);
        onDiscard();
        onWritten();
      }
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const area = (id: number, lang: ContentLang, placeholder: string) => {
    const v = draft[id]?.[lang] ?? '';
    const err = specSummaryError(v);
    return (
      <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
        <Input.TextArea
          value={v}
          placeholder={placeholder}
          autoSize={{ minRows: 2, maxRows: 6 }}
          status={err ? 'error' : undefined}
          onChange={(e) => set(id, lang, e.target.value)}
          aria-label={`${LANG_NAMES[lang]}一句话规格`}
        />
        <CountLine text={v} error={err} />
      </div>
    );
  };

  const basis = (b: string, ok: boolean) =>
    ok ? (
      <span style={{ fontSize: 12, color: palette.sub, lineHeight: 1.5 }}>
        {b || '—'}
      </span>
    ) : (
      <span
        style={{
          display: 'inline-flex',
          gap: 4,
          alignItems: 'center',
          alignSelf: 'start',
          fontSize: 12,
          padding: '2px 8px',
          borderRadius: 4,
          color: palette.orange,
          background: palette.orangeSoft,
        }}
      >
        <TriangleAlert size="1em" /> AI 没写出可用的句子
      </span>
    );

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={single ? 760 : 1200}
      destroyOnHidden
      title={
        <div>
          {single ? '确认 AI 写的一句话规格' : 'AI 补写一句话规格'}
          <div style={{ fontSize: 13, fontWeight: 400, color: palette.sub }}>
            {single
              ? `${task.items[0].brand} ${task.items[0].model} · 确认后才写入，可以先修改`
              : `${task.items.length} 个商品 · 逐句看过再写入，可以直接修改`}
          </div>
        </div>
      }
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: rejected ? palette.red : palette.sub,
              textAlign: 'left',
            }}
          >
            {rejected ? <CircleX size="1em" /> : <Info size="1em" />}
            {rejected ??
              (task.expired
                ? `结果已超过 24 小时，请重新补写`
                : single
                  ? '只写一句话规格，不改其他营销内容，也不会发布'
                  : `已选 ${selected.length} 个 · 写入后发布预览自动重新检查`)}
          </span>
          <Button onClick={onDiscard}>放弃</Button>
          <Button
            type="primary"
            disabled={task.expired || !writable.length}
            loading={saving}
            onClick={submit}
          >
            {rejected
              ? `再写入 ${writable.length} 个`
              : single
                ? '确认写入'
                : `确认写入 ${writable.length} 个`}
          </Button>
        </div>
      }
    >
      {single ? (
        <SingleBody
          item={task.items[0]}
          area={area}
          error={errors[task.items[0].productId]}
        />
      ) : (
        <div style={{ display: 'grid', gap: 0 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '24px 190px 1fr 1fr 150px',
              gap: 12,
              padding: '8px 12px',
              borderRadius: 6,
              background: palette.head,
              fontSize: 12,
              fontWeight: 600,
              color: palette.sub,
            }}
          >
            <Checkbox
              checked={selected.length === task.items.length}
              indeterminate={
                selected.length > 0 && selected.length < task.items.length
              }
              onChange={(e) =>
                setChecked(
                  e.target.checked ? task.items.map((it) => it.productId) : [],
                )
              }
              aria-label="全选"
            />
            <span>商品</span>
            <span>English</span>
            <span>Русский</span>
            <span>依据</span>
          </div>
          <div style={{ maxHeight: 560, overflow: 'auto' }}>
            {task.items.map((it) => (
              <div
                key={it.productId}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '24px 190px 1fr 1fr 150px',
                  gap: 12,
                  padding: '14px 12px',
                  borderBottom: `1px solid ${palette.hairline}`,
                  alignItems: 'start',
                }}
              >
                <Checkbox
                  checked={checked.includes(it.productId)}
                  onChange={(e) =>
                    setChecked((c) =>
                      e.target.checked
                        ? [...c, it.productId]
                        : c.filter((id) => id !== it.productId),
                    )
                  }
                  aria-label={`选择 ${it.model}`}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: palette.sub }}>
                    {it.brand}
                  </div>
                  <div
                    title={it.model}
                    style={{
                      fontFamily: MONO,
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {it.model}
                  </div>
                  <div
                    title={it.currentEn}
                    style={{
                      fontSize: 12,
                      color: palette.faint,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    原句：{it.currentEn || '未填写'}
                  </div>
                  {errors[it.productId] && (
                    <ErrorLine text={errors[it.productId]} />
                  )}
                </div>
                {area(
                  it.productId,
                  'en',
                  it.en ? '' : '手工填写英文，或取消勾选',
                )}
                {area(
                  it.productId,
                  'ru',
                  it.ru ? '' : '手工填写俄文（可以不填）',
                )}
                {basis(it.basis, !!it.en)}
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
};

const ErrorLine: React.FC<{ text: string }> = ({ text }) => {
  const { palette } = useAppTheme();
  return (
    <span
      style={{
        display: 'inline-flex',
        gap: 4,
        alignItems: 'center',
        fontSize: 12,
        color: palette.red,
      }}
    >
      <CircleX size="1em" />
      {text}
    </span>
  );
};

/** 文本框下面一行：左边是错误，右边是字数（不用 antd showCount：它浮在框外，会压住下面的内容） */
const CountLine: React.FC<{ text: string; error?: string }> = ({
  text,
  error,
}) => {
  const { palette } = useAppTheme();
  const n = text.trim().replace(/\s+/g, ' ').length;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {error && <ErrorLine text={error} />}
      <span
        style={{
          marginLeft: 'auto',
          fontSize: 12,
          color: n > SPEC_SUMMARY_MAX ? palette.red : palette.faint,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {n} / {SPEC_SUMMARY_MAX}
      </span>
    </div>
  );
};

const SingleBody: React.FC<{
  item: SpecSummaryAi['items'][number];
  area: (id: number, lang: ContentLang, placeholder: string) => React.ReactNode;
  error?: string;
}> = ({ item, area, error }) => {
  const { palette } = useAppTheme();
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {item.basis && (
        <div
          style={{
            display: 'flex',
            gap: 8,
            padding: '10px 14px',
            borderRadius: 8,
            background: palette.infoSoft,
            fontSize: 13,
            lineHeight: 1.5,
          }}
        >
          <FileText
            size={16}
            style={{ color: palette.info, flex: 'none', marginTop: 2 }}
          />
          <span>依据：{item.basis}</span>
        </div>
      )}
      {!item.en && (
        <div style={{ color: palette.orange, fontSize: 13 }}>
          <TriangleAlert size="1em" /> AI 没写出可用的句子，可以手工填写后写入
        </div>
      )}
      {error && <ErrorLine text={error} />}
      {(['en', 'ru'] as ContentLang[]).map((lang) => {
        const cur = lang === 'en' ? item.currentEn : item.currentRu;
        return (
          <div key={lang} style={{ display: 'grid', gap: 8 }}>
            <b style={{ fontSize: 14 }}>{LANG_NAMES[lang]}</b>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '40px 1fr',
                gap: 8,
                fontSize: 13,
              }}
            >
              <span style={{ color: palette.sub, fontSize: 12 }}>原句</span>
              <span style={{ color: cur ? palette.ink : palette.faint }}>
                {cur || '未填写'}
              </span>
              <span style={{ color: palette.sub, fontSize: 12, paddingTop: 6 }}>
                新句
              </span>
              {area(
                item.productId,
                lang,
                lang === 'en' ? '手工填写英文' : '手工填写俄文（可以不填）',
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * 商品运营详情 → 独立站：当前语言的一句话规格（共享商品库）。
 * 有「营销内容维护」权限才能编辑和 AI 补写；AI 同时写英文、俄文两句，确认后才写入。
 */
export const SpecSummaryBlock: React.FC<{
  productId: number;
  lang: ContentLang;
  text?: string;
  at?: string;
  by?: string;
  canEdit: boolean;
  onChanged: () => void;
}> = ({ productId, lang, text, at, by, canEdit, onChanged }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const byName = useUserName(by);
  const ai = useSpecSummaryTask(`product:${productId}`);
  const [editing, setEditing] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    setEditing(undefined);
    setError(undefined);
  }, [lang, productId]);

  const save = async () => {
    if (editing === undefined) return;
    const local = specSummaryError(editing);
    if (local) {
      setError(local);
      return;
    }
    setSaving(true);
    try {
      await contentApi.saveSpecSummary(productId, lang, editing);
      message.success(editing.trim() ? '已保存一句话规格' : '已删除一句话规格');
      setEditing(undefined);
      setError(undefined);
      onChanged();
    } catch (e) {
      setError(readBizError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const startAi = async () => {
    setStarting(true);
    try {
      await ai.start([productId]);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setStarting(false);
    }
  };

  const empty = !text;
  const warn = empty && editing === undefined;
  return (
    <div
      style={{
        display: 'grid',
        gap: 10,
        padding: '14px 16px',
        marginBottom: 16,
        borderRadius: 8,
        background: warn ? palette.orangeSoft : palette.inset,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <b style={{ fontSize: 13 }}>一句话规格</b>
        <Tooltip
          title={`英文必填，没有时独立站发布会被拦下；俄文可不填，俄文页显示英文。每句不超过 ${SPEC_SUMMARY_MAX} 个字符，不能含中文`}
        >
          <Info
            size={14}
            aria-label="一句话规格说明"
            style={{ color: palette.faint, cursor: 'help' }}
          />
        </Tooltip>
        <span style={{ fontSize: 12, color: palette.sub }}>
          商品卡片、页面描述和技术详情 Specification 显示这一句
        </span>
        <span style={{ flex: 1 }} />
        {canEdit && editing === undefined && !ai.running && !ai.result && (
          <>
            <Button
              size="small"
              type="text"
              icon={<Pencil size="1em" />}
              onClick={() => {
                setEditing(text ?? '');
                setError(undefined);
              }}
            >
              编辑
            </Button>
            <Button
              size="small"
              color="primary"
              variant="outlined"
              icon={<Sparkles size="1em" />}
              loading={starting}
              onClick={startAi}
            >
              AI 补写
            </Button>
          </>
        )}
        {ai.running && (
          <Button
            size="small"
            disabled
            icon={<LoaderCircle size="1em" className="anticon-spin" />}
          >
            AI 正在写…
          </Button>
        )}
        {ai.result && (
          <Button
            size="small"
            type="primary"
            icon={<Sparkles size="1em" />}
            onClick={() => setReviewOpen(true)}
          >
            查看并确认
          </Button>
        )}
      </div>
      {editing !== undefined ? (
        <>
          <Input.TextArea
            autoFocus
            value={editing}
            autoSize={{ minRows: 2, maxRows: 6 }}
            status={error ? 'error' : undefined}
            onChange={(e) => {
              setEditing(e.target.value);
              setError(undefined);
            }}
            aria-label={`${LANG_NAMES[lang]}一句话规格`}
          />
          <CountLine text={editing} error={error} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setEditing(undefined)}>取消</Button>
            <Button type="primary" loading={saving} onClick={save}>
              保存
            </Button>
          </div>
        </>
      ) : empty ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: palette.faint }}>未填写</span>
          <Pill tone={lang === 'en' ? 'red' : 'gray'}>
            <TriangleAlert size="1em" />
            {lang === 'en' ? '独立站发布会被拦下' : '俄文页会显示英文'}
          </Pill>
        </div>
      ) : (
        <>
          <div style={{ lineHeight: 1.6 }}>{text}</div>
          {at && (
            <div style={{ fontSize: 12, color: palette.faint }}>
              更新于 {dayjs(at).format('YYYY-MM-DD HH:mm')}
              {byName ? ` · ${byName}` : ''}
            </div>
          )}
        </>
      )}
      {ai.running && (
        <div style={{ fontSize: 12, color: palette.sub }}>
          AI
          按中文资料写英文、俄文两句，约半分钟；可以离开页面，写好后回到这里确认
        </div>
      )}
      {ai.result && !reviewOpen && (
        <div style={{ fontSize: 12, color: palette.sub }}>
          AI 已写好英文、俄文两句，确认后才写入
        </div>
      )}
      <SpecSummaryReviewModal
        task={ai.result}
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        onDiscard={() => {
          setReviewOpen(false);
          ai.clear();
        }}
        onWritten={onChanged}
      />
    </div>
  );
};

/**
 * 发布预览：缺少英文一句话规格的商品批量 AI 补写。先选商品（一次最多 20 个），
 * 生成中可以先关掉，写好后从提示条打开结果确认。
 */
export const SpecSummaryBatch: React.FC<{
  /** 本机记任务用，例如站点编号 */
  scope: string;
  products: { productId: number; brand: string; model: string }[];
  canEdit: boolean;
  onWritten: () => void;
}> = ({ scope, products, canEdit, onWritten }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const ai = useSpecSummaryTask(`preview:${scope}`);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [waitOpen, setWaitOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  // 等待中结果出来了：直接打开确认
  useEffect(() => {
    if (ai.result && waitOpen) {
      setWaitOpen(false);
      setReviewOpen(true);
    }
  }, [ai.result, waitOpen]);

  if (!products.length && !ai.running && !ai.result) return null;

  const openPick = () => {
    setPicked(products.slice(0, SPEC_SUMMARY_AI_MAX).map((p) => p.productId));
    setPicking(true);
  };
  const start = async () => {
    setStarting(true);
    try {
      await ai.start(picked);
      setPicking(false);
      setWaitOpen(true);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setStarting(false);
    }
  };
  const over = picked.length > SPEC_SUMMARY_AI_MAX;

  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 14px',
          borderRadius: 8,
          background: palette.orangeSoft,
        }}
      >
        <TriangleAlert
          size={16}
          style={{ color: palette.orange, flex: 'none' }}
        />
        <span style={{ flex: 1 }}>
          {ai.running
            ? 'AI 正在补写一句话规格，写好后点「查看结果」确认'
            : ai.result
              ? 'AI 已写好一句话规格，确认后才写入'
              : `${products.length} 个商品缺少英文一句话规格，补写后才能发布`}
        </span>
        {canEdit &&
          (ai.result ? (
            <Button
              size="small"
              type="primary"
              icon={<Sparkles size="1em" />}
              onClick={() => setReviewOpen(true)}
            >
              查看结果
            </Button>
          ) : ai.running ? (
            <Button
              size="small"
              icon={<LoaderCircle size="1em" className="anticon-spin" />}
              onClick={() => setWaitOpen(true)}
            >
              正在写…
            </Button>
          ) : (
            <Button
              size="small"
              color="primary"
              variant="outlined"
              icon={<Sparkles size="1em" />}
              onClick={openPick}
            >
              AI 补写一句话规格
            </Button>
          ))}
      </div>

      <Modal
        open={picking}
        onCancel={() => setPicking(false)}
        width={640}
        destroyOnHidden
        title={
          <div>
            AI 补写一句话规格
            <div style={{ fontSize: 13, fontWeight: 400, color: palette.sub }}>
              缺少英文一句话规格的商品，一次最多 {SPEC_SUMMARY_AI_MAX} 个
            </div>
          </div>
        }
        footer={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                flex: 1,
                textAlign: 'left',
                fontSize: 12,
                color: over ? palette.red : palette.sub,
              }}
            >
              {over
                ? `一次最多 ${SPEC_SUMMARY_AI_MAX} 个，请分批补写`
                : '没有中文资料的商品，AI 只能写产品类型'}
            </span>
            <Button onClick={() => setPicking(false)}>取消</Button>
            <Button
              type="primary"
              icon={<Sparkles size="1em" />}
              disabled={!picked.length || over}
              loading={starting}
              onClick={start}
            >
              开始补写 {picked.length} 个
            </Button>
          </div>
        }
      >
        <div style={{ display: 'grid', gap: 10 }}>
          <Checkbox
            checked={picked.length === products.length}
            indeterminate={picked.length > 0 && picked.length < products.length}
            onChange={(e) =>
              setPicked(
                e.target.checked ? products.map((p) => p.productId) : [],
              )
            }
          >
            全选（{products.length} 个）
          </Checkbox>
          <div
            style={{
              border: `1px solid ${palette.hairline}`,
              borderRadius: 8,
              maxHeight: 420,
              overflow: 'auto',
            }}
          >
            {products.map((p, i) => (
              <div
                key={p.productId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 12px',
                  borderTop: i ? `1px solid ${palette.hairline}` : undefined,
                }}
              >
                <Checkbox
                  checked={picked.includes(p.productId)}
                  onChange={(e) =>
                    setPicked((c) =>
                      e.target.checked
                        ? [...c, p.productId]
                        : c.filter((id) => id !== p.productId),
                    )
                  }
                  aria-label={`选择 ${p.model}`}
                />
                <span style={{ fontFamily: MONO, flex: 1, minWidth: 0 }}>
                  {p.model}
                </span>
                <span style={{ fontSize: 12, color: palette.faint }}>
                  {p.brand}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <Modal
        open={waitOpen && ai.running}
        onCancel={() => setWaitOpen(false)}
        width={560}
        title="AI 补写一句话规格"
        footer={<Button onClick={() => setWaitOpen(false)}>先关掉</Button>}
      >
        <div
          style={{
            display: 'grid',
            justifyItems: 'center',
            gap: 12,
            padding: '24px 0',
            textAlign: 'center',
          }}
        >
          <LoaderCircle
            size={32}
            className="anticon-spin"
            style={{ color: palette.link }}
          />
          <b style={{ fontSize: 16 }}>
            AI 正在按中文资料写英文、俄文一句话规格
          </b>
          <span style={{ fontSize: 13, color: palette.sub }}>
            通常不到 1 分钟。可以先关掉，写好后在发布预览顶部点「查看结果」
          </span>
        </div>
      </Modal>

      <SpecSummaryReviewModal
        task={ai.result}
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        onDiscard={() => {
          setReviewOpen(false);
          ai.clear();
        }}
        onWritten={onWritten}
      />
    </>
  );
};
