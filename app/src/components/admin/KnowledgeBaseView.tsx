"use client";

// The knowledge base: the sources the report draws chapter passages from.

import { useEffect, useState } from "react";

interface KnowledgeSourceRow {
  id: string;
  title: string;
  source_type: "file" | "url";
  author: string | null;
  published_date: string | null;
  url: string | null;
  file_name: string | null;
  chunk_count: number;
  created_at: string;
}

export default function KnowledgeBaseView() {
  const [sources, setSources] = useState<KnowledgeSourceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");
  const [mode, setMode] = useState<"file" | "url" | "text">("file");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [publishedDate, setPublishedDate] = useState("");
  const [url, setUrl] = useState("");
  const [pastedText, setPastedText] = useState("");

  useEffect(() => {
    loadSources();
  }, []);

  function loadSources() {
    const code = localStorage.getItem("accessCode") || "";
    fetch("/api/admin/knowledge", { headers: { "x-access-code": code } })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((d) => setSources(d.sources || []))
      .catch((err) => setFetchError(err.message))
      .finally(() => setLoading(false));
  }

  async function handleFileUpload(e: React.FormEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const fileInput = form.querySelector<HTMLInputElement>('input[type="file"]');
    const file = fileInput?.files?.[0];
    if (!file || !title) return;

    setUploading(true);
    setUploadError("");
    setUploadSuccess("");

    try {
      const code = localStorage.getItem("accessCode") || "";

      // Step 1: Get a signed upload URL from Supabase Storage
      const urlRes = await fetch("/api/admin/knowledge/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-access-code": code },
        body: JSON.stringify({ fileName: file.name, contentType: file.type }),
      });
      if (!urlRes.ok) {
        const d = await urlRes.json().catch(() => ({}));
        throw new Error(`Step 1 failed: ${d.error || `HTTP ${urlRes.status}`}`);
      }
      const { signedUrl, storagePath } = await urlRes.json();

      // Step 2: Upload file directly to Supabase Storage (bypasses Vercel size limit)
      const uploadRes = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!uploadRes.ok) {
        const uploadText = await uploadRes.text().catch(() => "");
        throw new Error(`Step 2 failed: upload to storage returned HTTP ${uploadRes.status}. ${uploadText.slice(0, 200)}`);
      }

      // Step 3: Tell the server to process the uploaded file
      const res = await fetch("/api/admin/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-access-code": code },
        body: JSON.stringify({ storagePath, title, author, publishedDate, fileName: file.name }),
      });

      if (!res.ok) {
        let errMsg = `Step 3 failed: HTTP ${res.status}`;
        try { const d = await res.json(); errMsg = `Step 3 failed: ${d.error || `HTTP ${res.status}`}`; } catch { /* non-JSON */ }
        throw new Error(errMsg);
      }
      const data = await res.json();

      setUploadSuccess(`Ingested "${title}" — ${data.chunkCount} chunks created`);
      setTitle("");
      setAuthor("");
      setPublishedDate("");
      form.reset();
      loadSources();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url || !title) return;

    setUploading(true);
    setUploadError("");
    setUploadSuccess("");

    try {
      const code = localStorage.getItem("accessCode") || "";
      const res = await fetch("/api/admin/knowledge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-access-code": code,
        },
        body: JSON.stringify({ url, title, author, publishedDate }),
      });

      if (!res.ok) {
        let errMsg = `HTTP ${res.status}`;
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch { /* non-JSON response */ }
        throw new Error(errMsg);
      }
      const data = await res.json();

      setUploadSuccess(`Ingested "${title}" — ${data.chunkCount} chunks created`);
      setTitle("");
      setAuthor("");
      setPublishedDate("");
      setUrl("");
      loadSources();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Ingestion failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pastedText || !title) return;

    setUploading(true);
    setUploadError("");
    setUploadSuccess("");

    try {
      const code = localStorage.getItem("accessCode") || "";
      const res = await fetch("/api/admin/knowledge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-access-code": code,
        },
        body: JSON.stringify({ pastedText, title, author, publishedDate, url: url || undefined }),
      });

      if (!res.ok) {
        let errMsg = `HTTP ${res.status}`;
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch { /* non-JSON response */ }
        throw new Error(errMsg);
      }
      const data = await res.json();

      setUploadSuccess(`Ingested "${title}" — ${data.chunkCount} chunks created`);
      setTitle("");
      setAuthor("");
      setPublishedDate("");
      setUrl("");
      setPastedText("");
      loadSources();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Ingestion failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(sourceId: string, sourceTitle: string) {
    if (!confirm(`Delete "${sourceTitle}" and all its chunks?`)) return;

    const code = localStorage.getItem("accessCode") || "";
    try {
      const res = await fetch("/api/admin/knowledge", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-access-code": code,
        },
        body: JSON.stringify({ sourceId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSources((prev) => prev.filter((s) => s.id !== sourceId));
    } catch (err) {
      alert(`Failed to delete: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  function handleReprocess(source: { id: string; title: string; source_type: string; url: string | null; author: string | null; published_date: string | null; file_name: string | null }) {
    // Pre-fill the form with existing metadata, switch to file mode, and delete the old source
    setMode("file");
    setTitle(source.title);
    setAuthor(source.author || "");
    setPublishedDate(source.published_date || "");
    setUrl(source.url || "");
    setUploadSuccess("");
    setUploadError("");

    // Delete old source so the re-upload replaces it
    const code = localStorage.getItem("accessCode") || "";
    fetch("/api/admin/knowledge", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", "x-access-code": code },
      body: JSON.stringify({ sourceId: source.id }),
    }).then((res) => {
      if (res.ok) {
        setSources((prev) => prev.filter((s) => s.id !== source.id));
        setUploadSuccess(`Deleted old "${source.title}" — now re-upload the file below.`);
      }
    }).catch(() => {});

    // Scroll to the form
    document.querySelector("h2")?.scrollIntoView({ behavior: "smooth" });
  }

  const totalChunks = sources.reduce((sum, s) => sum + s.chunk_count, 0);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-12 shadow-sm text-center">
        <div className="w-8 h-8 border-2 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate-500">Loading knowledge base...</p>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-12 shadow-sm text-center">
        <p className="text-red-600">Failed to load: {fetchError}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-1">Knowledge Base</h2>
        <p className="text-sm text-slate-500">
          {sources.length} source{sources.length !== 1 ? "s" : ""} — {totalChunks} total chunks.
          Chunks are retrieved via hybrid search (vector + full-text) and ranked by reciprocal rank fusion.
        </p>
      </div>

      {/* Upload form */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">Add Source</h2>

        {/* Mode toggle */}
        <div className="flex gap-1 bg-slate-100 rounded-lg p-1 mb-4 w-fit">
          <button
            onClick={() => setMode("file")}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
              mode === "file" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            Upload File
          </button>
          <button
            onClick={() => setMode("url")}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
              mode === "url" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            Add URL
          </button>
          <button
            onClick={() => setMode("text")}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
              mode === "text" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            Paste Text
          </button>
        </div>

        <form onSubmit={mode === "file" ? handleFileUpload : mode === "url" ? handleUrlSubmit : handleTextSubmit} className="space-y-3">
          {mode === "url" && (
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/article"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          )}
          {mode === "text" && (
            <>
              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste the article or document text here..."
                rows={6}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                required
              />
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Source URL (optional) — for citation"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </>
          )}
          {mode === "file" && (
            <input
              type="file"
              accept=".pdf,.docx,.pptx,.xlsx,.txt,.md"
              className="w-full text-sm text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              required
            />
          )}
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Source title (required) — e.g., McKinsey 2025 AI Adoption Report"
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
          />
          <div className="flex gap-3">
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Author / organization"
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="text"
              value={publishedDate}
              onChange={(e) => setPublishedDate(e.target.value)}
              placeholder="Published date (e.g., 2025-03)"
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            type="submit"
            disabled={uploading || !title || (mode === "url" && !url) || (mode === "text" && !pastedText)}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {uploading ? "Processing..." : mode === "file" ? "Upload & Ingest" : mode === "url" ? "Fetch & Ingest" : "Ingest Text"}
          </button>
        </form>

        {uploadError && (
          <p className="mt-3 text-sm text-red-600">{uploadError}</p>
        )}
        {uploadSuccess && (
          <p className="mt-3 text-sm text-emerald-600">{uploadSuccess}</p>
        )}
      </div>

      {/* Sources list */}
      {sources.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="text-left py-3 px-4 font-semibold text-slate-700">Source</th>
                <th className="text-left py-3 px-4 font-semibold text-slate-700">Type</th>
                <th className="text-center py-3 px-4 font-semibold text-slate-700">Chunks</th>
                <th className="text-left py-3 px-4 font-semibold text-slate-700">Added</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {sources.map((source) => (
                <tr key={source.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div>
                      <p className="font-medium text-slate-900">{source.title}</p>
                      <p className="text-xs text-slate-500">
                        {source.author && `${source.author} — `}
                        {source.published_date || ""}
                        {source.url && (
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 text-blue-600 hover:text-blue-800"
                          >
                            Link
                          </a>
                        )}
                      </p>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                      source.source_type === "url"
                        ? "bg-blue-50 text-blue-700"
                        : "bg-slate-100 text-slate-700"
                    }`}>
                      {source.source_type === "url" ? "URL" : source.file_name?.split(".").pop()?.toUpperCase() || "FILE"}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center font-medium text-slate-900">{source.chunk_count}</td>
                  <td className="py-3 px-4 text-slate-500">
                    {new Date(source.created_at).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-right space-x-3">
                    <button
                      onClick={() => handleReprocess(source)}
                      className="text-xs text-blue-500 hover:text-blue-700 font-medium"
                    >
                      Reprocess
                    </button>
                    <button
                      onClick={() => handleDelete(source.id, source.title)}
                      className="text-xs text-red-500 hover:text-red-700 font-medium"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sources.length === 0 && (
        <EmptyState message="No sources in the knowledge base yet. Upload a file or add a URL above to get started." />
      )}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-12 shadow-sm text-center">
      <p className="text-slate-500">{message}</p>
    </div>
  );
}
