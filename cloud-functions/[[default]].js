// EdgeOne Makers Node.js 函数入口
// 构建器通过源码中的 `export default app` 识别 Express 应用，
// 整个应用作为单一 Cloud Function 运行；`[[default]]` 捕获所有请求路径。
// 无需 app.listen()，平台自动接管 HTTP 分发。
// 通过静态 moduleDefs 传入全部接口，避免函数运行时扫描 /var/user/module 目录。

import server from '../server'
import moduleDefs from './module-defs'

const app = server.consturctServer(moduleDefs)

export default app
