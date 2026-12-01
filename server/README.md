# 《不见刀》微信小游戏云存档后端（server）

零第三方依赖的轻量级云存档服务（Node.js >= 22.5 + 内置 SQLite WAL），常驻内存仅约 35~50 MB，非常适合 **2 核 2 GB Ubuntu 轻量应用服务器**。

## 一、接口说明

| 方法与路径 | 鉴权 | 说明 |
|---|---|---|
| `GET /health` | 无 | 健康检查，返回运行时间与已建档玩家数 |
| `POST /api/auth/wx-login` | 无 | 传入 `{ code }`（微信 `wx.login()` 临时凭证），服务端换取 `openid` 并签发 7 天 HMAC Token |
| `GET /api/save` | `Bearer <token>` | 拉取玩家完整云端存档（`profile` + `runSave` + `qte` + `rev` + `epoch`） |
| `PUT /api/save` | `Bearer <token>` | 整包原子写入（带乐观锁 `baseRev`、体积限制、限流），自动保留上一版快照 `prev_payload` 供异常回滚 |

---

## 二、部署到腾讯云轻量服务器（Ubuntu 26.04 LTS）

### 第 1 步：域名解析（必需）
微信小游戏正式环境**强制要求已 ICP 备案的 HTTPS 域名**，不支持直接填 IP 或明文 HTTP。
1. 在你的域名 DNS 控制台添加一条 **A 记录**：例如 `save.你的域名.com` → 指向你的服务器公网 IP。
2. 确认腾讯云轻量防火墙已放行 `80`（TCP）和 `443`（TCP）。（`8787` 端口无需对公网暴露，后端仅监听本机 `127.0.0.1:8787` 给 HTTPS 反代转发即可。）

### 第 2 步：把 `server/` 传到服务器并填配置
```bash
# 登录服务器后创建目录（也可以直接 git clone 本仓库只取 server/）
sudo mkdir -p /opt/unseen-blade-save
sudo chown -R "$USER:$USER" /opt/unseen-blade-save
# 将仓库中的 server/ 目录内容拷贝到 /opt/unseen-blade-save/

cd /opt/unseen-blade-save
cp .env.example .env
# 生成 64 位随机 TOKEN_SECRET
openssl rand -hex 32
# 编辑 .env，填入你的 WX_APPID、WX_APPSECRET 和上面生成的 TOKEN_SECRET
nano .env
```

> ⚠️ 安全提醒：`.env` 里包含微信 `AppSecret` 和 `TOKEN_SECRET`，**严禁提交到公开 GitHub 仓库**，建议设权限 `chmod 600 .env`。

### 第 3 步：启动后端服务（二选一）

#### 方式 A：裸机 Node.js + systemd（最省内存，推荐）
```bash
node -v   # 需 >= v22.5.0（Ubuntu 26.04 默认已满足或通过 NodeSource 安装 Node 22/24）
sudo cp deploy/unseen-blade-save.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now unseen-blade-save
# 本地验证
curl http://127.0.0.1:8787/health
```

#### 方式 B：Docker Compose
```bash
docker compose up -d --build
curl http://127.0.0.1:8787/health
```

### 第 4 步：配置自动 HTTPS（推荐 Caddy，3 行配置自动签发并续期证书）
```bash
sudo apt update && sudo apt install -y caddy
sudo cp deploy/Caddyfile.example /etc/caddy/Caddyfile
# 把里面的 save.example.com 改成你的真实域名
sudo nano /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy

# 外网验证 HTTPS 是否生效
curl https://save.你的域名.com/health
```
（如果你更习惯 Nginx，直接参考 `deploy/nginx.conf.example`。）

### 第 5 步：定时备份数据库（强烈推荐）
```bash
chmod +x /opt/unseen-blade-save/deploy/backup-sqlite.sh
crontab -e
# 添加一行：每天凌晨 4 点在线热备，保留 14 天
0 4 * * * /opt/unseen-blade-save/deploy/backup-sqlite.sh /opt/unseen-blade-save/data/unseen-blade-saves.db /opt/unseen-blade-save/backups 14
```

---

## 三、微信小游戏后台与打包配置

1. **微信公众平台配置合法域名**：
   登录微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → `request合法域名`，添加：
   `https://save.你的域名.com`
2. **打微信小游戏包时带上你的域名**：
   - 方式 1（命令行环境变量 / 参数）：
     ```bash
     npm run wx -- --cloud-url https://save.你的域名.com
     ```
   - 方式 2（固化到工程）：直接填写 `src/platform/cloudSave.ts` 顶部的 `DEFAULT_CLOUD_SAVE_URL`。
3. **真机验收步骤**：
   1. 在手机 A 打开微信小游戏，打完序章或进据点获得资源并保存。
   2. 在手机 A 微信里删除该小游戏（清除本地缓存），重新搜索打开，或换手机 B 登录同一微信号打开。
   3. 标题页应直接出现「继续游戏」，进入后局外资源、解锁与当前房间断点完整保留。
