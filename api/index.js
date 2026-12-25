const { consturctServer } = require('../server')

// Vercel 的每个实例会复用同一个进程,这里缓存 Express 实例,避免每次请求都重新注册路由
let appPromise = null

module.exports = async (req, res) => {
  if (!appPromise) {
    appPromise = consturctServer()
  }
  const app = await appPromise
  app(req, res)
}
