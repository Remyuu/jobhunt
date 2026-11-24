# 就活后台

28 卒就活用的选考追踪工具：待办、公司看板、选考流程、备忘、日历订阅。Vue 3 + Vite，跑在 Cloudflare Worker 上，网址 `https://job.kittywu.fyi`。

原来放在个人主页（myhomepage 仓库）的 `/admin`，2026-11-13 拆成独立仓库。数据还在原来那个 KV 里，没有搬。

## 页面

- **待办**（首页）：带日期的环节按「已过期 / 今天 / 3 天内 / 一周内 / 之后」排好；两周概览、撞期提醒、等结果天数；「＋ 记一件事」快速记截止日或预约
- **公司**：看板 / 表格，顶部数字卡可筛选；公司页里是企業分析和它的选考（本選考 / インターン / イベント）
- **选考**：流程环节摆成格子，点格子改状态；环节里记时间、地点、准备、面后记录
- **备忘**：ES 模板、常用回答等
- **日历订阅**：待办页底部生成私密 .ics 链接（`/api/cal/<token>.ics`，不用登录），token 存在 KV 的 `calToken`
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
| `account:<id>` | 账户 `{ id, email, hash, ver }`（hash 是密码的 PBKDF2） |
| `email:<邮箱>` | 账户 id |
| `invite:<码>` | 邀请码（7 天后自动过期） |
| `u:<id>:*` | 其他账户的数据，键名同上 |
| `tok:cal:<token>` / `tok:mcp:<token>` | 其他账户的 token → 账户 id |
| `loginfail:*` | 试错次数（自动过期） |

每次保存 version +1；提交时 version 和服务器上的不一致（别的设备改过）就返回 409 和最新数据。

命令行读写（要先 `npx wrangler login`）：

```bash
npx wrangler kv key get jobhunt --namespace-id d4ee7a4640ce4c3a947b30459dbfe398 --remote > cur.json
npx wrangler kv key put jobhunt --path new.json --namespace-id d4ee7a4640ce4c3a947b30459dbfe398 --remote
```

## 登录和账户

可以有多个账户，**每个账户只能看到、改自己的数据**。代码在 `worker/auth.js`。

- **注册**：登录页点「第一次用？」，填邀请码，用 Google 注册（Google 已经确认过邮箱是本人的，所以不用发验证码邮件）。`OWNER_EMAIL` 那个邮箱不用邀请码，注册后直接接上原来的数据
- **设密码**：注册后会提示设一个密码；之后用「邮箱＋密码」或 Google 都能登录
- **忘了密码**：用 Google 登录，15 分钟内在「日历」页底部的「账户」里不用旧密码就能重设
- **邀请码**：只有 owner 能在「账户」里生成，7 天有效，用一次就失效
- 会话放在 HttpOnly + Secure + SameSite=Strict 的 cookie 里，30 天有效，剩不到 15 天自动续；改了密码，别的设备上的登录全部失效
- 防暴力破解：同一个 IP 15 分钟内错 5 次先锁住；所有 IP 合计 1 小时内错 30 次全部锁 1 小时（密码、邀请码都算）
- 只有 `/api/admin/*` 要登录；日历订阅和 AI 连接器不用登录，靠 token 找到是哪个账户

Worker secret（`npx wrangler secret put <名字>`，不写进仓库）：

| secret | 内容 |
| --- | --- |
| `SESSION_SECRET` | 会话签名用的随机串（`openssl rand -base64 32`） |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google Cloud 里建的 OAuth 客户端（类型「Web 应用」，重定向 URI 填 `https://job.kittywu.fyi/api/auth/google/callback`） |
| `OWNER_EMAIL` | 自己登录 Google 用的邮箱 |

### 数据怎么分开

所有读写都经过 `worker/adminData.js` 的 `space(账户 id)`，账户 id 只从登录会话（签了名）或 token 里来，不看请求里传的东西。

- owner（最早的账户）用原来那些不带前缀的键（`jobhunt`、`memos`、`img:*`、`calToken`、`mcpToken`），数据不用搬，每天早上的同步照常
- 其他账户的键都带 `u:<账户 id>:` 前缀

## 本地开发

```bash
npm install
echo DEV_BYPASS_LOGIN=1 > .dev.vars    # 本地跳过登录，当成 owner（此文件不会提交）
# 要测登录：不写 DEV_BYPASS_LOGIN，改写 SESSION_SECRET=随便 / OWNER_EMAIL=… / DEV_FAKE_GOOGLE=1（用假的 Google 登录页）
npm run build
npx wrangler dev --port 8788           # 本地 KV 数据存在 .wrangler/
```

## 部署

```bash
npm run build && npx wrangler deploy
```

`wrangler.jsonc` 里的 `routes` 会自动把 `job.kittywu.fyi` 绑到这个 Worker。也可以在 Cloudflare 控制台把 Worker 连上 GitHub，push 到 main 自动部署。
