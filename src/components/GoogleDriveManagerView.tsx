import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  HardDrive,
} from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup, getAuth } from 'firebase/auth';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { ConfirmDialog, EmptyState, KpiCard, Modal, PageHeader, StatusTag } from './ui/Primitives';

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  modifiedTime?: string;
  size?: string;
}

const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
];

export function GoogleDriveManagerView() {
  const {
    profile,
    notify,
    workspaceAccessToken,
    workspaceUserEmail,
    setWorkspaceSession,
    clearWorkspaceSession,
  } = useApp();
  const { terms } = useTenant();

  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New File Modal State
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileContent, setFileContent] = useState('');
  const [selectedLocalFile, setSelectedLocalFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DriveFileItem | null>(null);

  const accessToken = workspaceAccessToken;
  const googleUserEmail = workspaceUserEmail;

  const handleGoogleWorkspaceSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const auth = getAuth();
      const provider = new GoogleAuthProvider();
      for (const scope of DRIVE_SCOPES) {
        provider.addScope(scope);
      }
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Failed to retrieve Google OAuth access token.');
      }
      setWorkspaceSession(credential.accessToken, result.user.email || profile?.email || 'User');
      notify('success', 'Connected to Google Drive successfully.');
      await fetchDriveFiles(credential.accessToken);
    } catch (err: any) {
      console.error('Google Drive OAuth error:', err);
      setErrorMsg(err.message || 'Google sign-in was cancelled or blocked.');
    } finally {
      setLoading(false);
    }
  };

  const fetchDriveFiles = async (token: string, q?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      let url = 'https://www.googleapis.com/drive/v3/files?pageSize=40&fields=files(id,name,mimeType,webViewLink,modifiedTime,size)';
      if (q) {
        url += `&q=${encodeURIComponent(`name contains '${q}'`)}`;
      }
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        if (res.status === 401) {
          clearWorkspaceSession();
          throw new Error('Session expired. Please reconnect your Google account.');
        }
        throw new Error(`Failed to list Google Drive files (${res.status})`);
      }
      const data = await res.json();
      setFiles(data.files || []);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (workspaceAccessToken && files.length === 0) {
      void fetchDriveFiles(workspaceAccessToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceAccessToken]);

  const handleCreateOrUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (!selectedLocalFile && !fileName.trim()) {
      notify('error', 'Select a local file or enter a document name.');
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      if (selectedLocalFile) {
        const finalName = fileName.trim() || selectedLocalFile.name;
        const metadata = {
          name: finalName,
          mimeType: selectedLocalFile.type || 'application/octet-stream',
        };
        form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
        form.append('file', selectedLocalFile);
      } else {
        const metadata = {
          name: fileName.endsWith('.txt') ? fileName.trim() : `${fileName.trim()}.txt`,
          mimeType: 'text/plain',
        };
        form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
        form.append('file', new Blob([fileContent.trim() || 'NG3GRIDX Project Document'], { type: 'text/plain' }));
      }

      const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      });

      if (!res.ok) throw new Error(`Failed to upload file to Google Drive (${res.status})`);

      notify('success', selectedLocalFile ? 'File uploaded to Google Drive.' : 'Document created in Google Drive.');
      setNewFileModalOpen(false);
      setFileName('');
      setFileContent('');
      setSelectedLocalFile(null);
      await fetchDriveFiles(accessToken);
    } catch (err: any) {
      notify('error', err.message || 'Failed to upload file.');
    } finally {
      setUploading(false);
    }
  };

  // MANDATORY USER CONFIRMATION before deleting a file from Google Drive
  const executeDeleteFile = async () => {
    if (!accessToken || !deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setLoading(true);
    try {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${target.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to delete file from Google Drive.');
      notify('success', `Deleted "${target.name}" from Drive.`);
      await fetchDriveFiles(accessToken);
    } catch (err: any) {
      notify('error', err.message || 'Could not delete file.');
    } finally {
      setLoading(false);
    }
  };

  const filteredFiles = files.filter((f) => {
    const q = searchQuery.toLowerCase();
    if (!q) return true;
    return f.name.toLowerCase().includes(q);
  });

  if (!accessToken) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Google Drive Documents"
          subtitle="Connect your Google Workspace Drive to manage project drawings, BOQs, site reports, and contract documents."
        />

        <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-8 shadow-sm text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto shadow-xs">
            <HardDrive className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-display font-bold text-slate-900">
              Connect Google Drive to NG3GRIDX
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
              Securely browse, upload, and organize project documents, blueprints, and evaluation reports directly in your cloud storage with permission from your Google account.
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-900 text-left">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleWorkspaceSignIn()}
            className="w-full h-12 inline-flex items-center justify-center gap-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer shadow-sm"
          >
            <svg className="w-5 h-5 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>{loading ? 'Connecting to Google...' : 'Sign in with Google to Connect Drive'}</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500 pt-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>OAuth access tokens are held securely in memory only.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Google Drive Documents"
        subtitle={`Connected as ${googleUserEmail || profile?.email}`}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchDriveFiles(accessToken)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setNewFileModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Document
            </button>
          </div>
        }
      />

      {errorMsg && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
          {errorMsg}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Drive files by name..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <div className="text-xs text-slate-500 font-mono">
          {filteredFiles.length} file{filteredFiles.length === 1 ? '' : 's'} found
        </div>
      </div>

      {filteredFiles.length === 0 ? (
        <EmptyState
          title="No files found in Google Drive"
          description="Upload your first project document or create a new text note to get started."
          actionLabel="Create Document"
          onAction={() => setNewFileModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="divide-y divide-slate-200">
            {filteredFiles.map((f) => (
              <div key={f.id} className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{f.name}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                      <span className="font-mono">{f.mimeType}</span>
                      <span>•</span>
                      <span>Modified: {f.modifiedTime ? f.modifiedTime.slice(0, 10) : '—'}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {f.webViewLink && (
                    <a
                      href={f.webViewLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(f)}
                    className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    title="Delete file"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New / Upload Document Modal */}
      <Modal
        open={newFileModalOpen}
        title="Upload or Create Document in Google Drive"
        subtitle={`Uploading to ${googleUserEmail || profile?.email}`}
        onClose={() => {
          setNewFileModalOpen(false);
          setSelectedLocalFile(null);
        }}
      >
        <form onSubmit={handleCreateOrUploadFile} className="space-y-4">
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Upload Local File (PDF, Drawing, Image, Doc — Optional)
            </label>
            <input
              type="file"
              onChange={(e) => {
                const picked = e.target.files?.[0] || null;
                setSelectedLocalFile(picked);
                if (picked && !fileName.trim()) {
                  setFileName(picked.name);
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
            />
            {selectedLocalFile && (
              <div className="text-[11px] text-emerald-800 font-medium">
                Ready to upload: {selectedLocalFile.name} ({Math.max(1, Math.round(selectedLocalFile.size / 1024))} KB)
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Document Name *</label>
            <input
              type="text"
              required
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="e.g., Lot-5-Corridor-Survey-Notes.txt"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg font-mono"
            />
          </div>

          {!selectedLocalFile && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Document Content *</label>
              <textarea
                required={!selectedLocalFile}
                rows={6}
                value={fileContent}
                onChange={(e) => setFileContent(e.target.value)}
                placeholder="Enter survey notes, scope requirements, or meeting minutes..."
                className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setNewFileModalOpen(false);
                setSelectedLocalFile(null);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading to Drive...' : selectedLocalFile ? 'Upload File to Drive' : 'Save & Upload to Drive'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete File from Google Drive"
        message={`Are you sure you want to permanently delete "${deleteTarget?.name}" from Google Drive?`}
        confirmLabel="Delete File"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void executeDeleteFile()}
      />
    </div>
  );
}
