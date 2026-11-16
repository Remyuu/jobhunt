# 就活后台

28 卒就活用的选考追踪工具：待办、公司看板、选考流程、备忘、日历订阅。Vue 3 + Vite，跑在 Cloudflare Worker 上，网址 `https://job.kittywu.fyi`。

原来放在个人主页（myhomepage 仓库）的 `/admin`，2026-11-13 拆成独立仓库。数据还在原来那个 KV 里，没有搬。

## 页面

- **待办**（首页）：带日期的环节按「已过期 / 今天 / 3 天内 / 一周内 / 之后」排好；两周概览、撞期提醒、等结果天数；「＋ 记一件事」快速记截止日或预约
- **公司**：看板 / 表格，顶部数字卡可筛选；公司页里是企業分析和它的选考（本選考 / インターン / イベント）
- **选考**：流程环节摆成格子，点格子改状态；环节里记时间、地点、准备、面后记录
- **备忘**：ES 模板、常用回答等
- **日历订阅**：待办页底部生成私密 .ics 链接（`/api/cal/<token>.ics`，不经过 Access），token 存在 KV 的 `calToken`
- **让 Claude 录入**：日历页底部生成私密的 MCP 地址（`/api/cal/mcp/<token>`），在 claude.ai 里加成「自定义连接器」后，对话里贴邮件就能直接记进来（手机 App 也行）。只有查、加、改几个工具，没有删除；token 存在 KV 的 `mcpToken`，代码在 `worker/mcp.js`
- **添加到主屏幕**：`public/jobhunt/` 里的 manifest 和图标
- **导出 Excel**：随时下载 .xlsx 备份（不含图片）

选项（种类、常用环节、模板、志望度、企業分析的项目）都在 `src/admin/config.js`。

## 数据

全部在 Cloudflare KV（绑定名 `ADMIN_KV`）：

| 键 | 内容 |
| --- | --- |
| `jobhunt` | `{ version, selections, companies }` |
| `memos` | `{ version, memos }` |
| `img:<id>` | 图片，一张一个键（上传前在浏览器里压缩） |
| `calToken` | 日历订阅的 token |
| `mcpToken` | AI 连接器（MCP）的 token |

每次保存 version +1；提交时 version 和服务器上的不一致（别的设备改过）就返回 409 和最新数据。

命令行读写（要先 `npx wrangler login`）：

```bash
npx wrangler kv key get jobhunt --namespace-id d4ee7a4640ce4c3a947b30459dbfe398 --remote > cur.json
npx wrangler kv key put jobhunt --path new.json --namespace-id d4ee7a4640ce4c3a947b30459dbfe398 --remote
```

## 登录

由 Cloudflare Access（邮箱验证码）负责，代码里不保存任何密码。即使 Access 规则漏配，`worker/access.js` 也会校验 Access 令牌，没登录拿不到数据。

Access 的设置（Zero Trust → Access → Applications）：

1. 一个应用保护整个 `job.kittywu.fyi`：Allow，Include → Emails → 只填自己的邮箱
2. 一个应用给 `job.kittywu.fyi/api/cal/*`：Bypass → Everyone（日历 App 和 Claude 的连接器没法登录，靠 token 保护；MCP 接口也放在这个路径下面）
3. 第 1 个应用的 **Application Audience (AUD) Tag** 填进 `wrangler.jsonc` 的 `ACCESS_AUD`

## 本地开发

```bash
npm install
echo DEV_BYPASS_ACCESS=1 > .dev.vars   # 本地跳过登录校验（此文件不会提交）
npm run build
npx wrangler dev --port 8788           # 本地 KV 数据存在 .wrangler/
```

## 部署

```bash
npm run build && npx wrangler deploy
```

`wrangler.jsonc` 里的 `routes` 会自动把 `job.kittywu.fyi` 绑到这个 Worker。也可以在 Cloudflare 控制台把 Worker 连上 GitHub，push 到 main 自动部署。
