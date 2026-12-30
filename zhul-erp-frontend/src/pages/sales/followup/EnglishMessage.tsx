import { App, Button, Input, Modal } from 'antd';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Copy,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import FieldLabel from '@/components/FieldLabel';
import { useAppTheme } from '@/theme/AppTheme';
import { followupApi } from './service';

const NOTE_MAX = 500;
/** 后端一次最多参考这么多条以前的版本 */
const PREVIOUS_MAX = 10;
/** 没有依据、要业务员自己补的内容，如 [warranty] */
const BLANK = /\[[^[\]]+\]/g;

export interface EnglishVersion {
  reply: string;
  /** 中文意思 */
  cn?: string;
}

/** 还没补上的内容，去重 */
export const blanksOf = (text: string) => [...new Set(text.match(BLANK) ?? [])];

/** 一条英文消息的各个版本：不满意重新生成，可以写上想说的内容 */
export const useEnglish = (
  customerId: number | undefined,
  uploadId?: number,
) => {
  const [versions, setVersions] = useState<EnglishVersion[]>([]);
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState('');
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);
  const busy = useRef(false);

  /** 换客户、换一次聊天时重来 */
  const reset = (first?: EnglishVersion) => {
    run.current += 1;
    busy.current = false;
    setVersions(first ? [first] : []);
    setIndex(0);
    setNote('');
    setRunning(false);
    setFailed(false);
  };
  const generate = async () => {
    if (!customerId || busy.current) return;
    busy.current = true;
    const n = ++run.current;
    setRunning(true);
    setFailed(false);
    try {
      const r = await followupApi.replyDraft({
        customerId,
        uploadId,
        note: note.trim() || undefined,
        previous: versions.length
          ? versions.slice(-PREVIOUS_MAX).map((v) => v.reply)
          : undefined,
      });
      if (n !== run.current) return;
      if (!r.reply) {
        setFailed(true);
        return;
      }
      setVersions([...versions, { reply: r.reply, cn: r.intent }]);
      setIndex(versions.length);
      setNote('');
    } catch {
      if (n === run.current) setFailed(true);
    } finally {
      if (n === run.current) {
        busy.current = false;
        setRunning(false);
      }
    }
  };
  /** 补上方括号后，当前版本换成补好的 */
  const fill = (reply: string) =>
    setVersions((l) => l.map((v, i) => (i === index ? { ...v, reply } : v)));
  return {
    current: versions[index] as EnglishVersion | undefined,
    count: versions.length,
    index,
    setIndex,
    note,
    setNote,
    running,
    failed,
    reset,
    generate,
    fill,
  };
};
export type English = ReturnType<typeof useEnglish>;

/** 复制：还有方括号没补的，先补上再复制 */
export const CopyEnglish: React.FC<{ english: English; primary?: boolean }> = ({
  english: e,
  primary,
}) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const text = e.current?.reply ?? '';
  const blanks = blanksOf(text);
  const write = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      message.success('已复制');
    } catch {
      message.warning('复制失败，请手动选中复制');
    }
  };
  const save = async () => {
    if (blanks.some((b) => !values[b]?.trim())) {
      setTried(true);
      return;
    }
    const done = text.replace(BLANK, (b) => values[b].trim());
    e.fill(done);
    setOpen(false);
    await write(done);
  };
  return (
    <>
      <Button
        // lint-ui-ignore choice-primary: 弹窗页脚里是主操作，结果页里是次按钮，不是选中态
        type={primary ? 'primary' : 'default'}
        icon={<Copy size={16} />}
        disabled={!text}
        onClick={() => {
          if (blanks.length === 0) {
            write(text);
            return;
          }
          setValues({});
          setTried(false);
          setOpen(true);
        }}
      >
        复制
      </Button>
      <Modal
        open={open}
        title={`还有 ${blanks.length} 处没补上`}
        width={520}
        okText="补上并复制"
        onOk={save}
        onCancel={() => setOpen(false)}
        destroyOnHidden
      >
        <div
          style={{
            marginBottom: 16,
            color: palette.ink,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          {text}
        </div>
        {blanks.map((b) => {
          const missing = tried && !values[b]?.trim();
          return (
            <div key={b} style={{ marginBottom: 12 }}>
              <FieldLabel required>{b.slice(1, -1)}</FieldLabel>
              <Input
                aria-label={b.slice(1, -1)}
                status={missing ? 'error' : undefined}
                value={values[b] ?? ''}
                maxLength={100}
                placeholder="用英文填，会直接写进消息里"
                onChange={(ev) =>
                  setValues((v) => ({ ...v, [b]: ev.target.value }))
                }
              />
              {missing && (
                <div
                  role="alert"
                  style={{ marginTop: 4, fontSize: 12, color: palette.redInk }}
                >
                  请补上这一处
                </div>
              )}
            </div>
          );
        })}
      </Modal>
    </>
  );
};

/** 有两个以上版本时前后切换 */
export const VersionSwitch: React.FC<{ english: English }> = ({
  english: e,
}) => {
  const { palette } = useAppTheme();
  if (e.count < 2) return null;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        fontSize: 13,
        color: palette.sub,
      }}
    >
      <Button
        type="text"
        size="small"
        icon={<ChevronLeft size={16} />}
        aria-label="上一条"
        disabled={e.index === 0}
        onClick={() => e.setIndex(e.index - 1)}
      />
      <span className="num">
        {e.index + 1} / {e.count}
      </span>
      <Button
        type="text"
        size="small"
        icon={<ChevronRight size={16} />}
        aria-label="下一条"
        disabled={e.index === e.count - 1}
        onClick={() => e.setIndex(e.index + 1)}
      />
    </span>
  );
};

/** 英文、中文意思，下面写想补充的、重新生成 */
export const EnglishBody: React.FC<{ english: English }> = ({ english: e }) => {
  const { palette } = useAppTheme();
  const cur = e.current;
  return (
    <div>
      {(cur || e.running) && (
        <div
          aria-live="polite"
          style={{
            padding: '12px 14px',
            borderRadius: 8,
            background: palette.inset,
          }}
        >
          {cur ? (
            <>
              <div
                lang="en"
                style={{
                  color: palette.ink,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                }}
              >
                {cur.reply}
              </div>
              {(cur.cn || blanksOf(cur.reply).length > 0) && (
                <div style={{ marginTop: 8, fontSize: 13, color: palette.sub }}>
                  {cur.cn}
                  {blanksOf(cur.reply).length > 0 &&
                    '（方括号里的内容请先补上）'}
                </div>
              )}
            </>
          ) : (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                color: palette.sub,
              }}
            >
              <LoaderCircle size={14} className="zhul-spin" />
              正在写，最多 30 秒
            </span>
          )}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <Input.TextArea
          value={e.note}
          autoSize={{ minRows: 1, maxRows: 4 }}
          maxLength={NOTE_MAX}
          placeholder="想补充什么？中文就行，可不填"
          aria-label="想补充什么"
          onChange={(ev) => e.setNote(ev.target.value)}
        />
        <Button
          icon={
            e.running ? (
              <LoaderCircle size={16} className="zhul-spin" />
            ) : (
              <RefreshCw size={16} />
            )
          }
          disabled={e.running}
          onClick={e.generate}
        >
          {e.running ? '正在生成' : cur ? '重新生成' : '生成'}
        </Button>
      </div>
      {e.failed && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            marginTop: 8,
            fontSize: 13,
            color: palette.redInk,
          }}
        >
          <CircleAlert size={14} />
          没有生成出来，请再试一次
        </div>
      )}
    </div>
  );
};

/** 写一条英文消息：打开就写，复制后自己发给客户 */
export const EnglishModal: React.FC<{
  customer?: { id: number; name: string };
  onClose: () => void;
}> = ({ customer, onClose }) => {
  const { palette } = useAppTheme();
  const english = useEnglish(customer?.id);
  const { reset } = english;
  const [opened, setOpened] = useState<number>();
  // 换了客户先清空，清空后再写第一条
  useEffect(() => {
    reset();
    setOpened(customer?.id);
    // 只在换客户时重来
  }, [customer?.id]);
  useEffect(() => {
    if (opened) english.generate();
    // 只在打开时写一次
  }, [opened]);
  return (
    <Modal
      open={!!customer}
      title={`发给 ${customer?.name ?? ''}`}
      width={560}
      onCancel={onClose}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              flex: 1,
              textAlign: 'left',
              fontSize: 13,
              color: palette.sub,
            }}
          >
            复制后自己发给客户
          </span>
          <VersionSwitch english={english} />
          <CopyEnglish english={english} primary />
        </div>
      }
    >
      <EnglishBody english={english} />
    </Modal>
  );
};
