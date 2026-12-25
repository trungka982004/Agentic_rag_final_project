'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api, {
  apiListDocuments,
  apiUploadDocument,
  apiDeleteDocumentsBulk,
  apiReassignDocument,
  apiFetchBlobUrl,
  buildDocumentPageImageUrl,
  apiListPaperCards,
  apiGetPaperCard,
  apiExtractPaperCard,
  apiUpdatePaperCardDomain,
  extractApiError,
  type DocumentInfo,
} from '@/services/api';
import type { PaperCard } from '@/types';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
} from '@/components/ui';
import {
  AlertTriangle,
  Atom,
  BookmarkPlus,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Sprout,
  Stethoscope,
  Trash2,
  TrendingUp,
  UploadCloud,
  X,
} from 'lucide-react';

const AI_STATUS: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'default' }
> = {
  done: { label: 'Sẵn sàng trích dẫn', variant: 'success' },
  indexing: { label: 'Đang xử lý AI...', variant: 'warning' },
  pending: { label: 'Chờ xử lý', variant: 'default' },
};

// M-15 + Spec §3.1: 8 academic domains with friendly non-IT Vietnamese labels
const DOMAINS = [
  { id: 'it', label: 'Công nghệ thông tin', icon: 'CodeIcon', desc: 'Khoa học máy tính & CNTT' },
  { id: 'medicine', label: 'Y học', icon: 'MedicineIcon', desc: 'Y học lâm sàng & Khoa học sự sống' },
  { id: 'economics', label: 'Kinh tế', icon: 'EconomicsIcon', desc: 'Kinh tế học & Tài chính' },
  { id: 'physics', label: 'Vật lý', icon: 'AtomIcon', desc: 'Vật lý & Khoa học tự nhiên' },
  { id: 'math', label: 'Toán học', icon: 'CalculatorIcon', desc: 'Toán lý thuyết & Ứng dụng' },
  { id: 'law', label: 'Luật học', icon: 'LawIcon', desc: 'Pháp luật & Chính sách' },
  { id: 'agriculture', label: 'Nông nghiệp', icon: 'AgricultureIcon', desc: 'Nông học & Công nghệ thực phẩm' },
  { id: 'electronics', label: 'Điện tử', icon: 'CpuIcon', desc: 'Kỹ thuật điện tử & Vi mạch' },
];

const ROWS_PER_PAGE = 25;

function DomainIcon({ name }: { name: string }) {
  switch (name) {
    case 'CodeIcon':
      return <Code2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'CalculatorIcon':
      return <Calculator className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'AtomIcon':
      return <Atom className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'CpuIcon':
      return <Cpu className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'MedicineIcon':
      return <Stethoscope className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'EconomicsIcon':
      return <TrendingUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'LawIcon':
      return <Scale className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'AgricultureIcon':
      return <Sprout className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
  }
}

interface CustomDomain {
  id: string;
  label: string;
  icon: string;
  desc: string;
}

interface ViewModalState {
  isOpen: boolean;
  docName: string;
  domain: string;
  page: number;
  totalPages: number | null;
  imgLoading: boolean;
  imgError: string | null;
  openingPdf: boolean;
  snippetQuote: string;
  snippetNote: string;
}

const INITIAL_VIEW_MODAL: ViewModalState = {
  isOpen: false,
  docName: '',
  domain: 'it',
  page: 1,
  totalPages: null,
  imgLoading: false,
  imgError: null,
  openingPdf: false,
  snippetQuote: '',
  snippetNote: '',
};

interface PaperCardDrawerState {
  isOpen: boolean;
  doc: DocumentInfo | null;
  domain: string;
  card: PaperCard | null;
  loading: boolean;
  extracting: boolean;
  updatingDomain: string | null;
  error: string | null;
  copiedBibtex: boolean;
  showRawBibtex: boolean;
}

const INITIAL_CARD_DRAWER: PaperCardDrawerState = {
  isOpen: false,
  doc: null,
  domain: 'it',
  card: null,
  loading: false,
  extracting: false,
  updatingDomain: null,
  error: null,
  copiedBibtex: false,
  showRawBibtex: false,
};

function makeCardKey(domain: string, docName: string): string {
  return `${domain.toLowerCase().trim()}::${docName.trim()}`;
}

function formatInTextCitation(card: PaperCard | null, fallbackName: string): string {
  if (!card) return `(${fallbackName.replace(/\.pdf$/i, '')})`;
  const rawAuthors = (card.authors || '').trim();
  const yearStr = card.year ? String(card.year) : 'n.d.';
  if (!rawAuthors) {
    const shortTitle = (card.title || fallbackName.replace(/\.pdf$/i, '')).slice(0, 42);
    return `(${shortTitle}, ${yearStr})`;
  }
  const parts = rawAuthors.split(/,|;| and |&/i).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 2) {
    return `(${parts[0]} và cs., ${yearStr})`;
  }
  if (parts.length === 2) {
    return `(${parts[0]} & ${parts[1]}, ${yearStr})`;
  }
  return `(${parts[0]}, ${yearStr})`;
}

export default function DocumentLibraryPage() {
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [paperCardsMap, setPaperCardsMap] = useState<Record<string, PaperCard>>({});
  const [search, setSearch] = useState(() => {
    if (typeof window === 'undefined') return '';
    const highlightDoc = new URLSearchParams(window.location.search).get('highlight_doc');
    return highlightDoc ? highlightDoc.replace(/\.pdf$/i, '') : '';
  });
  const [selectedDomain, setSelectedDomain] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('active_domain') || 'it';
    }
    return 'it';
  });
  const [filterDomain, setFilterDomain] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const highlightDoc = params.get('highlight_doc');
    if (action === 'add_snippet') {
      return 'Mở bất kỳ tài liệu PDF nào bên dưới để xem trang và lưu trích đoạn nghiên cứu.';
    }
    if (highlightDoc) {
      return `Đang lọc thư viện theo "${highlightDoc}". Bấm tên tài liệu để mở trình xem PDF hoặc xem Thẻ tóm tắt AI.`;
    }
    return null;
  });

  const [customDomains, setCustomDomains] = useState<CustomDomain[]>(() => {
    if (typeof window === 'undefined') return [];
    const saved = localStorage.getItem('custom_domains');
    if (!saved) return [];
    try {
      const parsed: CustomDomain[] = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (c) =>
          c &&
          typeof c.id === 'string' &&
          c.id.trim().length > 0 &&
          !DOMAINS.some((d) => d.id === c.id.toLowerCase())
      );
    } catch {
      return [];
    }
  });
  const [newDomainName, setNewDomainName] = useState('');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<
    { name: string; size: string; status: 'uploading' | 'success' | 'error'; error?: string }[]
  >([]);
  const [dragOverDomain, setDragOverDomain] = useState<string | null>(null);

  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    type: 'single' | 'bulk';
    docId?: string;
    filename?: string;
  }>({
    isOpen: false,
    type: 'single',
  });

  const [viewModal, setViewModal] = useState<ViewModalState>(INITIAL_VIEW_MODAL);
  const [cardDrawer, setCardDrawer] = useState<PaperCardDrawerState>(INITIAL_CARD_DRAWER);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('active_domain', selectedDomain);
    }
  }, [selectedDomain]);

  // Close Paper Card slide-over on Escape
  useEffect(() => {
    if (!cardDrawer.isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCardDrawer(INITIAL_CARD_DRAWER);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardDrawer.isOpen]);

  const syncDiscoveredDomains = useCallback((data: DocumentInfo[]) => {
    const detectedCustoms: CustomDomain[] = [];
    data.forEach((doc) => {
      const domainId = (doc.author || '').toLowerCase().trim();
      if (!domainId) return;
      const isDefault = DOMAINS.some((d) => d.id === domainId);
      const isAlreadyDetected = detectedCustoms.some((d) => d.id === domainId);

      if (!isDefault && !isAlreadyDetected) {
        const rawLabel = doc.author;
        let label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1).toLowerCase();
        label = label.replace(/_/g, ' ');
        detectedCustoms.push({
          id: domainId,
          label,
          icon: 'BookOpenIcon',
          desc: `Chuyên ngành tùy chỉnh: ${label}`,
        });
      }
    });

    if (detectedCustoms.length > 0) {
      setCustomDomains((prev) => {
        const combined = [...prev];
        let changed = false;
        detectedCustoms.forEach((dc) => {
          if (!combined.some((c) => c.id === dc.id)) {
            combined.push(dc);
            changed = true;
          }
        });
        if (changed && typeof window !== 'undefined') {
          localStorage.setItem('custom_domains', JSON.stringify(combined));
        }
        return changed ? combined : prev;
      });
    }
  }, []);

  const indexCards = useCallback((cards: PaperCard[]) => {
    const nextMap: Record<string, PaperCard> = {};
    for (const c of cards) {
      if (c && c.domain && c.doc_name) {
        nextMap[makeCardKey(c.domain, c.doc_name)] = c;
      }
    }
    setPaperCardsMap(nextMap);
  }, []);

  const fetchDocs = useCallback(async () => {
    try {
      setLoading(true);
      const [docsData, cardsData] = await Promise.all([
        apiListDocuments(),
        apiListPaperCards().catch(() => [] as PaperCard[]),
      ]);
      setDocuments(docsData);
      syncDiscoveredDomains(docsData);
      indexCards(cardsData);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, 'Không thể tải danh sách tài liệu.'));
    } finally {
      setLoading(false);
    }
  }, [syncDiscoveredDomains, indexCards]);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [docsData, cardsData] = await Promise.all([
          apiListDocuments(),
          apiListPaperCards().catch(() => [] as PaperCard[]),
        ]);
        if (!active) return;
        setDocuments(docsData);
        syncDiscoveredDomains(docsData);
        indexCards(cardsData);
        setError(null);
      } catch (err) {
        if (active) setError(extractApiError(err, 'Không thể tải danh sách tài liệu.'));
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    const onUploaded = () => {
      void fetchDocs();
    };
    window.addEventListener('document-uploaded', onUploaded);
    return () => {
      active = false;
      window.removeEventListener('document-uploaded', onUploaded);
    };
  }, [fetchDocs, syncDiscoveredDomains, indexCards]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action') === 'add_snippet' || params.get('highlight_doc')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }
  }, []);

  // Fetch X-Total-Pages metadata when opening a document in the real PDF viewer modal
  useEffect(() => {
    if (!viewModal.isOpen || !viewModal.docName || !viewModal.domain) return;
    let active = true;
    api
      .get(
        `/api/documents/${encodeURIComponent(viewModal.domain)}/${encodeURIComponent(viewModal.docName)}/page-image`,
        { params: { page: viewModal.page, dpi: 72 }, responseType: 'blob' }
      )
      .then((res) => {
        if (!active) return;
        const headerVal = res.headers?.['x-total-pages'];
        const parsed = headerVal ? parseInt(String(headerVal), 10) : NaN;
        if (Number.isFinite(parsed) && parsed > 0) {
          setViewModal((prev) => ({ ...prev, totalPages: parsed }));
        }
      })
      .catch(() => {
        // Error state handled by <img> onError
      });
    return () => {
      active = false;
    };
  }, [viewModal.isOpen, viewModal.domain, viewModal.docName, viewModal.page]);

  const getDocDomain = (doc: DocumentInfo): string =>
    (doc.id.includes('::') ? doc.id.split('::')[0] : doc.author || 'it').toLowerCase();

  const openDocumentViewer = (doc: DocumentInfo) => {
    const domain = getDocDomain(doc);
    setViewModal({
      isOpen: true,
      docName: doc.name,
      domain,
      page: 1,
      totalPages: null,
      imgLoading: true,
      imgError: null,
      openingPdf: false,
      snippetQuote: '',
      snippetNote: '',
    });
  };

  const openPaperCardDrawer = async (doc: DocumentInfo) => {
    const domain = getDocDomain(doc);
    const cached = paperCardsMap[makeCardKey(domain, doc.name)] || null;

    setCardDrawer({
      isOpen: true,
      doc,
      domain,
      card: cached,
      loading: !cached,
      extracting: false,
      updatingDomain: null,
      error: null,
      copiedBibtex: false,
      showRawBibtex: false,
    });

    try {
      const fetched = await apiGetPaperCard(domain, doc.name);
      setPaperCardsMap((prev) => ({
        ...prev,
        [makeCardKey(fetched.domain || domain, fetched.doc_name || doc.name)]: fetched,
      }));
      setCardDrawer((prev) =>
        prev.isOpen && prev.doc?.id === doc.id
          ? { ...prev, card: fetched, domain: fetched.domain || domain, loading: false, error: null }
          : prev
      );
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setCardDrawer((prev) =>
        prev.isOpen && prev.doc?.id === doc.id
          ? {
              ...prev,
              loading: false,
              // 404 simply means the Paper Card has not been extracted yet
              error:
                status === 404
                  ? null
                  : extractApiError(err, 'Không thể tải Thẻ tóm tắt bài báo.'),
            }
          : prev
      );
    }
  };

  const handleExtractPaperCard = async (doc: DocumentInfo, domainOverride?: string) => {
    const domain = (domainOverride || getDocDomain(doc)).toLowerCase();
    setCardDrawer((prev) => ({ ...prev, extracting: true, error: null }));
    try {
      const extracted = await apiExtractPaperCard({
        domain,
        doc_name: doc.name,
        force_refresh: true,
      });
      setPaperCardsMap((prev) => ({
        ...prev,
        [makeCardKey(extracted.domain || domain, extracted.doc_name || doc.name)]: extracted,
      }));
      setCardDrawer((prev) => ({
        ...prev,
        card: extracted,
        domain: extracted.domain || domain,
        extracting: false,
        error: null,
      }));
      setSuccessMsg(`Đã trích xuất xong Thẻ tóm tắt (Paper Card) cho "${doc.name}".`);
    } catch (err) {
      setCardDrawer((prev) => ({
        ...prev,
        extracting: false,
        error: extractApiError(err, 'Không thể trích xuất Thẻ tóm tắt AI lúc này.'),
      }));
    }
  };

  const handleOneClickDomainReclassify = async (newDomain: string) => {
    const { doc, card, domain: currentDomain } = cardDrawer;
    if (!doc || newDomain.toLowerCase() === currentDomain.toLowerCase()) return;

    setCardDrawer((prev) => ({ ...prev, updatingDomain: newDomain, error: null }));
    try {
      let updatedCard: PaperCard | null = card;

      if (card?.id) {
        updatedCard = await apiUpdatePaperCardDomain(card.id, newDomain);
      } else {
        await apiReassignDocument(doc.id, newDomain);
      }

      const nextDoc: DocumentInfo = {
        ...doc,
        id: `${newDomain}::${doc.name}`,
        author: newDomain,
      };

      setPaperCardsMap((prev) => {
        const next = { ...prev };
        delete next[makeCardKey(currentDomain, doc.name)];
        if (updatedCard) {
          next[makeCardKey(newDomain, doc.name)] = updatedCard;
        }
        return next;
      });

      setCardDrawer((prev) => ({
        ...prev,
        doc: nextDoc,
        domain: newDomain,
        card: updatedCard,
        updatingDomain: null,
      }));

      const domainLabel = allDomains.find((d) => d.id === newDomain)?.label || newDomain;
      setSuccessMsg(`Đã chuyển "${doc.name}" sang nhãn chuyên ngành "${domainLabel}".`);
      void fetchDocs();
    } catch (err) {
      setCardDrawer((prev) => ({
        ...prev,
        updatingDomain: null,
        error: extractApiError(err, 'Không thể đổi nhãn chuyên ngành cho tài liệu.'),
      }));
    }
  };

  const handleCopyBibtex = async () => {
    const bibtex = cardDrawer.card?.bibtex?.trim();
    if (!bibtex) return;
    try {
      await navigator.clipboard.writeText(bibtex);
      setCardDrawer((prev) => ({ ...prev, copiedBibtex: true }));
      setTimeout(() => {
        setCardDrawer((prev) => ({ ...prev, copiedBibtex: false }));
      }, 2200);
    } catch {
      setCardDrawer((prev) => ({
        ...prev,
        error: 'Trình duyệt không cho phép sao chép tự động. Vui lòng mở mã BibTeX để sao chép thủ công.',
        showRawBibtex: true,
      }));
    }
  };

  const handleOpenRawPdf = async () => {
    if (!viewModal.docName || !viewModal.domain) return;
    setViewModal((prev) => ({ ...prev, openingPdf: true }));
    try {
      const pdfUrl = `/api/documents/${encodeURIComponent(viewModal.domain)}/${encodeURIComponent(viewModal.docName)}/pdf`;
      const blobUrl = await apiFetchBlobUrl(pdfUrl);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err) {
      setViewModal((prev) => ({
        ...prev,
        imgError: extractApiError(err, 'Không thể mở tệp PDF.'),
      }));
    } finally {
      setViewModal((prev) => ({ ...prev, openingPdf: false }));
    }
  };

  const handleSaveSnippetFromViewer = () => {
    const quoteText = viewModal.snippetQuote.trim();
    const noteText = viewModal.snippetNote.trim();
    if (!quoteText && !noteText) {
      setError('Vui lòng nhập trích đoạn hoặc ghi chú trước khi lưu.');
      return;
    }

    const storageKey = 'saved_snippets';
    let existing: Array<{
      id: number;
      source: string;
      author: string;
      quote: string;
      note: string;
      tags: string[];
    }> = [];
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existing = parsed;
      }
    } catch {
      existing = [];
    }

    const domainMeta = allDomains.find((d) => d.id === viewModal.domain);
    const nextSnippet = {
      id: Date.now(),
      source: viewModal.docName,
      author: `${domainMeta?.label || viewModal.domain.toUpperCase()} · Trang ${viewModal.page}`,
      quote: quoteText
        ? `"${quoteText.replace(/^"|"$/g, '')}"`
        : `Trích từ ${viewModal.docName} (tr. ${viewModal.page})`,
      note: noteText || `Ghi chú từ trang ${viewModal.page} của ${viewModal.docName}.`,
      tags: [domainMeta?.label || viewModal.domain],
    };

    try {
      localStorage.setItem(storageKey, JSON.stringify([nextSnippet, ...existing]));
    } catch {
      // ignore quota error
    }

    setSuccessMsg(`Đã lưu trích đoạn từ "${viewModal.docName}" (trang ${viewModal.page}).`);
    setViewModal((prev) => ({ ...prev, snippetQuote: '', snippetNote: '' }));
  };

  const slugify = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .replace(/[^a-z0-9\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_');

  const handleAddDomain = () => {
    const trimmed = newDomainName.trim();
    if (!trimmed) return;
    const id = slugify(trimmed);

    if (!id || !/^[a-z0-9_-]+$/.test(id)) {
      setError('Tên chuyên ngành phải có ít nhất một chữ cái hoặc chữ số (A–Z, 0–9).');
      return;
    }

    if (DOMAINS.some((d) => d.id === id) || customDomains.some((d) => d.id === id)) {
      setError('Nhãn chuyên ngành này đã tồn tại.');
      return;
    }

    const newDomain: CustomDomain = {
      id,
      label: trimmed,
      icon: 'BookOpenIcon',
      desc: `Chuyên ngành tùy chỉnh: ${trimmed}`,
    };

    const updated = [...customDomains, newDomain];
    setCustomDomains(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('custom_domains', JSON.stringify(updated));
    }
    setSelectedDomain(id);
    setNewDomainName('');
    setError(null);
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    setSuccessMsg(null);

    const newQueue = Array.from(files).map((file) => ({
      name: file.name,
      size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
      status: 'uploading' as const,
    }));
    setUploadQueue(newQueue);

    try {
      let successCount = 0;
      const errorReasons: string[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.name.toLowerCase().endsWith('.pdf')) {
          const reason = 'Chỉ hỗ trợ tệp định dạng PDF (.pdf / .PDF)';
          errorReasons.push(`${file.name}: ${reason}`);
          setUploadQueue((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, status: 'error', error: reason } : item
            )
          );
          continue;
        }

        try {
          await apiUploadDocument(file, selectedDomain);
          setUploadQueue((prev) =>
            prev.map((item, idx) => (idx === i ? { ...item, status: 'success' } : item))
          );
          successCount++;
        } catch (err) {
          const reason = extractApiError(err, 'Tải tài liệu lên thất bại.');
          errorReasons.push(`${file.name}: ${reason}`);
          setUploadQueue((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, status: 'error', error: reason } : item
            )
          );
        }
      }

      if (successCount > 0) {
        setSuccessMsg(
          `Đã tải lên ${successCount} tài liệu! Trợ lý AI đang tự động đọc, lập Thẻ tóm tắt (Paper Card) và ghi nhớ vị trí từng câu ở nền.`
        );
        void fetchDocs();
      }
      if (errorReasons.length > 0) {
        setError(errorReasons.join(' | '));
      }
    } catch (err) {
      setError(extractApiError(err, 'Tải tài liệu lên thất bại.'));
    } finally {
      setUploading(false);
      setTimeout(() => {
        setSuccessMsg(null);
        setUploadQueue([]);
      }, 6000);
    }
  };

  const handleSingleDelete = (docId: string, filename: string) => {
    setDeleteModal({
      isOpen: true,
      type: 'single',
      docId,
      filename,
    });
  };

  const handleBulkDelete = () => {
    if (selectedDocIds.length === 0) return;
    setDeleteModal({
      isOpen: true,
      type: 'bulk',
    });
  };

  const handleConfirmDelete = async () => {
    const { type, docId, filename } = deleteModal;
    setDeleteModal((prev) => ({ ...prev, isOpen: false }));

    try {
      setLoading(true);
      setError(null);
      setSuccessMsg(null);
      if (type === 'single' && docId) {
        await apiDeleteDocumentsBulk([docId]);
        setSuccessMsg(`Đã xóa tài liệu "${filename}".`);
      } else if (type === 'bulk') {
        await apiDeleteDocumentsBulk(selectedDocIds);
        setSuccessMsg(`Đã xóa ${selectedDocIds.length} tài liệu đã chọn.`);
        setSelectedDocIds([]);
      }
      await fetchDocs();
    } catch (err) {
      setError(
        extractApiError(
          err,
          type === 'single' ? 'Lỗi khi xóa tài liệu.' : 'Lỗi khi xóa nhiều tài liệu.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploading) return;

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      await handleFileUpload(files);
    }
  };

  const allDomains = useMemo(() => [...DOMAINS, ...customDomains], [customDomains]);

  const sortedAndFiltered = useMemo(() => {
    const q = search.toLowerCase();
    const filtered = documents.filter((d) => {
      const matchesSearch =
        d.name.toLowerCase().includes(q) || d.author.toLowerCase().includes(q);
      const matchesDomain =
        filterDomain === 'all' || d.author.toLowerCase() === filterDomain.toLowerCase();
      return matchesSearch && matchesDomain;
    });

    return [...filtered].sort((a, b) => {
      const parseDate = (dStr: string) => {
        const parts = dStr.split('/');
        if (parts.length === 3) {
          return new Date(
            parseInt(parts[2], 10),
            parseInt(parts[1], 10) - 1,
            parseInt(parts[0], 10)
          ).getTime();
        }
        return 0;
      };
      const dateA = parseDate(a.date);
      const dateB = parseDate(b.date);
      if (dateB !== dateA) return dateB - dateA;
      return (a.size_bytes ?? 0) - (b.size_bytes ?? 0);
    });
  }, [documents, search, filterDomain]);

  // M-15: Paginate 618+ documents cleanly (25 rows/page)
  const totalPages = Math.max(1, Math.ceil(sortedAndFiltered.length / ROWS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const paginatedDocs = useMemo(() => {
    const start = (currentPage - 1) * ROWS_PER_PAGE;
    return sortedAndFiltered.slice(start, start + ROWS_PER_PAGE);
  }, [sortedAndFiltered, currentPage]);

  const pageImageUrl =
    viewModal.isOpen && viewModal.docName && viewModal.domain
      ? buildDocumentPageImageUrl(viewModal.domain, viewModal.docName, viewModal.page, 150)
      : '';

  const allCurrentPageSelected =
    paginatedDocs.length > 0 && paginatedDocs.every((d) => selectedDocIds.includes(d.id));

  const readyCardsCount = Object.keys(paperCardsMap).length;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Thư viện tài liệu
            </h1>
            <Badge variant="secondary" size="sm">
              <Sparkles className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              Trợ lý tiếp nhận thông minh
            </Badge>
          </div>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Tải bài báo PDF để AI tự động phân nhãn chuyên ngành, tạo Thẻ tóm tắt (Paper Card) và
            ghi nhớ vị trí từng câu gốc phục vụ kiểm chứng.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Badge variant="outline" size="md" className="font-mono tabular-nums">
            {documents.length} tài liệu
          </Badge>
          <Badge variant="success" size="md" dot className="font-mono tabular-nums">
            {readyCardsCount} Thẻ tóm tắt AI
          </Badge>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--status-danger)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-4 py-3 text-xs font-medium text-[var(--status-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 2-Column Layout — tuned left rail width so table never clips at 1440px */}
      <div className="grid grid-cols-1 xl:grid-cols-[280px_minmax(0,1fr)] gap-5 items-start">
        {/* LEFT COLUMN: Categories + Upload Control */}
        <div className="flex flex-col gap-5 xl:sticky xl:top-6">
          {/* Domain Selection */}
          <Card padding="md" className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                1. Nhãn chuyên ngành tải lên
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Chọn chuyên ngành hoặc kéo thả bài báo vào nhãn bất kỳ để phân loại lại.
              </p>
            </div>

            <div className="flex flex-col gap-2 max-h-80 overflow-y-auto pr-1">
              {allDomains.map((domain) => {
                const count = documents.filter(
                  (d) => d.author.toLowerCase() === domain.id
                ).length;
                const isActive = selectedDomain === domain.id;
                const isDragOver = dragOverDomain === domain.id;

                return (
                  <div
                    key={domain.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedDomain(domain.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDomain(domain.id);
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (!isActive) setDragOverDomain(domain.id);
                    }}
                    onDragLeave={() => setDragOverDomain(null)}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setDragOverDomain(null);
                      const docId = e.dataTransfer.getData('text/plain');
                      const docName = e.dataTransfer.getData('docName') || 'tài liệu';
                      if (!docId) return;
                      const sourceDomain = docId.split('::')[0];
                      if (sourceDomain.toLowerCase() === domain.id.toLowerCase()) return;

                      try {
                        setLoading(true);
                        setError(null);
                        setSuccessMsg(null);
                        await apiReassignDocument(docId, domain.id);
                        setSuccessMsg(
                          `Đã chuyển tài liệu "${docName}" sang nhãn chuyên ngành "${domain.label}".`
                        );
                        await fetchDocs();
                      } catch (err) {
                        setError(extractApiError(err, 'Lỗi khi chuyển chuyên ngành tài liệu.'));
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className={[
                      'flex items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 cursor-pointer transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                      isDragOver
                        ? 'border-2 border-dashed border-[var(--primary)] bg-[var(--primary-fixed)]/70'
                        : isActive
                          ? 'border-2 border-[var(--primary)] bg-[var(--primary-fixed)]/50'
                          : 'border border-[var(--border-default)] hover:bg-[var(--bg-subtle)]',
                    ].join(' ')}
                  >
                    <div
                      className={[
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)]',
                        isActive
                          ? 'bg-[var(--bg-surface)] text-[var(--secondary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
                      ].join(' ')}
                    >
                      <DomainIcon name={domain.icon} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={[
                          'text-xs font-semibold truncate',
                          isActive ? 'text-[var(--secondary)]' : 'text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {domain.label}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {domain.desc}
                      </div>
                    </div>
                    <Badge
                      variant={isActive ? 'primary' : 'default'}
                      size="sm"
                      className="font-mono tabular-nums shrink-0"
                    >
                      {count}
                    </Badge>
                  </div>
                );
              })}
            </div>

            {/* Add Custom Domain */}
            <div className="pt-3 border-t border-[var(--border-default)] flex items-center gap-2">
              <Input
                size="sm"
                containerClassName="flex-1"
                placeholder="Thêm chuyên ngành mới..."
                value={newDomainName}
                onChange={(e) => setNewDomainName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddDomain();
                }}
              />
              <Button
                variant="primary"
                size="sm"
                onClick={handleAddDomain}
                leftIcon={<Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />}
              >
                Thêm
              </Button>
            </div>
          </Card>

          {/* Upload Area */}
          <Card padding="md" className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              2. Tải bài báo vào:{' '}
              <span className="text-[var(--secondary)] font-bold">
                {allDomains.find((d) => d.id === selectedDomain)?.label || selectedDomain}
              </span>
            </h2>

            <div
              role="button"
              tabIndex={0}
              onDragOver={handleDragOver}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => {
                if (!uploading) {
                  document.getElementById('doc-library-file-input')?.click();
                }
              }}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                  e.preventDefault();
                  document.getElementById('doc-library-file-input')?.click();
                }
              }}
              className={[
                'flex flex-col items-center justify-center gap-2.5 rounded-[var(--radius-md)] border-2 border-dashed p-5 text-center transition-colors min-h-[140px]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                uploading
                  ? 'cursor-not-allowed border-[var(--border-default)] bg-[var(--bg-subtle)] opacity-75'
                  : isDragging
                    ? 'cursor-pointer border-[var(--primary)] bg-[var(--primary-fixed)]/60'
                    : 'cursor-pointer border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--primary)] hover:bg-[var(--bg-subtle)]',
              ].join(' ')}
            >
              <input
                id="doc-library-file-input"
                type="file"
                multiple
                accept=".pdf,.PDF,application/pdf"
                className="hidden"
                onChange={(e) => {
                  void handleFileUpload(e.target.files);
                  e.target.value = '';
                }}
                disabled={uploading}
              />

              <div
                className={[
                  'flex h-10 w-10 items-center justify-center rounded-full',
                  isDragging
                    ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'bg-[var(--primary-fixed)] text-[var(--secondary)]',
                ].join(' ')}
              >
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <UploadCloud className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {uploading ? 'Đang tải và khởi chạy AI...' : 'Kéo thả bài báo PDF hoặc bấm chọn tệp'}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Tự động: Phân chuyên ngành • Tạo Thẻ tóm tắt • Ghi nhớ vị trí từng câu (.pdf/.PDF)
                </div>
              </div>
            </div>
          </Card>

          {/* Upload Queue */}
          {uploadQueue.length > 0 && (
            <Card padding="sm" className="bg-[var(--bg-subtle)] space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                Tiến trình tải lên
              </div>
              <div className="flex flex-col gap-1.5">
                {uploadQueue.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <Badge
                          variant={
                            item.status === 'success'
                              ? 'success'
                              : item.status === 'error'
                                ? 'danger'
                                : 'secondary'
                          }
                          size="sm"
                        >
                          PDF
                        </Badge>
                        <span className="truncate text-[var(--text-primary)]">{item.name}</span>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium">
                        {item.status === 'uploading' && (
                          <span className="inline-flex items-center gap-1 text-[var(--secondary)]">
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            Đang tải...
                          </span>
                        )}
                        {item.status === 'success' && (
                          <span className="text-[var(--status-success)]">Đã nhận</span>
                        )}
                        {item.status === 'error' && (
                          <span className="text-[var(--status-danger)]">Thất bại</span>
                        )}
                      </span>
                    </div>
                    {item.error && (
                      <div className="text-[11px] text-[var(--status-danger)] break-words">
                        {item.error}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* RIGHT COLUMN: Document Library Table */}
        <Card padding="none" className="overflow-hidden min-w-0">
          {/* Header Bar */}
          <div className="p-4 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {selectedDocIds.length > 0 ? (
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Đã chọn{' '}
                    <strong className="font-mono tabular-nums text-[var(--secondary)]">
                      {selectedDocIds.length}
                    </strong>{' '}
                    tài liệu
                  </span>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={handleBulkDelete}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Xóa đã chọn
                  </Button>
                </div>
              ) : (
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Kho bài báo &amp; Thẻ tóm tắt (Paper Card)
                  </h2>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Bấm biểu tượng <Sparkles className="inline h-3 w-3 text-[var(--secondary)]" /> để
                    mở Thẻ tóm tắt AI, đổi chuyên ngành 1 chạm hoặc trích xuất thẻ mới.
                  </p>
                </div>
              )}

              <div className="w-full sm:w-60">
                <Input
                  id="doc-search"
                  size="sm"
                  placeholder="Tìm kiếm bài báo..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                    setSelectedDocIds([]);
                  }}
                  leftElement={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
                />
              </div>
            </div>

            {/* Domain Filter Pills — U-13: flex-wrap so all 8 domains never clip */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Tất cả', count: documents.length },
                ...allDomains.map((d) => ({
                  id: d.id,
                  label: d.label,
                  count: documents.filter((doc) => doc.author.toLowerCase() === d.id).length,
                })),
              ].map((tab) => {
                const isTabActive = filterDomain === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFilterDomain(tab.id);
                      setPage(1);
                      setSelectedDocIds([]);
                    }}
                    className={[
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                      isTabActive
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={[
                        'rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-bold',
                        isTabActive
                          ? 'bg-white/20 text-[var(--on-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
                      ].join(' ')}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs text-left">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                  <th className="w-9 px-2.5 py-2.5 text-center">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả tài liệu trên trang này"
                      checked={allCurrentPageSelected}
                      onChange={(e) => {
                        const pageIds = paginatedDocs.map((d) => d.id);
                        if (e.target.checked) {
                          setSelectedDocIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                        } else {
                          setSelectedDocIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                        }
                      }}
                      className="cursor-pointer accent-[var(--primary)]"
                    />
                  </th>
                  <th className="px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em]">
                    TÊN TÀI LIỆU
                  </th>
                  <th className="px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap">
                    NHÃN CHUYÊN NGÀNH
                  </th>
                  <th className="px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap">
                    NGÀY THÊM
                  </th>
                  <th className="px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap">
                    DUNG LƯỢNG
                  </th>
                  <th className="px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap">
                    TRẠNG THÁI XỬ LÝ
                  </th>
                  <th className="px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap text-right">
                    THAO TÁC
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[var(--text-secondary)]">
                      <Loader2
                        className="h-5 w-5 animate-spin mx-auto mb-2 text-[var(--primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div>Đang tải thư viện tài liệu...</div>
                    </td>
                  </tr>
                ) : paginatedDocs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[var(--text-secondary)]">
                      Không tìm thấy tài liệu phù hợp trong thư viện.
                    </td>
                  </tr>
                ) : (
                  paginatedDocs.map((doc, i) => {
                    const st = AI_STATUS[doc.status] || AI_STATUS.pending;
                    const isSelected = selectedDocIds.includes(doc.id);
                    const docDomain = getDocDomain(doc);
                    const domainLabel =
                      allDomains.find((d) => d.id === docDomain)?.label || doc.author;
                    const hasCard = Boolean(paperCardsMap[makeCardKey(docDomain, doc.name)]);
                    const isCardActive = cardDrawer.isOpen && cardDrawer.doc?.id === doc.id;

                    return (
                      <tr
                        key={`${doc.id}-${i}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', doc.id);
                          e.dataTransfer.setData('docName', doc.name);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className={[
                          'cursor-grab transition-colors',
                          isCardActive
                            ? 'bg-[var(--primary-fixed)]/65'
                            : isSelected
                              ? 'bg-[var(--primary-fixed)]/45'
                              : 'hover:bg-[var(--bg-subtle)]/60',
                        ].join(' ')}
                      >
                        <td className="px-2.5 py-2.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${doc.name}`}
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedDocIds((prev) => [...prev, doc.id]);
                              } else {
                                setSelectedDocIds((prev) => prev.filter((id) => id !== doc.id));
                              }
                            }}
                            className="cursor-pointer accent-[var(--primary)]"
                          />
                        </td>
                        <td className="px-2.5 py-2.5 max-w-[190px] 2xl:max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => openDocumentViewer(doc)}
                            className="flex items-center gap-2 text-left group cursor-pointer w-full min-w-0"
                          >
                            <Badge variant="danger" size="sm" className="font-mono shrink-0">
                              PDF
                            </Badge>
                            <span
                              className="truncate font-medium text-[var(--secondary)] group-hover:underline"
                              title={doc.name}
                            >
                              {doc.name}
                            </span>
                          </button>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <Badge variant="secondary" size="sm" className="whitespace-nowrap">
                            {domainLabel}
                          </Badge>
                        </td>
                        <td className="px-2.5 py-2.5 font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                          {doc.date}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                          {doc.size}
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Badge variant={st.variant} size="sm" dot>
                              {st.label}
                            </Badge>
                            {hasCard && (
                              <Badge variant="citation" size="sm" title="Đã có Thẻ tóm tắt AI">
                                Thẻ AI
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              variant={hasCard ? 'secondary' : 'outline'}
                              size="sm"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => void openPaperCardDrawer(doc)}
                              title="Mở Thẻ tóm tắt (Paper Card)"
                              aria-label={`Mở Thẻ tóm tắt cho ${doc.name}`}
                              leftIcon={
                                <Sparkles className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                              }
                            >
                              Thẻ tóm tắt
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[var(--secondary)]"
                              onClick={() => openDocumentViewer(doc)}
                              title="Xem trang PDF gốc"
                              aria-label={`Xem ${doc.name}`}
                            >
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                              onClick={() => handleSingleDelete(doc.id, doc.name)}
                              title="Xóa tài liệu"
                              aria-label={`Xóa ${doc.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer Pagination Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/70 text-xs text-[var(--text-secondary)]">
            <span className="font-mono tabular-nums">
              {sortedAndFiltered.length === 0 ? (
                'Hiển thị 0 tài liệu'
              ) : (
                <>
                  Hiển thị {(currentPage - 1) * ROWS_PER_PAGE + 1}–
                  {Math.min(currentPage * ROWS_PER_PAGE, sortedAndFiltered.length)} /{' '}
                  <strong className="text-[var(--text-primary)]">{sortedAndFiltered.length}</strong>{' '}
                  {sortedAndFiltered.length !== documents.length && `(Tổng: ${documents.length})`}
                </>
              )}
            </span>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  leftIcon={<ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Trước
                </Button>
                <span className="px-2 font-mono tabular-nums text-[var(--text-primary)]">
                  Trang {currentPage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  rightIcon={<ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Sau
                </Button>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Spec §3.1: Paper Card Slide-Over Drawer */}
      {cardDrawer.isOpen && cardDrawer.doc && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setCardDrawer(INITIAL_CARD_DRAWER);
            }
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Thẻ tóm tắt (Paper Card)"
            className="flex h-full w-full max-w-lg flex-col border-l border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-3)]"
          >
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] px-5 py-4 bg-[var(--bg-subtle)]/50">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--secondary)] shrink-0" strokeWidth={2} aria-hidden="true" />
                  <h2 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                    Thẻ tóm tắt (Paper Card)
                  </h2>
                </div>
                <p className="truncate text-xs text-[var(--text-secondary)]" title={cardDrawer.doc.name}>
                  {cardDrawer.doc.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCardDrawer(INITIAL_CARD_DRAWER)}
                aria-label="Đóng thẻ tóm tắt"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* Top Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge
                  variant={cardDrawer.card ? 'success' : 'warning'}
                  size="sm"
                  dot
                >
                  {cardDrawer.card ? 'Đã tạo Thẻ tóm tắt AI' : 'Chưa trích xuất thẻ AI'}
                </Badge>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const targetDoc = cardDrawer.doc;
                      if (targetDoc) openDocumentViewer(targetDoc);
                    }}
                    leftIcon={<Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Xem PDF
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={cardDrawer.extracting}
                    onClick={() =>
                      cardDrawer.doc && void handleExtractPaperCard(cardDrawer.doc, cardDrawer.domain)
                    }
                    leftIcon={
                      cardDrawer.card ? (
                        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )
                    }
                  >
                    {cardDrawer.card ? 'Trích xuất lại thẻ AI' : 'Trích xuất thẻ AI'}
                  </Button>
                </div>
              </div>

              {cardDrawer.error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-2.5 text-xs text-[var(--status-danger)]"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{cardDrawer.error}</span>
                </div>
              )}

              {/* 1-Click Domain Re-classification */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Nhãn chuyên ngành (Đổi nhanh 1 chạm)
                  </span>
                  {cardDrawer.updatingDomain && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--secondary)]">
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      Đang cập nhật...
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allDomains.map((d) => {
                    const active = cardDrawer.domain.toLowerCase() === d.id.toLowerCase();
                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={Boolean(cardDrawer.updatingDomain)}
                        onClick={() => void handleOneClickDomainReclassify(d.id)}
                        className={[
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60',
                          active
                            ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                            : 'border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {active && <Check className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />}
                        <span>{d.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Paper Card Structured Content */}
              {cardDrawer.loading ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 py-12 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Đang tải Thẻ tóm tắt (Paper Card)...</span>
                </div>
              ) : cardDrawer.card ? (
                <div className="space-y-3.5">
                  {/* Title & Authors */}
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 p-4 space-y-1.5">
                    <h3 className="text-sm font-bold leading-snug text-[var(--text-primary)]">
                      {cardDrawer.card.title || cardDrawer.doc.name.replace(/\.pdf$/i, '')}
                    </h3>
                    <div className="text-xs text-[var(--text-secondary)]">
                      <span>Tác giả: {cardDrawer.card.authors || 'Chưa xác định'}</span>
                      {cardDrawer.card.year && (
                        <span className="font-mono"> • {cardDrawer.card.year}</span>
                      )}
                    </div>
                  </div>

                  {/* 4 Core Structured Fields: Mục tiêu, Phương pháp, Dữ liệu, Hạn chế */}
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] divide-y divide-[var(--border-default)]">
                    {[
                      {
                        label: 'Mục tiêu',
                        value: cardDrawer.card.objective,
                        empty: 'Chưa ghi nhận mục tiêu nghiên cứu cụ thể.',
                      },
                      {
                        label: 'Phương pháp',
                        value: cardDrawer.card.method,
                        empty: 'Chưa ghi nhận phương pháp nghiên cứu.',
                      },
                      {
                        label: 'Dữ liệu',
                        value: cardDrawer.card.dataset,
                        empty: 'Chưa ghi nhận tập dữ liệu / đối tượng khảo sát.',
                      },
                      {
                        label: 'Hạn chế',
                        value: cardDrawer.card.limitations,
                        empty: 'Chưa ghi nhận hạn chế nghiên cứu.',
                      },
                    ].map((field) => (
                      <div key={field.label} className="p-3.5 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--secondary)]">
                          {field.label}
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                          {field.value && field.value.trim() ? field.value : (
                            <span className="italic text-[var(--text-secondary)]">{field.empty}</span>
                          )}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Citation Info + Hidden BibTeX Copy */}
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Thông tin trích dẫn chuẩn
                      </span>
                      {cardDrawer.card.bibtex && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleCopyBibtex()}
                          leftIcon={
                            cardDrawer.copiedBibtex ? (
                              <Check className="h-3.5 w-3.5 text-[var(--status-success)]" strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            )
                          }
                        >
                          {cardDrawer.copiedBibtex ? 'Đã sao chép BibTeX' : 'Sao chép BibTeX'}
                        </Button>
                      )}
                    </div>

                    <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                      <div>
                        • <strong className="text-[var(--text-primary)]">Hiển thị trong bài:</strong>{' '}
                        {formatInTextCitation(cardDrawer.card, cardDrawer.doc.name)}
                      </div>
                      <div>
                        • <strong className="text-[var(--text-primary)]">Danh mục tham khảo:</strong>{' '}
                        Tự động định dạng theo chuẩn IEEE / APA / Springer khi xuất bài.
                      </div>
                    </div>

                    {/* Hidden raw BibTeX toggle for advanced users only */}
                    {cardDrawer.card.bibtex && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCardDrawer((prev) => ({
                              ...prev,
                              showRawBibtex: !prev.showRawBibtex,
                            }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {cardDrawer.showRawBibtex ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{cardDrawer.showRawBibtex ? 'Ẩn mã BibTeX gốc' : 'Xem mã BibTeX gốc (nâng cao)'}</span>
                        </button>
                        {cardDrawer.showRawBibtex && (
                          <pre className="mt-2 max-h-40 overflow-auto rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 text-[11px] font-mono text-[var(--text-primary)] whitespace-pre-wrap break-all">
                            {cardDrawer.card.bibtex}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Studio Sync Banner */}
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)]/45 p-3 text-xs text-[var(--text-primary)]">
                    <Badge variant="secondary" size="sm" className="shrink-0 mt-0.5">
                      Đã đồng bộ
                    </Badge>
                    <span className="leading-relaxed">
                      Vị trí các đoạn văn gốc đã được ghi nhớ để bạn bấm kiểm chứng nguồn trực tiếp
                      trên trang PDF khi viết bài trong SciStudio.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/40 px-6 py-10 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary-fixed)] text-[var(--secondary)]">
                    <Sparkles className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      Tài liệu chưa có Thẻ tóm tắt AI
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] max-w-xs leading-relaxed">
                      Bấm nút bên dưới để AI tự động trích xuất Mục tiêu, Phương pháp, Dữ liệu, Hạn
                      chế và thông tin trích dẫn chuẩn cho bài báo này.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={cardDrawer.extracting}
                    onClick={() =>
                      cardDrawer.doc && void handleExtractPaperCard(cardDrawer.doc, cardDrawer.domain)
                    }
                    leftIcon={<Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Trích xuất thẻ AI
                  </Button>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Deletion Confirmation Modal */}
      <Modal
        open={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, type: 'single' })}
        title="Xác nhận xóa tài liệu"
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              id="cancel-delete-btn"
              onClick={() => setDeleteModal({ isOpen: false, type: 'single' })}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              id="confirm-delete-btn"
              onClick={handleConfirmDelete}
            >
              Xác nhận xóa
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 text-sm text-[var(--text-primary)]">
          <AlertTriangle
            className="h-5 w-5 shrink-0 text-[var(--status-danger)] mt-0.5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            {deleteModal.type === 'single' ? (
              <>
                Bạn có chắc chắn muốn xóa vĩnh viễn tài liệu{' '}
                <strong>&ldquo;{deleteModal.filename}&rdquo;</strong>? Hành động này không thể hoàn
                tác.
              </>
            ) : (
              <>
                Bạn có chắc chắn muốn xóa vĩnh viễn{' '}
                <strong className="font-mono tabular-nums">{selectedDocIds.length}</strong> tài liệu
                đã chọn? Hành động này không thể hoàn tác.
              </>
            )}
          </p>
        </div>
      </Modal>

      {/* C-19: Real Authenticated PDF Page Viewer Modal */}
      <Modal
        open={viewModal.isOpen}
        onClose={() => setViewModal(INITIAL_VIEW_MODAL)}
        title={viewModal.docName || 'Trình xem tài liệu'}
        description={`Nhãn chuyên ngành: ${allDomains.find((d) => d.id === viewModal.domain)?.label || viewModal.domain.toUpperCase()} — Hiển thị trang PDF gốc`}
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={viewModal.page <= 1}
                onClick={() =>
                  setViewModal((prev) => ({
                    ...prev,
                    page: Math.max(1, prev.page - 1),
                    imgLoading: true,
                    imgError: null,
                  }))
                }
                leftIcon={<ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              >
                Trang trước
              </Button>
              <span className="px-2 text-xs font-mono tabular-nums text-[var(--text-primary)]">
                Trang {viewModal.page}
                {viewModal.totalPages ? ` / ${viewModal.totalPages}` : ''}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={
                  viewModal.totalPages !== null && viewModal.page >= viewModal.totalPages
                }
                onClick={() =>
                  setViewModal((prev) => ({
                    ...prev,
                    page: prev.totalPages
                      ? Math.min(prev.totalPages, prev.page + 1)
                      : prev.page + 1,
                    imgLoading: true,
                    imgError: null,
                  }))
                }
                rightIcon={<ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              >
                Trang sau
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                loading={viewModal.openingPdf}
                onClick={() => void handleOpenRawPdf()}
                leftIcon={<ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              >
                Mở PDF gốc
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveSnippetFromViewer}
                leftIcon={<BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              >
                Lưu ghi chú
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Rendered PDF Page Canvas */}
          <div className="relative flex min-h-[420px] max-h-[60vh] items-start justify-center overflow-auto rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
            {viewModal.imgLoading && !viewModal.imgError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--bg-subtle)]/80 text-xs text-[var(--text-secondary)]">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
                <span>Đang hiển thị trang {viewModal.page}...</span>
              </div>
            )}

            {viewModal.imgError ? (
              <div className="my-auto flex max-w-md flex-col items-center gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-6 text-center text-xs text-[var(--status-danger)]">
                <FileText className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                <div className="font-semibold">Không thể hiển thị trang PDF</div>
                <p>{viewModal.imgError}</p>
              </div>
            ) : (
              pageImageUrl && (
                <img
                  key={pageImageUrl}
                  src={pageImageUrl}
                  alt={`${viewModal.docName} — Trang ${viewModal.page}`}
                  onLoad={() => setViewModal((prev) => ({ ...prev, imgLoading: false, imgError: null }))}
                  onError={() =>
                    setViewModal((prev) => ({
                      ...prev,
                      imgLoading: false,
                      imgError:
                        'Không thể hiển thị trang này. Tệp PDF có thể bị lỗi hoặc vượt quá số trang.',
                    }))
                  }
                  className="max-w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-white shadow-[var(--shadow-1)]"
                />
              )
            )}
          </div>

          {/* Optional Snippet Capture Box */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 p-3">
            <Input
              size="sm"
              label="Trích đoạn quan trọng (Tùy chọn)"
              placeholder="Dán hoặc gõ đoạn trích từ trang này..."
              value={viewModal.snippetQuote}
              onChange={(e) =>
                setViewModal((prev) => ({ ...prev, snippetQuote: e.target.value }))
              }
            />
            <Input
              size="sm"
              label="Ghi chú của nhà nghiên cứu (Tùy chọn)"
              placeholder="Thêm nhận xét của bạn..."
              value={viewModal.snippetNote}
              onChange={(e) =>
                setViewModal((prev) => ({ ...prev, snippetNote: e.target.value }))
              }
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
