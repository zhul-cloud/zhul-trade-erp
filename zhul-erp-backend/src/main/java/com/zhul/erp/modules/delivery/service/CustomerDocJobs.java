package com.zhul.erp.modules.delivery.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.delivery.entity.CustomerDocExportDO;
import com.zhul.erp.modules.delivery.repository.CustomerDocExportMapper;
import com.zhul.erp.modules.delivery.support.DeliveryConstants;
import com.zhul.erp.modules.document.support.DocumentConverter;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.logistics.repository.OutboundOrderMapper;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.migration.service.LocalMultipartFile;
import com.zhul.erp.modules.system.notification.constants.NotificationNode;
import com.zhul.erp.modules.system.notification.service.NotificationService;
import com.zhul.erp.modules.system.notification.support.Notice;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.security.concurrent.DelegatingSecurityContextRunnable;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

/**
 * 客户清单的后台生成（openspec feedback-1215「后台导出」）：请求里只保存「生成中」的导出记录，
 * 生成 Excel、转 PDF、上传都在线程池 customer-doc-pool 里做，型号多时不再让页面等、也不会超过网关时限。
 * 完成或失败都通知导出人；PDF 没生成时 Excel 照常留档。服务重启时没做完的标为失败，由业务员重试。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class CustomerDocJobs implements DisposableBean {

    private static final String XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final String PDF = "application/pdf";
    private static final String FAILED = "生成出错";
    private static final String INTERRUPTED = "服务重启，生成中断";
    private static final int MAX_ERROR = 200;

    private final CustomerDocExportMapper mapper;
    private final SalesOrderMapper orderMapper;
    private final OutboundOrderMapper outboundMapper;
    private final AttachmentService attachments;
    private final DocumentConverter converter;
    private final NotificationService notifications;
    private final DocLogs docLogs;
    private final TransactionTemplate tx;

    /** 正在生成的单据（租户:类型:单据 ID），同一张单不重复生成 */
    private final Set<String> running = ConcurrentHashMap.newKeySet();
    private final AtomicInteger threadNo = new AtomicInteger();
    /** PDF 转换本身一次只做一份；两个线程让 Excel 的生成和上传不用等前一份转完 */
    private final ThreadPoolExecutor pool = new ThreadPoolExecutor(2, 2, 60, TimeUnit.SECONDS, new ArrayBlockingQueue<>(50),
            r -> {
                Thread t = new Thread(r, "customer-doc-pool-" + threadNo.incrementAndGet());
                t.setDaemon(true);
                return t;
            });

    /**
     * @param title      通知里的名称，如「到货清单 SO20261205003」
     * @param fileBase   文件名（不含扩展名）
     * @param xlsx       生成 Excel，在后台线程里执行
     * @param soIds      完成后记操作日志的销售订单
     * @param logContent 操作日志内容
     */
    public record Job(CustomerDocExportDO record, String title, String customer, String fileBase, Supplier<byte[]> xlsx,
                      List<Long> soIds, String logContent) {
    }

    /** 保存「生成中」的记录并排队；withRecord 与记录在同一个事务里保存（到货清单的风险天数） */
    public void start(Job job, Runnable withRecord) {
        CustomerDocExportDO e = job.record();
        String key = e.getTenantId() + ":" + e.getDocKind() + ":"
                + (e.getDocKind() == DeliveryConstants.DOC_ARRIVAL ? e.getSoId() : e.getOutboundId());
        if (!running.add(key)) {
            throw new BizException("这张清单正在生成，请等完成后再导出");
        }
        boolean queued = false;
        try {
            e.setHasPdf(0);
            e.setStatus(DeliveryConstants.EXPORT_RUNNING);
            e.setError("");
            tx.executeWithoutResult(s -> {
                withRecord.run();
                mapper.insert(e);
            });
            // 带上登录人：附件上传人、操作日志的操作人与当场导出时一致
            pool.execute(new DelegatingSecurityContextRunnable(() -> TenantContext.runAs(e.getTenantId(), () -> {
                try {
                    run(job);
                } finally {
                    running.remove(key);
                }
            })));
            queued = true;
        } catch (RejectedExecutionException ex) {
            finishFailed(e.getId(), "排队的清单太多");
            throw new BizException("正在生成的清单太多，请稍后再试", ex);
        } finally {
            if (!queued) {
                running.remove(key);
            }
        }
    }

    private void run(Job job) {
        Long id = job.record().getId();
        String error;
        try {
            byte[] xlsx = job.xlsx().get();
            byte[] pdf = null;
            String pdfError = "";
            try {
                pdf = converter.toCustomerDocPdf(xlsx);
            } catch (BizException | UncheckedIOException ex) {
                log.warn("客户清单转 PDF 失败，只留 Excel，id={}：{}", id, ex.getMessage());
                pdfError = ex.getMessage();
            }
            if (Thread.currentThread().isInterrupted()) {
                // 服务正在停止：保持「生成中」，启动后由 failInterrupted 标为失败，不当成「PDF 没生成」
                return;
            }
            List<Long> files = new ArrayList<>(2);
            files.add(upload(job.fileBase() + ".xlsx", XLSX, xlsx));
            if (pdf != null) {
                files.add(upload(job.fileBase() + ".pdf", PDF, pdf));
            }
            finishDone(job, files, pdf != null, pdfError);
            error = pdfError;
        } catch (BizException ex) {
            log.warn("客户清单生成失败，id={}：{}", id, ex.getMessage());
            error = ex.getMessage();
            finishFailed(id, error);
        } catch (RuntimeException | OutOfMemoryError ex) {
            log.error("客户清单生成失败，id={}", id, ex);
            error = FAILED;
            finishFailed(id, error);
        }
        notify(job.record(), job.title(), error.isEmpty() ? job.customer() + " · 点开下载 PDF 或 Excel" : error + " · 点开重试",
                error.isEmpty());
    }

    private void finishDone(Job job, List<Long> files, boolean hasPdf, String pdfError) {
        CustomerDocExportDO e = job.record();
        String action = e.getDocKind() == DeliveryConstants.DOC_ARRIVAL ? "导出到货清单" : "导出发货清单";
        tx.executeWithoutResult(s -> {
            attachments.attach(AttachmentService.CUSTOMER_DOC, e.getId(), files);
            mapper.update(null, new LambdaUpdateWrapper<CustomerDocExportDO>()
                    .set(CustomerDocExportDO::getStatus, DeliveryConstants.EXPORT_DONE)
                    .set(CustomerDocExportDO::getHasPdf, hasPdf ? 1 : 0)
                    .set(CustomerDocExportDO::getError, cut(pdfError))
                    .set(CustomerDocExportDO::getUpdateTime, LocalDateTime.now())
                    .eq(CustomerDocExportDO::getId, e.getId()));
            job.soIds().forEach(so -> docLogs.add(DocumentType.SO, so, action,
                    job.logContent() + (hasPdf ? "" : "（PDF 没生成，只有 Excel）")));
        });
    }

    private void finishFailed(Long id, String error) {
        mapper.update(null, new LambdaUpdateWrapper<CustomerDocExportDO>()
                .set(CustomerDocExportDO::getStatus, DeliveryConstants.EXPORT_FAILED)
                .set(CustomerDocExportDO::getError, cut(error))
                .set(CustomerDocExportDO::getUpdateTime, LocalDateTime.now())
                .eq(CustomerDocExportDO::getId, id)
                .eq(CustomerDocExportDO::getStatus, DeliveryConstants.EXPORT_RUNNING));
    }

    /** 直接发给导出人：经 Notifier 会因为「操作人就是收件人」而不发。发送失败只记日志 */
    private void notify(CustomerDocExportDO e, String title, String content, boolean ok) {
        String link = DeliveryConstants.MENU + (e.getDocKind() == DeliveryConstants.DOC_ARRIVAL
                ? "?tab=arrival&open=" + e.getSoId() : "?tab=ship&open=" + e.getOutboundId());
        try {
            notifications.deliver(List.of(Notice.of(ok ? NotificationNode.CUSTOMER_DOC_READY : NotificationNode.CUSTOMER_DOC_FAILED,
                    title, link).merge(e.getId()).content(content).to(e.getOperatorId())), null);
        } catch (RuntimeException ex) {
            log.error("客户清单通知发送失败，id={}", e.getId(), ex);
        }
    }

    /** 导出人已经在页面上拿到结果：对应的通知标为已读 */
    public void seen(Long id) {
        notifications.readByKey(List.of(NotificationNode.CUSTOMER_DOC_READY, NotificationNode.CUSTOMER_DOC_FAILED), String.valueOf(id));
    }

    /** 服务重启时还在生成中的：标为失败并通知导出人，不会一直停在「生成中」 */
    @EventListener(ApplicationReadyEvent.class)
    public void failInterrupted() {
        List<CustomerDocExportDO> left = new ArrayList<>();
        // 跨租户的启动任务：各行按自己的租户处理
        TenantScope.platform(() -> left.addAll(mapper.selectList(new LambdaQueryWrapper<CustomerDocExportDO>()
                .select(CustomerDocExportDO::getId, CustomerDocExportDO::getTenantId, CustomerDocExportDO::getDocKind,
                        CustomerDocExportDO::getSoId, CustomerDocExportDO::getOutboundId, CustomerDocExportDO::getOperatorId)
                .eq(CustomerDocExportDO::getStatus, DeliveryConstants.EXPORT_RUNNING)
                .isNull(CustomerDocExportDO::getDeletedAt))));
        for (CustomerDocExportDO e : left) {
            TenantContext.runAs(e.getTenantId(), () -> {
                finishFailed(e.getId(), INTERRUPTED);
                notify(e, title(e), INTERRUPTED + " · 点开重试", false);
            });
        }
    }

    private String title(CustomerDocExportDO e) {
        if (e.getDocKind() == DeliveryConstants.DOC_ARRIVAL) {
            SalesOrderDO o = orderMapper.selectById(e.getSoId());
            return "到货清单 " + (o == null ? "" : o.getSoNo());
        }
        OutboundOrderDO o = outboundMapper.selectById(e.getOutboundId());
        return "发货清单 " + (o == null ? "" : o.getObNo());
    }

    private Long upload(String name, String contentType, byte[] content) {
        Path tmp = null;
        try {
            tmp = Files.createTempFile("customer-doc-", name.endsWith(".pdf") ? ".pdf" : ".xlsx");
            Files.write(tmp, content);
            return attachments.upload(AttachmentService.CUSTOMER_DOC, null, new LocalMultipartFile(tmp, name, contentType)).getId();
        } catch (IOException e) {
            throw new UncheckedIOException("保存清单文件失败", e);
        } finally {
            if (tmp != null) {
                try {
                    Files.deleteIfExists(tmp);
                } catch (IOException e) {
                    log.warn("删除临时文件失败：{}", tmp);
                }
            }
        }
    }

    private static String cut(String s) {
        return s == null ? "" : s.length() > MAX_ERROR ? s.substring(0, MAX_ERROR) : s;
    }

    @Override
    public void destroy() {
        pool.shutdownNow();
    }
}
