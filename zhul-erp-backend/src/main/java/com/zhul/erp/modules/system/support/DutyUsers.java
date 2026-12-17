package com.zhul.erp.modules.system.support;

import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.Set;

/** 业务员、采购员有哪些人：各下拉共用这一处，口径见 {@link UserDuty} */
@Component
@RequiredArgsConstructor
public class DutyUsers {

    private final UserBasicMapper userBasicMapper;

    /**
     * @param history 列表筛选用：另外带上名下已有单据的人（换了角色、已停用的），否则他们的旧单据筛不出来
     */
    public Set<Integer> ids(UserDuty duty, boolean history) {
        Set<Integer> ids = new HashSet<>(userBasicMapper.idsByPermission(duty.getPermission()));
        if (history) {
            ids.addAll(duty == UserDuty.SALES ? userBasicMapper.salesOwnerIds() : userBasicMapper.purchaserIds());
        }
        return ids;
    }
}
