/**
 * Cloudflare Workers 入口
 * 把 NeteaseCloudMusicApi 的接口模块直接挂到 fetch 路由上，替代 express
 * 用法：GET/POST /personalized?limit=10
 */
import homepageBlockPage from '../module/homepage_block_page.js'
import personalized from '../module/personalized.js'
import topPlaylist from '../module/top_playlist.js'
import playlistDetail from '../module/playlist_detail.js'
import playlistTrackAll from '../module/playlist_track_all.js'
import topSong from '../module/top_song.js'
import personalizedNewsong from '../module/personalized_newsong.js'
import personalizedMv from '../module/personalized_mv.js'
import searchHotDetail from '../module/search_hot_detail.js'
import cloudsearch from '../module/cloudsearch.js'
import userDetail from '../module/user_detail.js'
import userPlaylist from '../module/user_playlist.js'
import songUrl from '../module/song_url.js'
import banner from '../module/banner.js'
import { request } from './request.mjs'

// 路由表：路径 -> 接口模块
const routes = new Map([
  ['/homepage/block/page', homepageBlockPage],
  ['/banner', banner],
  ['/personalized', personalized],
  ['/personalized/newsong', personalizedNewsong],
  ['/personalized/mv', personalizedMv],
  ['/top/playlist', topPlaylist],
  ['/top/song', topSong],
  ['/playlist/detail', playlistDetail],
  ['/playlist/track/all', playlistTrackAll],
  ['/search/hot/detail', searchHotDetail],
  ['/cloudsearch', cloudsearch],
  ['/user/detail', userDetail],
  ['/user/playlist', userPlaylist],
  ['/song/url', songUrl],
])

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
  'Access-Control-Max-Age': '86400',
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

// 把 Cookie 头解析成对象，供接口模块使用
function parseCookie(header) {
  const cookie = {}
  if (!header) return cookie
  header.split(';').forEach((item) => {
    const index = item.indexOf('=')
    if (index < 0) return
    const key = item.slice(0, index).trim()
    const value = item.slice(index + 1).trim()
    if (key) {
      try {
        cookie[decodeURIComponent(key)] = decodeURIComponent(value)
      } catch (e) {
        cookie[key] = value
      }
    }
  })
  return cookie
}

export async function handleRequest(requestIn) {
  const url = new URL(requestIn.url)
  const method = requestIn.method.toUpperCase()

  // 预检请求
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  const handler = routes.get(url.pathname.replace(/\/$/, ''))
  if (!handler) {
    return json(
      {
        code: 404,
        msg: '接口不存在',
        available: Array.from(routes.keys()),
      },
      404,
    )
  }

  // 合并查询参数与 POST 表单
  const query = Object.fromEntries(url.searchParams)
  if (method === 'POST') {
    const contentType = requestIn.headers.get('content-type') || ''
    try {
      if (contentType.includes('application/json')) {
        Object.assign(query, await requestIn.json())
      } else {
        const text = await requestIn.text()
        new URLSearchParams(text).forEach((value, key) => {
          query[key] = value
        })
      }
    } catch (e) {
      // 请求体不是合法格式时忽略，继续用查询参数
    }
  }

  query.cookie = parseCookie(requestIn.headers.get('cookie'))
  query.realIP =
    requestIn.headers.get('x-real-ip') ||
    requestIn.headers.get('cf-connecting-ip') ||
    ''

  try {
    const answer = await handler(query, request)
    return json(answer.body, answer.status === 200 ? 200 : answer.status || 200)
  } catch (err) {
    // 接口模块 reject 出来的是 { status, body } 结构
    if (err && typeof err === 'object' && 'body' in err) {
      return json(err.body, err.status && err.status >= 400 ? err.status : 200)
    }
    return json({ code: 500, msg: String(err) }, 500)
  }
}

export default {
  fetch(requestIn) {
    return handleRequest(requestIn)
  },
}
