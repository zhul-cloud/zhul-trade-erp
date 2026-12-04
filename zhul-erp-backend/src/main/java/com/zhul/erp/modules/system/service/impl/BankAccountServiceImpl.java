package com.zhul.erp.modules.system.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.masterdata.constants.CustomerConstants;
import com.zhul.erp.modules.sales.support.PaymentMethods;
import com.zhul.erp.modules.system.dto.BankAccountVO;
import com.zhul.erp.modules.system.dto.SaveBankAccountRequest;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class BankAccountServiceImpl implements BankAccountService {

    private static final String MENU = "收款账户";
    public static final int TYPE_PUBLIC = 1;
    public static final int TYPE_PRIVATE = 2;
    public static final int CHANNEL_BANK = 1;
    public static final int CHANNEL_ALIPAY = 2;
    public static final int CHANNEL_WECHAT = 3;
    /** 平台账户：平台收款（阿里巴巴信用保障等）记到这里；默认账户按「收款平台 + 事业部 + 币种」分组，不占银行默认（BUS-115） */
    public static final int CHANNEL_PLATFORM = 4;

    private final BankAccountMapper mapper;
    private final LogService logService;
    private final BusinessUnitService businessUnitService;
    private final PaymentMethods paymentMethods;

    @Override
    public List<BankAccountVO> list() {
        return rows().stream()
                .sorted(Comparator.comparing(BankAccountDO::getCurrencyCode).thenComparing(BankAccountDO::getId))
                .map(a -> toVo(a, false)).toList();
    }

    @Override
    public List<BankAccountVO> enabledOptions(boolean includePlatform) {
        return rows().stream().filter(a -> Objects.equals(a.getStatus(), 1) && (includePlatform || !isPlatform(a)))
                .sorted(Comparator.comparing(BankAccountDO::getCurrencyCode).thenComparing(a -> -a.getIsDefault()))
                .map(a -> toVo(a, true)).toList();
    }

    @Override
    public BankAccountVO get(Integer id) {
        return toVo(require(id), true);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public BankAccountVO create(SaveBankAccountRequest req) {
        BankAccountDO a = new BankAccountDO();
        a.setTenantId(tenantId());
        apply(a, req);
        a.setBusinessUnitId(unitOf(req));
        a.setStatus(1);
        // 同一分组（事业部 + 币种，平台账户再加收款平台）的第一个启用对公账户自动成为默认；对私账户不当默认
        a.setIsDefault(isPublic(a) && groupDefault(a) == null ? 1 : 0);
        mapper.insert(a);
        logService.recordOperateLog(MENU, "新增收款账户", null, logView(a));
        return toVo(a, true);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public BankAccountVO update(Integer id, SaveBankAccountRequest req) {
        BankAccountDO a = require(id);
        Map<String, Object> before = logView(a);
        String oldGroup = groupKey(a);
        Integer oldUnit = a.getBusinessUnitId();
        apply(a, req);
        Integer newUnit = unitOf(req);
        BankAccountDO probe = new BankAccountDO();
        probe.setPlatformMethod(a.getPlatformMethod());
        probe.setBusinessUnitId(newUnit);
        probe.setCurrencyCode(a.getCurrencyCode());
        boolean moved = !oldGroup.equals(groupKey(probe));
        if ((moved || !isPublic(a)) && Objects.equals(a.getIsDefault(), 1)) {
            // 换了分组（币种、事业部或收款平台）：原分组的默认交给剩余的第一个启用账户，本账户在新分组里没有默认时才成为默认
            a.setIsDefault(0);
            mapper.updateById(a);
            promoteFirst(oldGroup, a.getId());
        }
        if (!Objects.equals(oldUnit, newUnit)) {
            mapper.update(null, new LambdaUpdateWrapper<BankAccountDO>()
                    .set(BankAccountDO::getBusinessUnitId, newUnit).eq(BankAccountDO::getId, a.getId()));
            a.setBusinessUnitId(newUnit);
        }
        if (Objects.equals(a.getStatus(), 1) && isPublic(a) && groupDefault(a) == null) {
            a.setIsDefault(1);
        }
        mapper.updateById(a);
        logService.recordOperateLog(MENU, "修改收款账户", before, logView(a));
        return toVo(a, true);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void setDefault(Integer id) {
        BankAccountDO a = require(id);
        if (!Objects.equals(a.getStatus(), 1)) {
            throw new BizException("停用的账户不能设为默认，请先启用");
        }
        if (!isPublic(a)) {
            throw new BizException("对私账户不能设为默认");
        }
        for (BankAccountDO other : rows()) {
            if (groupKey(other).equals(groupKey(a)) && Objects.equals(other.getIsDefault(), 1) && !other.getId().equals(id)) {
                other.setIsDefault(0);
                mapper.updateById(other);
            }
        }
        a.setIsDefault(1);
        mapper.updateById(a);
        logService.recordOperateLog(MENU, "设为默认收款账户", null, logView(a));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void setEnabled(Integer id, boolean enabled) {
        BankAccountDO a = require(id);
        if (!enabled && Objects.equals(a.getIsDefault(), 1)) {
            boolean othersEnabled = rows().stream().anyMatch(o -> !o.getId().equals(id) && groupKey(o).equals(groupKey(a))
                    && Objects.equals(o.getStatus(), 1) && isPublic(o));
            if (othersEnabled) {
                throw new BizException("这是 " + a.getCurrencyCode() + " 的默认账户，请先把另一个账户设为默认");
            }
            a.setIsDefault(0);
        }
        a.setStatus(enabled ? 1 : 0);
        if (enabled && isPublic(a) && groupDefault(a) == null) {
            a.setIsDefault(1);
        }
        mapper.updateById(a);
        logService.recordOperateLog(MENU, enabled ? "启用收款账户" : "停用收款账户", null, logView(a));
    }

    @Override
    public BankAccountDO defaultFor(Integer businessUnitId, String currencyCode) {
        return defaultIn(groupKey("", businessUnitId, currencyCode));
    }

    @Override
    public BankAccountDO platformDefault(String platformMethod, Integer businessUnitId, String currencyCode) {
        return defaultIn(groupKey(platformMethod, businessUnitId, currencyCode));
    }

    @Override
    public BankAccountDO requireBank(Integer id) {
        BankAccountDO a = requireEnabled(id);
        if (isPlatform(a)) {
            throw new BizException("平台账户只用于登记平台收款，请选择银行账户");
        }
        return a;
    }

    @Override
    public BankAccountDO requirePlatform(Integer id, String platformMethod, String methodName, String currencyCode) {
        if (id == null) {
            throw new BizException("请选择收款账户");
        }
        BankAccountDO a = requireEnabled(id);
        if (!isPlatform(a) || !Objects.equals(a.getPlatformMethod(), platformMethod)) {
            throw new BizException("收款账户需要是「" + methodName + "」的平台账户");
        }
        if (!Objects.equals(a.getCurrencyCode(), currencyCode)) {
            throw new BizException("收款账户的币种是 " + a.getCurrencyCode() + "，与单据币种 " + currencyCode + " 不一致");
        }
        return a;
    }

    private BankAccountDO defaultIn(String group) {
        return rows().stream().filter(a -> groupKey(a).equals(group) && Objects.equals(a.getStatus(), 1)
                && Objects.equals(a.getIsDefault(), 1)).findFirst().orElse(null);
    }

    private BankAccountDO groupDefault(BankAccountDO a) {
        return defaultIn(groupKey(a));
    }

    @Override
    public BankAccountDO requireEnabled(Integer id) {
        BankAccountDO a = id == null ? null : mapper.selectById(id);
        if (a == null || !Objects.equals(a.getTenantId(), tenantId()) || !Objects.equals(a.getStatus(), 1)) {
            throw new BizException("收款账户不存在或已停用，请重新选择");
        }
        return a;
    }

    private void promoteFirst(String group, Integer excludeId) {
        rows().stream().filter(o -> !o.getId().equals(excludeId) && groupKey(o).equals(group)
                        && Objects.equals(o.getStatus(), 1) && isPublic(o))
                .min(Comparator.comparing(BankAccountDO::getId))
                .ifPresent(o -> {
                    o.setIsDefault(1);
                    mapper.updateById(o);
                });
    }

    private void apply(BankAccountDO a, SaveBankAccountRequest r) {
        String currency = r.getCurrencyCode().trim().toUpperCase(Locale.ROOT);
        if (!CustomerConstants.CURRENCIES.contains(currency)) {
            throw new BizException("不支持的币种：" + r.getCurrencyCode());
        }
        a.setCurrencyCode(currency);
        int type = r.getAccountType() == null ? TYPE_PUBLIC : r.getAccountType();
        if (type != TYPE_PUBLIC && type != TYPE_PRIVATE) {
            throw new BizException("账户类型不正确");
        }
        a.setAccountType(type);
        int channel = r.getPayChannel() == null ? CHANNEL_BANK : r.getPayChannel();
        if (channel != CHANNEL_BANK && channel != CHANNEL_ALIPAY && channel != CHANNEL_WECHAT && channel != CHANNEL_PLATFORM) {
            throw new BizException("付款渠道不正确");
        }
        if ((channel == CHANNEL_ALIPAY || channel == CHANNEL_WECHAT) && type != TYPE_PRIVATE) {
            throw new BizException("支付宝、微信账户只能是对私账户");
        }
        if (channel == CHANNEL_PLATFORM && type != TYPE_PUBLIC) {
            throw new BizException("平台账户只能是对公账户");
        }
        String bankName = trim(r.getBankName());
        String accountNo = trim(r.getAccountNo());
        String platform = "";
        if (channel == CHANNEL_PLATFORM) {
            // 平台账户：银行名称取收款平台名称，账号为店铺账号（选填）
            PaymentMethods.Method m = paymentMethods.online(r.getPlatformMethod());
            platform = m.code();
            bankName = m.name();
        } else {
            if (bankName.isEmpty()) {
                throw new BizException("请填写银行名称");
            }
            if (accountNo.isEmpty()) {
                throw new BizException("请填写账号");
            }
        }
        // 银行账号只能是字母、数字、空格与连字符；支付宝、微信账号可以是手机号或邮箱
        if (channel == CHANNEL_BANK && !accountNo.matches("^[A-Za-z0-9 -]{4,64}$")) {
            throw new BizException("账号只能包含字母、数字、空格与连字符，4–64 位");
        }
        a.setPayChannel(channel);
        a.setPlatformMethod(platform);
        a.setBankName(bankName);
        a.setAccountName(r.getAccountName().trim());
        a.setAccountNo(accountNo);
        a.setSwiftCode(trim(r.getSwiftCode()).toUpperCase(Locale.ROOT));
        a.setCountry(trim(r.getCountry()));
        a.setBankAddress(trim(r.getBankAddress()));
        a.setBankCode(trim(r.getBankCode()));
        a.setBranchCode(trim(r.getBranchCode()));
        a.setRemark(trim(r.getRemark()));
    }

    /**
     * 默认账户按「事业部 + 币种」分组（spec system/bank-account「收款账户归属事业部」），公司没有事业部时事业部都为空；
     * 平台账户另按收款平台分组，不占银行账户的默认（PI 上的收款银行仍取银行默认）
     */
    private static String groupKey(BankAccountDO a) {
        return groupKey(isPlatform(a) ? a.getPlatformMethod() : "", a.getBusinessUnitId(), a.getCurrencyCode());
    }

    private static String groupKey(String platform, Integer unitId, String currency) {
        return (platform == null ? "" : platform) + "|" + unitId + "|" + currency;
    }

    private static boolean isPlatform(BankAccountDO a) {
        return Objects.equals(a.getPayChannel(), CHANNEL_PLATFORM) && StringUtils.hasText(a.getPlatformMethod());
    }

    /** 公司设置了事业部时必选，没有时为空 */
    private Integer unitOf(SaveBankAccountRequest req) {
        if (!businessUnitService.enabled()) {
            return null;
        }
        if (req.getBusinessUnitId() == null) {
            throw new BizException("请选择收款账户所属的事业部");
        }
        return businessUnitService.require(req.getBusinessUnitId());
    }

    private static boolean isPublic(BankAccountDO a) {
        return !Objects.equals(a.getAccountType(), TYPE_PRIVATE);
    }

    private BankAccountDO require(Integer id) {
        BankAccountDO a = id == null ? null : mapper.selectById(id);
        if (a == null || !Objects.equals(a.getTenantId(), tenantId())) {
            throw new BizException("收款账户不存在");
        }
        return a;
    }

    private List<BankAccountDO> rows() {
        return mapper.selectList(new LambdaQueryWrapper<BankAccountDO>().eq(BankAccountDO::getTenantId, tenantId()));
    }

    /** 日志里账号脱敏 */
    private static Map<String, Object> logView(BankAccountDO a) {
        return Map.of("currency", a.getCurrencyCode(), "bankName", a.getBankName(), "accountNo", BankAccountService.mask(a.getAccountNo()),
                "default", Objects.equals(a.getIsDefault(), 1), "enabled", Objects.equals(a.getStatus(), 1));
    }

    private static BankAccountVO toVo(BankAccountDO a, boolean full) {
        BankAccountVO vo = new BankAccountVO();
        vo.setId(a.getId());
        vo.setAccountType(a.getAccountType() == null ? TYPE_PUBLIC : a.getAccountType());
        vo.setPayChannel(a.getPayChannel() == null ? CHANNEL_BANK : a.getPayChannel());
        vo.setPlatformMethod(a.getPlatformMethod() == null ? "" : a.getPlatformMethod());
        vo.setCurrencyCode(a.getCurrencyCode());
        vo.setBankName(a.getBankName());
        vo.setAccountName(a.getAccountName());
        vo.setAccountNo(full ? a.getAccountNo() : null);
        vo.setAccountNoMasked(BankAccountService.mask(a.getAccountNo()));
        vo.setSwiftCode(a.getSwiftCode());
        vo.setCountry(a.getCountry());
        vo.setBankAddress(a.getBankAddress());
        vo.setBankCode(a.getBankCode());
        vo.setBranchCode(a.getBranchCode());
        vo.setRemark(a.getRemark());
        vo.setBusinessUnitId(a.getBusinessUnitId());
        vo.setIsDefault(Objects.equals(a.getIsDefault(), 1));
        vo.setEnabled(Objects.equals(a.getStatus(), 1));
        vo.setUpdateTime(a.getUpdateTime());
        vo.setUpdateBy(a.getUpdateBy());
        return vo;
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static int tenantId() {
        Integer t = TenantContext.getTenantId();
        return t == null ? 0 : t;
    }
}
