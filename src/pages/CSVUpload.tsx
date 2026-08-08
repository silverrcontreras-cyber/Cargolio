import { useState, useCallback, useRef } from 'react';
import { Upload, FileText, CircleCheck as CheckCircle2, CircleAlert as AlertCircle, X, Download, Table } from 'lucide-react';
import { cn } from '../lib/utils';

interface UploadFile {
  id: string;
  name: string;
  size: string;
  rows: number;
  status: 'uploading' | 'processing' | 'completed' | 'error';
  progress: number;
  errors?: string[];
}

const REQUIRED_COLUMNS = ['tracking_number', 'customer_name', 'pickup_address', 'delivery_address', 'amount', 'status'];

export default function CSVUpload() {
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [previewData, setPreviewData] = useState<string[][] | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }, []);

  function parseCsv(text: string): string[][] {
    // Simple CSV parser supporting quoted fields with commas and escaped quotes
    const rows: string[][] = [];
    let field = '';
    let row: string[] = [];
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { inQuotes = false; }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') { inQuotes = true; }
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && text[i + 1] === '\n') i++;
          row.push(field); field = '';
          if (row.some(c => c.trim() !== '')) rows.push(row);
          row = [];
        } else {
          field += ch;
        }
      }
    }
    if (field !== '' || row.length > 0) { row.push(field); if (row.some(c => c.trim() !== '')) rows.push(row); }
    return rows;
  }

  const processFile = (file: File) => {
    setParseError(null);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newFile: UploadFile = {
      id,
      name: file.name,
      size: (file.size / 1024).toFixed(1) + ' KB',
      rows: 0,
      status: 'uploading',
      progress: 0,
    };
    setFiles((prev) => [newFile, ...prev]);

    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, progress: pct } : f)));
      }
    };
    reader.onload = () => {
      setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, progress: 100, status: 'processing' } : f)));
      try {
        const text = String(reader.result ?? '');
        const parsed = parseCsv(text);
        if (parsed.length === 0) {
          setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'error', errors: ['File appears to be empty.'] } : f)));
          setParseError('File appears to be empty.');
          return;
        }
        const header = parsed[0].map((h) => h.trim().toLowerCase());
        const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
        const errors = missing.length > 0 ? [`Missing required columns: ${missing.join(', ')}`] : undefined;
        const dataRows = parsed.slice(1);
        setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, rows: dataRows.length, status: errors ? 'error' : 'completed', errors } : f)));
        setPreviewData(parsed.slice(0, 51));
      } catch {
        setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'error', errors: ['Failed to parse CSV file.'] } : f)));
        setParseError('Failed to parse CSV file.');
      }
    };
    reader.onerror = () => {
      setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'error', errors: ['Failed to read file.'] } : f)));
      setParseError('Failed to read file.');
    };
    reader.readAsText(file);
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">CSV Upload</h1>
        <p className="text-dark-400 text-sm mt-0.5">Bulk import deliveries, drivers, or customers via CSV</p>
      </div>

      {/* Upload area */}
      <div
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        className={cn(
          'border-2 border-dashed rounded-xl p-8 text-center transition-colors',
          dragActive ? 'border-brand-500 bg-brand-500/5' : 'border-dark-700/50 bg-dark-900'
        )}
      >
        <div className="w-14 h-14 rounded-full bg-brand-500/10 flex items-center justify-center mx-auto mb-4">
          <Upload className="w-7 h-7 text-brand-400" />
        </div>
        <p className="text-white font-medium">Drag and drop your CSV file here</p>
        <p className="text-dark-400 text-sm mt-1">or click to browse files</p>
        <input
          type="file"
          accept=".csv"
          onChange={handleChange}
          className="hidden"
          id="csv-upload"
          ref={fileInputRef}
        />
        <label
          htmlFor="csv-upload"
          className="inline-block mt-4 px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold cursor-pointer hover:bg-brand-400 transition-colors"
        >
          Choose File
        </label>
        <p className="text-dark-500 text-xs mt-3">Supports CSV files up to 10MB</p>
      </div>

      {/* Template download */}
      <div className="flex gap-3">
        <button className="flex items-center gap-2 px-3 py-2 rounded-lg bg-dark-800 text-dark-300 text-sm hover:bg-dark-700 transition-colors">
          <Download className="w-4 h-4" />
          Deliveries Template
        </button>
        <button className="flex items-center gap-2 px-3 py-2 rounded-lg bg-dark-800 text-dark-300 text-sm hover:bg-dark-700 transition-colors">
          <Download className="w-4 h-4" />
          Drivers Template
        </button>
        <button className="flex items-center gap-2 px-3 py-2 rounded-lg bg-dark-800 text-dark-300 text-sm hover:bg-dark-700 transition-colors">
          <Download className="w-4 h-4" />
          Customers Template
        </button>
      </div>

      {parseError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {parseError}
        </div>
      )}

      {/* File list */}
      {files.length > 0 && (
        <div className="bg-dark-900 border border-dark-700/50 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">Uploads</h3>
          {files.map((file) => (
            <div key={file.id} className="p-3 rounded-lg bg-dark-800/50 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <FileText className="w-5 h-5 text-brand-400" />
                  <div>
                    <p className="text-sm text-white font-medium">{file.name}</p>
                    <p className="text-xs text-dark-400">{file.size}{file.rows > 0 ? ` • ${file.rows} rows` : ''}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {file.status === 'completed' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
                  {file.status === 'error' && <AlertCircle className="w-5 h-5 text-red-400" />}
                  {file.status === 'uploading' && <span className="text-xs text-dark-400">{Math.round(file.progress)}%</span>}
                  <button onClick={() => removeFile(file.id)} className="p-1 rounded hover:bg-dark-700 text-dark-400 hover:text-white transition-colors">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {file.status === 'uploading' && (
                <div className="w-full h-1.5 bg-dark-700 rounded-full overflow-hidden">
                  <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${file.progress}%` }} />
                </div>
              )}
              {file.status === 'processing' && (
                <div className="flex items-center gap-2 text-xs text-brand-400">
                  <div className="w-3 h-3 rounded-full border-2 border-brand-500/30 border-t-brand-500 animate-spin" />
                  Processing...
                </div>
              )}
              {file.errors && file.errors.length > 0 && (
                <div className="space-y-1">
                  {file.errors.map((err, idx) => (
                    <p key={idx} className="text-xs text-red-400 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      {err}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Preview */}
      {previewData && previewData.length > 0 && (
        <div className="bg-dark-900 border border-dark-700/50 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Table className="w-4 h-4 text-brand-400" />
              Preview ({previewData.length - 1} rows)
            </h3>
            <button
              onClick={() => setPreviewData(null)}
              className="text-dark-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-dark-700/50">
                  {previewData[0].map((h, i) => (
                    <th key={i} className="px-3 py-2 font-medium text-dark-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewData.slice(1).map((row, i) => (
                  <tr key={i} className="border-b border-dark-700/30 hover:bg-dark-800/50">
                    {row.map((cell, j) => (
                      <td key={j} className="px-3 py-2 text-dark-200">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2 mt-4">
            <button className="px-4 py-2 rounded-lg bg-brand-500 text-dark-950 text-sm font-semibold hover:bg-brand-400 transition-colors">
              Import All
            </button>
            <button
              onClick={() => setPreviewData(null)}
              className="px-4 py-2 rounded-lg bg-dark-700 text-dark-200 text-sm font-medium hover:bg-dark-600 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
