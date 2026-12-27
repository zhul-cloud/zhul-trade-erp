package com.zhul.erp.modules.crm.chat.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.crm.chat.dto.ChatFileVO;
import com.zhul.erp.modules.crm.chat.dto.ChatGapVO;
import com.zhul.erp.modules.crm.chat.dto.ChatRecordsVO;
import com.zhul.erp.modules.crm.chat.dto.ChatSaveResultVO;
import com.zhul.erp.modules.crm.chat.dto.ChatUploadVO;
import com.zhul.erp.modules.crm.chat.dto.CreateChatUploadRequest;
import com.zhul.erp.modules.crm.chat.dto.ImportChatFileRequest;
import com.zhul.erp.modules.crm.chat.dto.SaveChatRequest;
import com.zhul.erp.modules.crm.chat.service.ChatGapService;
import com.zhul.erp.modules.crm.chat.service.ChatRecordService;
import com.zhul.erp.modules.crm.chat.service.ChatUploadService;
import com.zhul.erp.modules.crm.review.dto.ChatCoachVO;
import com.zhul.erp.modules.crm.review.dto.ReviewRequests;
import com.zhul.erp.modules.crm.review.service.ChatCoachService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

/**
 * 聊天上传（spec crm/chat-record）。上传、核对、保存、撤销要求「记跟进」权限，且只能处理自己上传的；
 * 查看跟随客户可见范围，由服务层校验。
 */
@RestController
@RequestMapping("/api/v1/chat-uploads")
@RequiredArgsConstructor
public class ChatController {

    private static final String RECORD = "@perm.has('crm:followup:record')";
    private static final String TEAM = "@perm.canAccessMenu('/sales/followup') and @perm.has('crm:followup:team')";

    private final ChatUploadService uploads;
    private final ChatRecordService records;
    private final ChatGapService gaps;
    private final ChatCoachService coach;

    /** 提交截图识别 */
    @PostMapping
    @PreAuthorize(RECORD)
    public Result<ChatUploadVO> create(@Valid @RequestBody CreateChatUploadRequest req) {
        return Result.ok(records.detail(uploads.createFromImages(req)));
    }

    /** 读取导出文件：返回条数、名字与要选的内容，不生成上传记录 */
    @PostMapping("/files")
    @PreAuthorize(RECORD)
    public Result<ChatFileVO> readFile(@RequestPart("file") MultipartFile file) {
        return Result.ok(uploads.readFile(file));
    }

    @PostMapping("/imports")
    @PreAuthorize(RECORD)
    public Result<ChatUploadVO> importFile(@Valid @RequestBody ImportChatFileRequest req) {
        return Result.ok(records.detail(uploads.createFromFile(req)));
    }

    @GetMapping("/{id}")
    @PreAuthorize(RECORD)
    public Result<ChatUploadVO> detail(@PathVariable Long id) {
        return Result.ok(records.detail(id));
    }

    /** 重新识别；dropImages 为要去掉的截图序号 */
    @PostMapping("/{id}/retry")
    @PreAuthorize(RECORD)
    public Result<ChatUploadVO> retry(@PathVariable Long id, @RequestParam(required = false) List<Integer> dropImages) {
        uploads.retry(id, dropImages);
        return Result.ok(records.detail(id));
    }

    @PostMapping("/{id}/customer")
    @PreAuthorize(RECORD)
    public Result<ChatUploadVO> changeCustomer(@PathVariable Long id, @RequestParam Long customerId) {
        uploads.changeCustomer(id, customerId);
        return Result.ok(records.detail(id));
    }

    @PostMapping("/{id}/abandon")
    @PreAuthorize(RECORD)
    public Result<Void> abandon(@PathVariable Long id) {
        uploads.abandon(id);
        return Result.ok();
    }

    @PostMapping("/{id}/save")
    @PreAuthorize(RECORD)
    public Result<ChatSaveResultVO> save(@PathVariable Long id, @Valid @RequestBody SaveChatRequest req) {
        ChatSaveResultVO vo = records.save(id, req);
        // 聊天已提交；点评和跟进整理失败不影响保存
        vo.setCoach(!vo.isAllDuplicate() && coach.start(vo.getUploadId(), vo.getTranscript()));
        return Result.ok(vo);
    }

    /** 聊完的结果页：点评、英文回复和跟进整理的任务，只有上传人能看 */
    @GetMapping("/{id}/coach")
    @PreAuthorize(RECORD)
    public Result<ChatCoachVO> coach(@PathVariable Long id) {
        return Result.ok(coach.get(id));
    }

    @PostMapping("/{id}/coach/retry")
    @PreAuthorize(RECORD)
    public Result<ChatCoachVO> retryCoach(@PathVariable Long id) {
        coach.retry(id);
        return Result.ok(coach.get(id));
    }

    @PutMapping("/{id}/coach/objection")
    @PreAuthorize(RECORD)
    public Result<Void> objectCoach(@PathVariable Long id, @Valid @RequestBody ReviewRequests.Objection req) {
        coach.object(id, req.note());
        return Result.ok();
    }

    @PostMapping("/{id}/revoke")
    @PreAuthorize(RECORD)
    public Result<Void> revoke(@PathVariable Long id) {
        records.revoke(id);
        return Result.ok();
    }

    /** 客户的聊天记录；channel 不传为全部 */
    @GetMapping("/customers/{customerId}")
    public Result<ChatRecordsVO> customerChats(@PathVariable Long customerId, @RequestParam(required = false) Integer channel,
                                               @RequestParam(required = false) Integer offset, @RequestParam(required = false) Long uploadId) {
        return Result.ok(records.records(customerId, channel, offset, uploadId));
    }

    /** 自己名下的待补聊天 */
    @GetMapping("/gaps/mine")
    @PreAuthorize(RECORD)
    public Result<List<ChatGapVO>> myGaps() {
        return Result.ok(gaps.mine());
    }

    @GetMapping("/gaps/team")
    @PreAuthorize(TEAM)
    public Result<List<ChatGapVO>> teamGaps(@RequestParam(required = false) Integer deptId) {
        return Result.ok(gaps.team(deptId));
    }
}
