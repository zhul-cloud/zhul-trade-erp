package com.zhul.erp.modules.attachment.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.framework.storage.UploadRules;
import com.zhul.erp.framework.storage.VideoTranscoder;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.dto.ModelTagVO;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.entity.BizAttachmentModelDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.attachment.repository.BizAttachmentModelMapper;
import com.zhul.erp.modules.attachment.support.ModelFolderResolver;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.sales.support.PiStore;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 业务附件：先上传拿到 ID（owner_id = 0），保存单据时挂到单据上；24 小时内没挂上的清理掉。
 * 图片 JPG / PNG / WEBP 不超过 10MB，视频 MP4 / MOV 不超过 95MB，按文件内容识别。
 * 文件按所属单据类型放到对应环节的目录（实拍任务按品牌与型号），图片上传时压缩，视频上传后在后台转码。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AttachmentService {

    public static final String SHIPMENT = "SHIPMENT";
    public static final String RECEIPT = "RECEIPT";
    public static final String SHOOT = "SHOOT";
    /** 出运单的面单（PDF 或图片） */
    public static final String LOGISTICS = "LOGISTICS";
    /** 付款单、供应商退款的截图（图片或 PDF） */
    public static final String PAYMENT = "PAYMENT";
    /** 报销用的付款截图：国内快递运费、退货运费（补传在来源上）、费用单凭证、报销付款的转账截图 */
    public static final String COURIER_PROOF = "COURIER_PROOF";
    public static final String RETURN_PROOF = "RETURN_PROOF";
    public static final String EXPENSE = "EXPENSE";
    public static final String REIMBURSE = "REIMBURSE";
    /** 采购订单的电子发票 */
    public static final String PO_INVOICE = "PO_INVOICE";
    /** 退款单与其他收入的凭证 */
    public static final String REFUND = "REFUND";
    public static final String OTHER_INCOME = "OTHER_INCOME";
    /** 客户余额手工调整的凭证 */
    public static final String CREDIT = "CREDIT";
    /** 询价回价的截图、报价单（图片或 PDF），挂在回价上，修改回价时搬到新版本 */
    public static final String SOURCING_QUOTE = "SOURCING_QUOTE";
    /** 采购给已回价型号补传的实物图，挂在询盘型号上，与回价分开（openspec feedback-1223-flow） */
    public static final String SOURCING_PHOTO = "SOURCING_PHOTO";
    /** 验收入库的不良品照片（素材库「到货异常」） */
    public static final String RECEIPT_DEFECT = "RECEIPT_DEFECT";
    /** 打包出库的打包照片（素材库「打包发货」） */
    public static final String PACKING = "PACKING";
    /** 素材库里为某个型号上传的网络图片，挂在素材索引上 */
    public static final String NETWORK = "NETWORK";
    /** 销售订单附件：PI、合同、客户 PO 等，收 PDF、图片与 Excel */
    public static final String SALES_ORDER = "SALES_ORDER";
    /** 售后单证据、售后跟进附件、退货验收照片：图片、视频或 PDF */
    public static final String AFTER_SALES = "AFTER_SALES";
    public static final String AFTER_SALES_LOG = "AFTER_SALES_LOG";
    public static final String SALES_RETURN = "SALES_RETURN";
    /** 退货入库单、采购退货单、退款申请（spec system/file-attachment「单据附件与预览」） */
    public static final String RETURN_RECEIPT = "RETURN_RECEIPT";
    public static final String PURCHASE_RETURN = "PURCHASE_RETURN";
    public static final String REFUND_REQUEST = "REFUND_REQUEST";
    /** 销售出库单、出运单的单据附件（与打包照片、面单分开；change warehouse-logistics-docs） */
    public static final String OUTBOUND = "OUTBOUND";
    public static final String LOGISTICS_DOC = "LOGISTICS_DOC";
    /** 收款单补充的附件（如银行回单；登记时的到账凭证仍在 payment_receipt.file_keys；change finance-cash-docs） */
    public static final String PAYMENT_RECEIPT = "PAYMENT_RECEIPT";
    /** 应付单、结汇单的附件（对账单、发票、结汇回单；change finance-ap-fx-docs） */
    public static final String PAYABLE = "PAYABLE";
    public static final String FX_SETTLEMENT = "FX_SETTLEMENT";
    /** 汇兑差异单 */
    public static final String FX_DIFFERENCE = "FX_DIFFERENCE";
    /** 兼职结算单的转账凭证与补充附件（openspec part-time-sourcing-settlement） */
    public static final String PART_TIME_SETTLEMENT = "PART_TIME";
    /** 工资表的转账凭证与附件（spec finance/payroll）：只在工资表里看得到 */
    public static final String PAY_SHEET = "PAY_SHEET";
    /** 其他出库单附件：照片、报废证明等 */
    public static final String OTHER_OUTBOUND = "OTHER_OUTBOUND";
    /** 成本调整单附件：汇率说明、费用凭证等 */
    public static final String COST_ADJUST = "COST_ADJUST";
    /** 转账单附件：网银回单等 */
    public static final String FUND_TRANSFER = "FUND_TRANSFER";
    /** 对账截图：网银、平台后台的余额截图 */
    public static final String FUND_RECONCILE = "FUND_RECONCILE";
    /**
     * 报价单、PI、询盘单的单据附件（openspec quote-pi-inquiry-docs）。询盘单的这类附件是录入之后补充的资料，
     * 与 customer_inquiry_attachment 里的原始附件分开：不参与 AI 解析，也不计入询盘大附件的大小合计
     */
    public static final String QUOTATION = "QUOTATION";
    public static final String PI = "PI";
    public static final String CUSTOMER_INQUIRY = "CUSTOMER_INQUIRY";
    /** 交付跟进导出的客户清单（PDF、Excel），挂在导出记录上（openspec sales-shipping-workbench） */
    public static final String CUSTOMER_DOC = "CUSTOMER_DOC";
    /** 聊天截图与导出的聊天文件（openspec chat-upload）；截图保持原尺寸，导出文件由聊天上传接口存入 */
    public static final String CHAT_UPLOAD = "CHAT_UPLOAD";
    /** 发品：执行人的截图（挂在发品任务上）、店铺模板的公司图片（openspec listing-sheet） */
    public static final String LISTING = "LISTING";
    public static final String LISTING_STORE = "LISTING_STORE";
    private static final Set<String> AFTER_SALES_TYPES = Set.of(AFTER_SALES, AFTER_SALES_LOG);
    /** 单据附件：图片、视频、PDF 与 Excel，每单最多 20 个 */
    private static final Set<String> DOCUMENT_TYPES = Set.of(SALES_RETURN, RETURN_RECEIPT, PURCHASE_RETURN, REFUND_REQUEST,
            OUTBOUND, LOGISTICS_DOC, PAYMENT_RECEIPT, PAYABLE, FX_SETTLEMENT, FX_DIFFERENCE, PART_TIME_SETTLEMENT, PAY_SHEET, OTHER_OUTBOUND,
            COST_ADJUST, FUND_TRANSFER, QUOTATION, PI, CUSTOMER_INQUIRY);
    /** 只收图片或 PDF 的归属类型 */
    private static final Set<String> PROOF_TYPES = Set.of(PAYMENT, COURIER_PROOF, RETURN_PROOF, EXPENSE, REIMBURSE, PO_INVOICE, REFUND, OTHER_INCOME,
            SOURCING_QUOTE, CREDIT, FUND_RECONCILE);
    public static final Map<String, Integer> MAX_PER_OWNER = Map.ofEntries(Map.entry(SHIPMENT, 20), Map.entry(RECEIPT, 20),
            Map.entry(SHOOT, 30), Map.entry(LOGISTICS, 10), Map.entry(PAYMENT, 10), Map.entry(COURIER_PROOF, 10),
            Map.entry(RETURN_PROOF, 10), Map.entry(EXPENSE, 10), Map.entry(REIMBURSE, 10), Map.entry(PO_INVOICE, 10),
            Map.entry(REFUND, 10), Map.entry(OTHER_INCOME, 10), Map.entry(CREDIT, 10), Map.entry(SOURCING_QUOTE, 5), Map.entry(SOURCING_PHOTO, 20),
            Map.entry(RECEIPT_DEFECT, 20),
            Map.entry(PACKING, 100), Map.entry(NETWORK, 1), Map.entry(CUSTOMER_DOC, 2), Map.entry(SALES_ORDER, 10),
            Map.entry(AFTER_SALES, 20), Map.entry(AFTER_SALES_LOG, 10), Map.entry(SALES_RETURN, 20),
            Map.entry(RETURN_RECEIPT, 20), Map.entry(PURCHASE_RETURN, 20), Map.entry(REFUND_REQUEST, 20),
            Map.entry(OUTBOUND, 20), Map.entry(LOGISTICS_DOC, 20), Map.entry(PAYMENT_RECEIPT, 20),
            Map.entry(PAYABLE, 20), Map.entry(FX_SETTLEMENT, 20), Map.entry(FX_DIFFERENCE, 20), Map.entry(PART_TIME_SETTLEMENT, 20), Map.entry(PAY_SHEET, 20), Map.entry(OTHER_OUTBOUND, 20),
            Map.entry(COST_ADJUST, 20), Map.entry(FUND_TRANSFER, 20), Map.entry(FUND_RECONCILE, 5),
            Map.entry(QUOTATION, 20), Map.entry(PI, 20), Map.entry(CUSTOMER_INQUIRY, 20), Map.entry(CHAT_UPLOAD, 20),
            Map.entry(LISTING, 20), Map.entry(LISTING_STORE, 30));
    /** 只收图片的归属类型（不传视频） */
    private static final Set<String> IMAGE_ONLY_TYPES = Set.of(RECEIPT_DEFECT, PACKING, NETWORK, SOURCING_PHOTO, LISTING, LISTING_STORE);
    public static final int IMAGE = 1;
    public static final int VIDEO = 2;
    public static final int FILE = 3;

    private static final Set<String> IMAGE_EXTS = Set.of("jpg", "png", "webp");
    private static final Set<String> VIDEO_EXTS = Set.of("mp4", "mov");
    private static final Set<String> FACE_SHEET_EXTS = Set.of("pdf", "jpg", "png", "webp");
    private static final Set<String> DOC_EXTS = Set.of("pdf", "jpg", "png", "webp", "xlsx", "xls");
    private static final long IMAGE_MAX = 10L * 1024 * 1024;
    private static final String DOCUMENT_MESSAGE = "只支持图片、视频、PDF 与 Excel";
    private static final long VIDEO_MAX = 95L * 1024 * 1024;
    /** 客户清单带照片，比普通单据附件大 */
    private static final long CUSTOMER_DOC_MAX = 100L * 1024 * 1024;

    /** 所属单据类型 → 存储目录对应的业务环节 */
    private static final Map<String, StorageArea> AREAS = Map.ofEntries(Map.entry(SHIPMENT, StorageArea.SHIPMENT),
            Map.entry(RECEIPT, StorageArea.RECEIPT), Map.entry(SHOOT, StorageArea.MEDIA), Map.entry(LOGISTICS, StorageArea.LOGISTICS),
            Map.entry(PAYMENT, StorageArea.FINANCE), Map.entry(COURIER_PROOF, StorageArea.FINANCE),
            Map.entry(RETURN_PROOF, StorageArea.FINANCE), Map.entry(EXPENSE, StorageArea.FINANCE),
            Map.entry(REIMBURSE, StorageArea.FINANCE), Map.entry(REFUND, StorageArea.FINANCE),
            Map.entry(OTHER_INCOME, StorageArea.FINANCE), Map.entry(CREDIT, StorageArea.FINANCE), Map.entry(PO_INVOICE, StorageArea.PURCHASE),
            Map.entry(SOURCING_QUOTE, StorageArea.SOURCING), Map.entry(SOURCING_PHOTO, StorageArea.SOURCING),
            Map.entry(RECEIPT_DEFECT, StorageArea.RECEIPT),
            Map.entry(PACKING, StorageArea.PACKING), Map.entry(NETWORK, StorageArea.MEDIA),
            Map.entry(SALES_ORDER, StorageArea.SALES), Map.entry(AFTER_SALES, StorageArea.SALES),
            Map.entry(AFTER_SALES_LOG, StorageArea.SALES), Map.entry(SALES_RETURN, StorageArea.SALES),
            Map.entry(RETURN_RECEIPT, StorageArea.RECEIPT), Map.entry(PURCHASE_RETURN, StorageArea.PURCHASE),
            Map.entry(REFUND_REQUEST, StorageArea.FINANCE), Map.entry(OUTBOUND, StorageArea.PACKING),
            Map.entry(LOGISTICS_DOC, StorageArea.LOGISTICS), Map.entry(PAYMENT_RECEIPT, StorageArea.FINANCE),
            Map.entry(PAYABLE, StorageArea.FINANCE), Map.entry(FX_SETTLEMENT, StorageArea.FINANCE), Map.entry(FX_DIFFERENCE, StorageArea.FINANCE),
            Map.entry(PART_TIME_SETTLEMENT, StorageArea.FINANCE), Map.entry(PAY_SHEET, StorageArea.FINANCE),
            Map.entry(OTHER_OUTBOUND, StorageArea.RECEIPT), Map.entry(COST_ADJUST, StorageArea.FINANCE),
            Map.entry(FUND_TRANSFER, StorageArea.FINANCE), Map.entry(FUND_RECONCILE, StorageArea.FINANCE),
            Map.entry(QUOTATION, StorageArea.SALES), Map.entry(PI, StorageArea.SALES), Map.entry(CUSTOMER_INQUIRY, StorageArea.INQUIRY),
            Map.entry(CUSTOMER_DOC, StorageArea.SALES), Map.entry(CHAT_UPLOAD, StorageArea.CUSTOMER),
            Map.entry(LISTING, StorageArea.LISTING), Map.entry(LISTING_STORE, StorageArea.LISTING));

    private final BizAttachmentMapper mapper;
    private final BizAttachmentModelMapper tagMapper;
    private final FileStorageService files;
    private final VideoTranscoder transcoder;
    private final List<ModelFolderResolver> folders;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;

    /**
     * 上传附件。ownerId 选填：实拍任务等按型号归档的单据传入时，文件直接放到该型号的目录。
     */
    public AttachmentVO upload(String ownerType, Long ownerId, MultipartFile file) {
        requireOwnerType(ownerType);
        String name = file == null || file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase();
        boolean video = name.endsWith(".mp4") || name.endsWith(".mov")
                || (file != null && file.getContentType() != null && file.getContentType().startsWith("video/"));
        int tenantId = PiStore.tenantId();
        StorageArea area = AREAS.get(ownerType);
        FileStorageService.StoredFile s;
        int kind;
        if (CUSTOMER_DOC.equals(ownerType)) {
            s = files.store(area, tenantId, file, Set.of("pdf", "xlsx"), CUSTOMER_DOC_MAX, "客户清单只能是 PDF 或 Excel");
            kind = FILE;
        } else if (CHAT_UPLOAD.equals(ownerType)) {
            s = files.storeUnscaled(area, tenantId, file, IMAGE_EXTS, IMAGE_MAX, "只支持 JPG、PNG、WEBP 图片");
            kind = IMAGE;
        } else if (SALES_ORDER.equals(ownerType)) {
            s = files.store(area, tenantId, file, DOC_EXTS, IMAGE_MAX, "只支持 PDF、JPG、PNG、WEBP、Excel");
            kind = s.contentType().startsWith("image/") ? IMAGE : FILE;
        } else if (DOCUMENT_TYPES.contains(ownerType) && !video) {
            s = files.store(area, tenantId, file, DOC_EXTS, IMAGE_MAX, DOCUMENT_MESSAGE);
            kind = s.contentType().startsWith("image/") ? IMAGE : FILE;
        } else if (AFTER_SALES_TYPES.contains(ownerType) && !video) {
            s = files.store(area, tenantId, file, FACE_SHEET_EXTS, IMAGE_MAX, "只支持 PDF、JPG、PNG、WEBP 或 MP4、MOV 视频");
            kind = s.contentType().startsWith("image/") ? IMAGE : FILE;
        } else if (LOGISTICS.equals(ownerType) || PROOF_TYPES.contains(ownerType)) {
            s = files.store(area, tenantId, file, FACE_SHEET_EXTS, IMAGE_MAX,
                    PROOF_TYPES.contains(ownerType) ? "截图只支持 PDF、JPG、PNG、WEBP" : "面单只支持 PDF、JPG、PNG、WEBP");
            kind = s.contentType().startsWith("image/") ? IMAGE : FILE;
        } else if (video && !IMAGE_ONLY_TYPES.contains(ownerType)) {
            s = store(area, ownerType, ownerId, tenantId, file, VIDEO_EXTS, VIDEO_MAX,
                    DOCUMENT_TYPES.contains(ownerType) ? DOCUMENT_MESSAGE : "只支持 MP4、MOV 视频");
            kind = VIDEO;
        } else {
            s = store(area, ownerType, ownerId, tenantId, file, IMAGE_EXTS, IMAGE_MAX, "只支持 JPG、PNG、WEBP 图片");
            kind = IMAGE;
        }
        BizAttachmentDO a = new BizAttachmentDO();
        a.setTenantId(tenantId);
        a.setOwnerType(ownerType);
        a.setOwnerId(0L);
        a.setKind(kind);
        a.setStorage(s.storage());
        a.setFileKey(s.fileKey());
        a.setUrl("");
        a.setFileName(s.fileName());
        a.setFileSize(s.fileSize());
        a.setContentType(s.contentType());
        a.setProcessingStatus(kind == VIDEO ? VideoTranscoder.PROCESSING : VideoTranscoder.NONE);
        Long me = currentUser.resolve();
        a.setUploadedBy(me == null ? 0L : me);
        mapper.insert(a);
        if (kind == VIDEO) {
            transcode(a);
        }
        return toVos(List.of(a)).get(0);
    }

    /** 存下导出的聊天文件（txt、md、zip），调用方已解析通过；还没挂到上传记录上 */
    public BizAttachmentDO storeChatFile(MultipartFile file, String ext) {
        int tenantId = PiStore.tenantId();
        FileStorageService.StoredFile s = files.storeValidated(AREAS.get(CHAT_UPLOAD), tenantId, file, ext);
        BizAttachmentDO a = new BizAttachmentDO();
        a.setTenantId(tenantId);
        a.setOwnerType(CHAT_UPLOAD);
        a.setOwnerId(0L);
        a.setKind(FILE);
        a.setStorage(s.storage());
        a.setFileKey(s.fileKey());
        a.setUrl("");
        a.setFileName(s.fileName());
        a.setFileSize(s.fileSize());
        a.setContentType(s.contentType());
        a.setProcessingStatus(VideoTranscoder.NONE);
        Long me = currentUser.resolve();
        a.setUploadedBy(me == null ? 0L : me);
        mapper.insert(a);
        return a;
    }

    /** 所属单据类型对应的存储环节（历史文件迁移按它放目录） */
    public static StorageArea areaOf(String ownerType) {
        return AREAS.get(ownerType);
    }

    private FileStorageService.StoredFile store(StorageArea area, String ownerType, Long ownerId, int tenantId, MultipartFile file,
                                                Set<String> exts, long max, String message) {
        if (ownerId != null && ownerId > 0) {
            for (ModelFolderResolver r : folders) {
                if (r.ownerType().equals(ownerType)) {
                    String ext = UploadRules.check(file, exts, max, message);
                    return r.modelOf(ownerId, tenantId)
                            .map(m -> files.storeForModel(area, tenantId, m.brand(), m.model(), file, ext))
                            .orElseGet(() -> files.storeValidated(area, tenantId, file, ext));
                }
            }
        }
        return files.store(area, tenantId, file, exts, max, message);
    }

    /** 上传一张图片，直接放到指定型号的素材目录（素材库的网络图片），之后由调用方挂到归属上 */
    public AttachmentVO uploadForModel(String ownerType, String brand, String model, MultipartFile file) {
        requireOwnerType(ownerType);
        int tenantId = PiStore.tenantId();
        String ext = UploadRules.check(file, IMAGE_EXTS, IMAGE_MAX, "只支持 JPG、PNG、WEBP 图片");
        FileStorageService.StoredFile s = files.storeForModel(StorageArea.MEDIA, tenantId, brand, model, file, ext);
        BizAttachmentDO a = new BizAttachmentDO();
        a.setTenantId(tenantId);
        a.setOwnerType(ownerType);
        a.setOwnerId(0L);
        a.setKind(IMAGE);
        a.setStorage(s.storage());
        a.setFileKey(s.fileKey());
        a.setUrl("");
        a.setFileName(s.fileName());
        a.setFileSize(s.fileSize());
        a.setContentType(s.contentType());
        a.setProcessingStatus(VideoTranscoder.NONE);
        Long me = currentUser.resolve();
        a.setUploadedBy(me == null ? 0L : me);
        mapper.insert(a);
        return toVos(List.of(a)).get(0);
    }

    /** 视频后台转码：完成后换成转好的文件，失败时保留原视频。回调在转码线程里执行，没有租户上下文，按附件所属租户写回 */
    private void transcode(BizAttachmentDO a) {
        Long id = a.getId();
        Integer tenantId = a.getTenantId();
        transcoder.submit(a.getStorage(), a.getFileKey(), false, done -> TenantContext.runAs(tenantId, () -> {
            BizAttachmentDO upd = new BizAttachmentDO();
            upd.setId(id);
            upd.setFileKey(done.key());
            upd.setFileSize(done.size());
            upd.setContentType(done.contentType());
            upd.setFileName(UploadRules.withExt(a.getFileName(), "mp4"));
            upd.setProcessingStatus(VideoTranscoder.DONE);
            mapper.updateById(upd);
        }), () -> TenantContext.runAs(tenantId, () -> {
            BizAttachmentDO upd = new BizAttachmentDO();
            upd.setId(id);
            upd.setProcessingStatus(VideoTranscoder.FAILED);
            mapper.updateById(upd);
        }));
    }

    /** 服务重启时仍在转码中的视频重新排队 */
    @EventListener(ApplicationReadyEvent.class)
    public void resumeTranscoding() {
        // 跨租户的后台任务：按各行自己的租户处理，不由租户拦截器追加当前租户条件
        TenantScope.platform(() -> {
            List<BizAttachmentDO> pending = mapper.selectList(new LambdaQueryWrapper<BizAttachmentDO>()
                    .eq(BizAttachmentDO::getProcessingStatus, VideoTranscoder.PROCESSING)
                    .isNull(BizAttachmentDO::getDeletedAt));
            if (!pending.isEmpty()) {
                log.info("重新排队转码的视频 {} 个", pending.size());
                pending.forEach(this::transcode);
            }
        });
    }

    /** 把上传好的附件挂到单据上（还没挂的或已挂在这张单据上的），校验数量上限 */
    public void attach(String ownerType, Long ownerId, Collection<Long> ids) {
        int max = MAX_PER_OWNER.getOrDefault(ownerType, 20);
        attach(ownerType, ownerId, ids, max, "每张单据最多 " + max + " 个附件");
    }

    /** 上限随单据内容变化的（如验收照片按型号数）由调用方算好传入；overMessage 为超出时的提示 */
    public void attach(String ownerType, Long ownerId, Collection<Long> ids, int max, String overMessage) {
        if (ids == null || ids.isEmpty()) {
            return;
        }
        List<Long> keys = ids.stream().filter(Objects::nonNull).distinct().toList();
        List<BizAttachmentDO> rows = mapper.selectBatchIds(keys);
        // 还没挂到单据上的附件只有上传人能看，也只有上传人能挂（audit SEC-016）；后台任务没有当前用户，按调用方传入处理
        Long me = currentUser.resolve();
        for (BizAttachmentDO a : rows) {
            if (a.getDeletedAt() != null || !Objects.equals(a.getTenantId(), PiStore.tenantId()) || !ownerType.equals(a.getOwnerType())
                    || (a.getOwnerId() != 0 && !a.getOwnerId().equals(ownerId))
                    || (a.getOwnerId() == 0 && me != null && !Objects.equals(a.getUploadedBy(), me))) {
                throw new BizException("附件不存在，请重新上传");
            }
        }
        if (rows.size() != keys.size()) {
            throw new BizException("附件不存在，请重新上传");
        }
        mapper.update(null, new LambdaUpdateWrapper<BizAttachmentDO>()
                .set(BizAttachmentDO::getOwnerId, ownerId)
                .in(BizAttachmentDO::getId, keys)
                .eq(BizAttachmentDO::getOwnerId, 0L));
        if (mapper.selectCount(owned(ownerType, List.of(ownerId))) > max) {
            throw new BizException(overMessage);
        }
    }

    /**
     * 把已挂在 fromOwnerId 上的附件复制一份挂到 toOwnerId（共用同一个存储文件，各自一条附件记录），
     * 用于一次上传、多张单据共用的截图；附件只做软删除，删除其中一条不影响其他单据
     */
    public void copy(String ownerType, Long fromOwnerId, Long toOwnerId, Collection<Long> ids) {
        List<Long> keys = ids == null ? List.of() : ids.stream().filter(Objects::nonNull).distinct().toList();
        if (keys.isEmpty()) {
            return;
        }
        List<BizAttachmentDO> rows = mapper.selectBatchIds(keys);
        if (rows.size() != keys.size()) {
            throw new BizException("附件不存在，请重新上传");
        }
        for (BizAttachmentDO a : rows) {
            if (a.getDeletedAt() != null || !Objects.equals(a.getTenantId(), PiStore.tenantId()) || !ownerType.equals(a.getOwnerType())
                    || !Objects.equals(a.getOwnerId(), fromOwnerId)) {
                throw new BizException("附件不存在，请重新上传");
            }
            insertCopy(a, ownerType, toOwnerId);
        }
        if (mapper.selectCount(owned(ownerType, List.of(toOwnerId))) > MAX_PER_OWNER.getOrDefault(ownerType, 20)) {
            throw new BizException("每张单据最多 " + MAX_PER_OWNER.getOrDefault(ownerType, 20) + " 个附件");
        }
    }

    /**
     * 把一张单据上的全部附件复制一份挂到另一类单据上（共用同一个存储文件，各自一条附件记录），
     * 如私对私费用单的凭证同时作为那笔私对私付款的付款截图
     */
    public void copyAll(String fromType, Long fromOwnerId, String toType, Long toOwnerId) {
        for (BizAttachmentDO a : mapper.selectList(owned(fromType, List.of(fromOwnerId)).orderByAsc(BizAttachmentDO::getId))) {
            insertCopy(a, toType, toOwnerId);
        }
        if (mapper.selectCount(owned(toType, List.of(toOwnerId))) > MAX_PER_OWNER.getOrDefault(toType, 20)) {
            throw new BizException("每张单据最多 " + MAX_PER_OWNER.getOrDefault(toType, 20) + " 个附件");
        }
    }

    /**
     * 把一个已有文件（另一条附件或素材的存储文件，见 MediaLibraryService.reusableFile）作为新附件挂到单据上，共用同一个存储文件；
     * 校验数量上限。删除新附件只软删这一条记录，不影响原来的文件。
     */
    public void attachShared(BizAttachmentDO file, String ownerType, Long ownerId) {
        requireOwnerType(ownerType);
        insertCopy(file, ownerType, ownerId);
        if (mapper.selectCount(owned(ownerType, List.of(ownerId))) > MAX_PER_OWNER.getOrDefault(ownerType, 20)) {
            throw new BizException("每张单据最多 " + MAX_PER_OWNER.getOrDefault(ownerType, 20) + " 个附件");
        }
    }

    private void insertCopy(BizAttachmentDO a, String ownerType, Long ownerId) {
        BizAttachmentDO c = new BizAttachmentDO();
        c.setTenantId(a.getTenantId());
        c.setOwnerType(ownerType);
        c.setOwnerId(ownerId);
        c.setKind(a.getKind());
        c.setStorage(a.getStorage());
        c.setFileKey(a.getFileKey());
        c.setUrl(a.getUrl());
        c.setFileName(a.getFileName());
        c.setFileSize(a.getFileSize());
        c.setContentType(a.getContentType());
        c.setProcessingStatus(a.getProcessingStatus());
        c.setUploadedBy(a.getUploadedBy());
        mapper.insert(c);
    }

    /**
     * 把附件挂到新的归属上：还没挂的，或原来挂在 fromOwners 之一上的（如被新版本替换掉的旧回价），其余拒绝；校验数量上限
     */
    public void reassign(String ownerType, Collection<Long> ids, Collection<Long> fromOwners, Long toOwner) {
        List<Long> keys = ids == null ? List.of() : ids.stream().filter(Objects::nonNull).distinct().toList();
        if (keys.isEmpty()) {
            return;
        }
        List<BizAttachmentDO> rows = mapper.selectBatchIds(keys);
        // 与 attach 一致：还没挂上的附件只有上传人能挂（audit SEC-016）
        Long me = currentUser.resolve();
        for (BizAttachmentDO a : rows) {
            if (a.getDeletedAt() != null || !Objects.equals(a.getTenantId(), PiStore.tenantId()) || !ownerType.equals(a.getOwnerType())
                    || (a.getOwnerId() != 0 && !fromOwners.contains(a.getOwnerId()))
                    || (a.getOwnerId() == 0 && me != null && !Objects.equals(a.getUploadedBy(), me))) {
                throw new BizException("附件不存在，请重新上传");
            }
        }
        if (rows.size() != keys.size()) {
            throw new BizException("附件不存在，请重新上传");
        }
        int max = MAX_PER_OWNER.getOrDefault(ownerType, 20);
        if (keys.size() > max) {
            throw new BizException("每条最多 " + max + " 个附件");
        }
        mapper.update(null, new LambdaUpdateWrapper<BizAttachmentDO>()
                .set(BizAttachmentDO::getOwnerId, toOwner)
                .in(BizAttachmentDO::getId, keys));
    }

    /** 修改单据时：附件以 ids 为准，不在其中的软删除，新的挂上 */
    public void sync(String ownerType, Long ownerId, Collection<Long> ids) {
        Set<Long> keep = ids == null ? Set.of() : ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        LambdaQueryWrapper<BizAttachmentDO> gone = owned(ownerType, List.of(ownerId));
        if (!keep.isEmpty()) {
            gone.notIn(BizAttachmentDO::getId, keep);
        }
        mapper.selectList(gone).forEach(a -> {
            a.setDeletedAt(LocalDateTime.now());
            mapper.updateById(a);
        });
        attach(ownerType, ownerId, keep);
    }

    /**
     * 同步附件，但只删除 known 里被去掉的：known 是对方打开编辑时看到的附件，之后别人新加的不受影响。
     * known 为 null 时等同 {@link #sync}。
     */
    public void syncKnown(String ownerType, Long ownerId, Collection<Long> ids, Collection<Long> known) {
        if (known == null) {
            sync(ownerType, ownerId, ids);
            return;
        }
        Set<Long> keep = ids == null ? Set.of() : ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        List<Long> drop = known.stream().filter(Objects::nonNull).filter(k -> !keep.contains(k)).distinct().toList();
        if (!drop.isEmpty()) {
            mapper.selectList(owned(ownerType, List.of(ownerId)).in(BizAttachmentDO::getId, drop)).forEach(a -> {
                a.setDeletedAt(LocalDateTime.now());
                mapper.updateById(a);
            });
        }
        attach(ownerType, ownerId, keep);
    }

    /** 单据的附件，按上传先后 */
    public Map<Long, List<AttachmentVO>> list(String ownerType, Collection<Long> ownerIds) {
        List<Long> keys = ownerIds.stream().filter(Objects::nonNull).distinct().toList();
        if (keys.isEmpty()) {
            return Map.of();
        }
        List<BizAttachmentDO> rows = mapper.selectList(owned(ownerType, keys).orderByAsc(BizAttachmentDO::getId));
        Map<Long, AttachmentVO> vos = toVos(rows).stream().collect(Collectors.toMap(AttachmentVO::getId, v -> v));
        Map<Long, List<AttachmentVO>> out = new LinkedHashMap<>();
        for (BizAttachmentDO a : rows) {
            out.computeIfAbsent(a.getOwnerId(), k -> new java.util.ArrayList<>()).add(vos.get(a.getId()));
        }
        return out;
    }

    public List<AttachmentVO> listOf(String ownerType, Long ownerId) {
        return list(ownerType, List.of(ownerId)).getOrDefault(ownerId, List.of());
    }

    public Map<Long, Long> counts(String ownerType, Collection<Long> ownerIds) {
        Map<Long, Long> out = new HashMap<>();
        list(ownerType, ownerIds).forEach((k, v) -> out.put(k, (long) v.size()));
        return out;
    }

    /** 从单据上删除一个附件（软删除） */
    public void remove(String ownerType, Long ownerId, Long attachmentId) {
        BizAttachmentDO a = attachmentId == null ? null : mapper.selectById(attachmentId);
        if (a == null || a.getDeletedAt() != null || !Objects.equals(a.getTenantId(), PiStore.tenantId())
                || !ownerType.equals(a.getOwnerType()) || !Objects.equals(a.getOwnerId(), ownerId)) {
            throw new BizException("附件不存在");
        }
        a.setDeletedAt(LocalDateTime.now());
        mapper.updateById(a);
    }

    /** 本租户的附件；调用方已按所属单据类型校验过菜单权限 */
    public BizAttachmentDO require(Long id) {
        BizAttachmentDO a = id == null ? null : mapper.selectById(id);
        if (a == null || a.getDeletedAt() != null || !Objects.equals(a.getTenantId(), PiStore.tenantId())) {
            throw new BizException("附件不存在");
        }
        return a;
    }

    /** 附件的临时访问链接；调用方已按所属单据类型校验过菜单权限 */
    public FileLink link(BizAttachmentDO a, boolean download) {
        return files.link(a.getStorage(), a.getFileKey(), a.getFileName(), download);
    }

    /** 上传后 24 小时还没挂到单据上的附件软删除 */
    @Scheduled(fixedDelay = 3_600_000L, initialDelay = 600_000L)
    public void cleanupOrphans() {
        // 跨租户的后台任务：按各行自己的租户处理，不由租户拦截器追加当前租户条件
        TenantScope.platform(() -> {
            mapper.update(null, new LambdaUpdateWrapper<BizAttachmentDO>()
                    .set(BizAttachmentDO::getDeletedAt, LocalDateTime.now())
                    .eq(BizAttachmentDO::getOwnerId, 0L)
                    .isNull(BizAttachmentDO::getDeletedAt)
                    .lt(BizAttachmentDO::getCreateTime, LocalDateTime.now().minusHours(24)));
        });
    }

    private LambdaQueryWrapper<BizAttachmentDO> owned(String ownerType, Collection<Long> ownerIds) {
        return new LambdaQueryWrapper<BizAttachmentDO>()
                .eq(BizAttachmentDO::getTenantId, PiStore.tenantId())
                .eq(BizAttachmentDO::getOwnerType, ownerType)
                .in(BizAttachmentDO::getOwnerId, ownerIds)
                .isNull(BizAttachmentDO::getDeletedAt);
    }

    private static void requireOwnerType(String ownerType) {
        if (!MAX_PER_OWNER.containsKey(ownerType)) {
            throw new BizException("附件类型不正确");
        }
    }

    private List<AttachmentVO> toVos(List<BizAttachmentDO> rows) {
        Map<Long, String> users = lookups.userNames(rows.stream().map(BizAttachmentDO::getUploadedBy).toList());
        Map<Long, List<ModelTagVO>> tags = rows.isEmpty() ? Map.of() : tagMapper.selectList(new LambdaQueryWrapper<BizAttachmentModelDO>()
                        .in(BizAttachmentModelDO::getAttachmentId, rows.stream().map(BizAttachmentDO::getId).toList())
                        .isNull(BizAttachmentModelDO::getDeletedAt)
                        .orderByAsc(BizAttachmentModelDO::getId)).stream()
                .collect(Collectors.groupingBy(BizAttachmentModelDO::getAttachmentId,
                        Collectors.mapping(t -> new ModelTagVO(t.getBrand(), t.getModel()), Collectors.toList())));
        Long me = currentUser.resolve();
        return rows.stream().map(a -> {
            AttachmentVO vo = new AttachmentVO();
            vo.setMine(me != null && Objects.equals(a.getUploadedBy(), me));
            vo.setId(a.getId());
            vo.setKind(a.getKind());
            vo.setFileName(a.getFileName());
            vo.setFileSize(a.getFileSize());
            vo.setContentType(a.getContentType());
            vo.setProcessingStatus(a.getProcessingStatus());
            vo.setModels(tags.getOrDefault(a.getId(), List.of()));
            vo.setUploadedByName(users.get(a.getUploadedBy()));
            vo.setCreateTime(a.getCreateTime());
            return vo;
        }).toList();
    }
}
