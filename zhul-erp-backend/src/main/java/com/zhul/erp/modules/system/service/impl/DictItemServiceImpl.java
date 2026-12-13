package com.zhul.erp.modules.system.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.DictItemVO;
import com.zhul.erp.modules.system.dto.SaveDictItemRequest;
import com.zhul.erp.modules.system.entity.DictItemDO;
import com.zhul.erp.modules.system.entity.DictTypeDO;
import com.zhul.erp.modules.system.repository.DictItemMapper;
import com.zhul.erp.modules.system.repository.DictTypeMapper;
import com.zhul.erp.modules.system.service.DictItemService;
import com.zhul.erp.modules.system.service.FeeTypeResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class DictItemServiceImpl implements DictItemService {

    private final DictItemMapper dictItemMapper;
    private final DictTypeMapper dictTypeMapper;
    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<DictItemVO> listByDictTypeId(Integer dictTypeId) {
        List<DictItemDO> list = dictItemMapper.selectList(
                new LambdaQueryWrapper<DictItemDO>()
                        .eq(DictItemDO::getDictTypeId, dictTypeId)
                        .isNull(DictItemDO::getDeletedAt)
                        .orderByAsc(DictItemDO::getSortOrder)
                        .orderByAsc(DictItemDO::getCreateTime));
        return toVoList(list);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void create(SaveDictItemRequest req) {
        DictTypeDO dictType = dictTypeMapper.selectById(req.getDictTypeId());
        if (dictType == null || dictType.getDeletedAt() != null) {
            throw new BizException("所属字典类型不存在");
        }
        checkCodeDuplicate(req.getDictTypeId(), req.getItemCode(), null);
        checkFeeType(dictType.getDictType(), req, null);

        DictItemDO item = new DictItemDO();
        item.setTenantId(TenantContext.getTenantId() != null ? TenantContext.getTenantId() : 0);
        item.setDictTypeId(req.getDictTypeId());
        item.setDictType(dictType.getDictType());
        item.setItemCode(req.getItemCode());
        item.setItemName(req.getItemName());
        item.setItemNameEn(req.getItemNameEn() == null ? "" : req.getItemNameEn().trim());
        item.setItemValue(valueOrCode(req.getItemValue(), req.getItemCode()));
        item.setCssClass(req.getCssClass());
        item.setListClass("");
        item.setSortOrder(req.getSortOrder());
        item.setIsDefault(req.getIsDefault());
        item.setStatus(req.getStatus());
        item.setRemark(req.getRemark());
        dictItemMapper.insert(item);

        if (req.getIsDefault() != null && req.getIsDefault() == 1) {
            clearOtherDefaults(req.getDictTypeId(), item.getId());
        }
    }

    private void checkCodeDuplicate(Integer dictTypeId, String itemCode, Integer excludeId) {
        LambdaQueryWrapper<DictItemDO> wrapper = new LambdaQueryWrapper<DictItemDO>()
                .isNull(DictItemDO::getDeletedAt)
                .eq(DictItemDO::getDictTypeId, dictTypeId)
                .eq(DictItemDO::getItemCode, itemCode);
        if (excludeId != null) {
            wrapper.ne(DictItemDO::getId, excludeId);
        }
        if (dictItemMapper.selectCount(wrapper) > 0) {
            throw new BizException("字典项编码在当前字典类型下已存在");
        }
    }

    /** 字典值不填时取编码：多数字典的值就是编码，不让用户重复录入 */
    static String valueOrCode(String value, String code) {
        return StringUtils.hasText(value) ? value.trim() : code;
    }

    /**
     * 平台数据（tenant_id = 0）对所有公司共享，只有平台账号能改；公司账号改了会影响其他公司（SEC-027）。
     * 公司需要不同的选项时新增本公司的字典项。
     */
    static boolean platformReadOnly(Integer ownerTenantId) {
        Integer current = TenantContext.getTenantId();
        return Integer.valueOf(0).equals(ownerTenantId) && current != null && current != 0;
    }

    private static void requireEditable(DictItemDO item, String action) {
        if (platformReadOnly(item.getTenantId())) {
            throw new BizException("「" + item.getItemName() + "」是平台内置的字典项，公司账号不能" + action + "；需要不同的选项请新增本公司的字典项");
        }
    }

    /** 设为默认时只取消本公司（平台账号为平台）的其他默认项，不动别的公司共享的平台项（SEC-027） */
    private void clearOtherDefaults(Integer dictTypeId, Integer keepId) {
        Integer current = TenantContext.getTenantId();
        dictItemMapper.update(new DictItemDO(), new LambdaUpdateWrapper<DictItemDO>()
                .eq(DictItemDO::getDictTypeId, dictTypeId)
                .ne(DictItemDO::getId, keepId)
                .eq(current != null, DictItemDO::getTenantId, current)
                .set(DictItemDO::getIsDefault, 0));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void update(Integer id, SaveDictItemRequest req) {
        DictItemDO item = dictItemMapper.selectById(id);
        if (item == null || item.getDeletedAt() != null) {
            throw new BizException("字典项不存在");
        }
        requireEditable(item, "修改");
        checkFeeType(item.getDictType(), req, item);
        // 字典项编码创建后不可修改
        item.setItemName(req.getItemName());
        item.setItemNameEn(req.getItemNameEn() == null ? "" : req.getItemNameEn().trim());
        // 编码不可改，按库里的编码兜底
        item.setItemValue(valueOrCode(req.getItemValue(), item.getItemCode()));
        item.setCssClass(req.getCssClass());
        item.setSortOrder(req.getSortOrder());
        item.setIsDefault(req.getIsDefault());
        item.setStatus(req.getStatus());
        item.setRemark(req.getRemark());
        dictItemMapper.updateById(item);

        if (req.getIsDefault() != null && req.getIsDefault() == 1) {
            clearOtherDefaults(item.getDictTypeId(), id);
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(Integer id) {
        DictItemDO item = dictItemMapper.selectById(id);
        if (item == null || item.getDeletedAt() != null) {
            throw new BizException("字典项不存在");
        }
        requireEditable(item, "删除");
        checkFeeTypeDelete(item);
        item.setDeletedAt(LocalDateTime.now());
        dictItemMapper.updateById(item);
    }

    // ---------------------------------------------------------------- 费用类型字典（openspec fee-type-dictionary）

    private static boolean feeDict(String dictType) {
        return FeeTypeResolver.SALES.equals(dictType) || FeeTypeResolver.PURCHASE.equals(dictType);
    }

    /** 新增、编辑费用类型：名称不重复、不超过 32 字；「其他」类不能停用；采购类型要有方向，内置项方向不能改 */
    private void checkFeeType(String dictType, SaveDictItemRequest req, DictItemDO old) {
        if (!feeDict(dictType)) {
            return;
        }
        String name = req.getItemName() == null ? "" : req.getItemName().trim();
        if (name.length() > 32) {
            throw new BizException("费用类型名称不能超过 32 个字");
        }
        if (req.getItemNameEn() != null && req.getItemNameEn().trim().length() > 64) {
            throw new BizException("英文名称不能超过 64 个字符");
        }
        LambdaQueryWrapper<DictItemDO> same = new LambdaQueryWrapper<DictItemDO>().eq(DictItemDO::getDictType, dictType)
                .eq(DictItemDO::getItemName, name).isNull(DictItemDO::getDeletedAt);
        if (old != null) {
            same.ne(DictItemDO::getId, old.getId());
        }
        if (dictItemMapper.selectCount(same) > 0) {
            throw new BizException("已有名为「" + name + "」的费用类型");
        }
        String code = old != null ? old.getItemCode() : req.getItemCode();
        if (FeeTypeResolver.OTHER_CODES.contains(code) && !Integer.valueOf(1).equals(req.getStatus())) {
            throw new BizException("「" + name + "」用来手填名称，不能停用");
        }
        if (FeeTypeResolver.PURCHASE.equals(dictType)) {
            String value = req.getItemValue() == null ? "" : req.getItemValue().trim();
            if (old != null && Integer.valueOf(0).equals(old.getTenantId())) {
                if (StringUtils.hasText(value) && !value.equals(old.getItemValue())) {
                    throw new BizException("内置费用类型的方向不能改");
                }
                req.setItemValue(old.getItemValue());
            } else if (!"1".equals(value) && !"2".equals(value)) {
                throw new BizException("请选择方向（费用或优惠）");
            }
        }
    }

    /** 删除费用类型：「其他」类、平台内置类型不能删；本公司用过的只能停用 */
    private void checkFeeTypeDelete(DictItemDO item) {
        if (!feeDict(item.getDictType())) {
            return;
        }
        if (FeeTypeResolver.OTHER_CODES.contains(item.getItemCode())) {
            throw new BizException("「" + item.getItemName() + "」用来手填名称，不能删除");
        }
        if (Integer.valueOf(0).equals(item.getTenantId())) {
            throw new BizException("内置费用类型只能停用，不能删除");
        }
        // JdbcTemplate 不经过租户拦截器，按这个类型所属公司手写租户条件
        String[] tables = FeeTypeResolver.SALES.equals(item.getDictType())
                ? new String[]{"quotation_fee", "proforma_invoice_fee", "sales_order_fee"}
                : new String[]{"purchase_order_fee"};
        long used = 0;
        for (String table : tables) {
            Long n = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM `" + table + "` WHERE `tenant_id` = ? AND `fee_code` = ? AND `deleted_at` IS NULL",
                    Long.class, item.getTenantId(), item.getItemCode());
            used += n == null ? 0 : n;
        }
        if (used > 0) {
            throw new BizException("这个类型已被 " + used + " 行费用使用，只能停用");
        }
    }

    @Override
    public List<DictItemVO> listByDictType(String dictType) {
        return toVoList(selectByDictType(dictType, false));
    }

    @Override
    public Map<Integer, String> intLabels(String dictType) {
        List<DictItemDO> list = selectByDictType(dictType, false);
        Map<Integer, String> labels = new HashMap<>(list.size() * 2);
        for (DictItemDO item : list) {
            Integer code = parseInt(item.getItemValue());
            if (code != null) {
                labels.putIfAbsent(code, item.getItemName());
            }
        }
        return labels;
    }

    @Override
    public Map<Integer, String> intEnLabels(String dictType) {
        List<DictItemDO> list = selectByDictType(dictType, false);
        Map<Integer, String> labels = new HashMap<>(list.size() * 2);
        for (DictItemDO item : list) {
            Integer code = parseInt(item.getItemValue());
            if (code != null && item.getItemNameEn() != null && !item.getItemNameEn().isBlank()) {
                labels.putIfAbsent(code, item.getItemNameEn());
            }
        }
        return labels;
    }

    @Override
    public void requireEnabledValue(String dictType, Integer value, String message) {
        if (value == null) {
            throw new BizException(message);
        }
        for (DictItemDO item : selectByDictType(dictType, true)) {
            if (value.equals(parseInt(item.getItemValue()))) {
                return;
            }
        }
        throw new BizException(message);
    }

    private List<DictItemDO> selectByDictType(String dictType, boolean enabledOnly) {
        Integer tenantId = TenantContext.getTenantId();
        LambdaQueryWrapper<DictItemDO> w = new LambdaQueryWrapper<DictItemDO>()
                .eq(DictItemDO::getDictType, dictType)
                .eq(enabledOnly, DictItemDO::getStatus, 1)
                .isNull(DictItemDO::getDeletedAt)
                .orderByAsc(DictItemDO::getSortOrder)
                .orderByAsc(DictItemDO::getId);
        if (tenantId != null) {
            // 内置字典 tenant_id=0 为平台级共享，所有租户可见
            w.and(x -> x.eq(DictItemDO::getTenantId, tenantId).or().eq(DictItemDO::getTenantId, 0));
        }
        return dictItemMapper.selectList(w);
    }

    private static Integer parseInt(String value) {
        if (value == null || !value.trim().matches("-?\\d{1,9}")) {
            return null;
        }
        return Integer.valueOf(value.trim());
    }

    private List<DictItemVO> toVoList(List<DictItemDO> list) {
        List<DictItemVO> result = new ArrayList<>(list.size());
        for (DictItemDO item : list) {
            DictItemVO vo = new DictItemVO();
            vo.setId(item.getId());
            vo.setDictTypeId(item.getDictTypeId());
            vo.setDictType(item.getDictType());
            vo.setItemCode(item.getItemCode());
            vo.setItemName(item.getItemName());
            vo.setItemNameEn(item.getItemNameEn());
            vo.setItemValue(item.getItemValue());
            vo.setCssClass(item.getCssClass());
            vo.setSortOrder(item.getSortOrder());
            vo.setIsDefault(item.getIsDefault());
            vo.setStatus(item.getStatus());
            vo.setRemark(item.getRemark());
            vo.setCreateTime(item.getCreateTime());
            vo.setUpdateTime(item.getUpdateTime());
            vo.setReadOnly(platformReadOnly(item.getTenantId()));
            result.add(vo);
        }
        return result;
    }
}
