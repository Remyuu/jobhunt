// 生成登录密码的哈希（存进 Worker secret LOGIN_PASSWORD_HASH），顺便给一个 SESSION_SECRET
// 用法：node scripts/hash-password.mjs   然后输入密码（不会显示出来）
// 格式和 worker/auth.js 一致：pbkdf2-sha256$<次数>$<salt>$<hash>
// 次数是 100000：Cloudflare Workers 里 PBKDF2 最多只能算这么多次
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import readline from 'node:readline'

const ITERATIONS = 100000

function askHidden(question) {
  // 不是终端（比如用管道传进来）就直接读第一行
  if (!process.stdin.isTTY) {
    return new Promise((resolve) => {
      let data = ''
      process.stdin.on('data', (c) => (data += c))
      process.stdin.on('end', () => resolve(data.split(/\r?\n/)[0]))
    })
  }
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    let asking = true
    rl._writeToOutput = (s) => {
      if (asking) process.stdout.write(s)
    }
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
    asking = false
  })
}

const password = await askHidden('新密码：')
if (process.stdin.isTTY) {
  const again = await askHidden('再输一次：')
  if (again !== password) {
    console.error('两次输入的不一样，没有生成。')
    process.exit(1)
  }
}
if (password.length < 8) {
  console.error('密码至少 8 位。')
  process.exit(1)
}

const salt = randomBytes(16)
const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256')
console.log(`
LOGIN_PASSWORD_HASH（运行 npx wrangler secret put LOGIN_PASSWORD_HASH，粘贴下面这一行）：
pbkdf2-sha256$${ITERATIONS}$${salt.toString('base64url')}$${hash.toString('base64url')}

SESSION_SECRET（运行 npx wrangler secret put SESSION_SECRET，粘贴下面这一行）：
${randomBytes(32).toString('base64url')}
`)
