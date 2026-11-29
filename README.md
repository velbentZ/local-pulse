<img src="assets/icon.svg" width="64" height="64" alt="">

# LocalPulse

LocalPulse 是一个本地 API 调试工作台。请求集合保存为 YAML 文件，
可以用 Git 审阅和共享。你可以编辑和发送 HTTP 请求，用 JSONPath
筛选响应，导出 cURL、Fetch 和 Axios 代码片段，并生成 TypeScript、
Go 和 Pydantic 类型。日常使用无需账号，也无需配置 AI。

使用 Node.js 22.12 及以上的 22.x、24.x 或 26 及以上版本。从仓库根目录运行：

```sh
npm ci
npm run build
npm start -- --example
```

打开 <http://127.0.0.1:4310>，展开左侧的 **本地示例**，点击
**status** 打开“测试服务状态”请求。在上方的 **环境** 菜单选择
**本地测试环境**，然后点击 **发送**。本地测试服务运行在
`127.0.0.1:4311`，会返回 HTTP 200 和包含两个按原顺序排列的标签的
JSON。可以在响应面板中用 `$.items[*].name` 试一下筛选。

按 Ctrl+C 可同时停止工作台和测试服务。如果默认端口 4310 被占用，
可用 `LOCALPULSE_PORT=14310 npm start -- --example` 启动，然后打开
<http://127.0.0.1:14310>。

使用自己的工作区时，直接运行 `npm start`。默认工作区是启动目录下的
`.localpulse/`。要指定其他目录，可以运行
`LOCALPULSE_WORKSPACE=./my-requests npm start`。实际凭据请放在工作区中
被 Git 忽略的 `secrets.local.yaml`，然后从[环境文档](docs/ARCHITECTURE.md#environments-local-secrets-and-history)引用。

AI 诊断是可选功能，支持兼容 OpenAI API 的服务。启动前设置
`LOCALPULSE_AI_BASE_URL`（例如 `http://127.0.0.1:11434/v1`）和
`LOCALPULSE_AI_MODEL`。服务需要认证时再设置 `LOCALPULSE_AI_API_KEY`。
每个请求的诊断默认关闭；只有手动启用并收到 HTTP 4xx 或 5xx 响应时，
才会向配置的服务发送请求方法和状态码。

开发时运行 `npm run dev`，网页地址是 `http://127.0.0.1:5173`，
`/api` 会代理到本地服务。运行 `npm run verify` 可执行测试、TypeScript
类型检查和生产构建。另见[架构](docs/ARCHITECTURE.md)、
[计划](docs/PLAN.md)和[进度记录](docs/PROGRESS.md)。
