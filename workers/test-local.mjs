/**
 * 本地自测脚本（Node 18+ 直接运行）：验证 Worker 逻辑是否可用
 * 用法：node workers/test-local.mjs
 */
import { handleRequest } from './index.mjs'

const cases = [
  ['/banner?type=0', 'GET'],
  ['/homepage/block/page', 'GET'],
  ['/personalized?limit=2', 'GET'],
  ['/top/playlist?limit=2&offset=0&cat=华语', 'GET'],
  ['/top/song?type=7', 'GET'],
  ['/personalized/newsong?limit=2', 'GET'],
  ['/personalized/mv?limit=2', 'GET'],
  ['/search/hot/detail', 'GET'],
  ['/cloudsearch?keywords=葡萄成熟时&limit=2', 'GET'],
  ['/user/detail', 'POST', 'uid=1'],
]

for (const [path, method, body] of cases) {
  const init = { method, headers: {} }
  if (body) {
    init.body = body
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded'
  }
  const req = new Request('http://localhost' + path, init)
  try {
    const res = await handleRequest(req)
    const text = await res.text()
    const preview = text.slice(0, 160).replace(/\s+/g, ' ')
    console.log(`[${res.status}] ${method} ${path} -> ${preview}`)
  } catch (e) {
    console.log(`[ERR] ${method} ${path} -> ${e && e.message ? e.message : e}`)
  }
}
