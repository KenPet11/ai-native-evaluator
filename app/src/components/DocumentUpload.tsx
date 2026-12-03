"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { signOut, SIGN_IN_EXPIRED_MESSAGE } from "@/lib/sign-in";

interface DocumentUploadProps {
  summary: string;
  onSummaryChange: (summary: string) => void;
  /** The uploaded file's name, saved by the page apart from the answers. */
  fileName: string;
  onFileNameChange: (name: string) => void;
}

const ACCEPTED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

const ACCEPTED_EXTENSIONS = ".pdf,.docx,.pptx,.xlsx";

export default function DocumentUpload({
  summary,
  onSummaryChange,
  fileName,
  onFileNameChange,
}: DocumentUploadProps) {
  const [uploading, setUploading] = useState(false);
  // The file being read, shown while the upload runs.
  const [pendingName, setPendingName] = useState("");
  const [error, setError] = useState("");
  const [signInExpired, setSignInExpired] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    setError("");
    setSignInExpired(false);

    // Validate type
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Supported formats: PDF, DOCX, PPTX, XLSX");
      return;
    }

    // Validate size
    if (file.size > 10 * 1024 * 1024) {
      setError("File must be under 10 MB.");
      return;
    }

    setUploading(true);
    setPendingName(file.name);

    // 60s timeout — document parsing shouldn't take longer than this
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60_000);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const storedCode = localStorage.getItem("accessCode") || "";
      const res = await fetch("/api/parse-document", {
        method: "POST",
        headers: { "x-access-code": storedCode },
        body: formData,
        signal: controller.signal,
      });

      if (res.status === 401) {
        setSignInExpired(true);
        throw new Error(SIGN_IN_EXPIRED_MESSAGE);
      }

      if (!res.ok) {
        let errorMsg = "Upload failed";
        try {
          const errData = await res.json();
          errorMsg = errData.error || errorMsg;
        } catch { /* malformed response */ }
        throw new Error(errorMsg);
      }

      const data = await res.json();
      onSummaryChange(data.summary);
      onFileNameChange(file.name);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Upload timed out. The file may be too large or your connection is slow.");
      } else {
        setError(
          err instanceof Error && err.message !== "Upload failed"
            ? err.message
            : "Could not process this file. Try a different format or continue without it."
        );
      }
    } finally {
      clearTimeout(timeoutId);
      setUploading(false);
      setPendingName("");
      // Lets the same file be chosen again after a failure.
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function handleRemove() {
    onSummaryChange("");
    onFileNameChange("");
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  if (summary) {
    const wordCount = summary.split(/\s+/).length;
    const charCount = summary.length;
    const truncated = summary.includes("[Document truncated");

    return (
      <div className="space-y-2">
        <div className="flex items-center gap-3 px-4 py-3 bg-green-50 border border-green-200 rounded-xl">
          <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center flex-shrink-0">
            <svg aria-hidden="true" className="w-4 h-4 text-green-600" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-green-800 truncate">{fileName || "Document"}</p>
            <p className="text-xs text-green-600">
              {wordCount.toLocaleString()} words extracted ({(charCount / 1000).toFixed(1)}k chars)
              {truncated && " — truncated, consider pasting key sections"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPreview(!showPreview)}
            className="text-xs text-green-600 hover:text-green-800 font-medium"
          >
            {showPreview ? "Hide" : "Preview"}
          </button>
          <button
            type="button"
            onClick={handleRemove}
            className="text-xs text-green-600 hover:text-green-800 font-medium"
          >
            Remove
          </button>
        </div>
        {showPreview && (
          <div className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl">
            <textarea
              value={summary}
              onChange={(e) => onSummaryChange(e.target.value)}
              rows={8}
              className="w-full text-xs text-slate-700 bg-transparent border-none resize-y focus:outline-none leading-relaxed font-mono"
              placeholder="Extracted document text"
            />
            <p className="mt-1 text-xs text-slate-400">You can edit this text to keep only the most relevant sections.</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <label
        className={`flex items-center gap-3 px-4 py-3 border border-dashed rounded-xl cursor-pointer transition-all ${
          uploading
            ? "border-blue-300 bg-blue-50"
            : "border-slate-200 hover:border-blue-300 hover:bg-blue-50/30"
        }`}
      >
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
            uploading ? "bg-blue-100" : "bg-slate-100"
          }`}
        >
          {uploading ? (
            <svg aria-hidden="true" className="w-4 h-4 text-blue-600 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          ) : (
            <svg aria-hidden="true" className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" />
            </svg>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-700">
            {uploading ? `Processing ${pendingName}...` : "Upload a supporting document"}
          </p>
          <p className="text-xs text-slate-500">
            {uploading ? "Extracting relevant content" : "PDF, DOCX, PPTX, or XLSX — optional"}
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
          disabled={uploading}
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
          {signInExpired && (
            <>
              {" "}
              <Link href="/" onClick={() => signOut(localStorage)} className="font-semibold underline">
                Sign in again
              </Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}
