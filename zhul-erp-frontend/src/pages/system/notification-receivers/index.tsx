import { useAccess } from '@umijs/max';
import { App, Button, Segmented, Select, Skeleton } from 'antd';
import {
  Bell,
  Box,
  Plus,
  Search,
  TriangleAlert,
  Wallet,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { PageHeader } from '@/components/ListLayout';
import { useOnReactivate } from '@/components/PageTabs/hooks';
import { Card } from '@/pages/inquiry/shared/components';
import { ErrorHint } from '@/pages/product/components/EmptyHint';
import { readBizError } from '@/pages/warehouse/service';
import { type ReceiverPost, receiverApi } from '@/services/zhul/notification';
import { useAppTheme } from '@/theme/AppTheme';
import { ATTR_TONE, type Palette, type ThemeMode } from '@/theme/palette';

type User = { id: number; name: string };

/** 保存成功与「已移除 X 撤销」共用一个提示 key，后者覆盖前者 */
const SAVE_MSG_KEY = 'receiver-save';

const postStyle = (post: string, p: Palette, mode: ThemeMode) => {
  if (post === 'RECEIVER') {
    return { icon: <Box size="1em" />, color: p.green, bg: p.greenSoft };
  }
  if (post === 'FINANCE') {
    return { icon: <Wallet size="1em" />, color: p.orange, bg: p.orangeSoft };
  }
  // 询价岗位与通知铃同色：属性色紫（主题色浅底只表示选中，D42、UI-117）
  const [color, bg] = ATTR_TONE[mode].purple;
  return { icon: <Search size="1em" />, color, bg };
};

/** 一个岗位：接收人（收货人可跟采购订单的采购员走）+ 它接收的通知 */
const PostCard: React.FC<{
  data: ReceiverPost;
  candidates: User[];
  canEdit: boolean;
  /** 保存成功返回 true；失败时已提示原因 */
  onSave: (poBuyer: boolean, userIds: number[]) => Promise<boolean>;
}> = ({ data, candidates, canEdit, onSave }) => {
  const { palette, mode } = useAppTheme();
  const { message } = App.useApp();
  const confirmDanger = useConfirmDanger();
  const [adding, setAdding] = useState(false);
  const [specified, setSpecified] = useState(!data.poBuyer);
  const isReceiver = data.post === 'RECEIVER';
  const byBuyer = isReceiver && !specified;
  /** 收货人切到「指定的人」但还没添加人：只是界面上的选择，后台仍按采购员发送，添加第一个人时才保存 */
  const pendingSpecified = isReceiver && specified && data.poBuyer;
  const ids = data.users.map((u) => u.id);
  const s = postStyle(data.post, palette, mode);

  useEffect(() => setSpecified(!data.poBuyer), [data.poBuyer]);

  const add = async (id: number) => {
    setAdding(false);
    await onSave(false, [...ids, id]);
  };

  const switchMode = async (v: string) => {
    if (v === 'buyer') {
      // 还没保存过「指定的人」时只是切回界面，后台本来就按采购员发送
      if (data.poBuyer) setSpecified(false);
      else await onSave(true, []);
      return;
    }
    // 按采购员发送时后台没有名单：先只切界面，添加第一个人时再保存，免得保存一个空名单让通知停发
    setSpecified(true);
  };

  /** 移除接收人：最后一人先确认（移除后这类通知停发），其余直接保存并给「撤销」 */
  const remove = (u: User) => {
    const rest = ids.filter((x) => x !== u.id);
    if (rest.length === 0) {
      confirmDanger({
        title: `移除「${u.name}」？`,
        content: isReceiver
          ? `这是「${data.postName}」最后一位接收人，移除后下面这些通知会停发。如果想让采购员自己接收，改选「采购订单的采购员」。`
          : `这是「${data.postName}」最后一位接收人，移除后下面这些通知会停发，直到再添加接收人。`,
        okText: '移除并停发',
        onOk: () => onSave(false, rest),
      });
      return;
    }
    onSave(false, rest).then((ok) => {
      if (!ok) return;
      // 用保存提示的同一个 key 覆盖「已保存」，不叠两条；撤销按移除当时的名单恢复，期间另做的改动会被覆盖
      message.open({
        key: SAVE_MSG_KEY,
        type: 'success',
        duration: 6,
        content: (
          <span>
            已移除{u.name}{' '}
            <button
              type="button"
              className="zhul-link"
              onClick={() => {
                message.destroy(SAVE_MSG_KEY);
                onSave(false, ids);
              }}
            >
              撤销
            </button>
          </span>
        ),
      });
    });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            display: 'grid',
            placeItems: 'center',
            fontSize: 16,
            color: s.color,
            background: s.bg,
          }}
        >
          {s.icon}
        </span>
        <span style={{ fontSize: 16, fontWeight: 600, color: palette.ink }}>
          {data.postName}
        </span>
      </div>

      {isReceiver && (
        <Segmented
          aria-label="收货人接收方式"
          style={{ marginTop: 16 }}
          disabled={!canEdit}
          value={specified ? 'users' : 'buyer'}
          onChange={(v) => switchMode(String(v))}
          options={[
            { label: '采购订单的采购员', value: 'buyer' },
            { label: '指定的人', value: 'users' },
          ]}
        />
      )}

      {byBuyer ? (
        <div style={{ marginTop: 12, fontSize: 13, color: palette.mute }}>
          本人登记的发货，到预计到货日还没收货时提醒
        </div>
      ) : (
        <>
          {pendingSpecified ? (
            <div style={{ marginTop: 12, fontSize: 13, color: palette.mute }}>
              添加第一个人后生效；在此之前仍按采购订单的采购员发送
            </div>
          ) : (
            ids.length === 0 && (
              <div
                style={{
                  marginTop: 16,
                  padding: '8px 12px',
                  borderRadius: 8,
                  fontSize: 13,
                  color: palette.orange,
                  background: palette.orangeSoft,
                }}
              >
                <TriangleAlert size="1em" /> 还没有接收人，这些通知不会发出
              </div>
            )
          )}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              marginTop: 16,
            }}
          >
            {data.users.map((u) => (
              <span
                key={u.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 8px 3px 3px',
                  borderRadius: 999,
                  fontSize: 13,
                  color: palette.ink,
                  background: palette.neutralSoft,
                }}
              >
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 999,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 12,
                    color: palette.ink,
                    background: palette.card,
                  }}
                >
                  {u.name?.slice(0, 1)}
                </span>
                {u.name}
                {canEdit && (
                  // 真按钮：键盘能聚焦，点击区 24×24（原来是 10px 的图标）
                  <Button
                    type="text"
                    size="small"
                    shape="circle"
                    aria-label={`移除 ${u.name}`}
                    icon={<X size={14} />}
                    style={{
                      width: 24,
                      minWidth: 24,
                      height: 24,
                      marginRight: -4,
                      color: palette.mute,
                    }}
                    onClick={() => remove(u)}
                  />
                )}
              </span>
            ))}
            {canEdit &&
              (adding ? (
                <Select
                  autoFocus
                  open
                  size="small"
                  showSearch={{ optionFilterProp: 'label' }}
                  placeholder="搜索姓名"
                  style={{ width: 160 }}
                  onBlur={() => setAdding(false)}
                  onChange={add}
                  options={candidates
                    .filter((c) => !ids.includes(c.id))
                    .map((c) => ({ label: c.name, value: c.id }))}
                />
              ) : (
                <Button
                  size="small"
                  shape="round"
                  icon={<Plus size="1em" />}
                  onClick={() => setAdding(true)}
                >
                  添加
                </Button>
              ))}
          </div>
        </>
      )}

      <div
        style={{
          marginTop: 16,
          paddingTop: 16,
          borderTop: `1px solid ${palette.hairline}`,
        }}
      >
        <div style={{ fontSize: 12, color: palette.mute, marginBottom: 8 }}>
          接收的通知
        </div>
        {data.nodes.map((n) => (
          <div
            key={n}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 0',
              fontSize: 13,
              color: palette.sub,
            }}
          >
            <Bell size="1em" style={{ color: palette.mute }} />
            {n}
          </div>
        ))}
      </div>
    </Card>
  );
};

const NotificationReceivers: React.FC = () => {
  const { message } = App.useApp();
  const access = useAccess();
  const canEdit = !!access['system:notification-receiver:edit'];
  const [posts, setPosts] = useState<ReceiverPost[]>();
  const [candidates, setCandidates] = useState<User[]>([]);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const [p, c] = await Promise.all([
        receiverApi.list(),
        receiverApi.candidates(),
      ]);
      setPosts(p);
      setCandidates(c);
    } catch (e) {
      setError(readBizError(e).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 从其他页面返回时重新取数（audit UI-055）

  useOnReactivate(load);

  const save = async (
    post: string,
    poBuyer: boolean,
    userIds: number[],
  ): Promise<boolean> => {
    try {
      setPosts(await receiverApi.save(post, { poBuyer, userIds }));
      message.success({ content: '已保存', key: SAVE_MSG_KEY });
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    }
  };

  return (
    <div>
      <PageHeader />
      {error ? (
        <ErrorHint message={error} onRetry={load} />
      ) : !posts ? (
        <Skeleton active />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {posts.map((p) => (
            <PostCard
              key={p.post}
              data={p}
              candidates={candidates}
              canEdit={canEdit}
              onSave={(poBuyer, ids) => save(p.post, poBuyer, ids)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default NotificationReceivers;
