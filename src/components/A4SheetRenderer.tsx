import type { A4Page } from '../types';
import { toArabicDigits } from '../lib/researchStructure';
import { ExamPaperSheet } from './ExamPaperSheet';

interface A4SheetRendererProps {
  page: A4Page;
  scale?: number;
}

export function A4SheetRenderer({ page, scale = 1 }: A4SheetRendererProps) {
  if (page.kind === 'exam') {
    return <ExamPaperSheet page={page} scale={scale} />;
  }

  const sheetClass = `a4-sheet${page.withBorder ? ' with-border' : ''}`;
  const transformStyle = scale !== 1 ? { transform: `scale(${scale})` } : undefined;

  if (page.kind === 'cover') {
    return (
      <article className={sheetClass} style={transformStyle}>
        <div className="flex flex-1 flex-col justify-between px-4 py-4 text-center">
          {/* Header with optional crest logo */}
          <div className="space-y-1.5 text-[#1b2424]">
            {page.logoDataUrl && (
              <div className="mb-3 flex justify-center">
                <img
                  src={page.logoDataUrl}
                  alt="شعار الجامعة"
                  className="h-24 w-24 object-contain"
                />
              </div>
            )}
            <p className="text-[20px] font-bold leading-snug">{page.republic || 'جمهورية العراق'}</p>
            <p className="text-[19px] font-bold leading-snug text-[#9e1b32]">
              {page.ministry || 'وزارة التعليم العالي والبحث العلمي'}
            </p>
            <p className="text-[19px] font-bold leading-snug">{page.university}</p>
            {page.college && <p className="text-[17px] text-[#3a3b2e]">{page.college}</p>}
          </div>

          {/* Center prominent title & submission statement */}
          <div className="my-8 border-y-2 border-[#3f4a20] px-6 py-9">
            <h1 className="text-[31px] font-bold leading-[1.65] text-black [text-wrap:balance]">
              {page.title}
            </h1>
            {page.submissionStatement && (
              <p className="mx-auto mt-6 max-w-[520px] text-[16px] leading-[1.9] text-[#2c3024]">
                {page.submissionStatement}
              </p>
            )}
          </div>

          {/* Student / Supervisor / Dual Years */}
          <div>
            <div className="flex items-start justify-between gap-8 pt-2 text-right text-[19px] leading-[1.9]">
              <div>
                <p className="text-[15px] font-bold text-[#9e1b32]">إعداد الطالب</p>
                <p className="font-bold text-black">{page.author}</p>
              </div>
              <div className="text-left">
                <p className="text-[15px] font-bold text-[#9e1b32]">بإشراف</p>
                <p className="font-bold text-black">{page.supervisor}</p>
              </div>
            </div>

            <div className="mt-8 flex items-center justify-center gap-10 border-t border-[#7e885f] pt-4 text-[17px] font-bold text-[#2b3024]">
              {page.hijriYear ? <span>{page.hijriYear}</span> : null}
              {page.gregorianYear ? <span>{page.gregorianYear}</span> : null}
              {!page.hijriYear && !page.gregorianYear ? <span>{page.year}</span> : null}
            </div>
          </div>
        </div>
      </article>
    );
  }

  if (page.kind === 'preliminary') {
    return (
      <article className={sheetClass} style={transformStyle}>
        {page.variant === 'quran' ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            {page.basmala && (
              <p className="mb-10 text-[26px] font-bold text-[#9e1b32]">{page.basmala}</p>
            )}
            <p className="max-w-[540px] text-[28px] font-bold leading-[2.1] text-[#111111]">
              {page.verse}
            </p>
            {page.surah && (
              <p className="mt-10 border-t border-[#7e885f] pt-4 text-[18px] font-bold text-[#444444]">
                {page.surah}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-1 flex-col px-6 pt-16">
            <h2 className="mb-10 border-b-2 border-[#3f4a20] pb-3 text-center text-[28px] font-bold text-[#9e1b32]">
              {page.title}
            </h2>
            <p className="whitespace-pre-wrap text-center text-[21px] leading-[2.2] text-[#1b1b1b]">
              {page.body}
            </p>
          </div>
        )}

        <footer className="absolute inset-x-0 bottom-8 text-center text-[16px] font-bold text-[#444444]">
          — {page.labelNumber} —
        </footer>
      </article>
    );
  }

  if (page.kind === 'toc') {
    return (
      <article className={sheetClass} style={transformStyle}>
        <h2 className="mb-6 border-b-2 border-[#3f4a20] pb-3 text-center text-[26px] font-bold text-[#9e1b32]">
          قائمة المحتويات
        </h2>

        {page.entries.length === 0 ? (
          <p className="text-center text-[18px] text-[#555555]">لا توجد عناوين مضافة بعد.</p>
        ) : (
          <div className="flex-1 overflow-hidden">
            <table className="w-full border-collapse text-[15px]">
              <thead>
                <tr className="bg-[#f3ecea] text-[#9e1b32]">
                  <th className="w-12 border border-[#4a5328] px-2 py-2 text-center font-bold">ت</th>
                  <th className="border border-[#4a5328] px-3 py-2 text-right font-bold">الموضوع</th>
                  <th className="w-20 border border-[#4a5328] px-2 py-2 text-center font-bold">
                    الصفحة
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.entries.map((entry, idx) => (
                  <tr key={`${entry.title}_${idx}`}>
                    <td className="border border-[#7e885f] px-2 py-1.5 text-center font-bold text-[#3f4a20]">
                      {toArabicDigits(idx + 1)}
                    </td>
                    <td
                      className={`border border-[#7e885f] py-1.5 text-right ${
                        entry.level === 0
                          ? 'px-3 font-bold text-[#111111]'
                          : entry.level === 1
                            ? 'pr-7 pl-3 font-normal text-[#252b2b]'
                            : 'pr-11 pl-3 font-normal text-[#424a4a]'
                      }`}
                    >
                      {entry.title}
                    </td>
                    <td className="border border-[#7e885f] px-2 py-1.5 text-center font-bold text-[#9e1b32]">
                      {entry.pageLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {page.labelNumber && (
          <footer className="absolute inset-x-0 bottom-8 text-center text-[16px] font-bold text-[#444444]">
            — {page.labelNumber} —
          </footer>
        )}
      </article>
    );
  }

  return (
    <article className={sheetClass} style={transformStyle}>
      {page.docHeader && (
        <header className="mb-6 border-b-2 border-[#3f4a20] pb-4">
          <div className="flex items-start justify-between gap-4">
            <h1 className="text-[26px] font-bold leading-snug text-[#9e1b32]">
              {page.docHeader.title}
            </h1>
            <span className="font-mono-nums shrink-0 text-[14px] font-bold text-[#3f4a20]">
              {page.docHeader.typeLabel}
            </span>
          </div>
          <p className="mt-1.5 text-[14px] text-[#4c483d]">
            {page.docHeader.category} · {page.docHeader.dateLabel}
          </p>
        </header>
      )}

      <div className="flex-1 overflow-hidden">
        {page.items.map((item, idx) => {
          if (item.type === 'heading') {
            return (
              <h3
                key={item.sectionId ?? `h_${idx}`}
                className="mb-4 border-b border-[#7e885f] pb-2 text-[22px] font-bold text-[#9e1b32]"
              >
                {item.text}
              </h3>
            );
          }
          if (item.type === 'subheading') {
            return (
              <h4
                key={item.sectionId ?? `sh_${idx}`}
                className="mb-2.5 mt-3 text-[19px] font-bold text-[#3f4a20]"
              >
                {item.text}
              </h4>
            );
          }
          if (item.type === 'minorheading') {
            return (
              <h5
                key={item.sectionId ?? `mh_${idx}`}
                className="mb-2 mt-2 text-[17px] font-bold text-[#4a5328]"
              >
                {item.text}
              </h5>
            );
          }
          return (
            <p
              key={`p_${idx}`}
              className="mb-3 whitespace-pre-wrap text-justify text-[18px] leading-[1.9] text-[#111111]"
            >
              {item.text}
            </p>
          );
        })}
      </div>

      <footer className="absolute inset-x-0 bottom-8 text-center text-[15px] font-bold text-[#444444]">
        — {page.labelNumber ?? toArabicDigits(page.displayNumber)} —
      </footer>
    </article>
  );
}
