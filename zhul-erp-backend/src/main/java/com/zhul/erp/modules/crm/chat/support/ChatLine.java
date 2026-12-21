package com.zhul.erp.modules.crm.chat.support;

import lombok.Data;

import java.time.LocalDate;

/** 识别或解析出的一条消息，整理好之后存进上传记录的识别结果，核对页按 seq 引用 */
@Data
public class ChatLine {
    private int seq;
    /** 所在截图的序号，从 1 开始；导出文件为空 */
    private Integer image;
    /** 0-分不清、1-客户、2-我方 */
    private int direction;
    private LocalDate date;
    /** HH:mm，看不到时为空 */
    private String time;
    private int type = 1;
    private String content = "";
    private String quote;
    private boolean unclear;
    private boolean truncated;
    /** 日期要业务员选的消息所在的组，从 1 开始；日期已知时为空 */
    private Integer group;
}
