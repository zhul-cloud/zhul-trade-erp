package com.zhul.erp.modules.masterdata.dto;

/**
 * 商机登记时创建客户的入参（服务内部调用，不直接暴露为接口）：客户名称可为空，联系人名称与国家必填，
 * 负责人为登记人（ownerId 有值时用指定的人，并允许国家待补——只给线索确认建单用）；address 为详细地址（英文，可空）；businessUnitId 为登记人在公共部门时选的事业部（属于事业部时忽略）。
 */
public record CustomerLeadCommand(
        String name,
        String contactName,
        String country,
        int sourceChannel,
        String aliLevel,
        String contactEmail,
        String whatsapp,
        String contactPhone,
        String website,
        String address,
        Integer businessUnitId,
        Long ownerId) {

    public CustomerLeadCommand(String name, String contactName, String country, int sourceChannel, String aliLevel,
                               String contactEmail, String whatsapp, String contactPhone, String website, String address,
                               Integer businessUnitId) {
        this(name, contactName, country, sourceChannel, aliLevel, contactEmail, whatsapp, contactPhone, website, address,
                businessUnitId, null);
    }
}
