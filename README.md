# 就活后台

28 卒就活用的选考追踪工具：待办、公司看板、选考流程、备忘、日历订阅。Vue 3 + Vite，跑在 Cloudflare Worker 上，网址 `https://job.kittywu.fyi`。

原来放在个人主页（myhomepage 仓库）的 `/admin`，2026-11-13 拆成独立仓库。数据还在原来那个 KV 里，没有搬。

## 本地快速启动

项目使用 Node.js 24（见 `.node-version`）。在仓库根目录安装依赖并启动预览。

```bash
npm ci
npm run local
```

打开 [本地预览](http://127.0.0.1:8788/)。这个命令会先构建页面，再用固定版本的 Wrangler 启动本机 Worker。首次运行需要从 npm 获取 Wrangler。页面右上角会显示「本地预览」。

- 预览只监听 `127.0.0.1`，跳过登录，数据保存在 `.wrangler/preview/`，无需 Google 或 Cloudflare 账户。
- 需要前端热更新时，保留预览进程，在另一个终端运行 `npm run dev`。打开 Vite 打印的地址，`/api` 会代理到本机的 8788 端口。
- 预览地址只在本机可用，请勿把免登录服务转发到公网。按 Ctrl+C 停止服务。

## 页面

- **待办**按日期或类型查看。点「＋」可快速记截止日、举办日或已预约活动。两周概览里的日期能直达当天月历。
- **日历**按日本时间展示日程。翻月时，选中的日期和「记一件事」的默认日期一起更新。日历底部可以管理账户、日历订阅和 AI 连接器。
- **公司**提供看板和表格。可按状态筛选，多关键词搜索公司名、行业、职种、工作地点和选考コース，支持全角与半角输入。顶部数字按选考条数统计，筛选结果按公司计数。
- **选考**可以编辑本選考、インターン和イベント的环节，记录日期、地点、准备和复盘。
- **备忘**可放 ES 模板和常用回答，也可以查看面试经验汇总。
- **导出 Excel**在公司页下载当前账户的全部选考、企業分析、选考环节、公司备忘和个人备忘，包含 MyPage ID 等私人信息，不含图片。导出不受当前搜索或筛选影响。
- **日历订阅**使用私密的 `.ics` 地址。**让 Claude 录入**提供可读写的 MCP 地址，可在 Claude 添加自定义连接器。两种地址都不需要登录，请妥善保管，必要时在日历页重新生成。
- **添加到主屏幕**使用 `public/jobhunt/` 里的静态 manifest 和图标。

## 公司信息自动提取

在公司详情点「粘贴资料」，粘贴日文或中文招聘简章。核对预览后点「保存到公司备忘」，原文和概览一起保留。新增公司时也可以直接粘贴到「公司资料 / 自由笔记」。

浏览器按文字规则提取信息，来源包括公司笔记、公司备忘、说明会记录和这家公司的选考备注、准备与复盘。不会联网查询官网或调用外部 AI。保存原文使用现有的账户存储。

- 看板显示月薪、年薪、员工规模和成立年限。详情还会显示月均加班、全年休息日、工作地点和奖金。切到「表格」可按四项主要数据排序，区间按下限比较。
- 带 ✦ 的数据随原文更新。点「查看原文依据」可以核对来源。手填值优先，多条资料有冲突时会提示核对。需要固定数值时，在编辑页选择「填入此值」或批量填入空项，再保存。
- 薪资优先取修士月薪和新卒年薪，未注明对象时单独标明，不按月薪推算年薪。员工数优先取单体，设立日期优先于创办日期。成立年限按日本时间计算，仅有年份或年月时显示约数。
- Excel 的「企業分析」另列成立年限和待核对的提取结果，原始字段仍保留。

## 日程规则

网页、日历订阅和 MCP 共用 `src/admin/schedule.js`。日期按日本时间保存为 `YYYY-MM-DD`，钟点为 `HH:MM`，设备在其他时区时也按日本时间计算今天、完成日和倒计时。

- `dateKind` 可以指定 `deadline`（提交或预约截止）或 `event`（举办日）。没有指定时按环节名称判断，已预约的环节按参加日处理。
- 过期的提交会暂时隐藏后续未确定的步骤，已经约好的面试或确定举办的活动仍保留。活动从开始到一小时后仍可进入会议。提醒需要页面保持打开，也可订阅到手机日历。
- 等结果天数优先从实际完成日 `doneAt` 计算。未记录完成日的旧数据沿用环节日期。

选项（种类、常用环节、模板、志望度、企業分析的项目）在 `src/admin/config.js`。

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

选考和备忘各自保存版本号。客户端提交的版本与 Worker 读到的版本不同会返回 409 和完整快照。客户端保留编辑中的草稿，目标记录已被他人修改或删除时会阻止直接覆盖。版本检查和 KV 写入分成两步，无法保证两个同时通过检查的请求都能保留。

首屏的 `GET /api/admin/data` 同时返回账户的公开字段。后续请求带上的 `X-Jobhunt-Account` 仅用于核对页面所属账户。若其他标签页换过账户，Worker 返回 412，前端重新载入。实际读写范围始终由登录会话决定。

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

## 测试

```bash
npm test
npm run build
```

测试使用 Node 自带的测试框架和内存 KV，无需启动开发服务。覆盖保存与版本冲突、登录与账户隔离、日本时间跨日、日历订阅、MCP 和 Excel 导出。

要在浏览器里测试登录流程，先停止免登录预览。将以下配置放在未提交的 `.dev.vars`，给 `SESSION_SECRET` 填入仅用于本机的随机值。不要设置 `DEV_BYPASS_LOGIN` 或真实的 Google 密钥。

```dotenv
SESSION_SECRET=替换为本机随机值
OWNER_EMAIL=owner@example.test
DEV_FAKE_GOOGLE=1
```

```bash
npm run build
npx wrangler@4.173.1 dev --local --ip 127.0.0.1 --port 8788 --no-infer-origin-from-routes
```

打开本地地址，选择「用 Google 登录」，在模拟登录页填写上面的测试邮箱。登录测试使用默认的本地 KV，与 `npm run local` 的预览数据分开。

## 部署

```bash
npm run build && npx wrangler deploy
```

`wrangler.jsonc` 里的 `routes` 会自动把 `job.kittywu.fyi` 绑到这个 Worker。也可以在 Cloudflare 控制台把 Worker 连上 GitHub，push 到 main 自动部署。
