# IPTV 直播网页

在线 IPTV 电视直播播放器，支持点击即播。

## 功能

- 支持 HLS（m3u8）和 DASH（mpd）两种主流直播协议，自动切换
- 内置 5 个公开直播源（IPTV-org、frankwuzp 等）
- 自定义 m3u/m3u8 URL 加载
- 单条流快速测试
- 实时搜索频道
- 智能分类排序（央视/卫视优先）
- 频道 logo 显示
- 响应式设计

## 使用

直接用浏览器打开 `index.html` 即可。

## 技术栈

- HTML + CSS + JavaScript
- [HLS.js](https://github.com/video-dev/hls.js/) (CDN)
- [dash.js](https://github.com/Dash-Industry-Forum/dash.js) (CDN)

## 内置源

| 源 | 说明 |
|---|---|
| IPTV-org 中国频道 | 147 个频道 |
| frankwuzp 国内通用 | 101 个频道（CCTV/卫视/CHC/凤凰） |
| frankwuzp 广东移动源 | 移动信号源 |
| Mux 测试流 | 公开测试流，验证播放器 |
| Unified Streaming 演示 | HLS 演示源 |

## 注意

第三方公开源随时可能失效，建议自备源。

## 部署到 Cloudflare Pages

- Framework preset: None
- Build command: (留空)
- Build output directory: `/`
