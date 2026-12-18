// =============================================================================
// HYDRA-UMC STUDIO - Help book: components/HelpBook.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The Help as a book (lib/helpBook.ts): an index of chapters grouped like the menu, a search box, a choice of level and the text of the chapter. Reading aloud is a button that
// only shows when the person turned the voice of the assistant on (off by default) and the browser has a voice. It only explains and leads to a screen.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Volume2, VolumeX } from 'lucide-react';
import { BOOK_LEVELS, CHAPTERS, chapterById, levelsOf, nearestLevel, paragraphsAt, searchBook, type BookLevel, type Chapter, type ReadParagraphs } from '../lib/helpBook';
import { NAV_GROUPS } from '../nav/navModel';
import { localeOf } from '../assistant/engine';
import { usePrefs } from '../assistant/prefs';
import { speak, speechAvailable, stopSpeech } from '../assistant/speech';
import { imageUrl, loadImageIndex, marksOf, type ImageIndex, type Mark } from '../lib/helpImages';

type Props = {
  /** The chapter to open. */
  initialChapter?: string;
  /** The level the person prefers; "all" shows every level the chapter has. */
  level: BookLevel | 'all';
  onLevel: (level: BookLevel | 'all') => void;
  onGo?: (view: string) => void;
  onClose: () => void;
  /** Opens the tab of the step-by-step guides. */
  onGuides: () => void;
  /** Opens the search of the documentation with the words the person typed in the search box of the book. */
  onDocs?: (question: string) => void;
};

export function HelpBook({ initialChapter, level, onLevel, onGo, onClose, onGuides, onDocs }: Props) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const [chapterId, setChapterId] = useState(chapterById(initialChapter ?? '')?.id ?? CHAPTERS[0].id);
  const [search, setSearch] = useState('');
  const [reading, setReading] = useState(false);
  const [images, setImages] = useState<ImageIndex | null>(null);
  const [broken, setBroken] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void loadImageIndex(import.meta.env.BASE_URL).then((index) => { if (alive) setImages(index); });
    return () => { alive = false; };
  }, []);

  const read: ReadParagraphs = useMemo(() => (key) => {
    if (!i18n.exists(key)) return undefined;
    const value = t(key, { returnObjects: true }) as unknown;
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined;
  }, [t, i18n]);
  const titleOf = (chapter: Chapter): string => (chapter.kind === 'general' ? t(`helpBook.chapters.${chapter.id}.title`) : t(chapter.label));

  const found = useMemo(() => searchBook(read, titleOf, search), [read, search, t]);
  const chapter = chapterById(chapterId) ?? CHAPTERS[0];
  const available = levelsOf(read, chapter);
  const shown: BookLevel[] = level === 'all' ? available : [nearestLevel(available, level)].filter((item): item is BookLevel => item !== undefined);
  const substituted = level !== 'all' && available.length > 0 && !available.includes(level);
  const language = localeOf(i18n.language);
  const marks = chapter.kind === 'screen' && !broken.includes(`${language}/${chapter.id}`) ? marksOf(images, language, chapter.id) : undefined;
  const canRead = speechAvailable() && prefs.assistantSpeak;
  const allText = shown.flatMap((item) => paragraphsAt(read, chapter, item) ?? []).join('\n');

  const pick = (id: string) => { stopSpeech(); setReading(false); setChapterId(id); };
  const toggleReading = () => {
    if (reading) { stopSpeech(); setReading(false); return; }
    setReading(true);
    speak(allText, localeOf(i18n.language), { onStart: () => setReading(true), onEnd: () => setReading(false) });
  };

  const generalFound = found.filter((item) => item.kind === 'general');
  return (
    <div data-testid="help-book" className="flex gap-4 h-full">
      <nav aria-label={t('helpBook.label')} className="w-52 shrink-0 space-y-3 overflow-y-auto custom-scrollbar pr-1">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input title={t('tips.bk_search')} data-testid="help-book-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('helpBook.search')} aria-label={t('helpBook.search')}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2 py-2 text-xs text-slate-200 outline-none focus:border-sky-400" />
        </div>
        {found.length === 0 && <p data-testid="help-book-none" className="text-xs text-slate-500 italic">{t('helpBook.none')}</p>}
        {found.length === 0 && onDocs && search.trim() !== '' && (
          <button title={t('tips.bk_docs')} type="button" data-testid="help-book-ask-docs" onClick={() => onDocs(search.trim())} className="w-full text-left px-2 py-2 text-xs font-bold text-sky-300 underline">{t('helpDocs.from_book')}</button>
        )}
        {generalFound.length > 0 && (
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 pb-1">{t('helpBook.group_general')}</p>
            {generalFound.map((item) => <ChapterButton key={item.id} id={item.id} title={titleOf(item)} active={item.id === chapter.id} onPick={pick} />)}
          </div>
        )}
        {NAV_GROUPS.map((group) => {
          const items = found.filter((item) => item.kind === 'screen' && item.group === group);
          return items.length === 0 ? null : (
            <div key={group}>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 pb-1">{t(`nav.group_${group}`)}</p>
              {items.map((item) => <ChapterButton key={item.id} id={item.id} title={titleOf(item)} active={item.id === chapter.id} onPick={pick} />)}
            </div>
          );
        })}
        <button title={t('tips.bk_guides')} type="button" data-testid="help-book-guides" onClick={onGuides} className="w-full text-left px-2 py-2 text-xs font-bold text-sky-300 underline">{t('helpBook.guides_link')}</button>
      </nav>

      <article className="flex-1 min-w-0 space-y-4" data-testid="help-book-chapter" data-chapter={chapter.id}>
        <header className="flex flex-wrap items-center gap-2">
          <h4 className="flex-1 text-base font-bold text-slate-100">{titleOf(chapter)}</h4>
          {canRead && allText && (
            <button title={t('tips.bk_read')} type="button" data-testid="help-book-read" onClick={toggleReading} className="min-h-9 px-3 rounded-lg border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1">
              {reading ? <VolumeX size={14} /> : <Volume2 size={14} />} {reading ? t('helpBook.stop_read') : t('helpBook.read')}
            </button>
          )}
          {chapter.kind === 'screen' && onGo && (
            <button title={t('tips.as_goto')} type="button" data-testid="help-book-go" onClick={() => { onGo(chapter.view); onClose(); }} className="min-h-9 px-3 rounded-lg bg-sky-500 text-slate-950 text-xs font-bold border border-sky-400 uppercase">{t('helpBook.go')}</button>
          )}
        </header>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('prefs.help_level')}>
          {(['all', ...BOOK_LEVELS] as const).map((item) => (
            <button title={t('tips.hm_level')} key={item} type="button" data-testid={`help-book-level-${item}`} aria-pressed={level === item} onClick={() => onLevel(item)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${level === item ? 'bg-sky-500 text-slate-950 border-sky-400' : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-600'}`}>
              {item === 'medium' ? t('helpBook.level_medium') : t(item === 'all' ? 'help.guides.level_all' : `help.guides.level_${item}`)}
            </button>
          ))}
        </div>
        {marks && <ChapterPicture src={imageUrl(import.meta.env.BASE_URL, language, chapter.id)} marks={marks} onMissing={() => setBroken((list) => [...list, `${language}/${chapter.id}`])} />}
        {substituted && <p data-testid="help-book-level-note" className="text-xs text-amber-300">{t('helpBook.level_note')}</p>}
        {shown.map((item) => (
          <section key={item} data-testid={`help-book-text-${item}`} className="space-y-2">
            {level === 'all' && <h5 className="text-[10px] font-black uppercase tracking-widest text-slate-500">{item === 'medium' ? t('helpBook.level_medium') : t(`help.guides.level_${item}`)}</h5>}
            {(paragraphsAt(read, chapter, item) ?? []).map((text, i) => <p key={i} className="text-sm text-slate-300 leading-relaxed">{text}</p>)}
          </section>
        ))}
      </article>
    </div>
  );
}

/** The picture of a screen with a numbered mark over each part the capture found, and what each number means. Hidden by its owner when the file is missing. */
function ChapterPicture({ src, marks, onMissing }: { src: string; marks: Mark[]; onMissing: () => void }) {
  const { t } = useTranslation();
  return (
    <figure data-testid="help-book-picture" className="space-y-2">
      <div className="relative w-full max-w-xl overflow-hidden rounded-lg border border-slate-800">
        <img src={src} alt="" loading="lazy" onError={onMissing} className="block w-full h-auto" />
        {marks.map((mark, index) => (
          <span key={mark.part} data-testid={`help-book-mark-${mark.part}`} aria-hidden="true" className="absolute rounded border-2 border-amber-400"
            style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, width: `${mark.width * 100}%`, height: `${mark.height * 100}%` }}>
            <b className="absolute -top-2.5 -left-2.5 h-5 w-5 rounded-full bg-amber-400 text-slate-950 text-[11px] leading-5 text-center">{index + 1}</b>
          </span>
        ))}
      </div>
      <figcaption>
        <ol className="text-xs text-slate-400 space-y-0.5">
          {marks.map((mark, index) => <li key={mark.part} data-testid={`help-book-legend-${mark.part}`}>{index + 1}. {t(`helpMarks.${mark.part}`)}</li>)}
        </ol>
      </figcaption>
    </figure>
  );
}

function ChapterButton({ id, title, active, onPick }: { id: string; title: string; active: boolean; onPick: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <button title={t('tips.bk_chapter')} type="button" data-testid={`help-chapter-${id}`} aria-current={active ? 'page' : undefined} onClick={() => onPick(id)}
      className={`w-full text-left px-2 py-1.5 rounded text-xs ${active ? 'bg-slate-800 text-sky-400 font-bold' : 'text-slate-300 hover:bg-slate-900'}`}>{title}</button>
  );
}
