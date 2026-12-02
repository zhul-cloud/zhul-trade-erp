import type { CurrentUser } from '@/services/zhul/auth';
import { isPlatformAccount } from '@/utils/platform';

export default function access(initialState: {
  currentUser?: CurrentUser & { permissions?: string[] };
}) {
  const { currentUser } = initialState || {};
  const isAdmin = currentUser?.access === 'admin';
  const perms = new Set(currentUser?.permissions || []);

  // permissions 数组现在由后端统一算好（平台超管/租户套餐/角色三层限制都已经算进去），
  // 前端不再对 admin 账号做直通——否则租户套餐没勾的菜单，管理员账号照样能在前端看到，
  // 跟服务端接口的实际拦截结果不一致。isAdmin 只用来做"管理员/成员"这类纯展示文案。
  const can = (key: string) => perms.has(key);
  // 商品主数据是平台共享数据：写按钮除了权限码，还要求平台账号（服务端同样会校验）
  const platform = isPlatformAccount();
  // 父级路由（/inquiry、/system 等）只是把页面路径归在一起，侧边栏分组由后端菜单决定、和路径前缀无关；
  // 父级路由的 access 取「任一子页面可访问」，否则只有某个子页面权限的人会被父级路由拦掉
  const any = (...keys: string[]) => keys.some(can);
  const canWrite = (key: string) => platform && can(key);

  return {
    canAdmin: isAdmin,
    // 菜单级
    dashboard: can('/dashboard'),
    inquiryMenu: any(
      '/inquiry/customer-inquiries',
      '/inquiry/sourcing-board',
      '/inquiry/my-tasks',
      '/inquiry/price-history',
      '/inquiry/sourcing-stats',
    ),
    // 商机管理：crmMenu 是两个子菜单任一为真，供 /crm 父路由的 access 用
    crmOpportunity: can('/crm/opportunities'),
    crmOpportunityStats: can('/crm/opportunity-stats'),
    crmMenu: can('/crm/opportunities') || can('/crm/opportunity-stats'),
    inquiryCustomerInquiry: can('/inquiry/customer-inquiries'),
    inquirySourcingBoard: can('/inquiry/sourcing-board'),
    inquiryMyTasks: can('/inquiry/my-tasks'),
    inquiryPriceHistory: can('/inquiry/price-history'),
    inquirySourcingStats: can('/inquiry/sourcing-stats'),
    // 按钮级 - 询价协作
    'inquiry:task:assign': can('inquiry:task:assign'),
    'inquiry:rule:edit': can('inquiry:rule:edit'),
    'inquiry:import:proxy': can('inquiry:import:proxy'),
    'inquiry:supplier:view': can('inquiry:supplier:view'),
    'inquiry:quote:review': can('inquiry:quote:review'),
    'inquiry:customer:delete': can('inquiry:customer:delete'),
    // 报价中心
    quotationMenu: any('/quotation/quotations', '/quotation/pricing'),
    quotationList: can('/quotation/quotations'),
    quotationPricing: can('/quotation/pricing'),
    'quotation:pricing:edit': can('quotation:pricing:edit'),
    // 销售管理
    salesMenu: any(
      '/sales/followup',
      '/sales/pi',
      '/sales/orders',
      '/sales/returns',
      '/sales/stats',
    ),
    salesFollowup: can('/sales/followup'),
    'crm:followup:record': can('crm:followup:record'),
    'crm:followup:team': can('crm:followup:team'),
    // 采购订单
    purchaseMenu: any(
      '/purchase/requirements',
      '/purchase/orders',
      '/purchase/shipments',
      '/purchase/returns',
      '/purchase/bargain-stats',
    ),
    purchaseRequirements: can('/purchase/requirements'),
    purchaseOrders: can('/purchase/orders'),
    purchaseShipments: can('/purchase/shipments'),
    // 发货单详情：采购订单的采购员、仓库收货也能打开（数据权限由后端按采购员控制）
    shipmentDetail: any(
      '/purchase/shipments',
      '/purchase/orders',
      '/warehouse/receipts',
    ),
    purchaseReturns: can('/purchase/returns'),
    'purchase:purchase-return:edit': can('purchase:purchase-return:edit'),
    purchaseBargainStats: can('/purchase/bargain-stats'),
    'purchase:shipment:create': can('purchase:shipment:create'),
    'purchase:discrepancy:handle': can('purchase:discrepancy:handle'),
    // 供应链管理
    supplyMenu: any('/supply-chain/followup', '/supply-chain/coverage'),
    supplyFollowup: can('/supply-chain/followup'),
    supplyCoverage: can('/supply-chain/coverage'),
    'supply:followup:edit': can('supply:followup:edit'),
    'supply:followup:team': can('supply:followup:team'),
    'supply:project:edit': can('supply:project:edit'),
    'supply:coverage:edit': can('supply:coverage:edit'),
    'supply:dev:edit': can('supply:dev:edit'),
    // 仓库管理
    warehouseMenu: any(
      '/warehouse/receipts',
      '/warehouse/outbounds',
      '/warehouse/returns',
      '/warehouse/other-outbounds',
      '/warehouse/stocks',
      '/warehouse/moves',
      '/warehouse/ledger',
      '/warehouse/warehouses',
      '/warehouse/shoots',
    ),
    warehouseReceipts: can('/warehouse/receipts'),
    warehouseOutbounds: can('/warehouse/outbounds'),
    // 采购入库单详情：发货跟踪、采购订单也能从关联单据打开
    receiptDetail: any(
      '/warehouse/receipts',
      '/purchase/shipments',
      '/purchase/orders',
    ),
    // 销售出库单详情：业务员从销售订单打开（按订单业务员），仓库看全部
    outboundDetail: any('/warehouse/outbounds', '/sales/orders'),
    'warehouse:outbound:pack': can('warehouse:outbound:pack'),
    // 库存（openspec inventory-foundation）
    warehouseOtherOutbounds: can('/warehouse/other-outbounds'),
    warehouseStocks: can('/warehouse/stocks'),
    warehouseMoves: can('/warehouse/moves'),
    warehouseLedger: can('/warehouse/ledger'),
    warehouseArchive: can('/warehouse/warehouses'),
    'inventory:other-outbound:edit': can('inventory:other-outbound:edit'),
    'inventory:other-outbound:void': can('inventory:other-outbound:void'),
    'inventory:return-to-supplier': can('inventory:return-to-supplier'),
    'inventory:warehouse:edit': can('inventory:warehouse:edit'),
    warehouseReturns: can('/warehouse/returns'),
    // 退货入库单详情：售后、销售退货也能从关联单据打开查看
    returnReceiptDetail: any(
      '/warehouse/returns',
      '/sales/returns',
      '/sales/after-sales',
    ),
    'warehouse:return:receive': can('warehouse:return:receive'),
    'purchase:return:dispose': can('purchase:return:dispose'),
    warehouseShoots: can('/warehouse/shoots'),
    'warehouse:receipt:create': can('warehouse:receipt:create'),
    'warehouse:shoot:edit': can('warehouse:shoot:edit'),
    // 物流管理
    logisticsMenu: any(
      '/logistics/shipments',
      '/logistics/statements',
      '/logistics/forwarders',
    ),
    logisticsShipments: can('/logistics/shipments'),
    logisticsStatements: can('/logistics/statements'),
    logisticsForwarders: can('/logistics/forwarders'),
    'logistics:shipment:edit': can('logistics:shipment:edit'),
    'logistics:statement:edit': can('logistics:statement:edit'),
    'logistics:forwarder:add': can('logistics:forwarder:add'),
    'logistics:forwarder:edit': can('logistics:forwarder:edit'),
    'logistics:forwarder:status': can('logistics:forwarder:status'),
    'sales:order:ship-notice': can('sales:order:ship-notice'),
    'purchase:requirement:split': can('purchase:requirement:split'),
    'purchase:requirement:delete': can('purchase:requirement:delete'),
    'purchase:requirement:assign': can('purchase:requirement:assign'),
    'purchase:order:create': can('purchase:order:create'),
    'purchase:order:cancel': can('purchase:order:cancel'),
    // 财务管理
    financeMenu: any(
      '/finance/receivables',
      '/finance/receipts',
      '/finance/refunds',
      '/finance/fx-settlements',
      '/finance/payables',
      '/finance/payments',
      '/finance/reimbursements',
      '/finance/expenses',
      '/finance/other-incomes',
      '/finance/profit-stats',
      '/finance/operating-report',
      '/finance/cost-adjustments',
      '/finance/periods',
      '/finance/vouchers',
    ),
    financeRefunds: can('/finance/refunds'),
    financeCredits: can('/finance/credits'),
    financeOtherIncomes: can('/finance/other-incomes'),
    financeOperatingReport: can('/finance/operating-report'),
    // 库存成本（openspec inventory-costing）
    financeCostAdjustments: can('/finance/cost-adjustments'),
    financePeriods: can('/finance/periods'),
    'inventory:period:close': can('inventory:period:close'),
    'inventory:period:reopen': can('inventory:period:reopen'),
    // 业务凭证（openspec inventory-vouchers）
    financeVouchers: can('/finance/vouchers'),
    'finance:voucher:export': can('finance:voucher:export'),
    'finance:voucher:account': can('finance:voucher:account'),
    'finance:refund:edit': can('finance:refund:edit'),
    'finance:refund-request:approve': can('finance:refund-request:approve'),
    'finance:credit:adjust': can('finance:credit:adjust'),
    'finance:income:edit': can('finance:income:edit'),
    financeProfitStats: can('/finance/profit-stats'),
    financeReimbursements: can('/finance/reimbursements'),
    financeExpenses: can('/finance/expenses'),
    'finance:reimburse:pay': can('finance:reimburse:pay'),
    'finance:expense:edit': can('finance:expense:edit'),
    financeReceipts: can('/finance/receipts'),
    financeReceivables: can('/finance/receivables'),
    // 收付退单据详情（change finance-cash-docs）：业务员、采购员从 PI、订单只读打开自己范围内的
    receiptDocDetail: any('/finance/receipts', '/sales/pi', '/sales/orders'),
    refundDetail: any('/finance/refunds', '/sales/orders'),
    paymentDetail: any('/finance/payments', '/purchase/orders'),
    payableDetail: any('/finance/payables', '/finance/payments'),
    financeFxSettlements: can('/finance/fx-settlements'),
    'finance:fx:settle': can('finance:fx:settle'),
    financePartTime: can('/finance/part-time-settlements'),
    'finance:part-time:settle': can('finance:part-time:settle'),
    financePayables: can('/finance/payables'),
    financePayments: can('/finance/payments'),
    'finance:payment:register': can('finance:payment:register'),
    'finance:payment:advance': can('finance:payment:advance'),
    salesPi: can('/sales/pi'),
    salesOrders: can('/sales/orders'),
    salesAfterSales: can('/sales/after-sales'),
    salesReturns: can('/sales/returns'),
    // 销售退货单详情：售后单页面也能打开
    salesReturnDetail: any('/sales/returns', '/sales/after-sales'),
    // 退款申请详情：申请人（售后、订单）与财务都能打开
    refundRequestDetail: any(
      '/finance/refunds',
      '/sales/after-sales',
      '/sales/orders',
    ),
    salesStats: can('/sales/stats'),
    'sales:pi:receipt-slip': can('sales:pi:receipt-slip'),
    'sales:pi:platform-receipt': can('sales:pi:platform-receipt'),
    'sales:pi:claim-receipt': can('sales:pi:claim-receipt'),
    'sales:pi:receipt-confirm': can('sales:pi:receipt-confirm'),
    'sales:order:create': can('sales:order:create'),
    'sales:order:progress': can('sales:order:progress'),
    'sales:order:attachment': can('sales:order:attachment'),
    'sales:order:fee-edit': can('sales:order:fee-edit'),
    'sales:order:delete': can('sales:order:delete'),
    systemGroup: any(
      '/system/user',
      '/system/role',
      '/system/menu',
      '/system/dept',
      '/system/position',
      '/system/dict',
      '/system/config',
      '/system/exchange-rate',
      '/system/document-template',
      '/system/bank-account',
      '/system/document-numbering',
      '/system/transit-times',
      '/system/country-profiles',
      '/system/ai-settings',
      '/system/log/operate',
      '/system/log/login',
    ),
    systemUser: can('/system/user'),
    systemRole: can('/system/role'),
    systemMenu: can('/system/menu'),
    systemDept: can('/system/dept'),
    systemPosition: can('/system/position'),
    systemDict: can('/system/dict'),
    systemConfig: can('/system/config'),
    systemExchangeRate: can('/system/exchange-rate'),
    systemDocumentTemplate: can('/system/document-template'),
    systemBankAccount: can('/system/bank-account'),
    systemDocumentNumbering: can('/system/document-numbering'),
    systemTransitTimes: can('/system/transit-times'),
    'system:transit-time:edit': can('system:transit-time:edit'),
    systemNotificationReceivers: can('/system/notification-receivers'),
    'system:notification-receiver:edit': can(
      'system:notification-receiver:edit',
    ),
    systemCountryProfiles: can('/system/country-profiles'),
    systemAiSettings: can('/system/ai-settings'),
    'system:ai-config:edit': can('system:ai-config:edit'),
    'system:document-numbering:edit': can('system:document-numbering:edit'),
    'system:bank-account:edit': can('system:bank-account:edit'),
    'system:exchange-rate:edit': can('system:exchange-rate:edit'),
    'system:document-template:edit': can('system:document-template:edit'),
    systemLogOperate: can('/system/log/operate'),
    systemLogLogin: can('/system/log/login'),
    // 租户/套餐管理入口本身也要求平台账号：admin_flag=1 对任何租户管理员都成立，
    // 光靠 can() 区分不出"平台超管"和"租户内超管"，得再叠加 isPlatformAccount()
    tenantList: canWrite('/tenant/list'),
    tenantMenu: canWrite('/tenant/list') || canWrite('/tenant/package'),
    tenantPackage: canWrite('/tenant/package'),
    productBrand: can('/product/brands'),
    productCategory: can('/product/categories'),
    productSeries: can('/product/series'),
    productList: can('/product/products'),
    productCandidates: can('/product/candidates'),
    productFactTasks: can('/product/fact-tasks'),
    'product:content:edit': can('product:content:edit'),
    operationsProducts: can('/operations/products'),
    operationsMedia: can('/operations/media'),
    operationsListings: can('/operations/listings'),
    operationsVideos: can('/operations/videos'),
    operationsIndexTasks: can('/operations/index-tasks'),
    operationsWebsites: can('/operations/websites'),
    operationsMenu:
      can('/operations/products') ||
      can('/operations/listings') ||
      can('/operations/videos') ||
      can('/operations/index-tasks') ||
      can('/operations/websites') ||
      can('/operations/media'),
    'operations:marketing:edit': can('operations:marketing:edit'),
    'operations:video:upload': can('operations:video:upload'),
    'operations:video:review': can('operations:video:review'),
    'media:library:upload': can('media:library:upload'),
    'media:library:edit': can('media:library:edit'),
    'operations:listing:edit': can('operations:listing:edit'),
    'operations:website:edit': can('operations:website:edit'),
    'operations:index:edit': can('operations:index:edit'),
    'operations:website:publish': can('operations:website:publish'),
    'product:candidate:review': can('product:candidate:review'),
    productMenu: any(
      '/product/products',
      '/product/candidates',
      '/product/fact-tasks',
      '/product/brands',
      '/product/categories',
      '/product/series',
    ),
    // 客户管理、供应商管理：目录 access 目前等于列表页，以后加评分页时改成任一子页为真
    customerList: can('/customer/list'),
    customerMenu: can('/customer/list'),
    supplierList: can('/supplier/list'),
    supplierMenu: can('/supplier/list'),
    // 平台账号才有档案完整度、缺项筛选等平台视角
    productPlatform: platform,
    // 按钮级 - 商机
    'crm:opportunity:add': can('crm:opportunity:add'),
    'crm:opportunity:edit': can('crm:opportunity:edit'),
    'crm:opportunity:delete': can('crm:opportunity:delete'),
    // 按钮级 - 用户管理
    'system:user:add': can('system:user:add'),
    'system:user:edit': can('system:user:edit'),
    'system:user:delete': can('system:user:delete'),
    'system:user:resetPwd': can('system:user:resetPwd'),
    'system:user:status': can('system:user:status'),
    // 按钮级 - 角色管理
    'system:role:add': can('system:role:add'),
    'system:role:edit': can('system:role:edit'),
    'system:role:delete': can('system:role:delete'),
    'system:role:assign': can('system:role:assign'),
    // 按钮级 - 菜单管理
    // 菜单是全局配置，只有平台账号能改（服务端同样会校验）
    'system:menu:add': canWrite('system:menu:add'),
    'system:menu:edit': canWrite('system:menu:edit'),
    'system:menu:delete': canWrite('system:menu:delete'),
    // 按钮级 - 部门管理
    'system:dept:add': can('system:dept:add'),
    'system:dept:edit': can('system:dept:edit'),
    'system:dept:delete': can('system:dept:delete'),
    // 按钮级 - 岗位管理
    'system:position:add': can('system:position:add'),
    'system:position:edit': can('system:position:edit'),
    'system:position:delete': can('system:position:delete'),
    // 按钮级 - 字典管理
    'system:dict:add': can('system:dict:add'),
    'system:dict:edit': can('system:dict:edit'),
    'system:dict:delete': can('system:dict:delete'),
    // 按钮级 - 系统设置
    'system:config:add': can('system:config:add'),
    'system:config:edit': can('system:config:edit'),
    'system:config:delete': can('system:config:delete'),
    // 按钮级 - 登录日志
    'system:log:login:forceLogout': can('system:log:login:forceLogout'),
    // 按钮级 - 租户管理（读写都要求平台账号，跟商品主数据一样服务端会再校验一次）
    'tenant:list:add': canWrite('tenant:list:add'),
    'tenant:list:edit': canWrite('tenant:list:edit'),
    'tenant:list:status': canWrite('tenant:list:status'),
    'tenant:list:resetPwd': canWrite('tenant:list:resetPwd'),
    'tenant:list:init': canWrite('tenant:list:init'),
    // 按钮级 - 套餐管理（同上，读写都要求平台账号）
    'tenant:package:add': canWrite('tenant:package:add'),
    'tenant:package:edit': canWrite('tenant:package:edit'),
    'tenant:package:status': canWrite('tenant:package:status'),
    'tenant:package:delete': canWrite('tenant:package:delete'),
    // 按钮级 - 商品主数据（品牌 / 品类 / 系列 / 商品）
    'product:brand:add': canWrite('product:brand:add'),
    'product:brand:edit': canWrite('product:brand:edit'),
    'product:brand:delete': canWrite('product:brand:delete'),
    'product:category:add': canWrite('product:category:add'),
    'product:category:edit': canWrite('product:category:edit'),
    'product:category:delete': canWrite('product:category:delete'),
    'product:series:add': canWrite('product:series:add'),
    'product:series:edit': canWrite('product:series:edit'),
    'product:series:delete': canWrite('product:series:delete'),
    'product:product:add': can('product:product:add'),
    'product:product:edit': can('product:product:edit'),
    'product:product:delete': can('product:product:delete'),
    // 按钮级 - 客户管理 / 供应商管理（租户自己的数据，不要求平台账号，跟商品主数据不同）
    'partner:customer:add': can('partner:customer:add'),
    'partner:customer:edit': can('partner:customer:edit'),
    'partner:customer:delete': can('partner:customer:delete'),
    'partner:customer:status': can('partner:customer:status'),
    'partner:customer:transfer': can('partner:customer:transfer'),
    'partner:customer:export': can('partner:customer:export'),
    'partner:customer:merge': can('partner:customer:merge'),
    'partner:customer:background': can('partner:customer:background'),
    'partner:supplier:add': can('partner:supplier:add'),
    'partner:supplier:edit': can('partner:supplier:edit'),
    'partner:supplier:delete': can('partner:supplier:delete'),
    'partner:supplier:status': can('partner:supplier:status'),
    'partner:supplier:export': can('partner:supplier:export'),
  };
}
