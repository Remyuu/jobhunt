// 后台里的固定选项：种类、选考环节、志望度、企業分析的项目
// 想加减选项直接改这里

// インターン 包括 1day 的仕事体験；イベント = 说明会、座谈会、联系 agent 等不算选考的事
export const kinds = ['本選考', 'インターン', 'イベント']

// 环节的状态；ended 表示这条选考到此结束
// 没有「通过」：做完就是完成；在哪一步被刷掉就在那一步记 out；自己不去是辞退，没赶上是错过
export const stageStatuses = [
  { key: 'todo', label: '未开始' },
  { key: 'booked', label: '已预约' },
  { key: 'done', label: '完成' },
  { key: 'fail', label: 'out', ended: true },
  { key: 'decline', label: '辞退', ended: true },
  { key: 'missed', label: '错过', ended: true }, // 过了期限、忘了报名、没赶上
]
// 带日期的环节是什么：已预约 = 那天参加；未开始 + 提交类（ES、テスト…）= 截止日；未开始 + 活动类 = 还没预约
const DEADLINE_LIKE = /ES|エントリー|応募|申込|提出|締切|テスト|SPI|検査|玉手箱|TG-WEB|GAB|登録|返信|連絡|回答|返答|可否|截止|提交|笔试|网测|报名|书类|材料|作业|课题|課題|履歴書|書類|筆記/i
// 活动类（要等日程或自己去约的）；不是这类的就是要自己动手的事
const EVENT_LIKE = /説明会|说明会|セミナー|イベント|インターン|面接|面談|面试|面谈|参加|座談会|座谈会|GD|内々定|フェア|ブース|懇親会/
export const isEventLike = (st) => EVENT_LIKE.test(st.name) && !DEADLINE_LIKE.test(st.name)
// 出结果的日子（結果通知など）：只是提醒，不用自己做什么
const RESULT_LIKE = /結果|结果|通知|合否|発表/
// 日子已经定好、到时候去就行的（インターン参加、選考会 参加…），不用再约
const FIXED_EVENT = /参加(?!前)|当日/
const guessMeaning = (st) =>
  RESULT_LIKE.test(st.name)
    ? 'result'
    : FIXED_EVENT.test(st.name) && !DEADLINE_LIKE.test(st.name)
      ? 'event'
      : DEADLINE_LIKE.test(st.name) || /AI\s*面接|録画|動画/.test(st.name)
        ? 'deadline'
        : 'unbooked'
// 按名字猜不准的时候，环节上可以手动标 dateKind：'deadline' 截止 / 'event' 举办（那天去参加）
// 标了截止的活动类（说明会…）= 预约截止；已预约的一律是参加的日子
export const dateMeaning = (st) => {
  if (st.status === 'booked' || st.dateKind === 'event') return 'event'
  const guess = guessMeaning(st)
  if (st.dateKind !== 'deadline') return guess
  return guess === 'unbooked' && isEventLike(st) ? 'unbooked' : 'deadline'
}
export const dateLabel = { deadline: '截止日期', unbooked: '预约截止日', event: '举办日期', result: '出结果的日子' }

// 做完以后要不要等结果：有合否的（面接、テスト、ES…）要等；说明会之类做完就完了
const HAS_RESULT = /ES|エントリーシート|応募|面接|面談|面试|面谈|笔试|GD|グループ|テスト|SPI|検査|玉手箱|TG-WEB|GAB|審査|選考|課題/i
const NO_RESULT = /返信|連絡|登録|予約|説明会|セミナー|フェア|イベント|ブース|座談会|動画|提出/
export const hasResult = (st) => !NO_RESULT.test(st.name) && HAS_RESULT.test(st.name)

export const statusLabel = (key) => stageStatuses.find((s) => s.key === key)?.label ?? '未开始'

export const stagePresets = [
  '说明会',
  'ES',
  '適性検査',
  'Webテスト',
  'SPI',
  '玉手箱',
  'コーディングテスト',
  'GD',
  'リクルーター面談',
  '一次面接',
  '二次面接',
  '三次面接',
  '最终面接',
  '内々定',
  '申込',
  '参加',
]

// 新增选考时默认带上的流程（之后在编辑页里删、改名、拖动换顺序都行）
export const defaultFlow = {
  本選考: ['ES', '適性検査', '一次面接', '二次面接', '三次面接', '内々定'],
  インターン: ['ES', '適性検査', '面接', 'インターン参加'],
}

export const templates = [
  { name: '本選考·标准', stages: ['ES', '適性検査', '一次面接', '二次面接', '三次面接', '内々定'] },
  { name: '本選考·Webテスト', stages: ['ES', 'Webテスト', '一次面接', '二次面接', '最终面接', '内々定'] },
  { name: '只有面接', stages: ['一次面接', '最终面接', '内々定'] },
  { name: 'インターン', stages: ['ES', '適性検査', '面接', 'インターン参加'] },
  { name: '1day 仕事体験', stages: ['申込', '参加'] },
  { name: 'イベント', stages: ['予約', '参加'] },
]

export const priorities = ['第一志望', '高', '中', '低']

// 企業分析：分块 → 项目（精简过：只留真的会看的）
// long 用多行输入，url 显示成链接，unit 是单位，options 是点选（也能自己写别的）
// 以前有、现在去掉的项目，填过的内容不删，在「以前填的」里还能看到
export const companySections = [
  // 公司页最上面的小表：只放一眼要看的这几项，其余写在备忘里
  {
    key: 'core',
    title: '关键项目',
    fields: [
      { key: 'course', label: '应聘职种', example: '投递的職種，没投写 IT 相关的' },
      { key: 'startingPay', label: '初任給 修士', unit: '万円', example: '25.8；含固定残業写明细' },
      { key: 'annualPay', label: '年収 新卒', example: '1年目 450、2年目 520' },
      { key: 'overtime', label: '平均残業', unit: 'h/月', example: '20' },
      { key: 'holidays', label: '年間休日', unit: '日', example: '125' },
      { key: 'housing', label: '住宅手当・寮' },
      { key: 'foreignNewGrad', label: '留学生採用', options: ['あり', 'なし'] },
      { key: 'location', label: '勤務地' },
      { key: 'transfer', label: '转勤', options: ['なし', '少ない', 'あり'] },
      { key: 'remote', label: '远程', options: ['可', '一部', '不可'] },
    ],
  },
  {
    key: 'basic',
    title: '基本信息',
    fields: [
      { key: 'industry', label: '行业', options: ['メーカー', 'IT・SIer', 'IT・自社サービス', 'ユーザー系IT', 'コンサル', '金融', '商社', 'インフラ', '物流', '人材', 'その他'] },
      { key: 'employees', label: '员工数' },
      { key: 'founded', label: '设立', unit: '年', example: '1994' },
      { key: 'url', label: '公司 HP', url: true },
      { key: 'recruitUrl', label: '採用 HP', url: true },
      // 写 ES 时记下来的「我看中这家的点」：公司页上有单独的小卡片，可以直接改
      { key: 'appeal', label: '我看中的点', long: true },
    ],
  },
  // 以前的细项：不删，折叠；新的信息多半写在备忘里
  {
    key: 'more',
    title: '其他项目',
    fields: [
      { key: 'raise', label: '昇給・昇格', example: '年1回（4月）' },
      { key: 'bonus', label: '賞与' },
      { key: 'foreign', label: '外国籍社員', options: ['あり', 'なし'] },
      { key: 'japanese', label: '日本語', options: ['不問', '日常会話', 'ビジネス', 'N2', 'N1'] },
      { key: 'devStyle', label: '开发体制', options: ['自社開発', '受託', 'SIer', '社内SE', 'SES'] },
      { key: 'techStack', label: '技术栈' },
    ],
  },
  {
    key: 'me',
    title: '我的看法',
    fields: [
      { key: 'whyCompany', label: '志望动机', long: true },
      { key: 'likes', label: '喜欢的点', long: true },
      { key: 'concerns', label: '在意的点', long: true },
      { key: 'questions', label: '逆質問', long: true },
    ],
  },
]

// 以前的项目名（现在去掉了）：只用来显示「以前填的」内容
export const legacyLabels = {
  business: '事业内容', revenue: '业绩', competitors: '竞争对手', basePay: '基本給', avgAnnualPay: '平均年収（会社全体）', tenure: '平均勤続年数/离职率',
  benefits: '福利厚生', visa: '就労ビザ支援', english: '英語・母語を使う機会', homeLeave: '一時帰国・長期休暇',
  intlNotes: '其他（留学生）', products: '主力产品/服务', strengths: '强项', future: '今后方向', news: '最近新闻',
  philosophy: '理念/愿景', culture: '社风', persona: '求める人物像', training: '研修·成长制度',
  whyIndustry: '为什么是这个业界', connection: '和自己经历的接点', wantToDo: '入社后想做的事', notes: '备注',
}

// 以前记过、现在不想看到的项目：数据留着，页面上不显示（平均年収会骗人，只看新卒的年収）
export const hiddenLegacy = ['avgAnnualPay']

export const companyFields = companySections.flatMap((s) => s.fields)

// 显示用：只填了数字的（「25.8」「500〜600」）后面补上单位；自己写了单位或说明的原样显示
export const fieldText = (f, value) => (f.unit && /^[\d.,〜~\-\s]+$/.test(value) ? `${value} ${f.unit}` : value)

// 选考详情顶部公司卡上显示的几项（填了的才显示）
export const summaryFields = ['industry', 'startingPay', 'location']

// 公司备忘按选考阶段分三组
export const memoPhases = [
  { key: 'explore', title: '说明会・了解', hint: '能不能进、过得好不好' },
  { key: 'screen', title: 'ES・面试', hint: '做什么、为什么是这家' },
  { key: 'final', title: '内定前', hint: '能不能长期待' },
]

export const eventTypes = ['说明会', 'OB/OG', '座谈会', '面谈', '其他']

// 面试复盘：写在环节「记录」里的几个小标题（Markdown 的 ## 标题），「面试经验」页按这些汇总
// 不加新字段，记录还是原来那段文字，KV 格式不变
export const reviewSections = [
  { key: 'asked', title: '被问了什么' },
  { key: 'good', title: '答得好的' },
  { key: 'improve', title: '要改进的' },
]
