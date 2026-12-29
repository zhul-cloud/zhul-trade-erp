package com.zhul.erp.modules.listing.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingAttributeDTO;
import com.zhul.erp.modules.listing.dto.ListingRequests;
import com.zhul.erp.modules.listing.dto.ListingSettingVO;
import com.zhul.erp.modules.listing.service.ListingSettingService;
import com.zhul.erp.modules.listing.support.ListingTemplate;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 发品设置：有菜单可查看，有「修改发品设置」可修改 */
@RestController
@RequestMapping("/api/v1/listing-settings")
@RequiredArgsConstructor
public class ListingSettingController {

    private static final String VIEW = "@perm.canAccessMenu('" + ListingConstants.SETTING_MENU + "')";
    private static final String EDIT = VIEW + " and @perm.has('" + ListingConstants.PERM_SETTING + "')";

    private final ListingSettingService service;

    @GetMapping
    @PreAuthorize(VIEW)
    public Result<ListingSettingVO> get() {
        return Result.ok(service.get());
    }

    @GetMapping("/categories/{id}/attributes")
    @PreAuthorize(VIEW)
    public Result<List<ListingAttributeDTO>> attributes(@PathVariable Long id) {
        return Result.ok(service.attributes(id));
    }

    @PostMapping("/categories")
    @PreAuthorize(EDIT)
    public Result<Long> addCategory(@Valid @RequestBody ListingRequests.PlatformCategory req) {
        return Result.ok(service.saveCategory(null, req.platform(), req.path()));
    }

    @PutMapping("/categories/{id}")
    @PreAuthorize(EDIT)
    public Result<Long> updateCategory(@PathVariable Long id, @Valid @RequestBody ListingRequests.PlatformCategory req) {
        return Result.ok(service.saveCategory(id, req.platform(), req.path()));
    }

    /** 新增或修改一个属性，返回这个类目的全部属性 */
    @PostMapping("/categories/{id}/attributes")
    @PreAuthorize(EDIT)
    public Result<List<ListingAttributeDTO>> saveAttribute(@PathVariable Long id, @Valid @RequestBody ListingAttributeDTO req) {
        return Result.ok(service.saveAttribute(id, req));
    }

    @DeleteMapping("/categories/{id}/attributes/{attributeId}")
    @PreAuthorize(EDIT)
    public Result<List<ListingAttributeDTO>> removeAttribute(@PathVariable Long id, @PathVariable Long attributeId) {
        return Result.ok(service.removeAttribute(id, attributeId));
    }

    @PutMapping("/mappings")
    @PreAuthorize(EDIT)
    public Result<ListingSettingVO> saveMapping(@Valid @RequestBody ListingRequests.Mapping req) {
        service.saveMapping(req.platform(), req.erpCategoryId(), req.categoryId());
        return Result.ok(service.get());
    }

    @PutMapping("/templates/{platform}")
    @PreAuthorize(EDIT)
    public Result<ListingSettingVO> saveTemplate(@PathVariable String platform, @RequestBody ListingTemplate req) {
        service.saveTemplate(platform, req);
        return Result.ok(service.get());
    }

    @PutMapping("/packages/{erpCategoryId}")
    @PreAuthorize(EDIT)
    public Result<ListingSettingVO> savePackage(@PathVariable Long erpCategoryId, @RequestBody ListingRequests.PackageDefault req) {
        service.savePackage(erpCategoryId, req.weightKg(), req.lengthCm(), req.widthCm(), req.heightCm());
        return Result.ok(service.get());
    }
}
