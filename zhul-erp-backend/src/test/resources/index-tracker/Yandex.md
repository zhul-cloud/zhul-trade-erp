# Yandex 索引提交追踪表

**用途**：追踪 fouwell.com 俄语版页面（`/ru/...`）在 Yandex 上的真实收录状态。只收录俄语页面——EN 页面的收录追踪在 [[GSC索引提交追踪表]] / [[Bing索引提交追踪表]] 两张表里，不跟这张表混在一起（2026-09-14：最初 `/ru/` 页面的行被追加进了 GSC/Bing 两张表，标"（俄语）"后缀区分；后来改成三张表各管一个语种/引擎，同一批 130 行俄语记录从 GSC/Bing 移到这张新表）。

**为什么单独建一张表，不是在 GSC/Bing 表里加"（俄语）"标签就够**：`/ru/` 页面的目标受众是俄语市场（见 `schema/products-schema.md`"俄语站 /ru/"章节的合规背景），Yandex 是俄语区实际份额最大的搜索引擎，跟 Google（GSC）/Bing 是完全不同的受众和渠道——把三个引擎的收录状态分表管理，比在同一张表里用后缀区分语种更清楚，也避免"这张表到底该不该给某个国家的页面用"这种问题。

**为什么这张表没有"提交状态"列（结构跟 Bing 表一样，不跟 GSC 表一样）**：`scripts/deploy.sh` 每次部署都会跑 `scripts/indexnow-submit.js`，把 `sitemap-v2.xml` 全量 URL（含所有 `/ru/...`）推送给 IndexNow 协议——IndexNow 是 Bing 发起、Yandex 也接入的协议，一次推送两边都收到，所以跟 Bing 表一样，Yandex 这边**"提交"这个动作已经自动化，不需要单独track**。这张表真正要跟踪的是提交之后**有没有真的被收录**。

**2026-09-14 更新：Yandex Webmaster Tools 已完成注册验证**（早前"暂不投入"的决定已改变，用户当天later主动登录并要求接入）：
- 站点验证方式：HTML 文件验证（`fouwell-website/yandex_dd89be9b1796026f.html`，内容即验证码，部署在域名根目录——跟 IndexNow 密钥文件是同一套"文件放根目录证明所有权"的模式）。验证时间 2026-09-14，账号 `yanglikai666@gmail.com`，角色 Owner
- 已在 Yandex Webmaster 里手动注册了 `sitemap-v2.xml`（跟 IndexNow 是两条独立信号，不冲突；Yandex 自己说明"最长1-2周处理"，不是实时的）
- 发现 Yandex Webmaster 有一个"Reindex pages"工具（`webmaster.yandex.com/site/.../indexing/reindex/`），**每个站点每天限额150个URL**——比 GSC 的"请求编入索引"（每天约10-12条，非官方数字）宽松很多，而且不像 GSC 完全没有对应 API，Yandex.Webmaster API v4 有 `POST .../recrawl/queue` 端点，理论上这一步是可以脚本化自动提交的（需要先创建 Yandex OAuth 应用拿 token，还没做，如果之后要投入自动化再补）
- 2026-09-14当天已经用这个UI工具把全部130个`/ru/...`URL一次性提交进了"Reindex pages"队列（用掉130/150日配额，当天还剩20个额度），状态是"In queue"——这是一次性的"优先处理"信号，不代表已收录，跟IndexNow的被动推送是两回事

**收录确认怎么查**：现在站点已验证，理论上可以用 Yandex Webmaster 的 Summary/Indexing 面板查看真实收录页面数（比 `site:` 搜索更准），但目前这张表的"收录确认状态"列仍然按人工检查填写——是继续用Webmaster面板逐条核对，还是保持`site:fouwell.com/ru`搜索核对，两种都可行，看后续实际用起来哪个更顺手。

**关联表**：[[GSC索引提交追踪表]]、[[Bing索引提交追踪表]] —— 三张表共用同一份 URL 清单来源（`sitemap-v2.xml`），但按语种/引擎各自只收一部分：GSC/Bing 只收 EN（非 `/ru/`）URL，这张表只收 RU（`/ru/...`）URL。`scripts/sync-indexing-tracker.js` 同一次运行会把三张表的新增行一起补齐。

**维护流程（SOP）**：
1. `node scripts/sync-indexing-tracker.js` 跑完后，本表会收到新增 `/ru/` URL 的行（收录确认状态默认"未确认"）
2. 新增的`/ru/...`URL可以顺手粘进 Yandex Webmaster 的"Reindex pages"工具（注意150/天配额，页面/型号页优先）
3. 定期（比如每周或每月，视俄语站流量/优先级调整频率）用 Yandex Webmaster 面板或 `site:fouwell.com/ru` 搜索核实是否已收录 → 改成"已确认收录"+日期
4. 优先级：型号页 > 品类/品牌Hub页 > 核心页面（跟 GSC/Bing 表一致的判断——型号页是实际承接询盘转化的页面，优先级最高）

---

## 追踪表

| URL | 类型 | 创建时间 | 收录确认状态 | 确认日期 | 备注 |
|---|---|---|---|---|---|
| https://fouwell.com/ru/products/allen-bradley-powerflex-700-20bd014a3aynacd0/ | 型号页 | 2026-11-26 20:29 | 未确认 |  |  |
| https://fouwell.com/ru/brands/sika/ | 品牌Hub | 2026-11-26 20:22 | 未确认 |  |  |
| https://fouwell.com/ru/products/sika-vhs-vhs10m01171i21/ | 型号页 | 2026-11-26 20:22 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-npba-npba-12/ | 型号页 | 2026-11-26 15:12 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-melsec-iq-f-fx5u-fx5u-32mr-es/ | 型号页 | 2026-11-26 15:06 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-melsec-iq-f-fx5s-fx5s-30mt-es/ | 型号页 | 2026-11-26 15:00 | 未确认 |  |  |
| https://fouwell.com/ru/brands/nidec/ | 品牌Hub | 2026-11-26 14:42 | 未确认 |  |  |
| https://fouwell.com/ru/products/nidec-e1540h-e1540h24b7az-00/ | 型号页 | 2026-11-26 14:42 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-mds-d-mds-d-cv-300/ | 型号页 | 2026-11-26 14:27 | 未确认 |  |  |
| https://fouwell.com/ru/brands/norgren/ | 品牌Hub | 2026-11-26 14:22 | 未确认 |  |  |
| https://fouwell.com/ru/products/norgren-olympian-plus-b68g-8gk-ar3-rlg/ | 型号页 | 2026-11-26 14:22 | 未确认 |  |  |
| https://fouwell.com/ru/products/schneider-altivar-71-atv71hd30n4/ | 型号页 | 2026-11-26 14:14 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-nx-series-nx-id3417/ | 型号页 | 2026-11-26 14:01 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-mds-d2-mds-d2-v2-8080/ | 型号页 | 2026-11-26 13:52 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-simatic-s7-1500-6gk7542-5fx00-0xe0/ | 型号页 | 2026-11-04 21:17 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-simatic-et200sp-6es7132-6bh01-0ba0/ | 型号页 | 2026-11-04 11:41 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-sitop-psu4200-6ep3336-3sb00-0ax0/ | 型号页 | 2026-11-03 07:00 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-sitop-psu2200-6ep3333-3sa00-0ay0/ | 型号页 | 2026-11-02 12:11 | 未确认 |  |  |
| https://fouwell.com/ru/brands/horiba/ | 品牌Hub | 2026-11-01 10:33 | 未确认 |  |  |
| https://fouwell.com/ru/products/horiba-48-96-6108-50b/ | 型号页 | 2026-11-01 10:33 | 未确认 |  |  |
| https://fouwell.com/ru/brands/leadshine/ | 品牌Hub | 2026-11-01 09:12 | 未确认 |  |  |
| https://fouwell.com/ru/products/leadshine-isv2-can-isv2-can8075v48g/ | 型号页 | 2026-11-01 09:12 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-e5ec-800-e5ec-pr2adm-814/ | 型号页 | 2026-10-31 18:28 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-e5ec-800-e5ec-cr2adm-804/ | 型号页 | 2026-10-29 22:29 | 未确认 |  |  |
| https://fouwell.com/ru/products/azbil-sdc36-c36-c36tc0ua2200/ | 型号页 | 2026-10-29 08:39 | 未确认 |  |  |
| https://fouwell.com/ru/brands/azbil/ | 品牌Hub | 2026-10-29 08:15 | 未确认 |  |  |
| https://fouwell.com/ru/products/azbil-sdc15-c15-c15mtv0ra0100/ | 型号页 | 2026-10-29 08:15 | 未确认 |  |  |
| https://fouwell.com/ru/brands/smc/ | 品牌Hub | 2026-10-29 00:14 | 未确认 |  |  |
| https://fouwell.com/ru/products/smc-sy5000-sy5140-5l0z/ | 型号页 | 2026-10-29 00:14 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-s8vk-c-s8vk-c12024-ed2/ | 型号页 | 2026-10-28 22:43 | 未确认 |  |  |
| https://fouwell.com/ru/brands/stiko/ | 品牌Hub | 2026-10-28 21:31 | 未确认 |  |  |
| https://fouwell.com/ru/products/stiko-s-n-024366/ | 型号页 | 2026-10-28 21:31 | 未确认 |  |  |
| https://fouwell.com/ru/products/wecon-pi8000ig-pi8150ig/ | 型号页 | 2026-10-28 20:06 | 未确认 |  |  |
| https://fouwell.com/ru/products/kinco-md200-300-md204l/ | 型号页 | 2026-10-28 19:04 | 未确认 |  |  |
| https://fouwell.com/ru/brands/mean-well/ | 品牌Hub | 2026-10-28 16:39 | 未确认 |  |  |
| https://fouwell.com/ru/products/mean-well-edr-75-edr-75-12/ | 型号页 | 2026-10-28 16:39 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-cp2e-cp2e-n60dr-d/ | 型号页 | 2026-10-28 13:46 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-3tk28-3tk2834-1bb40/ | 型号页 | 2026-10-28 10:26 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-sh200-2cds212001r0164/ | 型号页 | 2026-10-28 09:38 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ax-1sfl991074r8611/ | 型号页 | 2026-10-28 08:09 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ax-1sbl931074r8010/ | 型号页 | 2026-10-28 07:49 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ax-1sbl281074r8010/ | 型号页 | 2026-10-28 07:06 | 未确认 |  |  |
| https://fouwell.com/ru/products/pilz-pnoz-x-pnozxv1p-777602/ | 型号页 | 2026-10-27 22:38 | 未确认 |  |  |
| https://fouwell.com/ru/brands/pilz/ | 品牌Hub | 2026-10-27 22:38 | 未确认 |  |  |
| https://fouwell.com/ru/products/engler-ssm-ssm-1-b1-300-61-s4/ | 型号页 | 2026-10-27 21:01 | 未确认 |  |  |
| https://fouwell.com/ru/brands/engler/ | 品牌Hub | 2026-10-27 21:01 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-sinamics-v20-6sl3210-5bb17-5bv1/ | 型号页 | 2026-10-27 20:10 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-s7-1200-6es7215-1ag40-0xb0/ | 型号页 | 2026-10-27 19:48 | 未确认 |  |  |
| https://fouwell.com/ru/products/panasonic-minas-e-muma042p1s/ | 型号页 | 2026-10-27 18:06 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-h3dk-h3dk-ge/ | 型号页 | 2026-10-27 14:42 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-melservo-j2s-mr-j2s-100a/ | 型号页 | 2026-10-26 15:41 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ta25du-1saz211201r2040/ | 型号页 | 2026-10-22 15:05 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ta25du-1saz211201r2045/ | 型号页 | 2026-10-22 15:05 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ta25du-1saz211201r2047/ | 型号页 | 2026-10-22 15:05 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-simatic-s7-400-6es7952-1ak00-0aa0/ | 型号页 | 2026-10-16 17:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ta-tf-1saz201108r0001/ | 型号页 | 2026-10-16 17:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/eaton/ | 品牌Hub | 2026-10-10 22:17 | 未确认 |  |  |
| https://fouwell.com/ru/products/eaton-xt-xtce250l22c/ | 型号页 | 2026-10-10 22:17 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-sirius-3rt10-3rt1016-1bb42/ | 型号页 | 2026-10-09 09:48 | 未确认 |  |  |
| https://fouwell.com/ru/products/delta-vfd-m-vfd015m21a/ | 型号页 | 2026-10-08 23:08 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-mp377-6av6644-0aa01-2ax0/ | 型号页 | 2026-10-08 17:57 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-cj1w-cj1w-od262/ | 型号页 | 2026-10-08 12:35 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-a1000-cimr-ac4a0165aaa/ | 型号页 | 2026-10-08 09:30 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-a1000-cimr-ac4a0139aaa/ | 型号页 | 2026-10-08 07:32 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-v1000-cimr-vb4a0004bba/ | 型号页 | 2026-10-07 19:07 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-fx0n-fx0n-3a/ | 型号页 | 2026-10-07 14:25 | 未确认 |  |  |
| https://fouwell.com/ru/brands/kinco/ | 品牌Hub | 2026-10-07 14:09 | 未确认 |  |  |
| https://fouwell.com/ru/products/kinco-sz-sz7pe10m/ | 型号页 | 2026-10-07 14:09 | 未确认 |  |  |
| https://fouwell.com/ru/brands/weinview/ | 品牌Hub | 2026-10-07 13:49 | 未确认 |  |  |
| https://fouwell.com/ru/products/weinview-tk-tk8071ip/ | 型号页 | 2026-10-07 13:49 | 未确认 |  |  |
| https://fouwell.com/ru/products/delta-dvp-ex2-dvp20ex200r/ | 型号页 | 2026-09-24 14:42 | 未确认 |  |  |
| https://fouwell.com/ru/products/delta-dvp-es2-dvp08xn211r/ | 型号页 | 2026-09-24 10:34 | 未确认 |  |  |
| https://fouwell.com/ru/products/delta-dop-100-dop-110ws/ | 型号页 | 2026-09-24 09:58 | 未确认 |  |  |
| https://fouwell.com/ru/products/delta-dop-100-dop-107eg/ | 型号页 | 2026-09-23 20:59 | 未确认 |  |  |
| https://fouwell.com/ru/brands/imagingsource/ | 品牌Hub | 2026-09-22 19:46 | 未确认 |  |  |
| https://fouwell.com/ru/products/imagingsource-dmk-33g-dmk-33gx264/ | 型号页 | 2026-09-22 19:46 | 未确认 |  |  |
| https://fouwell.com/ru/brands/generic/ | 品牌Hub | 2026-09-22 16:00 | 未确认 |  |  |
| https://fouwell.com/ru/products/generic-s11-m-s11-m3/ | 型号页 | 2026-09-22 16:00 | 未确认 |  |  |
| https://fouwell.com/ru/products/lenze-8200-vector-e82ev551k2c/ | 型号页 | 2026-09-22 15:29 | 未确认 |  |  |
| https://fouwell.com/ru/products/wecon-pi3070-pi3070ig-0/ | 型号页 | 2026-09-18 19:46 | 未确认 |  |  |
| https://fouwell.com/ru/products/wecon-lx3v-lx3v-1616mr-a/ | 型号页 | 2026-09-18 19:02 | 未确认 |  |  |
| https://fouwell.com/ru/brands/wecon/ | 品牌Hub | 2026-09-18 14:43 | 未确认 |  |  |
| https://fouwell.com/ru/products/wecon-lx3v-lx3v-2tc-bd/ | 型号页 | 2026-09-18 14:43 | 未确认 |  |  |
| https://fouwell.com/ru/brands/lenze/ | 品牌Hub | 2026-09-16 21:08 | 未确认 |  |  |
| https://fouwell.com/ru/products/lenze-9300-evs9324-es/ | 型号页 | 2026-09-16 21:08 | 未确认 |  |  |
| https://fouwell.com/ru/brands/balluff/ | 品牌Hub | 2026-09-14 22:31 | 未确认 |  |  |
| https://fouwell.com/ru/products/balluff-btl7-btl7-e570-m0400-k-sr32/ | 型号页 | 2026-09-14 22:31 | 未确认 |  |  |
| https://fouwell.com/ru/ | 核心页面 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/ | 核心页面 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/ | 核心页面 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/about/ | 核心页面 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/contact/ | 核心页面 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/controllers/ | 品类Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/hmi/ | 品类Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/servo/ | 品类Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/drives/ | 品类Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/sensors/ | 品类Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/spares/ | 品类Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/abb/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/asa-schalttechnik/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/airtac/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/aliftech/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/allen-bradley/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/barksdale/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/beckhoff/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/bosch-rexroth/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/burkert/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/cx/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/dpg/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/danfoss/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/delta/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/fanox/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/general/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/haiwell/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/honeywell/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/invt/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/jakon/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/ls-electric/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/mac/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/mitsubishi/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/omron/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/posital/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/pwerun/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/panasonic/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/pro-face/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/queen/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/schneider/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/siemens/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/turck/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/telemecanique/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/tianhe/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/vega/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/weidmller/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/yaskawa/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/brands/ifm/ | 品牌Hub | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-s7-1200-6es7212-1ae40-0xb0/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-sirius-3rm1-3rm1002-1aa04/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/schneider-altivar-12-atv12hu15m2/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/schneider-lt3sa-telemecanique-lt3-sa00m/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-fr-d700-fr-d740-050-ec/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-fr-a700-fr-a740-7-5k/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-fr-a800-fr-a840-7-5k/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-melservo-j3-mr-j3-60b/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-ns10-ns10-tv01b-v2/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-mx2-3g3mx2-ab002-v1/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-mx2-3g3mx2-ab002-v2/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-accurax-g5-r88m-ke75030h/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-accurax-g5-r88d-kn08h-ect/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-e5ac-e5ac-qr4d5m-000/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-v1000-cimr-vb4a0038fba/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-ga500-ga50c4038eba/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-ga700-cipr-ga70d4038abma-aaaaba/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-a1000-cimr-ab4a0011fba/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-sigma-7-sgm7j-08a6a6c/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-sigma-ii-sgmah-04ada-tf13/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/allen-bradley-kinetix-350-2097-v34pr6-lm/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/allen-bradley-smc-3-150-c30nbd/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-aibp-51-3afe68257913/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-apow-01c-nred-61-3afe68249457/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-agdr-71c-68561906a/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-rplc-03c-3abd64644521/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-plastic-fibre-optic-61059113/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/delta-as200-as228p-a/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/delta-asda-b3-asd-b3-0721-m/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/ls-electric-g100-lslv0004g100-4e0nn/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/ls-electric-xgt-xgf-pd4h/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/invt-gd200a-gd200a-018g-022p-4/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/pro-face-gp4000-pfxgp4301tadw/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/beckhoff-cp6702-cp6702-1028-0040/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/vega-vegapuls-6x-ps6x-2swydbxatkmkhaxxxxxxx/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/vega-vegapuls-6x-ps6x-222-2tc/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/vega-vegapuls-64-ps64-rxhcahxbm00m/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/honeywell-943-943-f4v-2d-1c0-300e/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/turck-ni5-g12k-ni5-g12k-ap6x/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/barksdale-b2t-b2t-a48ss-p5/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/posital-ocd-dpc1b-ocd-dpc1b-1212-c100-h3p/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/cx-csp50-csp50-8-500bz-5-30tg5/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/weidmller-skh-skh-f48/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/fanox-u3n-u3n-400/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/bosch-rexroth-h6xl-1-0630-h6xl-a00-0-m/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/tianhe-wdj36-wdj36-ii/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/dpg-5ik120gn-cf-5gn-20-k/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/general-80st-80st-m02430/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ua75-ua75-30-00ra/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/airtac-pk506-x-pk506/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/burkert-type-2000-id-no-00007225/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/danfoss-avta-avta15-003n2182/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/haiwell-b7h-b7h-w/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/jakon-jk76-jk76/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/mac-250b-250b-611ja/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/pwerun-fx3u-compatible-fx3u-30mr/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-e2e-e2e-x18mb1d30/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-e2e-e2e-x1r5f2/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/panasonic-minas-msm15205c/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/schneider-tesys-d-lc1d32m7/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-sinamics-s120-6sl3120-2te21-0aa4/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-sitop-psu8200-6ep3437-8sb00-0ay0/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/telemecanique-xs5-xs512blpal5/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/yaskawa-sigma-v-sgmgv-13dda6h/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/ifm-smartline-ac3216/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-e6c2-c-e6c2-cwz6c-2500p-r/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-g5-r88m-k1k530h-s2/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-simatic-et200sp-6es7193-6bp00-0da0/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-cj1-cj1w-nc413/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-got2000-gs2107-wtbd-n/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/mitsubishi-melsec-ans-a2uscpu-s1/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/omron-cp2e-n-cp2e-n60dt-d/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ac500-dc522/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-ac500-di524/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/abb-sif2-sif2-b28n-v-02-po/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/asa-schalttechnik-sm-10-sm-10-t17s/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/aliftech-ag-39-ag-39df/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/honeywell-szr-ly-szr-ly4-n1-ac220v/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/queen-md-md-15wag-scs13-m16/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-simatic-et200sp-6es7131-6bh01-0ba0/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-simocode-pro-s-3uf7020-1au01-0/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
| https://fouwell.com/ru/products/siemens-simatic-s7-1200-sm1222-6es7222-1hh32-0xb0/ | 型号页 | 2026-09-14 21:47 | 未确认 |  |  |
