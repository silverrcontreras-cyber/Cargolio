import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer } from 'lucide-react';

/**
 * PrintPortal — renders printable content as a direct child of <body>.
 *
 * The @media print rule `body > *:not(.print-portal-root)` hides
 * everything else (including #root). Because this portal mounts directly
 * into document.body it is NOT inside #root, so it survives that rule.
 *
 * pageSize: 'letter' (default), 'a4', '4x6' (thermal label), '4x4', '3x4'
 */

type PageSize = 'letter' | 'a4' | '4x6' | '4x4' | '3x4';

const PAGE_CSS: Record<PageSize, string> = {
  letter: `@page { size: letter; margin: 0; }
    .print-page { width: 8.5in; min-height: 11in; }`,
  a4:     `@page { size: A4; margin: 0; }
    .print-page { width: 210mm; min-height: 297mm; }`,
  '4x6':  `@page { size: 4in 6in; margin: 0; }
    .print-page { width: 4in; height: 6in; }`,
  '4x4':  `@page { size: 4in 4in; margin: 0; }
    .print-page { width: 4in; height: 4in; }`,
  '3x4':  `@page { size: 3in 4in; margin: 0; }
    .print-page { width: 3in; height: 4in; }`,
};

const BASE_PRINT_CSS = `
  @media print {
    body > *:not(.print-portal-root) { display: none !important; }
    .print-portal-root {
      display: block !important;
      position: static !important;
      background: white !important;
    }
    .print-no-print { display: none !important; }
    .print-page {
      page-break-after: always;
      break-after: page;
      box-shadow: none !important;
      margin: 0 !important;
    }
    .print-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
  }
`;

interface PrintPortalProps {
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  landscape?: boolean;
  pageSize?: PageSize;
  extraActions?: React.ReactNode;
}

export default function PrintPortal({
  onClose, title, subtitle, children, landscape, pageSize = 'letter', extraActions,
}: PrintPortalProps) {
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  const pageCss = PAGE_CSS[pageSize] ?? PAGE_CSS.letter;
  const landscapeCss = landscape
    ? `@media print { @page { size: ${pageSize === 'letter' ? 'letter' : pageSize === 'a4' ? 'A4' : pageSize} landscape; margin: 0; } }`
    : '';

  return createPortal(
    <>
      <style>{`@media print { ${pageCss} } ${BASE_PRINT_CSS} ${landscapeCss}`}</style>
      <div className="print-portal-root fixed inset-0 z-[9999] flex flex-col bg-black/70 backdrop-blur-sm">
        {/* Toolbar — hidden during print */}
        <div className="print-no-print flex items-center justify-between px-5 py-3 bg-white border-b border-gray-200 shrink-0">
          <div className="flex items-center gap-3">
            <Printer className="w-4 h-4 text-gray-500" />
            {title && <span className="text-sm font-semibold text-gray-800">{title}</span>}
            {subtitle && <span className="text-xs text-gray-400">{subtitle}</span>}
          </div>
          <div className="flex items-center gap-2">
            {extraActions}
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a3a5c] text-white text-xs font-semibold hover:bg-[#15304d] transition-colors"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable page preview */}
        <div className="flex-1 overflow-y-auto py-6 px-4 space-y-4 bg-[#f0f2f5]">
          {children}
        </div>
      </div>
    </>,
    document.body
  );
}
