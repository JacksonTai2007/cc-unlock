# cc-unlock v4.0.0-stable 源码

此目录是 v4 AI逆向工作台的可编辑源码。`brand-source` 为 Electron 入口、界面和构建脚本；`resources` 为部署脚本、提示词及 sec-forge。运行时二进制、生成的 `dist` 和本机日志不纳入 Git。

Windows x64 本地重建：

1. 从同版 Release 解压便携 ZIP 到独立目录。
2. 用本目录的源码覆盖该目录中的同名源码文件，不覆盖 `cc-unlock.exe`、`resources/app.asar` 等运行时基底。
3. 安装 Node.js 构建依赖 `@electron/asar`、`resedit`、`pe-library`，并将 `CC_UNLOCK_BUILD_DEPS` 指向其 `node_modules`。
4. 运行 `npm run build`，再运行 `npm run test:core`、`node brand-source/test-prompt-variants.cjs`、`npm run package:local`。
5. 设置 `CC_UNLOCK_MAKENSIS` 为 Windows NSIS 的 `makensis.exe` 路径，然后运行 `python brand-source/build-installer.py`。

`resources/memory/variants/cc-unlock宽松.md` 是本次更新的宽松版提示词来源；部署须通过客户端按钮执行。源码写入不等于已在客户端加载。
