// AI 录入用的 MCP 接口：在 Claude（网页 / 手机 App）里加成「自定义连接器」，就能让它直接往这里记东西
// 地址 /api/cal/mcp/<token>：不用登录（AI 没法输密码），靠随机 token 保护；放在 /api/cal/ 下面是以前 Access 的 Bypass 规则留下的
// token 每个账户一个（见 adminData.js 的 getToken），和日历订阅的 token 分开（这个能写数据）；后台可以重新生成，旧地址立即失效
// 读写的是 token 所属账户的数据（ctx.ns），碰不到别的账户
// 只给几个小工具（查、加、改），没有删除，也不让 AI 整份覆盖数据；KV 格式和网页保存的一样
import { companyFields, defaultFlow, kinds, memoPhases, priorities, stageStatuses } from '../src/admin/config.js'
import { jstDay as today, setStatus, validDay, validTime } from '../src/admin/schedule.js'
import { readJobs, readMemos, writeJobs, writeMemos } from './adminData.js'

// ---------- 和网页（src/admin/store.js）一样的小工具 ----------

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const shortName = (name) => name.replace(/株式会社|（株）|\(株\)/g, '').trim() || name

const STAGE_TEXT = ['format', 'place', 'prep', 'memo']
// 「我的看法」和「我看中的点」只能用户自己写，连接器拒绝写入
const USER_ONLY = ['whyCompany', 'likes', 'concerns', 'questions', 'appeal']
const FIELD_KEYS = companyFields.map((f) => f.key).filter((k) => !USER_ONLY.includes(k))
const STATUS_KEYS = stageStatuses.map((s) => s.key)

// 出错时直接把原因告诉 AI，让它改了再试
class ToolError extends Error {}
const fail = (msg) => {
  throw new ToolError(msg)
}

// 按 id 或名字找公司；名字可以不带「株式会社」，也可以只写一部分（但只能对上一家）
function findCompany(companies, key) {
  key = String(key ?? '').trim()
  if (!key) fail('没写是哪家公司')
  const exact = companies.find((c) => c.id === key) ?? companies.find((c) => c.name.trim() === key) ?? companies.find((c) => shortName(c.name) === shortName(key))
  if (exact) return exact
  const partial = companies.filter((c) => c.name.includes(key))
  if (partial.length > 1) fail(`「${key}」对上了好几家：${partial.map((c) => c.name).join('、')}。请写完整的名字或 id`)
  return partial[0] ?? null
}

// 把 AI 给的内容写到环节上：没给的项目不动
function patchStage(st, p) {
  if (!p || typeof p !== 'object') fail('请提供环节信息')
  if (p.name != null) st.name = String(p.name).trim() || st.name
  if (p.date != null) {
    if (p.date !== '' && !validDay(p.date)) fail('date 要写成存在的日期 YYYY-MM-DD（日本时间）')
    st.date = p.date
    if (!st.date) st.time = ''
  }
  if (p.time != null) {
    if (p.time !== '' && !validTime(p.time)) fail('time 要写成 HH:MM（24 小时制，日本时间）')
    if (p.time && !st.date) fail('填写 time 时还需要日期 date')
    st.time = p.time
  }
  if (p.dateKind != null) {
    if (!['deadline', 'event', ''].includes(p.dateKind)) fail('dateKind 只能是 deadline、event 或空字符串')
    if (p.dateKind) st.dateKind = p.dateKind
    else delete st.dateKind
  }
  for (const k of STAGE_TEXT) if (p[k] != null) st[k] = String(p[k])
  if (p.status != null) {
    if (!STATUS_KEYS.includes(p.status)) fail(`status 只能是 ${STATUS_KEYS.join(' / ')}`)
    setStatus(st, p.status)
  }
  if (p.passed != null) {
    if (typeof p.passed !== 'boolean' || (p.passed && st.status !== 'done')) fail('passed 要填布尔值，只有已完成的环节才能标记通过')
    if (p.passed) st.passed = true
    else delete st.passed
  }
}

function newStage(p) {
  const st = { id: uid(), name: '', status: 'todo', date: '', time: '', format: '', place: '', prep: '', memo: '' }
  patchStage(st, typeof p === 'string' ? { name: p } : p)
  if (!st.name) fail('环节要有名字（name）')
  return st
}

function newSelection(companyId, { kind = '本選考', course = '', stages, mypage = '', notes = '' }) {
  if (!kinds.includes(kind)) fail(`kind 只能是 ${kinds.join(' / ')}`)
  const now = new Date().toISOString()
  if (stages != null && !Array.isArray(stages)) fail('stages 要写成数组')
  const list = (stages?.length ? stages : (defaultFlow[kind] ?? [])).map(newStage)
  return { id: uid(), companyId, kind, course: String(course), stages: list, mypage: String(mypage), mypageId: '', notes: String(notes), createdAt: now, updatedAt: now }
}

function patchCompany(c, { priority, fields, note }) {
  if (priority != null) {
    if (priority && !priorities.includes(priority)) fail(`priority 只能是 ${priorities.join(' / ')}，或者留空`)
    c.priority = priority
  }
  if (note != null) c.note = String(note)
  for (const [k, v] of Object.entries(fields ?? {})) {
    if (USER_ONLY.includes(k)) fail(`「${k}」是用户自己写的看法，AI 不能写。这一项不要传，其余的照常写。`)
    if (!FIELD_KEYS.includes(k)) fail(`fields 里没有「${k}」这一项。能用的：${FIELD_KEYS.join(', ')}`)
    c.fields = { ...c.fields, [k]: String(v) }
  }
}

// ---------- 返回给 AI 看的内容（空的项目不输出，省字数） ----------

const compact = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)))
const briefStage = (st) => compact({ id: st.id, name: st.name, status: st.status || 'todo', date: st.date, time: st.time, dateKind: st.dateKind, passed: st.passed })
const fullStage = (st) => compact({ ...briefStage(st), doneAt: st.doneAt, format: st.format, place: st.place, prep: st.prep, memo: st.memo })
const viewSelection = (sel, stage, origin) =>
  compact({ id: sel.id, kind: sel.kind, course: sel.course, mypage: sel.mypage, notes: sel.notes, stages: (sel.stages ?? []).map(stage), url: origin && `${origin}/#/s/${sel.id}` })

// ---------- 工具 ----------

const stageProps = {
  name: { type: 'string', description: '环节名，尽量用日语原文。例：ES、Webテスト、一次面接、説明会、内々定' },
  status: { type: 'string', enum: STATUS_KEYS, description: 'todo 未开始 / booked 已预约（日程已定）/ done 完成 / fail 被刷（这条选考结束）/ decline 自己辞退 / missed 错过了期限' },
  date: { type: 'string', description: 'YYYY-MM-DD，日本时间。status=todo 时表示截止日，booked 时表示参加的那天。传空字符串可以清掉' },
  dateKind: { type: 'string', enum: ['deadline', 'event', ''], description: 'deadline 提交或预约截止日，event 举办日。传空字符串恢复按环节名判断。已预约时按参加日处理' },
  time: { type: 'string', description: 'HH:MM，24 小时制，日本时间。传空字符串可以清掉' },
  format: { type: 'string', description: '形式。例：オンライン、対面、録画' },
  place: { type: 'string', description: '地点，或者线上会议的 URL' },
  prep: { type: 'string', description: '要准备的东西、持ち物、注意事项' },
  memo: { type: 'string', description: '记录（面试里问了什么、感想等），可以用 Markdown' },
  passed: { type: 'boolean', description: '做完以后收到了「通过」的通知就设成 true（只对 status=done 的环节有意义）' },
}

const tools = [
  {
    name: 'overview',
    title: '看现在记了什么',
    get description() {
      return `列出所有公司和它们的选考、环节（带 id、状态、日期）。写入之前先调用它，确认公司是不是已经有了、要改的是哪个环节，避免记重复。\n\n【这个连接器的用法】${RULES}`
    },
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: '只看名字里包含这段文字的公司（可选）' } } },
    async run({ query }, { env, ns }) {
      const { selections, companies } = await readJobs(env, ns)
      const byCompany = new Map()
      for (const s of selections) {
        if (!byCompany.has(s.companyId)) byCompany.set(s.companyId, [])
        byCompany.get(s.companyId).push(s)
      }
      const list = companies
        .filter((c) => !query || c.name.includes(query) || shortName(c.name).includes(shortName(query)))
        .map((c) => compact({ id: c.id, name: c.name, priority: c.priority, selections: (byCompany.get(c.id) ?? []).map((s) => compact({ id: s.id, kind: s.kind, course: s.course, stages: (s.stages ?? []).map(briefStage) })) }))
      return { today: today(), companies: list }
    },
  },
  {
    name: 'get_company',
    title: '看一家公司的详情',
    description: '一家公司的企業分析（全部项目）和它每条选考的完整内容（地点、准备、记录等）。',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: { company: { type: 'string', description: '公司的 id 或名字' } }, required: ['company'] },
    async run({ company }, { env, ns, origin }) {
      const { selections, companies } = await readJobs(env, ns)
      const c = findCompany(companies, company) ?? fail(`没找到「${company}」`)
      return compact({ id: c.id, name: c.name, priority: c.priority, fields: compact(c.fields ?? {}), memos: c.memos, note: c.note, selections: selections.filter((s) => s.companyId === c.id).map((s) => viewSelection(s, fullStage, origin)) })
    },
  },
  {
    name: 'add_company',
    title: '新增公司',
    description: '新增一家公司，并同时给它建一条本選考。stages 写这家公司实际的选考流程（从募集要項或邮件里看到的）；不知道就不写，会用默认流程。公司已经有了会报错，那时改用 update_company / add_selection。',
    annotations: { destructiveHint: false },
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', description: '公司的正式名字，例：株式会社〇〇' },
        priority: { type: 'string', enum: priorities, description: '志望度（可选）' },
        fields: { type: 'object', description: `企業分析（可选），只填确实知道的。能用的项目：${companyFields.filter((f) => FIELD_KEYS.includes(f.key)).map((f) => `${f.key}=${f.label}${f.unit ? `（${f.unit}，只写数字）` : ''}`).join('、')}。初任給请记修士的金额。`, additionalProperties: { type: 'string' } },
        course: { type: 'string', description: '应聘的職種・コース（可选）' },
        stages: { type: 'array', description: '本選考的流程，按顺序。只知道名字就写名字，知道日期等就写对象', items: { anyOf: [{ type: 'string' }, { type: 'object', properties: stageProps, required: ['name'] }] } },
      },
    },
    async run({ name, priority, fields, course, stages }, { env, ns, origin }) {
      name = String(name ?? '').trim()
      if (!name) fail('没写公司名')
      const jobs = await readJobs(env, ns)
      const dup = jobs.companies.find((c) => shortName(c.name) === shortName(name))
      if (dup) fail(`「${dup.name}」已经有了（id ${dup.id}）。要改它用 update_company，要加选考用 add_selection`)
      const c = { id: uid(), name, priority: '', fields: {}, hidden: [], events: [] }
      patchCompany(c, { priority, fields })
      const sel = newSelection(c.id, { kind: '本選考', course, stages })
      jobs.companies.push(c)
      jobs.selections.push(sel)
      await writeJobs(env, ns, jobs.version + 1, jobs.selections, jobs.companies)
      return { saved: true, company: { id: c.id, name: c.name }, selection: viewSelection(sel, briefStage, origin) }
    },
  },
  {
    name: 'update_company',
    title: '改公司信息',
    description: '改一家已有公司的志望度、企業分析或备注。只改传进来的项目，其余不动。',
    annotations: { destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: 'object',
      required: ['company'],
      properties: {
        company: { type: 'string', description: '公司的 id 或名字' },
        priority: { type: 'string', enum: [...priorities, ''], description: '志望度' },
        fields: { type: 'object', description: `企業分析里要改的项目：${FIELD_KEYS.join(', ')}`, additionalProperties: { type: 'string' } },
        note: { type: 'string', description: '公司的备注。会整段替换原来的：先用 get_company 读出现有备注，把新内容合并进去，再传合并后的全文；原有内容不要删' },
      },
    },
    async run({ company, priority, fields, note }, { env, ns }) {
      const jobs = await readJobs(env, ns)
      const c = findCompany(jobs.companies, company) ?? fail(`没找到「${company}」，新公司用 add_company`)
      patchCompany(c, { priority, fields, note })
      await writeJobs(env, ns, jobs.version + 1, jobs.selections, jobs.companies)
      return { saved: true, company: compact({ id: c.id, name: c.name, priority: c.priority, fields: compact(c.fields ?? {}), note: c.note }) }
    },
  },
  {
    name: 'add_selection',
    title: '新增一条选考',
    description: '给公司加一条选考：本選考、インターン（含 1day 仕事体験）或 イベント（说明会、座谈会等不算选考的）。公司还没有时会自动新建。同一家公司同一种类已经有了的话，先确认是不是应该用 save_stage 往里加环节。',
    annotations: { destructiveHint: false },
    inputSchema: {
      type: 'object',
      required: ['company', 'kind'],
      properties: {
        company: { type: 'string', description: '公司的 id 或名字' },
        kind: { type: 'string', enum: kinds },
        course: { type: 'string', description: '職種・コース，或者活动的名字（可选）' },
        mypage: { type: 'string', description: 'MyPage 的网址（可选；不要写密码）' },
        notes: { type: 'string', description: '这条选考的备注（可选）' },
        stages: { type: 'array', description: '环节，按顺序。不写的话本選考 / インターン用默认流程，イベント为空', items: { anyOf: [{ type: 'string' }, { type: 'object', properties: stageProps, required: ['name'] }] } },
      },
    },
    async run({ company, ...rest }, { env, ns, origin }) {
      const jobs = await readJobs(env, ns)
      let c = findCompany(jobs.companies, company)
      if (!c) jobs.companies.push((c = { id: uid(), name: String(company).trim(), priority: '', fields: {}, hidden: [], events: [], auto: true }))
      const sel = newSelection(c.id, rest)
      jobs.selections.push(sel)
      await writeJobs(env, ns, jobs.version + 1, jobs.selections, jobs.companies)
      return { saved: true, company: { id: c.id, name: c.name }, selection: viewSelection(sel, briefStage, origin) }
    },
  },
  {
    name: 'save_stage',
    title: '记一个环节',
    description: '在一条选考里新增或修改一个环节：定了面试时间、ES 截止日、做完了、收到通过 / 不通过的通知等。给了 stage_id（或 name 和已有环节同名）就是修改，只改传进来的项目；否则新增。新增时默认加在最后，可以用 before 指定插在哪个环节前面。',
    annotations: { destructiveHint: false },
    inputSchema: {
      type: 'object',
      required: ['selection_id'],
      properties: {
        selection_id: { type: 'string', description: '选考的 id（从 overview 里拿）' },
        stage_id: { type: 'string', description: '要改的环节的 id；新增时不写' },
        before: { type: 'string', description: '新增时：插在这个环节（id 或名字）的前面' },
        ...stageProps,
      },
    },
    async run({ selection_id, stage_id, before, ...patch }, { env, ns, origin }) {
      const jobs = await readJobs(env, ns)
      const sel = jobs.selections.find((s) => s.id === selection_id) ?? fail(`没有 id 是「${selection_id}」的选考，先用 overview 查一下`)
      let st = stage_id ? (sel.stages.find((x) => x.id === stage_id) ?? fail(`这条选考里没有 id 是「${stage_id}」的环节`)) : sel.stages.find((x) => x.name === String(patch.name ?? '').trim())
      const added = !st
      if (st) patchStage(st, patch)
      else {
        st = newStage(patch)
        const at = before ? sel.stages.findIndex((x) => x.id === before || x.name === before) : -1
        sel.stages.splice(at < 0 ? sel.stages.length : at, 0, st)
      }
      sel.updatedAt = new Date().toISOString()
      await writeJobs(env, ns, jobs.version + 1, jobs.selections, jobs.companies)
      return { saved: true, added, stage: fullStage(st), selection: viewSelection(sel, briefStage, origin) }
    },
  },
  {
    name: 'add_company_memo',
    title: '给公司记一条备忘',
    description: `在公司页的「备忘」里记一条（会标成 AI 写的）。公司的说明、待遇细节、技术、印象等文字信息都记在这里，一条讲一件事、短一点。phase 是记到哪一关：${memoPhases.map((p) => `${p.key}=${p.title}（${p.hint}）`).join('、')}。表格（fields）只放关键的几项，记完备忘后把能确定的数字用 update_company 填进去。`,
    annotations: { destructiveHint: false },
    inputSchema: {
      type: 'object',
      required: ['company', 'text'],
      properties: {
        company: { type: 'string', description: '公司的 id 或名字' },
        phase: { type: 'string', enum: memoPhases.map((p) => p.key), description: '记到哪一关，默认 explore' },
        text: { type: 'string', description: '备忘正文，可以用 Markdown；末尾可以写一句出处，例：（12/9 説明会）' },
      },
    },
    async run({ company, phase = 'explore', text }, { env, ns }) {
      text = String(text ?? '').trim()
      if (!text) fail('备忘是空的')
      if (!memoPhases.some((p) => p.key === phase)) fail(`phase 只能是 ${memoPhases.map((p) => p.key).join(' / ')}`)
      const jobs = await readJobs(env, ns)
      const c = findCompany(jobs.companies, company) ?? fail(`没找到「${company}」，新公司先用 add_company`)
      const memo = { id: uid(), phase, by: 'ai', date: today(), text }
      c.memos = [...(c.memos ?? []), memo]
      await writeJobs(env, ns, jobs.version + 1, jobs.selections, jobs.companies)
      return { saved: true, company: { id: c.id, name: c.name }, memo }
    },
  },
  {
    name: 'add_memo',
    title: '加一条备忘',
    description: '新增一条备忘（ES 的回答、常用自我介绍、想记下来的信息等）。正文可以用 Markdown。',
    annotations: { destructiveHint: false },
    inputSchema: { type: 'object', required: ['title', 'body'], properties: { title: { type: 'string' }, body: { type: 'string' } } },
    async run({ title, body }, { env, ns, origin }) {
      title = String(title ?? '').trim()
      body = String(body ?? '')
      if (!title && !body.trim()) fail('标题和正文至少写一个')
      const data = await readMemos(env, ns)
      const now = new Date().toISOString()
      const memo = { title, body, id: uid(), createdAt: now, updatedAt: now }
      data.memos.push(memo)
      await writeMemos(env, ns, data.version + 1, data.memos)
      return { saved: true, memo: { id: memo.id, title, url: `${origin}/#/m/${memo.id}` } }
    },
  },
]

// 录入规则：连上时作为说明发给 AI，同时附在 overview 的描述里（工具描述 AI 一定看得到）
const RULES = `用户会贴邮件、募集要項、截图，或者随口说一句话，请直接用这里的工具记进去，不用用户另外说明怎么记。
按内容决定怎么记：
- 新公司：add_company，stages 写这家公司实际的选考流程（原文里有的话）。
- 说明会、座谈会、面谈的邀请：add_selection，kind 用「イベント」。
- インターン、1day 仕事体験：add_selection，kind 用「インターン」。
- 面试或活动的日程定了：save_stage，status=booked，写上 date、time、place。
- ES、Webテスト 等的截止日：save_stage，status=todo，dateKind=deadline，date 写截止日，即使有具体钟点也不要标成已预约。
- 已确定举办日期、无需再预约的活动：dateKind=event，date 写举办日。
- 通过的通知：把通过的环节记成 status=done、passed=true；原文里有下一步的日期就一起记上。
- 不合格（お祈り）：把那个环节记成 status=fail。
- 用户说做完了、交了：把那个环节记成 status=done。
- 说明会内容、企業研究等公司信息：先 add_company_memo 记成备忘，再用 update_company 把关键项目填进表格（见下面「更新已有公司」）。
更新已有公司：
- 先调用 get_company 读出现有的 fields、memos 和 note，原有内容一条都不要删。
- 公司页 = 一张关键项目小表 + 备忘。表格只放：course 应聘职种、startingPay 初任給、annualPay 年収、overtime 平均残業、holidays 年間休日、housing 住宅手当・寮、foreignNewGrad 留学生採用、location 勤務地、transfer 转勤、remote 远程；页头显示 industry、employees、founded。
- 其他信息（賞与、昇給、外国籍社員、日本語、开发体制、技术栈、研修、印象…）写进备忘（add_company_memo），一条讲一件事、几行就好，按阶段选 phase。不要再往 note 里加内容。
- fields：只填空着的项目；已有的项目只有拿到更准确的数字才改，并在括号里注明来源，例：「0〜2（説明会）」。和原内容矛盾时两种说法都写进备忘。
- 备忘要短：一行一条。不要转录 slide 或募集要項，不要贴出处链接。选考流程记在选考的环节里，不写进备忘。初任給含固定残業时，把明细写在字段里，例：「26.5（基本 22.0＋固定残業 26h 分 4.5）」。
- 知道设立年份就填 founded（只写年份，例：1994）。
- course 写用户投递的職種・コース；还没投的话写和 IT 相关的職種。
- startingPay、annualPay 只看修士；不含残業代还是含固定残業要写清楚。升职加薪写进 raise（例：昇給 年1回）。
- 外国籍分两项，只写「あり」或「なし」：foreignNewGrad＝有没有招过留学生（外国籍）新卒，foreign＝现在有没有外国籍社员（中途也算）。人数等细节写进备忘。
- japanese 只写 不問／日常会話／ビジネス／N2／N1 之一；说法模糊的留空，原话写进备忘。
- annualPay 只写**新卒的年収**（例：1年目 450、2年目 520）。公司的「平均年収」不要写；没有新卒年収时留空（月收看初任給）。
- 「我的看法」（whyCompany 志望动机、likes 喜欢的点、concerns 在意的点、questions 逆質問）和 appeal（我看中的点）是用户自己写的，**绝对不要写入或修改**。
- 不知道的项目留空，不要写「不明」「不详」：页面会把空项显示成「待确认」，用户靠它知道还要问什么。
规则：
- 写入之前先调用 overview，确认公司和选考是不是已经有了，不要记重复。
- 日期、时间按日本时间、24 小时制；原文没写年份时，按离今天最近的将来算（overview 会返回今天的日期）。
- 公司名、环节名、職種保留日语原文；初任給记修士的金额。
- 只记原文里确实写了的，不知道的留空，不要猜。
- 持ち物、服装、注意事项记到 prep；会议链接或会场记到 place。
- 密码不要写进任何项目。
- 拿不准的（对不上是哪家公司、哪条选考，或者日期有歧义）先问用户，再写。
- 记完用中文简短告诉用户：记了什么（公司、环节、日期时间），以及接下来要做的事和截止日。`

const INSTRUCTIONS = `这是用户自己的就活（日本求职）记录。结构：公司 → 选考（本選考 / インターン / イベント）→ 环节（ES、面接…）。
${RULES}`

// ---------- MCP（Streamable HTTP，无状态，只用 JSON 应答） ----------

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const listed = tools.map(({ run, ...t }) => t)

async function handle(msg, ctx) {
  const { id, method, params } = msg ?? {}
  const ok = (result) => ({ jsonrpc: '2.0', id, result })
  const err = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })
  if (typeof method !== 'string') return err(-32600, 'invalid request')
  if (id === undefined) return null // 通知，不用回

  if (method === 'initialize') {
    return ok({
      protocolVersion: VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[1],
      capabilities: { tools: {} },
      serverInfo: { name: 'jobhunt', title: '就活记录', version: '1.0.0' },
      instructions: INSTRUCTIONS,
    })
  }
  if (method === 'ping') return ok({})
  if (method === 'tools/list') return ok({ tools: listed })
  if (method === 'tools/call') {
    const tool = tools.find((t) => t.name === params?.name)
    if (!tool) return err(-32602, `unknown tool: ${params?.name}`)
    try {
      const out = await tool.run(params.arguments ?? {}, ctx)
      return ok({ content: [{ type: 'text', text: JSON.stringify(out) }] })
    } catch (e) {
      if (!(e instanceof ToolError)) console.error(e)
      return ok({ content: [{ type: 'text', text: e instanceof ToolError ? e.message : `出错了：${e.message}` }], isError: true })
    }
  }
  return err(-32601, `method not found: ${method}`)
}

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

export async function mcp(request, env, ns) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const body = await request.json().catch(() => undefined)
  if (body === undefined) return reply({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, 400)

  const ctx = { env, ns, origin: new URL(request.url).origin }
  if (Array.isArray(body)) {
    const out = []
    for (const msg of body) out.push(await handle(msg, ctx)) // 按顺序做，免得同时写 KV 互相盖掉
    const answers = out.filter(Boolean)
    return answers.length ? reply(answers) : new Response(null, { status: 202 })
  }
  const answer = await handle(body, ctx)
  return answer ? reply(answer) : new Response(null, { status: 202 })
}
