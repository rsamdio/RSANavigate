import React, { useState, useEffect, useMemo, useRef, useDeferredValue } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Compass,
  Play,
  Search,
  Share2,
  ExternalLink,
  ChevronRight,
  Calendar,
  BookOpen,
  Instagram,
  Facebook,
  Linkedin,
  Youtube,
  Menu,
  X
} from 'lucide-react';
import { DemoDocument } from '@serverless-tour/common';
import { loadPublicCatalog } from '../services/publicTourService';
import { resetToDefaultMetadata } from '../utils/seo';

export const PublicLandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || searchParams.get('q') || '';
  const initialTag = searchParams.get('tag') || 'all';

  const [publishedDemos, setPublishedDemos] = useState<DemoDocument[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedLabel, setSelectedLabel] = useState<string>(initialTag);
  const [copiedDemoId, setCopiedDemoId] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const deferredSearch = useDeferredValue(searchQuery);

  useEffect(() => {
    resetToDefaultMetadata();

    async function load() {
      setIsLoading(true);
      try {
        const edgeCatalog = await loadPublicCatalog();
        setPublishedDemos(edgeCatalog);
      } catch (err) {
        console.warn('Failed to load public catalog:', err);
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  // Sync search query & tag filter to URL search params using deferredSearch
  useEffect(() => {
    const currentSearch = searchParams.get('search') || searchParams.get('q') || '';
    const currentTag = searchParams.get('tag') || 'all';
    const cleanDeferred = deferredSearch.trim();
    if (cleanDeferred !== currentSearch || selectedLabel !== currentTag) {
      const params: Record<string, string> = {};
      if (cleanDeferred) params.search = cleanDeferred;
      if (selectedLabel !== 'all') params.tag = selectedLabel;
      setSearchParams(params, { replace: true });
    }
  }, [deferredSearch, selectedLabel, searchParams, setSearchParams]);

  // Keyboard shortcut: Press "/" to focus search, "Escape" to blur
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== searchInputRef.current) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Dynamically extract unique labels from published walkthroughs
  const dynamicLabels = useMemo(() => {
    const labels = new Set<string>();
    publishedDemos.forEach((d) => {
      d.tags?.forEach((t) => {
        const clean = t.trim();
        if (clean) labels.add(clean);
      });
    });
    return Array.from(labels).sort();
  }, [publishedDemos]);

  const filteredDemos = useMemo(() => {
    return publishedDemos.filter((demo) => {
      const query = deferredSearch.toLowerCase().trim();
      const matchesSearch =
        !query ||
        demo.title.toLowerCase().includes(query) ||
        (demo.description && demo.description.toLowerCase().includes(query)) ||
        demo.tags?.some((t) => t.toLowerCase().includes(query));

      if (!matchesSearch) return false;

      if (selectedLabel !== 'all') {
        if (!demo.tags || !demo.tags.includes(selectedLabel)) {
          return false;
        }
      }

      return true;
    });
  }, [publishedDemos, deferredSearch, selectedLabel]);

  const featuredDemo = useMemo(() => {
    return publishedDemos.find((d) => d.isFeatured && d.title?.trim()) || null;
  }, [publishedDemos]);

  const handleCopyLink = (identifier: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(`${window.location.origin}/${identifier}`);
    setCopiedDemoId(identifier);
    setTimeout(() => setCopiedDemoId(null), 2000);
  };

  const formatDate = (timestamp?: number) => {
    if (!timestamp) return 'Recent Guide';
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Top Portal Header */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/90 px-4 sm:px-6 md:px-12 py-3 shadow-2xs">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Logo & Branding */}
          <Link to="/" className="flex items-center gap-2.5 sm:gap-3.5 group">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-[#0c3c60] to-[#1e4e79] p-0.5 shadow-md shadow-blue-900/15 group-hover:scale-105 transition-transform flex items-center justify-center text-white shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg sm:text-xl tracking-tight text-[#0c3c60]">NAVIGATE</span>
                <img
                  src="/rsamdio.webp"
                  alt="RSA MDIO"
                  width="120"
                  height="24"
                  className="h-5 sm:h-6 w-auto object-contain opacity-90 group-hover:opacity-100 transition-opacity"
                />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 font-medium tracking-wide">
                Guide portal for Rotaract South Asia
              </p>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-6">
            <nav className="flex items-center gap-6 text-xs font-semibold text-slate-600">
              <Link to="/" className="text-[#0c3c60] font-bold">
                Home
              </Link>
              <a
                href="https://rsamdio.org"
                target="_blank"
                rel="noreferrer"
                className="hover:text-slate-900 transition-colors"
              >
                About RSA MDIO
              </a>
              <a
                href="https://go.rsamdio.org/socials"
                target="_blank"
                rel="noreferrer"
                className="hover:text-slate-900 transition-colors flex items-center gap-1"
              >
                <span>Follow Socials</span>
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </a>
            </nav>
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex md:hidden items-center">
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu Drawer */}
        {isMobileMenuOpen && (
          <div className="md:hidden border-t border-slate-100 mt-3 pt-4 pb-3 space-y-3 bg-white animate-fade-in">
            <nav className="flex flex-col space-y-1">
              <Link
                to="/"
                onClick={() => setIsMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-bold text-[#0c3c60] bg-blue-50/70"
              >
                Home
              </Link>
              <a
                href="https://rsamdio.org"
                target="_blank"
                rel="noreferrer"
                onClick={() => setIsMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-between"
              >
                <span>About RSA MDIO</span>
                <ExternalLink className="w-4 h-4 text-slate-400" />
              </a>
              <a
                href="https://go.rsamdio.org/socials"
                target="_blank"
                rel="noreferrer"
                onClick={() => setIsMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-between"
              >
                <span>Follow Socials</span>
                <ExternalLink className="w-4 h-4 text-slate-400" />
              </a>
            </nav>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 px-3">Connect With Us:</span>
              <div className="flex items-center gap-1.5 pr-3">
                <a
                  href="https://x.com/rsa_mdio"
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded-lg bg-slate-50 text-slate-600 hover:text-slate-900 flex items-center justify-center border border-slate-200"
                  title="X (Twitter) @rsa_mdio"
                >
                  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </a>
                <a
                  href="https://www.instagram.com/rsamdio/"
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded-lg bg-slate-50 text-slate-600 hover:text-rose-600 flex items-center justify-center border border-slate-200"
                >
                  <Instagram className="w-4 h-4" />
                </a>
                <a
                  href="https://www.facebook.com/rsamdio/"
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded-lg bg-slate-50 text-slate-600 hover:text-blue-600 flex items-center justify-center border border-slate-200"
                >
                  <Facebook className="w-4 h-4" />
                </a>
                <a
                  href="https://www.linkedin.com/company/rsamdio/"
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded-lg bg-slate-50 text-slate-600 hover:text-sky-600 flex items-center justify-center border border-slate-200"
                >
                  <Linkedin className="w-4 h-4" />
                </a>
                <a
                  href="https://www.youtube.com/@rsamdio"
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded-lg bg-slate-50 text-slate-600 hover:text-red-600 flex items-center justify-center border border-slate-200"
                >
                  <Youtube className="w-4 h-4" />
                </a>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="relative px-4 sm:px-6 md:px-12 pt-10 sm:pt-14 pb-8 sm:pb-10 max-w-7xl mx-auto w-full overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 -z-10 opacity-[0.55]"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 10% 0%, rgba(12,60,96,0.08), transparent 55%), radial-gradient(ellipse 50% 40% at 90% 20%, rgba(30,78,121,0.06), transparent 50%)'
          }}
        />
        <div className="max-w-3xl space-y-4 border-b border-slate-200/80 pb-8 sm:pb-10">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-[#0c3c60]">
            RSA MDIO
          </p>
          <h1 className="text-4xl sm:text-5xl md:text-[3.25rem] font-extrabold text-[#0c3c60] tracking-tight leading-[1.05]">
            NAVIGATE
          </h1>
          <p className="text-base sm:text-lg text-slate-800 font-semibold leading-snug max-w-2xl">
            Learn Rotaract tools by doing, not by reading a long manual.
          </p>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
            Step-by-step walkthroughs for club officers, district teams, and members across South Asia.
            Open a guide, follow the on-screen highlights, and complete the task.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-3">
            <a
              href="#guides"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0c3c60] hover:bg-[#092b45] text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-900/15 transition-colors"
            >
              <BookOpen className="w-4 h-4" />
              Browse guides
            </a>
            <a
              href="https://rsamdio.org"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:text-[#0c3c60] transition-colors"
            >
              About RSA MDIO
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* Search and filters */}
      <section id="guides" className="px-4 sm:px-6 md:px-12 max-w-7xl mx-auto w-full mb-8 scroll-mt-24">
        <div className="mb-4 space-y-1">
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">Guide library</h2>
          <p className="text-xs sm:text-sm text-slate-500">
            {isLoading
              ? 'Loading published guides...'
              : `${publishedDemos.length} published ${publishedDemos.length === 1 ? 'guide' : 'guides'} available`}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by topic, tool, or keyword (press /)"
              className="w-full bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-[#0c3c60] rounded-2xl pl-12 pr-12 py-3 sm:py-3.5 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-100 shadow-inner transition-all"
            />
            {searchQuery ? (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Clear Search"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <span className="hidden sm:inline-block absolute right-4 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-400">
                /
              </span>
            )}
          </div>

          {/* Dynamic Label Filter Chips (Touch Scrollable on Mobile) */}
          {dynamicLabels.length > 0 && (
            <div className="flex items-center gap-2 pt-1 overflow-x-auto no-scrollbar pb-1">
              <span className="text-xs font-bold text-slate-500 shrink-0">Filter:</span>
              <button
                onClick={() => setSelectedLabel('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                  selectedLabel === 'all'
                    ? 'bg-[#0c3c60] text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900 border border-slate-200'
                }`}
              >
                All ({publishedDemos.length})
              </button>
              {dynamicLabels.map((lbl) => {
                const count = publishedDemos.filter((d) => d.tags?.includes(lbl)).length;
                return (
                  <button
                    key={lbl}
                    onClick={() => setSelectedLabel(selectedLabel === lbl ? 'all' : lbl)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                      selectedLabel === lbl
                        ? 'bg-[#0c3c60] text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900 border border-slate-200'
                    }`}
                  >
                    <span>{lbl}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        selectedLabel === lbl ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Featured Walkthrough (If Any Available) */}
      {featuredDemo && !searchQuery && selectedLabel === 'all' && (
        <section className="px-4 sm:px-6 md:px-12 max-w-7xl mx-auto w-full mb-8">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-tr from-[#0c3c60] via-[#104b78] to-[#0c3c60] text-white p-6 sm:p-8 md:p-10 shadow-xl border border-blue-900/30">
            <div className="relative z-10 max-w-2xl space-y-4">
              <div className="inline-flex items-center px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-extrabold shadow-sm">
                <span>Start here</span>
              </div>

              <h2 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight leading-tight">
                {featuredDemo.title}
              </h2>

              <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                {featuredDemo.description ||
                  'A recommended walkthrough for Rotaract leaders. Follow the on-screen steps at your own pace.'}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3 sm:gap-4">
                <Link
                  to={`/${featuredDemo.slug || featuredDemo.id}`}
                  className="px-5 py-2.5 rounded-xl bg-white text-[#0c3c60] hover:bg-blue-50 font-bold text-xs sm:text-sm transition-all shadow-md flex items-center gap-2 group cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current group-hover:scale-110 transition-transform" />
                  <span>Start this guide</span>
                </Link>

                <button
                  onClick={(e) => handleCopyLink(featuredDemo.slug || featuredDemo.id, e)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs sm:text-sm transition-all border border-white/20 flex items-center gap-2 cursor-pointer backdrop-blur-xs"
                >
                  <Share2 className="w-4 h-4" />
                  <span>{copiedDemoId === (featuredDemo.slug || featuredDemo.id) ? 'Link Copied!' : 'Share'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Guides Grid */}
      <section className="px-4 sm:px-6 md:px-12 max-w-7xl mx-auto w-full flex-1 mb-16">
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs flex flex-col h-80">
                <div className="h-40 bg-gradient-to-tr from-slate-200 to-slate-100" />
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-full" />
                    <div className="h-3 bg-slate-100 rounded w-2/3" />
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <div className="h-5 bg-slate-100 rounded w-16" />
                    <div className="h-4 bg-slate-100 rounded w-20" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredDemos.length === 0 ? (
          <div className="bg-white border border-slate-200 border-dashed rounded-3xl p-10 sm:p-14 text-center space-y-3">
            <BookOpen className="w-10 h-10 sm:w-12 sm:h-12 text-slate-300 mx-auto" />
            <h4 className="font-bold text-base sm:text-lg text-slate-700">
              {searchQuery || selectedLabel !== 'all' ? 'No matching guides' : 'Guides coming soon'}
            </h4>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              {searchQuery || selectedLabel !== 'all'
                ? 'No guides matched that search. Try another keyword or clear your filters.'
                : 'When creators publish walkthroughs for Rotaract South Asia, they will show up here.'}
            </p>
            {(searchQuery || selectedLabel !== 'all') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSelectedLabel('all');
                }}
                className="mt-2 px-4 py-2 rounded-xl bg-[#0c3c60] text-white text-xs font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {filteredDemos.map((demo) => {
              const vanityUrl = `/${demo.slug || demo.id}`;

              return (
                <div
                  key={demo.id}
                  onClick={() => navigate(`/${demo.slug || demo.id}`)}
                  className="group bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs hover:shadow-xl hover:border-blue-300/80 transition-all flex flex-col cursor-pointer transform hover:-translate-y-1"
                >
                  {/* Card cover */}
                  <div className="h-36 sm:h-40 bg-gradient-to-tr from-[#0c3c60] to-[#1e4e79] relative p-4 flex flex-col justify-between overflow-hidden">
                    {demo.coverImageUrl ? (
                      <img
                        src={demo.coverImageUrl}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0c3c60]/85 via-[#0c3c60]/25 to-transparent" />

                    <div className="z-10 flex items-center justify-end">
                      <button
                        onClick={(e) => handleCopyLink(demo.slug || demo.id, e)}
                        className="p-1.5 rounded-lg bg-white/15 hover:bg-white/30 text-white transition-colors backdrop-blur-xs border border-white/15 cursor-pointer"
                        title="Copy share link"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="z-10 flex items-center justify-end">
                      <span className="text-xs font-bold text-white/95 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                        <span>Open guide</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <h4 className="font-bold text-sm sm:text-base text-slate-900 group-hover:text-[#0c3c60] transition-colors line-clamp-2">
                        {demo.title}
                      </h4>
                      <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                        {demo.description || 'A step-by-step walkthrough for Rotaract leaders and members.'}
                      </p>
                    </div>

                    {/* Metadata & Dynamic Labels */}
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {demo.tags?.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="text-[10px] font-semibold text-[#0c3c60] bg-blue-50/80 px-2 py-0.5 rounded border border-blue-100/80"
                            >
                              {t}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center gap-2">
                          {copiedDemoId === (demo.slug || demo.id) ? (
                            <span className="text-[10px] font-bold text-emerald-600 shrink-0">Link Copied!</span>
                          ) : (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500">
                              <Calendar className="w-3.5 h-3.5 text-slate-400" />
                              <span>{formatDate(demo.createdAt)}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Portal Footer */}
      <footer className="border-t border-slate-200 bg-white py-10 px-4 sm:px-6 md:px-12 text-xs text-slate-600 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
            <img src="/rsamdio.webp" alt="Rotaract South Asia MDIO" width="160" height="32" className="h-8 w-auto object-contain" />
            <div className="space-y-0.5">
              <p className="font-bold text-slate-800 text-sm">
                NAVIGATE, an initiative by{' '}
                <a
                  href="https://rsamdio.org"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#0c3c60] hover:underline font-extrabold"
                >
                  Rotaract South Asia MDIO
                </a>
              </p>
              <p className="text-slate-500 text-xs">
                Hands-on walkthroughs for Rotaract officers, district teams, and members across South Asia.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3.5 text-xs font-semibold">
            <a href="https://rsamdio.org" target="_blank" rel="noreferrer" className="hover:text-slate-900 transition-colors">
              About RSA MDIO
            </a>
            <span>•</span>
            <a href="https://go.rsamdio.org/socials" target="_blank" rel="noreferrer" className="hover:text-slate-900 transition-colors">
              Social Channels
            </a>
            <span>•</span>
            <Link to="/privacy" className="hover:text-slate-900 transition-colors">
              Privacy Policy
            </Link>
            <span>•</span>
            <Link to="/terms" className="hover:text-slate-900 transition-colors">
              Terms of Service
            </Link>
            <span>•</span>
            <Link to="/admin" target="_blank" rel="noreferrer" className="text-[#0c3c60] hover:underline font-bold transition-colors">
              Creator & Admin Studio
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
