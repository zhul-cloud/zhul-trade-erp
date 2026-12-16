package com.zhul.erp.modules.product.controller;

import org.springframework.web.bind.annotation.RequestParam;
import com.zhul.erp.modules.product.dto.NameCheckVO;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.product.dto.BrandAliasRequest;
import com.zhul.erp.modules.product.dto.BrandOptionVO;
import com.zhul.erp.modules.product.dto.BrandQuery;
import com.zhul.erp.modules.product.dto.BrandVO;
import com.zhul.erp.modules.product.dto.SaveBrandRequest;
import com.zhul.erp.modules.product.dto.StatusRequest;
import com.zhul.erp.modules.product.service.BrandService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * 品牌主数据：读取对所有登录用户开放；写入需要权限码，且由 Service 再要求平台账号（design.md 决策 2）。
 */
@RestController
@RequestMapping("/api/v1/product/brands")
@RequiredArgsConstructor
public class BrandController {

    private final BrandService brandService;

    @GetMapping
    public Result<PageResult<BrandVO>> page(BrandQuery query) {
        return Result.ok(brandService.page(query));
    }

    /** 全部启用品牌（走缓存） */
    @GetMapping("/level-counts")
    public Result<Map<String, Long>> levelCounts(BrandQuery query) {
        return Result.ok(brandService.levelCounts(query));
    }

    @GetMapping("/options")
    public Result<List<BrandOptionVO>> options() {
        return Result.ok(brandService.options());
    }

    /** 新建、改名前查重；候选审核里新建品牌也用 */
    @GetMapping("/similar")
    @PreAuthorize("@perm.has('product:brand:add') or @perm.has('product:brand:edit') or @perm.has('product:candidate:review')")
    public Result<NameCheckVO> similar(@RequestParam String name, @RequestParam(required = false) Long excludeId) {
        return Result.ok(brandService.checkName(name, excludeId));
    }

    @PostMapping
    @PreAuthorize("@perm.has('product:brand:add')")
    public Result<BrandVO> create(@RequestBody SaveBrandRequest req) {
        return Result.ok(brandService.create(req));
    }

    @PutMapping("/{id}")
    @PreAuthorize("@perm.has('product:brand:edit')")
    public Result<BrandVO> update(@PathVariable Long id, @RequestBody SaveBrandRequest req) {
        return Result.ok(brandService.update(id, req));
    }

    /** 加一个别名，其他资料不变（新增品牌时发现是已有品牌的另一种写法） */
    @PostMapping("/{id}/aliases")
    @PreAuthorize("@perm.has('product:brand:edit')")
    public Result<Void> addAlias(@PathVariable Long id, @Valid @RequestBody BrandAliasRequest req) {
        brandService.addAlias(id, req.getAlias());
        return Result.ok();
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("@perm.has('product:brand:edit')")
    public Result<Void> updateStatus(@PathVariable Long id, @Valid @RequestBody StatusRequest req) {
        brandService.updateStatus(id, req.getStatus());
        return Result.ok();
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@perm.has('product:brand:delete')")
    public Result<Void> delete(@PathVariable Long id) {
        brandService.delete(id);
        return Result.ok();
    }
}
