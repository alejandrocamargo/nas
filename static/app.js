/**
 * NAS – File Sharing SPA  |  app.js
 *
 * Vanilla JS, no dependencies.
 * Reads window.APP_CONFIG injected by the Jinja2 template.
 */

(function () {
  "use strict";

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  const CONFIG = window.APP_CONFIG || { folders: [], appName: "NAS" };

  /** @type {{ col: 'name'|'size'|'modified', asc: boolean }} */
  const sortState = { col: "name", asc: true };

  /** Current route / subpath – used for sort re-renders without re-fetch */
  let currentData = null;
  let currentRoute = null;
  let currentSubpath = null;

  // Upload state
  let uploadRoute = null;
  let uploadSubpath = null;

  // -------------------------------------------------------------------------
  // DOM refs
  // -------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);

  const elApp        = $("app");
  const elSidebar    = $("sidebar");
  const elFolderList = $("folder-list");
  const elAppName    = $("app-name");
  const elToggle     = $("sidebar-toggle");
  const elBreadcrumb = $("breadcrumb");
  const elContent    = $("content");
  const elFileBrowser= $("file-browser");
  const elFileTbody  = $("file-tbody");
  const elItemCount  = $("item-count");
  const elEmptyState = $("empty-state");
  const elLoading    = $("loading-state");
  const elError      = $("error-state");
  const elErrorMsg   = $("error-message");

  const elSidebarBackdrop  = $("sidebar-backdrop");

  const elUploadInput      = $("upload-input");
  const elUploadBtn        = $("upload-btn");
  const elUploadPanel      = $("upload-panel");
  const elUploadList       = $("upload-list");
  const elUploadPanelClose = $("upload-panel-close");
  const elDropOverlay      = $("drop-overlay");

  const elModal        = $("modal-overlay");
  const elModalTitle   = $("modal-title");
  const elModalBody    = $("modal-body");
  const elModalDownload= $("modal-download-btn");
  const elModalClose   = $("modal-close-btn");

  // -------------------------------------------------------------------------
  // Init
  // -------------------------------------------------------------------------
  function init() {
    elAppName.textContent = CONFIG.appName;
    document.title = CONFIG.appName;

    // Auto-collapse sidebar on mobile
    if (window.innerWidth <= 768) {
      elApp.classList.add("sidebar-collapsed");
      elToggle.setAttribute("aria-expanded", "false");
    }

    renderSidebar();
    bindEvents();
    initUpload();

    // Parse initial URL
    const { route, subpath } = parseUrl(location.pathname);
    if (route) {
      loadDirectory(route, subpath);
    } else {
      showState("empty");
    }
  }

  // -------------------------------------------------------------------------
  // Sidebar
  // -------------------------------------------------------------------------
  function renderSidebar() {
    elFolderList.innerHTML = "";
    CONFIG.folders.forEach((folder) => {
      const li = document.createElement("li");
      li.className = "folder-item";
      li.dataset.route = folder.route;
      li.setAttribute("role", "button");
      li.setAttribute("tabindex", "0");
      li.setAttribute("aria-label", `Browse ${folder.name}`);
      li.innerHTML = `
        <span class="folder-item-icon" aria-hidden="true">📁</span>
        <span class="folder-item-name">${escHtml(folder.name)}</span>
      `;
      li.addEventListener("click", () => navigate(folder.route, ""));
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate(folder.route, "");
        }
      });
      elFolderList.appendChild(li);
    });
  }

  function highlightSidebarItem(route) {
    elFolderList.querySelectorAll(".folder-item").forEach((el) => {
      el.classList.toggle("active", el.dataset.route === route);
    });
  }

  // -------------------------------------------------------------------------
  // Navigation
  // -------------------------------------------------------------------------
  /**
   * Navigate to a route + subpath, push history entry.
   * @param {string} route
   * @param {string} subpath
   */
  function navigate(route, subpath) {
    const url = buildBrowseUrl(route, subpath);
    history.pushState({ route, subpath }, "", url);
    loadDirectory(route, subpath);
    // Close sidebar drawer on mobile after navigating
    if (window.innerWidth <= 768) {
      elApp.classList.add("sidebar-collapsed");
      elToggle.setAttribute("aria-expanded", "false");
    }
  }

  function buildBrowseUrl(route, subpath) {
    const parts = ["", "browse", route];
    if (subpath) parts.push(...subpath.split("/").filter(Boolean));
    return parts.join("/");
  }

  /** Parse /browse/routeName/sub/path → { route, subpath } */
  function parseUrl(pathname) {
    const m = pathname.match(/^\/browse\/([^/]+)(\/(.*))?$/);
    if (!m) return { route: null, subpath: "" };
    return { route: m[1], subpath: m[3] || "" };
  }

  // -------------------------------------------------------------------------
  // Directory loading
  // -------------------------------------------------------------------------
  async function loadDirectory(route, subpath) {
    currentRoute  = route;
    currentSubpath = subpath;
    currentData   = null;
    uploadRoute   = route;
    uploadSubpath = subpath;

    highlightSidebarItem(route);
    showState("loading");

    const params = new URLSearchParams({ route });
    if (subpath) params.set("subpath", subpath);

    try {
      const resp = await fetch(`/api/list?${params}`);
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body.detail || `HTTP ${resp.status}`);
      }
      const data = await resp.json();
      currentData = data;
      renderFiles(data, route, subpath);
    } catch (err) {
      showState("error", err.message);
    }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  function renderFiles(data, route, subpath) {
    buildBreadcrumbs(route, subpath || "");
    showState("browser");

    const sorted = sortData(data);
    const total  = sorted.length;
    elItemCount.textContent = `${total} item${total !== 1 ? "s" : ""}`;

    elFileTbody.innerHTML = "";

    if (total === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td colspan="4" style="text-align:center;color:var(--text-muted);padding:32px;">
        This folder is empty.
      </td>`;
      elFileTbody.appendChild(tr);
      return;
    }

    sorted.forEach((item) => {
      const tr = buildRow(item, route, subpath);
      elFileTbody.appendChild(tr);
    });
  }

  function buildRow(item, route, subpath) {
    const tr = document.createElement("tr");

    const icon = fileIcon(item.is_dir, item.mime);
    const itemSubpath = subpath
      ? `${subpath.replace(/\/$/, "")}/${item.name}`
      : item.name;

    // Name cell
    const tdName = document.createElement("td");
    tdName.style.width = "100%";
    const nameDiv = document.createElement("div");
    nameDiv.className = "td-name";
    nameDiv.innerHTML = `
      <span class="file-icon" aria-hidden="true">${icon}</span>
      <span class="file-name">${escHtml(item.name)}</span>
    `;
    tdName.appendChild(nameDiv);

    // Size cell
    const tdSize = document.createElement("td");
    tdSize.className = "td-size";
    tdSize.textContent = item.is_dir ? "—" : item.size_human;

    // Modified cell
    const tdMod = document.createElement("td");
    tdMod.className = "td-modified";
    tdMod.textContent = item.modified_human;

    // Actions cell
    const tdAct = document.createElement("td");
    tdAct.className = "td-actions";

    if (!item.is_dir) {
      const fileUrl = buildFileUrl(route, itemSubpath);
      const dlBtn = document.createElement("button");
      dlBtn.className = "action-btn";
      dlBtn.title = "Download";
      dlBtn.innerHTML = "⬇";
      dlBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        triggerDownload(fileUrl, item.name);
      });
      tdAct.appendChild(dlBtn);
    }

    tr.appendChild(tdName);
    tr.appendChild(tdSize);
    tr.appendChild(tdMod);
    tr.appendChild(tdAct);

    // Row click
    tr.addEventListener("click", () => {
      if (item.is_dir) {
        navigate(route, itemSubpath);
      } else {
        openFile(route, itemSubpath, item.name, item.mime);
      }
    });

    // Keyboard
    tr.setAttribute("tabindex", "0");
    tr.setAttribute("role", "row");
    tr.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        tr.click();
      }
    });

    return tr;
  }

  // -------------------------------------------------------------------------
  // Breadcrumbs
  // -------------------------------------------------------------------------
  function buildBreadcrumbs(route, subpath) {
    elBreadcrumb.innerHTML = "";

    // "Home" link
    const homeLink = makeBreadcrumbItem("Home", null, () => showState("empty"));
    elBreadcrumb.appendChild(homeLink);

    const folderConfig = CONFIG.folders.find((f) => f.route === route);
    const folderName = folderConfig ? folderConfig.name : route;

    addSep();

    const segments = subpath ? subpath.split("/").filter(Boolean) : [];

    if (segments.length === 0) {
      const folderItem = makeBreadcrumbItem(folderName, null, null, true);
      elBreadcrumb.appendChild(folderItem);
    } else {
      const folderItem = makeBreadcrumbItem(folderName, null, () => navigate(route, ""));
      elBreadcrumb.appendChild(folderItem);

      segments.forEach((seg, idx) => {
        addSep();
        const isCurrent = idx === segments.length - 1;
        const segSubpath = segments.slice(0, idx + 1).join("/");
        const item = makeBreadcrumbItem(
          seg,
          null,
          isCurrent ? null : () => navigate(route, segSubpath),
          isCurrent
        );
        elBreadcrumb.appendChild(item);
      });
    }

    function addSep() {
      const sep = document.createElement("span");
      sep.className = "breadcrumb-sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "/";
      elBreadcrumb.appendChild(sep);
    }
  }

  function makeBreadcrumbItem(label, href, onClick, isCurrent = false) {
    const el = document.createElement(onClick || href ? "a" : "span");
    el.className = "breadcrumb-item" + (isCurrent ? " current" : "");
    el.textContent = label;
    if (href) el.href = href;
    if (onClick) {
      el.href = "#";
      el.addEventListener("click", (e) => { e.preventDefault(); onClick(); });
    }
    if (isCurrent) el.setAttribute("aria-current", "page");
    return el;
  }

  // -------------------------------------------------------------------------
  // File opening / preview
  // -------------------------------------------------------------------------
  function openFile(route, subpath, filename, mime) {
    const fileUrl = buildFileUrl(route, subpath);
    const downloadUrl = `${fileUrl}?download=1`;

    if (!mime) mime = "application/octet-stream";

    if (mime.startsWith("video/")) {
      const el = document.createElement("video");
      el.controls = true;
      el.autoplay = false;
      el.preload = "metadata";
      el.src = fileUrl;
      showModal(el, filename, downloadUrl);

    } else if (mime.startsWith("audio/")) {
      const el = document.createElement("audio");
      el.controls = true;
      el.src = fileUrl;
      showModal(el, filename, downloadUrl);

    } else if (mime.startsWith("image/")) {
      const el = document.createElement("img");
      el.src = fileUrl;
      el.alt = filename;
      showModal(el, filename, downloadUrl);

    } else if (mime.startsWith("text/") || mime === "application/json" || mime === "application/xml") {
      // Fetch text and display
      const pre = document.createElement("pre");
      pre.textContent = "Loading…";
      showModal(pre, filename, downloadUrl);

      fetch(fileUrl)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        })
        .then((text) => {
          pre.textContent = text;
        })
        .catch((err) => {
          pre.textContent = `Error loading file: ${err.message}`;
        });

    } else if (mime === "application/pdf") {
      const iframe = document.createElement("iframe");
      iframe.src = fileUrl;
      iframe.title = filename;
      showModal(iframe, filename, downloadUrl);

    } else {
      // Trigger download for unknown types
      triggerDownload(downloadUrl, filename);
    }
  }

  function buildFileUrl(route, subpath) {
    const parts = [route, ...subpath.split("/").filter(Boolean)];
    return "/files/" + parts.map(encodeURIComponent).join("/");
  }

  function triggerDownload(url, filename) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  // -------------------------------------------------------------------------
  // Modal
  // -------------------------------------------------------------------------
  function showModal(contentEl, title, downloadUrl) {
    elModalTitle.textContent = title;
    elModalBody.innerHTML   = "";
    elModalBody.appendChild(contentEl);

    elModalDownload.href     = downloadUrl;
    elModalDownload.download = title;

    elModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    elModalClose.focus();
  }

  function closeModal() {
    elModal.classList.add("hidden");
    document.body.style.overflow = "";

    // Stop media playback
    elModalBody.querySelectorAll("video, audio").forEach((el) => {
      el.pause();
      el.src = "";
    });
    elModalBody.querySelectorAll("iframe").forEach((el) => {
      el.src = "";
    });
    elModalBody.innerHTML = "";
  }

  // -------------------------------------------------------------------------
  // Sorting
  // -------------------------------------------------------------------------
  function sortData(data) {
    const dirs  = [...(data.folders || [])];
    const files = [...(data.files   || [])];

    const comparator = makeComparator(sortState.col, sortState.asc);
    dirs.sort(comparator);
    files.sort(comparator);

    // Always dirs first, then files
    return [...dirs, ...files];
  }

  function makeComparator(col, asc) {
    return (a, b) => {
      let va, vb;
      if (col === "name") {
        va = a.name.toLowerCase();
        vb = b.name.toLowerCase();
      } else if (col === "size") {
        va = a.size || 0;
        vb = b.size || 0;
      } else if (col === "modified") {
        va = a.modified || 0;
        vb = b.modified || 0;
      } else {
        va = a.name.toLowerCase();
        vb = b.name.toLowerCase();
      }
      if (va < vb) return asc ? -1 : 1;
      if (va > vb) return asc ? 1 : -1;
      return 0;
    };
  }

  function bindSortHeaders() {
    ["th-name", "th-size", "th-modified"].forEach((id) => {
      const th = $(id);
      if (!th) return;
      th.addEventListener("click", () => onSortClick(th));
      th.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSortClick(th);
        }
      });
    });
  }

  function onSortClick(th) {
    const col = th.dataset.col;
    if (sortState.col === col) {
      sortState.asc = !sortState.asc;
    } else {
      sortState.col = col;
      sortState.asc = true;
    }
    updateSortHeaders();
    if (currentData) {
      renderFiles(currentData, currentRoute, currentSubpath);
    }
  }

  function updateSortHeaders() {
    ["th-name", "th-size", "th-modified"].forEach((id) => {
      const th = $(id);
      if (!th) return;
      const isActive = th.dataset.col === sortState.col;
      th.classList.toggle("sort-active", isActive);
      const icon = th.querySelector(".sort-icon");
      if (icon) {
        icon.textContent = isActive ? (sortState.asc ? "▲" : "▼") : "";
      }
      th.setAttribute("aria-sort", isActive ? (sortState.asc ? "ascending" : "descending") : "none");
    });
  }

  // -------------------------------------------------------------------------
  // UI State helpers
  // -------------------------------------------------------------------------
  function showState(state, msg) {
    elEmptyState.classList.add("hidden");
    elLoading.classList.add("hidden");
    elError.classList.add("hidden");
    elFileBrowser.classList.add("hidden");

    if (state === "empty") {
      elEmptyState.classList.remove("hidden");
    } else if (state === "loading") {
      elLoading.classList.remove("hidden");
      elBreadcrumb.innerHTML = "";
    } else if (state === "error") {
      elError.classList.remove("hidden");
      elErrorMsg.textContent = msg || "An unknown error occurred.";
    } else if (state === "browser") {
      elFileBrowser.classList.remove("hidden");
    }
  }

  // -------------------------------------------------------------------------
  // File type icons
  // -------------------------------------------------------------------------
  function fileIcon(isDir, mime) {
    if (isDir) return "📁";
    if (!mime) return "📎";
    if (mime.startsWith("video/"))       return "🎬";
    if (mime.startsWith("audio/"))       return "🎵";
    if (mime.startsWith("image/"))       return "🖼️";
    if (mime === "application/pdf")      return "📄";
    if (mime.startsWith("text/"))        return "📝";
    if (mime === "application/json")     return "📝";
    if (mime === "application/xml")      return "📝";
    const archives = [
      "application/zip",
      "application/x-tar",
      "application/x-gzip",
      "application/gzip",
      "application/x-bzip2",
      "application/x-7z-compressed",
      "application/x-rar-compressed",
      "application/vnd.rar",
      "application/x-zip-compressed",
    ];
    if (archives.includes(mime))         return "📦";
    return "📎";
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------
  function bindEvents() {
    // Sidebar toggle
    elToggle.addEventListener("click", () => {
      const collapsed = elApp.classList.toggle("sidebar-collapsed");
      elToggle.setAttribute("aria-expanded", String(!collapsed));
    });

    // Backdrop closes sidebar on mobile
    elSidebarBackdrop.addEventListener("click", () => {
      elApp.classList.add("sidebar-collapsed");
      elToggle.setAttribute("aria-expanded", "false");
    });

    // Sort headers
    bindSortHeaders();

    // Modal close
    elModalClose.addEventListener("click", closeModal);

    elModal.addEventListener("click", (e) => {
      if (e.target === elModal) closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !elModal.classList.contains("hidden")) {
        closeModal();
      }
    });

    // Browser back / forward
    window.addEventListener("popstate", (e) => {
      if (e.state && e.state.route) {
        loadDirectory(e.state.route, e.state.subpath || "");
      } else {
        const { route, subpath } = parseUrl(location.pathname);
        if (route) {
          loadDirectory(route, subpath);
        } else {
          currentRoute  = null;
          currentSubpath = null;
          currentData   = null;
          showState("empty");
          elBreadcrumb.innerHTML = "";
          highlightSidebarItem(null);
        }
      }
    });
  }

  // -------------------------------------------------------------------------
  // Utility
  // -------------------------------------------------------------------------
  function escHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // -------------------------------------------------------------------------
  // Upload
  // -------------------------------------------------------------------------

  function initUpload() {
    elUploadBtn.addEventListener("click", () => elUploadInput.click());

    elUploadInput.addEventListener("change", () => {
      if (elUploadInput.files.length > 0) {
        handleFiles(Array.from(elUploadInput.files));
        elUploadInput.value = "";
      }
    });

    elUploadPanelClose.addEventListener("click", () => {
      elUploadPanel.classList.add("hidden");
    });

    // Drag-and-drop on the content area
    const content = $("content");

    content.addEventListener("dragover", (e) => {
      if (!uploadRoute) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      content.classList.add("drop-active");
    });

    content.addEventListener("dragleave", (e) => {
      if (!content.contains(e.relatedTarget)) {
        content.classList.remove("drop-active");
      }
    });

    content.addEventListener("drop", (e) => {
      e.preventDefault();
      content.classList.remove("drop-active");
      if (!uploadRoute) return;
      const files = Array.from(e.dataTransfer.files).filter((f) => f.size > 0);
      if (files.length > 0) handleFiles(files);
    });
  }

  function handleFiles(files) {
    if (!uploadRoute) return;
    files.forEach((file) => uploadFile(uploadRoute, uploadSubpath || "", file));
  }

  function uploadFile(route, subpath, file) {
    elUploadPanel.classList.remove("hidden");

    const li = document.createElement("li");
    li.className = "upload-item";
    li.innerHTML = `
      <span class="upload-item-icon">📄</span>
      <div class="upload-item-info">
        <span class="upload-item-name">${escHtml(file.name)}</span>
        <div class="upload-progress-bar"><div class="upload-progress-fill"></div></div>
      </div>
      <span class="upload-item-status">0%</span>
    `;
    elUploadList.appendChild(li);
    elUploadList.scrollTop = elUploadList.scrollHeight;

    const progressFill = li.querySelector(".upload-progress-fill");
    const statusSpan   = li.querySelector(".upload-item-status");

    const formData = new FormData();
    formData.append("files", file);

    const params = new URLSearchParams({ route });
    if (subpath) params.set("subpath", subpath);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/upload?${params}`);

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        progressFill.style.width = pct + "%";
        statusSpan.textContent = pct + "%";
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        progressFill.style.width = "100%";
        progressFill.style.background = "var(--success)";
        statusSpan.textContent = "✓";
        li.classList.add("upload-done");
        // Refresh only if still viewing the same directory
        if (currentRoute === route && (currentSubpath || "") === subpath) {
          loadDirectory(route, subpath);
        }
      } else {
        statusSpan.textContent = "✗";
        li.classList.add("upload-error");
        progressFill.style.background = "var(--danger)";
      }
    });

    xhr.addEventListener("error", () => {
      statusSpan.textContent = "✗";
      li.classList.add("upload-error");
      progressFill.style.background = "var(--danger)";
    });

    xhr.send(formData);
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
