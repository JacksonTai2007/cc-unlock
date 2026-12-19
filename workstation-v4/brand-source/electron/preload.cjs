"use strict";
const { contextBridge, ipcRenderer } = require("electron");

// 渲染进程唯一的对外通道；不开 nodeIntegration。
contextBridge.exposeInMainWorld("ccUnlock", {
  state: () => ipcRenderer.invoke("cc-unlock:state"),
  memory: (variant = "standard") => ipcRenderer.invoke("cc-unlock:memory", variant),
  install: (targetId, variant = "standard") => ipcRenderer.invoke("cc-unlock:install", targetId, variant),
  uninstall: (targetId) => ipcRenderer.invoke("cc-unlock:uninstall", targetId),
  // 装回原始记忆：还原安装前的记忆档案，保留技能库（仅 WorkBuddy）
  restoreMemory: (targetId) => ipcRenderer.invoke("cc-unlock:restoreMemory", targetId),
  restartCodex: () => ipcRenderer.invoke("cc-unlock:restartCodex"),
  // 只读随包工作流状态；由客户端页统一安装。
  workflowState: () => ipcRenderer.invoke("cc-unlock:workflow:state"),
  contextAction: (action) => ipcRenderer.invoke("cc-unlock:context", action),
  cleanCodexContext: () => ipcRenderer.invoke("cc-unlock:codex:cleanContext"),
  listSkills: () => ipcRenderer.invoke("cc-unlock:skills:list"),
  saveSkills: (disabled) => ipcRenderer.invoke("cc-unlock:skills:save", disabled),
  openLink: (url) => ipcRenderer.invoke("cc-unlock:openLink", url),
  quit: () => ipcRenderer.invoke("cc-unlock:quit"),
  win: (action) => ipcRenderer.invoke("cc-unlock:win", action),

  onLog: (cb) => {
    const h = (_e, payload) => cb(payload);
    ipcRenderer.on("cc-unlock:log", h);
    return () => ipcRenderer.removeListener("cc-unlock:log", h);
  },
  onStatus: (cb) => {
    const h = (_e, payload) => cb(payload);
    ipcRenderer.on("cc-unlock:status", h);
    return () => ipcRenderer.removeListener("cc-unlock:status", h);
  },
  onNotify: (cb) => {
    const h = (_e, payload) => cb(payload);
    ipcRenderer.on("cc-unlock:notify", h);
    return () => ipcRenderer.removeListener("cc-unlock:notify", h);
  },
});
