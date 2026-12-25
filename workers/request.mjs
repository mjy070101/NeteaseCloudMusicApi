/**
 * Cloudflare Workers 版请求层
 * 替代 util/request.js：去掉 axios / http(s).Agent / tunnel 等 Node 专有依赖，改用 fetch
 * 保持与原有模块相同的调用签名：request(method, url, data, options)
 */
import crypto from 'node:crypto'
import * as encrypt from '../util/crypto.js'
import { anonymousToken } from './config.mjs'

// 常用 User-Agent，保持与原项目一致的行为（随机挑选，避免被识别为固定客户端）
const UA_LIST = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 10; YAL-AL00 Build/HUAWEIYAL-AL00; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/78.0.3904.62 Mobile Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.2 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/86.0.4240.30 Safari/537.36',
]

function chooseUserAgent(ua) {
  if (ua === 'mobile' || ua === 'pc' || ua === false || ua === undefined) {
    return UA_LIST[Math.floor(Math.random() * UA_LIST.length)]
  }
  return ua
}

// 随机 hex 字符串，替代 crypto.randomBytes(16).toString('hex')
function randomHex() {
  return crypto.randomBytes(16).toString('hex')
}

// 拼接 Cookie 头
function joinCookie(obj) {
  return Object.keys(obj)
    .filter((key) => obj[key] !== undefined && obj[key] !== null && obj[key] !== '')
    .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(obj[key]))
    .join('; ')
}

// 读取响应里的 Set-Cookie
function getSetCookie(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie()
  const raw = headers.get('set-cookie')
  return raw ? raw.split(/,(?=\s*[^;=]+=)/) : []
}

export async function request(method, url, data = {}, options = {}) {
  const answer = { status: 500, body: {}, cookie: [] }
  method = (method || 'GET').toUpperCase()

  const headers = { 'User-Agent': chooseUserAgent(options.ua) }
  if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded'
  if (url.includes('music.163.com')) headers['Referer'] = 'https://music.163.com'

  const ip = options.realIP || options.ip || ''
  if (ip) {
    headers['X-Real-IP'] = ip
    headers['X-Forwarded-For'] = ip
  }

  // Cookie 处理：与 util/request.js 保持一致
  let cookie = options.cookie
  if (cookie && typeof cookie === 'object') {
    cookie = {
      ...cookie,
      __remember_me: true,
      NMTID: randomHex(),
      _ntes_nuid: randomHex(),
    }
    // 游客：没有 MUSIC_U 时补匿名 token
    if (!cookie.MUSIC_U && !cookie.MUSIC_A) cookie.MUSIC_A = anonymousToken
    headers['Cookie'] = joinCookie(cookie)
  } else if (cookie) {
    headers['Cookie'] = cookie
  } else {
    headers['Cookie'] = '__remember_me=true; NMTID=xxx'
  }

  let body = ''
  const isEapi = options.crypto === 'eapi'

  if (options.crypto === 'weapi') {
    const csrfToken = (headers['Cookie'] || '').match(/_csrf=([^(;|$)]+)/)
    data.csrf_token = csrfToken ? csrfToken[1] : ''
    data = encrypt.weapi(data)
    url = url.replace(/\w*api/, 'weapi')
    body = new URLSearchParams(data).toString()
  } else if (options.crypto === 'eapi') {
    const ck = (cookie && typeof cookie === 'object') ? cookie : {}
    const header = {
      osver: ck.osver,
      deviceId: ck.deviceId,
      appver: ck.appver || '8.9.70',
      versioncode: ck.versioncode || '140',
      mobilename: ck.mobilename,
      buildver: ck.buildver || Date.now().toString().substr(0, 10),
      resolution: ck.resolution || '1920x1080',
      __csrf: ck.__csrf || '',
      os: ck.os || 'android',
      channel: ck.channel,
      requestId: `${Date.now()}_${Math.floor(Math.random() * 1000)
        .toString()
        .padStart(4, '0')}`,
    }
    if (ck.MUSIC_U) header['MUSIC_U'] = ck.MUSIC_U
    if (ck.MUSIC_A) header['MUSIC_A'] = ck.MUSIC_A
    headers['Cookie'] = joinCookie(header)
    data.header = header
    data = encrypt.eapi(options.url, data)
    url = url.replace(/\w*api/, 'eapi')
    body = new URLSearchParams(data).toString()
  } else if (method === 'POST') {
    body = new URLSearchParams(data).toString()
  }

  let res
  try {
    res = await fetch(url, {
      method,
      headers,
      body: method === 'POST' ? body : undefined,
      redirect: 'follow',
    })
  } catch (err) {
    answer.status = 502
    answer.body = { code: 502, msg: String(err) }
    throw answer
  }

  answer.cookie = getSetCookie(res.headers).map((x) =>
    x.replace(/\s*Domain=[^(;|$)]+;*/, ''),
  )

  const buffer = Buffer.from(await res.arrayBuffer())
  const text = buffer.toString('utf8')

  try {
    // eapi 响应通常是加密的；未登录等情况下服务端会直接返回明文 JSON
    answer.body = isEapi ? JSON.parse(encrypt.decrypt(buffer).toString()) : JSON.parse(text)
    answer.status = answer.body.code || res.status
    if ([201, 302, 400, 502, 800, 801, 802, 803].indexOf(answer.body.code) > -1) {
      // 特殊状态码统一按 200 处理
      answer.status = 200
    }
  } catch (e) {
    // 解密失败时回退为直接解析明文，仍失败则原样返回文本
    try {
      answer.body = JSON.parse(text)
    } catch (err) {
      answer.body = text
    }
    answer.status = res.status
  }

  answer.status = 100 < answer.status && answer.status < 600 ? answer.status : 400
  if (answer.status === 200) return answer
  throw answer
}
