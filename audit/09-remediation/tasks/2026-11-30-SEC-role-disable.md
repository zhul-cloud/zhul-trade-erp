# SEC-025 禁用角色不影响权限

## 结论 / 下一步

UI-129 审核「禁用角色」确认框时发现，只登记、没有改。下一步：等用户定规则（见「待定」），再改后端并补契约测试。

## 范围与负责人

| 字段 | 内容 |
| --- | --- |
| 负责人 / 协作者 | Ezio · Claude Code 会话 1a5ed417 |
| 关联 ID / 原专题 | SEC-025；UI-129 |
| 目标与影响范围 | 后端 `EffectivePermissionResolver`、`DataScopeResolver`、`RoleServiceImpl.allRoles` |
| 起点 commit / 工作分支 | develop `c1e07742`；未建分支 |
| OpenSpec | 定规则后再判断 |

## 证据（读代码，未实测）

- `EffectivePermissionResolver` 按 `role_resource` 取权限，不看角色 `status`；`DataScopeResolver` 取角色数据范围也不看。
- `/api/v1/system/roles/all`（用户表单的角色下拉）返回全部角色，不排除已禁用。
- 全部代码里只有 `WorkbenchService` 选工作台模板时要求 `status = 1`。

## 待定

1. 禁用角色后，已在用的用户是失去该角色的权限，还是只是不能再选？建议：有在用用户时不能禁用（提示先改用户的角色），禁用后下拉不再出现——避免一点就让一批人登录后什么都看不到。
2. 内置角色能不能禁用。建议不能（与不能删除一致）。

## 合并、部署与逐 ID 验收

未开始。
