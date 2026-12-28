package com.zhul.erp.modules.finance.service;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.document.support.DocumentConverter;
import com.zhul.erp.modules.finance.dto.ExportPaySheetRequest;
import com.zhul.erp.modules.finance.entity.PaySheetDO;
import com.zhul.erp.modules.finance.entity.PaySheetLineDO;
import com.zhul.erp.modules.finance.support.PayrollWorkbook;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.tenant.repository.TenantMapper;
import com.zhul.erp.modules.tenant.entity.TenantDO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** 工资表与工资条导出（spec finance/payroll「工资表导出」）；每次导出记操作日志，不记金额 */
@Service
@RequiredArgsConstructor
public class PaySheetExportService {

    private static final int JPEG_WIDTH = 2400;

    public record ExportFile(String name, byte[] bytes) {
    }

    private final PaySheetService sheets;
    private final PayrollLinks links;
    private final BusinessUnitService units;
    private final TenantMapper tenantMapper;
    private final DocumentConverter converter;
    private final LogService logService;

    public ExportFile export(Long id, ExportPaySheetRequest req) {
        PaySheetDO s = sheets.require(id);
        if (s.getStatus() == PayrollLinks.VOIDED) {
            throw new BizException("工资表已作废，不能导出");
        }
        boolean draft = s.getStatus() == PayrollLinks.DRAFT;
        String unit = PaySheetService.unitName(s, units.names());
        TenantDO tenant = tenantMapper.selectById(TenantContext.getTenantId());
        String company = tenant == null ? "" : tenant.getName();
        List<PaySheetLineDO> all = links.lines(id);
        List<Long> ids = req.getLineIds() == null ? List.of() : req.getLineIds().stream().distinct().toList();
        List<PaySheetLineDO> chosen = ids.stream().map(x -> PaySheetService.lineOf(all, x)).toList();
        ExportFile file;
        if (chosen.isEmpty()) {
            file = file(s.getPayMonth() + " 工资表 " + unit, PayrollWorkbook.sheet(company, unit, s, all, draft), req.getFormat());
        } else if (chosen.size() == 1) {
            file = slip(company, unit, s, chosen.get(0), draft, req.getFormat(), new HashSet<>());
        } else {
            Set<String> names = new HashSet<>();
            file = zip(s.getPayMonth() + " 工资条 " + unit + ".zip",
                    chosen.stream().map(l -> slip(company, unit, s, l, draft, req.getFormat(), names)).toList());
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sheetNo", s.getSheetNo());
        m.put("content", chosen.isEmpty() ? "整张工资表" : "工资条");
        m.put("people", chosen.stream().map(PaySheetLineDO::getEmployeeName).toList());
        m.put("format", req.getFormat());
        logService.recordOperateLog("工资管理", "导出", null, m);
        return file;
    }

    private ExportFile slip(String company, String unit, PaySheetDO s, PaySheetLineDO l, boolean draft, String format, Set<String> names) {
        String base = s.getPayMonth() + " 工资条 " + l.getEmployeeName() + " " + unit;
        String name = base;
        // 同名的人各自一个文件
        for (int i = 2; !names.add(name); i++) {
            name = base + " " + i;
        }
        return file(name, PayrollWorkbook.slip(company, unit, s.getPayMonth(), l, draft), format);
    }

    private ExportFile file(String name, byte[] xlsx, String format) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-") + "." + format;
        return new ExportFile(safe, switch (format) {
            case "xlsx" -> xlsx;
            case "pdf" -> converter.toPdf(xlsx);
            default -> converter.toJpeg(converter.toPdf(xlsx), JPEG_WIDTH);
        });
    }

    private static ExportFile zip(String name, List<ExportFile> files) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
            for (ExportFile f : files) {
                z.putNextEntry(new ZipEntry(f.name()));
                z.write(f.bytes());
                z.closeEntry();
            }
        } catch (IOException e) {
            throw new BizException("打包失败，请重试", e);
        }
        return new ExportFile(name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-"), out.toByteArray());
    }
}
