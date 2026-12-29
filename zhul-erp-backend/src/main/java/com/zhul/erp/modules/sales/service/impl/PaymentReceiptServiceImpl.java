package com.zhul.erp.modules.sales.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.framework.storage.StorageKeys;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.dto.ClaimReceiptRequest;
import com.zhul.erp.modules.sales.dto.ConfirmReceiptRequest;
import com.zhul.erp.modules.sales.dto.PlatformReceiptRequest;
import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import com.zhul.erp.modules.sales.dto.PiVO;
import com.zhul.erp.modules.sales.dto.ReceiptDeskQuery;
import com.zhul.erp.modules.sales.dto.ReceiptDeskRowVO;
import com.zhul.erp.modules.sales.dto.ReceiptVO;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.service.PaymentReceiptService;
import com.zhul.erp.modules.sales.service.PiService;
import com.zhul.erp.modules.sales.service.SalesOrderService;
import com.zhul.erp.modules.sales.dto.SalesOrderVO;
import com.zhul.erp.modules.sales.support.PaymentMethods;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.ReceiptDocs;
import com.zhul.erp.modules.sales.support.ReceiptMoney;
import com.zhul.erp.modules.sales.support.ReceiptRows;
import com.zhul.erp.modules.sales.support.PiSummary;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.entity.SysConfigDO;
import com.zhul.erp.modules.system.repository.SysConfigMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.LogService;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class PaymentReceiptServiceImpl implements PaymentReceiptService {

    private final com.zhul.erp.modules.finance.support.FxRates fxRates;

    private static final Set<String> SLIP_TYPES = Set.of("jpg", "png", "pdf");
    private static final String CNY = "CNY";
    private static final Set<Integer> RECEIVABLE = Set.of(SalesConstants.PI_SENT, SalesConstants.PI_CONVERTED);

    private final ReceiptDocs receiptDocs;
    private final PaymentReceiptMapper receiptMapper;
    private final com.zhul.erp.modules.inventory.service.InventoryPeriods periods;
    private final SysConfigMapper sysConfigMapper;
    private final PiStore store;
    private final PiSummary summary;
    private final PiService piService;
    private final BankAccountService bankAccountService;
    private final com.zhul.erp.modules.finance.support.FundPosting fundPosting;
    private final com.zhul.erp.modules.finance.support.FundLedger fundLedger;
    private final FileStorageService fileStorage;
    private final CurrentUserResolver currentUser;
    private final LogService logService;
    private final ObjectMapper objectMapper;
    private final ProformaInvoiceMapper piMapper;
    private final SalesOrderMapper orderMapper;
    private final CustomerMapper customerMapper;
    private final DataScopeResolver dataScopeResolver;
    private final InquiryLookups lookups;
    private final PaymentMethods paymentMethods;
    private final ReceiptRows receiptRows;
    private final PermissionChecker perm;
    private final SalesOrderService orderService;
    private final com.zhul.erp.modules.finance.service.CreditUsageService creditUsage;
    private final com.zhul.erp.modules.crm.followup.support.FollowupHooks followupHooks;
    private final com.zhul.erp.modules.sales.support.ReceiptNotices notices;
    private final com.zhul.erp.modules.system.service.ExchangeRateService exchangeRates;

    // ---------------------------------------------------------------- 水单

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PiVO uploadSlip(Long piId, List<MultipartFile> files, BigDecimal amount, LocalDate paidDate, String paymentMethod, String note,
                           BigDecimal receivedCny, BigDecimal fee) {
        doUploadSlip(Owner.of(requireReceivable(piId)), files, amount, paidDate, paymentMethod, note, receivedCny, fee);
        return piService.detail(piId, null);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO uploadOrderSlip(Long soId, List<MultipartFile> files, BigDecimal amount, LocalDate paidDate, String paymentMethod, String note,
                                        BigDecimal receivedCny, BigDecimal fee) {
        doUploadSlip(Owner.of(requireOrder(soId, true)), files, amount, paidDate, paymentMethod, note, receivedCny, fee);
        return orderService.detail(soId);
    }

    private void doUploadSlip(Owner o, List<MultipartFile> files, BigDecimal amount, LocalDate paidDate, String paymentMethod, String note,
                              BigDecimal receivedCny, BigDecimal fee) {
        PaymentMethods.Method method = paymentMethods.offline(paymentMethod);
        if (amount == null || amount.signum() <= 0) {
            throw new BizException("付款金额需要大于 0");
        }
        if (paidDate == null) {
            throw new BizException("请选择付款日期");
        }
        List<MultipartFile> list = files == null ? List.of() : files.stream().filter(f -> f != null && !f.isEmpty()).toList();
        if (list.isEmpty()) {
            throw new BizException("请上传水单（截图或 PDF）");
        }
        if (list.size() > SalesConstants.MAX_SLIP_FILES) {
            throw new BizException("一张水单最多上传 " + SalesConstants.MAX_SLIP_FILES + " 个附件");
        }
        List<ReceiptVO.SlipFile> stored = new ArrayList<>();
        for (MultipartFile f : list) {
            FileStorageService.StoredFile s = fileStorage.store(StorageArea.FINANCE, o.tenantId(), f, SLIP_TYPES,
                    SalesConstants.MAX_SLIP_BYTES, "水单只支持 JPG、PNG、PDF");
            ReceiptVO.SlipFile sf = new ReceiptVO.SlipFile();
            sf.setFileKey(s.fileKey());
            sf.setStorage(s.storage());
            sf.setFileName(s.fileName());
            stored.add(sf);
        }
        PaymentReceiptDO r = new PaymentReceiptDO();
        r.setTenantId(o.tenantId());
        o.bind(r);
        r.setKind(SalesConstants.KIND_SLIP);
        r.setCurrencyCode(o.currency());
        setMethod(r, method);
        r.setPlatformFee(BigDecimal.ZERO);
        r.setNetAmount(BigDecimal.ZERO);
        r.setNetAmountCny(BigDecimal.ZERO);
        r.setRateSource(SalesConstants.RATE_SYSTEM);
        r.setPayer("");
        r.setAmount(amount.setScale(2, RoundingMode.HALF_UP));
        r.setExchangeRate(o.rate());
        r.setAmountCny(r.getAmount().multiply(o.rate()).setScale(2, RoundingMode.HALF_UP));
        r.setFeeDiff(BigDecimal.ZERO);
        // 外币单据的客户实付人民币：财务登记人民币收款时带出；人民币单据不需要。
        // 支付宝、微信付的都是人民币，外币单据选这两种时必填，免得登记到账时被记成外币（BUS-124）
        if (!CNY.equals(o.currency()) && receivedCny == null
                && ("ALIPAY".equals(method.code()) || "WECHAT".equals(method.code()))) {
            throw new BizException("客户用" + method.name() + "付的是人民币，请填写客户实付人民币");
        }
        if (receivedCny != null && !CNY.equals(o.currency())) {
            BigDecimal cny = receivedCny.setScale(2, RoundingMode.HALF_UP);
            if (cny.signum() <= 0) {
                throw new BizException("客户实付人民币需要大于 0");
            }
            r.setReceivedCurrency(CNY);
            r.setReceivedAmount(cny);
        }
        applySlipFee(r, fee);
        r.setReceiptDate(paidDate);
        r.setFileKeys(toJson(stored));
        r.setNote(trim(note, 300));
        r.setStatus(SalesConstants.RECORD_VALID);
        r.setVoidReason("");
        r.setOperatorId(currentUserId());
        receiptMapper.insert(r);
        refresh(o);
        notices.slipUploaded(r, o.no());
        logService.recordOperateLog(o.menu(), "上传付款水单", null, Map.of(o.noKey(), o.no(),
                "amount", o.currency() + " " + r.getAmount(), "date", paidDate.toString(), "files", stored.size()));
    }

    /**
     * 水单手续费（openspec feedback-1211）：客户付款时被扣、我们少收到的钱，只作参考，不计入已到账。
     * 币种跟着客户实际付的钱：填了客户实付人民币为人民币，且不能大于它；否则为单据币种，且不能大于付款金额。两位小数 HALF_UP
     */
    private static void applySlipFee(PaymentReceiptDO r, BigDecimal fee) {
        if (fee == null) {
            r.setSlipFeeCurrency("");
            return;
        }
        BigDecimal f = fee.setScale(2, RoundingMode.HALF_UP);
        if (f.signum() <= 0) {
            throw new BizException("手续费需要大于 0");
        }
        boolean cny = r.getReceivedAmount() != null && CNY.equals(r.getReceivedCurrency());
        if (f.compareTo(cny ? r.getReceivedAmount() : r.getAmount()) > 0) {
            throw new BizException(cny ? "手续费不能大于客户实付人民币" : "手续费不能大于付款金额");
        }
        r.setSlipFee(f);
        r.setSlipFeeCurrency(cny ? CNY : r.getCurrencyCode());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public PiVO deleteSlip(Long piId, Long slipId) {
        doDeleteSlip(Owner.of(store.lockVisible(piId)), slipId);
        return piService.detail(piId, null);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO deleteOrderSlip(Long soId, Long slipId) {
        doDeleteSlip(Owner.of(requireOrder(soId, false)), slipId);
        return orderService.detail(soId);
    }

    private void doDeleteSlip(Owner o, Long slipId) {
        PaymentReceiptDO slip = record(o, slipId, SalesConstants.KIND_SLIP);
        boolean matched = receiptMapper.selectCount(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getSlipId, slipId)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt)) > 0;
        if (matched) {
            throw new BizException("这张水单已有对应的到账记录，不能删除");
        }
        slip.setDeletedAt(LocalDateTime.now());
        receiptMapper.updateById(slip);
        refresh(o);
        logService.recordOperateLog(o.menu(), "删除付款水单",
                Map.of(o.noKey(), o.no(), "amount", o.currency() + " " + slip.getAmount()), null);
    }

    @Override
    public FileLink slipLink(Long piId, Long slipId, int index) {
        return slipLinkOf(Owner.of(store.visible(piId)), slipId, index);
    }

    @Override
    public FileLink orderSlipLink(Long soId, Long slipId, int index) {
        return slipLinkOf(Owner.of(visibleOrder(soId)), slipId, index);
    }

    private FileLink slipLinkOf(Owner o, Long slipId, int index) {
        PaymentReceiptDO slip = record(o, slipId, SalesConstants.KIND_SLIP);
        List<ReceiptVO.SlipFile> files = fromJson(slip.getFileKeys());
        if (index < 0 || index >= files.size()) {
            throw new BizException("附件不存在");
        }
        ReceiptVO.SlipFile f = files.get(index);
        if (!StorageKeys.owned(StorageArea.FINANCE, f.getFileKey(), slip.getTenantId())) {
            throw new BizException("附件不存在");
        }
        return fileStorage.link(f.getStorage(), f.getFileKey(), f.getFileName(), false);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ReceiptRowVO addUnclaimedFiles(Long receiptId, List<MultipartFile> files) {
        PaymentReceiptDO r = receiptId == null ? null : receiptMapper.selectOne(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getId, receiptId).last("FOR UPDATE"));
        if (r == null || r.getDeletedAt() != null || !Objects.equals(r.getTenantId(), PiStore.tenantId())
                || r.getKind() != SalesConstants.KIND_RECEIPT) {
            throw new BizException("到账记录不存在");
        }
        if (r.getPiId() != null || r.getSoId() != null || r.getStatus() != SalesConstants.RECORD_VALID) {
            throw new BizException("只有有效的未认领到账可以上传附件");
        }
        List<MultipartFile> list = files == null ? List.of() : files.stream().filter(f -> f != null && !f.isEmpty()).toList();
        if (list.isEmpty()) {
            throw new BizException("请选择要上传的附件");
        }
        List<ReceiptVO.SlipFile> stored = new ArrayList<>(fromJson(r.getFileKeys()));
        if (stored.size() + list.size() > SalesConstants.MAX_SLIP_FILES) {
            throw new BizException("一笔到账最多上传 " + SalesConstants.MAX_SLIP_FILES + " 个附件");
        }
        for (MultipartFile f : list) {
            FileStorageService.StoredFile s = fileStorage.store(StorageArea.FINANCE, r.getTenantId(), f, SLIP_TYPES,
                    SalesConstants.MAX_SLIP_BYTES, "附件只支持 JPG、PNG、PDF");
            ReceiptVO.SlipFile sf = new ReceiptVO.SlipFile();
            sf.setFileKey(s.fileKey());
            sf.setStorage(s.storage());
            sf.setFileName(s.fileName());
            stored.add(sf);
        }
        r.setFileKeys(toJson(stored));
        receiptMapper.updateById(r);
        logService.recordOperateLog(SalesConstants.MENU_RECEIPTS, "上传未认领到账附件", null,
                Map.of("amount", r.getCurrencyCode() + " " + r.getAmount(), "files", list.size()));
        return receiptRows.of(List.of(r)).get(0);
    }

    @Override
    public FileLink receiptFileLink(Long receiptId, int index) {
        PaymentReceiptDO r = receiptId == null ? null : receiptMapper.selectById(receiptId);
        if (r == null || r.getDeletedAt() != null || !Objects.equals(r.getTenantId(), PiStore.tenantId())
                || r.getKind() != SalesConstants.KIND_RECEIPT) {
            throw new BizException("到账记录不存在");
        }
        return fileLinkOf(r, index);
    }

    @Override
    public FileLink claimableFileLink(Long piId, Long receiptId, int index) {
        return claimableLinkOf(Owner.of(store.visible(piId)), receiptId, index);
    }

    @Override
    public FileLink orderClaimableFileLink(Long soId, Long receiptId, int index) {
        return claimableLinkOf(Owner.of(visibleOrder(soId)), receiptId, index);
    }

    /** 只能看自己能认领的到账：未认领、有效、同币种（外币单据另含人民币到账） */
    private FileLink claimableLinkOf(Owner o, Long receiptId, int index) {
        PaymentReceiptDO r = receiptId == null ? null : receiptMapper.selectById(receiptId);
        if (r == null || r.getDeletedAt() != null || !Objects.equals(r.getTenantId(), o.tenantId())
                || r.getKind() != SalesConstants.KIND_RECEIPT || r.getPiId() != null || r.getSoId() != null
                || r.getStatus() != SalesConstants.RECORD_VALID || !claimCurrencies(o).contains(r.getCurrencyCode())) {
            throw new BizException("到账记录不存在");
        }
        return fileLinkOf(r, index);
    }

    private FileLink fileLinkOf(PaymentReceiptDO r, int index) {
        List<ReceiptVO.SlipFile> files = fromJson(r.getFileKeys());
        if (index < 0 || index >= files.size()) {
            throw new BizException("附件不存在");
        }
        ReceiptVO.SlipFile f = files.get(index);
        if (!StorageKeys.owned(StorageArea.FINANCE, f.getFileKey(), r.getTenantId())) {
            throw new BizException("附件不存在");
        }
        return fileStorage.link(f.getStorage(), f.getFileKey(), f.getFileName(), false);
    }

    // ---------------------------------------------------------------- 到账

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PiVO confirm(Long piId, ConfirmReceiptRequest req) {
        doConfirm(Owner.of(requireReceivable(piId)), req);
        followupHooks.receiptConfirmed(piMapper.selectById(piId), req.getAmount());
        return piService.detail(piId, null);
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO confirmOrder(Long soId, ConfirmReceiptRequest req) {
        doConfirm(Owner.of(requireOrder(soId, true)), req);
        followupHooks.orderReceiptConfirmed(orderMapper.selectById(soId));
        return orderService.detail(soId);
    }

    private void doConfirm(Owner o, ConfirmReceiptRequest req) {
        // 按入库的两位 HALF_UP 舍入后判断，0.004 这类会存成 0 的金额也拒绝（audit BUS-040）
        if (req.getAmount().setScale(2, RoundingMode.HALF_UP).signum() <= 0) {
            throw new BizException("到账金额需要大于 0");
        }
        BigDecimal amount = req.getAmount().setScale(2, RoundingMode.HALF_UP);
        BankAccountDO bank = bankAccountService.requireReceive(req.getBankAccountId(), null);
        // 外币单据可以用人民币账户收款（openspec rmb-wallet-receipt）：账户没有单据币种、有人民币时，amount 是抵扣金额，另填实收人民币
        boolean own = bankAccountService.supports(bank.getId(), o.currency());
        boolean rmb = !own && !CNY.equals(o.currency()) && bankAccountService.supports(bank.getId(), CNY);
        if (!own && !rmb) {
            throw new BizException("「" + BankAccountService.label(bank) + "」没有" + o.label().trim() + "的币种 " + o.currency() + "，请换一个账户");
        }
        if (rmb && (req.getReceivedAmount() == null || req.getReceivedAmount().setScale(2, RoundingMode.HALF_UP).signum() <= 0)) {
            throw new BizException("请填写实收人民币");
        }
        PaymentReceiptDO slip = req.getSlipId() == null ? null : requireFreeSlip(o, req.getSlipId());
        PaymentMethods.Method method = paymentMethods.offline(StringUtils.hasText(req.getPaymentMethod()) ? req.getPaymentMethod()
                : slip != null ? slip.getPaymentMethod() : null);
        BigDecimal after = o.remaining(store).subtract(amount);
        BigDecimal feeDiff = BigDecimal.ZERO;
        if (req.getFeeAmount() != null) {
            // 手续费按金额计入（定金、尾款都可以）：上限与本次到账后剩余取小（openspec feedback-1211）
            BigDecimal fee = req.getFeeAmount().setScale(2, RoundingMode.HALF_UP);
            BigDecimal tolerance = feeTolerance();
            if (fee.signum() <= 0) {
                throw new BizException("手续费需要大于 0");
            }
            if (fee.compareTo(tolerance) > 0) {
                throw new BizException("手续费不能超过 " + o.currency() + " " + tolerance.setScale(2, RoundingMode.HALF_UP).toPlainString() + "（系统设置的上限）");
            }
            if (fee.compareTo(after.max(BigDecimal.ZERO)) > 0) {
                throw new BizException("手续费不能超过 " + o.currency() + " " + after.max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP).toPlainString()
                        + "（本次到账后剩余）");
            }
            feeDiff = fee;
        } else if (Boolean.TRUE.equals(req.getFeeDiff())) {
            BigDecimal tolerance = feeTolerance();
            if (after.signum() <= 0) {
                throw new BizException("本次到账后没有剩余差额，不需要记为手续费");
            }
            if (after.compareTo(tolerance) > 0) {
                throw new BizException("差额 " + o.currency() + " " + after.toPlainString() + " 超过可记为手续费的上限 "
                        + o.currency() + " " + tolerance.toPlainString());
            }
            feeDiff = after;
        }
        PaymentReceiptDO r = new PaymentReceiptDO();
        r.setTenantId(o.tenantId());
        o.bind(r);
        r.setKind(SalesConstants.KIND_RECEIPT);
        r.setCurrencyCode(o.currency());
        setMethod(r, method);
        if (rmb) {
            ReceiptMoney.applyRmb(r, amount, req.getReceivedAmount());
        } else {
            ReceiptMoney.apply(r, amount, BigDecimal.ZERO, o.rate());
        }
        r.setPayer("");
        r.setFeeDiff(feeDiff);
        r.setReceiptDate(req.getReceiptDate());
        r.setBankAccountId(bank.getId());
        r.setBuMismatch(mismatch(bank.getId(), o.unitId()));
        r.setSlipId(req.getSlipId());
        r.setFileKeys("[]");
        r.setNote(trim(req.getNote(), 300));
        r.setStatus(SalesConstants.RECORD_VALID);
        r.setVoidReason("");
        r.setOperatorId(currentUserId());
        receiptDocs.number(r);
        periods.requireMoneyOpen(r.getReceiptDate(), "登记");
        receiptMapper.insert(r);
        fundPosting.receipt(r, o.no());
        receiptDocs.log(r, "登记", "确认到账 " + o.no() + "：" + ReceiptDocs.money(r) + (slip == null ? "" : "，对应 " + slip.getReceiptDate() + " 的水单"));
        refresh(o);
        notifyReceived(o, r);
        Map<String, Object> after2 = new LinkedHashMap<>();
        after2.put(o.noKey(), o.no());
        after2.put("amount", o.currency() + " " + amount);
        after2.put("amountCny", r.getAmountCny());
        after2.put("rate", r.getExchangeRate());
        after2.put("netAmountCny", r.getNetAmountCny());
        after2.put("paymentMethod", method.name());
        after2.put("feeDiff", feeDiff);
        after2.put("bank", BankAccountService.label(bank));
        after2.put("receiptStatus", SalesConstants.RECEIPT_STATUS_NAMES.get(o.receiptStatus()));
        logService.recordOperateLog(o.menu(), "登记到账", null, after2);
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PiVO voidReceipt(Long piId, Long receiptId, String reason) {
        ProformaInvoiceDO voided = store.lockVisible(piId);
        doVoid(Owner.of(voided), receiptId, reason);
        followupHooks.customerChanged(voided.getCustomerId());
        return piService.detail(piId, null);
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO voidOrderReceipt(Long soId, Long receiptId, String reason) {
        SalesOrderDO so = visibleOrder(soId);
        if (Objects.equals(so.getSource(), SalesConstants.SO_FROM_PI)) {
            // PI 转成的订单：只作废在订单上补抵的余额，收款在 PI 上作废；锁顺序 PI → 订单
            ProformaInvoiceDO pi = store.lockVisible(so.getPiId());
            Owner o = Owner.of(pi);
            PaymentReceiptDO r = record(o, receiptId, SalesConstants.KIND_RECEIPT);
            if (!SalesConstants.METHOD_CREDIT.equals(r.getPaymentMethod())) {
                throw new BizException("这张订单由 PI 转成，收款请在 PI 上作废");
            }
            doVoid(o, receiptId, reason);
            followupHooks.customerChanged(pi.getCustomerId());
            return orderService.detail(soId);
        }
        doVoid(Owner.of(requireOrder(soId, false)), receiptId, reason);
        return orderService.detail(soId);
    }

    private void doVoid(Owner o, Long receiptId, String reason) {
        PaymentReceiptDO r = record(o, receiptId, SalesConstants.KIND_RECEIPT);
        if (r.getStatus() == SalesConstants.RECORD_VOID) {
            throw new BizException("这笔到账已作废");
        }
        if (SalesConstants.METHOD_CREDIT.equals(r.getPaymentMethod())) {
            voidCredit(o, r, reason);
            return;
        }
        // 没有「登记到账」权限时只能作废自己登记的平台收款
        if (!perm.has(SalesConstants.PERM_RECEIPT_CONFIRM)
                && !(perm.has("sales:pi:platform-receipt") && StringUtils.hasText(r.getPlatformOrderNo())
                && Objects.equals(r.getOperatorId(), currentUserId()))) {
            throw new BizException("只能作废自己登记的平台收款");
        }
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写作废原因");
        }
        // 与结汇分摊互斥：重新加锁读取已结汇金额
        r = receiptMapper.selectOne(new LambdaQueryWrapper<PaymentReceiptDO>().eq(PaymentReceiptDO::getId, r.getId()).last("FOR UPDATE"));
        fxRates.requireNotSettled(r);
        periods.requireMoneyOpen(r.getReceiptDate(), "作废");
        r.setStatus(SalesConstants.RECORD_VOID);
        r.setVoidReason(trim(why, 200));
        r.setVoidedAt(java.time.LocalDateTime.now());
        receiptMapper.updateById(r);
        fundPosting.voidReceipt(r, r.getVoidReason());
        receiptDocs.log(r, "作废", r.getVoidReason());
        refresh(o);
        logService.recordOperateLog(o.menu(), "作废到账",
                Map.of(o.noKey(), o.no(), "amount", o.currency() + " " + r.getAmount(), "status", "有效"),
                Map.of(o.noKey(), o.no(), "status", "已作废", "reason", r.getVoidReason()));
    }

    /** 余额抵扣：PI 上的随 PI 自动处理；手动订单上的由登记人或有「登记到账」权限的用户作废，释放余额 */
    private void voidCredit(Owner o, PaymentReceiptDO r, String reason) {
        SalesOrderDO piOrder = o.pi() == null ? null : creditUsage.orderOfCredit(r);
        if (o.pi() != null && piOrder == null) {
            throw new BizException("PI 上的余额抵扣随 PI 自动处理，请修改 PI 的抵扣金额");
        }
        if (!perm.has(SalesConstants.PERM_RECEIPT_CONFIRM) && !Objects.equals(r.getOperatorId(), currentUserId())) {
            throw new BizException("只能作废自己登记的余额抵扣");
        }
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写作废原因");
        }
        if (piOrder != null) {
            creditUsage.voidPiOrderCredit(o.pi(), piOrder, r, trim(why, 200));
        } else {
            creditUsage.voidOrderCredit(o.so(), r, trim(why, 200));
        }
        logService.recordOperateLog(o.menu(), "作废余额抵扣",
                Map.of(o.noKey(), o.no(), "amount", o.currency() + " " + r.getAmount(), "status", "有效"),
                Map.of(o.noKey(), o.no(), "status", "已作废", "reason", why));
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO orderCredit(Long soId, BigDecimal amount) {
        SalesOrderDO so = visibleOrder(soId);
        if (Objects.equals(so.getSource(), SalesConstants.SO_FROM_PI)) {
            // PI 转成的订单：PI 发送后才补付的余额，收款记在 PI 上、占用记在订单上；锁顺序 PI → 订单
            ProformaInvoiceDO pi = store.lockVisible(so.getPiId());
            so = orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>().eq(SalesOrderDO::getId, soId).last("FOR UPDATE"));
            MigratedGuard.requireEditable(so.getMigrated());
            if (so.getStatus() != SalesConstants.SO_ACTIVE) {
                throw new BizException("订单已取消，不能抵扣客户余额");
            }
            creditUsage.useOnPiOrder(pi, so, amount);
            followupHooks.receiptConfirmed(piMapper.selectById(pi.getId()), amount);
        } else {
            so = requireOrder(soId, true);
            creditUsage.useOnOrder(so, amount);
        }
        logService.recordOperateLog(SalesConstants.MENU_SO, "抵扣客户余额", null,
                Map.of("soNo", so.getSoNo(), "amount", so.getCurrencyCode() + " " + amount));
        return orderService.detail(soId);
    }

    // ---------------------------------------------------------------- 平台收款与认领

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PiVO platformReceipt(Long piId, PlatformReceiptRequest req) {
        doPlatform(Owner.of(requireReceivable(piId)), req);
        followupHooks.receiptConfirmed(piMapper.selectById(piId), req.getAmount());
        return piService.detail(piId, null);
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO orderPlatformReceipt(Long soId, PlatformReceiptRequest req) {
        doPlatform(Owner.of(requireOrder(soId, true)), req);
        followupHooks.orderReceiptConfirmed(orderMapper.selectById(soId));
        return orderService.detail(soId);
    }

    private void doPlatform(Owner o, PlatformReceiptRequest req) {
        PaymentMethods.Method method = paymentMethods.online(req.getPaymentMethod());
        String orderNo = req.getPlatformOrderNo() == null ? "" : req.getPlatformOrderNo().trim();
        if (orderNo.isEmpty()) {
            throw new BizException("请填写平台订单号");
        }
        if (req.getAmount().setScale(2, RoundingMode.HALF_UP).signum() <= 0) {
            throw new BizException("客户付款金额需要大于 0");
        }
        PaymentReceiptDO dup = receiptMapper.selectOne(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getTenantId, o.tenantId())
                .eq(PaymentReceiptDO::getPaymentMethod, method.code())
                .eq(PaymentReceiptDO::getPlatformOrderNo, orderNo)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt)
                .last("LIMIT 1"));
        if (dup != null) {
            String other = ownerNo(dup);
            throw new BizException("平台订单号 " + orderNo + " 已登记过" + (other == null ? "" : "（" + other + "）"));
        }
        // 平台收款不用选账户：按「付款方式 + 币种 + 事业部」取默认账户（openspec fund-accounts D3）；
        // 找不到时，起算日之后拦截，起算日之前或还没设起算日照旧不挂账户（D8，v1.74.0 漏了这一条，平台收款全被拦）
        BankAccountDO account;
        if (req.getBankAccountId() != null) {
            account = bankAccountService.requireReceive(req.getBankAccountId(), o.currency());
            // 指定账户时须是平台账户；绑定了收款平台的，平台要一致（BUS-115）
            if (!BankAccountService.isPlatform(account)
                    || StringUtils.hasText(account.getPlatformMethod()) && !method.code().equals(account.getPlatformMethod())) {
                throw new BizException("收款账户需要是「" + method.name() + "」的平台账户");
            }
        } else {
            account = bankAccountService.receiveDefault(method.code(), o.currency(), o.unitId());
            if (account == null && fundLedger.active(req.getReceiptDate())) {
                throw new BizException("「" + method.name() + "」的 " + o.currency() + " 还没有默认收款账户，请财务在「资金账户」里设置");
            }
        }
        BigDecimal amount = req.getAmount().setScale(2, RoundingMode.HALF_UP);
        PaymentReceiptDO r = new PaymentReceiptDO();
        r.setTenantId(o.tenantId());
        o.bind(r);
        r.setKind(SalesConstants.KIND_RECEIPT);
        r.setCurrencyCode(o.currency());
        setMethod(r, method);
        r.setBankAccountId(account == null ? null : account.getId());
        r.setPlatformOrderNo(orderNo);
        ReceiptMoney.apply(r, amount, req.getPlatformFee(), o.rate());
        r.setFeeDiff(BigDecimal.ZERO);
        r.setPayer("");
        r.setReceiptDate(req.getReceiptDate());
        r.setFileKeys("[]");
        r.setNote(trim(req.getNote(), 300));
        r.setStatus(SalesConstants.RECORD_VALID);
        r.setVoidReason("");
        r.setOperatorId(currentUserId());
        receiptDocs.number(r);
        periods.requireMoneyOpen(r.getReceiptDate(), "登记");
        r.setBuMismatch(mismatch(account == null ? null : account.getId(), o.unitId()));
        receiptMapper.insert(r);
        fundPosting.receipt(r, o.no());
        receiptDocs.log(r, "登记", "平台收款 " + o.no() + "：" + ReceiptDocs.money(r) + "，平台订单号 " + orderNo);
        refresh(o);
        notifyReceived(o, r);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put(o.noKey(), o.no());
        after.put("paymentMethod", method.name());
        after.put("platformOrderNo", orderNo);
        after.put("amount", o.currency() + " " + amount);
        after.put("platformFee", r.getPlatformFee());
        after.put("netAmountCny", r.getNetAmountCny());
        logService.recordOperateLog(o.menu(), "登记平台收款", null, after);
    }

    @Override
    public List<ReceiptRowVO> claimable(Long piId) {
        return claimableFor(Owner.of(store.visible(piId)));
    }

    @Override
    public List<ReceiptRowVO> orderClaimable(Long soId) {
        return claimableFor(Owner.of(visibleOrder(soId)));
    }

    private List<ReceiptRowVO> claimableFor(Owner o) {
        return receiptRows.of(receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getTenantId, o.tenantId())
                .isNull(PaymentReceiptDO::getPiId)
                .isNull(PaymentReceiptDO::getSoId)
                .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                .in(PaymentReceiptDO::getCurrencyCode, claimCurrencies(o))
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt)
                .orderByDesc(PaymentReceiptDO::getReceiptDate)
                .orderByDesc(PaymentReceiptDO::getId)));
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PiVO claim(Long piId, ClaimReceiptRequest req) {
        doClaim(Owner.of(requireReceivable(piId)), req);
        PaymentReceiptDO claimedReceipt = receiptMapper.selectById(req.getReceiptId());
        followupHooks.receiptConfirmed(piMapper.selectById(piId), claimedReceipt == null ? null : claimedReceipt.getAmount());
        return piService.detail(piId, null);
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO claimToOrder(Long soId, ClaimReceiptRequest req) {
        doClaim(Owner.of(requireOrder(soId, true)), req);
        followupHooks.orderReceiptConfirmed(orderMapper.selectById(soId));
        return orderService.detail(soId);
    }

    private void doClaim(Owner o, ClaimReceiptRequest req) {
        PaymentReceiptDO r = receiptMapper.selectOne(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getId, req.getReceiptId())
                .last("FOR UPDATE"));
        if (r == null || r.getDeletedAt() != null || !Objects.equals(r.getTenantId(), o.tenantId())
                || r.getKind() != SalesConstants.KIND_RECEIPT || r.getStatus() != SalesConstants.RECORD_VALID) {
            throw new BizException("到账记录不存在");
        }
        if (r.getPiId() != null || r.getSoId() != null) {
            String other = ownerNo(r);
            throw new BizException("这笔到账已被 " + (other == null ? "其他单据" : other) + " 认领");
        }
        // 外币单据认领人民币到账：按人民币收款处理，抵扣金额由认领人填写（openspec rmb-wallet-receipt）
        boolean rmb = !r.getCurrencyCode().equals(o.currency()) && CNY.equals(r.getCurrencyCode()) && !CNY.equals(o.currency());
        if (!rmb && !r.getCurrencyCode().equals(o.currency())) {
            throw new BizException("币种不同（到账 " + r.getCurrencyCode() + "，" + o.label().trim() + " " + o.currency() + "），不能认领");
        }
        if (rmb && (req.getOffsetAmount() == null || req.getOffsetAmount().setScale(2, RoundingMode.HALF_UP).signum() <= 0)) {
            throw new BizException("请填写抵扣金额（" + o.currency() + "）");
        }
        if (req.getSlipId() != null) {
            requireFreeSlip(o, req.getSlipId());
        }
        // 认领后归订单的事业部；已在原事业部结过汇的不能换事业部（结汇池按事业部分开）
        if (!Objects.equals(r.getBusinessUnitId(), o.unitId()) && r.getSettledAmount() != null && r.getSettledAmount().signum() > 0) {
            throw new BizException("这笔到账已在原事业部结汇，不能认领到其他事业部的" + o.label().trim());
        }
        o.bind(r);
        if (r.getBankAccountId() != null) {
            r.setBuMismatch(mismatch(r.getBankAccountId(), o.unitId()));
        }
        String before = ReceiptDocs.money(r);
        if (rmb) {
            // 原人民币到账：实收人民币 = 原到账金额，币种改为单据币种、金额改为抵扣金额
            BigDecimal cny = r.getAmount();
            r.setCurrencyCode(o.currency());
            ReceiptMoney.applyRmb(r, req.getOffsetAmount(), cny);
        }
        BigDecimal oldRate = r.getBookRate();
        boolean rebooked = !rmb && !CNY.equals(r.getCurrencyCode()) && (r.getSettledAmount() == null || r.getSettledAmount().signum() == 0)
                && !Objects.equals(r.getFxLegacy(), 1) && oldRate != null && oldRate.compareTo(o.rate()) != 0
                && !periods.closed(java.time.YearMonth.from(r.getReceiptDate()).toString());
        if (rebooked) {
            // 未认领时先用的系统汇率，认领后改为下单汇率；已结汇的不改，免得动已生成的汇兑差异单（openspec fx-order-rate）
            ReceiptMoney.book(r, o.rate());
        }
        r.setSlipId(req.getSlipId());
        r.setClaimedBy(currentUserId());
        r.setClaimedAt(LocalDateTime.now());
        receiptMapper.updateById(r);
        fundPosting.retagReceipt(r);
        receiptDocs.log(r, "认领", "认领到 " + o.no() + (rmb ? "，" + before + " 按人民币收款抵扣 "
                + MoneyText.of(o.currency(), r.getAmount()) + "，折合汇率 " + r.getExchangeRate().toPlainString() : "")
                + (rebooked ? "，记账汇率 " + oldRate.toPlainString() + " 改为下单汇率 " + r.getBookRate().toPlainString() : ""));
        refresh(o);
        notifyReceived(o, r);
        logService.recordOperateLog(o.menu(), "认领到账", null, Map.of(o.noKey(), o.no(),
                "amount", r.getCurrencyCode() + " " + r.getAmount(), "payer", r.getPayer(), "receiptId", r.getId()));
    }

    /** 可认领的到账币种：同币种；外币单据另含人民币（人民币收款） */
    private static List<String> claimCurrencies(Owner o) {
        return CNY.equals(o.currency()) ? List.of(CNY) : List.of(o.currency(), CNY);
    }

    private void notifyReceived(Owner o, PaymentReceiptDO r) {
        notices.received(o.no(), o.pi() != null, o.pi() != null ? o.pi().getId() : o.so().getId(),
                o.pi() != null ? o.pi().getOwnerId() : o.so().getOwnerId(), r.getCurrencyCode(), r.getAmount());
    }

    /** 收款记录所属单据的编号（PI 编号或订单编号），未认领时为空 */
    private String ownerNo(PaymentReceiptDO r) {
        if (r.getPiId() != null) {
            ProformaInvoiceDO pi = piMapper.selectById(r.getPiId());
            return pi == null ? null : pi.getPiNo();
        }
        if (r.getSoId() != null) {
            SalesOrderDO so = orderMapper.selectById(r.getSoId());
            return so == null ? null : so.getSoNo();
        }
        return null;
    }

    private PaymentReceiptDO requireFreeSlip(Owner o, Long slipId) {
        PaymentReceiptDO slip = record(o, slipId, SalesConstants.KIND_SLIP);
        boolean used = receiptMapper.selectCount(new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getSlipId, slipId)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt)) > 0;
        if (used) {
            throw new BizException("这张水单已登记过到账");
        }
        return slip;
    }

    static void setMethod(PaymentReceiptDO r, PaymentMethods.Method m) {
        r.setPaymentMethod(m.code());
        r.setPaymentMethodName(m.name());
        r.setChannel(m.channel());
        if (r.getPlatformOrderNo() == null) {
            r.setPlatformOrderNo("");
        }
    }

    // ---------------------------------------------------------------- 到账登记工作列表

    @Override
    public PageResult<ReceiptDeskRowVO> desk(ReceiptDeskQuery q) {
        int tenant = PiStore.tenantId();
        List<Long> customerIds = StringUtils.hasText(q.getKeyword()) ? customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                        .select(CustomerDO::getId)
                        .eq(CustomerDO::getTenantId, tenant)
                        .and(x -> x.like(CustomerDO::getName, q.getKeyword().trim()).or().like(CustomerDO::getShortName, q.getKeyword().trim()))
                        .last("LIMIT 500"))
                .stream().map(CustomerDO::getId).toList() : List.of();
        LambdaQueryWrapper<ProformaInvoiceDO> w = new LambdaQueryWrapper<ProformaInvoiceDO>()
                .eq(ProformaInvoiceDO::getTenantId, tenant)
                .in(ProformaInvoiceDO::getStatus, RECEIVABLE)
                .isNull(ProformaInvoiceDO::getDeletedAt);
        dataScopeResolver.current().apply(w, ProformaInvoiceDO::getOwnerId);
        // 手动创建的有效订单：收款记在订单上，同样出现在待确认
        LambdaQueryWrapper<SalesOrderDO> ow = new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, tenant)
                .in(SalesOrderDO::getSource, SalesConstants.ORDER_RECEIPT_SOURCES)
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .isNull(SalesOrderDO::getDeletedAt);
        dataScopeResolver.current().apply(ow, SalesOrderDO::getOwnerId);
        if (q.getReceiptStatus() != null) {
            w.eq(ProformaInvoiceDO::getReceiptStatus, q.getReceiptStatus());
            ow.eq(SalesOrderDO::getReceiptStatus, q.getReceiptStatus());
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String kw = q.getKeyword().trim();
            // 编号按包含匹配：客户水单上写的不带前缀的编号也能找到
            w.and(x -> {
                x.like(ProformaInvoiceDO::getPiNo, kw);
                if (!customerIds.isEmpty()) {
                    x.or().in(ProformaInvoiceDO::getCustomerId, customerIds);
                }
            });
            ow.and(x -> {
                x.like(SalesOrderDO::getSoNo, kw);
                if (!customerIds.isEmpty()) {
                    x.or().in(SalesOrderDO::getCustomerId, customerIds);
                }
            });
        }
        List<DeskRow> all = new ArrayList<>();
        List<ProformaInvoiceDO> pis = piMapper.selectList(w);
        // PI 的应收合计与收款状态同口径：有有效订单时取订单合计（部分取消、改费用后与 PI 合计不同，audit BUS-049）
        Map<Long, SalesOrderDO> orders = pis.isEmpty() ? Map.of() : orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                        .in(SalesOrderDO::getPiId, pis.stream().map(ProformaInvoiceDO::getId).toList())
                        .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                        .isNull(SalesOrderDO::getDeletedAt))
                .stream().collect(Collectors.toMap(SalesOrderDO::getPiId, o -> o, (a, b) -> a));
        pis.forEach(p -> {
            SalesOrderDO so = orders.get(p.getId());
            all.add(new DeskRow(p, null, so != null ? so.getTotalAmount() : p.getTotalAmount()));
        });
        orderMapper.selectList(ow).forEach(o -> all.add(new DeskRow(null, o, o.getTotalAmount())));
        if (all.isEmpty()) {
            return PageResult.of(0L, List.of());
        }
        List<Long> piIds = all.stream().filter(r -> r.pi() != null).map(r -> r.pi().getId()).toList();
        List<Long> soIds = all.stream().filter(r -> r.so() != null).map(r -> r.so().getId()).toList();
        List<PaymentReceiptDO> records = receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                .and(x -> {
                    if (!piIds.isEmpty()) {
                        x.in(PaymentReceiptDO::getPiId, piIds);
                    }
                    if (!soIds.isEmpty()) {
                        x.or().in(PaymentReceiptDO::getSoId, soIds);
                    }
                })
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt));
        Set<Long> matched = new HashSet<>();
        records.stream().filter(r -> r.getKind() == SalesConstants.KIND_RECEIPT && r.getSlipId() != null)
                .forEach(r -> matched.add(r.getSlipId()));
        Map<String, List<PaymentReceiptDO>> pending = new HashMap<>();
        records.stream().filter(r -> r.getKind() == SalesConstants.KIND_SLIP && !matched.contains(r.getId()))
                .sorted(Comparator.comparing(PaymentReceiptDO::getReceiptDate, Comparator.nullsLast(Comparator.naturalOrder())))
                .forEach(r -> pending.computeIfAbsent(DeskRow.key(r.getPiId(), r.getSoId()), k -> new ArrayList<>()).add(r));

        boolean showAll = Boolean.TRUE.equals(q.getAll());
        List<DeskRow> rows = all.stream()
                .filter(r -> showAll || pending.containsKey(r.key()) || (r.received().signum() > 0
                        && r.remaining().signum() > 0))
                // 最早一张待确认水单在前，没有待确认水单的排后面
                .sorted(Comparator.<DeskRow, LocalDate>comparing(r -> earliest(pending.get(r.key())),
                                Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(DeskRow::createTime, Comparator.reverseOrder()))
                .toList();
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        List<DeskRow> slice = rows.stream().skip((long) (page - 1) * size).limit(size).toList();
        if (slice.isEmpty()) {
            return PageResult.of((long) rows.size(), List.of());
        }
        Map<Long, CustomerDO> customers = lookups.customers(slice.stream().map(DeskRow::customerId).toList());
        Map<Long, String> users = lookups.userNames(slice.stream().map(DeskRow::ownerId).toList());
        List<ReceiptDeskRowVO> list = new ArrayList<>(slice.size());
        for (DeskRow r : slice) {
            ReceiptDeskRowVO vo = new ReceiptDeskRowVO();
            ProformaInvoiceDO p = r.pi();
            vo.setPiId(p == null ? null : p.getId());
            vo.setPiNo(p == null ? null : p.getPiNo());
            vo.setPiStatus(p == null ? null : p.getStatus());
            vo.setCustomerId(r.customerId());
            vo.setCustomerName(InquiryLookups.customerName(customers.get(r.customerId())));
            vo.setCustomerContact(InquiryLookups.contactName(customers.get(r.customerId())));
            CustomerDO customer = customers.get(r.customerId());
            vo.setCustomerCountry(customer == null ? null : customer.getCountry());
            vo.setOwnerId(r.ownerId());
            vo.setOwnerName(users.get(r.ownerId()));
            vo.setCurrencyCode(p == null ? r.so().getCurrencyCode() : p.getCurrencyCode());
            vo.setTotalAmount(r.total());
            vo.setReceivedAmount(r.received());
            vo.setRefundOffsetAmount(r.offset());
            vo.setFeeDiffAmount(r.feeDiff());
            vo.setRemainingAmount(r.remaining());
            int status = p == null ? r.so().getReceiptStatus() : p.getReceiptStatus();
            vo.setReceiptStatus(status);
            vo.setReceiptStatusName(SalesConstants.RECEIPT_STATUS_NAMES.get(status));
            SalesOrderDO o = p == null ? r.so() : orders.get(p.getId());
            vo.setOrderId(o == null ? null : o.getId());
            vo.setSoNo(o == null ? null : o.getSoNo());
            List<PaymentReceiptDO> slips = pending.getOrDefault(r.key(), List.of());
            vo.setPendingSlips(slips.stream().map(x -> {
                ReceiptVO sv = new ReceiptVO();
                sv.setId(x.getId());
                sv.setKind(x.getKind());
                sv.setAmount(x.getAmount());
                sv.setAmountCny(x.getAmountCny());
                sv.setReceivedCurrency(x.getReceivedCurrency());
                sv.setReceivedAmount(x.getReceivedAmount());
                sv.setPaymentMethod(x.getPaymentMethod());
                sv.setPaymentMethodName(x.getPaymentMethodName());
                sv.setReceiptDate(x.getReceiptDate());
                sv.setFiles(fromJson(x.getFileKeys()));
                sv.setNote(x.getNote());
                sv.setStatus(x.getStatus());
                sv.setMatched(false);
                sv.setCreateTime(x.getCreateTime());
                return sv;
            }).toList());
            vo.setEarliestSlipDate(earliest(slips));
            list.add(vo);
        }
        return PageResult.of((long) rows.size(), list);
    }

    /** 待确认列表的一行：PI，或手动创建的订单 */
    private record DeskRow(ProformaInvoiceDO pi, SalesOrderDO so, BigDecimal total) {
        static String key(Long piId, Long soId) {
            return piId != null ? "P" + piId : "S" + soId;
        }

        String key() {
            return pi != null ? key(pi.getId(), null) : key(null, so.getId());
        }

        BigDecimal received() {
            return pi != null ? pi.getReceivedAmount() : so.getReceivedAmount();
        }

        BigDecimal feeDiff() {
            return pi != null ? pi.getFeeDiffAmount() : so.getFeeDiffAmount();
        }

        /** 剩余应收：合计 − 已到账 + 已抵退款 − 手续费差额 */
        BigDecimal remaining() {
            return total.subtract(received()).add(offset()).subtract(feeDiff());
        }

        BigDecimal offset() {
            BigDecimal offset = pi != null ? pi.getRefundOffsetAmount() : so.getRefundOffsetAmount();
            return offset == null ? BigDecimal.ZERO : offset;
        }

        Long customerId() {
            return pi != null ? pi.getCustomerId() : so.getCustomerId();
        }

        Long ownerId() {
            return pi != null ? pi.getOwnerId() : so.getOwnerId();
        }

        LocalDateTime createTime() {
            return pi != null ? pi.getCreateTime() : so.getCreateTime();
        }
    }

    private static LocalDate earliest(List<PaymentReceiptDO> slips) {
        return slips == null ? null : slips.stream().map(PaymentReceiptDO::getReceiptDate).filter(Objects::nonNull)
                .min(Comparator.naturalOrder()).orElse(null);
    }

    @Override
    public BigDecimal systemRate(String currencyCode) {
        com.zhul.erp.modules.system.service.ExchangeRateService.Snapshot s = exchangeRates.find(currencyCode);
        return s == null ? null : s.rate();
    }

    @Override
    public BigDecimal feeTolerance() {
        SysConfigDO row = config(PiStore.tenantId());
        if (row == null && PiStore.tenantId() != 0) {
            row = config(0);
        }
        try {
            return row == null ? BigDecimal.valueOf(SalesConstants.DEFAULT_FEE_TOLERANCE) : new BigDecimal(row.getConfigValue().trim());
        } catch (NumberFormatException e) {
            return BigDecimal.valueOf(SalesConstants.DEFAULT_FEE_TOLERANCE);
        }
    }

    // ---------------------------------------------------------------- 内部

    /** 锁住 PI：只有已发送或已转订单的 PI 可以登记收款 */
    private ProformaInvoiceDO requireReceivable(Long piId) {
        ProformaInvoiceDO pi = store.lockVisible(piId);
        if (!RECEIVABLE.contains(pi.getStatus())) {
            throw new BizException(pi.getStatus() == SalesConstants.PI_VOID ? "PI 已作废，不能登记收款"
                    : pi.getStatus() == SalesConstants.PI_CLOSED ? SalesConstants.CLOSED_MESSAGE : "PI 还没有发送，不能登记收款");
        }
        return pi;
    }

    /** 手动创建的订单（加锁）：PI 转成的订单收款登记在 PI 上；receivable 时要求订单有效 */
    private SalesOrderDO requireOrder(Long soId, boolean receivable) {
        visibleOrder(soId);
        SalesOrderDO so = orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>().eq(SalesOrderDO::getId, soId).last("FOR UPDATE"));
        MigratedGuard.requireEditable(so.getMigrated());
        if (Objects.equals(so.getSource(), SalesConstants.SO_REPLACEMENT)) {
            throw new BizException("售后补发订单无需收款");
        }
        if (!SalesConstants.ordersOwnReceipts(so.getSource())) {
            throw new BizException("这张订单由 PI 转成，收款请在 PI 上登记");
        }
        if (receivable && so.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消，不能登记收款");
        }
        return so;
    }

    private SalesOrderDO visibleOrder(Long soId) {
        SalesOrderDO so = soId == null ? null : orderMapper.selectById(soId);
        if (so == null || so.getDeletedAt() != null || !Objects.equals(so.getTenantId(), PiStore.tenantId())
                || !dataScopeResolver.current().canSee(so.getOwnerId())) {
            throw new BizException("销售订单不存在");
        }
        return so;
    }

    private void refresh(Owner o) {
        if (o.pi() != null) {
            summary.refresh(o.pi());
        } else {
            summary.refreshOrder(o.so());
        }
    }

    /** 收款归属：PI，或手动创建的订单（二者取其一） */
    private record Owner(ProformaInvoiceDO pi, SalesOrderDO so) {
        static Owner of(ProformaInvoiceDO pi) {
            return new Owner(pi, null);
        }

        static Owner of(SalesOrderDO so) {
            return new Owner(null, so);
        }

        Integer tenantId() {
            return pi != null ? pi.getTenantId() : so.getTenantId();
        }

        String currency() {
            return pi != null ? pi.getCurrencyCode() : so.getCurrencyCode();
        }

        BigDecimal rate() {
            return pi != null ? pi.getExchangeRate() : so.getExchangeRate();
        }

        /** 剩余应收：PI 按应收合计（有有效订单时取订单合计，audit BUS-049），手动订单按订单合计 */
        BigDecimal remaining(PiStore store) {
            return pi != null ? store.receivable(pi).subtract(pi.getReceivedAmount()).add(offset(pi.getRefundOffsetAmount())).subtract(pi.getFeeDiffAmount())
                    : so.getTotalAmount().subtract(so.getReceivedAmount()).add(offset(so.getRefundOffsetAmount())).subtract(so.getFeeDiffAmount());
        }

        private static BigDecimal offset(BigDecimal v) {
            return v == null ? BigDecimal.ZERO : v;
        }

        Integer receiptStatus() {
            return pi != null ? pi.getReceiptStatus() : so.getReceiptStatus();
        }

        String no() {
            return pi != null ? pi.getPiNo() : so.getSoNo();
        }

        String noKey() {
            return pi != null ? "piNo" : "soNo";
        }

        String label() {
            return pi != null ? " PI " : "订单";
        }

        String menu() {
            return pi != null ? SalesConstants.MENU_PI : SalesConstants.MENU_SO;
        }

        /** 所属事业部（spec system/business-unit：收款跟随订单） */
        Integer unitId() {
            return pi != null ? pi.getBusinessUnitId() : so.getBusinessUnitId();
        }

        void bind(PaymentReceiptDO r) {
            r.setPiId(pi == null ? null : pi.getId());
            r.setSoId(so == null ? null : so.getId());
            r.setBusinessUnitId(unitId());
        }

        boolean owns(PaymentReceiptDO r) {
            return Objects.equals(r.getPiId(), pi == null ? null : pi.getId()) && Objects.equals(r.getSoId(), so == null ? null : so.getId());
        }
    }

    /** 收款账户不适用订单的事业部（公司没有事业部、账户适用全部事业部时不算不一致） */
    private int mismatch(Integer accountId, Integer orderUnit) {
        return accountId != null && !bankAccountService.covers(accountId, orderUnit) ? 1 : 0;
    }

    private PaymentReceiptDO record(Owner o, Long id, int kind) {
        PaymentReceiptDO r = id == null ? null : receiptMapper.selectById(id);
        if (r == null || r.getDeletedAt() != null || !o.owns(r) || r.getKind() != kind) {
            throw new BizException(kind == SalesConstants.KIND_SLIP ? "水单不存在" : "到账记录不存在");
        }
        MigratedGuard.requireEditable(r.getMigrated());
        return r;
    }

    private SysConfigDO config(int tenant) {
        return sysConfigMapper.selectOne(new LambdaQueryWrapper<SysConfigDO>()
                .eq(SysConfigDO::getConfigKey, SalesConstants.CONFIG_FEE_TOLERANCE)
                .eq(SysConfigDO::getTenantId, tenant)
                .isNull(SysConfigDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    private String toJson(List<ReceiptVO.SlipFile> files) {
        try {
            return objectMapper.writeValueAsString(files);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("水单附件序列化失败", e);
        }
    }

    private List<ReceiptVO.SlipFile> fromJson(String json) {
        try {
            return objectMapper.readValue(json == null || json.isBlank() ? "[]" : json, new TypeReference<List<ReceiptVO.SlipFile>>() { });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("水单附件解析失败", e);
        }
    }

    private Long currentUserId() {
        Long id = currentUser.resolve();
        return id == null ? 0L : id;
    }

    private static String trim(String s, int max) {
        String t = s == null ? "" : s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }
}
