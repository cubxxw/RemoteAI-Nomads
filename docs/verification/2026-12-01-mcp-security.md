# 2026-12-01 MCP安全验证证据

本轮MCP仅新增一条马来西亚政策/旧汇率验收用例；未修改传输、鉴权、限流、部署配置或依赖。以下为现有安全回归的实际输出摘要，对应代码提交`6c139218b6d76eefc6aa7772030ec8869d216d02`；后续提交增加此证据和单独的CI回归门禁，不改安全实现。

在Node24.22.3、锁定的官方SDK2.4.0/1.32.0上执行：

```sh
node --test --test-name-pattern='public projection|unpublished city|typed query boundary|origins and overload|damaged snapshot|without auth or sessions|schema and data versions' tests/query.test.js tests/transport.test.js
```

结果：8项通过，0失败，0跳过，退出0。

- 公开投影字段白名单及来源边界有效；重算散列的未发布城市仍被拒绝，相关观察不能导出。
- 普通JSON请求与MCP共用参数校验，超限参数被拒绝；接口不设置登录cookie，响应no-store。
- 两代官方客户端均发现12个只读工具，不发送Authorization或MCP会话标识。
- 超大请求413、错误JSON400、不受允许的Origin及重绑定域名403、过载429且含Retry-After；无重定向。
- 损坏快照返回503/DATA_UNAVAILABLE，不泄露本机路径；schema与数据版本约束一致。

`.github/workflows/mcp-security.yml`将同一命令作为显式pass/fail门禁在push和PR执行，contents只读、不保留Git凭据，不读取部署或模型密钥。它复用现有测试，不放宽完整MCP检查。

GitGuardian对上述代码提交的检查为SUCCESS；完整MCP27项与真实Worker传输检查另见PR的最新head门禁。该证据是具体回归与密钥扫描结果，不声称完成渗透测试或消除所有依赖风险。原始输出只保留于维护者加密证据目录，不上传私有状态。
