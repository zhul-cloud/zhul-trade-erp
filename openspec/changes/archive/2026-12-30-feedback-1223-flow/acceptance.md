# feedback-1223-flow 验收台账

验收方式：自动化（后端集成测试、前端单测）、本机（BrowserOS 在独立测试库实测）、生产（业务人员上线后验收）。结论随进展更新。

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 1 | 新建询盘选到公海客户：下拉标「公海」，提示上一任负责人、放入时间和原因，点「认领并继续」后接着建单 | 自动化、本机 | `CustomerPoolContractTest#picker_includePool_afterOwnCustomers`；`ClaimCustomer/index.test.tsx`；BrowserOS 认领后负责人改为当前账号，客户已选中 | 通过 |
| 2 | 登记商机、快速创建客户命中公海客户：提示并可认领后继续；没有客户菜单权限的看不到公海客户与详情 | 自动化、本机 | `OpportunityApiContractTest#duplicate_inPool_returnsClaimInfo`、`#duplicate_inPool_withoutMenu_hidesDetail`、`CustomerPoolContractTest#picker_withoutCustomerMenu_noPool`；`CustomerQuickCreateModal` 单测；BrowserOS 登记商机命中后认领，自动打开新建询盘单并带入客户 | 通过 |
| 3 | 取消不认领；已被别人认领时提示原因；没有业务员档案的账号不能认领 | 自动化 | `ClaimCustomer/index.test.tsx` | 通过 |
| 4 | 线索分配规则不变 | 自动化 | `LeadActionContractTest` 26 条通过 | 通过 |
| 5 | 型号已报给客户后，采购仍能补传实物图，回价内容与任务状态不变 | 自动化、本机 | `ItemPhotoContractTest#quotedToCustomer_canStillAddPhotos_quoteUnchanged`；BrowserOS 在已锁定任务上传 3 张 | 通过 |
| 6 | 只有处理人能传，只能删自己传的；范围外的人打不开；已取消的询盘只读；每型号 20 张、只收图片 | 自动化 | `ItemPhotoContractTest` 其余用例、`QuoteReviewContractTest`（待审核不能传）、`AttachmentOwnerScopeContractTest`；`ItemPhotos.test.tsx` | 通过 |
| 7 | 业务员在询盘详情看到「实物图 N」，可预览、逐张或全部下载；通知询盘负责人，同一询盘合并、本人不通知 | 自动化、本机 | `ItemPhotoContractTest#notifiesInquiryOwner_mergedAndNotSelf`；`ItemPhotos.test.tsx`；BrowserOS 询盘详情 | 通过 |
| 8 | 实物图进素材库「询价实物图」，默认可发客户、不默认用于发品，删图或删询盘时移出 | 自动化 | `ItemPhotoContractTest#cancelledInquiry_isReadOnly_andDeletingItRemovesPhotosFromLibrary`、`MediaLibraryContractTest` | 通过 |
| 9 | 自动确认时长 0–72 小时，0 为关闭，按租户保存，要按钮权限；默认关闭 | 自动化、本机 | `InquiryAutoConfirmContractTest#setting_*`；BrowserOS 填 80 改为 72，保存 3 小时只写本租户 | 通过 |
| 10 | 到时没确认且没有疑问的询盘自动确认并生成询价任务，标「已自动确认」，通知负责人；超过 90 天的历史价改为待询价 | 自动化、本机 | `InquiryAutoConfirmContractTest#due_confirmsWithDraftDefaults_oldHistoryPriceGoesToSourcing`；BrowserOS 询盘 901 | 通过 |
| 11 | 有待核实、未识别、未解析内容时不自动确认，追加型号也不自动确认，确认页提前写明，到时提醒一次，确认后待办关闭 | 自动化、本机 | `InquiryAutoConfirmContractTest#blocked_*`、`InquiryAppendContractTest`；BrowserOS 询盘 902 | 通过 |
| 12 | 正在修改时顺延至少 15 分钟，打开、点击不算修改，离开后不再顺延 | 自动化、本机 | `InquiryAutoConfirmContractTest#defer_onlyPushesBack_neverEarlier`；`AutoConfirm.test.tsx`；BrowserOS 改数量后顺延，不改单据更新时间 | 通过 |
| 13 | 一条失败不影响其他；与人工确认、重新解析、顺延并发只成功一次 | 自动化 | `InquiryAutoConfirmContractTest#oneFailure_*`、`#concurrentWithManualConfirm_onlyOneSucceeds`、`#retryAndDefer_waitForRunningAutoConfirm`；`BackgroundEntryTenantContractTest` | 通过 |
| 14 | 深色、1440 × 900 下界面正常 | 本机 | BrowserOS 截图；UI 设计师角色评审意见均已处理 | 通过 |
| 15 | 业务人员在生产验收 | 生产 | 上线后 | 待验 |
