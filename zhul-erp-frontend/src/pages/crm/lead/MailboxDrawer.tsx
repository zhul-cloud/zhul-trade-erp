import { App, Button, Drawer, Form, Input, Radio, Skeleton } from 'antd';
import { CircleCheck, Mail, Plus } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Callout } from '@/components/Callout';
import { useConfirmDanger, useDirtyClose } from '@/components/ConfirmDanger';
import { Pill } from '@/components/Pill';
import { StatusSwitch } from '@/components/StatusSwitch';
import { readBizError } from '@/pages/crm/opportunity/service';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { Dot, PartTitle } from './components';
import { ago, SCOPES, shortTime } from './constants';
import ReceiveRules from './ReceiveRules';
import { type Mailbox, type MailboxForm, mailboxApi } from './service';

/** 正在填写的表单：新增或编辑某个邮箱；null 为没打开 */
type Editing = Mailbox | 'new' | null;

/** 收信设置：维护本公司的收信邮箱与收件规则。密码只能重新填，不显示已保存的 */
const MailboxDrawer: React.FC<{
  open: boolean;
  /** 打开时直接编辑的邮箱（从收信异常提示进来） */
  editId?: number;
  onClose: () => void;
  onChanged: () => void;
}> = ({ open, editId, onClose, onChanged }) => {
  const { message } = App.useApp();
  const { palette } = useAppTheme();
  const confirm = useConfirmDanger();
  const [form] = Form.useForm<MailboxForm>();
  const [rows, setRows] = useState<Mailbox[]>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState<'test' | 'save' | number | null>(null);
  /** 最近一次测试连接的结果 */
  const [result, setResult] = useState<{ ok: boolean; text: string }>();
  const scope = Form.useWatch('receiveScope', form);
  const [rulesDirty, setRulesDirty] = useState(false);
  const close = useDirtyClose({
    open,
    onClose,
    form,
    dirty: rulesDirty,
    what: '收信设置',
  });

  const edit = useCallback(
    (target: Editing) => {
      setEditing(target);
      setResult(undefined);
      form.resetFields();
      if (target && target !== 'new')
        form.setFieldsValue({
          address: target.address,
          host: target.host,
          receiveScope: target.receiveScope,
        });
    },
    [form],
  );

  const load = useCallback(async () => {
    setError('');
    try {
      const list = await mailboxApi.list();
      setRows(list);
      return list;
    } catch (e) {
      setError(readBizError(e).message);
      return undefined;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setRows(undefined);
    setRulesDirty(false);
    load().then((list) => {
      if (!list) return;
      edit(list.find((m) => m.id === editId) ?? (list.length ? null : 'new'));
    });
  }, [open, editId, load, edit]);

  const saved = editing && editing !== 'new' ? editing : undefined;

  const submit = async (kind: 'test' | 'save') => {
    let v: MailboxForm;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    setBusy(kind);
    setResult(undefined);
    const data = { ...v, id: saved?.id };
    try {
      if (kind === 'test') {
        await mailboxApi.test(data);
        setResult({ ok: true, text: '连接成功' });
        return;
      }
      if (saved) await mailboxApi.update(saved.id, data);
      else await mailboxApi.create(data);
      message.success(saved ? '已保存' : '已添加，开始收新邮件');
      edit(null);
      load();
      onChanged();
    } catch (e) {
      setResult({ ok: false, text: readBizError(e).message });
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (m: Mailbox, on: boolean) => {
    setBusy(m.id);
    try {
      await (on ? mailboxApi.enable(m.id) : mailboxApi.disable(m.id));
      message.success(on ? '已启用，开始收新邮件' : '已停用');
      await load();
      onChanged();
    } catch (e) {
      message.error(readBizError(e).message);
    } finally {
      setBusy(null);
    }
  };
  const onToggle = (m: Mailbox, on: boolean) => {
    if (on) {
      toggle(m, true);
      return;
    }
    confirm({
      title: `停用 ${m.address}？`,
      content: '停用期间到达的邮件不会变成线索，重新启用后也不补收。',
      okText: '停用',
      onOk: () => toggle(m, false),
    });
  };

  const state = (m: Mailbox) => {
    if (m.status !== 1) return <Dot color={palette.mute}>已停用</Dot>;
    if (m.abnormal)
      return (
        <>
          <Dot color={palette.red} ink={palette.redInk}>
            {m.lastError || '收信失败'}
          </Dot>
          {m.lastSuccessAt && ` · 最近成功 ${shortTime(m.lastSuccessAt)}`}
        </>
      );
    return (
      <>
        <Dot color={palette.green}>正常</Dot>
        {` · ${ago(m.lastSuccessAt)}检查 · 今天 ${m.todayCount} 封`}
      </>
    );
  };

  const editor = (
    <div
      style={{
        padding: 16,
        borderRadius: 10,
        border: `1px solid ${palette.hairline}`,
      }}
    >
      <div style={{ marginBottom: 12, fontWeight: 600, color: palette.ink }}>
        {saved ? `编辑 ${saved.address}` : '添加邮箱'}
      </div>
      <Form<MailboxForm>
        form={form}
        layout="vertical"
        onValuesChange={() => setResult(undefined)}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            columnGap: 16,
          }}
        >
          <Form.Item
            name="address"
            label="邮箱地址"
            rules={[
              { required: true, whitespace: true, message: '请填写邮箱地址' },
              { type: 'email', message: '请输入正确的邮箱格式' },
            ]}
          >
            <Input
              disabled={!!saved}
              maxLength={128}
              placeholder="name@example.com"
              autoComplete="off"
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="专用密码"
            extra="不是登录密码，加密保存，之后不再显示"
            rules={[{ required: !saved, message: '请填写专用密码' }]}
          >
            <Input.Password
              maxLength={128}
              visibilityToggle={false}
              autoComplete="new-password"
              placeholder={saved ? '已设置，不改请留空' : '在邮箱设置里生成'}
            />
          </Form.Item>
          <Form.Item
            name="host"
            label="收信服务器"
            rules={[
              { required: true, whitespace: true, message: '请填写收信服务器' },
            ]}
          >
            <Input maxLength={128} placeholder="imap.example.com" />
          </Form.Item>
          <Form.Item label="端口">
            <span className="num" style={{ color: palette.ink }}>
              993（加密）
            </span>
          </Form.Item>
        </div>
        <Form.Item
          name="receiveScope"
          label="收取范围"
          rules={[{ required: true, message: '请选择收取范围' }]}
        >
          <Radio.Group
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 12,
              width: '100%',
            }}
          >
            {SCOPES.map((s) => (
              <Radio
                key={s.value}
                value={s.value}
                style={{
                  margin: 0,
                  padding: '10px 14px',
                  borderRadius: 10,
                  ...choiceCard(palette, scope === s.value, {
                    bg: palette.inset,
                  }),
                }}
              >
                <b style={{ color: palette.ink }}>{s.label}</b>
                <span
                  style={{ display: 'block', fontSize: 12, color: palette.sub }}
                >
                  {s.note}
                </span>
              </Radio>
            ))}
          </Radio.Group>
        </Form.Item>
      </Form>
      {!saved && (
        <Callout style={{ marginBottom: 16 }}>
          从启用时开始收新邮件，不补收以前的；不会改动邮箱里的邮件。
        </Callout>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          role="status"
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 13,
            color: result?.ok ? palette.greenInk : palette.redInk,
            overflowWrap: 'anywhere',
          }}
        >
          {result && (
            <>
              {result.ok && (
                <CircleCheck size={14} style={{ marginInlineEnd: 4 }} />
              )}
              {result.text}
            </>
          )}
        </span>
        {!!rows?.length && <Button onClick={() => edit(null)}>取消</Button>}
        <Button
          loading={busy === 'test'}
          disabled={busy === 'save'}
          onClick={() => submit('test')}
        >
          测试连接
        </Button>
        <Button
          type="primary"
          loading={busy === 'save'}
          disabled={busy === 'test'}
          onClick={() => submit('save')}
        >
          {saved ? '保存' : '保存并启用'}
        </Button>
      </div>
    </div>
  );

  return (
    <Drawer
      open={open}
      onClose={close}
      mask={{ closable: false }}
      title="收信设置"
      size={640}
      destroyOnHidden
    >
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !rows ? (
        <Skeleton active />
      ) : (
        <div style={{ display: 'grid', gap: 24 }}>
          <section style={{ display: 'grid', gap: 12 }}>
            <PartTitle
              title="收信邮箱"
              action={
                editing !== 'new' && (
                  <button
                    type="button"
                    className="zhul-link"
                    onClick={() => edit('new')}
                  >
                    <Plus size={14} /> 添加邮箱
                  </button>
                )
              }
            />
            {rows.map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 16px',
                  borderRadius: 10,
                  background: palette.inset,
                }}
              >
                <Mail size={20} style={{ flex: 'none', color: palette.mute }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '4px 8px',
                      marginBottom: 2,
                      fontWeight: 600,
                      color: palette.ink,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {m.address}
                    <Pill tone="gray">
                      {SCOPES.find((s) => s.value === m.receiveScope)?.label}
                    </Pill>
                  </div>
                  <div style={{ fontSize: 12, color: palette.sub }}>
                    {state(m)}
                  </div>
                </div>
                <button
                  type="button"
                  className="zhul-link"
                  onClick={() => edit(m)}
                >
                  {m.abnormal ? '更新密码' : '编辑'}
                </button>
                <StatusSwitch
                  checked={m.status === 1}
                  name={m.address}
                  loading={busy === m.id}
                  onChange={(on) => onToggle(m, on)}
                />
              </div>
            ))}
            {editing && editor}
          </section>
          <ReceiveRules onDirty={setRulesDirty} />
        </div>
      )}
    </Drawer>
  );
};

export default MailboxDrawer;
