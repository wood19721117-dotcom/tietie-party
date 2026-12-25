# 贴贴猜词

一个在微信里点开链接就能玩的实时好友猜词 H5：**你看得见所有人的词，唯独看不见自己的。**
问朋友几个“是或不是”，把不可能的答案在词板上按灭，再猜出自己的词。

2–8 人、异地同时在线、不用下载、不用注册。后端只依赖 Node.js，无任何第三方 npm 依赖。

<table>
  <tr>
    <td align="center"><img src="screenshots/home-mobile-viewport.png" width="220" alt="贴贴猜词手机首页"><br><sub>首页 · 点开即玩</sub></td>
    <td align="center"><img src="screenshots/game-mobile-5p.png" width="220" alt="五人牌桌与排除词板"><br><sub>5 人牌桌 · 自己的位置没有词</sub></td>
    <td align="center"><img src="screenshots/guess-sheet-mobile.png" width="220" alt="从亮着的词里猜一个"><br><sub>从还亮着的词里猜一个</sub></td>
    <td align="center"><img src="screenshots/game-desktop-5p.png" width="330" alt="桌面端牌桌"><br><sub>桌面端 · 同一套牌桌</sub></td>
  </tr>
</table>

更多截图见 [screenshots/](screenshots/)。

---

## 已经实现了什么

- **链接开桌**：4 位房间码 + 邀请链接；好友打开链接、填个昵称就能入座，最多 8 人。
- **私密发牌**：24 个候选词里每人随机拿一个不重复的词；**自己的词在回合结束前不会出现在自己的界面和接口响应里**。
- **牌桌**：上半区是所有人的头像、名字和头顶的词；自己的位置只有头像和名字，并标有“你”。
- **排除词板**：底部 24 张词牌。点一下按灭（变灰、划掉、亮灯熄灭），再点一下重新点亮；每个人的排除记录互相独立。
- **猜词**：点“我猜到了”，只能从还亮着的词里选；猜错会提示并自动按灭那张牌，本轮继续；**第一个猜中的人结束本轮**。
- **结算**：公布赢家和答案，自己的词这时才出现；房主可以“下一轮”或“换词库”回大厅。
- **词库**：动物王国、厨房大乱斗、职业百宝箱、奇妙去处、校园时光、大杂烩，共 6 套 × 24 词。
- **真人同步**：基于 SSE 的实时状态广播；连接失败时自动降级为轮询并提示“正在重新连线”。
- **刷新不丢座**：昵称、头像、身份和已按灭的词板都会保留。
- **候场**：牌局进行中点链接进来的人先候场，下一轮自动加入；结算时能看到“下一轮轮到你猜”。
- **掉线与离桌**：房主离开/掉线会自动把房主交给下一位在线玩家；最后一人离开后房间收起来；无人在线超过 30 分钟的房间会自动清理。
- **头像**：内置 8 个原创毛毡风 SVG 头像；也可以从微信相册/手机相册选图，浏览器端裁剪压缩成 160×160 JPEG 后同步给全桌。配置好公众号网页授权后，可一键使用**微信头像和昵称**。
- **移动端优先**：适配 320px 起的手机屏、平板和桌面；5–8 人局在手机和 1366×768 笔记本上也能一屏看到牌桌和整块词板。
- **无外部资源**：没有 CDN、统计脚本或外部字体；设定 `img-src 'self' data: blob:` 的 CSP。

### 页面截图

| 大厅（5 人，手机） | 结算（本人） | 8 人牌桌 | 8 人牌桌（桌面 1366×768） |
| --- | --- | --- | --- |
| ![大厅](screenshots/lobby-mobile.png) | ![结算](screenshots/result-mobile.png) | ![8 人手机](screenshots/game-mobile-8p.png) | ![8 人桌面](screenshots/game-desktop-8p.png) |

---

## 立即运行

要求：**Node.js 22 或更高版本**。不需要 `npm install`。

```powershell
cd tietie-party
node server.js
# 打开 http://localhost:8787
```

或者：

```powershell
npm start
```

同一个 Wi-Fi 下的朋友可以打开 `http://<这台电脑的局域网 IP>:8787`（Windows 上用 `ipconfig` 查 IPv4，
例如 `http://192.168.0.106:8787`；首次可能需要允许 Node.js 通过防火墙）。

> “异地朋友同时在线玩”需要一个他们能访问到的公网地址。`localhost` 和局域网 IP 只能在本地/同一 Wi-Fi 用，
> 公网部署见下面一节。

### “固定链接”是怎么工作的

这是纯网页版，不是小程序：网站本身只有一个固定地址，例如 `https://tietie.example.com/`。

- 首页固定：谁打开首页，都能创建新房间或输入房间码加入。
- 同一局的朋友打开同一个邀请链接，例如 `https://tietie.example.com/?room=K7MP`；`room` 是 4 位房间码。
- 只打开首页的人不会自动挤进某一桌；房间码是临时的，每桌一个，避免陌生人误入，也不会被 8 个位子占满。

### 一局怎么玩

1. 房主点“开一桌”，设置昵称和头像；把房间码或邀请链接发给朋友。
2. 朋友点开链接入座。2 人即可开局，房主可选词库并点“开始游戏”。
3. 每个人都能看到**别人**头顶的词，但看不到自己的；先和朋友用语音/视频/当面聊天问“是或不是”的问题。
4. 根据回答，在底部词板上把不可能的牌按灭；问清楚了就点“我猜到了”。
5. 选一个还亮着的词。猜错了那张牌会被自动按灭；第一个猜中的人结束这一轮。
6. 结算时自己的词才会揭晓。房主可以开下一轮或换个词库。

---

## 不用公司、不用小程序：把 H5 发到公网

**它已经是纯网页（H5）**，不需要注册小程序，也不需要营业执照。微信在这里只负责打开一个 HTTPS 链接。
基础版也不用公众号：玩家填昵称、从相册选头像即可。只有“自动读取微信头像和昵称”才需要已认证服务号（见下一节）。

### 最省事：Zeabur 免费版 + GitHub（个人可操作）

截至 2026 年 12 月，Zeabur 的 Free Plan 无需绑定信用卡，GitHub 登录即可部署，并可在控制台生成
`*.zeabur.app` 的 HTTPS 域名；免费版闲置会休眠，下一次打开可能有几秒冷启动。需要一直在线时可升级
Dev Plan（官方标价 US$5/月）。以平台当时的实际页面为准。

1. 注册一个 GitHub 账号，新建一个空仓库（例如 `tietie-party`）。
2. 把交付的压缩包解压；在仓库页面点 **Add file → Upload files**，把解压出来的所有文件和文件夹拖进去，提交。
   （不想拖文件夹也可以用 GitHub Desktop；仓库里的 `Dockerfile` 就是部署入口。）
3. 用 GitHub 登录 [Zeabur](https://zeabur.com/)，新建 Project，区域可选香港/东京/新加坡。
4. 在该项目里 **Add Service → GitHub → 选 `tietie-party` 仓库**。Zeabur 会自动识别 `Dockerfile` 并开始构建。
5. 部署成功后，在服务的 **Networking / Domains** 里点“生成域名”，拿到 `https://xxx.zeabur.app`。
6. 建议在服务环境变量里加 `PUBLIC_URL=https://xxx.zeabur.app`（换成你的实际域名）后重新部署一次。
7. 把这一个固定网址发到微信里即可；开房后复制带 `?room=房间码` 的邀请链接发给朋友。

> 官方资料：[Zeabur 公网存取 / 生成域名](https://zeabur.com/docs/zh-CN/deploy/networking/public-networking)、
> [Zeabur Free Plan](https://zeabur.com/docs/zh-CN/pricing/free-plan)。国内访问 `*.zeabur.app` 的速度和稳定性
> 可能因地区/运营商不同；如果打不开，可以绑定自己的域名或改用下面的 Render/云服务器方案。

### 备选：Render 免费版

1. 把同一个仓库上传到 GitHub 后，在 [Render](https://render.com/) 点 **New → Web Service**，连接仓库。
2. Runtime 选 **Docker**，Plan 选 **Free**，Region 选 Singapore；部署后得到 `https://xxx.onrender.com`。
3. 在 Environment 里加 `PUBLIC_URL`（值同上），保存并重新部署。

仓库根目录的 `render.yaml` 也可以用于 **New → Blueprint** 自动创建服务。Render 免费实例同样会在约 15 分钟无入站流量后休眠，
下次唤醒约需一分钟，不适合要求“随时秒开”的正式服务。Render 的 `onrender.com` 域名在国内的访问情况也需要实测。

### 说明：为什么不用小程序

- 小程序需要单独注册、提交审核、维护版本；个人主体对游戏、头像昵称、联网等能力还有不少限制。
- H5 只需要公网托管。用平台提供的海外 HTTPS 子域名，通常不需要自己办理 ICP 备案；如果以后买中国大陆服务器并绑定自己的域名，才涉及 ICP 备案。具体以服务商和你所在地的规定为准。
- 小程序能做的事（微信内打开、转发链接、手机适配）这个 H5 已经覆盖；唯一的差别是自动读取微信头像/昵称需要已认证服务号，这属于可选增强。

### 用 Docker / 自己的云服务器

项目带了一个 `Dockerfile`。部署到任何能运行 Node 容器、支持 HTTP 流式响应的服务（Render、Railway、Fly.io、
Zeabur、自己的云服务器等）都可以：

```bash
docker build -t tietie-party .
docker run -d --name tietie-party --restart unless-stopped \
  -p 8787:8787 \
  -e PUBLIC_URL=https://play.example.com \
  -v tietie-data:/app/data \
  tietie-party
```

把 `PUBLIC_URL` 换成你实际分配到的 HTTPS 地址。它的用途：

- 生成邀请链接时优先使用它（未设置时用当前浏览器地址）；
- 配置了微信网页授权时，作为 OAuth 的回调域名。

当前服务假设部署在域名根路径（`https://example.com/`），路由和静态资源都使用根路径。

如果放在 Nginx 后面，**必须关闭响应缓冲**，否则 SSE 消息会被攒着不下发：

```nginx
location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
    chunked_transfer_encoding on;
}
```

用 Caddy / 托管平台的自动 HTTPS 也可以；只要确认 `/api/events` 的 `text/event-stream` 没有被缓冲即可。
健康检查路径是 `/api/health`。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8787` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `PUBLIC_URL` | 空 | 对外访问的完整地址，如 `https://play.example.com`；用于邀请链接与微信回调 |
| `DATA_FILE` | `./data/rooms.json` | 房间快照 JSON 文件（Docker 内为 `/app/data/rooms.json`，挂载 `/app/data` 即可保留） |
| `WECHAT_APP_ID` | 空 | 可选：公众号 AppID |
| `WECHAT_APP_SECRET` | 空 | 可选：公众号 AppSecret |

---

## 在微信里使用 / 接入微信头像

当前交付的是 **H5**，在微信内置浏览器中直接打开即可使用；它不是原生微信小程序包。

### 不配置公众号也能用

- 把部署好的 HTTPS 链接发到微信聊天里，点开即可游玩。
- 头像点“从相册选头像”，在微信里就是从微信头像/相册选图；浏览器端会裁剪成方形并压缩成 JPEG。
- 邀请时点右上角分享按钮，复制房间码或邀请链接，粘贴给好友即可（支持 `navigator.share` 的浏览器会多一个“用系统分享”按钮）。

### 自动读取微信头像与昵称（可选）

要让首页出现“用微信头像和昵称”，需要：

1. 一个具有网页授权能力的微信公众号（通常是已认证的服务号；以微信公众平台当前规则为准）。
2. 在公众平台的“网页授权域名”里配置你的公网域名（例如 `play.example.com`）。
3. 部署时设置：

   ```bash
   WECHAT_APP_ID=wx...
   WECHAT_APP_SECRET=...
   PUBLIC_URL=https://play.example.com
   ```

4. 重新打开首页，头像下面会出现“用微信头像和昵称”的入口。流程是：
   `/auth/wechat` → 微信授权（`snsapi_userinfo`）→ `/auth/wechat/callback` → 服务端换取用户信息、把微信头像下载为小图 → 返回首页自动填好昵称和头像。
   授权用的 `state` 与一次性 `ticket` 都有过期时间，AppSecret 只存在服务端。

未配置时，这套入口不会出现在页面上，相关接口也不会暴露用户信息。

> 没有包含：微信 JS-SDK 自定义分享卡片、公众号菜单、订阅消息、微信支付。这些都可以在现有 H5 上继续加。

---

## 实现说明

```text
tietie-party/
├─ server.js                 Node HTTP 服务：静态文件、JSON API、SSE、微信 OAuth 回调
├─ src/
│  ├─ game.js                房间/回合/玩家状态机 + 私密视图 + 持久化 + 房主迁移
│  ├─ words.js               6 套主题词库，每套固定 24 个不重复词
│  └─ wechat.js              可选的微信公众号网页授权适配
├─ public/
│  ├─ index.html             单页外壳
│  ├─ styles.css             全部界面风格与响应式布局
│  ├─ app.js                 首页、大厅、牌桌、词板、猜词弹层、SSE/轮询
│  └─ assets/favicon.svg
├─ test/                     规则/接口/微信模块测试 + 浏览器 E2E + 截图脚本
├─ screenshots/              README 和交付截图
├─ docs/similar-games.md     同类猜词游戏调研（含直接竞品和相邻产品）
├─ Dockerfile
├─ render.yaml               Render Blueprint（可选）
└─ README.md
```

### 关键设计

- **服务端按人组装视图**：`getStateFor(roomCode, viewerId)` 会把 `viewer` 自己的词强制置为 `null`，
  直到 `status === 'finished'` 才在 `viewer.word` 里返回。广播给每个 SSE 连接的都是各自独立组装的视图，
  因此在自己客户端里看不到答案（词板里当然包含答案这个候选，但不知道是哪一个）。
- **排除是按人保存的**：`player.excluded` 是 Set；服务端只更新发起者的 Set，再广播给整桌。
- **state 带递增的 `rev`**：SSE 广播、HTTP 动作响应和轮询可能乱序到达，客户端只接受比当前更新的 `rev`。
- **实时**：SSE（`GET /api/events?room=&playerId=`）下发 `state`、`notice`、`gone` 三种事件；
  猜错时其他人会收到一条 `notice`。SSE 连续失败两次后自动开始每 2.5 秒轮询，连接恢复后停止轮询。
- **在线与房主迁移**：SSE 连接数 + 轮询 `seen` 时间（20 秒 TTL）共同判断在线。房主断线后有 6 秒宽限期，
  宽限期结束仍未回来则交给下一位在线玩家；纯轮询模式下，其他玩家继续轮询时也会接手离线房主。
- **持久化**：每次状态变更写一份 JSON 快照到 `DATA_FILE`（临时文件 + rename）；进程重启后恢复房间。
  无人在线超过 30 分钟的房间由后台定时任务清理（每 5 分钟跑一次）。
- **安全边界**：昵称和词都做 HTML 转义；头像只接受内置 preset 或 `data:image/(jpeg|png|webp);base64`；
  请求体上限 256KB；响应带 CSP、`X-Content-Type-Options`、`X-Frame-Options: DENY` 等头。
  邀请链接只包含 4 位房间码，不包含玩家令牌。
- **头像处理**：选图后用 `canvas` 居中裁剪为 160×160 JPEG（必要时降到 128×128 并调低质量），
  以 data URL 随房间状态同步；没有文件上传目录。

### 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康检查 |
| `GET` | `/api/config` | 前端配置：是否启用微信授权、`PUBLIC_URL` |
| `POST` | `/api/rooms` | 创建房间，body：`{ name, avatar, packId? }` |
| `POST` | `/api/rooms/:code/join` | 新玩家入座，或带 `playerId` 恢复座位 |
| `GET` | `/api/rooms/:code?playerId=` | 轮询兜底获取自己的房间视图 |
| `GET` | `/api/events?room=:code&playerId=` | SSE 实时事件流 |
| `POST` | `/api/rooms/:code/action` | `setPack` / `start` / `toggle` / `guess` / `toLobby` / `leave` |
| `GET` | `/auth/wechat` | 发起微信网页授权（需配置） |
| `GET` | `/auth/wechat/callback` | 微信授权回调（需配置） |
| `POST` | `/api/wechat/profile` | 用一次性 `ticket` 兑换微信昵称和头像（需配置） |

---

## 测试与验收

### 自动化测试（21 项）

```powershell
npm test
# 等价于：
node --test --test-isolation=none test/game.test.js test/server.test.js test/wechat.test.js
```

覆盖：

- 6 套词库的 24 词约束、2–8 人边界、非房主权限、进行中加入候场、下一轮加入；
- 自己的词不出现在自己的 `state` 里，其他玩家都能看到；
- 按灭/点亮/再按灭、个人排除互相独立、非法词拒绝；
- 猜错自动按灭并广播给其他人、猜对结算、结算后才揭晓自己的词、下一轮重置；
- 离线/断线重连、房主宽限期迁移、轮询玩家接手离线房主、无人房间清理；
- JSON 持久化恢复、昵称与头像清洗、微信 OAuth 地址/回调/一次性 ticket（mock 微信接口）。

### 真浏览器 End-to-End（可选，需要 Chrome）

`test/cdp.mjs` 是一个不依赖 Playwright 的轻量 Chrome DevTools Protocol 驱动（Node 22+ 自带 `WebSocket` 和 `fetch`）。

1. 启动游戏服务（`node server.js`）。
2. 启动一个带调试端口的 Chrome：

   ```powershell
   & "C:\Program Files\Google\Chrome\Application\chrome.exe" `
     --headless=new --disable-gpu --remote-debugging-port=9333 --remote-allow-origins=* `
     --user-data-dir="$env:TEMP\tietie-chrome" about:blank
   ```

3. 运行：

   ```powershell
   npm run test:e2e       # 两个真实浏览器页面走完整局
   npm run scenes         # 5 人、8 人、桌面宽度布局审计（输出到 .visual/scenes）
   npm run screenshots    # 重新生成 screenshots/ 下的交付截图
   ```

   `BASE_URL`、`CDP_PORT` 可覆盖默认值。

浏览器 E2E 已实际验证：上传相册头像 → 创建房间 → 客人通过邀请链接入座 → 换词库 → 开局 →
按灭/点亮 → 刷新页面后座位、排除记录和房主身份保留 → 猜错自动按灭并通知朋友 → 猜中结算 →
下一轮 → 邀请弹层链接 → 房主离开/房主迁移 → 客人离开。手机 390×844、320×568、360×640、375×667、
430×932、768×1024、1024×768、1366×768、1920×1080 均做过无横向溢出检查。

### 部署到公网后的验收

拿到公网地址后可以跑一次真实公网闭环检查（会创建一个临时房间，检查健康接口、首页、CSP、SSE、24 词开局、
按灭/点亮、猜错按灭、猜中结算，最后自动离桌清理）：

```bash
node test/verify-live.mjs https://xxx.zeabur.app
```

---

## 已知边界（按“先做简单版本”取舍）

- 当前是 **H5**，不是原生微信小程序；如需小程序包，可在现有后端上另写一个客户端，或使用 `web-view` 包装。
- 没有语音/视频聊天：请朋友同时开微信语音或视频，然后照着页面问“是或不是”。
- 没有机器人、倒计时、积分榜、观战、账号系统；只保留“按灭排除 → 猜中结算”的核心闭环。
- 没有微信 JS-SDK 自定义分享卡片；邀请链接本身可以直接发到微信聊天。
- 服务是**单实例**的：房间放在进程内存中，同时写 JSON 快照。适合朋友局/小型使用；
  如果要水平扩容到多实例，需要把房间状态、SSE 广播和 `seen` 在线状态迁移到 Redis 等共享存储。
- 公网大范围开放前，建议再补：IP/房间码限流、验证码或防刷、昵称/头像内容审核、HTTPS 强制跳转和日志脱敏。
- 房间数据只保留在当前服务器与 `DATA_FILE`；没有接入数据库，也不做跨实例漫游。
- 内置头像插画为代码内原创 SVG；页面不加载任何外部图片或字体。

---

## 同类产品调研

“额头猜词 / 自己看不到自己的词”已经有直接对标产品：[Steam 的 Stuck on Me](https://store.steampowered.com/app/5589670/Stuck_On_Me/)、
中文网页平台[聚会开局 · 我是谁](https://xiaozou.qzz.io/play/who-am-i)，以及多个开源网页版本（Headbands、Czolko、Namedrop、贴我头上等）。
完整对比、玩法差异和可访问入口见 [docs/similar-games.md](docs/similar-games.md)。
