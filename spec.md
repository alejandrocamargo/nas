# 📁 Python File Sharing Web App — Specification

## 1. Overview

This application is a lightweight, self-hosted Python web server that exposes configurable local folders through a browser-based interface. Users can navigate directories, preview supported files (including media), and download content without authentication.

The focus is on:

* Simplicity
* Clean navigation
* Media playback support
* Easy configuration

---

## 2. Core Features

### 2.1 Folder Sharing

* Configure one or multiple local directories to expose.
* Each folder can be mapped to a public route:

  ```
  /media → /home/user/videos
  /docs → /home/user/documents
  ```
* Read-only access (no upload, edit, or delete).

### 2.2 File Browsing

* Web-based file explorer with:

  * Folder tree navigation
  * Breadcrumb navigation
  * File type icons
  * Sorting (name, size, date)
* Responsive design (desktop + mobile)

### 2.3 File Access

* Users can:

  * View files directly in browser (if supported)
  * Download files
* Proper MIME type handling

### 2.4 Media Playback

* Inline playback support for:

  * Video (MP4, WebM, OGG)
  * Audio (MP3, WAV, OGG)
* HTML5 `<video>` and `<audio>` players
* Streaming support (range requests for large files)

### 2.5 Preview Support

* Text files: rendered in browser
* Images: displayed inline
* PDFs: embedded viewer
* Unsupported files: download only

---

## 3. Technical Architecture

### 3.1 Backend

* Language: Python 3.10+
* Framework options:

  * FastAPI (recommended)
  * Flask (alternative)

### 3.2 File Handling

* Use Python standard libraries:

  * `os`, `pathlib` for filesystem access
* Secure path resolution to prevent directory traversal attacks

### 3.3 HTTP Features

* Static file serving
* Streaming responses for large files
* Support for HTTP Range headers (for video/audio seeking)

---

## 4. Configuration

### 4.1 Config File (YAML or JSON)

Example (`config.yaml`):

```
host: "0.0.0.0"
port: 8000

shared_folders:
  - name: "Videos"
    path: "/home/user/videos"
    route: "/videos"

  - name: "Documents"
    path: "/home/user/docs"
    route: "/docs"
```

### 4.2 Options

* Enable/disable directory listing
* Max file size warning
* Allowed file types (optional restriction)

---

## 5. Security Considerations

* Prevent directory traversal (`..` attacks)
* Restrict access strictly to configured directories
* Optional features:

  * Basic authentication (future)
  * IP allowlist (future)

---

## 6. Frontend UI/UX

### 6.1 Layout

* Clean, minimal interface
* Components:

  * Header (app name, navigation)
  * Sidebar (shared folders)
  * Main content (file list)

### 6.2 Navigation

* Breadcrumb navigation:

  ```
  Home / Videos / Movies
  ```
* Clickable folders
* Back button support

### 6.3 File Display

* Icons based on file type
* File metadata:

  * Name
  * Size
  * Last modified

### 6.4 Media Viewer

* Inline player for video/audio
* Image preview modal or inline display

---

## 7. API Endpoints

### 7.1 List Directory

```
GET /api/list?path=/videos/movies
```

Returns:

```
{
  "folders": [...],
  "files": [...]
}
```

### 7.2 File Access

```
GET /files/{route}/{path}
```

* Streams or downloads file

### 7.3 Preview

```
GET /preview/{route}/{path}
```

* Returns preview-friendly format

---

## 8. Performance Considerations

* Lazy loading for large directories
* Pagination for directories with many files
* Efficient streaming for large media files

---

## 9. Deployment

### 9.1 Local Run

```
python app.py
```

### 9.2 Docker Support (optional)

```
docker run -v /local/folder:/data -p 8000:8000 app
```

---

## 10. Future Enhancements

* Search functionality
* File upload support (authenticated)
* User authentication & permissions
* Thumbnail generation for videos/images
* Dark mode UI
* Progressive Web App (PWA)

---

## 11. Summary

This application provides a simple, fast, and user-friendly way to expose local files over the web. It prioritizes ease of use, media compatibility, and clean navigation while remaining lightweight and extensible.
