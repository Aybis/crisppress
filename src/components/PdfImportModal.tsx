import React, { useState } from 'react';
import { FileText, X } from 'lucide-react';
import type { PendingPdfImport } from '../types';
import { parsePageRange } from '../utils/pdf';

interface PdfImportModalProps {
  pending: PendingPdfImport;
  onCancel: () => void;
  onConfirm: (file: File, dpi: number, pageNumbers: number[]) => void;
}

export const PdfImportModal: React.FC<PdfImportModalProps> = ({
  pending,
  onCancel,
  onConfirm,
}) => {
  const [dpi, setDpi] = useState(200);
  const [rangeText, setRangeText] = useState(
    pending.numPages > 12 ? '1-10' : `1-${pending.numPages}`
  );

  const selectedPages = parsePageRange(rangeText, pending.numPages);

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-950 truncate">{pending.file.name}</h2>
              <p className="text-xs text-zinc-500">{pending.numPages} pages detected</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
              Pages to Extract &amp; Compress
            </label>
            <input
              type="text"
              value={rangeText}
              onChange={(e) => setRangeText(e.target.value)}
              placeholder="e.g. 1-5, 8, 12 or all"
              className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm font-mono-num focus:outline-none focus:border-blue-500"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Will import <span className="font-semibold text-zinc-800">{selectedPages.length}</span>{' '}
              {selectedPages.length === 1 ? 'page' : 'pages'} (use ranges like{' '}
              <code className="font-mono-num">1-5, 9</code> or <code className="font-mono-num">all</code>)
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
              Render Resolution (DPI)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { val: 150, label: '150 DPI', sub: 'Web / Fast' },
                { val: 200, label: '200 DPI', sub: 'Balanced' },
                { val: 300, label: '300 DPI', sub: 'Print Crisp' },
              ].map((d) => (
                <button
                  key={d.val}
                  type="button"
                  onClick={() => setDpi(d.val)}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    dpi === d.val
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <div className="text-xs font-mono-num font-semibold">{d.label}</div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      dpi === d.val ? 'text-zinc-300' : 'text-zinc-500'
                    }`}
                  >
                    {d.sub}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-zinc-50 border-t border-zinc-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-200/70 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(pending.file, dpi, selectedPages)}
            className="px-4 py-2 rounded-xl bg-[#111318] hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
          >
            Import {selectedPages.length} {selectedPages.length === 1 ? 'Page' : 'Pages'}
          </button>
        </div>
      </div>
    </div>
  );
};
