package com.zhul.erp.modules.system.service;

import com.zhul.erp.modules.system.dto.BankAccountVO;
import com.zhul.erp.modules.system.dto.SaveBankAccountRequest;
import com.zhul.erp.modules.system.entity.BankAccountDO;

import java.util.List;
import java.util.Set;

/**
 * 资金账户（原收款账户，openspec fund-accounts）：我方放钱的地方，收款与付款共用。
 * 分平台、个人、公司三类；一个账户可以有多个币种、适用多个事业部；默认账户按「付款方式 + 币种 + 事业部」或付款场景确定。
 */
public interface BankAccountService {

    int CAT_PLATFORM = 1;
    int CAT_PERSONAL = 2;
    int CAT_COMPANY = 3;

    int PURPOSE_RECEIVE = 1;
    int PURPOSE_PAY = 2;

    /** 默认付款场景 */
    String PAY_CORP = "CORP";
    String PAY_PRIV_BANK = "PRIV_BANK";
    String PAY_PRIV_ALIPAY = "PRIV_ALIPAY";
    String PAY_PRIV_WECHAT = "PRIV_WECHAT";
    String PAY_REIMBURSE = "REIMBURSE";
    String PAY_PART_TIME = "PART_TIME";
    /** 结汇入账（收人民币） */
    String PAY_FX_IN = "FX_IN";
    List<String> PAY_SCENARIOS = List.of(PAY_CORP, PAY_PRIV_BANK, PAY_PRIV_ALIPAY, PAY_PRIV_WECHAT, PAY_REIMBURSE, PAY_PART_TIME, PAY_FX_IN);

    List<BankAccountVO> list();

    /** 开单、登记用：启用的账户（含完整账号、币种、适用事业部、默认用途），前端按用途过滤 */
    List<BankAccountVO> enabledOptions();

    /** 编辑用：含完整账号 */
    BankAccountVO get(Integer id);

    BankAccountVO create(SaveBankAccountRequest req);

    BankAccountVO update(Integer id, SaveBankAccountRequest req);

    void setEnabled(Integer id, boolean enabled);

    /** 删除没被单据、流水、期初用过的账户；用过的报错，只能停用 */
    void delete(Integer id);

    /** PI 的默认收款账户：「银行转账 + 币种 + 事业部」的默认账户，须填了收款信息；没有返回 null */
    BankAccountDO defaultFor(Integer businessUnitId, String currencyCode);

    /** 某付款方式、币种、事业部的默认收款账户，没有返回 null */
    BankAccountDO receiveDefault(String methodCode, String currencyCode, Integer businessUnitId);

    /** 某付款场景、事业部的默认付款账户（指定事业部的优先，全部事业部的兜底），没有返回 null */
    BankAccountDO payDefault(String scenario, Integer businessUnitId);

    /** 当前租户的启用账户，不存在或已停用时抛业务异常 */
    BankAccountDO requireEnabled(Integer id);

    /** 收款账户：启用、能收款、支持该币种 */
    BankAccountDO requireReceive(Integer id, String currencyCode);

    /** 付款账户：启用、能付款 */
    BankAccountDO requirePay(Integer id);

    /** PI 上的收款账户：启用、能收款、填了银行名称与账号 */
    BankAccountDO requirePiAccount(Integer id);

    /** 账户支持的币种 */
    Set<String> currencies(Integer accountId);

    boolean supports(Integer accountId, String currencyCode);

    /** 适用事业部；空表示全部事业部 */
    List<Integer> units(Integer accountId);

    /** 账户是否适用该事业部（公司没有事业部、或账户适用全部时为 true） */
    boolean covers(Integer accountId, Integer businessUnitId);

    /** 账户只适用一个事业部时返回它，否则 null */
    Integer singleUnit(Integer accountId);

    static boolean isPlatform(BankAccountDO a) {
        return a != null && Integer.valueOf(CAT_PLATFORM).equals(a.getCategory());
    }

    static boolean isPersonal(BankAccountDO a) {
        return a != null && Integer.valueOf(CAT_PERSONAL).equals(a.getCategory());
    }

    /** 列表、下拉、快照里显示的名称：有简称用简称，否则「银行 · 户名 尾号」 */
    static String label(BankAccountDO a) {
        if (a == null) {
            return "";
        }
        if (a.getAlias() != null && !a.getAlias().isBlank()) {
            return a.getAlias().trim();
        }
        String name = a.getAccountName() == null || a.getAccountName().isBlank() ? "" : " · " + a.getAccountName().trim();
        String no = mask(a.getAccountNo());
        return ((a.getBankName() == null ? "" : a.getBankName()) + name + (no.isEmpty() ? "" : " " + no)).trim();
    }

    static String mask(String accountNo) {
        if (accountNo == null || accountNo.isBlank()) {
            return "";
        }
        String s = accountNo.replace(" ", "");
        return "****" + s.substring(Math.max(0, s.length() - 4));
    }
}
