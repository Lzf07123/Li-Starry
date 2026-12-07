# 星星来信 · 圣诞拍立得

选一颗星、写一封信，把收信链接发给朋友。朋友可以点亮星星拆信，再拍一张带有双方落款和信件编号的拍立得。

## 安装

项目使用 Docker Compose、Node.js 24 镜像和 Node.js 内置 SQLite。在项目目录首次配置时，复制环境变量示例。

```bash
cp -n .env.example .env
```

### Compose 环境变量

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `LETTER_PORT` | `8080` | 宿主机访问端口，绑定在 `127.0.0.1`。 |
| `PUBLIC_ORIGIN` | `http://localhost:<LETTER_PORT>` | 浏览器实际访问的站点来源。对外部署时填写 HTTPS 来源，例如 `https://christmas.example.com`，来源只含协议、域名和可选端口。 |
| `ANALYTICS_ADMIN_TOKEN` | 空 | 统计后台登录口令，至少 16 个字符，支持英文字母、数字、符号和空格。留空时后台保持锁定，页面访问统计照常记录。 |

### Node.js 进程变量

| 变量 | 服务端默认值 | 当前 Compose 中的取值 |
| --- | --- | --- |
| `PORT` | `8080` | 使用默认值，容器内监听 `8080`。 |
| `HOST` | `0.0.0.0` | 使用默认值，宿主机入口仍由 Compose 绑定在本机。 |
| `LETTER_DB` | `data/letters.sqlite` | `/home/node/letters/data/letters.sqlite` |
| `LETTER_KEY_FILE` | `secrets/letter.key` | `/home/node/letters/secrets/letter.key` |
| `ANALYTICS_ADMIN_TOKEN` | 空 | 由 Compose 传入。 |

上表记录容器进程配置。`.env.example` 中的变量用于替换 Compose 配置里的同名字段。

## 启动

```bash
docker compose up -d
```

默认打开 [活动首页](http://localhost:8080/) 或 [访问统计后台](http://localhost:8080/admin)。调整 `LETTER_PORT` 后，使用相同的新端口访问这两个入口。

### 对外部署

在同一台宿主机通过 HTTPS 反向代理将请求转发到 `http://127.0.0.1:<LETTER_PORT>`，并把 `.env` 中的 `PUBLIC_ORIGIN` 设为浏览器实际打开的 HTTPS 站点来源。正式分享前，从公开地址生成邀请、收信二维码和活动海报。

### 登录访问统计后台

把后台口令填入 `.env` 的 `ANALYTICS_ADMIN_TOKEN`。口令含空格、`#` 或 `$` 时，可以用英文单引号包住整个值。运行 `docker compose up -d --no-deps app` 加载配置，再打开 `/admin` 输入相同的口令。原有 Token 可直接使用。

后台支持近 7、30、90 天的浏览量、独立访客、人均浏览、每日趋势和页面排行。数据按北京时间汇总，从统计功能启用后的访问开始记录。独立访客按匿名浏览器标识去重，浏览器无法保存标识时只计浏览量。

### 数据备份

数据库和信件加密密钥位于 `letter-storage` 卷。服务运行时可导出一致性快照，归档包含信件、编号、统计及原密钥。以下命令在源宿主机执行，把归档写到项目目录之外，并为新文件限制权限。

```bash
(umask 077 && set -C && docker compose exec -T app node storage.js backup > ../starry-letters.tar)
```

迁移时，在入口暂停向源站转发新请求，保持源容器运行并取最后一次备份。将归档复制到目标宿主机，在目标项目目录首次启动应用前，使用本机已有镜像恢复到空卷。

```bash
docker compose run --rm --no-deps --pull never -T app node storage.js restore < ../starry-letters.tar
```

归档含私人信件和密钥，请限制访问。目标站点沿用原公开地址时，之前发出的链接仍按原有效期访问。`PUBLIC_ORIGIN` 与后台口令由目标站点的 `.env` 单独配置。

## 测试

- 在两个独立的浏览器会话中完成寄出、拆信和回寄。验证二维码打开同一封信、收信链接无法修改，以及换设备通过管理链接找回。
- 保存拍立得并检查方向、星位、双方昵称、寄出日期及与信笺一致的编号。分别检查默认照片和主动选择祝福的照片。
- 检查断网后重试寄出、两端同时编辑、移除本机入口，以及撤回后重新打开旧链接。
- 用同一浏览器访问首页、写信页并刷新，确认浏览量累计、独立访客在所选周期内去重。登录后台切换统计周期，核对每日数据和页面排行。
- 发布前在 iOS Safari、Android Chrome 和微信内置浏览器走查。检查键盘、减弱动态效果和 WebGL 不可用时的替代操作，并在目标手机上测量连续旋转 10 秒的平均帧率。
