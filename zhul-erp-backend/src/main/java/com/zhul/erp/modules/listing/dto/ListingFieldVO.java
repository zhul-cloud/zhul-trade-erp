package com.zhul.erp.modules.listing.dto;

import lombok.Data;

import java.util.List;

/** 发品单的一项（运营端；执行端只取其中的填写内容，见 ExecuteVO） */
@Data
public class ListingFieldVO {

    public static final String OK = "ok";
    /** 选填且没有值 */
    public static final String EMPTY = "empty";
    public static final String MISSING = "missing";
    public static final String ERROR = "error";
    public static final String CONFIRM = "confirm";
    public static final String FILL_SIMILAR = "similar";
    public static final String FILL_OTHER = "other";

    private String key;
    private String step;
    private String label;
    /** 执行人的操作：copy-复制、pick-点选、check-勾选、upload-上传、verify-核对 */
    private String action;
    /** 运营的填写方式：text、textarea、single、multiple；为空表示不能在这里改 */
    private String control;
    private List<String> values = List.of();
    /** 选了 other 时平台补充框要填的实际值 */
    private String extra;
    private boolean required;
    private Integer maxLength;
    private List<String> options;
    /** 依据，只给运营看 */
    private String source;
    private String state;
    private String message;
    private boolean confirmed;
    /** 需要确认时的内容标识，勾选确认时原样带回 */
    private String signature;
    private boolean manual;
    private boolean ai;
    /** 没有自己的资料时怎么填的：similar-参考类似产品、other-填了平台的 Other；同一种可以一次确认 */
    private String fill;
    /** 只给运营看的汇总项（价格、包装的确认），不进执行单 */
    private boolean internal;
    /** 填写提示，执行人也能看到，不能写来源 */
    private String hint;
}
