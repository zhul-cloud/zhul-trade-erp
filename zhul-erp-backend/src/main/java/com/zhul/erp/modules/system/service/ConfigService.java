package com.zhul.erp.modules.system.service;

import com.zhul.erp.modules.system.dto.AppearanceVO;
import com.zhul.erp.modules.system.dto.ConfigVO;
import com.zhul.erp.modules.system.dto.SaveConfigRequest;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

public interface ConfigService {
    /** 当前公司能看到的全部配置（平台模板与本公司副本合并，同一个键只留一项），按模板写入的先后排 */
    List<ConfigVO> listAll();
    void create(SaveConfigRequest req);
    void updateValue(Integer id, String value);
    void delete(Integer id);
    String uploadImage(MultipartFile file);
    AppearanceVO getPublicAppearance();
}
