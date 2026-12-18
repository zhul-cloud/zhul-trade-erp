package com.zhul.erp.modules.lead.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 收件规则（openspec lead-intake-rules「收件规则」）：本公司邮件开关、规则列表、近 7 天没收的平台邮件。
 *
 * @param blockCompany   本公司的邮件不收
 * @param companyDomains 本公司域名（各收信邮箱的域名，不含公共邮箱）
 * @param platforms      可选的平台，平台通知须属于平台的域名
 * @param skipped        最近到达的在前
 */
public record LeadReceiveRules(boolean blockCompany, List<String> companyDomains, List<Rule> rules,
                               List<Platform> platforms, List<Skipped> skipped) {

    /**
     * @param customerInvalid 预设的客户已删除，按没设处理
     * @param ownerInvalid    预设的负责人已停用，按没设处理
     * @param recentCount     近 7 天：不收为挡掉的封数，其他为收到的封数
     */
    public record Rule(Long id, int matchType, String matchValue, int action, int platformChannel,
                       Long customerId, String customerName, boolean customerInvalid,
                       Long ownerId, String ownerName, boolean ownerInvalid, int channel, String remark,
                       int status, int recentCount, Long sourceLeadId, LocalDateTime updateTime) {
    }

    public record Platform(int channel, String name, String domain) {
    }

    public record Skipped(int channel, String address, int count, LocalDateTime lastAt) {
    }

    /**
     * 新增或修改规则。只有固定询盘来源用预设，只有平台通知用平台。
     *
     * @param matchType    1-地址、2-域名
     * @param action       1-固定询盘来源、2-不收、3-平台通知
     * @param sourceLeadId 从线索添加时带上，写进操作日志
     */
    public record SaveRequest(@NotNull(message = "请选择按地址还是按域名") Integer matchType,
                              @NotBlank(message = "请填写发件人") @Size(max = 200, message = "发件人太长") String matchValue,
                              @NotNull(message = "请选择动作") Integer action,
                              Integer platformChannel, Long customerId, Long ownerId, Integer channel,
                              @Size(max = 200, message = "备注最多 200 字") String remark, Long sourceLeadId) {
    }

    public record AddRequest(@NotBlank(message = "请填写通知地址") String address) {
    }

    public record CompanyRequest(@NotNull(message = "请选择开或关") Boolean block) {
    }
}
