# Changelog

All notable changes are documented here using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versions follow [Semantic Versioning](https://semver.org/); 0.x releases are experimental.

## [0.1.2] - 2026-12-04

### Added
- 2026-12-04：新增面向 2026-12-02 MU300 新版流量管理页面的小鲸卡片适配补丁，不改动原有 CSV、卡槽选择及流量控制；界面实际验收状态见对应说明。
- 2026-10-22：为已有 MU300 `f50.iot` 流量池集成版增加自定义小鲸 IoT 刷新间隔（5–1440 整数分钟，默认20分钟），包括页面、后端校验、私有配置原子保存及自动任务热读取。
- 新增离线兼容补丁工具、调度/数据保留隔离测试及集成说明；不会覆盖独立插件或自动安装到路由器。

### Changed
- 重整首页的版本选择、独立插件与集成补丁入口；新增 AI 上手、打包建议和版本说明，详细功能与实机截图移入专门文档。
- 集成版过期判定跟随配置间隔；保存间隔不直接查询平台，不改额度、凭据及流量历史。
- 按实机反馈保留原流量池布局，将间隔输入缩到同步按钮旁；兼容浏览器 RPC 自动附带的会话元数据，不把它写入配置。
- Android/UFI 版 RA 刷新仍处于待设备检查阶段，本次未实现、未发布；本次更新不涉及 Wi-Fi 驱动或固件。

### Validated
- 新版页面已完成 Safari 实机验收：小鲸卡片、刷新间隔、CSV 导出与恢复预览、原值流量控制保存均正常；恢复预览与同步确认取消后未改动设备账本。
- 新版组件、补丁重放、37 项 Python 测试及两组 Ruby 隔离测试通过。真实恢复确认、启用达量断网和立即重启网络仍由用户自行决定，未在发布验收中执行。

## [0.1.1] - 2026-10-16

### Added
- Added adaptive RA lifetime observation and sampled renewal intervals, with unknown values kept explicit.
- Added an adaptive-mode switch and LuCI status for learned lifetimes and renewal results; fixed-mode settings remain available.

### Fixed
- Verify actual route renewal after router solicitation instead of trusting the tool exit code alone.
- Discard learning across boot, interface or gateway changes and exclude this script's solicited responses from natural-cadence samples.

## [0.1.0] - 2026-10-16

### Added
- Added independent IPv6 RA refresh and Xiaojing IoT calibration source packages.
- Added optional LuCI interfaces, disabled defaults, installation guidance and isolated checks.
- Added versioned Release downloads, SHA-256 checksums, a release workflow and contributor guidance.

[0.1.0]: https://github.com/JasonBeam/openwrt-f50-plugins/releases/tag/v0.1.0

[0.1.1]: https://github.com/JasonBeam/openwrt-f50-plugins/compare/v0.1.0...v0.1.1

[0.1.2]: https://github.com/JasonBeam/openwrt-f50-plugins/compare/v0.1.1...v0.1.2
