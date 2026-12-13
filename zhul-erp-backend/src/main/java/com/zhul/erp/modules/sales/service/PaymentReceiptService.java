package com.zhul.erp.modules.sales.service;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.sales.dto.ConfirmReceiptRequest;
import com.zhul.erp.modules.sales.dto.PiVO;
import com.zhul.erp.modules.sales.dto.ReceiptDeskQuery;
import com.zhul.erp.modules.sales.dto.ReceiptDeskRowVO;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;

/** 收款登记：业务员上传水单（不计入到账），财务登记与作废到账；收款记在 PI 上 */
public interface PaymentReceiptService {

    /**
     * receivedCny：外币单据的客户实付人民币（选填，openspec rmb-wallet-receipt）；
     * fee：手续费（选填，openspec feedback-1211），填了客户实付人民币时为人民币，否则为单据币种
     */
    PiVO uploadSlip(Long piId, List<MultipartFile> files, BigDecimal amount, LocalDate paidDate, String paymentMethod, String note,
                    BigDecimal receivedCny, BigDecimal fee);

    PiVO deleteSlip(Long piId, Long slipId);

    /** 水单附件的临时访问链接（浏览器内预览） */
    FileLink slipLink(Long piId, Long slipId, int index);

    PiVO confirm(Long piId, ConfirmReceiptRequest req);

    PiVO voidReceipt(Long piId, Long receiptId, String reason);

    /** 业务员登记平台收款（线上付款方式），登记即计入到账 */
    PiVO platformReceipt(Long piId, com.zhul.erp.modules.sales.dto.PlatformReceiptRequest req);

    /** 可认领到这张 PI 的未认领到账（同币种） */
    List<com.zhul.erp.modules.sales.dto.ReceiptRowVO> claimable(Long piId);

    /** 把一笔未认领到账认领到 PI */
    PiVO claim(Long piId, com.zhul.erp.modules.sales.dto.ClaimReceiptRequest req);

    /** 到账登记工作列表：默认只列有待确认水单、或已有到账但未收齐的 PI */
    PageResult<ReceiptDeskRowVO> desk(ReceiptDeskQuery query);

    /** 可记为手续费的差额上限（PI 币种金额） */
    BigDecimal feeTolerance();

    /** 当前系统汇率（1 外币 = 人民币）；没有设置时为空。登记人民币收款时核对折合汇率用（openspec rmb-wallet-receipt） */
    BigDecimal systemRate(String currencyCode);

    // ---------------------------------------------------------------- 手动创建的订单：收款直接登记在订单上

    com.zhul.erp.modules.sales.dto.SalesOrderVO uploadOrderSlip(Long soId, List<MultipartFile> files, BigDecimal amount, LocalDate paidDate,
                                                               String paymentMethod, String note, BigDecimal receivedCny, BigDecimal fee);

    com.zhul.erp.modules.sales.dto.SalesOrderVO deleteOrderSlip(Long soId, Long slipId);

    FileLink orderSlipLink(Long soId, Long slipId, int index);

    /** 未认领到账追加附件（银行回单等），合计最多 5 个 */
    com.zhul.erp.modules.sales.dto.ReceiptRowVO addUnclaimedFiles(Long receiptId, List<MultipartFile> files);

    /** 财务查看到账附件 */
    FileLink receiptFileLink(Long receiptId, int index);

    /** 业务员认领时查看候选到账的附件（PI / 手动订单必须可见，到账须未认领且同币种） */
    FileLink claimableFileLink(Long piId, Long receiptId, int index);

    FileLink orderClaimableFileLink(Long soId, Long receiptId, int index);

    com.zhul.erp.modules.sales.dto.SalesOrderVO confirmOrder(Long soId, ConfirmReceiptRequest req);

    com.zhul.erp.modules.sales.dto.SalesOrderVO voidOrderReceipt(Long soId, Long receiptId, String reason);

    /** 手动订单抵扣客户余额（spec sales/payment-receipt「手动订单抵扣客户余额」） */
    com.zhul.erp.modules.sales.dto.SalesOrderVO orderCredit(Long soId, java.math.BigDecimal amount);

    com.zhul.erp.modules.sales.dto.SalesOrderVO orderPlatformReceipt(Long soId, com.zhul.erp.modules.sales.dto.PlatformReceiptRequest req);

    List<com.zhul.erp.modules.sales.dto.ReceiptRowVO> orderClaimable(Long soId);

    com.zhul.erp.modules.sales.dto.SalesOrderVO claimToOrder(Long soId, com.zhul.erp.modules.sales.dto.ClaimReceiptRequest req);
}
