# feedback-1224 验收台账

验收方式：自动化（后端集成测试、前端单测、编排服务单测）、本机（BrowserOS 在独立测试库实测）、真实 AI（自制图片小样）、生产（业务人员上线后验收）。结论随进展更新。

## 报价后补充新渠道、取用新成本价

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 1 | 型号报给客户后到开 PI 前可以补充，开 PI 后不能，PI 作废后恢复；各报价单状态判断正确 | 自动化、本机 | `SupplementQuoteContractTest#gate_followsQuotationStatusAndActivePi`；`supplement.test.tsx` | 自动化通过，本机待验 |
| 2 | 补充只新增记录，原回价、询盘 / 任务 / 报价单状态与提交时间不变；推荐转到新记录，通知报价单负责人 | 自动化、本机 | `#supplement_addsOnly_movesRecommendation_notifiesOwner` | 自动化通过，本机待验 |
| 3 | 零值、负值、超大金额、含税换算、非处理人、跨租户被正确处理 | 自动化 | `#supplement_rejectsInvalidInputAndStrangers` | 通过 |
| 4 | 负责人已指定成本价时不被改动，可在开 PI 前改选；原报无货的型号补充后有价 | 自动化 | `#managerPickedCostStays_thenRepick`、`#noStockItem_getsPrice` | 通过 |
| 5 | 只能删除自己补充、还没被报价单引用的记录 | 自动化、本机 | `#remove_onlyOwnUnreferencedSupplement_repicksRecommended`；`supplement.test.tsx` | 自动化通过，本机待验 |
| 6 | 兼职补充需审核，通过后旧记录保留；被退回后可修改重新提交；开 PI 后只能退回 | 自动化、本机 | `#partTimer_supplementNeedsReview_originalKept`；`ReviewDrawer.test.tsx` | 自动化通过，本机待验 |
| 7 | 询价时效、采购询价统计不因补充记录改变 | 自动化 | `#statsUnchangedBySupplement` | 通过 |
| 8 | 点击后才取用新成本价；按毛利率、加价、直接填售价三种方式重算正确，旧版本不变 | 自动化、本机 | `#take_threePricingModes_oldVersionUntouched`；`newCost.test.ts`、`CostCell.test.tsx` | 自动化通过，本机待验 |
| 9 | 保存时成本价又变了：拒绝保存，就地显示最新成本价，其他没保存的内容保留；不接受任意回价 | 自动化、本机 | `#take_rejectsStaleOrArbitraryQuote` | 自动化通过，本机待验 |
| 10 | 采购需求的建议渠道和目标价跟随取用的回价 | 自动化、本机 | `#requirement_followsTakenChannel` | 自动化通过，本机待验 |

## 识别铭牌图片

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 11 | 线索建询盘、手动新建、追加型号、重新解析时，附件里的铭牌照片移到铭牌图片并对应到型号 | 自动化、本机 | `InquiryNameplateContractTest#parse_movesAttachmentImagesJudgedAsNameplates`、`#append_movesOnlyItsOwnImages` | 自动化通过，本机待验 |
| 12 | 清单截图、名片、超过 10MB、已满 20 个、人工调整过、已删除的图片不移动；AI 没有返回判断时解析照常成功 | 自动化 | `#parse_keepsAttachmentsThatCannotMove`、`#parse_withoutValidJudgement_stillSucceeds` | 通过 |
| 13 | 换归类、删除、新增后图片与型号的对应不错位；上线前提交的解析仍正确 | 自动化 | `#draft_afterRemovingPlate_keepsAiNumbering`、`#move_onParseSubmittedBeforeNumbering_keepsMapping` | 通过 |
| 14 | 分批解析时跨批合并正确 | 自动化 | 编排服务 224 条；`ParsedItemMergerTest` | 通过 |
| 15 | 确认页和询盘详情可互转，转为铭牌图片前确认没有客户信息；转回后采购看不到；不能转时写明原因；确认页没保存的内容保留 | 自动化、本机 | `#move_afterConfirm_visibilityMediaLogAndLimits`；`attachmentKind.test.tsx` | 自动化通过，本机待验 |
| 16 | 邮件正文里较大的图片作为附件收下并标「正文图片」，签名小图标不收，重复图片只收一次，最多 20 张 | 自动化 | `InboundMailParserTest`；`lead/detail.test.tsx` | 通过 |
| 17 | 真实 AI 判断小样：清晰铭牌、模糊铭牌、清单截图、名片、产品外观 | 真实 AI | | 待验 |

## 其他

| # | 验收点 | 方式 | 证据 | 结论 |
|---|---|---|---|---|
| 18 | 浅色、深色，1366 与 1440 宽下界面正常 | 本机 | | 待验 |
| 19 | UI 设计师角色评审、独立审核者复审 | 评审 | 原型首轮 14 条必须改 | 复审待做 |
| 20 | 业务人员在生产验收 | 生产 | 上线后 | 待验 |
