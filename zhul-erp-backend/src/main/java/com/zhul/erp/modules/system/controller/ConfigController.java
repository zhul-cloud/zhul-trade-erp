package com.zhul.erp.modules.system.controller;

import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.system.dto.ConfigVO;
import com.zhul.erp.modules.system.dto.SaveConfigRequest;
import com.zhul.erp.modules.system.dto.UpdateConfigValueRequest;
import com.zhul.erp.modules.system.dto.UploadImageVO;
import com.zhul.erp.modules.system.service.ConfigService;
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
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/v1/system/configs")
@RequiredArgsConstructor
public class ConfigController {

    /** 系统参数的读取只给系统参数菜单（audit SEC-018） */
    private static final String MENU = "@perm.canAccessMenu('/system/config')";

    private final ConfigService configService;

    /** 系统配置页一次取全部配置（UI-139 第 8 批，原型 R56）：按分组成节、页内搜索，不分页 */
    @PreAuthorize(MENU)
    @GetMapping
    public Result<List<ConfigVO>> listAll() {
        return Result.ok(configService.listAll());
    }

    @PreAuthorize("@perm.has('system:config:add')")
    @PostMapping
    public Result<Void> create(@Valid @RequestBody SaveConfigRequest req) {
        configService.create(req);
        return Result.ok();
    }

    @PreAuthorize("@perm.has('system:config:edit')")
    @PutMapping("/{id}")
    public Result<Void> updateValue(@PathVariable Integer id, @RequestBody UpdateConfigValueRequest req) {
        configService.updateValue(id, req.getValue());
        return Result.ok();
    }

    @PreAuthorize("@perm.has('system:config:delete')")
    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Integer id) {
        configService.delete(id);
        return Result.ok();
    }

    @PreAuthorize("@perm.has('system:config:edit')")
    @PostMapping("/upload-image")
    public Result<UploadImageVO> uploadImage(@RequestPart("file") MultipartFile file) {
        return Result.ok(new UploadImageVO(configService.uploadImage(file)));
    }
}
