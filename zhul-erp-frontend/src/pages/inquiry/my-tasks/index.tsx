import {
  Alert,
  App,
  Button,
  Checkbox,
  Dropdown,
  Input,
  Segmented,
  Select,
  Skeleton,
  Space,
  theme,
} from 'antd';
import dayjs from 'dayjs';
import {
  ChevronDown,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Plus,
  Search,
  Send,
  Undo2,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { CellAlert } from '@/components/CellAlert';
import { useConfirmDanger } from '@/components/ConfirmDanger';
import { ChangeStamp } from '@/components/DocFields/ActualModel';
import { ItemRemarkText } from '@/components/DocFields/ItemRemark';
import {
  FilterCard,
  FilterField,
  PageHeader,
  ViewTabs,
} from '@/components/ListLayout';
import { useTabDirty } from '@/components/PageTabs/hooks';
import { ReasonButton } from '@/components/ReasonButton';
import { useUndoMessage } from '@/components/UndoMessage';
import { EmptyHint, ErrorHint } from '@/pages/product/components/EmptyHint';
import type { Attachment } from '@/pages/warehouse/service';
import { useAppTheme } from '@/theme/AppTheme';
import { choiceCard } from '@/theme/selection';
import { DICT_NO_STOCK_REASON, useDictOptions } from '@/utils/dict';
import { formatAmount } from '@/utils/format';
import { fetchFirst, LOAD_STEP, LoadMore } from '../shared/BrandGroups';
import {
  Card,
  CustomerBrief,
  LevelPill,
  Pill,
  useLifecycles,
  useWide,
} from '../shared/components';
import {
  CHANNEL_SUPPLIER,
  channelLabel,
  DIFFICULTY_OPTIONS,
  formatMinutes,
  LIFECYCLE_DISCONTINUED,
  LIFECYCLE_UNKNOWN,
  searchLinks,
} from '../shared/constants';
import ImportModal from '../shared/ImportModal';
import { ItemPhotos } from '../shared/ItemPhotos';
import {
  type ItemQuotes,
  type MyQuote,
  type MyTask,
  type MyTaskItem,
  myTaskApi,
  readBizError,
  type WithdrawPreview,
} from '../shared/service';
import { useTaskNameplates } from '../shared/TaskNameplates';
import { nextActiveTask } from './activeTask';
import ItemHistory from './ItemHistory';
import PasteQuoteModal, { type PasteFill } from './PasteQuoteModal';
import type { PasteCarry } from './pasteAi';
import QuoteAttachments, { QUOTE_MAX_FILES } from './QuoteAttachments';
import QuoteEntryCard, {
  type DraftEntry,
  entryError,
  newEntry,
  nextEntryKey,
  patchDraft,
  toDraft,
  toEntry,
} from './QuoteEntryCard';
import ReturnModal from './ReturnModal';
import SalesPending from './SalesPending';
import SubmittedQuotes, { isSubmitted } from './SubmittedQuotes';
import SupplementModal, { rejectedSupplements } from './SupplementModal';
import {
  buildTaskScript,
  type ItemFilter,
  itemFilterOf,
  pendingItems,
} from './taskScript';

interface ItemState {
  drafts: DraftEntry[];
  noStock: boolean;
  /** 内部无货原因（字典 inquiry_no_stock_reason），提交时必选 */
  noStockReason?: number;
  noStockNote: string;
  /** 无货时的附件（代理商回复、停产通知等） */
  noStockFiles: Attachment[];
  /** 生产状态（字典 inquiry_lifecycle 码值），采购询价时核实后可改 */
  lifecycle: number;
  replacementModel: string;
  /** 采购回填的真实型号（询盘原文不是型号或写错时） */
  actualModel: string;
  /** 编辑器里的内容来自已提交的回价（修改回价）；没改动时不随提交重新提交 */
  submittedBase: boolean;
  dirty: boolean;
}

const ITEM_FILTER_LABEL: Record<ItemFilter, string> = {
  all: '全部',
  pending: '未回价',
  draft: '草稿',
  submitted: '已提交',
};

const REVIEW_PILL: Record<number, { label: string; tone: 'green' | 'orange' }> =
  {
    1: { label: '待审核', tone: 'orange' },
    2: { label: '已通过', tone: 'green' },
    3: { label: '被退回', tone: 'orange' },
  };

/** 补充的报价被退回，还能改好重新提交 */
const needsRework = (i: MyTaskItem) =>
  !!i.supplementAllowed && rejectedSupplements(i).length > 0;

/** 帮助文字：help-texts.md「我的询价」，关键词范围以 search-scope.md 为准 */
export const HELP = {
  page: '逐个型号问价，填好提交即可；也可以下载询价包在 Excel 里填，填完上传回来',
  keyword:
    '可搜：任务编号、品牌、品类、询盘编号、型号（确认型号、原始型号，忽略大小写和符号）',
} as const;

/** 我的询价：只看分配给自己的任务，逐个型号录入各渠道的询价结果 */
const MyTasksPage: React.FC = () => {
  const wide = useWide();
  const { palette } = useAppTheme();
  const { message, modal } = App.useApp();
  const undoMessage = useUndoMessage();
  const confirmDanger = useConfirmDanger();
  const { token } = theme.useToken();
  const noStockReasons = useDictOptions(DICT_NO_STOCK_REASON, '');
  const { lifecycleOptions } = useLifecycles();
  const [done, setDone] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [search, setSearch] = useState('');
  /** 已回价页签：先显示 20 个，底部「加载更多」 */
  const [doneLimit, setDoneLimit] = useState(LOAD_STEP);
  const [doneMore, setDoneMore] = useState(false);
  const [tasks, setTasks] = useState<MyTask[] | null>(null);
  // 从工作台采购员看板点进来时带 ?task=任务ID，直接打开该任务
  const [activeId, setActiveId] = useState<number | undefined>(() => {
    const id = Number(new URLSearchParams(window.location.search).get('task'));
    return Number.isInteger(id) && id > 0 ? id : undefined;
  });
  const [detail, setDetail] = useState<{
    task: MyTask;
    items: MyTaskItem[];
    reviewRequired?: boolean;
  } | null>(null);
  const [state, setState] = useState<Record<number, ItemState>>({});
  const plates = useTaskNameplates(detail?.task.id, 'my');
  /** 正在补充新渠道的型号 */
  const [adding, setAdding] = useState<MyTaskItem>();
  // 列表刷新时要知道当前选中哪个任务、明细是否有没保存的改动
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const dirtyRef = useRef(false);
  dirtyRef.current = Object.values(state).some((s) => s.dirty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [returnTaskId, setReturnTaskId] = useState<number>();
  const [returnSelf, setReturnSelf] = useState(false);
  const [returnTitle, setReturnTitle] = useState('');
  const [view, setView] = useState<'sales' | 'pending' | 'reviewing' | 'done'>(
    'pending',
  );
  /** 型号筛选：切换任务时回到全部 */
  const [itemFilter, setItemFilter] = useState<ItemFilter>('all');
  const [salesTotal, setSalesTotal] = useState(0);
  const salesViewChecked = useRef(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  /** AI 识别里点了其他任务：打开那个任务后自动弹出粘贴报价并带上原文（只在页面里，不保存） */
  const [pasteCarry, setPasteCarry] = useState<PasteCarry>();
  const [counts, setCounts] = useState<{
    pending: number;
    reviewing: number;
    done: number;
  }>({
    pending: 0,
    reviewing: 0,
    done: 0,
  });
  /** 回价需审核的账号（兼职采购）才有「审核中」页签 */
  const [reviewAccount, setReviewAccount] = useState(false);

  const loadList = useCallback(async () => {
    setError('');
    try {
      const [pending, finished, sales] = await Promise.all([
        myTaskApi.list(false, search),
        fetchFirst(doneLimit, (p, size) =>
          myTaskApi.donePage(p, size, search),
        ).then((pages) => ({
          total: pages[0]?.total ?? 0,
          records: pages.flatMap((x) => x.records),
        })),
        // 这里只要待认领的数量，列表由待认领页签自己分页加载
        myTaskApi.salesPending(1, 1),
      ]);
      setSalesTotal(sales.total);
      // 打开页面时有待认领、没指定任务，先看待认领
      if (!salesViewChecked.current) {
        salesViewChecked.current = true;
        if (sales.total > 0 && !activeIdRef.current) setView('sales');
      }
      // 兼职采购：本人没有要做的型号、等审核的任务归「审核中」
      const reviewing = pending.filter((t) => t.reviewing);
      const todo = pending.filter((t) => !t.reviewing);
      setReviewAccount(pending.some((t) => t.pendingReviewCount != null));
      setCounts({
        pending: todo.length,
        reviewing: reviewing.length,
        done: finished.total,
      });
      const list = done
        ? finished.records
        : view === 'reviewing'
          ? reviewing
          : todo;
      setTasks(list);
      const next = nextActiveTask(activeIdRef.current, list);
      setActiveId(next.id);
      return next.kept ? next.id : undefined;
    } catch (e) {
      setError(readBizError(e).message);
      return undefined;
    } finally {
      setDoneMore(false);
    }
  }, [done, search, doneLimit, view]);

  /** keepDirty：保存后重新载入时，其他型号没保存的改动留在页面上 */
  const loadDetail = useCallback(async (id?: number, keepDirty = false) => {
    if (!id) {
      setDetail(null);
      return;
    }
    try {
      const d = await myTaskApi.detail(id);
      setDetail(d);
      const next: Record<number, ItemState> = {};
      for (const it of d.items) {
        // 有草稿先接着草稿改；没有草稿、但已提交过且还能修改时，把已提交的回价载入编辑器（修改回价）
        const hasDraft = it.quotes.some((q) => q.status === 1);
        const base =
          !hasDraft && d.task.editable !== false && !it.locked
            ? it.quotes.filter(isSubmitted)
            : it.quotes.filter((q) => q.status === 1);
        next[it.id] = {
          drafts: base.filter((q) => !q.noStock).map(toDraft),
          noStock: base.some((q) => q.noStock),
          noStockReason: base.find((q) => q.noStock)?.noStockReason,
          noStockNote: base.find((q) => q.noStock)?.note ?? '',
          noStockFiles: (base.find((q) => q.noStock)?.attachments ??
            []) as Attachment[],
          lifecycle: it.lifecycle || LIFECYCLE_UNKNOWN,
          replacementModel: it.replacementModel ?? '',
          actualModel: it.actualModel ?? '',
          submittedBase: !hasDraft && base.length > 0,
          dirty: false,
        };
        if (
          next[it.id].drafts.length === 0 &&
          !next[it.id].noStock &&
          !it.quotes.some(isSubmitted)
        ) {
          next[it.id].drafts = [newEntry()];
        }
      }
      setState((prev) =>
        keepDirty
          ? Object.fromEntries(
              Object.entries(next).map(([k, v]) => [
                k,
                prev[Number(k)]?.dirty ? prev[Number(k)] : v,
              ]),
            )
          : next,
      );
    } catch (e) {
      message.error(readBizError(e).message);
    }
  }, []);

  // 搜索、切换待处理/已回价会重新加载列表；选中的还是同一任务时，选中项不变、明细不会自动刷新，
  // 列表与明细的「已填」等数字会对不上，这里一并刷新明细（有没保存的改动时不刷，免得冲掉）
  useEffect(() => {
    loadList().then((kept) => {
      if (kept && !dirtyRef.current) loadDetail(kept);
    });
  }, [loadList, loadDetail]);

  useEffect(() => {
    setItemFilter('all');
    loadDetail(activeId);
  }, [activeId, loadDetail]);

  const patchItem = (id: number, p: Partial<ItemState>) =>
    setState((prev) => ({ ...prev, [id]: { ...prev[id], ...p, dirty: true } }));
  const patchEntry = (id: number, key: string, p: Partial<DraftEntry>) =>
    setState((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        dirty: true,
        drafts: patchDraft(prev[id].drafts, key, p),
      },
    }));
  /** 删除一条报价：保存前可以撤销，撤销后放回原来的位置 */
  const removeEntry = (id: number, key: string, index: number) => {
    const removed = state[id]?.drafts.find((x) => x.key === key);
    if (!removed) return;
    patchItem(id, { drafts: state[id].drafts.filter((x) => x.key !== key) });
    undoMessage({
      key: `quote-del-${key}`,
      type: 'info',
      text: '已删除这条报价',
      onUndo: () =>
        setState((prev) => {
          const drafts = [...prev[id].drafts];
          drafts.splice(Math.min(index, drafts.length), 0, removed);
          return { ...prev, [id]: { ...prev[id], drafts, dirty: true } };
        }),
    });
  };

  /** 本次要保存的型号：有改动、且填了报价或标了无货 */
  const collect = (
    submit: boolean,
    only?: number,
  ): { items: ItemQuotes[]; invalid: string } => {
    const items: ItemQuotes[] = [];
    let invalid = '';
    for (const it of detail?.items ?? []) {
      if (only != null && it.id !== only) continue;
      const s = state[it.id];
      // 已报给客户的型号回价只读，不随本次保存提交
      if (!s || it.locked) continue;
      const hasDraft =
        s.noStock || s.drafts.some((d) => d.unitPrice != null || d.shopName);
      // 保存草稿只带改过的型号；提交时连同之前存过的草稿一起提交。
      // 已提交过的型号（修改回价）只在改动后随「提交」重新提交，不存草稿
      if (s.submittedBase && (!s.dirty || !submit)) continue;
      if (!s.dirty && !(submit && hasDraft)) continue;
      const lifecycle =
        s.lifecycle !== (it.lifecycle || LIFECYCLE_UNKNOWN) ||
        (s.lifecycle === LIFECYCLE_DISCONTINUED &&
          s.replacementModel !== (it.replacementModel ?? ''))
          ? {
              lifecycle: s.lifecycle,
              replacementModel:
                s.lifecycle === LIFECYCLE_DISCONTINUED
                  ? s.replacementModel.trim()
                  : '',
            }
          : {};
      if (s.noStock) {
        if (submit && !s.noStockReason && !invalid) {
          invalid = `${it.model}：请选择无货原因`;
        }
        items.push({
          itemId: it.id,
          noStock: true,
          noStockReason: s.noStockReason,
          noStockNote: s.noStockNote,
          noStockAttachmentIds: s.noStockFiles.map((f) => f.id),
          ...lifecycle,
        });
        continue;
      }
      const filled = s.drafts.filter((d) => d.unitPrice != null || d.shopName);
      const bad = filled.find((d) => entryError(d));
      if (bad && !invalid) invalid = `${it.model}：${entryError(bad)}`;
      items.push({
        itemId: it.id,
        quotes: filled.map(toEntry),
        ...lifecycle,
      });
    }
    return { items, invalid };
  };

  /** 返回是否已保存到后端；only 为型号 ID 时只保存这个型号，其他型号的改动留在页面上 */
  const save = async (submit: boolean, only?: number): Promise<boolean> => {
    if (!detail) return false;
    const { items, invalid } = collect(submit, only);
    if (invalid) {
      message.error(invalid);
      return false;
    }
    // 提交时只改了生产状态的型号也一并带上，不影响回价进度
    const effective = submit
      ? items.filter(
          (i) => i.noStock || (i.quotes?.length ?? 0) > 0 || i.lifecycle,
        )
      : items;
    if (effective.length === 0) {
      const editedSubmitted = Object.values(state).some(
        (x) => x.submittedBase && x.dirty,
      );
      message.info(
        !submit && editedSubmitted
          ? '已提交过的型号改动后，点「提交回价」才会生效'
          : submit
            ? '还没有填写任何价格或无货'
            : '没有需要保存的改动',
      );
      return false;
    }
    setBusy(true);
    try {
      await myTaskApi.save(detail.task.id, effective, submit);
      const noStockCount = effective.filter((i) => i.noStock).length;
      if (submit && !detail.reviewRequired && noStockCount > 0) {
        const { task } = detail;
        modal.confirm({
          title: `有 ${noStockCount} 个型号没货，要转给别人继续找吗？`,
          content:
            '回价已提交。这些型号现在算「无货」，不转交的话会按无货给客户报价。',
          okText: task.selfSourcing ? '转给采购继续找' : '退回继续找',
          cancelText: '就按无货',
          onOk: () => openReturn(task),
        });
      }
      const savedIds = new Set(effective.map((i) => i.itemId));
      setState((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([k, v]) => [
            k,
            savedIds.has(Number(k)) ? { ...v, dirty: false } : v,
          ]),
        ),
      );
      message.success(
        !submit
          ? only != null
            ? `${detail.items.find((i) => i.id === only)?.model ?? ''} 草稿已保存`
            : '草稿已保存'
          : detail.reviewRequired
            ? `已提交 ${effective.length} 个型号，等采购负责人审核后业务员就能看到`
            : `已提交 ${effective.length} 个型号的回价`,
      );
      await Promise.all([loadDetail(detail.task.id, true), loadList()]);
      return true;
    } catch (e) {
      message.error(readBizError(e).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /**
   * 离开当前任务（点别的任务、搜索、切页签）前，有没保存的回价先问：保存草稿 / 放弃修改 / 取消。
   * 保存失败时留在原任务；放弃只丢掉当前任务的修改（audit UI-003）
   */
  const leave = (go: () => void) => {
    if (!dirtyRef.current) {
      go();
      return;
    }
    const discard = () => {
      dirtyRef.current = false;
      setState((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([k, v]) => [k, { ...v, dirty: false }]),
        ),
      );
      go();
    };
    const dialog = modal.confirm({
      title: '回价还没保存',
      content:
        '这个任务里填写的价格、店铺、备注还没保存，离开前要先保存草稿吗？',
      okText: '保存草稿',
      cancelText: '取消',
      onOk: async () => {
        if (await save(false)) go();
      },
      footer: (_, { OkBtn, CancelBtn }) => (
        <>
          <CancelBtn />
          <Button
            danger
            onClick={() => {
              dialog.destroy();
              discard();
            }}
          >
            放弃修改
          </Button>
          <OkBtn />
        </>
      ),
    });
  };

  // 有没保存的回价时，关闭或刷新页面前浏览器会提示
  const dirty = Object.values(state).some((x) => x.dirty);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useTabDirty(dirty);

  /**
   * 粘贴报价填入草稿：同一渠道 + 店铺（供应商按 ID）已有的草稿覆盖，否则追加；同一批里同一型号的后几行追加，不互相覆盖。
   * 只改编辑区，不保存。
   */
  const fillPasted = (fills: PasteFill[], source: string) => {
    setState((prev) => {
      const next = { ...prev };
      const replaced = new Set<number>();
      for (const { itemId, entry } of fills) {
        const s = next[itemId];
        if (!s) continue;
        const same = (d: DraftEntry) =>
          d.channel === entry.channel &&
          (entry.channel === CHANNEL_SUPPLIER
            ? d.supplierId === entry.supplierId
            : (d.shopName ?? '').trim() === (entry.shopName ?? '').trim());
        // 去掉还没填的空白行
        let drafts = s.drafts.filter((d) => d.unitPrice != null || d.shopName);
        const at = replaced.has(itemId) ? -1 : drafts.findIndex(same);
        const fresh: DraftEntry = {
          freeShipping: true,
          ...entry,
          key: nextEntryKey(),
          files: [],
        };
        drafts =
          at >= 0
            ? drafts.map((d, i) =>
                i === at
                  ? {
                      ...fresh,
                      recommended: d.recommended,
                      freeShipping: d.freeShipping,
                      files: d.files,
                    }
                  : d,
              )
            : [...drafts, fresh];
        replaced.add(itemId);
        next[itemId] = { ...s, drafts, noStock: false, dirty: true };
      }
      return next;
    });
    closePaste();
    message.success(
      `已填入 ${fills.length} 条报价（${source}），还没有保存：核对后点「保存草稿」或「${done ? '保存修改' : '提交回价'}」`,
    );
  };

  /** 合并话术：本任务的全部型号，或只含本人还没回价的型号 */
  const copyTaskScript = (onlyPending: boolean) => {
    if (!detail) return;
    const list = onlyPending ? pendingItems(detail.items) : detail.items;
    copy(
      buildTaskScript(detail.task.brand, list),
      `已复制 ${list.length} 个型号的话术${onlyPending ? '（只含未回价的）' : ''}`,
    );
  };

  /** 真实型号离开输入框即保存（不随回价提交）；还没发出的报价单、PI、订单和采购单草稿会一起改 */
  const saveActualModel = async (itemId: number) => {
    if (!detail) return;
    const item = detail.items.find((i) => i.id === itemId);
    const value = (state[itemId]?.actualModel ?? '').trim();
    if (!item || value === (item.actualModel ?? '')) return;
    try {
      const r = await myTaskApi.saveActualModel(detail.task.id, itemId, value);
      setDetail((d) =>
        d
          ? {
              ...d,
              items: d.items.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      actualModel: r.actualModel,
                      actualModelBy: r.actualModelBy,
                      actualModelAt: r.actualModelAt,
                      archiveStatus: r.archiveStatus,
                      archiveStatusName: r.archiveStatusName,
                    }
                  : i,
              ),
            }
          : d,
      );
      message.success(value ? `真实型号已保存：${value}` : '已清空真实型号');
    } catch (e) {
      message.error(readBizError(e).message);
    }
  };

  const copy = (text: string, ok = '话术已复制') => {
    navigator.clipboard
      .writeText(text)
      .then(() => message.success(ok))
      .catch(() => message.error('复制失败，请手动选择复制'));
  };

  const editable = detail?.task.editable !== false;

  useEffect(() => {
    if (pasteCarry && detail?.task.id === pasteCarry.taskId) {
      if (detail.task.editable === false) setPasteCarry(undefined);
      else setPasteOpen(true);
    }
  }, [pasteCarry, detail]);

  const closePaste = () => {
    setPasteOpen(false);
    setPasteCarry(undefined);
  };
  const openReturn = (task: MyTask) => {
    setReturnSelf(!!task.selfSourcing);
    setReturnTitle(
      `${task.taskCode} · ${task.brand}${task.category ? ` · ${task.category}` : ''}`,
    );
    setReturnTaskId(task.id);
  };
  const closeReturn = useCallback(() => setReturnTaskId(undefined), []);
  // 被转交过的任务：需要继续找的型号排前面
  const handedOver = !!detail?.task.returnReasonLabel;
  const sortedItems = detail
    ? handedOver
      ? [...detail.items].sort(
          (a, b) => Number(b.quoteStatus === 1) - Number(a.quoteStatus === 1),
        )
      : // 补充被退回、等重新提交的排在前面
        [...detail.items].sort(
          (a, b) => Number(needsRework(b)) - Number(needsRework(a)),
        )
    : [];
  const review = !!detail?.reviewRequired;
  const reviewingView = view === 'reviewing';
  /** 待处理为空、但做过回价且没有待认领：待处理的都处理完了 */
  const allHandled =
    view === 'pending' && !done && salesTotal === 0 && counts.done > 0;
  // 型号筛选只影响显示，不影响保存与提交的范围
  const visibleItems =
    itemFilter === 'all'
      ? sortedItems
      : sortedItems.filter((i) => itemFilterOf(i.quotes) === itemFilter);

  const removeSupplement = (it: MyTaskItem, q: MyQuote) => {
    if (!detail) return;
    const taskId = detail.task.id;
    confirmDanger({
      title: `删除补充的报价 ${formatAmount(q.unitPrice)}？`,
      content: `${it.model} · ${channelLabel(q.channel)}${q.shopName ? ` · ${q.shopName}` : ''}${
        q.recommended && !review && !it.costManual
          ? '。删除后采购成本价按其余回价重新确定。'
          : ''
      }`,
      onOk: async () => {
        try {
          await myTaskApi.removeSupplement(taskId, it.id, q.id);
          message.success('已删除');
          await Promise.all([loadDetail(taskId, true), loadList()]);
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });
  };

  /** 撤回回价：价格填错、要等供应商重新报价时用，撤回后业务员看不到，任务回到待处理 */
  const withdraw = async () => {
    if (!detail) return;
    const taskId = detail.task.id;
    setBusy(true);
    let p: WithdrawPreview;
    try {
      p = await myTaskApi.withdrawPreview(taskId);
    } catch (e) {
      message.error(readBizError(e).message);
      return;
    } finally {
      setBusy(false);
    }
    if (p.models.length === 0) {
      message.warning(
        p.locked.length > 0
          ? '型号都已报给客户，回价不能撤回'
          : '这个任务里没有你提交的回价',
      );
      return;
    }
    confirmDanger({
      title: '撤回这个任务的回价？',
      width: 520,
      content: (
        <div style={{ display: 'grid', gap: 8 }}>
          <div>撤回后：</div>
          <div>
            · 你提交的 {p.models.length} 个型号的回价变回草稿，业务员看不到；
          </div>
          <div>· 任务回到「待处理」，改好后点「提交回价」重新提交；</div>
          <div>· 询盘回到「询价中」，业务员那边这些型号显示「待询价」。</div>
          {p.locked.length > 0 && (
            <Alert
              type="warning"
              title={`${p.locked
                .map((l) => `${l.model}（${l.quotationNo}）`)
                .join('、')} 已报给客户，回价不能撤回，保持不变。`}
            />
          )}
          {p.drafts.length > 0 && (
            <Callout>{`业务员的草稿报价单 ${p.drafts
              .map((d) => `${d.quotationNo}（${d.models.join('、')}）`)
              .join(
                '、',
              )} 用了这些价格，撤回后草稿里的成本价不会自动变；重新提交回价后，请提醒业务员在报价单里取用新成本价。`}</Callout>
          )}
        </div>
      ),
      okText: '撤回回价',
      cancelText: '再想想',
      onOk: async () => {
        try {
          await myTaskApi.withdraw(taskId);
          message.success('已撤回，任务回到待处理');
          setDone(false);
        } catch (e) {
          message.error(readBizError(e).message);
        }
      },
    });
  };

  if (error) return <ErrorHint page message={error} onRetry={loadList} />;

  return (
    <div>
      <PageHeader
        help={HELP.page}
        extra={
          <>
            <ReasonButton
              type="text"
              icon={<Download size={16} />}
              style={activeId ? { color: palette.link } : undefined}
              disabledReason={activeId ? undefined : '先在左侧选一个任务'}
              onClick={() =>
                activeId &&
                myTaskApi
                  .downloadPackage([activeId])
                  .catch((e) => message.error(readBizError(e).message))
              }
            >
              下载询价包
            </ReasonButton>
            {tasks && tasks.length > 1 && !done && (
              <Button
                type="text"
                style={{ color: palette.link }}
                onClick={() =>
                  myTaskApi
                    .downloadPackage(tasks.map((t) => t.id))
                    .catch((e) => message.error(readBizError(e).message))
                }
              >
                全部下载
              </Button>
            )}
            {/* 有任务时导入是这一页的主操作；一个任务都没有时降为文字按钮（UI-139 C8） */}
            {tasks && tasks.length > 0 ? (
              <Button
                type="primary"
                icon={<Upload size={18} />}
                onClick={() => setImportOpen(true)}
              >
                导入询价结果
              </Button>
            ) : (
              <Button
                type="text"
                icon={<Upload size={16} />}
                style={{ color: palette.link }}
                onClick={() => setImportOpen(true)}
              >
                导入询价结果
              </Button>
            )}
          </>
        }
      />
      {/* 任务队列：各队列的操作不同，用视图页签（复审 S3） */}
      <ViewTabs
        // 工作队列：数量为 0 也写出来，表示这一项处理完了（用户决定 7）
        queue
        activeKey={view}
        onChange={(k) =>
          leave(() => {
            setView(k as typeof view);
            setDone(k === 'done');
          })
        }
        items={[
          { key: 'sales', label: '待认领', count: salesTotal },
          { key: 'pending', label: '待处理', count: counts.pending },
          ...(reviewAccount || counts.reviewing
            ? [{ key: 'reviewing', label: '审核中', count: counts.reviewing }]
            : []),
          { key: 'done', label: '已回价', count: counts.done },
        ]}
      />
      {/* 搜索区用公共 FilterCard，紧接视图页签拼成一张卡（D72，UI-117） */}
      {view !== 'sales' && (
        <FilterCard
          instant
          onSearch={() =>
            leave(() => {
              setSearch(keyword.trim());
              setDoneLimit(LOAD_STEP);
            })
          }
          onReset={() =>
            leave(() => {
              setKeyword('');
              setSearch('');
              setDoneLimit(LOAD_STEP);
            })
          }
        >
          <FilterField label="关键词" span={2} help={HELP.keyword}>
            <Input
              allowClear
              prefix={<Search size={16} />}
              placeholder="任务编号、询盘编号、型号"
              aria-label="搜索询价任务"
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                if (!e.target.value) {
                  leave(() => {
                    setSearch('');
                    setDoneLimit(LOAD_STEP);
                  });
                }
              }}
              onPressEnter={() =>
                leave(() => {
                  setSearch(keyword.trim());
                  setDoneLimit(LOAD_STEP);
                })
              }
            />
          </FilterField>
        </FilterCard>
      )}
      <div
        style={{
          display: 'grid',
          // 没有任务时右边没有详情，空状态占整行，不挤在 340 的左栏里（UI-117）
          gridTemplateColumns:
            wide && view !== 'sales' && (tasks?.length ?? 0) > 0
              ? '340px minmax(0, 1fr)'
              : 'minmax(0, 1fr)',
          gap: 20,
          alignItems: 'start',
        }}
      >
        <div style={{ display: 'grid', gap: 10 }}>
          {view === 'sales' ? (
            <SalesPending
              onChanged={loadList}
              onViewPending={() => {
                setView('pending');
                setDone(false);
              }}
            />
          ) : !tasks ? (
            <Skeleton active />
          ) : tasks.length === 0 ? (
            <Card>
              <EmptyHint
                title={
                  search
                    ? `没有找到「${search}」相关的任务`
                    : done
                      ? '还没有回价完成的任务'
                      : view === 'reviewing'
                        ? '没有审核中的任务'
                        : allHandled
                          ? '任务都处理完了'
                          : '没有待处理的任务'
                }
                description={
                  done
                    ? undefined
                    : view === 'reviewing'
                      ? '型号都提交后等采购负责人审核的任务在这里，全部通过后进入已回价。'
                      : '采购负责人分配给你的任务会出现在这里。'
                }
                // 做过回价、待处理清空了：按「都已处理」显示，不用「还没有数据」的图标（UI-139 C5）
                kind={search ? 'noResult' : allHandled ? 'done' : undefined}
                // 有搜索给「清空搜索」；待处理为空时给去处理的出口：先待认领，再已回价（UI-139 C5）
                {...(search
                  ? {
                      secondaryText: '清空搜索',
                      onSecondary: () =>
                        leave(() => {
                          setKeyword('');
                          setSearch('');
                          setDoneLimit(LOAD_STEP);
                        }),
                    }
                  : view === 'pending' && salesTotal > 0
                    ? {
                        secondaryText: `去认领 · ${salesTotal}`,
                        onSecondary: () => leave(() => setView('sales')),
                      }
                    : view === 'pending' && counts.done > 0
                      ? {
                          secondaryText: '看已回价',
                          onSecondary: () =>
                            leave(() => {
                              setView('done');
                              setDone(true);
                            }),
                        }
                      : {})}
              />
            </Card>
          ) : (
            tasks.map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() =>
                  t.id !== activeId && leave(() => setActiveId(t.id))
                }
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  padding: 16,
                  borderRadius: 16,
                  ...choiceCard(palette, t.id === activeId),
                  display: 'grid',
                  gap: 6,
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ color: palette.ink, fontWeight: 600 }}>
                    {t.taskCode}
                  </span>
                  <LevelPill value={t.level} />
                  {t.urgent && <Pill tone="red">紧急</Pill>}
                  {t.timeout && (
                    <span style={{ marginLeft: 'auto' }}>
                      <Pill tone="red">超时</Pill>
                    </span>
                  )}
                </span>
                <span style={{ color: palette.ink }}>
                  {t.brand}
                  {t.category ? ` · ${t.category}` : ''}
                </span>
                <CustomerBrief
                  customerType={t.customerType}
                  customerName={t.customerName}
                />
                <span
                  style={{ display: 'flex', fontSize: 12, color: palette.mute }}
                >
                  {t.pendingReviewCount
                    ? `待审核 ${t.pendingReviewCount}${t.reviewing ? '' : ` · 待填 ${Math.max(0, t.itemCount - t.filledCount)}`}`
                    : `已填 ${t.filledCount}/${t.itemCount}`}
                  {!!t.rejectedCount && (
                    <span style={{ marginLeft: 8 }}>
                      <CellAlert>被退回 {t.rejectedCount}</CellAlert>
                    </span>
                  )}
                  <span
                    style={{
                      marginLeft: 'auto',
                      color: t.timeout ? palette.redInk : palette.mute,
                    }}
                  >
                    {t.shared ? '比价任务 · ' : ''}
                    {t.remainingMinutes == null
                      ? ''
                      : t.remainingMinutes < 0
                        ? `已超时 ${formatMinutes(t.remainingMinutes)}`
                        : `还剩 ${formatMinutes(t.remainingMinutes)}`}
                  </span>
                </span>
                {t.updateTime && (
                  <span style={{ fontSize: 12, color: palette.faint }}>
                    更新 {dayjs(t.updateTime).format('MM-DD HH:mm')}
                  </span>
                )}
              </button>
            ))
          )}
          {view === 'done' && tasks && (
            <LoadMore
              shown={tasks.length}
              total={counts.done}
              loading={doneMore}
              onMore={() => {
                setDoneMore(true);
                setDoneLimit((n) => n + LOAD_STEP);
              }}
            />
          )}
        </div>

        {view === 'sales' ? null : !detail ? (
          tasks && tasks.length > 0 ? (
            <Skeleton active paragraph={{ rows: 10 }} />
          ) : null
        ) : (
          <div
            style={{
              display: 'grid',
              // 列宽固定为容器宽度，报价表在卡片内横向滚动，不撑开整页
              gridTemplateColumns: 'minmax(0, 1fr)',
              gap: 16,
              minWidth: 0,
            }}
          >
            {/* 往下滚动时任务标题与保存、提交按钮固定在顶部 */}
            <Card
              style={{
                padding: 20,
                position: 'sticky',
                // 紧贴顶栏（60）与标签栏（44）下方
                top: 104,
                zIndex: 5,
                boxShadow: token.boxShadowTertiary,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{ fontSize: 16, fontWeight: 600, color: palette.ink }}
                >
                  {detail.task.taskCode} · {detail.task.brand}
                  {detail.task.category ? ` · ${detail.task.category}` : ''}
                </span>
                <LevelPill value={detail.task.level} />
                {detail.task.urgent && (
                  <Pill tone="red">
                    <Flame size="1em" /> 紧急
                  </Pill>
                )}
                {reviewingView && <Pill tone="cyan">审核中</Pill>}
                <CustomerBrief
                  customerType={detail.task.customerType}
                  customerName={detail.task.customerName}
                />
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                  {editable && (
                    <Button
                      size="small"
                      icon={<ClipboardList size="1em" />}
                      onClick={() => setPasteOpen(true)}
                    >
                      粘贴报价
                    </Button>
                  )}
                  {detail.items.length > 0 && (
                    <Space.Compact size="small">
                      <Button
                        icon={<Copy size="1em" />}
                        onClick={() => copyTaskScript(false)}
                      >
                        复制全部话术
                      </Button>
                      <Dropdown
                        trigger={['click']}
                        placement="bottomRight"
                        menu={{
                          items: [
                            {
                              key: 'all',
                              label: `复制全部话术（${detail.items.length} 个型号）`,
                            },
                            {
                              key: 'pending',
                              label: `只复制未回价的型号（${pendingItems(detail.items).length} 个）`,
                              disabled: pendingItems(detail.items).length === 0,
                            },
                          ],
                          onClick: ({ key }) =>
                            copyTaskScript(key === 'pending'),
                        }}
                      >
                        <Button
                          icon={<ChevronDown size="1em" />}
                          aria-label="复制话术的更多选项"
                        />
                      </Dropdown>
                    </Space.Compact>
                  )}
                  {(!done || editable) &&
                    detail.items.some((i) => !i.locked) &&
                    !reviewingView && (
                      <Button
                        size="small"
                        icon={<Undo2 size="1em" />}
                        onClick={() => {
                          openReturn(detail.task);
                        }}
                      >
                        退回
                      </Button>
                    )}
                  {editable && !done && !reviewingView && (
                    <Button
                      size="small"
                      loading={busy}
                      onClick={() => save(false)}
                    >
                      保存草稿
                    </Button>
                  )}
                  {editable && done && (
                    <Button
                      size="small"
                      icon={<Undo2 size="1em" />}
                      loading={busy}
                      onClick={withdraw}
                    >
                      撤回回价
                    </Button>
                  )}
                  {editable && (
                    <Button
                      size="small"
                      type="primary"
                      icon={<Send size="1em" />}
                      loading={busy}
                      onClick={() => save(true)}
                    >
                      {done || reviewingView ? '保存修改' : '提交回价'}
                    </Button>
                  )}
                </span>
              </div>
              <div style={{ color: palette.mute, fontSize: 12, marginTop: 8 }}>
                业务员 {detail.task.salesName || '—'}
                {detail.task.quoteDeadline
                  ? ` · 报价截止 ${detail.task.quoteDeadline}`
                  : ''}{' '}
                ·{' '}
                {reviewingView
                  ? `${detail.task.itemCount} 个型号都已提交 · 待审核 ${detail.task.pendingReviewCount ?? 0} · 全部通过后进入已回价`
                  : `已填 ${detail.task.filledCount}/${detail.task.itemCount}`}
                {reviewingView || !editable
                  ? ''
                  : review
                    ? ' · 可以部分提交，提交的型号进入待审核，采购负责人审核通过后业务员才能看到；审核通过后仍可修改，修改后重新审核'
                    : ' · 可以部分提交，已提交的型号会立刻计入回价；型号报给客户前都可以修改，修改会留痕'}
              </div>
            </Card>

            {!editable && (
              <Callout>
                {detail.items.some((i) => i.supplementAllowed)
                  ? '型号都已报给客户，原来的回价不能改；找到新渠道可以补充'
                  : '回价只能查看：询盘已取消，或型号都已报给客户'}
                {detail.items.some((i) => i.photoEditable) &&
                  '；实物图仍可上传'}
              </Callout>
            )}
            {detail.task.returnReasonLabel &&
              detail.items.some((i) => i.quoteStatus === 1) && (
                <Callout>{`${detail.task.returnedByName ?? ''}转来 · 原因：${detail.task.returnReasonLabel}${detail.task.returnNote ? ` · ${detail.task.returnNote}` : ''}`}</Callout>
              )}
            {plates.unmatched}
            {detail.items.length > 1 && (
              <Segmented
                aria-label="型号筛选"
                style={{ justifySelf: 'start' }}
                value={itemFilter}
                onChange={(v) => setItemFilter(v as ItemFilter)}
                options={[
                  { value: 'all', label: `全部 ${detail.items.length}` },
                  ...(['pending', 'draft', 'submitted'] as const).map((k) => ({
                    value: k,
                    label: `${ITEM_FILTER_LABEL[k]} ${detail.items.filter((i) => itemFilterOf(i.quotes) === k).length}`,
                  })),
                ]}
              />
            )}
            {visibleItems.length === 0 && (
              <Card>
                <EmptyHint
                  title={`没有${ITEM_FILTER_LABEL[itemFilter]}的型号`}
                />
              </Card>
            )}
            {visibleItems.map((it) => {
              const s = state[it.id];
              if (!s) return null;
              // 型号已报给客户后只读，同一任务里其他型号仍可修改
              const itemEditable = editable && !it.locked;
              const voided = it.quotes.filter((q) => q.status === 4);
              const rv = it.reviewStatus
                ? REVIEW_PILL[it.reviewStatus]
                : undefined;
              const diff = DIFFICULTY_OPTIONS.find(
                (d) => d.value === it.difficulty,
              )?.label;
              return (
                <Card key={it.id} style={{ padding: 20 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 16,
                        fontWeight: 600,
                        color: palette.ink,
                      }}
                    >
                      {it.model}
                    </span>
                    {it.orderCode && (
                      <span style={{ color: palette.mute, fontSize: 12 }}>
                        订货号 {it.orderCode}
                      </span>
                    )}
                    <span style={{ color: palette.sub }}>
                      {it.quantity} {it.unit}
                    </span>
                    {it.locked && (
                      <Pill tone="indigo">已报给客户，回价只读</Pill>
                    )}
                    {handedOver && it.quoteStatus === 1 && (
                      <Pill tone="orange">需要找</Pill>
                    )}
                    {handedOver && it.quoteStatus !== 1 && !it.locked && (
                      <Pill tone="mute">不需要找，可补充报价</Pill>
                    )}
                    {it.archiveStatus === 3 && !s.actualModel.trim() && (
                      <Pill tone="orange">待回填真实型号</Pill>
                    )}
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        color: palette.sub,
                        fontSize: 12,
                      }}
                    >
                      生产状态
                      <Select
                        size="small"
                        aria-label="生产状态"
                        style={{ width: 84 }}
                        value={s.lifecycle}
                        disabled={!itemEditable}
                        options={lifecycleOptions}
                        onChange={(v) => patchItem(it.id, { lifecycle: v })}
                      />
                      {s.lifecycle === LIFECYCLE_DISCONTINUED && (
                        <Input
                          size="small"
                          style={{ width: 160 }}
                          placeholder="替代型号（选填）"
                          maxLength={128}
                          value={s.replacementModel}
                          onChange={(e) =>
                            patchItem(it.id, {
                              replacementModel: e.target.value,
                            })
                          }
                        />
                      )}
                      <span
                        style={{
                          marginLeft: 6,
                          color:
                            it.archiveStatus === 3 ? palette.orange : undefined,
                          fontWeight: it.archiveStatus === 3 ? 600 : undefined,
                        }}
                      >
                        真实型号
                      </span>
                      <Input
                        size="small"
                        style={{ width: 180 }}
                        placeholder={
                          it.archiveStatus === 3
                            ? '询盘写的不是型号，填问到的型号'
                            : '不同时填写，如型号写错'
                        }
                        maxLength={128}
                        disabled={!editable}
                        status={
                          it.archiveStatus === 3 && !s.actualModel.trim()
                            ? 'warning'
                            : undefined
                        }
                        value={s.actualModel}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            [it.id]: {
                              ...prev[it.id],
                              actualModel: e.target.value,
                            },
                          }))
                        }
                        onBlur={() => saveActualModel(it.id)}
                        onPressEnter={() => saveActualModel(it.id)}
                        aria-label={`${it.model} 真实型号`}
                      />
                      {it.actualModel && it.actualModelBy && (
                        <ChangeStamp
                          by={it.actualModelBy}
                          at={it.actualModelAt}
                          style={{ fontSize: 12 }}
                        />
                      )}
                    </span>
                    {it.difficulty > 0 && (
                      <span style={{ color: palette.mute, fontSize: 12 }}>
                        难度 {diff}
                      </span>
                    )}
                    {rv && !it.locked && (
                      <Pill tone={rv.tone} dot>
                        {rv.label}
                      </Pill>
                    )}
                    {s.dirty && itemEditable ? (
                      <span
                        style={{
                          marginLeft: 'auto',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span style={{ color: palette.orange, fontSize: 12 }}>
                          ● 未保存
                        </span>
                        <Button
                          size="small"
                          type="primary"
                          loading={busy}
                          onClick={() => save(s.submittedBase, it.id)}
                        >
                          {s.submittedBase ? '保存修改' : '保存草稿'}
                        </Button>
                      </span>
                    ) : (
                      <span style={{ marginLeft: 'auto' }} />
                    )}
                    {itemEditable && (
                      <Checkbox
                        checked={s.noStock}
                        onChange={(e) =>
                          patchItem(it.id, { noStock: e.target.checked })
                        }
                      >
                        无货
                      </Checkbox>
                    )}
                  </div>
                  {!it.locked && it.reviewStatus === 3 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        marginTop: 12,
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: palette.orangeSoft,
                        color: palette.orange,
                        fontSize: 13,
                      }}
                    >
                      <Undo2 size="1em" />
                      <span style={{ flex: 1 }}>被退回：{it.reviewNote}</span>
                      <span style={{ color: palette.mute, fontSize: 12 }}>
                        {it.reviewedByName}
                        {it.reviewedAt
                          ? ` · ${dayjs(it.reviewedAt).format('MM-DD HH:mm')}`
                          : ''}
                      </span>
                    </div>
                  )}
                  {!it.locked && it.reviewStatus === 1 && (
                    <div
                      style={{
                        color: palette.mute,
                        fontSize: 12,
                        marginTop: 6,
                      }}
                    >
                      已提交，等待采购负责人审核；审核前业务员看不到。仍可修改，修改后重新提交。
                    </div>
                  )}
                  {!it.locked && it.reviewStatus === 2 && (
                    <div
                      style={{
                        color: palette.mute,
                        fontSize: 12,
                        marginTop: 6,
                      }}
                    >
                      {it.reviewedByName ? `${it.reviewedByName} ` : ''}
                      审核通过，业务员已能看到。修改后重新进入审核，审核通过前业务员仍看到当前价格。
                    </div>
                  )}
                  {(it.previous?.length ?? 0) > 0 && (
                    <div style={{ display: 'grid', gap: 4, marginTop: 10 }}>
                      <span style={{ color: palette.sub, fontSize: 12 }}>
                        之前的记录
                      </span>
                      {it.previous?.map((p, i) => (
                        <div
                          // biome-ignore lint/suspicious/noArrayIndexKey: 只读列表，顺序不变
                          key={i}
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: 12,
                            padding: '6px 10px',
                            borderRadius: 8,
                            background: palette.inset,
                            color: palette.sub,
                            fontSize: 12,
                          }}
                        >
                          <span>{p.quotedByName ?? '—'}</span>
                          {p.draft && <Pill tone="orange">未提交</Pill>}
                          {p.noStock ? (
                            <Pill tone="red">
                              {p.noStockReasonName
                                ? `无货 · ${p.noStockReasonName}`
                                : '无货'}
                            </Pill>
                          ) : (
                            <Pill tone="green">有价</Pill>
                          )}
                          {!p.noStock && <span>{channelLabel(p.channel)}</span>}
                          {p.shopName && <span>{p.shopName}</span>}
                          {p.unitPriceCny != null && (
                            <span
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              {formatAmount(
                                p.unitPriceCny,
                                p.currencyCode ?? 'CNY',
                              )}
                            </span>
                          )}
                          {p.note && (
                            <span style={{ color: palette.mute }}>
                              {p.note}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {it.description && (
                    <div
                      style={{
                        color: palette.mute,
                        fontSize: 12,
                        marginTop: 6,
                      }}
                    >
                      {it.description}
                    </div>
                  )}
                  <ItemRemarkText text={it.itemRemark} />
                  {plates.forItem(it.id, it.model)}
                  {activeId && <ItemHistory taskId={activeId} item={it} />}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: palette.inset,
                      margin: '12px 0',
                    }}
                  >
                    <span style={{ color: palette.sub, fontSize: 13, flex: 1 }}>
                      {it.inquiryScript}
                    </span>
                    <Button
                      size="small"
                      icon={<Copy size="1em" />}
                      onClick={() => copy(it.inquiryScript)}
                    >
                      复制话术
                    </Button>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      marginBottom: 12,
                    }}
                  >
                    <span style={{ color: palette.mute, fontSize: 12 }}>
                      货源直达
                    </span>
                    {it.searchKeywords.slice(0, 3).flatMap((kw, i) =>
                      searchLinks(kw).map((l) => (
                        <a
                          key={`${kw}-${l.platform}`}
                          href={l.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 10px',
                            borderRadius: 12,
                            background: palette.neutralSoft,
                            fontSize: 12,
                          }}
                        >
                          <ExternalLink size="1em" /> {l.platform} ·{' '}
                          {i === 0 ? '精确型号' : kw}
                        </a>
                      )),
                    )}
                  </div>

                  {(!itemEditable || !s.submittedBase) && (
                    <SubmittedQuotes
                      item={it}
                      review={review}
                      onRemove={(q) => removeSupplement(it, q)}
                      onAdd={() => setAdding(it)}
                    />
                  )}
                  {voided.length > 0 && (
                    <div style={{ display: 'grid', gap: 4, marginBottom: 12 }}>
                      {voided.map((q) => (
                        <span
                          key={q.id}
                          style={{ color: palette.mute, fontSize: 12 }}
                        >
                          <Pill tone="mute">已作废</Pill>{' '}
                          {formatAmount(q.unitPrice)} {channelLabel(q.channel)}{' '}
                          · {q.shopName || '—'}
                          {q.reviewNote ? `：${q.reviewNote}` : ''}
                        </span>
                      ))}
                    </div>
                  )}

                  {!itemEditable ? null : s.noStock ? (
                    <div
                      style={{
                        display: 'grid',
                        // lint-ui-ignore doc-columns: 行内回价表单的输入区与说明并排，不是单据详情两栏
                        gridTemplateColumns: 'minmax(0, 1fr) 340px',
                        gap: 20,
                        alignItems: 'start',
                      }}
                    >
                      <div style={{ display: 'grid', gap: 8 }}>
                        <Select
                          placeholder="无货原因（必选）"
                          aria-label="无货原因"
                          value={s.noStockReason}
                          options={noStockReasons.options}
                          status={s.noStockReason ? undefined : 'warning'}
                          style={{ maxWidth: 320 }}
                          onChange={(v) =>
                            patchItem(it.id, { noStockReason: v })
                          }
                        />
                        <Input
                          placeholder="说明（选填），如：代理商确认已停产，替代型号 …"
                          value={s.noStockNote}
                          maxLength={300}
                          onChange={(e) =>
                            patchItem(it.id, { noStockNote: e.target.value })
                          }
                        />
                      </div>
                      <div style={{ display: 'grid', gap: 6 }}>
                        <span style={{ color: palette.mute, fontSize: 12 }}>
                          附件 {s.noStockFiles.length} / {QUOTE_MAX_FILES}
                        </span>
                        <QuoteAttachments
                          value={s.noStockFiles}
                          onChange={(list) =>
                            patchItem(it.id, { noStockFiles: list })
                          }
                        />
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: 12 }}>
                      {s.drafts.map((d, idx) => (
                        <QuoteEntryCard
                          key={d.key}
                          value={d}
                          recommendable={!review}
                          onChange={(p) => patchEntry(it.id, d.key, p)}
                          onRemove={() => removeEntry(it.id, d.key, idx)}
                        />
                      ))}
                      <Button
                        block
                        type="dashed"
                        icon={<Plus size="1em" />}
                        onClick={() =>
                          patchItem(it.id, {
                            drafts: [...s.drafts, newEntry()],
                          })
                        }
                      >
                        再加一条报价
                      </Button>
                      {!review &&
                        s.drafts.length > 1 &&
                        !s.drafts.some((x) => x.recommended) && (
                          <span style={{ color: palette.mute, fontSize: 12 }}>
                            没有标推荐时，按全新原装里最低价自动推荐
                          </span>
                        )}
                    </div>
                  )}
                  <ItemPhotos
                    taskId={detail.task.id}
                    itemId={it.id}
                    model={it.model}
                    photos={it.photos ?? []}
                    editable={it.photoEditable}
                    onChange={(update) =>
                      setDetail((d) =>
                        d
                          ? {
                              ...d,
                              items: d.items.map((x) =>
                                x.id === it.id
                                  ? { ...x, photos: update(x.photos ?? []) }
                                  : x,
                              ),
                            }
                          : d,
                      )
                    }
                  />
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <ReturnModal
        taskId={returnTaskId}
        title={returnTitle}
        selfSourcing={returnSelf}
        onClose={closeReturn}
        onDone={async () => {
          setReturnTaskId(undefined);
          setActiveId(undefined);
          await loadList();
        }}
      />

      {plates.node}
      {detail && (
        <SupplementModal
          taskId={detail.task.id}
          item={adding}
          review={review}
          onClose={() => setAdding(undefined)}
          onDone={() => {
            setAdding(undefined);
            loadDetail(detail.task.id, true);
            loadList();
          }}
        />
      )}
      {detail && (
        <PasteQuoteModal
          open={pasteOpen}
          taskId={detail.task.id}
          taskCode={detail.task.taskCode}
          items={detail.items.map((i) => ({
            id: i.id,
            model: i.model,
            locked: i.locked,
          }))}
          carry={pasteCarry}
          onClose={closePaste}
          onFill={fillPasted}
          onOpenTask={(c) => {
            setPasteOpen(false);
            leave(() => {
              setPasteCarry(c);
              setActiveId(c.taskId);
            });
          }}
        />
      )}

      <ImportModal
        open={importOpen}
        preview={myTaskApi.importPreview}
        confirm={myTaskApi.importConfirm}
        onClose={() => setImportOpen(false)}
        onDone={() => {
          setImportOpen(false);
          loadList();
          loadDetail(activeId);
        }}
      />
    </div>
  );
};

export default MyTasksPage;
