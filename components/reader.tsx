'use client';
import { useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from 'react';
import Link from '@/components/static-link';
import {
  ArrowLeft, ArrowRight, Bookmark, Check, CheckCircle2, ChevronDown, ChevronLeft,
  ChevronRight, ChevronUp, ChevronsDownUp, Clock3, Eye, EyeOff, Minus, Plus,
  PanelRightClose, PanelRightOpen, BookOpen, Search, X
} from 'lucide-react';
import { FullscreenButton } from './fullscreen-button';
import { ImageModal } from './image-modal';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { categories } from '@/lib/config';
import type { Note } from '@/lib/types';
import { useWorkspace, noteHref } from './workspace';

const FONT_SIZE_KEY = 'sde2prep-font-size';
const QUESTION_RE = /^(?:Q\d*[.:)]\s+.+|(?:\d+[.)]\s+|(?:What|How|Why|When|Where|Which|Can|Does|Do|Is|Are|Explain|Compare|Difference)\b).+\?)$/i;

function headingLevel(el: Element): number {
  const m = /^H([1-6])$/i.exec(el.tagName);
  return m ? Number(m[1]) : 0;
}

function isQuestionHeading(el: Element): boolean {
  const lvl = headingLevel(el);
  if (lvl < 2 || lvl > 4) return false;
  if (el.classList.contains('original-chapter-title')) return false;
  const text = (el.textContent || '').trim();
  if (!text || text.length > 220) return false;
  return QUESTION_RE.test(text) || (text.endsWith('?') && text.length >= 12);
}

function clearFindMarks(root: HTMLElement | null) {
  if (!root) return;
  const marks = root.querySelectorAll('mark.reader-find-hit');
  const parents = new Set<Node>();
  marks.forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    parents.add(parent);
    parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
  });
  parents.forEach(p => p.normalize());
}

function revealContainingHidden(el: Element | null) {
  if (!el) return;
  const collapsed = el.closest('.original-chapter-section.is-collapsed');
  if (collapsed) {
    collapsed.classList.remove('is-collapsed');
    collapsed.querySelector('.section-collapse-btn')?.setAttribute('aria-expanded', 'true');
  }
  const qaGroup = el.closest('[data-qa-group]');
  if (qaGroup?.classList.contains('reader-qa-hidden')) {
    const id = qaGroup.getAttribute('data-qa-group');
    const root = qaGroup.closest('.prose');
    if (root && id) {
      root.querySelectorAll(`[data-qa-group="${id}"]`).forEach(n => n.classList.remove('reader-qa-hidden'));
      const btn = root.querySelector(`button.reader-qa-reveal[data-qa-target="${id}"]`);
      if (btn) {
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = 'Hide answer';
      }
    }
  }
}

export function Reader({ note, children, toc = [] }: { note: Note; children?: ReactNode; toc?: { id: string; title: string; level?: number }[] }) {
  const { user, toggle, visit, notes } = useWorkspace();
  const [size, setSize] = useState(16);
  const [sizeReady, setSizeReady] = useState(false);
  const [tocHidden, setTocHidden] = useState(note.category === 'lld');
  const [progress, setProgress] = useState(0);
  const [activeId, setActiveId] = useState(toc[0]?.id || '');
  const [modalImage, setModalImage] = useState<{ src: string; alt?: string } | null>(null);

  // Enhanced reader controls
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [hitCount, setHitCount] = useState(0);
  const [currentHit, setCurrentHit] = useState(-1);
  const [hasMultiSections, setHasMultiSections] = useState(false);
  const [allCollapsed, setAllCollapsed] = useState(false);
  const [hasQuestions, setHasQuestions] = useState(false);
  const [interviewMode, setInterviewMode] = useState(false);

  const proseRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const hitsRef = useRef<HTMLElement[]>([]);

  const saved = user.saved.includes(note.id);
  const done = user.completed.includes(note.id);
  const categoryNotes = useMemo(() => notes.filter(n => n.category === note.category), [notes, note.category]);
  const index = categoryNotes.findIndex(n => n.id === note.id);
  const prev = index > 0 ? categoryNotes[index - 1] : null;
  const next = index >= 0 && index + 1 < categoryNotes.length ? categoryNotes[index + 1] : null;
  const categoryInfo = categories.find(c => c.id === note.category);
  const replaced = !note.local && user.sources.some(s => s.id === note.sourceId) && !notes.some(n => n.id === note.id);

  useEffect(() => { visit(note.id); }, [note.id, visit]);

  // Restore persisted font size and TOC preference
  useEffect(() => {
    try {
      const storedToc = localStorage.getItem('sde2prep-toc-hidden');
      if (storedToc !== null) setTocHidden(storedToc === 'true');
      else if (window.innerWidth <= 950) setTocHidden(true);

      const storedSize = Number(localStorage.getItem(FONT_SIZE_KEY));
      if (Number.isFinite(storedSize) && storedSize >= 14 && storedSize <= 23) setSize(storedSize);
    } catch {}
    setSizeReady(true);
  }, []);

  useEffect(() => {
    if (!sizeReady) return;
    try { localStorage.setItem(FONT_SIZE_KEY, String(size)); } catch {}
  }, [size, sizeReady]);

  function toggleToc() {
    const nextHidden = !tocHidden;
    setTocHidden(nextHidden);
    try { localStorage.setItem('sde2prep-toc-hidden', String(nextHidden)); } catch {}
  }

  // Reading progress bar + Active TOC tracking
  useEffect(() => {
    const headings = toc.map(t => document.getElementById(t.id)).filter(Boolean) as HTMLElement[];
    const onScroll = () => {
      const body = document.documentElement;
      const available = body.scrollHeight - window.innerHeight;
      setProgress(available > 0 ? Math.min(100, Math.max(0, window.scrollY / available * 100)) : 100);
      if (headings.length) {
        let current = headings[0].id;
        for (const el of headings) {
          if (el.getBoundingClientRect().top <= 160) current = el.id;
          else break;
        }
        setActiveId(current);
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [toc]);

  // Collapsible multi-tab sections setup
  useEffect(() => {
    const root = proseRef.current;
    if (!root) return;
    const sections = Array.from(root.querySelectorAll<HTMLElement>('.original-chapter-section'));
    const multi = sections.length > 1;
    setHasMultiSections(multi);

    const hasQ = Array.from(root.querySelectorAll('h2, h3, h4')).some(isQuestionHeading);
    setHasQuestions(hasQ);

    if (!multi) return;

    const cleanups: (() => void)[] = [];
    sections.forEach(section => {
      const heading = section.querySelector<HTMLElement>(':scope > h2.original-chapter-title');
      if (!heading || heading.querySelector('.section-collapse-btn')) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'section-collapse-btn';
      btn.setAttribute('data-source-chrome', 'true');
      btn.setAttribute('aria-expanded', 'true');
      btn.setAttribute('aria-label', `Toggle section ${heading.textContent?.trim() || ''}`);
      btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';

      const onToggle = (e: Event) => {
        e.stopPropagation();
        const collapsed = section.classList.toggle('is-collapsed');
        btn.setAttribute('aria-expanded', String(!collapsed));
      };
      btn.addEventListener('click', onToggle);
      heading.classList.add('is-collapsible-heading');
      heading.addEventListener('click', onToggle);
      heading.appendChild(btn);

      cleanups.push(() => {
        btn.removeEventListener('click', onToggle);
        heading.removeEventListener('click', onToggle);
        heading.classList.remove('is-collapsible-heading');
        section.classList.remove('is-collapsed');
        btn.remove();
      });
    });

    return () => cleanups.forEach(fn => fn());
  }, [note.id]);

  const toggleAllSections = useCallback(() => {
    const root = proseRef.current;
    if (!root) return;
    const nextCollapsed = !allCollapsed;
    root.querySelectorAll<HTMLElement>('.original-chapter-section').forEach(section => {
      section.classList.toggle('is-collapsed', nextCollapsed);
      section.querySelector('.section-collapse-btn')?.setAttribute('aria-expanded', String(!nextCollapsed));
    });
    setAllCollapsed(nextCollapsed);
  }, [allCollapsed]);

  // Interview mode: collapse answers under question headings
  useEffect(() => {
    const root = proseRef.current;
    if (!root || !interviewMode) return;

    const cleanups: (() => void)[] = [];
    const containers = Array.from(root.querySelectorAll<HTMLElement>('.original-document'));
    const targets = containers.length ? containers : [root];
    let groupCounter = 0;

    targets.forEach(container => {
      const childrenEls = Array.from(container.children) as HTMLElement[];
      for (let i = 0; i < childrenEls.length; i++) {
        const block = childrenEls[i];
        const heading = block.matches('h2, h3, h4') ? block : block.querySelector(':scope > h2, :scope > h3, :scope > h4');
        if (!heading || !isQuestionHeading(heading)) continue;

        const qLevel = headingLevel(heading);
        const answerEls: HTMLElement[] = [];
        for (let j = i + 1; j < childrenEls.length; j++) {
          const sib = childrenEls[j];
          const sibH = sib.matches('h2, h3, h4') ? sib : sib.querySelector(':scope > h2, :scope > h3, :scope > h4');
          if (sibH && (headingLevel(sibH) <= qLevel || isQuestionHeading(sibH))) break;
          if (sib.querySelector('.original-empty') || sib.classList.contains('original-duplicate')) continue;
          answerEls.push(sib);
        }

        if (!answerEls.length) continue;
        const groupId = String(++groupCounter);
        answerEls.forEach(el => {
          el.setAttribute('data-qa-group', groupId);
          el.classList.add('reader-qa-hidden');
        });

        const revealBtn = document.createElement('button');
        revealBtn.type = 'button';
        revealBtn.className = 'reader-qa-reveal';
        revealBtn.setAttribute('data-source-chrome', 'true');
        revealBtn.setAttribute('data-qa-target', groupId);
        revealBtn.setAttribute('aria-expanded', 'false');
        revealBtn.textContent = 'Reveal answer';

        const toggleAnswer = () => {
          const isHidden = answerEls[0]?.classList.contains('reader-qa-hidden');
          answerEls.forEach(el => el.classList.toggle('reader-qa-hidden', !isHidden));
          revealBtn.setAttribute('aria-expanded', String(isHidden));
          revealBtn.textContent = isHidden ? 'Hide answer' : 'Reveal answer';
        };
        revealBtn.addEventListener('click', toggleAnswer);
        heading.classList.add('reader-qa-question');
        heading.addEventListener('click', toggleAnswer);
        block.insertAdjacentElement('afterend', revealBtn);

        cleanups.push(() => {
          revealBtn.removeEventListener('click', toggleAnswer);
          heading.removeEventListener('click', toggleAnswer);
          heading.classList.remove('reader-qa-question');
          revealBtn.remove();
          answerEls.forEach(el => {
            el.classList.remove('reader-qa-hidden');
            el.removeAttribute('data-qa-group');
          });
        });
      }
    });

    return () => cleanups.forEach(fn => fn());
  }, [interviewMode, note.id]);

  // In-article Find highlighting
  const jumpToHit = useCallback((idx: number) => {
    const hits = hitsRef.current;
    if (!hits.length) return;
    const wrapped = ((idx % hits.length) + hits.length) % hits.length;
    hits.forEach(h => h.classList.remove('is-current'));
    const target = hits[wrapped];
    if (!target) return;
    revealContainingHidden(target);
    target.classList.add('is-current');
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setCurrentHit(wrapped);
  }, []);

  useEffect(() => {
    const root = proseRef.current;
    clearFindMarks(root);
    hitsRef.current = [];

    const q = findQuery.trim();
    if (!findOpen || !q || !root) {
      setHitCount(0);
      setCurrentHit(-1);
      return;
    }

    const lowerQ = q.toLowerCase();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('script, style, mark, button, [data-source-chrome="true"], .original-duplicate, [hidden]')) {
          return NodeFilter.FILTER_REJECT;
        }
        return (node.nodeValue || '').toLowerCase().includes(lowerQ)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      }
    });

    const textNodes: Text[] = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

    const createdMarks: HTMLElement[] = [];
    for (const textNode of textNodes) {
      const value = textNode.nodeValue || '';
      const lower = value.toLowerCase();
      let cursor = 0;
      let matchIdx = lower.indexOf(lowerQ, cursor);
      if (matchIdx === -1) continue;

      const frag = document.createDocumentFragment();
      while (matchIdx !== -1) {
        if (matchIdx > cursor) frag.appendChild(document.createTextNode(value.slice(cursor, matchIdx)));
        const mark = document.createElement('mark');
        mark.className = 'reader-find-hit';
        mark.textContent = value.slice(matchIdx, matchIdx + q.length);
        frag.appendChild(mark);
        createdMarks.push(mark);
        cursor = matchIdx + q.length;
        matchIdx = lower.indexOf(lowerQ, cursor);
      }
      if (cursor < value.length) frag.appendChild(document.createTextNode(value.slice(cursor)));
      textNode.parentNode?.replaceChild(frag, textNode);
    }

    hitsRef.current = createdMarks;
    setHitCount(createdMarks.length);
    if (createdMarks.length) {
      jumpToHit(0);
    } else {
      setCurrentHit(-1);
    }

    return () => {
      clearFindMarks(root);
      hitsRef.current = [];
    };
  }, [findOpen, findQuery, jumpToHit]);

  // Keyboard shortcuts: / (find), [ (prev), ] (next), f (focus mode), Esc (close find)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);

      if (e.key === 'Escape' && findOpen) {
        e.preventDefault();
        setFindOpen(false);
        setFindQuery('');
        return;
      }
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        setFindOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      } else if (e.key === '[' && prev) {
        e.preventDefault();
        window.location.assign(noteHref(prev));
      } else if (e.key === ']' && next) {
        e.preventDefault();
        window.location.assign(noteHref(next));
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('sde2prep:toggle-focus'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [findOpen, prev, next]);

  const handleProseClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const button = target.closest('.original-image-link') as HTMLElement | null;
    const img = target.tagName === 'IMG' ? (target as HTMLImageElement) : (button?.querySelector('img') || target.closest('a')?.querySelector('img'));
    if (img && img.src) {
      e.preventDefault();
      e.stopPropagation();
      setModalImage({ src: button?.dataset.src || img.src, alt: img.alt || '' });
    }
  };

  const handleTocClick = (id: string) => {
    const target = document.getElementById(id);
    if (target) revealContainingHidden(target);
  };

  const renderedMarkdown = useMemo(
    () => (children ? null : <ReactMarkdown remarkPlugins={[remarkGfm]}>{note.content}</ReactMarkdown>),
    [children, note.content]
  );

  return (
    <>
      <div className="reading-progress" style={{ width: `${progress}%` }} />
      <div className="reader-sticky-header">
        <div className="reader-topline">
          <div className="reader-topline-left">
            {!note.local && categoryInfo && (
              <Link className="reader-back" href={`/${note.category}/`}>
                <ArrowLeft size={15} />
                <span>{categoryInfo.label}</span>
              </Link>
            )}
            {(prev || next) && (
              <div className="reader-step-nav" role="group" aria-label="Chapter navigation">
                {prev ? (
                  <Link className="icon-button" href={noteHref(prev)} title={`Previous: ${prev.title} ([)`} aria-label={`Previous note: ${prev.title}`}>
                    <ChevronLeft size={16} />
                  </Link>
                ) : (
                  <span className="icon-button is-disabled" aria-hidden="true"><ChevronLeft size={16} /></span>
                )}
                {next ? (
                  <Link className="icon-button" href={noteHref(next)} title={`Next: ${next.title} (])`} aria-label={`Next note: ${next.title}`}>
                    <ChevronRight size={16} />
                  </Link>
                ) : (
                  <span className="icon-button is-disabled" aria-hidden="true"><ChevronRight size={16} /></span>
                )}
              </div>
            )}
          </div>

          <div className="reader-toolbar-actions">
            <button
              type="button"
              className={`button reader-tool-btn ${findOpen ? 'is-active' : ''}`}
              aria-pressed={findOpen}
              title="Find in article (/)"
              onClick={() => {
                const nextOpen = !findOpen;
                setFindOpen(nextOpen);
                if (nextOpen) requestAnimationFrame(() => findInputRef.current?.focus());
                else setFindQuery('');
              }}
            >
              <Search size={15} />
              <span>Find</span>
            </button>

            {hasQuestions && (
              <button
                type="button"
                className={`button reader-tool-btn ${interviewMode ? 'is-active' : ''}`}
                aria-pressed={interviewMode}
                title="Hide answers under questions for self-testing"
                onClick={() => setInterviewMode(v => !v)}
              >
                {interviewMode ? <Eye size={15} /> : <EyeOff size={15} />}
                <span>Interview</span>
              </button>
            )}

            {hasMultiSections && (
              <button
                type="button"
                className="button reader-tool-btn"
                title={allCollapsed ? 'Expand all sub-sections' : 'Collapse all sub-sections'}
                onClick={toggleAllSections}
              >
                <ChevronsDownUp size={15} />
                <span>{allCollapsed ? 'Expand all' : 'Collapse'}</span>
              </button>
            )}

            <span className="reader-divider" />
            <button className="icon-button" onClick={() => setSize(s => Math.max(14, s - 1))} aria-label="Decrease font size"><Minus size={16} /></button>
            <button type="button" className="font-label" title="Reset font size to 16px" onClick={() => setSize(16)}>Aa</button>
            <button className="icon-button" onClick={() => setSize(s => Math.min(23, s + 1))} aria-label="Increase font size"><Plus size={16} /></button>
            <span className="reader-divider" />
            <button className="button toc-toggle" aria-controls="reader-contents" aria-expanded={!tocHidden} onClick={toggleToc}>
              {tocHidden ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}
              <span>{tocHidden ? 'Show contents' : 'Hide contents'}</span>
            </button>
            <FullscreenButton />
          </div>
        </div>

        {findOpen && (
          <div className="reader-find-bar" role="search" aria-label="Find in article">
            <Search size={14} />
            <input
              ref={findInputRef}
              value={findQuery}
              onChange={e => setFindQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  jumpToHit(currentHit + (e.shiftKey ? -1 : 1));
                }
              }}
              placeholder="Find in this article…"
              aria-label="Search text inside this article"
            />
            <span className="reader-find-count">
              {findQuery.trim() ? (hitCount ? `${currentHit + 1} / ${hitCount}` : '0 matches') : 'Type to find'}
            </span>
            <button type="button" className="icon-button" disabled={!hitCount} onClick={() => jumpToHit(currentHit - 1)} aria-label="Previous match" title="Previous match (Shift+Enter)">
              <ChevronUp size={15} />
            </button>
            <button type="button" className="icon-button" disabled={!hitCount} onClick={() => jumpToHit(currentHit + 1)} aria-label="Next match" title="Next match (Enter)">
              <ChevronDown size={15} />
            </button>
            <button type="button" className="icon-button" onClick={() => { setFindOpen(false); setFindQuery(''); }} aria-label="Close find bar" title="Close (Esc)">
              <X size={15} />
            </button>
          </div>
        )}
      </div>

      <div className={`reader-layout ${tocHidden ? 'toc-collapsed' : ''} ${note.category === 'lld' ? 'lld-reader' : ''}`}>
        <article className="reader-article">
          <h1>{note.title}</h1>
          <div className="reader-meta">
            <span className="avatar tiny">KY</span>
            <span>Kapil Yadav</span>
            <span>·</span>
            <span><Clock3 size={14} />{note.minutes} min read</span>
            {(note.category === 'springboot' || note.category === 'testing') && (
              <>
                <span>·</span>
                <span>Referenced by Concept and Coding</span>
              </>
            )}
          </div>
          <div className="reader-actions">
            <button aria-pressed={done} className={`button ${done ? 'completed-button' : 'primary'}`} onClick={() => toggle('completed', note.id)}>
              {done ? <CheckCircle2 size={16} /> : <Check size={16} />} {done ? 'Completed' : 'Mark as complete'}
            </button>
            <button aria-pressed={saved} className="button" onClick={() => toggle('saved', note.id)}>
              <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />{saved ? 'Saved' : 'Save note'}
            </button>
          </div>

          {replaced ? (
            <div className="source-notice">
              <BookOpen size={22} />
              <div>
                <strong>You imported a newer version of this source.</strong>
                <p>Read the updated chapters in the collection.</p>
                <Link href={`/${note.category}/`}>Open updated notes<ArrowRight size={14} /></Link>
              </div>
            </div>
          ) : (
            <div ref={proseRef} className="prose" style={{ fontSize: size }} onClick={handleProseClick}>
              {children || renderedMarkdown}
            </div>
          )}

          {(prev || next) && (
            <nav className="reader-chapter-nav" aria-label="Adjacent notes">
              {prev ? (
                <Link className="next-note prev-note" href={noteHref(prev)}>
                  <ArrowLeft size={20} />
                  <div>
                    <span className="eyebrow">PREVIOUS NOTE</span>
                    <strong>{prev.title}</strong>
                  </div>
                </Link>
              ) : <div />}
              {next && (
                <Link className="next-note" href={noteHref(next)}>
                  <div>
                    <span className="eyebrow">NEXT NOTE</span>
                    <strong>{next.title}</strong>
                  </div>
                  <ArrowRight size={20} />
                </Link>
              )}
            </nav>
          )}
        </article>

        {!tocHidden && (
          <aside id="reader-contents" className="reader-toc">
            <div className="toc-heading">
              <span className="eyebrow">ON THIS PAGE</span>
              <button type="button" className="icon-button" aria-label="Collapse table of contents" onClick={toggleToc}>
                <PanelRightClose size={17} />
              </button>
            </div>
            {toc.length ? (
              <nav aria-label="Table of contents">
                {toc.map(t => (
                  <a
                    key={t.id}
                    href={`#${t.id}`}
                    data-level={t.level || 2}
                    aria-current={activeId === t.id ? 'location' : undefined}
                    onClick={() => handleTocClick(t.id)}
                  >
                    {t.title}
                  </a>
                ))}
              </nav>
            ) : (
              <p>No sections in this note.</p>
            )}
          </aside>
        )}
      </div>

      <ImageModal src={modalImage?.src || null} alt={modalImage?.alt} onClose={() => setModalImage(null)} />
    </>
  );
}

export function LocalReader() {
  const { notes, ready } = useWorkspace();
  const [id, setId] = useState('');
  useEffect(() => setId(new URLSearchParams(window.location.search).get('id') || ''), []);
  if (!ready) return <div className="empty-state"><p>Opening your notes…</p></div>;
  const note = notes.find(n => n.id === id && n.local);
  if (!note) return <div className="empty-state"><BookOpen size={32} /><h1>This note isn’t in this browser.</h1><p>Browse the published library to keep reading.</p><Link className="button" href="/library/">Explore notes<ArrowRight size={16} /></Link></div>;
  return <Reader key={note.id} note={note} />;
}
