import {
  App,
  Button,
  DatePicker,
  Modal,
  Radio,
  Segmented,
  Space,
  Upload,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { FileText, FileUp, FileX, ImagePlus, Plus, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useDirtyClose } from '@/components/ConfirmDanger';
import { RadioDot } from '@/components/CreateMethod';
import { Dropzone } from '@/components/Dropzone';
import FieldLabel from '@/components/FieldLabel';
import FileName from '@/components/FileName';
import { HelpTip } from '@/components/ListLayout';
import { IconButton } from '@/components/Shell/IconButton';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import StateBlock from './StateBlock';
import {
  CHANNEL_WHATSAPP,
  CHANNELS,
  type ChatFile,
  type ChatUpload,
  chatApi,
  FILE_MB,
  IMAGE_MB,
  IMAGES_MAX,
  METHOD_FILE,
  METHOD_IMAGE,
  newKey,
  rangeText,
  readBizError,
} from './service';

const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp';
const FILE_ACCEPT = '.zip,.txt,.md';
const MB = 1024 * 1024;
/** 同时上传的截图数 */
const PARALLEL = 4;

interface Shot {
  key: string;
  file: File;
  url: string;
}

const isImage = (f: File) =>
  /\.(png|jpe?g|webp)$/i.test(f.name) ||
  /^image\/(png|jpeg|webp)$/.test(f.type);

/** 「03/12/2026」按日在前、月在前两种读法 */
const orderOptions = (example: string) => {
  const [a, b] = example.split(/\D+/).filter(Boolean).map(Number);
  return [
    { value: 1, label: `${b} 月 ${a} 日` },
    { value: 2, label: `${a} 月 ${b} 日` },
  ];
};

/** 上传聊天（原型 H1、H2、H12）：截图交给 AI 识别，导出文件直接读取 */
const UploadModal: React.FC<{
  open: boolean;
  customerId?: number;
  customerName?: string;
  onClose: () => void;
  onCreated: (u: ChatUpload) => void;
}> = ({ open, customerId, customerName, onClose, onCreated }) => {
  const { palette } = useAppTheme();
  const { message } = App.useApp();
  const [channel, setChannel] = useState(CHANNEL_WHATSAPP);
  const [method, setMethod] = useState(METHOD_IMAGE);
  const [shots, setShots] = useState<Shot[]>([]);
  const [shotDate, setShotDate] = useState<Dayjs>(() => dayjs());
  const [dragging, setDragging] = useState<number>();
  const [file, setFile] = useState<ChatFile>();
  const [reading, setReading] = useState(false);
  /** 读不出格式：换成说明，可改用截图 */
  const [unknownFormat, setUnknownFormat] = useState(false);
  const [mine, setMine] = useState<string>();
  const [order, setOrder] = useState<number>();
  const [progress, setProgress] = useState<number>();
  const [saving, setSaving] = useState(false);
  const keyRef = useRef('');
  /** 已传上去的截图：提交失败再试时不重复上传 */
  const uploaded = useRef(new Map<string, number>());
  const shotsRef = useRef(shots);
  shotsRef.current = shots;
  /** 弹窗每开一次加一：关掉后才读完的文件不再填进来 */
  const session = useRef(0);

  const clearShots = () => {
    for (const s of shotsRef.current) URL.revokeObjectURL(s.url);
    setShots([]);
  };
  // 每次打开从头开始
  useEffect(() => {
    session.current += 1;
    if (!open) return undefined;
    setChannel(CHANNEL_WHATSAPP);
    setMethod(METHOD_IMAGE);
    setShotDate(dayjs());
    setFile(undefined);
    setReading(false);
    setUnknownFormat(false);
    setMine(undefined);
    setOrder(undefined);
    uploaded.current.clear();
    return clearShots;
  }, [open]);
  // 内容变了就是另一次上传，换幂等键；内容没变时重试沿用
  useEffect(() => {
    keyRef.current = newKey();
  }, [open, shots, shotDate, channel, file, mine, order]);

  const close = useDirtyClose({
    open,
    onClose,
    dirty: shots.length > 0 || !!file,
    what: '聊天',
  });

  const addShots = (files: File[]) => {
    const fit = files.filter((f) => isImage(f) && f.size <= IMAGE_MB * MB);
    if (fit.length < files.length)
      message.warning(
        `只能放 ${IMAGE_MB}MB 以内的 PNG、JPG、WEBP 图片，已忽略 ${files.length - fit.length} 个`,
      );
    const room = IMAGES_MAX - shotsRef.current.length;
    if (fit.length > room)
      message.warning(
        `一次最多 ${IMAGES_MAX} 张，已忽略后选的 ${fit.length - room} 张`,
      );
    const added = fit.slice(0, Math.max(0, room)).map((f) => ({
      key: newKey(),
      file: f,
      url: URL.createObjectURL(f),
    }));
    if (added.length) setShots((s) => [...s, ...added]);
  };
  const removeShot = (s: Shot) => {
    URL.revokeObjectURL(s.url);
    setShots((l) => l.filter((x) => x.key !== s.key));
  };
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= shots.length) return;
    setShots((l) => {
      const next = [...l];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  };

  const readFile = async (f: File) => {
    if (f.size > FILE_MB * MB) {
      message.warning(`文件不能超过 ${FILE_MB}MB`);
      return;
    }
    const run = session.current;
    setReading(true);
    try {
      const r = await chatApi.readFile(f);
      if (session.current !== run) return;
      setFile(r);
      setChannel(r.channel);
      setMine(r.mineName ?? undefined);
      setOrder(undefined);
    } catch (e) {
      if (session.current !== run) return;
      const err = readBizError(e);
      if (err.errorCode === 'CHAT_FORMAT_UNKNOWN') setUnknownFormat(true);
      else message.error(err.message);
    } finally {
      if (session.current === run) setReading(false);
    }
  };

  /** antd 每个文件各回调一次，只在最后一个时一起处理；始终不走组件自带的上传 */
  const pick = (handle: (files: File[]) => void) => (f: File, list: File[]) => {
    if (f === list[list.length - 1]) handle([...list]);
    return false;
  };

  const submitImages = async (id: number) => {
    const todo = shots.filter((s) => !uploaded.current.has(s.key));
    let done = shots.length - todo.length;
    setProgress(done);
    const worker = async () => {
      for (let s = todo.shift(); s; s = todo.shift()) {
        uploaded.current.set(s.key, await chatApi.uploadImage(s.file));
        done += 1;
        setProgress(done);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return chatApi.create({
      customerId: id,
      channel,
      imageIds: shots.map((s) => uploaded.current.get(s.key) as number),
      shotDate: shotDate.format('YYYY-MM-DD'),
      idempotencyKey: keyRef.current,
    });
  };

  const submit = async () => {
    if (!customerId) return;
    setSaving(true);
    try {
      const u =
        method === METHOD_IMAGE
          ? await submitImages(customerId)
          : await chatApi.importFile({
              customerId,
              fileId: (file as ChatFile).fileId,
              mineName: file?.needMine ? mine : undefined,
              dateOrder: order,
              idempotencyKey: keyRef.current,
            });
      onCreated(u);
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setSaving(false);
      setProgress(undefined);
    }
  };

  const images = method === METHOD_IMAGE;
  const needMine = !!file?.needMine && mine === undefined;
  const needOrder = !!file?.orderExample && !order;
  const ready = images ? shots.length > 0 : !!file && !needMine && !needOrder;
  const footNote = images
    ? '只上传和客户的工作聊天'
    : needMine
      ? '选好哪个是我们才能继续'
      : needOrder
        ? '选好日期才能继续'
        : '只上传和客户的工作聊天';

  const shotArea =
    shots.length === 0 ? (
      <Dropzone
        title="粘贴截图，或拖到这里"
        hint={`一次最多 ${IMAGES_MAX} 张，每张 ${IMAGE_MB}MB 以内`}
        icon={<ImagePlus size={28} />}
        accept={IMAGE_ACCEPT}
        multiple
        fileList={[]}
        beforeUpload={pick(addShots)}
      />
    ) : (
      <div style={{ padding: 16, borderRadius: 10, background: palette.inset }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 12,
            color: palette.sub,
          }}
        >
          <span>{shots.length} 张 · 按聊天先后排好，可以拖动</span>
          {shots.length < IMAGES_MAX && (
            <span>还能加 {IMAGES_MAX - shots.length} 张</span>
          )}
        </div>
        <ul
          aria-label="聊天截图"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))',
            gap: 12,
            maxHeight: 420,
            overflow: 'auto',
          }}
        >
          {shots.map((s, i) => (
            <li
              key={s.key}
              // 键盘排序：聚焦后按左右方向键
              // biome-ignore lint/a11y/noNoninteractiveTabindex: 要能聚焦后用方向键排序
              tabIndex={0}
              aria-label={`第 ${i + 1} 张，按左右方向键调整先后`}
              draggable
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'ArrowLeft') move(i, i - 1);
                if (e.key === 'ArrowRight') move(i, i + 1);
              }}
              onDragStart={() => setDragging(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                if (dragging == null) return;
                e.preventDefault();
                move(dragging, i);
                setDragging(undefined);
              }}
              onDragEnd={() => setDragging(undefined)}
              style={{ cursor: 'grab', opacity: dragging === i ? 0.4 : 1 }}
            >
              <img
                src={s.url}
                alt={`第 ${i + 1} 张截图`}
                draggable={false}
                style={{
                  display: 'block',
                  width: '100%',
                  height: 160,
                  borderRadius: 8,
                  objectFit: 'cover',
                  objectPosition: 'top',
                  background: palette.card,
                }}
              />
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  color: palette.ink,
                }}
              >
                第 {i + 1} 张
                <IconButton
                  label={`去掉第 ${i + 1} 张`}
                  icon={<X size={14} />}
                  size={28}
                  disabled={saving}
                  onClick={() => removeShot(s)}
                />
              </span>
            </li>
          ))}
          {shots.length < IMAGES_MAX && (
            <li>
              <Upload
                accept={IMAGE_ACCEPT}
                multiple
                showUploadList={false}
                fileList={[]}
                beforeUpload={pick(addShots)}
                style={{ display: 'block' }}
              >
                <button
                  type="button"
                  style={{
                    boxSizing: 'border-box',
                    width: 112,
                    height: 160,
                    display: 'grid',
                    placeContent: 'center',
                    justifyItems: 'center',
                    gap: 8,
                    border: `1px solid ${palette.hairline}`,
                    borderRadius: 8,
                    background: palette.card,
                    color: palette.sub,
                    font: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={18} />
                  粘贴或选图
                </button>
              </Upload>
            </li>
          )}
        </ul>
      </div>
    );

  const nameCard = (value: string, label: string, count?: number) => (
    // biome-ignore lint/a11y/useSemanticElements: 整张卡片点选，外观不是原生单选框
    <button
      key={value || '-'}
      type="button"
      role="radio"
      aria-checked={mine === value}
      onClick={() => setMine(value)}
      style={{
        ...choiceCard(palette, mine === value),
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '12px 14px',
        borderRadius: 10,
        font: 'inherit',
        color: palette.ink,
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <RadioDot on={mine === value} />
      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        {label}
      </span>
      {count != null && <span style={{ color: palette.sub }}>{count} 条</span>}
    </button>
  );
  const pair: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 12,
  };
  const side = (label: string, name: string | undefined, count: number) => (
    <div
      style={{
        display: 'flex',
        gap: 12,
        padding: '12px 14px',
        borderRadius: 10,
        background: palette.inset,
      }}
    >
      <span style={{ color: palette.sub }}>{label}</span>
      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        {name}
      </span>
      <span style={{ color: palette.sub }}>{count} 条</span>
    </div>
  );

  const fileArea = !file ? (
    <Dropzone
      title="把聊天导出文件拖到这里"
      hint={
        <>
          WhatsApp：zip、txt、md
          <br />
          阿里国际站：md
        </>
      }
      icon={<FileUp size={28} />}
      busyText={reading ? '正在读取…' : undefined}
      accept={FILE_ACCEPT}
      fileList={[]}
      beforeUpload={pick((l) => readFile(l[0]))}
    />
  ) : (
    <div style={{ display: 'grid', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 14px',
          borderRadius: 10,
          background: palette.inset,
        }}
      >
        <FileText size={20} style={{ color: palette.sub, flex: 'none' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <FileName name={file.fileName} />
          <div style={{ fontSize: 12, color: palette.sub }}>
            {[
              `读到 ${file.count} 条`,
              // 日月顺序还没定时日期不准，先不写
              !file.orderExample && rangeText(file.dateFrom, file.dateTo),
              file.channel === CHANNEL_WHATSAPP
                ? '只读文字，不导入图片和语音'
                : '图片和附件只记文件名',
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        <Button
          type="text"
          disabled={saving}
          onClick={() => setFile(undefined)}
        >
          换一个
        </Button>
      </div>
      {file.needMine ? (
        <div>
          <FieldLabel required>哪个是我们</FieldLabel>
          <div role="radiogroup" aria-label="哪个是我们" style={pair}>
            {file.names.map((n) => nameCard(n.name, n.name, n.count))}
            {file.names.length === 1 && nameCard('', '都是客户说的')}
          </div>
        </div>
      ) : (
        <div style={pair}>
          {side(
            '客户',
            file.names.map((n) => n.name).join('、'),
            file.count - file.mineCount - file.unknownCount,
          )}
          {side('我们', undefined, file.mineCount)}
        </div>
      )}
      {file.orderExample && (
        <div>
          <FieldLabel required>
            文件里的 {file.orderExample} 是哪一天
          </FieldLabel>
          <Radio.Group
            value={order}
            options={orderOptions(file.orderExample)}
            onChange={(e) => setOrder(e.target.value)}
          />
        </div>
      )}
    </div>
  );

  return (
    <Modal
      open={open}
      title={`上传聊天 · ${customerName ?? ''}`}
      width={720}
      onCancel={close}
      destroyOnHidden
      mask={{ closable: false }}
      footer={
        unknownFormat ? null : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                flex: 1,
                textAlign: 'left',
                fontSize: 12,
                color: palette.sub,
              }}
            >
              {progress != null
                ? `正在上传 ${progress} / ${shots.length}`
                : footNote}
            </span>
            <Space>
              <Button onClick={close}>取消</Button>
              <Button
                type="primary"
                disabled={!ready}
                loading={saving}
                onClick={submit}
              >
                {images ? '开始识别' : '下一步'}
              </Button>
            </Space>
          </div>
        )
      }
    >
      {unknownFormat ? (
        <StateBlock
          tone="orange"
          icon={<FileX size={22} />}
          title="没有认出聊天格式"
          description="支持 WhatsApp 和阿里国际站的聊天导出文件，也可以改用截图"
          actions={
            <>
              <Button onClick={() => setUnknownFormat(false)}>
                换一个文件
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  setUnknownFormat(false);
                  setMethod(METHOD_IMAGE);
                }}
              >
                改用截图
              </Button>
            </>
          }
        />
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 24px' }}>
            <div>
              <FieldLabel>在哪里聊的</FieldLabel>
              <Segmented
                aria-label="在哪里聊的"
                value={channel}
                // 导出文件的渠道由内容认出，不能改
                disabled={saving || (!images && !!file)}
                options={CHANNELS}
                onChange={setChannel}
              />
            </div>
            <div>
              <FieldLabel>上传什么</FieldLabel>
              <Segmented
                aria-label="上传什么"
                value={method}
                disabled={saving}
                options={[
                  { value: METHOD_IMAGE, label: '聊天截图' },
                  { value: METHOD_FILE, label: '导出文件' },
                ]}
                onChange={setMethod}
              />
            </div>
          </div>
          {images ? shotArea : fileArea}
          {images && (
            <div>
              <FieldLabel>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  截图是哪天截的
                  <HelpTip title="截图里的「今天」「昨天」「星期几」按这一天换算" />
                </span>
              </FieldLabel>
              <DatePicker
                aria-label="截图是哪天截的"
                style={{ width: 240 }}
                allowClear={false}
                value={shotDate}
                format={(d) =>
                  d.isSame(dayjs(), 'day')
                    ? `${d.format('YYYY-MM-DD')}（今天）`
                    : d.format('YYYY-MM-DD')
                }
                disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                onChange={(d) => d && setShotDate(d)}
              />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

export default UploadModal;
