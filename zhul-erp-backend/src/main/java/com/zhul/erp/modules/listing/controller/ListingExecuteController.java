package com.zhul.erp.modules.listing.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingExecuteVO;
import com.zhul.erp.modules.listing.dto.ListingRequests;
import com.zhul.erp.modules.listing.service.ListingExecuteService;
import com.zhul.erp.modules.listing.service.ListingImages;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.util.List;
import java.util.Map;

/** 照单发品：只有「执行发品」权限的用户用这一组接口，返回内容不含成本、毛利率和来源 */
@RestController
@RequestMapping("/api/v1/listing-execute")
@RequiredArgsConstructor
public class ListingExecuteController {

    private static final String EXECUTE = "@perm.canAccessMenu('" + ListingConstants.MENU + "') and @perm.has('" + ListingConstants.PERM_EXECUTE + "')";

    private final ListingExecuteService service;
    private final ListingImages images;

    /** tab：open 可以领取、mine 我的任务、submitted 我提交的 */
    @GetMapping
    @PreAuthorize(EXECUTE)
    public Result<PageResult<ListingExecuteVO.Row>> page(@RequestParam(defaultValue = "mine") String tab,
                                                         @RequestParam(required = false) String platform,
                                                         @RequestParam(required = false) String keyword,
                                                         @RequestParam(required = false) Integer page,
                                                         @RequestParam(name = "page_size", required = false) Integer pageSize) {
        return Result.ok(service.page(tab, platform, keyword, page, pageSize));
    }

    @GetMapping("/counts")
    @PreAuthorize(EXECUTE)
    public Result<Map<String, Long>> counts() {
        return Result.ok(service.counts());
    }

    @GetMapping("/{id}")
    @PreAuthorize(EXECUTE)
    public Result<ListingExecuteVO> detail(@PathVariable Long id) {
        return Result.ok(service.detail(id));
    }

    @PostMapping("/{id}/claim")
    @PreAuthorize(EXECUTE)
    public Result<ListingExecuteVO> claim(@PathVariable Long id) {
        return Result.ok(service.claim(id));
    }

    @PostMapping("/{id}/abandon")
    @PreAuthorize(EXECUTE)
    public Result<Void> abandon(@PathVariable Long id) {
        service.abandon(id);
        return Result.ok(null);
    }

    @PostMapping("/{id}/progress")
    @PreAuthorize(EXECUTE)
    public Result<List<String>> progress(@PathVariable Long id, @Valid @RequestBody ListingRequests.Progress req) {
        return Result.ok(service.progress(id, req.step(), req.done()));
    }

    @PostMapping("/{id}/submit")
    @PreAuthorize(EXECUTE)
    public Result<Void> submit(@PathVariable Long id, @Valid @RequestBody ListingRequests.Submit req) {
        service.submit(id, req, false);
        return Result.ok(null);
    }

    /** 店铺里已经有这个型号：填原链接交运营核实，不新发 */
    @PostMapping("/{id}/existing")
    @PreAuthorize(EXECUTE)
    public Result<Void> existing(@PathVariable Long id, @Valid @RequestBody ListingRequests.Submit req) {
        service.submit(id, req, true);
        return Result.ok(null);
    }

    @PostMapping("/{id}/problem")
    @PreAuthorize(EXECUTE)
    public Result<Void> problem(@PathVariable Long id, @Valid @RequestBody ListingRequests.Problem req) {
        service.problem(id, req);
        return Result.ok(null);
    }

    /** 主图、视频和公司图片，按上传顺序命名 */
    @GetMapping("/{id}/images.zip")
    @PreAuthorize(EXECUTE)
    public ResponseEntity<StreamingResponseBody> zip(@PathVariable Long id) {
        return zip(images, service.zip(id), id);
    }

    static ResponseEntity<StreamingResponseBody> zip(ListingImages images, ListingImages.Plan plan, Long id) {
        StreamingResponseBody body = out -> images.write(plan, out);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("images-" + id + ".zip").build().toString())
                .contentType(MediaType.parseMediaType("application/zip")).body(body);
    }
}
