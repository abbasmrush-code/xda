import type { A4ExamPage } from '../types';
import { toArabicDigits } from '../lib/researchStructure';
import { AtomEmblem, BottomScienceDivider, MicroscopeEmblem } from './ScienceDecorIcons';

interface ExamPaperSheetProps {
  page: A4ExamPage;
  scale?: number;
}

export function ExamPaperSheet({ page, scale = 1 }: ExamPaperSheetProps) {
  const { exam, questions, scienceRows, startIndex, isFirstPage, isLastPage, pageNumber, totalPages } = page;
  const transformStyle = scale !== 1 ? { transform: `scale(${scale})` } : undefined;

  if (exam.layout === 'science_table') {
    const th = exam.tableHeaders ?? { index: 'ت', question: 'السؤال', answer: 'الإجابة' };
    const rows = scienceRows ?? exam.tableRows ?? [];

    return (
      <article
        dir="rtl"
        className="a4-sheet a4-sheet-exam !p-5"
        style={transformStyle}
      >
        <div className="flex flex-1 flex-col justify-between rounded-[26px] border-[4px] border-[#0d6b7c] bg-white p-3.5 outline outline-2 outline-offset-[-7px] outline-[#d9a423]">
          <div className="flex flex-1 flex-col">
            {/* 3-Column Header matching the primary science exam image */}
            {isFirstPage && (
              <header className="mb-2 grid grid-cols-[1fr_1.45fr_1fr] items-center gap-2 px-2 pb-1 text-[#111111]">
                {/* Right: الإدارة / مدرسة + Atom */}
                <div className="flex flex-col items-start gap-0.5 text-right text-[13px] font-extrabold leading-snug">
                  <p>إدارة</p>
                  <p dir="auto" className="text-[12.5px] font-bold text-[#0b6575]">
                    {exam.schoolName || 'مدرسة ....................'}
                  </p>
                  <div className="pt-0.5 pr-1">
                    <AtomEmblem className="h-11 w-11" />
                  </div>
                </div>

                {/* Center: جمهورية العراق / العنوان / العام / الدور */}
                <div className="space-y-0.5 text-center font-extrabold leading-snug">
                  <p className="text-[14px] text-[#111111]">
                    {exam.ministryName || 'جمهورية العراق'}
                  </p>
                  <h1 dir="auto" className="text-[15.5px] text-[#0b6575]">
                    {exam.examTitle || 'أسئلة امتحانات نصف السنة'}
                  </h1>
                  <p className="text-[13px] text-[#111111]">
                    للعام الدراسي {exam.academicYear || '٢٠٢٦ - ٢٠٢٧'}
                  </p>
                  <p className="text-[13px] text-[#111111]">
                    الدور {exam.round || 'الأول'}
                  </p>
                </div>

                {/* Left: الصف / المادة + Microscope */}
                <div className="flex flex-col items-end gap-0.5 text-left text-[12.5px] font-extrabold leading-snug">
                  <p>
                    <span className="text-[#0b6575]">الصف : </span>
                    <span dir="auto">{exam.grade || '—'}</span>
                  </p>
                  <p>
                    <span className="text-[#0b6575]">المادة : </span>
                    <span dir="auto">{exam.subject || '—'}</span>
                  </p>
                  <div className="pt-0.5 pl-1">
                    <MicroscopeEmblem className="h-12 w-12" />
                  </div>
                </div>
              </header>
            )}

            {!isFirstPage && (
              <div className="mb-2 flex items-center justify-between border-b-2 border-[#0d6b7c] pb-1 text-[12px] font-bold text-[#0b6575]">
                <span>تابع: {exam.examTitle} ({exam.subject})</span>
                <span>الصف: {exam.grade}</span>
              </div>
            )}

            {/* 3-Column Teal & Gold Q&A Table */}
            <table className="w-full flex-1 border-collapse overflow-hidden rounded-lg border-2 border-[#0d6b7c] text-[12.5px]">
              <thead>
                <tr className="text-white">
                  <th
                    className="w-[46px] border border-[#0b6575] px-1.5 py-2 text-center font-extrabold"
                    style={{ background: 'linear-gradient(180deg, #a7921b 0%, #867715 100%)' }}
                  >
                    {th.index}
                  </th>
                  <th
                    className="w-[47%] border border-[#0b6575] px-2.5 py-2 text-center font-extrabold"
                    style={{ background: 'linear-gradient(180deg, #e0b22e 0%, #c89116 100%)' }}
                  >
                    {th.question}
                  </th>
                  <th
                    className="w-[47%] border border-[#0b6575] px-2.5 py-2 text-center font-extrabold"
                    style={{ background: 'linear-gradient(180deg, #0d7a8b 0%, #095967 100%)' }}
                  >
                    {th.answer}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={idx % 2 === 1 ? 'bg-[#f4fafa]' : 'bg-white'}
                  >
                    <td className="border border-[#a8c2c7] px-1 py-1 text-center font-bold text-[#0b6575]" style={{ height: '31px' }}>
                      {toArabicDigits(startIndex + idx + 1)}
                    </td>
                    <td dir="auto" className="border border-[#a8c2c7] px-2.5 py-1 text-right align-middle text-[#111111]" style={{ height: '31px' }}>
                      {row.question}
                    </td>
                    <td dir="auto" className="border border-[#a8c2c7] px-2.5 py-1 text-right align-middle text-[#111111]" style={{ height: '31px' }}>
                      {row.answer}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer + Bottom Science Border */}
          <footer className="mt-2">
            <div className="flex items-center justify-between px-2 text-[11.5px] font-bold text-[#0b6575]">
              <span>{isLastPage ? exam.closingText || '' : 'يتبع في الصفحة التالية'}</span>
              <span className="text-[#111111]">{isLastPage ? exam.teacherName || '' : ''}</span>
              <span className="font-mono-nums text-[#867715]">
                {toArabicDigits(pageNumber)}/{toArabicDigits(totalPages)}
              </span>
            </div>
            <BottomScienceDivider />
          </footer>
        </div>
      </article>
    );
  }

  return (
    <article
      className="a4-sheet a4-sheet-exam"
      style={transformStyle}
    >
      <div className="flex flex-1 flex-col justify-between">
        <div>
          {/* 3-Column Iraqi School Exam Header */}
          {isFirstPage && (
            <>
              <header className="grid grid-cols-3 items-center gap-3 rounded-2xl border-2 border-[#3f4a20] px-4 py-3 text-[13px] leading-[1.6] text-[#111111]">
                {/* Right Column: Ministry, School, Grade */}
                <div className="space-y-0.5 text-right font-bold">
                  <p className="text-[13.5px] font-extrabold text-[#9e1b32]">
                    {exam.ministryName || 'وزارة التربية'}
                  </p>
                  <p dir="auto" className="text-[13px] leading-snug text-[#111111]">
                    {exam.schoolName || 'اسم المدرسة'}
                  </p>
                  <p className="text-[12.5px] text-[#222222]">
                    <span className="text-[#9e1b32]">الصف: </span>
                    <span dir="auto">{exam.grade || '—'}</span>
                  </p>
                </div>

                {/* Center Column: Exam Title, Academic Year, Round */}
                <div className="space-y-0.5 border-x border-[#4a5328] px-2 text-center font-bold">
                  <h1 dir="auto" className="text-[15.5px] font-bold leading-snug text-[#9e1b32]">
                    {exam.examTitle || 'أسئلة الامتحان'}
                  </h1>
                  <p className="text-[12.5px] text-[#222222]">
                    العام الدراسي: {exam.academicYear || '—'}
                  </p>
                  <p className="text-[12.5px] text-[#222222]">
                    الدور: {exam.round}
                  </p>
                </div>

                {/* Left Column: Subject, Date, Time */}
                <div className="space-y-0.5 pr-1 text-right text-[12.5px] font-bold">
                  <p>
                    <span className="text-[#9e1b32]">المادة: </span>
                    <span dir="auto">{exam.subject || '—'}</span>
                  </p>
                  <p>
                    <span className="text-[#9e1b32]">التاريخ: </span>
                    <span dir="ltr" className="inline-block">{exam.examDate?.trim() || '   /   /   '}</span>
                  </p>
                  <p>
                    <span className="text-[#9e1b32]">الوقت: </span>
                    <span dir="auto">{exam.duration || '—'}</span>
                  </p>
                </div>
              </header>

              {/* Note Bar */}
              {exam.note.trim() && (
                <div className="mt-3 rounded-xl border border-[#4a5328] bg-[#f7f2f1] px-4 py-1.5 text-center text-[13.5px] font-bold text-[#2e1116]">
                  {exam.note}
                </div>
              )}
            </>
          )}

          {/* Continuation indicator on subsequent pages */}
          {!isFirstPage && (
            <div className="mb-3 flex items-center justify-between border-b border-[#4a5328] pb-1.5 text-[12.5px] font-bold text-[#3f4a20]">
              <span>تابع أسئلة: {exam.examTitle} ({exam.subject})</span>
              <span>الصف: {exam.grade}</span>
            </div>
          )}

          {/* Questions List */}
          <div className="mt-3 space-y-2.5">
            {questions.length === 0 ? (
              <p className="py-10 text-center text-[15px] text-[#555555]">
                لم تتم إضافة أسئلة بعد. أضف سؤالاً من القائمة الجانبية.
              </p>
            ) : (
              questions.map((q, localIdx) => {
                const qNum = toArabicDigits(startIndex + localIdx + 1);
                const marksLabel = `(${toArabicDigits(q.marks)} درجة)`;
                const cleanItems = (q.items ?? []).filter((item) => item.trim().length > 0);

                return (
                  <section
                    key={q.id}
                    className={`pb-2.5 ${
                      localIdx < questions.length - 1 ? 'border-b border-[#6e774a]' : ''
                    }`}
                  >
                    {/* Question Header + Left Marks */}
                    <div className="flex items-start justify-between gap-3">
                      <p dir="auto" className="flex-1 text-[15.5px] font-bold leading-[1.65] text-[#111111]">
                        <span className="ml-1.5 text-[#9e1b32]">س{qNum}/</span>
                        <span>{q.prompt}</span>
                      </p>
                      <span className="shrink-0 whitespace-nowrap pt-0.5 text-[13.5px] font-bold text-[#9e1b32]">
                        {marksLabel}
                      </span>
                    </div>

                    {/* Question Body by Type */}
                    {q.type === 'two_branches' ? (
                      <div className="mt-1.5 space-y-1 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                        {q.branchA?.trim() && (
                          <p dir="auto">
                            <span className="ml-1.5 font-bold text-[#3f4a20]">أ)</span>
                            {q.branchA}
                          </p>
                        )}
                        {q.branchB?.trim() && (
                          <p dir="auto">
                            <span className="ml-1.5 font-bold text-[#3f4a20]">ب)</span>
                            {q.branchB}
                          </p>
                        )}
                      </div>
                    ) : q.type === 'define' && q.defineLayout === 'inline' ? (
                      <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                        {cleanItems.map((term, i) => (
                          <span key={i} dir="auto">
                            <span className="ml-1 font-bold text-[#3f4a20]">
                              {toArabicDigits(i + 1)}-
                            </span>
                            {term}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <ol className="mt-1.5 space-y-1 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                        {cleanItems.map((item, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <span className="shrink-0 font-bold text-[#3f4a20]">
                              {toArabicDigits(i + 1)}-
                            </span>
                            <span dir="auto" className="flex-1">{item}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                );
              })
            )}
          </div>
        </div>

        {/* Footer (Teacher on Left beneath last question + Closing center + Page # bottom-left) */}
        <footer className="mt-4 pt-2">
          {isLastPage && (
            <div className="mb-3 flex justify-end">
              <div className="text-left text-[13.5px] font-bold text-[#1b1b1b]">
                <p className="text-[11.5px] text-[#9e1b32]">معلم/ة المادة</p>
                <p>{exam.teacherName || '—'}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 items-center border-t border-[#4a5328] pt-2 text-[13px] font-bold text-[#333333]">
            <span />
            <p className="text-center text-[13.5px] text-[#9e1b32]">
              {isLastPage ? exam.closingText || 'تمنياتي لكم بالنجاح والتوفيق' : 'يتبع في الصفحة التالية'}
            </p>
            <p className="text-left font-bold text-[#3f4a20]">
              {toArabicDigits(pageNumber)}/{toArabicDigits(totalPages)}
            </p>
          </div>
        </footer>
      </div>
    </article>
  );
}
