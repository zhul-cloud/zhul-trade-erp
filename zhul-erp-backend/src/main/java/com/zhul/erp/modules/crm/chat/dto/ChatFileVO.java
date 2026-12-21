package com.zhul.erp.modules.crm.chat.dto;

import lombok.Data;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** 导出文件读取结果；此时还没有生成上传记录 */
@Data
public class ChatFileVO {
    private Long fileId;
    private String fileName;
    private Integer channel;
    private int count;
    private LocalDate dateFrom;
    private LocalDate dateTo;
    /** 需要选哪个名字是我方；names 是全部名字 */
    private boolean needMine;
    /** 上次选过的名字，在这个文件里时默认选它 */
    private String mineName;
    private List<Name> names = new ArrayList<>();
    /** 不用选时：我方条数、分不清的条数 */
    private int mineCount;
    private int unknownCount;
    /** 需要选日月顺序时，文件里的一个日期原文，如 03/12/2026 */
    private String orderExample;

    @Data
    public static class Name {
        private String name;
        private int count;
    }
}
