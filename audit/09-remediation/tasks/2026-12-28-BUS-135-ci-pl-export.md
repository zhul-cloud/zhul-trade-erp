# BUS-135、BUS-136 CI / PL 导出不完整，CI 描述与银行手续费

## 结论 / 下一步

已修复，自动测试通过。下一步：合并、上线后由用户重新导出出运单的 CI、PL 验收。

## 根因与改法

- **BUS-135**：公司模版把打印区域固定到第 32 行，且末行在模版最后一行之下。`XlsxRenderer` 展开型号行时，POI 只在打印区域末行落在被移动的行里才会跟着改，所以区域没有变大，PDF 截掉后面的型号、合计和签章；Excel 数据是全的。改为渲染后按增减的行数移动打印区域末行（`growPrintArea`）。报价单、PI 用同一渲染，一并修好。
- **BUS-136**：用户要求 CI 的描述不带品牌、写品类英文名，不列银行手续费。
  - 描述取商品所属品类英文名；没有品类或品类为「其他」时用报关英文品名，也没有才用订单描述。PL 的描述不变。
  - 费用编码为 `BANK_CHARGE` 的行不列、不计入 CI 合计，因此 CI 合计会比订单、PI 少这笔手续费。

## 验证

- `DocumentRenderTest.fixedPrintArea_growsWithDetailRows`：CI、PL 各 40 行，修复前失败、修复后通过。
- `DocGroupReplacementTest`、`OutboundShippingContractTest`：描述与费用行。
- 用一份 12 个型号的真实 CI 只改打印区域再转 PDF：型号、合计、签章完整，仍是一页。
