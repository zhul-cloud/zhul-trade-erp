package com.zhul.erp.modules.lead.support;

import lombok.Data;
import lombok.ToString;

import java.util.List;

/** 从邮件提取并核对过原文的信息；存为 sales_lead.extracted（JSON），没有依据的项不保留 */
@Data
public class LeadFacts {

    @ToString.Exclude
    private Item contactName;
    @ToString.Exclude
    private Item company;
    /** 系统国家清单里的英文名；只有 IP 所在地时为空 */
    private Item country;
    @ToString.Exclude
    private Item email;
    @ToString.Exclude
    private Item phone;
    @ToString.Exclude
    private Item whatsapp;
    private Item website;
    private Item address;
    /** IP 所在地，只作参考 */
    private Item ipLocation;
    /** 正文对业务员的称呼，如「Hi Lina Li」，用于多位收件人时区分 */
    private Item salutation;
    /** 需求内容 */
    private Item demand;

    /** 一项信息与它在原文里的依据 */
    public record Item(String value, String evidence) {
    }

    public static String value(Item item) {
        return item == null || item.value() == null ? "" : item.value();
    }

    public List<Item> contacts() {
        return java.util.stream.Stream.of(email, phone, whatsapp).filter(java.util.Objects::nonNull).toList();
    }
}
