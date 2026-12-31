# 贡献指南

感谢你愿意改进记忆星图。

## 开发环境

- Node.js 22.13+（`node:sqlite` 需要该版本）。
- `npm test`、`npm run build`、`npm start` 不需要第三方 npm 依赖，也不需要执行 `npm install`。
- 只有重新录制 README 演示素材时才需要 Microsoft Edge 或 Google Chrome，以及 `ffmpeg`。
- 只有使用 `npm run setup` 构建 SpecStory CLI 时才需要 Git、Go 1.27.3+ 和网络；它可以完全跳过。

## 提交之前

```powershell
npm test
npm run build
```

如果修改了图表数据契约或演示数据，请同时运行 `npm run demo:render` 或手动检查合成演示页面。CI 会在 Linux 和 Windows 上、Node 22.13 与 Node 24 上运行测试和构建。

## 数据与隐私

- 不要提交真实会话、真实图谱数据（`prototypes/data.json`）、私有截图、凭据、令牌、个人邮箱或本地绝对路径。
- 测试、截图和问题复现请使用 `prototypes/demo-data.json` 或自行构造的合成数据。
- 不要把作者私有归档的生成器、项目专属预设或私有 QA 脚本带进提交。公共自动化应使用合成夹具，或只依赖合成的演示数据。
- 如果发现可能导致隐私数据泄漏的问题，请按 [SECURITY.md](SECURITY.md) 私下报告，不要公开包含真实数据的 issue。

## Pull Request

- 保持变更聚焦，并说明可观察到的行为变化。
- UI、动效和视觉变更请附上使用合成数据的截图或动图，并说明 `prefers-reduced-motion` 下的行为。
- 新增路径、环境变量或构建步骤时，同步更新 [README.md](README.md) 和 [docs/architecture.md](docs/architecture.md)。
- 不要重命名或删除他人的公开 API，除非在 PR 中说明迁移方式。

## 许可证

提交贡献即表示你同意按本仓库的 [Apache License 2.0](LICENSE) 分发你的贡献。
