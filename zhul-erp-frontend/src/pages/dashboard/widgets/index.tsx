import type React from 'react';
import OpportunityCard from '../OpportunityCard';
import OverduePiCard from '../OverduePiCard';
import { blockWidget } from './BlockWidget';
import { RankingsWidget, RevenueHeroWidget, RiskAlertsWidget } from './boss';
import DailyOrdersWidget from './DailyOrders';
import {
  MyInquiryWidget,
  MyPurchaseWidget,
  QuoteStatsWidget,
  QuoteTrendWidget,
} from './purchaser';
import { WarehouseInboundWidget, WarehouseOutboundWidget } from './warehouse';

/**
 * 看板组件注册表：编码与后端 WorkbenchWidget 一致。数据按通用数据块返回的组件只登记标题、统计期间与口径（blockWidget），
 * 模板（后端 workbench_template）里引用编码即可；后端有、前端还没登记的编码直接跳过。
 * 统计期间（如「本月」）显示在标题旁，口径放进帮助图标（help-texts.md「工作台」）；数字可点、带右箭头，不另写「点击进入」。
 */
export const WIDGETS: Record<string, React.FC> = {
  // 通用
  'opportunity-stats': OpportunityCard,
  'overdue-pi': OverduePiCard,
  // 采购员
  'my-inquiry': MyInquiryWidget,
  'quote-stats': QuoteStatsWidget,
  'quote-trend': QuoteTrendWidget,
  'my-purchase': MyPurchaseWidget,
  // 业务员
  'my-todo': blockWidget({ key: 'my-todo', title: '我的待办', todos: true }),
  'my-performance': blockWidget({
    key: 'my-performance',
    title: '我的业绩',
    period: '本月',
    help: '按你的数据范围统计，口径同销售统计',
    group: {},
  }),
  'quote-progress': blockWidget({
    key: 'quote-progress',
    title: '询价进度',
    help: '我的询盘里还在询价的',
    group: {},
  }),
  'my-opportunities': blockWidget({
    key: 'my-opportunities',
    title: '我的商机',
    period: '本月',
    group: {},
  }),
  // 业务负责人
  'team-performance': blockWidget({
    key: 'team-performance',
    title: '团队业绩',
    period: '本月',
    help: '按你的数据范围统计，口径同销售统计',
    more: { link: '/sales/stats' },
  }),
  'follow-ups': blockWidget({
    key: 'follow-ups',
    title: '待跟进',
    todos: true,
  }),
  'sales-compare': blockWidget({
    key: 'sales-compare',
    title: '业务员对比',
    period: '本月',
    help: '按成交额排序',
  }),
  'quote-conversion': blockWidget({
    key: 'quote-conversion',
    title: '报价转化',
    period: '近 6 个月',
    help: '报价单转为 PI 的比例',
  }),
  // 采购负责人
  'sourcing-overview': blockWidget({
    key: 'sourcing-overview',
    title: '询价',
    help: '口径同询价分配',
    more: { link: '/inquiry/sourcing-board' },
  }),
  'buyer-efficiency': blockWidget({
    key: 'buyer-efficiency',
    title: '采购员效率',
    period: '本月',
    help: '口径同询价统计',
    more: { link: '/inquiry/sourcing-stats' },
  }),
  'purchase-execution': blockWidget({
    key: 'purchase-execution',
    title: '采购执行',
    todos: true,
  }),
  'bargain-result': blockWidget({
    key: 'bargain-result',
    title: '砍价成果',
    period: '本月',
    help: '口径同采购订单',
  }),
  payables: blockWidget({
    key: 'payables',
    title: '应付',
    more: { link: '/finance/payables' },
  }),
  // 运营负责人
  'content-pipeline': blockWidget({
    key: 'content-pipeline',
    title: '内容流水线',
    period: '本公司 · 当前',
    flow: true,
  }),
  'platform-progress': blockWidget({
    key: 'platform-progress',
    title: '平台发布进度',
    help: '按发品任务统计',
  }),
  // 半行放 4 张：排成 2×2（原型 I3）
  'media-overview': blockWidget({
    key: 'media-overview',
    title: '素材',
    more: { link: '/operations/media' },
    group: { cols: () => 2 },
  }),
  'monthly-output': blockWidget({ key: 'monthly-output', title: '本月产出' }),
  // 老板
  // 经营概览：有主角卡时去掉成交额排成 2×2，没有时一行 5 张（D28）
  'biz-overview': blockWidget({
    key: 'biz-overview',
    title: '经营概览',
    period: '本月 · 人民币',
    help: '口径同经营统计、利润统计\n成交额、毛利、实收和上月同期比，月初前 5 天只写上月同期的数\n费用按月分摊，和上月全月比',
    group: { cols: (n) => (n <= 4 ? 2 : n) },
    omit: { label: '成交额', whenBoardHas: 'revenue-trend' },
  }),
  cash: blockWidget({
    key: 'cash',
    title: '资金',
    period: '截至今天',
    help: '应收未收与应收管理同口径\n应付未付是全部没付清的应付，含没到期的，供应商欠我们的不抵减\n应付的「累计已逾期」含往月到期没付的，不是本月到期的一部分',
    group: {},
  }),
  'sales-funnel': blockWidget({
    key: 'sales-funnel',
    title: '销售漏斗',
    period: '本月',
    help: '各级是本月各自新增的数量，比例 = 本级 ÷ 上一级；一张询盘可多次报价，比例超过 100% 时不显示',
    emptyAction: { label: '登记商机', link: '/crm/opportunities' },
  }),
  'revenue-trend': RevenueHeroWidget,
  'daily-orders': DailyOrdersWidget,
  'risk-alerts': RiskAlertsWidget,
  rankings: RankingsWidget,
  // 仓库（原型 K1，openspec warehouse-workbench）：仓库待办一行 → 近 30 天入库 | 近 30 天出库
  'warehouse-todo': blockWidget({
    key: 'warehouse-todo',
    title: '仓库待办',
    todos: true,
    noTotal: true,
    todoGrid: true,
  }),
  'warehouse-inbound': WarehouseInboundWidget,
  'warehouse-outbound': WarehouseOutboundWidget,
};
