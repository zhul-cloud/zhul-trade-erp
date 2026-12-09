package com.zhul.erp.modules.system.doclog;

import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import lombok.Data;

import java.util.List;

/**
 * 单据「备注与附件」卡的内容：改备注、挂附件、删附件后只返回这一块，页面合并进详情，
 * 不整页重取（报价单、PI 正在编辑的草稿不会被冲掉；openspec quote-pi-inquiry-docs）
 */
@Data
public class DocNotesVO {
    /** 报价单、PI 为内部备注，询盘单为询盘备注 */
    private String remark;
    private List<AttachmentVO> files;
    /** 能否改备注、增删附件 */
    private Boolean editable;

    public static DocNotesVO of(String remark, List<AttachmentVO> files, boolean editable) {
        DocNotesVO vo = new DocNotesVO();
        vo.setRemark(remark == null ? "" : remark);
        vo.setFiles(files);
        vo.setEditable(editable);
        return vo;
    }
}
