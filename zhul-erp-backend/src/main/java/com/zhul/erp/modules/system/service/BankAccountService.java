package com.zhul.erp.modules.system.service;

import com.zhul.erp.modules.system.dto.BankAccountVO;
import com.zhul.erp.modules.system.dto.SaveBankAccountRequest;
import com.zhul.erp.modules.system.entity.BankAccountDO;

import java.util.List;

/** 收款账户：按租户维护，每个币种恰好一个默认（有启用账户时） */
public interface BankAccountService {

    List<BankAccountVO> list();

    /** 开单用：启用的账户（含完整账号） */
    /** 启用的账户；includePlatform 为 false 时不含平台账户（PI 收款银行、线下到账、结汇、付款等只用银行账户） */
    List<BankAccountVO> enabledOptions(boolean includePlatform);

    /** 编辑用：含完整账号 */
    BankAccountVO get(Integer id);

    BankAccountVO create(SaveBankAccountRequest req);

    BankAccountVO update(Integer id, SaveBankAccountRequest req);

    void setDefault(Integer id);

    void setEnabled(Integer id, boolean enabled);

    /** 当前租户某币种的默认启用账户，没有时为 null */
    BankAccountDO defaultFor(Integer businessUnitId, String currencyCode);

    /** 当前租户的启用账户，不存在或已停用时抛业务异常 */
    BankAccountDO requireEnabled(Integer id);

    /** 某收款平台、事业部、币种的默认平台账户，没有返回 null */
    BankAccountDO platformDefault(String platformMethod, Integer businessUnitId, String currencyCode);

    /** 启用的银行账户（不能是平台账户） */
    BankAccountDO requireBank(Integer id);

    /** 平台收款的收款账户：启用、是这个收款平台的平台账户、币种与单据一致 */
    BankAccountDO requirePlatform(Integer id, String platformMethod, String methodName, String currencyCode);

    static String mask(String accountNo) {
        if (accountNo == null || accountNo.isBlank()) {
            return "";
        }
        String s = accountNo.replace(" ", "");
        return "****" + s.substring(Math.max(0, s.length() - 4));
    }
}
