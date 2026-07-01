const STORAGE_KEY = "tablet-prompter-v1";

const sampleScript = `大家好，欢迎来到今天的录制。

这台平板现在就是一个提词器。

你可以调整滚动速度、字号、行距和边距；如果使用半透反射玻璃，打开镜像模式即可。

拍摄前建议先读一遍脚本，确认换行自然、重点词不会挤在同一行。

准备好后，点击开始。祝录制顺利。`;

const state = {
  playing: false,
  offset: 0,
  lastFrame: 0,
  countdownTimer: null,
  stageDrag: null,
};

const els = {
  scriptInput: document.querySelector("#scriptInput"),
  docTitle: document.querySelector("#docTitle"),
  promptText: document.querySelector("#promptText"),
  stage: document.querySelector("#stage"),
  playBtn: document.querySelector("#playBtn"),
  resetBtn: document.querySelector("#resetBtn"),
  rewindBtn: document.querySelector("#rewindBtn"),
  forwardBtn: document.querySelector("#forwardBtn"),
  presentSettingsBtn: document.querySelector("#presentSettingsBtn"),
  presentSettings: document.querySelector("#presentSettings"),
  presentSpeedRange: document.querySelector("#presentSpeedRange"),
  presentSpeedValue: document.querySelector("#presentSpeedValue"),
  presentFontRange: document.querySelector("#presentFontRange"),
  presentFontValue: document.querySelector("#presentFontValue"),
  presentFocusLineRange: document.querySelector("#presentFocusLineRange"),
  presentFocusLineValue: document.querySelector("#presentFocusLineValue"),
  fullscreenBtn: document.querySelector("#fullscreenBtn"),
  stageFullscreenBtn: document.querySelector("#stageFullscreenBtn"),
  saveScript: document.querySelector("#saveScript"),
  importBtn: document.querySelector("#importBtn"),
  exportDocx: document.querySelector("#exportDocx"),
  fileInput: document.querySelector("#fileInput"),
  loadSample: document.querySelector("#loadSample"),
  clearScript: document.querySelector("#clearScript"),
  speedRange: document.querySelector("#speedRange"),
  speedValue: document.querySelector("#speedValue"),
  fontRange: document.querySelector("#fontRange"),
  fontValue: document.querySelector("#fontValue"),
  lineRange: document.querySelector("#lineRange"),
  lineValue: document.querySelector("#lineValue"),
  marginRange: document.querySelector("#marginRange"),
  marginValue: document.querySelector("#marginValue"),
  focusLineRange: document.querySelector("#focusLineRange"),
  focusLineValue: document.querySelector("#focusLineValue"),
  mirrorToggle: document.querySelector("#mirrorToggle"),
  focusToggle: document.querySelector("#focusToggle"),
  remoteToggle: document.querySelector("#remoteToggle"),
  focusGuide: document.querySelector("#focusGuide"),
  countdown: document.querySelector("#countdown"),
  statusText: document.querySelector("#statusText"),
  progressWrap: document.querySelector(".progress-wrap"),
  progressBar: document.querySelector("#progressBar"),
  progressRange: document.querySelector("#progressRange"),
};

function loadSettings() {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  els.scriptInput.value = saved.script || sampleScript;
  els.docTitle.value = saved.title || "提词稿";
  els.speedRange.value = saved.speed || 40;
  els.fontRange.value = saved.fontSize || 56;
  els.lineRange.value = saved.lineHeight || 145;
  els.marginRange.value = saved.margin || 12;
  els.focusLineRange.value = saved.focusLinePosition || 42;
  els.mirrorToggle.checked = Boolean(saved.mirror);
  els.focusToggle.checked = saved.focusGuide !== false;
  els.remoteToggle.checked = saved.remote !== false;
  updatePrompt();
  updateSettings();
}

function saveSettings() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      script: els.scriptInput.value,
      title: els.docTitle.value,
      speed: els.speedRange.value,
      fontSize: els.fontRange.value,
      lineHeight: els.lineRange.value,
      margin: els.marginRange.value,
      focusLinePosition: els.focusLineRange.value,
      mirror: els.mirrorToggle.checked,
      focusGuide: els.focusToggle.checked,
      remote: els.remoteToggle.checked,
    }),
  );
  setStatus("已保存");
}

function updatePrompt() {
  els.promptText.textContent = els.scriptInput.value.trim() || "请在左侧粘贴或输入脚本。";
  updateProgress();
}

function xmlEscape(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function xmlDecode(value) {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
}

function extractTextFromDocumentXml(xml) {
  const paragraphMatches = xml.match(/<w:p[\s\S]*?<\/w:p>/g) || [];
  return paragraphMatches
    .map((paragraph) => {
      const parts = [];
      const tokens = paragraph.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>|<w:br\/>/g) || [];
      tokens.forEach((token) => {
        if (token.startsWith("<w:tab")) {
          parts.push("\t");
        } else if (token.startsWith("<w:br")) {
          parts.push("\n");
        } else {
          const match = token.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/);
          if (match) parts.push(xmlDecode(match[1]));
        }
      });
      return parts.join("");
    })
    .filter((line, index, all) => line.trim() || index < all.length - 1)
    .join("\n\n")
    .trim();
}

function findDocxTextFile(zip) {
  return zip.file("word/document.xml")
    || zip.file("word\\document.xml")
    || zip.file(/(^|[\\/])document\.xml$/i)[0];
}

function showLegacyDocMessage() {
  window.alert("当前不能直接导入 .doc 老版 Word 文件。\n\n请先用 Word 或 WPS 打开这个文件，选择“另存为”，保存成 .docx 格式后再导入。");
}

function applyImportedText(filename, text) {
  els.scriptInput.value = text || "";
  els.docTitle.value = filename.replace(/\.[^.]+$/, "") || "提词稿";
  updatePrompt();
  reset();
  saveSettings();
  console.log(`document imported: ${filename}, chars=${els.scriptInput.value.length}`);
  setStatus("已导入");
}

async function importDocumentData(filename, data, textReader) {
  const extension = filename.split(".").pop().toLowerCase();
  let text = "";

  if (extension === "txt") {
    text = await textReader();
  } else if (extension === "doc") {
    showLegacyDocMessage();
    throw new Error("请将 .doc 转存为 .docx 后再导入。");
  } else if (extension === "docx") {
    if (!window.JSZip) {
      throw new Error("Word 解析组件没有加载。");
    }
    const zip = await JSZip.loadAsync(data);
    const documentFile = findDocxTextFile(zip);
    if (!documentFile) {
      throw new Error("没有在 Word 文档中找到正文。");
    }
    text = extractTextFromDocumentXml(await documentFile.async("text"));
  } else {
    throw new Error("目前支持 .docx 和 .txt 文件；.doc 请先转存为 .docx。");
  }

  applyImportedText(filename, text);
}

async function importDocument(file) {
  if (!file) return;
  await importDocumentData(file.name, await file.arrayBuffer(), () => file.text());
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

window.receiveAndroidDocument = async function receiveAndroidDocument(filename, base64) {
  try {
    const name = filename || "导入文档.docx";
    console.log(`android document received: ${name}, base64=${base64.length}`);
    const bytes = base64ToBytes(base64);
    await importDocumentData(name, bytes, () => new TextDecoder("utf-8").decode(bytes));
  } catch (error) {
    console.error(`android document import failed: ${error.message || error}`);
    setStatus(error.message || "导入失败");
  }
};

function createDocumentXml(text) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.split(/\n/))
    .map((lines) => {
      const runs = lines
        .map((line, index) => {
          const breakTag = index === 0 ? "" : "<w:br/>";
          return `<w:r>${breakTag}<w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r>`;
        })
        .join("");
      return `<w:p>${runs}</w:p>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;
}

async function exportAsDocx() {
  if (!window.JSZip) {
    setStatus("导出组件未加载");
    return;
  }

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.folder("_rels").file(
    ".rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.folder("word").file("document.xml", createDocumentXml(els.scriptInput.value));

  const filename = `${(els.docTitle.value || "提词稿").replace(/[\\/:*?"<>|]+/g, "_")}.docx`;

  if (window.AndroidBridge && typeof window.AndroidBridge.saveDocx === "function") {
    const base64 = await zip.generateAsync({ type: "base64" });
    const ok = window.AndroidBridge.saveDocx(filename, base64);
    setStatus(ok ? "已导出到下载目录" : "导出失败");
    return;
  }

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setStatus("已导出");
}

function updateSettings() {
  document.documentElement.style.setProperty("--prompt-size", `${els.fontRange.value}px`);
  document.documentElement.style.setProperty("--prompt-line", String(Number(els.lineRange.value) / 100));
  document.documentElement.style.setProperty("--stage-margin", `${els.marginRange.value}vw`);
  document.documentElement.style.setProperty("--focus-top", `${els.focusLineRange.value}%`);

  els.speedValue.value = els.speedRange.value;
  els.fontValue.value = els.fontRange.value;
  els.presentSpeedRange.value = els.speedRange.value;
  els.presentFontRange.value = els.fontRange.value;
  els.presentFocusLineRange.value = els.focusLineRange.value;
  els.presentSpeedValue.value = els.speedRange.value;
  els.presentFontValue.value = els.fontRange.value;
  els.presentFocusLineValue.value = `${els.focusLineRange.value}%`;
  els.lineValue.value = (Number(els.lineRange.value) / 100).toFixed(2);
  els.marginValue.value = els.marginRange.value;
  els.focusLineValue.value = `${els.focusLineRange.value}%`;

  els.stage.classList.toggle("mirrored", els.mirrorToggle.checked);
  els.focusGuide.classList.toggle("hidden", !els.focusToggle.checked);
  document.body.classList.toggle("remote-hidden", !els.remoteToggle.checked);
  updateTransform();
}

function setStatus(text) {
  els.statusText.textContent = text;
  window.clearTimeout(setStatus.timer);
  if (!state.playing) {
    setStatus.timer = window.setTimeout(() => {
      els.statusText.textContent = "就绪";
    }, 1600);
  }
}

function getMaxOffset() {
  const stageHeight = els.stage.clientHeight;
  const textHeight = els.promptText.scrollHeight;
  return Math.max(0, stageHeight * 0.62 + textHeight);
}

function updateTransform() {
  els.promptText.style.transform = `translateY(${-state.offset}px)`;
  updateProgress();
}

function updateProgress() {
  const maxOffset = getMaxOffset();
  const progress = maxOffset ? Math.min(100, (state.offset / maxOffset) * 100) : 0;
  els.progressBar.style.height = `${progress}%`;
  els.progressRange.value = String(Math.round(progress * 10));
}

function setOffset(nextOffset) {
  state.offset = Math.max(0, Math.min(getMaxOffset(), nextOffset));
  updateTransform();
}

function setProgressStatus() {
  const maxOffset = getMaxOffset();
  const progress = maxOffset ? Math.round((state.offset / maxOffset) * 100) : 0;
  setStatus(`进度 ${progress}%`);
}

function seekToProgress(value) {
  const maxOffset = getMaxOffset();
  setOffset(maxOffset * (Number(value) / 1000));
  setProgressStatus();
}

function seekToVerticalProgress(clientY) {
  const rect = els.progressWrap.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height));
  seekToProgress(Math.round(ratio * 1000));
}

function step(timestamp) {
  if (!state.playing) return;
  if (!state.lastFrame) state.lastFrame = timestamp;
  const elapsed = Math.min(64, timestamp - state.lastFrame);
  state.lastFrame = timestamp;
  state.offset += (Number(els.speedRange.value) * elapsed) / 1000;

  const maxOffset = getMaxOffset();
  if (state.offset >= maxOffset) {
    state.offset = maxOffset;
    pause();
    setStatus("已结束");
  }

  updateTransform();
  requestAnimationFrame(step);
}

function play() {
  if (state.playing) return;
  state.playing = true;
  state.lastFrame = 0;
  els.playBtn.textContent = "暂停";
  els.statusText.textContent = "滚动中";
  requestAnimationFrame(step);
}

function pause() {
  state.playing = false;
  els.playBtn.textContent = "开始";
  els.statusText.textContent = "已暂停";
}

function reset() {
  setOffset(0);
  setStatus("已回到开头");
}

function jump(seconds) {
  setOffset(state.offset + Number(els.speedRange.value) * seconds);
}

function cancelCountdown() {
  window.clearInterval(state.countdownTimer);
  state.countdownTimer = null;
  els.countdown.hidden = true;
}

function startWithCountdown() {
  if (state.playing) {
    pause();
    return;
  }

  let count = 3;
  els.countdown.hidden = false;
  els.countdown.textContent = count;
  cancelCountdown();
  els.countdown.hidden = false;
  els.countdown.textContent = count;
  state.countdownTimer = window.setInterval(() => {
    count -= 1;
    if (count <= 0) {
      cancelCountdown();
      play();
      return;
    }
    els.countdown.textContent = count;
  }, 700);
}

function isStageDragIgnoredTarget(target) {
  return Boolean(target.closest("button, input, textarea, select, label, .present-settings, .focus-guide"));
}

function beginStageDrag(event) {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  if (isStageDragIgnoredTarget(event.target)) return;

  state.stageDrag = {
    pointerId: event.pointerId,
    startY: event.clientY,
    startOffset: state.offset,
    moved: false,
  };
  els.stage.setPointerCapture(event.pointerId);
  els.stage.classList.add("dragging");
  event.preventDefault();
}

function moveStageDrag(event) {
  const drag = state.stageDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;

  const deltaY = event.clientY - drag.startY;
  if (Math.abs(deltaY) <= 3 && !drag.moved) return;
  if (!drag.moved) {
    pause();
    cancelCountdown();
    drag.moved = true;
  }
  setOffset(drag.startOffset - deltaY);
  setProgressStatus();
  event.preventDefault();
}

function endStageDrag(event) {
  const drag = state.stageDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;

  if (els.stage.hasPointerCapture(event.pointerId)) {
    els.stage.releasePointerCapture(event.pointerId);
  }
  els.stage.classList.remove("dragging");
  state.stageDrag = null;
  if (drag.moved) setProgressStatus();
}

function beginProgressDrag(event) {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  if (state.playing) pause();
  cancelCountdown();
  els.progressWrap.setPointerCapture(event.pointerId);
  seekToVerticalProgress(event.clientY);
  event.preventDefault();
}

function moveProgressDrag(event) {
  if (!els.progressWrap.hasPointerCapture(event.pointerId)) return;
  seekToVerticalProgress(event.clientY);
  event.preventDefault();
}

function setFocusLineFromClientY(clientY) {
  const rect = els.stage.getBoundingClientRect();
  const raw = ((clientY - rect.top) / rect.height) * 100;
  const value = Math.round(Math.max(20, Math.min(78, raw)));
  els.focusLineRange.value = String(value);
  updateSettings();
  setStatus(`提示线 ${value}%`);
}

function beginFocusLineDrag(event) {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  els.focusGuide.setPointerCapture(event.pointerId);
  els.focusGuide.classList.add("dragging");
  setFocusLineFromClientY(event.clientY);
  event.preventDefault();
  event.stopPropagation();
}

function moveFocusLineDrag(event) {
  if (!els.focusGuide.hasPointerCapture(event.pointerId)) return;
  setFocusLineFromClientY(event.clientY);
  event.preventDefault();
  event.stopPropagation();
}

function endFocusLineDrag(event) {
  if (els.focusGuide.hasPointerCapture(event.pointerId)) {
    els.focusGuide.releasePointerCapture(event.pointerId);
  }
  els.focusGuide.classList.remove("dragging");
  saveSettings();
  event.stopPropagation();
}

async function requestNativeFullscreen() {
  if (window.AndroidBridge && typeof window.AndroidBridge.enterFullscreen === "function") {
    window.AndroidBridge.enterFullscreen();
    return;
  }

  if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) {
    return;
  }

  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return;
  }

  const request = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
  if (request) {
    await request.call(document.documentElement);
  }
}

async function toggleFullscreen() {
  const next = !document.body.classList.contains("presenting");
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  document.body.classList.toggle("presenting", next);
  els.fullscreenBtn.textContent = next ? "退出全屏" : "全屏";
  els.stageFullscreenBtn.textContent = next ? "退出全屏" : "全屏";
  els.presentSettings.hidden = true;
  updateTransform();

  if (next) {
    await requestNativeFullscreen();
    setStatus("已进入全屏");
  } else {
    setStatus("已退出全屏");
  }
}

function bindEvents() {
  els.playBtn.addEventListener("click", startWithCountdown);
  els.resetBtn.addEventListener("click", reset);
  els.rewindBtn.addEventListener("click", () => jump(-10));
  els.forwardBtn.addEventListener("click", () => jump(10));
  els.progressRange.addEventListener("input", () => {
    if (state.playing) pause();
    seekToProgress(els.progressRange.value);
  });
  els.progressWrap.addEventListener("pointerdown", beginProgressDrag);
  els.progressWrap.addEventListener("pointermove", moveProgressDrag);
  els.progressWrap.addEventListener("pointerup", (event) => {
    if (els.progressWrap.hasPointerCapture(event.pointerId)) {
      els.progressWrap.releasePointerCapture(event.pointerId);
    }
  });
  els.progressWrap.addEventListener("pointercancel", (event) => {
    if (els.progressWrap.hasPointerCapture(event.pointerId)) {
      els.progressWrap.releasePointerCapture(event.pointerId);
    }
  });
  els.presentSettingsBtn.addEventListener("click", () => {
    els.presentSettings.hidden = !els.presentSettings.hidden;
  });
  els.stage.addEventListener("pointerdown", beginStageDrag);
  els.stage.addEventListener("pointermove", moveStageDrag);
  els.stage.addEventListener("pointerup", endStageDrag);
  els.stage.addEventListener("pointercancel", endStageDrag);
  els.fullscreenBtn.addEventListener("click", toggleFullscreen);
  els.stageFullscreenBtn.addEventListener("click", toggleFullscreen);
  els.saveScript.addEventListener("click", saveSettings);
  els.importBtn.addEventListener("click", () => {
    if (window.AndroidBridge && typeof window.AndroidBridge.openDocument === "function") {
      window.AndroidBridge.openDocument();
      return;
    }
    if (window.AndroidBridge) {
      setStatus("当前安装包不支持原生导入，请更新 APK");
      return;
    }
    els.fileInput.click();
  });
  els.exportDocx.addEventListener("click", exportAsDocx);
  els.fileInput.addEventListener("change", async () => {
    try {
      await importDocument(els.fileInput.files[0]);
    } catch (error) {
      setStatus(error.message || "导入失败");
    } finally {
      els.fileInput.value = "";
    }
  });
  els.loadSample.addEventListener("click", () => {
    els.scriptInput.value = sampleScript;
    updatePrompt();
    reset();
  });
  els.clearScript.addEventListener("click", () => {
    els.scriptInput.value = "";
    updatePrompt();
    reset();
  });

  els.scriptInput.addEventListener("input", () => {
    updatePrompt();
    saveSettings();
  });
  els.docTitle.addEventListener("input", saveSettings);

  [
    els.speedRange,
    els.fontRange,
    els.lineRange,
    els.marginRange,
    els.focusLineRange,
    els.mirrorToggle,
    els.focusToggle,
    els.remoteToggle,
  ].forEach((control) => {
    control.addEventListener("input", () => {
      updateSettings();
      saveSettings();
    });
  });

  els.presentSpeedRange.addEventListener("input", () => {
    els.speedRange.value = els.presentSpeedRange.value;
    updateSettings();
    saveSettings();
  });
  els.presentFontRange.addEventListener("input", () => {
    els.fontRange.value = els.presentFontRange.value;
    updateSettings();
    saveSettings();
  });
  els.presentFocusLineRange.addEventListener("input", () => {
    els.focusLineRange.value = els.presentFocusLineRange.value;
    updateSettings();
    saveSettings();
  });
  els.focusGuide.addEventListener("pointerdown", beginFocusLineDrag);
  els.focusGuide.addEventListener("pointermove", moveFocusLineDrag);
  els.focusGuide.addEventListener("pointerup", endFocusLineDrag);
  els.focusGuide.addEventListener("pointercancel", endFocusLineDrag);

  window.addEventListener("resize", updateTransform);
  window.addEventListener("keydown", (event) => {
    if (event.code === "Space") {
      event.preventDefault();
      state.playing ? pause() : startWithCountdown();
    }
    if (event.key === "ArrowUp") jump(-5);
    if (event.key === "ArrowDown") jump(5);
    if (event.key === "Home") reset();
  });
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.getRegistrations()
      .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
      .catch(() => {});
  });
}

bindEvents();
loadSettings();
